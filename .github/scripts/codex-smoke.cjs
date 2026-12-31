"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const { CodexBridge } = require("../../desktop/electron/codex-bridge.cjs");
const { current } = require("./codex-source.cjs");
const { codexProfile } = require("../../desktop/electron/codex-updates.cjs");

async function smoke() {
  const { version } = current();
  const platform = process.platform + "-" + process.arch;
  const triples = { "darwin-arm64": "aarch64-apple-darwin", "win32-x64": "x86_64-pc-windows-msvc" };
  assert.ok(triples[platform], "Unsupported CI platform");
  // Resolve only the reviewed package, never a system binary or source checkout.
  const bin = path.resolve("desktop/node_modules/@openai/codex-" + platform, "vendor", triples[platform],
    "bin", process.platform === "win32" ? "codex.exe" : "codex");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stark-codex-smoke-"));
  const env = { CODEX_HOME: root, HOME: root, USERPROFILE: root };
  for (const key of ["PATH", "TMP", "TEMP", "TMPDIR", "SystemRoot", "ComSpec", "PATHEXT"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const bridge = new CodexBridge({ binaryPath: bin, root, env });
  try {
    const output = execFileSync(bin, ["--version"], { cwd: root, env, encoding: "utf8", timeout: 15000 });
    assert.equal(output.trim(), "codex-cli " + version);
    const result = await bridge.request("account/read", { refreshToken: false });
    codexProfile.handshake(result);
    assert.equal(result.account, null, "Expected an unauthenticated, isolated Codex CLI");
    console.log("Codex CLI " + version + " passed app-server initialization and account/read on " + platform);
  } finally {
    const proc = bridge.connection?.proc;
    const done = proc && proc.exitCode == null && !proc.signalCode ? once(proc, "exit") : null;
    bridge.shutdown();
    await done;
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  }
}

smoke().catch(err => { console.error(err.message); process.exitCode = 1; });
