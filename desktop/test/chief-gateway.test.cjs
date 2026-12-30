const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { EventEmitter, once } = require("node:events");
const { ProviderHeaderProxy } = require("../electron/provider-header-proxy.cjs");
const { BotRuntime } = require("../electron/bot-runtime.cjs");
const { ChiefService } = require("../electron/chief-service.cjs");

const task = { scope: "bot", id: "chief", text: "团队分析销售数据" };

async function fixture(t, respond) {
  const requests = [], events = [], turns = [];
  const upstream = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ path: req.url, ...JSON.parse(Buffer.concat(chunks).toString()) });
    respond(res, requests.length, req);
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const proxy = new ProviderHeaderProxy();
  t.after(() => { proxy.stop(); upstream.closeAllConnections(); upstream.close(); });
  await proxy.start();
  const baseUrl = "http://127.0.0.1:" + upstream.address().port + "/v1";
  const provider = { id: "gateway", baseUrl, models: ["default", "selected"], apiBackend: "chat_completions", authMode: "none" };
  const store = { activeProviderId: provider.id, providers: [provider] };
  proxy.setRoutes({ gateway: baseUrl });
  const runtime = new BotRuntime({ bridge: new EventEmitter(), proxy, readStore: () => store });
  const chief = new ChiefService({
    db: {
      readTeam: () => ({ bots: [
        { id: "chief", isMain: true, name: "Chief", modelId: "gateway/selected" },
        { id: "analyst", name: "分析员", role: "分析" },
      ] }),
      readChatLedger: () => [], readMemory: () => ({}), appendChatMessage: () => {},
    },
    plan: opts => runtime.plan(opts),
    turn: async opts => { turns.push(opts.text); return opts.onSession ? "Summary" : "Analysis"; },
    broadcast: (_, { message }) => events.push(structuredClone(message)),
  });
  return { chief, requests, events, turns, proxy };
}

function fail(res, status = 502) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: { message: "sensitive-provider-detail" } }));
}

function streamPlan(res, finish) {
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
  const chunk = (delta, finish_reason = null) => "data: " + JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] }) + "\r\n\r\n";
  const data = Buffer.from(": keepalive\r\n\r\n" + chunk({ reasoning_content: "ignored" }) +
    chunk({ content: '{"assignments":[{"botId":"analyst",' }) + chunk({ content: '"task":"检查销量"}]}' }) +
    (finish ? chunk({}, finish) + "data: [DONE]\r\n\r\n" : ""));
  const split = data.indexOf("检查") + 1;
  res.write(data.subarray(0, split));
  res.end(data.subarray(split));
}

test("a 502 during planning retries the same model as a stream and executes each turn only once", async t => {
  const f = await fixture(t, (res, n) => n === 1 ? fail(res) : streamPlan(res, "stop"));
  const { message } = await f.chief.run(task);
  assert.equal(message.text, "Analysis");
  assert.equal(message.botId, "analyst");
  assert.deepEqual(f.requests.map(r => [r.path, r.model, r.stream]), [
    ["/v1/chat/completions", "selected", false], ["/v1/chat/completions", "selected", true],
  ]);
  assert.deepEqual(f.requests[1].messages, f.requests[0].messages);
  assert.ok(f.events.some(m => /重试/.test(m.progress)));
  assert.equal(f.turns.length, 1);
  assert.equal(f.turns[0], "[CHIEF_ASSIGNMENT]\n检查销量");
});

test("persistent gateway outage stops after the second response and reports no assignments", async t => {
  const f = await fixture(t, res => fail(res));
  const { message } = await f.chief.run(task);
  assert.equal(f.requests.length, 2);
  assert.deepEqual(f.turns, []);
  assert.match(message.error, /未派|未分派/);
  assert.match(message.error, /网关.*502/);
  assert.doesNotMatch(message.error, /额度|sensitive-provider-detail/);
});

test("a cancelled or redirected retry cannot send the planning request again", async t => {
  for (const interrupt of [f => f.chief.stop("bot", "chief"), f => f.proxy.setRoutes({})]) {
    const f = await fixture(t, res => fail(res));
    const send = f.chief.broadcast;
    f.chief.broadcast = (...args) => {
      send(...args);
      if (/重试/.test(f.events.at(-1).progress)) interrupt(f);
    };
    const { message } = await f.chief.run(task);
    assert.equal(f.requests.length, 1);
    assert.match(message.error, /停止|变更/);
    assert.deepEqual(f.turns, []);
  }
});

test("even a valid-looking plan must not execute on an interrupted or length-limited stream", async t => {
  for (const finish of [undefined, "length"]) {
    const f = await fixture(t, (res, n) => n === 1 ? fail(res, 504) : streamPlan(res, finish));
    const { message } = await f.chief.run(task);
    assert.equal(f.requests.length, 2);
    assert.ok(message.error);
    assert.deepEqual(f.turns, []);
  }
});

test("credentials and quota errors are not retried or sent to a different provider", async t => {
  for (const code of [401, 403, 429]) {
    const f = await fixture(t, res => fail(res, code));
    const { message } = await f.chief.run(task);
    assert.equal(f.requests.length, 1);
    assert.match(message.error, new RegExp(String(code)));
    assert.doesNotMatch(message.error, /sensitive-provider-detail/);
    assert.deepEqual(f.turns, []);
  }
});

test("a broken upstream connection is distinguished from a gateway HTTP response", async t => {
  const f = await fixture(t, (_, __, req) => req.socket.destroy());
  const { message } = await f.chief.run(task);
  assert.match(message.error, /连接.*502/);
  assert.doesNotMatch(message.error, /127\.0\.0\.1|socket hang up|额度/);
  assert.deepEqual(f.turns, []);
});
