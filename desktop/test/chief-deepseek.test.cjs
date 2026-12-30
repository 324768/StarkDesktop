const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { BotRuntime } = require("../electron/bot-runtime.cjs");

const opts = { modelId: "deepseek-flash", system: "plan", input: "task" };

function fixture(t) {
  const bridge = new EventEmitter();
  const calls = [], requests = [];
  const deepSeekBot = {
    proxy: {
      routes: new Map([["deepseek", "https://api.deepseek.com"]]),
      getProxyBaseUrl: id => id === "deepseek" ? "http://127.0.0.1:4321/bot" : null,
    },
    prepare: async () => "deepseek-flash",
    start: async args => {
      calls.push(["new", args.rules]);
      return { sessionId: "dsbot:role" };
    },
    send: async args => {
      calls.push(["send", args.rules, args.sessionId]);
      runtime.receive({ params: { sessionId: args.sessionId, update: {
        sessionUpdate: "agent_message_chunk", content: { text: "Result" },
      } } });
      return { stopReason: "end_turn" };
    },
  };
  t.mock.method(globalThis, "fetch", async (url, { body, headers }) => {
    requests.push({ url, ...JSON.parse(body), headers });
    if (requests.length === 1) return new Response(null, { status: 502 });
    return Response.json({ choices: [{ message: { content: '{"assignments":[]}' } }] });
  });
  const runtime = new BotRuntime({
    bridge, deepSeekBot,
    readStore: () => assert.fail("must not consult the primary provider"),
  });
  const signal = new AbortController().signal;
  return { runtime, calls, requests, deepSeekBot, signal };
}

test("Chief plans and retries through the isolated DeepSeek proxy without switching providers", async t => {
  const { runtime, requests, signal } = fixture(t);
  const retries = [];
  const result = await runtime.plan({ ...opts, signal, onRetry: code => retries.push(code) });
  assert.equal(result, '{"assignments":[]}');
  assert.deepEqual(retries, [502]);
  assert.deepEqual(requests.map(r => r.stream), [false, true]);
  for (const req of requests) {
    assert.equal(req.model, "deepseek-flash");
    assert.equal(req.url, "http://127.0.0.1:4321/bot/chat/completions");
    assert.equal(req.headers.Authorization, undefined);
    assert.deepEqual(req.messages.map(m => m.content), ["plan", "task"]);
  }
});

test("unavailable DeepSeek credentials or proxy never fall back to the main agent", async t => {
  const { runtime, deepSeekBot, requests, signal } = fixture(t);
  deepSeekBot.proxy.routes.clear();
  await assert.rejects(runtime.plan({ ...opts, signal }), /DeepSeek/);
  deepSeekBot.prepare = async () => { throw new Error("no account"); };
  await assert.rejects(runtime.plan({ deepSeekBot: true, signal }), /no account/);
  assert.deepEqual(requests, []);
});

test("a DeepSeek worker and Chief use their own roles and stale primary sessions are replaced", async t => {
  const { runtime, calls, signal } = fixture(t);
  const sessions = [];
  const onSession = id => sessions.push(id);
  assert.equal(await runtime.turn({ ...opts, signal, rules: "文案高手" }), "Result");
  assert.equal(await runtime.turn({ ...opts, signal, sessionId: "old", rules: "Chief", onSession }), "Result");
  assert.equal(await runtime.turn({ ...opts, signal, sessionId: sessions[0], rules: "Chief", onSession }), "Result");
  assert.deepEqual(sessions, ["dsbot:role"]);
  assert.deepEqual(calls, [
    ["new", "文案高手"], ["send", "文案高手", "dsbot:role"],
    ["new", "Chief"], ["send", "Chief", "dsbot:role"], ["send", "Chief", "dsbot:role"],
  ]);
});

test("raw sends reject wrong-provider sessions in both directions before sending any prompt", async t => {
  const { runtime, calls, signal } = fixture(t);
  await assert.rejects(runtime.send({ ...opts, signal, sessionId: "old" }), /会话/);
  await assert.rejects(runtime.send({ modelId: "other", sessionId: "dsbot:old", signal }), /会话/);
  assert.deepEqual(calls, []);
});
