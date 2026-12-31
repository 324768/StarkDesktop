"use strict";

const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const { teamKey, fetchTeamManifest, readSignedManifest } = require("./engine-team.cjs");
const { installBundle, bundleBinary, hashBundle } = require("./codex-bundle.cjs");

const PLATFORM = process.platform + "-" + process.arch;
const STABLE = /^(0|[1-9]\d{0,8})(\.(0|[1-9]\d{0,8})){2}$/;
const TAG = /^stark-codex-\d{1,9}\.\d{1,9}\.\d{1,9}$/;
const SRI = /^sha512-[A-Za-z0-9+/]{86}==$/;
const stable = value => typeof value === "string" && STABLE.test(value);
const validHash = value => typeof value === "string" && SRI.test(value);

function candidate({ version, integrity, platform, ...metadata }, currentVersion, previous) {
  if (!stable(version) || !validHash(integrity)) throw new Error("Codex CLI 版本或安装包校验值无效");
  const current = previous?.version || currentVersion;
  if (current && !stable(current)) throw new Error("当前 Codex CLI 不是稳定版，已暂停自动安装");
  const [a, b, c] = (current || "0.0.0").split(".").map(Number);
  const [x, y, z] = version.split(".").map(Number);
  const delta = x - a || y - b || z - c;
  return { version, integrity, platform, ...metadata, latest: version, available: !current || delta > 0,
    message: delta < 0 ? "当前 Codex CLI 版本更高，已保留现有版本" : "已是当前来源的最新稳定版" };
}

// Direct updates are a separate opt-in. Only metadata for the stable npm dist-tag
// and its exact native alias may select the bytes downloaded by installBundle.
async function registry(key, signal, fetchImpl) {
  const res = await fetchImpl("https://registry.npmjs.org/@openai%2fcodex/" + key, {
    signal, redirect: "error", credentials: "omit", cache: "no-store",
  });
  if (res.status !== 200 || !res.body) {
    await res.body?.cancel().catch(() => {});
    throw new Error("无法获取 Codex CLI 官方版本（HTTP " + res.status + "）");
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of res.body) {
    if ((size += chunk.length) > 1024 * 1024) throw new Error("官方版本信息过大");
    chunks.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (data?.name !== "@openai/codex") throw new Error("Codex CLI 官方包名称不匹配");
  return data;
}

async function inspectOfficial({ currentVersion, previous, signal, platform = PLATFORM, fetchImpl = fetch }) {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(45000)]);
  const pkg = await registry("latest", timeout, fetchImpl);
  if (!stable(pkg.version)) throw new Error("未找到 Codex CLI 官方稳定版");
  const native = pkg.version + "-" + platform;
  if (pkg.optionalDependencies?.["@openai/codex-" + platform] !== "npm:@openai/codex@" + native) {
    throw new Error("官方稳定版未提供适合当前平台的安装包");
  }
  const item = await registry(native, timeout, fetchImpl);
  if (item.version !== native || item.dist?.tarball !== "https://registry.npmjs.org/@openai/codex/-/codex-" + native + ".tgz") {
    throw new Error("Codex CLI 官方安装包与版本不匹配");
  }
  return candidate({ version: pkg.version, integrity: item.dist.integrity, platform }, currentVersion, previous);
}

async function inspectSigned({ currentVersion, previous, signal, platform = PLATFORM, fetchImpl = fetch, publicKey = teamKey() }) {
  const { raw, signature, tag, publishedAt } = await fetchTeamManifest({
    signal, fetchImpl, publicKey, tags: TAG, filename: "stark-codex.json",
  });
  const data = readSignedManifest(raw, signature, publicKey);
  if (data?.schema !== 1 || data.engine !== "codex" || !stable(data.version) ||
      tag !== "stark-codex-" + data.version || !/^[a-f0-9]{40}$/.test(data.upstream) || !Array.isArray(data.assets) ||
      !Number.isFinite(publishedAt) || previous?.publishedAt > publishedAt) {
    throw new Error("Codex CLI 团队签名清单与发布版本不匹配");
  }
  const assets = data.assets.filter(item => item?.platform === platform);
  if (assets.length !== 1) throw new Error("团队版未提供适合此平台的 Codex CLI，请检查更新来源");
  return candidate({ version: data.version, integrity: assets[0].integrity, platform,
    upstream: data.upstream, publishedAt }, currentVersion, previous);
}

async function readCodexVersion(binary) {
  const home = await fs.promises.mkdtemp(path.join(os.tmpdir(), "stark-codex-version-"));
  try {
    const { stdout } = await promisify(execFile)(binary, ["--version"], {
      windowsHide: true, timeout: 15000, maxBuffer: 32768, cwd: home, env: { ...process.env, CODEX_HOME: home },
    });
    const version = /^codex-cli ([^\s]+)$/.exec(stdout.trim())?.[1];
    if (!version || version.length > 100) throw new Error("无法识别 Codex CLI 版本");
    return version;
  } finally {
    await fs.promises.rm(home, { recursive: true, force: true }).catch(() => {});
  }
}

const codexProfile = {
  id: "codex", label: "Codex CLI", override: "STARK_CODEX_BIN", alternate: "official",
  sources: { team: { inspect: inspectSigned, prepare: installBundle }, official: { inspect: inspectOfficial, prepare: installBundle } },
  version: readCodexVersion,
  validRevision: stable,
  validRecord: record => stable(record.version) && record.platform === PLATFORM && validHash(record.integrity),
  payload: dir => path.join(dir, "bundle"),
  executable: bundleBinary,
  hash: hashBundle,
  handshake(result) {
    // A signed-out account is valid. Require a real app-server v2 response.
    if (typeof result?.requiresOpenaiAuth !== "boolean") throw new Error("Codex CLI 连接验证失败");
  },
  prepared({ workDir, built }) {
    const dir = path.join(workDir, "bundle");
    if (built.binaryPath !== bundleBinary(dir)) throw new Error("Codex CLI 安装路径不匹配");
    return dir;
  },
  validate({ candidate, version }) {
    if (version !== candidate.version || !stable(version)) throw new Error("Codex CLI 安装包版本与发布版本不一致");
    const { platform, integrity, upstream, publishedAt } = candidate;
    return { platform, integrity, upstream: upstream || "", publishedAt };
  },
};

module.exports = { codexProfile, inspectOfficial, inspectSigned, readCodexVersion };
