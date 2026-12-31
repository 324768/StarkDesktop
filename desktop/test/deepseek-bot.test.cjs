const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DeepSeekBot, binding, isBotSession } = require("../electron/deepseek-bot.cjs");
const providers = require("../electron/provider-service.cjs");

const official = "https://api.deepseek.com";
const manual = {
  id: "manual-ds", kind: "deepseek", baseUrl: official + "/v1/",
  authMode: "api_key", apiKey: "fixture-manual", models: ["deepseek-flash"],
};
const quick = {
  id: "stark-quick-deepseek", quickId: "deepseek", baseUrl: official,
  sealedKey: Buffer.from("test-vault").toString("base64"), models: ["deepseek-pro", "deepseek-flash"],
};
const other = { id: "primary", baseUrl: "https://other.invalid", apiKey: "fixture-primary", models: ["gpt-demo"] };
const storage = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => "testing",
  decryptString(data) {
    assert.equal(data.toString(), "test-vault");
    return JSON.stringify({ id: "deepseek", baseUrl: official, key: "fixture-quick" });
  },
};
const store = (...entries) => ({ activeProviderId: other.id, providers: [other, ...entries] });
const selected = (value) => ({ configOptions: [{ id: "model", currentValue: value }] });
const message = { sessionId: "dsbot:one", text: "你好" };

// Keep real provider selection, TOML serialization and event routing. No process,
// network socket, real provider store or keychain is used by this fixture.
function fixture(t, data = store(manual), fetchImpl = async () => assert.fail("unexpected model lookup")) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stark-ds-test-"));
  const home = path.join(root, "bot");
  const events = [];
  const bot = new DeepSeekBot({
    root, home, storage, fetchImpl,
    readStore: () => data,
    broadcast: (channel, payload) => events.push({ channel, payload }),
  });
  t.after(() => {
    bot.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  });
  t.mock.method(bot.proxy, "start", async () => { bot.proxy.port = 12345; return bot.proxy.port; });
  const request = t.mock.method(bot.acp, "request", async (method, args) => {
    if (method === "session/new") return { sessionId: "one" };
    if (method === "session/set_config_option") return selected(args.value);
    if (method === "session/load") return {};
    if (method === "session/prompt") return { stopReason: "end_turn" };
    assert.fail("unexpected ACP method " + method);
  });
  const calls = () => request.mock.calls.map(c => c.arguments);
  return { bot, events, calls, request, config: path.join(home, "config.toml") };
}

test("manual selection takes precedence, otherwise use quick DeepSeek without switching the primary model", () => {
  const data = store(manual, quick);
  const snapshot = structuredClone(data);
  const first = binding(data, storage);
  assert.equal(first.id, quick.id);
  assert.equal(first.authorize("deepseek", new URL(official + "/chat/completions"), "POST"), "Bearer fixture-quick");
  assert.deepEqual(data, snapshot);
  const second = binding({ ...data, activeProviderId: manual.id }, storage);
  assert.equal(second.id, manual.id);
  assert.equal(second.baseUrl, official + "/v1");
  assert.equal(second.authorize("deepseek", new URL(second.baseUrl + "/chat/completions"), "POST"), "Bearer fixture-manual");
  for (const { authorize, baseUrl } of [first, second]) {
    const endpoint = new URL(baseUrl + "/chat/completions");
    assert.throws(() => authorize("primary", endpoint, "POST"));
    assert.throws(() => authorize("deepseek", endpoint, "GET"));
    assert.throws(() => authorize("deepseek", new URL(baseUrl + "/responses"), "POST"));
    assert.throws(() => authorize("deepseek", new URL(other.baseUrl + "/chat/completions"), "POST"));
  }
});

test("no configured official account fails before creating a session or writing config", async (t) => {
  const data = store({ ...manual, baseUrl: other.baseUrl }, { ...quick, sealedKey: "" });
  const { bot, calls, config } = fixture(t, data);
  await assert.rejects(bot.start({}), /DeepSeek.*密钥/);
  assert.deepEqual(calls(), []);
  assert.equal(fs.existsSync(config), false);
  data.providers.push(manual);
  assert.equal((await bot.start({})).sessionId, "dsbot:one");
});

test("manual environment key is used only for authentication and never stored in bot config", async (t) => {
  const envKey = "STARK_DS_TEST_" + process.pid;
  const saved = process.env[envKey];
  t.after(() => {
    if (saved === undefined) delete process.env[envKey];
    else process.env[envKey] = saved;
  });
  process.env[envKey] = "fixture-env";
  const data = store({ ...manual, authMode: "env_key", apiKey: "", envKey });
  const { bot, config, calls } = fixture(t, data);
  await bot.start({});
  const target = new URL(official + "/v1/chat/completions");
  assert.equal(bot.proxy.authorize("deepseek", target, "POST"), "Bearer fixture-env");
  assert.doesNotMatch(fs.readFileSync(config, "utf8") + JSON.stringify(calls()), /fixture-|STARK_DS_TEST_/);
});

test("isolated config pins chat and summary to DeepSeek without writing the key or reusing the workspace route", async (t) => {
  const data = store(quick);
  const before = structuredClone(data);
  const { bot, calls, config, events } = fixture(t, data);
  providers.setBaseUrlRewriter(() => "http://127.0.0.1:1111/workspace");
  t.after(() => providers.setBaseUrlRewriter(null));
  const session = await bot.start({ rules: "团队规则", approvalMode: "ask" });
  assert.equal(session.sessionId, message.sessionId);
  assert.equal(bot.acp.grokHome, path.dirname(config));
  const toml = fs.readFileSync(config, "utf8");
  assert.match(toml, /^default = "deepseek-flash"$/m);
  assert.match(toml, /^session_summary = "deepseek-flash"$/m);
  assert.match(toml, /base_url = "http:\/\/127\.0\.0\.1:12345\//);
  assert.match(toml, /api_key = "local-proxy"/);
  assert.doesNotMatch(toml, /workspace|other\.invalid|api\.deepseek\.com|gpt-demo/);
  const { _meta, mcpServers } = calls()[0][1];
  assert.equal(_meta.modelId, "deepseek-flash");
  assert.match(_meta.systemPromptOverride, /DeepSeek Bot[\s\S]*团队规则/);
  assert.equal(_meta.yoloMode, undefined);
  assert.equal(_meta.autoMode, undefined);
  assert.deepEqual(mcpServers, []);
  assert.deepEqual(await bot.send(message), { stopReason: "end_turn" });
  assert.deepEqual(calls().map(([method]) => method), ["session/new", "session/set_config_option", "session/load", "session/prompt"]);
  assert.equal(calls()[2][1]._meta.noReplay, true);
  assert.match(calls()[2][1]._meta.systemPromptOverride, /DeepSeek/);
  assert.deepEqual(calls()[3][1], { sessionId: "one", prompt: [{ type: "text", text: message.text }] });
  const exposed = toml + JSON.stringify([calls(), session, events]);
  assert.doesNotMatch(exposed, /fixture-|sealedKey/);
  assert.equal(exposed.includes(quick.sealedKey), false);
  assert.deepEqual(data, before);
});

test("DeepSeek-backed team roles keep their own identities on creation and reload", async t => {
  const { bot, calls } = fixture(t);
  const opts = { modelId: "deepseek-flash", botName: "Chief", rules: "你是主控 Chief" };
  await bot.start(opts);
  await bot.send({ ...opts, ...message });
  const prompts = calls().filter(([name]) => ["session/new", "session/load"].includes(name))
    .map(([, args]) => args._meta.systemPromptOverride);
  assert.equal(prompts.length, 2);
  for (const prompt of prompts) {
    assert.match(prompt.split("\n")[0], /Chief/);
    assert.match(prompt, /DeepSeek[\s\S]*你是主控 Chief/);
    assert.doesNotMatch(prompt, /You are DeepSeek Bot/);
  }
  await bot.start({ ...opts, deepSeekBot: true, rules: "团队规则" });
  assert.match(calls().at(-1)[1]._meta.systemPromptOverride, /You are DeepSeek Bot/);
});

test("legacy manual catalog is refreshed once, failed model discovery is sanitized and retryable", async (t) => {
  const data = store({ ...manual, models: ["deepseek-chat", "deepseek-reasoner"] });
  const requests = [];
  const { bot, calls, config } = fixture(t, data, async (url, options) => {
    requests.push([url, options.method, options.headers.Authorization, options.redirect]);
    if (requests.length === 1) return { ok: false, status: 401, json: async () => ({ error: manual.apiKey }) };
    return { ok: true, status: 200, json: async () => ({ data: [{ id: "gpt-demo" }, { id: "deepseek-flash" }] }) };
  });
  await assert.rejects(bot.start({}), (err) => {
    assert.match(err.message, /401/);
    assert.doesNotMatch(err.message, /fixture-/);
    return true;
  });
  assert.deepEqual(calls(), []);
  assert.equal(fs.existsSync(config), false);
  assert.deepEqual(await Promise.all([bot.prepare(), bot.prepare()]), ["deepseek-flash", "deepseek-flash"]);
  assert.deepEqual(requests, Array(2).fill([official + "/models", "GET", "Bearer fixture-manual", "error"]));
  assert.deepEqual(data.providers[1].models, ["deepseek-chat", "deepseek-reasoner"]);
  assert.doesNotMatch(fs.readFileSync(config, "utf8"), /fixture-/);
});

test("wrong or unconfirmed model prevents prompting, including a previously loaded session", async (t) => {
  const { bot, request, calls } = fixture(t);
  await bot.start({});
  for (const response of [selected("gpt-demo"), {}, null]) {
    request.mock.mockImplementationOnce(async () => response);
    await assert.rejects(bot.send(message), /DeepSeek.*未发送/);
  }
  await assert.rejects(bot.send({ ...message, sessionId: "workspace" }), /DeepSeek Bot/);
  assert.equal(calls().filter(([m]) => m === "session/set_config_option").length, 3);
  assert.equal(calls().some(([m]) => m === "session/prompt"), false);
});

test("missing session ID and failed model switch never fall back to the primary agent", async (t) => {
  const { bot, request, calls } = fixture(t);
  request.mock.mockImplementationOnce(async () => ({}));
  await assert.rejects(bot.start({}), /会话创建失败/);
  await bot.start({});
  request.mock.mockImplementationOnce(async () => { throw new Error("model offline"); });
  await assert.rejects(bot.send(message), /model offline/);
  assert.deepEqual(calls().map(([m]) => m), ["session/new", "session/new", "session/set_config_option"]);
});

test("restore suppresses historical updates, retries a failed load and restores again after ACP exits", async (t) => {
  const { bot, calls, request, events } = fixture(t);
  const emit = (sessionId) => bot.acp.emit("notification", { method: "session/update", params: { sessionId } });
  request.mock.mockImplementationOnce(async () => { emit("one"); throw new Error("load failed"); });
  await assert.rejects(bot.send(message), /load failed/);
  assert.deepEqual(events, []);
  request.mock.mockImplementationOnce(async (method, opts) => {
    assert.equal(method, "session/load");
    assert.equal(opts.sessionId, "one");
    assert.equal(opts._meta.modelId, "deepseek-flash");
    assert.match(opts._meta.systemPromptOverride, /恢复规则/);
    emit("one");
    emit("other");
  });
  await bot.send({ ...message, rules: "恢复规则" });
  emit("one");
  assert.deepEqual(events.map(e => [e.channel, e.payload.params.sessionId]), [
    ["acp:notification", "dsbot:other"], ["acp:notification", "dsbot:one"],
  ]);
  bot.acp.emit("exit");
  await bot.send(message);
  assert.deepEqual(calls().map(([m]) => m), [
    "session/load", "session/load", "session/set_config_option", "session/load", "session/prompt",
    "session/load", "session/set_config_option", "session/load", "session/prompt",
  ]);
});

test("cancellation during role restoration prevents a delayed DeepSeek prompt", async (t) => {
  const { bot, request, calls } = fixture(t);
  const controller = new AbortController();
  await bot.start({});
  request.mock.mockImplementation(async (method, args) => {
    if (method === "session/set_config_option") return selected(args.value);
    assert.equal(method, "session/load");
    controller.abort();
    return {};
  });
  await assert.rejects(bot.send({ ...message, signal: controller.signal }), { name: "AbortError" });
  assert.deepEqual(calls().map(([m]) => m), ["session/new", "session/set_config_option", "session/load"]);
});

test("auto mode survives DeepSeek model selection and leaves risk decisions to the backend", async t => {
  const { bot, calls, events } = fixture(t);
  await bot.start({ approvalMode: "auto" });
  await bot.send({ ...message, approvalMode: "auto" });
  const meta = calls().filter(([method]) => ["session/new", "session/load"].includes(method)).map(([, p]) => p._meta);
  assert.equal(meta.length, 2);
  for (const m of meta) {
    assert.equal(m.autoMode, true);
    assert.ok(!m.yoloMode);
    assert.match(m.systemPromptOverride, /do not greet/i);
  }
  bot.acp.emit("permission-request", { rpcId: 6, sessionId: "one", options: [{ kind: "allow_once" }] });
  assert.equal(events.at(-1).channel, "acp:permission-request");
  assert.ok(events.at(-1).payload.botSession);
});

test("repeated bot permission events and cancellation never hide another member's request", async t => {
  const { bot, events } = fixture(t);
  for (const [rpcId, sessionId] of [[5, "one"], [5, "one"], [6, "two"]]) {
    bot.acp.emit("permission-request", { rpcId, sessionId });
  }
  assert.equal(events.length, 2);
  const [a, b] = events.map(event => event.payload.rpcId);
  await bot.cancel("dsbot:one");
  assert.deepEqual(events.at(-1), { channel: "acp:permission-resolved", payload: a });
  assert.equal(bot.respond({ rpcId: a, optionId: "allow" }), false);
  bot.acp.emit("exit");
  assert.deepEqual(events.at(-1), { channel: "acp:permission-resolved", payload: b });
  assert.equal(events.length, 4);
});

test("only known bot sessions can cancel and permission responses stay on the bot bridge", async (t) => {
  const { bot, events } = fixture(t);
  const notify = t.mock.method(bot.acp, "notify", async () => {});
  const reply = t.mock.method(bot.acp, "respondPermission", () => {});
  const unsupported = t.mock.method(bot.acp, "respondAgentRequest", () => {});
  assert.equal(isBotSession("one"), false);
  assert.equal(isBotSession("dsbot:"), false);
  assert.equal(isBotSession(message.sessionId), true);
  await bot.start({});
  await bot.cancel("other:one");
  await bot.cancel("dsbot:unknown");
  await bot.cancel(message.sessionId);
  assert.deepEqual(notify.mock.calls.map(c => c.arguments), [["session/cancel", { sessionId: "one" }]]);
  bot.acp.emit("permission-request", { rpcId: 7, sessionId: "one" });
  bot.acp.emit("permission-request", { rpcId: 8, sessionId: "one" });
  assert.ok(events.every(e => e.channel === "acp:permission-request" && e.payload.sessionId === message.sessionId));
  const [a, b] = events.map(e => e.payload.rpcId);
  assert.ok(a < 0 && b < 0 && a !== b);
  assert.equal(bot.respond({ rpcId: 7, optionId: "allow" }), false);
  assert.equal(bot.respond({ rpcId: b, cancelled: true }), true);
  assert.deepEqual(events.at(-1), { channel: "acp:permission-resolved", payload: b });
  assert.equal(bot.respond({ rpcId: b, optionId: "allow" }), false);
  assert.deepEqual(reply.mock.calls.map(c => c.arguments), [[8, undefined, true]]);
  bot.acp.emit("agent-request", { rpcId: 9 });
  assert.deepEqual(unsupported.mock.calls[0].arguments, [9, null, "Unsupported request"]);
  bot.acp.emit("exit");
  assert.equal(bot.respond({ rpcId: a, optionId: "allow" }), false);
  await bot.cancel(message.sessionId);
  assert.equal(notify.mock.callCount(), 1);
});
