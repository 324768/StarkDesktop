const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter, once } = require("node:events");
const { setImmediate: tick } = require("node:timers/promises");
const { CodexEngine, CODEX_PERMISSION_BASE } = require("../electron/codex-engine.cjs");

const sessionId = "codex:thread-1";
const threadId = "thread-1";
const model = {
  model: "one", isDefault: true, defaultReasoningEffort: "medium",
  supportedReasoningEfforts: [{ reasoningEffort: "medium" }, { reasoningEffort: "high" }],
};
const auth = { requiresOpenaiAuth: true, account: { type: "chatgpt", email: "private@example.com" } };

class Transport extends EventEmitter {
  calls = [];
  responses = [];
  handlers = {
    "account/read": () => auth,
    "config/read": () => ({ config: { model: "two", model_reasoning_effort: "high", privateKey: "secret" } }),
    "model/list": ({ cursor }) => cursor
      ? { data: [{ ...model, model: "two", isDefault: false }] }
      : { data: [model], nextCursor: "more" },
    "thread/start": params => ({ thread: { id: threadId }, model: params.model || "one" }),
    "thread/resume": params => ({ thread: { id: params.threadId }, model: params.model || "one" }),
    "turn/start": () => ({ turn: { id: "turn", status: "inProgress" } }),
    "thread/archive": () => ({}),
    "turn/interrupt": () => ({}),
  };

  async request(method, params) {
    this.calls.push({ method, params });
    if (!this.handlers[method]) throw new Error("unexpected method: " + method);
    return this.handlers[method](params);
  }

  respond(id, result, error) { this.responses.push({ id, result, error }); }
  shutdown() { this.emit("exit"); }

  notify(method, params) {
    this.emit("notification", { method, params: { threadId, ...params } });
  }

  approve(id) {
    this.emit("request", {
      id, method: "item/commandExecution/requestApproval",
      params: { threadId, turnId: "turn", command: "ls", itemId: "exec" },
    });
  }

  complete(status = "completed", id = "turn") {
    this.notify("turn/completed", { turn: { id, status } });
  }
}

function setup() {
  const transport = new Transport();
  const engine = new CodexEngine({ root: "/project", binaryPath: "local-codex", transport });
  return { engine, transport };
}

test("info honors CLI config, refreshes login, redacts account details and permits custom providers", async () => {
  const { engine, transport } = setup();
  transport.handlers["account/read"] = () => ({ requiresOpenaiAuth: true, account: null });
  assert.match((await engine.info()).error, /codex login/);
  transport.handlers["account/read"] = () => auth;
  const [info, again] = await Promise.all([engine.info(), engine.info()]);
  assert.equal(info, again);
  assert.equal(info.currentModelId, "two");
  assert.equal(info.models[1].defaultReasoningEffort, "high");
  assert.equal(info.models.length, 2);
  assert.equal(info.account, "chatgpt");
  assert.doesNotMatch(JSON.stringify(info), /private@example|secret/);
  transport.handlers["account/read"] = () => ({ requiresOpenaiAuth: false, account: null });
  transport.handlers["config/read"] = () => ({ config: { model: "custom" } });
  const custom = await engine.info();
  assert.equal(custom.error, undefined);
  assert.equal(custom.currentModelId, "custom");
  assert.equal(custom.models[0].modelId, "custom");
});

test("missing app-server suggests the local package and an explicit executable override", async () => {
  const { engine, transport } = setup();
  transport.handlers["account/read"] = () => { throw Object.assign(new Error("missing"), { code: "ENOENT" }); };
  const info = await engine.info();
  assert.equal(info.running, false);
  assert.match(info.error, /npm --prefix desktop install.*STARK_CODEX_BIN/);
});

test("new sessions use manual workspace approvals and send model and effort only to the selected thread", async () => {
  const { engine, transport } = setup();
  const session = await engine.newSession({ cwd: "/custom", rules: "rule" });
  assert.equal(session.sessionId, sessionId);
  assert.deepEqual(transport.calls.at(-1).params, {
    cwd: "/custom", model: undefined, developerInstructions: "rule", sandbox: "workspace-write",
    approvalPolicy: "on-request", approvalsReviewer: "user",
  });
  await engine.setOption({ sessionId, configId: "model", value: "two" });
  await engine.setOption({ sessionId, configId: "reasoning_effort", value: "high" });
  await assert.rejects(engine.setOption({ sessionId, configId: "model", value: "grok" }));
  await assert.rejects(engine.sendPrompt({ sessionId: "other", text: "never" }));
  const updates = [];
  engine.on("notification", ev => updates.push(ev));
  const sending = engine.sendPrompt({ sessionId, text: "question" });
  await assert.rejects(engine.sendPrompt({ sessionId, text: "duplicate" }));
  await tick();
  assert.deepEqual(transport.calls.at(-1), {
    method: "turn/start",
    params: { threadId, model: "two", effort: "high", input: [{ type: "text", text: "question", text_elements: [] }] },
  });
  transport.notify("item/agentMessage/delta", { turnId: "stale", itemId: "i", delta: "ignore" });
  transport.notify("item/agentMessage/delta", { turnId: "turn", itemId: "i", delta: "answer" });
  transport.complete("completed", "previous");
  await tick();
  assert.equal(engine.turns.size, 1);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].params.sessionId, sessionId);
  assert.equal(updates[0].params.update.content.text, "answer");
  transport.complete();
  assert.deepEqual(await sending, { stopReason: "end_turn" });
  assert.deepEqual(await engine.archive(sessionId), { ok: true });
  assert.deepEqual(transport.calls.at(-1), { method: "thread/archive", params: { threadId } });
});

test("early events wait for the turn ID and failed turns reject even if turn/start succeeded", async () => {
  const { engine, transport } = setup();
  transport.handlers["turn/start"] = () => {
    transport.complete("interrupted", "other");
    transport.notify("error", { turnId: "turn", error: { message: "failed model" }, willRetry: false });
    transport.complete("failed");
    return { turn: { id: "turn", status: "inProgress" } };
  };
  await assert.rejects(engine.sendPrompt({ sessionId, text: "hello" }), /failed model/);
  assert.equal(engine.turns.size, 0);
});

test("cancellation during startup interrupts the acknowledged turn once and waits for completion", async () => {
  const { engine, transport } = setup();
  let ack;
  transport.handlers["turn/start"] = () => new Promise(resolve => { ack = resolve; });
  const sending = engine.sendPrompt({ sessionId, text: "hello" });
  await tick();
  await engine.cancel(sessionId);
  ack({ turn: { id: "turn" } });
  await tick();
  await engine.cancel(sessionId);
  assert.deepEqual(transport.calls.filter(c => c.method === "turn/interrupt"), [
    { method: "turn/interrupt", params: { threadId, turnId: "turn" } },
  ]);
  assert.equal(engine.turns.size, 1);
  transport.complete("interrupted");
  assert.deepEqual(await sending, { stopReason: "cancelled" });
  const immediate = engine.sendPrompt({ sessionId, text: "never" });
  await engine.cancel(sessionId);
  assert.deepEqual(await immediate, { stopReason: "cancelled" });
  assert.equal(transport.calls.filter(c => c.method === "turn/start").length, 1);
});

test("approvals preserve opaque RPC IDs, resolve once, and fail closed when stale or unsupported", async () => {
  const { engine, transport } = setup();
  const resolved = [];
  engine.on("permission-resolved", payload => resolved.push(payload.rpcId));
  const sending = engine.sendPrompt({ sessionId, text: "hello" });
  await tick();
  const approval = async id => {
    const pending = once(engine, "permission-request");
    transport.approve(id);
    return (await pending)[0].rpcId;
  };
  const first = await approval("opaque");
  assert.ok(first >= CODEX_PERMISSION_BASE);
  assert.equal(engine.respondPermission({ rpcId: first, optionId: "accept" }).ok, true);
  assert.equal(engine.respondPermission({ rpcId: first, optionId: "accept" }).ok, false);
  const second = await approval(0);
  transport.notify("serverRequest/resolved", { requestId: 0 });
  assert.equal(engine.respondPermission({ rpcId: second, optionId: "accept" }).ok, false);
  const third = await approval(5);
  await engine.cancel(sessionId);
  transport.complete("interrupted");
  await sending;
  assert.deepEqual(resolved, [first, second, third]);
  transport.approve("late");
  transport.emit("request", { id: 7, method: "unsupported", params: {} });
  assert.deepEqual(transport.responses.map(r => [r.id, r.result?.decision]), [
    ["opaque", "accept"], [5, "cancel"], ["late", "cancel"], [7, undefined],
  ]);
  assert.match(transport.responses.at(-1).error, /unsupported/i);
});

test("disconnect rejects active turns, invalidates approvals and resumes once without retrying a prompt", async () => {
  const { engine, transport } = setup();
  await engine.loadSession({ sessionId, cwd: "/project", modelId: "two", reasoningEffort: "high" });
  const sending = engine.sendPrompt({ sessionId, text: "first" });
  await tick();
  const pending = once(engine, "permission-request");
  transport.approve(8);
  const [req] = await pending;
  transport.emit("exit", new Error("connection lost"));
  await assert.rejects(sending, /connection lost/);
  assert.equal(engine.respondPermission({ rpcId: req.rpcId, optionId: "accept" }).ok, false);
  const [a, b] = await Promise.all([engine.loadSession({ sessionId }), engine.loadSession({ sessionId })]);
  assert.deepEqual(a, b);
  assert.equal(a.models.currentModelId, "two");
  assert.equal(a.configOptions[1].currentValue, "high");
  assert.equal(transport.calls.filter(c => c.method === "turn/start").length, 1);
  const resumes = transport.calls.filter(c => c.method === "thread/resume");
  assert.equal(resumes.length, 2);
  assert.equal(resumes[1].params.cwd, "/project");
});

test("history pages are chronological and fall back to thread/read on legacy app servers", async () => {
  const { engine, transport } = setup();
  const turn = id => ({ id, items: [{ id, type: "agentMessage", text: id }] });
  transport.handlers["thread/turns/list"] = ({ cursor, sortDirection, itemsView }) => {
    assert.equal(sortDirection, "asc");
    assert.equal(itemsView, "full");
    return cursor ? { data: [turn("second")] } : { data: [turn("first")], nextCursor: "more" };
  };
  assert.deepEqual((await engine.readHistory(sessionId)).map(m => m.text), ["first", "second"]);
  transport.handlers["thread/turns/list"] = () => { throw Object.assign(new Error("old CLI"), { code: -32601 }); };
  transport.handlers["thread/read"] = () => ({ thread: { turns: [turn("legacy")] } });
  assert.equal((await engine.readHistory(sessionId))[0].text, "legacy");
  transport.handlers["thread/turns/list"] = () => { throw new Error("not materialized yet"); };
  assert.deepEqual(await engine.readHistory(sessionId), []);
});
