const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const test = require("node:test");
const { CodexSessions, codexLaunchOptions, isCodexSession, mergeSessions } = require("../electron/codex-sessions.cjs");

function setup(t) {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "stark-codex-test-"));
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));
  const engine = new EventEmitter();
  const calls = [];
  const broadcast = (channel, value) => calls.push([channel, value]);
  const sessionId = "codex:thread-one";
  engine.newSession = async ({ modelId }) => ({ sessionId, models: { currentModelId: modelId } });
  const params = { stateDir, engine, broadcast };
  return { ...params, sessionId, calls, sessions: new CodexSessions(params) };
}

test("Codex launch honors overrides, prefers the checked-out engine, preserves CLI settings", t => {
  const { stateDir } = setup(t);
  const bin = process.platform === "win32" ? "codex.exe" : "codex";
  const dir = path.join(stateDir, "engines", "codex", "codex-rs", "target");
  const env = { PATH: stateDir, CODEX_HOME: "custom" };
  const installed = path.join(stateDir, bin);
  fs.writeFileSync(installed, "");
  assert.equal(codexLaunchOptions(stateDir, env).binaryPath, installed);
  const platform = { darwin: "apple-darwin", linux: "unknown-linux-musl", win32: "pc-windows-msvc" };
  const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
  const packaged = path.join(stateDir, "desktop", "node_modules", "@openai",
    "codex-" + process.platform + "-" + process.arch, "vendor", arch + "-" + platform[process.platform], "bin", bin);
  fs.mkdirSync(path.dirname(packaged), { recursive: true });
  fs.writeFileSync(packaged, "");
  assert.equal(codexLaunchOptions(stateDir, env).binaryPath, packaged);
  for (const profile of ["debug", "release"]) {
    fs.mkdirSync(path.join(dir, profile), { recursive: true });
    const built = path.join(dir, profile, bin);
    fs.writeFileSync(built, "");
    assert.equal(codexLaunchOptions(stateDir, env).binaryPath, built);
  }
  const override = codexLaunchOptions(stateDir, { ...env, STARK_CODEX_BIN: "custom command" });
  assert.equal(override.binaryPath, "custom command");
  assert.equal(override.env.CODEX_HOME, "custom");
});

test("the index persists only desktop-owned IDs, working directories and confirmed selections", async t => {
  const { sessions, stateDir, sessionId, engine } = setup(t);
  const { sessionId: created } = await sessions.create({ cwd: stateDir, modelId: "m1", rules: "PRIVATE_RULE" });
  assert.equal(created, sessionId);
  engine.setOption = async () => { throw new Error("model rejected"); };
  const change = { sessionId, configId: "model", value: "m2" };
  await assert.rejects(sessions.configure(change), /model rejected/);
  assert.equal(sessions.get(sessionId).modelId, "m1");
  engine.setOption = async () => ({ configOptions: [{ id: "reasoning_effort", currentValue: "low" }] });
  await sessions.configure(change);
  engine.sendPrompt = async opts => ({ text: opts.text });
  assert.deepEqual(await sessions.send({ sessionId, text: "PRIVATE_PROMPT" }), { text: "PRIVATE_PROMPT" });
  assert.doesNotMatch(fs.readFileSync(sessions.file, "utf8"), /PRIVATE/);
  const fresh = new CodexSessions({ stateDir, engine: new EventEmitter(), broadcast: () => {} });
  assert.deepEqual(fresh.list(), [sessions.get(sessionId)]);
  assert.equal(fresh.get(sessionId).modelId, "m2");
  assert.equal(fresh.get(sessionId).reasoningEffort, "low");
  assert.throws(() => fresh.get("codex:from-external-cli"), /找不到/);
  await assert.rejects(sessions.send({ sessionId: "codex:other", text: "hello" }), /找不到/);
  engine.archive = async () => { throw new Error("busy"); };
  assert.deepEqual(await sessions.remove(sessionId), { ok: false, error: "busy" });
  assert.equal(sessions.list().length, 1);
  engine.archive = async id => assert.equal(id, sessionId);
  assert.deepEqual(await sessions.remove(sessionId), { ok: true });
  assert.deepEqual(sessions.list(), []);
});

test("one recent list, stable Grok IDs, independent Codex approvals and usage", async t => {
  const { sessions, engine, calls, sessionId } = setup(t);
  assert.equal(isCodexSession(sessionId), true);
  assert.equal(isCodexSession("thread-one"), false);
  assert.equal(isCodexSession("dsbot:thread-one"), false);
  const grok = [{ sessionId: "thread-one", lastActiveAt: "2026-01-01T00:00:00Z" }];
  const codex = [{ sessionId, updatedAt: "2026-01-02T00:00:00Z" }];
  assert.deepEqual(mergeSessions(grok, codex, 1), codex);
  assert.deepEqual(mergeSessions(grok, codex, 2), [...codex, ...grok]);
  assert.deepEqual(mergeSessions(grok, [], 1), grok);
  const payload = { sessionId, rpcId: 2 ** 40 };
  engine.emit("permission-request", payload);
  engine.emit("permission-resolved", payload);
  engine.emit("token-usage", { sessionId, tokenUsage: { total: { inputTokens: 8 } } });
  assert.deepEqual(calls, [["acp:permission-request", payload], ["acp:permission-resolved", payload]]);
  assert.equal(sessions.usage.get(sessionId).total.inputTokens, 8);
});
