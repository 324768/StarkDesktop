const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const { EventEmitter, once } = require("node:events");
const { PassThrough } = require("node:stream");
const { setImmediate: tick } = require("node:timers/promises");
const test = require("node:test");
const { CodexBridge } = require("../electron/codex-bridge.cjs");

function fakeAppServer(initError) {
  const proc = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
    calls: [], send(msg) { this.stdout.write(JSON.stringify(msg) + "\n"); },
  });
  proc.stdin.on("data", chunk => {
    const msg = JSON.parse(chunk);
    proc.calls.push(msg);
    if (msg.method === "initialize") {
      proc.send(initError ? { id: msg.id, error: initError } : { id: msg.id, result: {} });
    }
  });
  queueMicrotask(() => proc.emit("spawn"));
  return proc;
}

const options = { binaryPath: "local-codex", root: "/project", env: { CODEX_HOME: "/temporary" } };

test("one handshake per process, concurrent calls, server requests and notifications", { timeout: 2000 }, async t => {
  const spawn = t.mock.method(childProcess, "spawn", () => fakeAppServer());
  const bridge = new CodexBridge(options);
  const first = bridge.request("model/list");
  const second = bridge.request("account/read");
  await tick();
  assert.equal(spawn.mock.callCount(), 1);
  const { arguments: args, result: proc } = spawn.mock.calls[0];
  assert.deepEqual(args.slice(0, 2), ["local-codex", ["app-server", "--listen", "stdio://"]]);
  assert.equal(args[2].cwd, options.root);
  assert.equal(args[2].env, options.env);
  assert.deepEqual(proc.calls.map(c => c.method), ["initialize", "initialized", "model/list", "account/read"]);
  assert.equal(proc.calls[0].jsonrpc, undefined);
  assert.equal(proc.calls[1].id, undefined);
  const incoming = once(bridge, "request");
  const notification = once(bridge, "notification");
  proc.send({ method: "item/started", params: {} });
  proc.send({ id: proc.calls[2].id, method: "item/fileChange/requestApproval", params: {} });
  assert.equal((await notification)[0].method, "item/started");
  const [msg] = await incoming;
  bridge.respond(msg.id, { decision: "decline" });
  assert.deepEqual(proc.calls.at(-1), { id: msg.id, result: { decision: "decline" } });
  proc.send({ id: proc.calls[3].id, result: "account" });
  proc.send({ id: proc.calls[2].id, result: "models" });
  assert.deepEqual(await Promise.all([first, second]), ["models", "account"]);
  bridge.shutdown();
});

test("failed initialization and broken pipes reject pending calls and allow clean reconnection", { timeout: 2000 }, async t => {
  const spawn = t.mock.method(childProcess, "spawn", () => fakeAppServer({ code: -32601, message: "incompatible" }));
  const bridge = new CodexBridge(options);
  await assert.rejects(bridge.request("model/list"), { code: -32601 });
  spawn.mock.mockImplementation(() => fakeAppServer());
  const failed = bridge.request("thread/start");
  await tick();
  const old = spawn.mock.calls[1].result;
  old.stdin.emit("error", new Error("EPIPE"));
  await assert.rejects(failed, /EPIPE/);
  const fresh = bridge.request("thread/resume");
  await tick();
  const proc = spawn.mock.calls[2].result;
  old.emit("exit", 1);
  old.send({ id: proc.calls.at(-1).id, result: "stale" });
  proc.send({ id: proc.calls.at(-1).id, result: "fresh" });
  assert.equal(await fresh, "fresh");
  bridge.shutdown();
});

test("missing CLI rejects simultaneous startup callers", { timeout: 2000 }, async () => {
  const bridge = new CodexBridge({ binaryPath: "stark-missing-codex-binary-089f40", root: process.cwd() });
  await Promise.all(["account/read", "model/list"].map(method => assert.rejects(bridge.request(method), { code: "ENOENT" })));
  assert.equal(bridge.connection, null);
});

test("a config parse failure identifies config.toml without echoing stderr", { timeout: 2000 }, async t => {
  t.mock.method(childProcess, "spawn", () => {
    const proc = fakeAppServer();
    proc.stdin.removeAllListeners("data");
    proc.stdin.once("data", () => {
      proc.stderr.write('Error loading config.toml: bad api_key="sensitive-value"');
      proc.emit("exit", 1);
    });
    return proc;
  });
  const bridge = new CodexBridge(options);
  await assert.rejects(bridge.request("model/list"), err => {
    assert.match(err.message, /config\.toml/);
    assert.doesNotMatch(err.message, /sensitive-value/);
    return true;
  });
});
