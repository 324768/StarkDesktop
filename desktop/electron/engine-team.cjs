// Trust a fixed Stark release channel and a pinned team public key. Neither
// URLs nor signing keys are accepted from renderer messages or release notes.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");

const REPO = "324768/StarkDesktop";
const TAG = /^stark-engine-([0-9a-f]{40})$/;
const SHA = /^[0-9a-f]{40}$/;
const MANIFEST = "stark-engine.json";
const MAX_BINARY = 512 * 1024 * 1024;
const hosts = new Set(["github.com", "api.github.com", "objects.githubusercontent.com",
  "release-assets.githubusercontent.com", "github-releases.githubusercontent.com"]);

function teamKey() {
  const override = process.env.STARK_ENGINE_PUBLIC_KEY?.trim();
  if (override) return override;
  const file = path.join(__dirname, "engine-signing-public.pem");
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
}

function platformAsset(platform = process.platform, arch = process.arch) {
  return "stark-engine-" + platform + "-" + arch + (platform === "win32" ? ".exe" : "");
}

function readSignedManifest(raw, signature, publicKey) {
  const key = crypto.createPublicKey(publicKey);
  if (key.asymmetricKeyType !== "ed25519" ||
      !crypto.verify(null, raw, key, Buffer.from(signature.toString().trim(), "base64"))) {
    throw new Error("团队引擎签名校验失败，已取消更新");
  }
  return JSON.parse(raw.toString("utf8"));
}

function verifyManifest(raw, signature, publicKey, tag, name = platformAsset()) {
  const data = readSignedManifest(raw, signature, publicKey);
  if (data?.schema !== 1 || !SHA.test(data.upstream) || !SHA.test(data.commit) ||
      tag !== "stark-engine-" + data.commit || !Array.isArray(data.assets)) {
    throw new Error("引擎清单与发布版本不匹配");
  }
  const matches = data.assets.filter(a => a?.name === name);
  if (!matches.length) throw new Error("此版本没有适用于当前系统和处理器的引擎包");
  const { size, sha256 } = matches[0];
  if (matches.length !== 1 || !Number.isSafeInteger(size) || size <= 0 || size > MAX_BINARY ||
      !/^[a-f0-9]{64}$/.test(sha256)) throw new Error("无效的引擎包大小或校验值");
  return { upstream: data.upstream, commit: data.commit, name, size, sha256 };
}

async function request(fetchImpl, url, signal) {
  for (let i = 0; i < 5; i++) {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.port || u.username || u.password || !hosts.has(u.hostname)) {
      throw new Error("更新下载地址不受信任");
    }
    const res = await fetchImpl(u.href, {
      signal, redirect: "manual", credentials: "omit", cache: "no-store",
      headers: { "User-Agent": "StarkDesktop-EngineUpdater" },
    });
    if (res.ok && res.body) return res;
    await res.body?.cancel().catch(() => {});
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.get("location")) {
      url = new URL(res.headers.get("location"), u).href;
      continue;
    }
    throw new Error("GitHub 请求失败（HTTP " + res.status + "）");
  }
  throw new Error("GitHub 下载重定向次数过多");
}

async function small(fetchImpl, url, signal, max) {
  const res = await request(fetchImpl, url, signal);
  let total = 0;
  const parts = [];
  for await (const bytes of Readable.fromWeb(res.body)) {
    total += bytes.length;
    if (total > max) throw new Error("GitHub 响应过大");
    parts.push(bytes);
  }
  return Buffer.concat(parts);
}

function assetUrl(tag, name) {
  return "https://github.com/" + REPO + "/releases/download/" + tag + "/" + name;
}

async function fetchTeamManifest({ signal, fetchImpl, publicKey, tags, filename }) {
  if (!publicKey) throw new Error("未配置团队签名公钥，请联系维护者或切换更新来源");
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(45000)]);
  const list = await small(fetchImpl, "https://api.github.com/repos/" + REPO + "/releases?per_page=30", timeout, 4 * 1024 * 1024);
  const releases = JSON.parse(list.toString("utf8"));
  if (!Array.isArray(releases)) throw new Error("无法读取团队发布列表");
  const release = releases.filter(r => !r.draft && !r.prerelease && tags.test(r.tag_name))
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))[0];
  if (!release) {
    const error = new Error("团队尚未发布稳定版引擎");
    error.code = "NO_RELEASE";
    throw error;
  }
  const tag = release.tag_name;
  const [raw, signature] = await Promise.all([
    small(fetchImpl, assetUrl(tag, filename), timeout, 32768),
    small(fetchImpl, assetUrl(tag, filename + ".sig"), timeout, 1024),
  ]);
  return { raw, signature, tag, publishedAt: Date.parse(release.published_at) };
}

async function inspectTeam({ previous, signal, fetchImpl = fetch, publicKey = teamKey(), name = platformAsset() }) {
  const { raw, signature, tag, publishedAt } = await fetchTeamManifest({ signal, fetchImpl, publicKey, tags: TAG, filename: MANIFEST });
  const info = verifyManifest(raw, signature, publicKey, tag, name);
  if (!Number.isFinite(publishedAt) || (previous?.publishedAt && publishedAt < previous.publishedAt)) {
    throw new Error("拒绝安装较旧或日期不明的团队版本");
  }
  return { ...info, latest: info.upstream, publishedAt,
    available: previous?.source !== "team" || previous.commit !== info.commit };
}

async function downloadTeam({ candidate, outputDir, signal, fetchImpl = fetch, onProgress }) {
  // The caller supplies only a verified candidate retained in the main process.
  const { commit, name, sha256, size } = candidate;
  if (!SHA.test(commit) || name !== platformAsset()) throw new Error("引擎包与当前平台不符");
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(30 * 60 * 1000)]);
  const res = await request(fetchImpl, assetUrl("stark-engine-" + commit, name), timeout);
  const binaryPath = path.join(outputDir, "xai-grok-pager" + (process.platform === "win32" ? ".exe" : ""));
  const hash = crypto.createHash("sha256");
  let bytes = 0, lastPercent = -1;
  await pipeline(Readable.fromWeb(res.body), new Transform({
    transform(chunk, enc, cb) {
      bytes += chunk.length;
      if (bytes > size) return cb(new Error("引擎包超过签名清单指定的大小"));
      hash.update(chunk);
      const percent = Math.floor(100 * bytes / size);
      if (lastPercent !== percent) {
        lastPercent = percent;
        onProgress?.("正在下载团队引擎 · " + percent + "%");
      }
      cb(null, chunk);
    },
  }), fs.createWriteStream(binaryPath, { flags: "wx", mode: 0o600 }), { signal: timeout });
  if (bytes !== size || hash.digest("hex") !== sha256) throw new Error("引擎包校验失败，已保留当前版本");
  await fs.promises.chmod(binaryPath, 0o700);
  return { ...candidate, binaryPath };
}

module.exports = { teamKey, readSignedManifest, fetchTeamManifest, platformAsset, verifyManifest, inspectTeam, downloadTeam };
