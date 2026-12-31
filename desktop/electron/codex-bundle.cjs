"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { createGunzip } = require("node:zlib");
const tar = require("tar");

const MB = 1024 * 1024;
const MAX_DOWNLOAD = 512 * MB;
const PART = 4 * MB;
const MAX_UNPACKED = 1024 * MB;
const MAX_ENTRIES = 4096;
const PLATFORM = process.platform + "-" + process.arch;
const CPU = { x64: "x86_64", arm64: "aarch64" }[process.arch];
const OS = { win32: "pc-windows-msvc", darwin: "apple-darwin", linux: "unknown-linux-musl" }[process.platform];
const TRIPLE = CPU + "-" + OS;
const EXE = process.platform === "win32" ? "codex.exe" : "codex";

function bundleBinary(bundleDir) {
  return path.resolve(bundleDir, "bin", EXE);
}

async function download({ version, platform, integrity }, archive, signal, onProgress, fetchImpl) {
  if (!CPU || !OS || platform !== PLATFORM || typeof version !== "string" ||
      !/^(0|[1-9]\d{0,8})(\.(0|[1-9]\d{0,8})){2}$/.test(version) ||
      typeof integrity !== "string" || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) {
    throw new Error("Codex CLI 安装包版本、平台或校验值无效");
  }
  // Do not follow an arbitrary URL from metadata or invoke npm lifecycle scripts.
  const url = "https://registry.npmjs.org/@openai/codex/-/codex-" + version + "-" + PLATFORM + ".tgz";
  const stop = new AbortController();
  const active = AbortSignal.any([signal, stop.signal]);
  const request = (start, end) => fetchImpl(url, {
    signal: active, redirect: "error", credentials: "omit", cache: "no-store",
    headers: { Range: "bytes=" + start + "-" + end },
  });
  await fs.promises.writeFile(archive, "", { flag: "wx", mode: 0o600 });
  const first = await request(0, PART - 1);
  const ranged = first.status === 206;
  // A registry or proxy ignoring Range returns the whole file in this first response.
  const total = Number(ranged ? first.headers.get("content-range")?.split("/")[1] : first.headers.get("content-length"));
  if (!ranged && first.status !== 200 || !first.body || !Number.isSafeInteger(total) ||
      total < (ranged ? 1 : 0) || total > MAX_DOWNLOAD) {
    await first.body?.cancel().catch(() => {});
    if (total > MAX_DOWNLOAD) throw new Error("Codex CLI 安装包过大");
    throw new Error("Codex CLI 下载失败（HTTP " + first.status + "）");
  }
  const count = ranged ? Math.ceil(total / PART) : 1;
  let bytes = 0, last = -1, next = 0;
  async function worker() {
    while (next < count) {
      active.throwIfAborted();
      const start = next++ * PART;
      const end = ranged ? Math.min(start + PART, total) - 1 : total - 1;
      const size = end - start + 1;
      const res = start === 0 ? first : await request(start, end);
      if (ranged && (res.status !== 206 || !res.body ||
          res.headers.get("content-range") !== "bytes " + start + "-" + end + "/" + total ||
          Number(res.headers.get("content-length")) !== size)) {
        await res.body?.cancel().catch(() => {});
        throw new Error("Codex CLI 下载分段信息不匹配");
      }
      let received = 0;
      await pipeline(Readable.fromWeb(res.body), async function* (source) {
        for await (const chunk of source) {
          bytes += chunk.length;
          received += chunk.length;
          if (bytes > MAX_DOWNLOAD || (size && received > size)) throw new Error("Codex CLI 安装包过大");
          const progress = total ? Math.floor(bytes * 100 / total) : Math.floor(bytes / MB);
          if (progress !== last) {
            onProgress?.("正在下载 Codex CLI · " + progress + (total ? "%" : " MB"));
            last = progress;
          }
          yield chunk;
        }
      }, fs.createWriteStream(archive, { flags: "r+", start }), { signal: active });
      if (size && received !== size) throw new Error("Codex CLI 安装包下载不完整");
    }
  }
  const workers = Array.from({ length: Math.min(4, count) }, worker);
  try {
    await Promise.all(workers);
  } catch (err) {
    stop.abort();
    await Promise.allSettled(workers); // Close all positioned writers before cleanup, including on Windows.
    throw err;
  }
  // Verify the reassembled file in byte order, never the order of completed requests.
  const hash = crypto.createHash("sha512");
  for await (const chunk of fs.createReadStream(archive, { signal })) hash.update(chunk);
  if ("sha512-" + hash.digest("base64") !== integrity) throw new Error("Codex CLI 安装包校验失败");
}

function safeComponent(name) {
  return /^[A-Za-z0-9_+-][A-Za-z0-9_.+-]*$/.test(name) && !name.endsWith(".") &&
    !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name);
}

async function extract(archive, bundle, signal) {
  const prefix = "package/vendor/" + TRIPLE + "/";
  const seen = new Set();
  let unsafe = false, bytes = 0;
  const unpack = tar.x({
    cwd: bundle, strip: 3, strict: true, keep: true, noMtime: true, preserveOwner: false, dmode: 0o700,
    filter(name, entry) {
      const directory = entry.type === "Directory";
      const key = (directory ? name.replace(/\/$/, "") : name).toLowerCase();
      // Only ordinary files under this platform's vendor root can reach disk.
      // Reject aliases even on case-sensitive systems so the rules match Windows.
      if ((!directory && entry.type !== "File") || entry.linkpath ||
          key.length > 512 || seen.size >= MAX_ENTRIES || seen.has(key) ||
          !Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > MAX_UNPACKED) {
        unsafe = true;
        return false;
      }
      seen.add(key);
      if (directory && ["package", "package/vendor", prefix.slice(0, -1)].includes(key)) return false;
      if (!directory && /^package\/[\w.-]+$/.test(name) && safeComponent(name.slice(8))) return false;
      const parts = name.slice(prefix.length).replace(/\/$/, "").split("/");
      if (!name.startsWith(prefix) || parts.length > 20 || !parts.every(safeComponent)) {
        unsafe = true;
        return false;
      }
      entry.mode = directory || (entry.mode & 0o111) ? 0o700 : 0o600;
      return !unsafe;
    },
  });
  // The parser can skip unrecognized entry types without calling the filter.
  unpack.on("ignoredEntry", entry => {
    if (!["File", "Directory"].includes(entry.type)) unsafe = true;
  });
  await pipeline(fs.createReadStream(archive), createGunzip(), async function* (source) {
    for await (const chunk of source) {
      bytes += chunk.length;
      if (bytes > MAX_UNPACKED) throw new Error("Codex CLI 解压内容过大");
      yield chunk;
    }
  }, unpack, { signal });
  if (unsafe) throw new Error("Codex CLI 安装包包含不安全或不匹配的文件");
}

async function installBundle({ candidate, outputDir, signal, onProgress, fetchImpl = fetch }) {
  const deadline = AbortSignal.timeout(30 * 60 * 1000);
  const timeout = signal ? AbortSignal.any([signal, deadline]) : deadline;
  timeout.throwIfAborted();
  const archive = path.join(outputDir, crypto.randomUUID() + ".tgz");
  const bundle = path.resolve(outputDir, "bundle");
  let created = false;
  try {
    await download(candidate, archive, timeout, onProgress, fetchImpl);
    onProgress?.("已校验 Codex CLI 安装包，正在解压…");
    await fs.promises.mkdir(bundle, { mode: 0o700 });
    created = true;
    await extract(archive, bundle, timeout);
    const binaryPath = bundleBinary(bundle);
    const stat = await fs.promises.lstat(binaryPath);
    if (!stat.isFile() || !stat.size) throw new Error("未找到 Codex CLI 可执行文件");
    await fs.promises.chmod(binaryPath, 0o700);
    timeout.throwIfAborted();
    return { binaryPath };
  } catch (err) {
    if (created) await fs.promises.rm(bundle, { recursive: true, force: true });
    throw err;
  } finally {
    await fs.promises.rm(archive, { force: true });
  }
}

// Hash the entire tree, including native helpers, resource libraries and search
// tools. Paths and lengths delimit each file unambiguously across slot moves.
async function hashBundle(bundleDir) {
  const hash = crypto.createHash("sha256");
  let count = 0, bytes = 0;
  async function visit(relative, depth) {
    const file = path.join(bundleDir, relative);
    const stat = await fs.promises.lstat(file);
    if (stat.isDirectory() && depth <= 20) {
      for (const name of (await fs.promises.readdir(file)).sort()) {
        if (++count > MAX_ENTRIES || !safeComponent(name)) throw new Error("Codex CLI 安装目录异常");
        await visit(relative ? relative + "/" + name : name, depth + 1);
      }
      return;
    }
    if (!stat.isFile() || stat.nlink !== 1 || (bytes += stat.size) > MAX_UNPACKED) {
      throw new Error("Codex CLI 安装文件异常");
    }
    hash.update(JSON.stringify([relative, stat.size, stat.mode & 0o111]) + "\n");
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  }
  await visit("", 0);
  return hash.digest("hex");
}

module.exports = { installBundle, bundleBinary, hashBundle };
