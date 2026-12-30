const test = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate: tick } = require("node:timers/promises");
const { createWindowsEngine, runInstruction, localCommand } = require("../electron/freedive-engine.cjs");
const { createPlanner } = require("../electron/freedive-planner.cjs");

const win = { hwnd: "10", title: "测试 - 记事本" };
const control = { name: "完成", type: "Button", id: "b1" };
function fixture(actions = []) {
  const prompts = [], calls = [], requests = [];
  const execute = async a => {
    calls.push(a);
    if (a.op === "windows") return { windows: [win] };
    if (a.op === "inspect") return { controls: [control] };
    return { text: "OK", title: "unapproved updated title" };
  };
  const options = {
    text: "请完成任务", signal: new AbortController().signal, cfg: { mouseSpeed: "instant" },
    confirm: async question => { prompts.push(question); return true; },
    log: () => {}, execute, planner: {
      label: "测试模型", next: async data => { requests.push(data); return actions.shift(); },
    },
  };
  return { prompts, calls, requests, options };
}

test("built-ins do not need a provider and arbitrary paths cannot be launched", async () => {
  const { options, calls, requests, prompts } = fixture();
  assert.equal(await runInstruction({ ...options, text: "请帮我打开记事本！" }), "OK");
  assert.deepEqual(calls, [{ op: "open", app: "notepad" }]);
  assert.equal(localCommand("打开 C:\\nothing.cmd"), null);
  assert.equal(await runInstruction({ ...options, text: "列出窗口" }), win.title);
  assert.equal(await runInstruction({ ...options, text: "在记事本里输入 你好！" }), "OK");
  assert.match(prompts[0], /测试 - 记事本[\s\S]*你好！/);
  assert.deepEqual(calls.map(a => a.op), ["open", "windows", "windows", "type"]);
  assert.equal(calls.at(-1).title, win.title);
  assert.equal(requests.length, 0);
});

test("an ambiguous target is never used", async () => {
  const { options } = fixture();
  options.execute = async () => ({ windows: [win, { hwnd: "25", title: "示例 - 记事本" }] });
  await assert.rejects(runInstruction({ ...options, text: "切换到记事本" }), /多个/);
});

test("model observations require approval, actions resolve only observed windows and controls", async () => {
  const { options, prompts, calls, requests } = fixture([
    { op: "windows" }, { op: "inspect", hwnd: win.hwnd }, { op: "click", hwnd: win.hwnd, id: control.id },
    { op: "done", text: "已点击" },
  ]);
  assert.equal(await runInstruction(options), "已点击");
  assert.equal(prompts.length, 3);
  assert.match(prompts[0], /标题列表.*测试模型/);
  assert.match(prompts[1], /可见控件名称/);
  assert.match(prompts[2], /点击「完成」/);
  assert.deepEqual(calls.map(a => a.op), ["windows", "inspect", "click"]);
  assert.equal(requests[0].steps.length, 0);
  assert.equal(JSON.stringify(requests).includes("unapproved updated title"), false);
  for (const action of [{ op: "shell" }, { op: "open", app: "__proto__" }, { op: "click", hwnd: win.hwnd, id: "unknown" }]) {
    const bad = fixture([{ op: "windows" }, action]);
    await assert.rejects(runInstruction(bad.options), /不可用|可用范围/);
    assert.equal(bad.calls.length, 1);
  }
});

test("a refusal blocks querying titles, reusing a stale confirmation, and input", async () => {
  const { calls, options } = fixture([{ op: "windows" }]);
  options.confirm = async () => false;
  await assert.rejects(runInstruction(options), /拒绝/);
  assert.deepEqual(calls, []);
  const engine = createWindowsEngine({ isAvailable: () => true, execute: options.execute });
  const events = [];
  assert.equal(engine.runTask({ text: "打开记事本", computerUse: { anyAppControl: false } }).ok, false);
  assert.equal(engine.runTask({ text: "在记事本输入 你好", onEvent: e => events.push(e) }).ok, true);
  await tick();
  assert.equal(events.at(-1).type, "confirm");
  assert.equal(engine.getStatus().runningTask, true);
  assert.equal(engine.runTask({ text: "现在几点" }).ok, false);
  assert.equal(engine.stopTask().stopped, true);
  assert.equal(engine.respondConfirm(true).ok, false);
  assert.equal(engine.getStatus().runningTask, false);
  await tick();
  assert.equal(events.length, 2);
  assert.equal(events.at(-1).errorKind, "cancelled");
  assert.deepEqual(calls.map(a => a.op), ["windows"]);
});

test("switch providers on rate limit only with consent and before observing the desktop", async () => {
  const { options, prompts } = fixture();
  const limited = () => { throw Object.assign(new Error("限流"), { status: 429 }); };
  let switched = 0;
  options.planner.next = limited;
  options.fallback = () => {
    switched++;
    return { next: async () => ({ op: "done", text: "DeepSeek" }) };
  };
  await assert.rejects(runInstruction({ ...options, confirm: () => false }), /拒绝/);
  assert.equal(switched, 0);
  assert.equal(await runInstruction(options), "DeepSeek");
  assert.match(prompts[0], /429.*DeepSeek/);
  options.planner.next = data => data.steps.length ? limited() : { op: "windows" };
  await assert.rejects(runInstruction(options), /限流/);
  assert.equal(switched, 1);
});

test("each provider protocol uses its selected local route without exposing sealed keys", async () => {
  for (const [backend, endpoint, payload] of [
    ["chat_completions", "/chat/completions", { choices: [{ message: { content: '{"op":"windows"}' } }] }],
    ["responses", "/responses", { output: [{ content: [{ type: "output_text", text: '{"op":"windows"}' }] }] }],
    ["messages", "/messages", { content: [{ type: "text", text: '{"op":"windows"}' }] }],
  ]) {
    const p = { id: "test", quickId: "openai", apiBackend: backend, models: ["model"], baseUrl: "https://example.invalid", sealedKey: "fixture-secret" };
    const proxy = { routes: new Map([[p.id, p.baseUrl]]), getProxyBaseUrl: () => "http://127.0.0.1:123/route" };
    const planner = createPlanner({ providers: [p], activeProviderId: p.id }, proxy, async (url, options) => {
      assert.equal(url, proxy.getProxyBaseUrl() + endpoint);
      assert.equal(options.redirect, "error");
      assert.doesNotMatch(JSON.stringify(options), /fixture-secret/);
      return Response.json(payload);
    });
    const signal = new AbortController().signal;
    assert.deepEqual(await planner.next({}, signal), { op: "windows" });
    proxy.routes.clear();
    await assert.rejects(planner.next({}, signal), /变更/);
  }
});
