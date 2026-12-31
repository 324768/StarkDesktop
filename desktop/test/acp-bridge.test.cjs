const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const test = require("node:test");

const { AcpBridge, detectSystemProxyEnv, resolveBackendBinary } = require("../electron/acp-bridge.cjs");

const repo = path.resolve("mock repo");
const home = path.resolve("mock home");
const suffix = process.platform === "win32" ? ".exe" : "";

test.beforeEach((t) => {
  t.mock.method(os, "homedir", () => home);
  const originalEnv = process.env;
  process.env = { HTTPS_PROXY: "http://example.invalid" };
  t.after(() => { process.env = originalEnv; });
  t.mock.method(childProcess, "spawn", () => { throw new Error("Unexpected spawn"); });
});

test("prefers explicit backend, Grok workspace, legacy build, home installation, then PATH", (t) => {
  const binary = "xai-grok-pager" + suffix;
  const release = path.join(repo, "engines", "grok", "target", "release", binary);
  const debug = path.join(repo, "engines", "grok", "target", "debug", binary);
  const legacyRelease = path.join(repo, "target", "release", binary);
  const legacyDebug = path.join(repo, "target", "debug", binary);
  const installed = path.join(home, ".grok", "bin", "grok" + suffix);
  const candidates = new Set([release, debug, legacyRelease, legacyDebug, installed]);
  t.mock.method(fs, "existsSync", (file) => candidates.has(file));
  process.env.STARK_BACKEND_BIN = "custom-agent" + suffix;
  assert.equal(resolveBackendBinary(repo), process.env.STARK_BACKEND_BIN);
  delete process.env.STARK_BACKEND_BIN;
  for (const file of candidates) {
    assert.equal(resolveBackendBinary(repo), file);
    candidates.delete(file);
  }
  assert.equal(resolveBackendBinary(repo), "grok" + suffix);
});

test("preserves the inherited PATH and adds the Cargo directory only once", () => {
  const inherited = [path.join(home, "tools"), path.join(home, "bin")];
  const cargo = path.join(home, ".cargo", "bin");
  const key = process.platform === "win32" ? "Path" : "PATH";
  process.env[key] = inherited.join(path.delimiter);
  const env = detectSystemProxyEnv();
  assert.deepEqual(env.PATH.split(path.delimiter), [cargo, ...inherited]);
  assert.equal(Object.keys(env).filter((k) => /^path$/i.test(k)).length, 1);
  process.env[key] = env.PATH;
  assert.equal(detectSystemProxyEnv().PATH, env.PATH);
});

function fakeProcess() {
  const proc = new EventEmitter();
  proc.pid = 10001;
  proc.stdin = new PassThrough();
  proc.stdout = new PassThrough();
  proc.stderr = new PassThrough();
  proc.kill = () => { proc.killed = true; };
  return proc;
}

function successfulSpawn(bin, args, options) {
  assert.equal(bin, process.env.STARK_BACKEND_BIN);
  assert.deepEqual(args, ["agent", "--no-leader", "stdio"]);
  assert.equal(options.cwd, repo);
  const proc = fakeProcess();
  proc.stdin.once("data", (chunk) => {
    const { method, id } = JSON.parse(chunk);
    assert.equal(method, "initialize");
    proc.stdout.write(JSON.stringify({ id, result: { protocolVersion: 1 } }) + "\n");
  });
  queueMicrotask(() => proc.emit("spawn"));
  return proc;
}

test("spawn failure rejects all startup callers promptly and supports retry", { timeout: 2000 }, async () => {
  process.env.STARK_BACKEND_BIN = "my-agent";
  const bridge = new AcpBridge(repo);
  const failed = fakeProcess();
  failed.pid = undefined;
  childProcess.spawn.mock.mockImplementation(() => {
    queueMicrotask(() => failed.emit("error", Object.assign(new Error("spawn my-agent ENOENT"), { code: "ENOENT" })));
    return failed;
  });
  await Promise.all([bridge.ensureStarted(), bridge.ensureStarted()].map((p) =>
    assert.rejects(p, { code: "ENOENT" })
  ));
  assert.equal(bridge.pending.size, 0);
  assert.equal(bridge.getStatus().running, false);
  assert.match(bridge.getStatus().recentStderr, /ENOENT/);
  childProcess.spawn.mock.mockImplementation(successfulSpawn);
  assert.deepEqual(await bridge.ensureStarted(), { protocolVersion: 1 });
  failed.emit("exit", -1, null);
  assert.equal(bridge.getStatus().running, true);
  bridge.shutdown();
});

test("restart rejects outstanding calls and ignores late events from the old backend", { timeout: 2000 }, async () => {
  process.env.STARK_BACKEND_BIN = "my-agent";
  childProcess.spawn.mock.mockImplementation(successfulSpawn);
  const bridge = new AcpBridge(repo);
  await bridge.ensureStarted();
  const old = bridge.proc;
  const pending = assert.rejects(bridge.request("session/new"), /stopped|restart/i);
  await new Promise((resolve) => setImmediate(resolve));
  await bridge.restart();
  await pending;
  old.emit("exit", null, "SIGTERM");
  assert.equal(bridge.getStatus().running, true);
  bridge.shutdown();
});

test("an ACP initialization error stops the failed process before a retry", { timeout: 2000 }, async () => {
  process.env.STARK_BACKEND_BIN = "my-agent";
  const bridge = new AcpBridge(repo);
  const failed = fakeProcess();
  childProcess.spawn.mock.mockImplementation(() => {
    failed.stdin.once("data", (chunk) => {
      const { id } = JSON.parse(chunk);
      failed.stdout.write(JSON.stringify({ id, error: { code: -32601, message: "unknown method" } }) + "\n");
    });
    queueMicrotask(() => failed.emit("spawn"));
    return failed;
  });
  await assert.rejects(bridge.ensureStarted(), { code: -32601 });
  assert.equal(failed.killed, true);
  assert.equal(bridge.getStatus().running, false);
  childProcess.spawn.mock.mockImplementation(successfulSpawn);
  await bridge.ensureStarted();
  assert.equal(bridge.getStatus().running, true);
  bridge.shutdown();
});

test("a broken input pipe rejects in-flight RPCs without uncaught errors", { timeout: 2000 }, async () => {
  process.env.STARK_BACKEND_BIN = "my-agent";
  childProcess.spawn.mock.mockImplementation(successfulSpawn);
  const bridge = new AcpBridge(repo);
  await bridge.ensureStarted();
  const pending = assert.rejects(bridge.request("session/new"), /EPIPE/);
  await new Promise((resolve) => setImmediate(resolve));
  bridge.proc.stdin.emit("error", new Error("EPIPE"));
  await pending;
  assert.equal(bridge.pending.size, 0);
  assert.equal(bridge.getStatus().running, false);
});
