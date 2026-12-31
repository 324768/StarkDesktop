"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { gzipSync } = require("node:zlib");
const { Header } = require("tar");
const { installBundle, bundleBinary, hashBundle } = require("../electron/codex-bundle.cjs");

const platform = process.platform + "-" + process.arch;
const triple = (process.arch === "arm64" ? "aarch64-" : "x86_64-") +
  { darwin: "apple-darwin", win32: "pc-windows-msvc", linux: "unknown-linux-musl" }[process.platform];
const prefix = "package/vendor/" + triple + "/";
const exe = process.platform === "win32" ? ".exe" : "";
const main = { name: prefix + "bin/codex" + exe, text: "CLI", mode: 0o755 };
const helper = { name: prefix + "bin/codex-code-mode-host" + exe, text: "helper", mode: 0o755 };
const files = [main, helper, { name: "package/package.json", text: '{"scripts":{"install":"never"}}' },
  { name: prefix + "codex-path/rg" + exe, text: "search", mode: 0o755 },
  { name: prefix + "codex-package.json", text: "{}" },
  { name: prefix + "codex-resources/voice/manifest.json", text: "{}" }];

// Construct tar headers directly so even unsafe entries stay in memory.
function archive(entries) {
  const chunks = [];
  for (const { name, text = "", mode = 0o644, type = "File", linkpath = "" } of entries) {
    const payload = Buffer.from(text);
    const head = Buffer.alloc(512);
    new Header({ path: name, type, linkpath, size: payload.length, mode }).encode(head);
    chunks.push(head, payload, Buffer.alloc((512 - payload.length % 512) % 512));
  }
  return gzipSync(Buffer.concat([...chunks, Buffer.alloc(1024)]), { level: 0 });
}

function fixture(t) {
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-bundle-"));
  t.after(() => fs.rmSync(outputDir, { force: true, recursive: true }));
  const bundle = path.join(outputDir, "bundle");
  const install = (entries = files, overrides = {}) => {
    const data = archive(entries);
    const integrity = "sha512-" + crypto.createHash("sha512").update(data).digest("base64");
    const { candidate, fetchArchive, ...opts } = overrides;
    return installBundle({
      outputDir, signal: new AbortController().signal,
      candidate: { version: "0.180.0", platform, integrity, ...candidate },
      fetchImpl: async (url, args) => {
        assert.equal(url, "https://registry.npmjs.org/@openai/codex/-/codex-0.180.0-" + platform + ".tgz");
        assert.equal(args.redirect, "error");
        assert.equal(args.credentials, "omit");
        if (fetchArchive) return fetchArchive(data, args);
        return new Response(data, { headers: { "content-length": String(data.length) } });
      }, ...opts,
    });
  };
  return { outputDir, bundle, install };
}

test("Codex downloads only a pinned npm package and preserves its native helpers and resources", async t => {
  const { outputDir, bundle, install } = fixture(t);
  const progress = [];
  const { binaryPath } = await install(files, { onProgress: message => progress.push(message),
    candidate: { url: "https://example.invalid/untrusted" } });
  assert.equal(binaryPath, bundleBinary(bundle));
  assert.ok(progress.some(line => line.includes("100%")));
  assert.deepEqual(fs.readdirSync(outputDir), ["bundle"]);
  assert.equal(fs.existsSync(path.join(bundle, "package.json")), false);
  for (const file of files.filter(f => f.name.startsWith(prefix))) {
    const installed = path.join(bundle, file.name.slice(prefix.length));
    assert.equal(fs.readFileSync(installed, "utf8"), file.text);
    if (process.platform !== "win32") assert.equal(fs.statSync(installed).mode & 0o777, file.mode ? 0o700 : 0o600);
  }
  await assert.rejects(install(), { code: "EEXIST" });
  assert.equal(fs.readFileSync(binaryPath, "utf8"), "CLI");
});

test("invalid Codex versions, target, digest or cancellation never trigger download", async t => {
  const { outputDir, install } = fixture(t);
  let sent = 0;
  const fetchImpl = () => { sent++; };
  for (const candidate of [{ version: "0.180.0-alpha" }, { version: "0.180.0/../" }, { version: "0.0180.0" },
    { platform: platform + "-other" }, { integrity: "sha256-wrong" }]) {
    await assert.rejects(install(files, { candidate, fetchImpl }), /无效/);
  }
  await assert.rejects(install(files, { signal: AbortSignal.abort(), fetchImpl }), { name: "AbortError" });
  assert.equal(sent, 0);
  assert.deepEqual(fs.readdirSync(outputDir), []);
});

test("Codex rejects redirects, oversized responses, tampered downloads and missing executables", async t => {
  const { outputDir, install } = fixture(t);
  await assert.rejects(install(files, { fetchImpl: () => Response.redirect("https://example.invalid/") }), /HTTP 302/);
  await assert.rejects(install(files, {
    fetchImpl: () => new Response("data", { headers: { "content-length": "9999999999" } }),
  }), /过大/);
  await assert.rejects(install(files, { fetchImpl: () => new Response("damaged") }), /校验失败/);
  await assert.rejects(install([helper]), { code: "ENOENT" });
  await assert.rejects(install([{ ...main, text: "" }]), /未找到/);
  assert.deepEqual(fs.readdirSync(outputDir), []);
});

test("Codex rejects path escapes, aliases, device names, wrong targets and links", async t => {
  const { outputDir, install } = fixture(t);
  for (const extra of [
    { name: prefix + "../escape" }, { name: prefix + "bin/..\\../escape" },
    { name: prefix + "NUL.txt" }, { name: prefix + "bin/helper:stream" },
    { name: main.name.toUpperCase() }, main, { name: "package/vendor/other/bin/tool" },
    { name: prefix + "link", type: "SymbolicLink", linkpath: "../escape" },
    { name: prefix + "link", type: "Link", linkpath: main.name },
    { name: prefix + "pipe", type: "FIFO" },
  ]) {
    await assert.rejects(install([main, extra]), /不安全/);
    assert.deepEqual(fs.readdirSync(outputDir), []);
  }
});

test("slot verification covers helper content and names, ignores archive order and refuses links", async t => {
  const f = fixture(t), g = fixture(t);
  await f.install();
  await g.install(files.slice().reverse());
  const expected = await hashBundle(f.bundle);
  assert.match(expected, /^[0-9a-f]{64}$/);
  assert.equal(await hashBundle(g.bundle), expected);
  const host = path.join(f.bundle, helper.name.slice(prefix.length));
  fs.writeFileSync(host, "Helper");
  assert.notEqual(await hashBundle(f.bundle), expected);
  fs.writeFileSync(host, "helper");
  fs.renameSync(host, host + "-other");
  assert.notEqual(await hashBundle(f.bundle), expected);
  fs.linkSync(host + "-other", host);
  await assert.rejects(hashBundle(f.bundle), /异常/);
  if (process.platform !== "win32") {
    fs.unlinkSync(host);
    fs.symlinkSync(host + "-other", host);
    await assert.rejects(hashBundle(f.bundle), /异常/);
  }
});

test("Codex reassembles concurrent registry ranges in position and verifies the full archive", async t => {
  const { install } = fixture(t);
  const part = 4 * 1024 * 1024;
  const payload = Buffer.concat([Buffer.alloc(part, 3), Buffer.alloc(part, 4), Buffer.alloc(2048, 5)]);
  const requests = [], finished = [];
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const { binaryPath } = await install([{ ...main, text: payload }], {
    fetchArchive: async (data, { headers }) => {
      const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(headers.Range);
      const start = Number(from), end = Math.min(Number(to), data.length - 1);
      requests.push(start);
      if (start === part) await wait;
      if (start === 2 * part) release();
      finished.push(start);
      return new Response(data.subarray(start, end + 1), { status: 206, headers: {
        "content-range": "bytes " + start + "-" + end + "/" + data.length,
        "content-length": String(end - start + 1),
      } });
    },
  });
  assert.deepEqual(requests, [0, part, 2 * part]);
  assert.deepEqual(finished, [0, 2 * part, part]);
  assert.equal(fs.readFileSync(binaryPath).equals(payload), true);
});

test("Codex rejects partial responses with wrong offsets, lengths, totals or integrity", async t => {
  const { install, outputDir } = fixture(t);
  for (const fault of ["offset", "length", "total", "truncated", "tampered"]) {
    await assert.rejects(install(files, {
      fetchArchive: data => {
        const size = data.length;
        if (fault === "tampered") data[1] ^= 1;
        return new Response(fault === "truncated" ? data.subarray(1) : data, { status: 206, headers: {
          "content-range": "bytes " + (fault === "offset" ? 1 : 0) + "-" + (size - 1) + "/" + (fault === "total" ? size + 1 : size),
          "content-length": String(fault === "length" ? size - 1 : size),
        } });
      },
    }), /分段信息|不完整|校验失败/);
    assert.deepEqual(fs.readdirSync(outputDir), []);
  }
});

test("Codex aborts sibling downloads and removes partial writes after a range fails", async t => {
  const { install, outputDir } = fixture(t);
  let canceled = false;
  await assert.rejects(install(files, { fetchArchive: (data, { headers, signal }) => {
    if (headers.Range.startsWith("bytes=0-")) return new Response(data, { status: 206, headers: {
      "content-range": "bytes 0-4194303/9000000", "content-length": "4194304",
    } });
    if (headers.Range.startsWith("bytes=4194304-")) return new Response(data, { status: 200 });
    return new Promise((resolve, reject) => signal.addEventListener("abort", () => {
      canceled = true;
      reject(signal.reason);
    }, { once: true }));
  } }), /分段信息/);
  assert.equal(canceled, true);
  assert.deepEqual(fs.readdirSync(outputDir), []);
});
