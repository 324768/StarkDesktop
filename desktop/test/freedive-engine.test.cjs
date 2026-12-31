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

test("short Chinese questions, keys and scrolling stay local with explicit target approval", async () => {
  const { options, calls, prompts } = fixture();
  const local = text => runInstruction({ ...options, planner: null, text });
  assert.match(await local("请问现在几点了？"), /\d+:\d+/);
  assert.equal(await local("请帮我看看当前有哪些窗口？"), win.title);
  for (const [text, value] of [["在记事本里按下回车键", "enter"], ["在记事本按 Ctrl + F", "ctrl+f"],
    ["在记事本中按左方向键", "left"], ["在记事本向下滚动", "down"], ["在记事本里往上滚动", "up"]]) {
    assert.equal(await local(text), "OK");
    assert.equal(calls.at(-1).key || calls.at(-1).direction, value);
    assert.equal(calls.at(-1).hwnd, win.hwnd);
    assert.match(prompts.at(-1), /测试 - 记事本/);
  }
  assert.equal(prompts.length, 5);
  for (const s of ["在记事本按Alt+F4", "在记事本输入你好，然后按回车", "切换到记事本并输入你好",
    "在记事本点击查找然后输入“关键词”", "按下回车键"]) {
    assert.equal(localCommand(s), null);
  }
  assert.equal(localCommand("在记事本输入“你好，然后按回车”").text, "“你好，然后按回车”");
});

test("optional greetings never send a greeting or a built-in request to a model", async () => {
  const { options, calls, requests, prompts } = fixture();
  for (const text of ["你好！", "在吗？", "hi Freedive", "Stark，你好", "S.T.A.R.K."]) {
    assert.equal(await runInstruction({ ...options, text }), "在。");
  }
  assert.match(await runInstruction({ ...options, text: "嗨，Freedive！请问现在几点了？" }), /\d+:\d+/);
  assert.equal(await runInstruction({ ...options, text: "你好帮我打开记事本" }), "OK");
  assert.equal(await runInstruction({ ...options, text: "Stark，请在记事本中输入 你好！" }), "OK");
  assert.equal(calls.at(-1).text, "你好！");
  assert.deepEqual(calls.map(a => a.op), ["open", "windows", "type"]);
  assert.equal(requests.length, 0);
  assert.equal(prompts.length, 1);
  for (const text of ["你好，不要打开记事本", "Freedive Desktop", "history", "你好像不对", "hiopen notepad", "你好，打开记事本并输入文字"]) {
    assert.equal(localCommand(text), null);
  }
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

test("identical desktop observations get a chance to replan before the 12-step limit", async () => {
  for (const op of ["windows", "inspect"]) {
    const setup = op === "inspect" ? [{ op: "windows" }] : [];
    const { options, prompts, calls, requests } = fixture([
      ...setup, ...Array.from({ length: 12 }, (_, n) => ({ op, hwnd: win.hwnd, note: n })),
    ]);
    await assert.rejects(runInstruction(options), /连续.*4.*没有变化/);
    assert.equal(calls.length, setup.length + 4);
    assert.equal(prompts.length, setup.length + 1);
    assert.match(prompts.at(-1), /本次任务.*相同/);
    assert.equal(requests.length, calls.length);
    assert.equal(requests.filter(r => r.feedback).length, 1);
    assert.match(requests.at(-1).feedback, /3.*没有变化/);
  }
});

test("the planner can finish after feedback but cannot skip an approval or trigger an automatic write", async () => {
  const reads = Array.from({ length: 3 }, () => ({ op: "windows" }));
  const done = fixture([...reads, { op: "done", text: "未找到目标" }]);
  assert.equal(await runInstruction(done.options), "未找到目标");
  assert.ok(done.requests.at(-1).feedback);
  assert.equal(done.calls.length, 3);
  const denied = fixture([...reads, { op: "type", hwnd: win.hwnd, text: "demo" }]);
  denied.options.confirm = async () => denied.calls.length < 3;
  await assert.rejects(runInstruction(denied.options), /拒绝/);
  assert.deepEqual(denied.calls.map(c => c.op), ["windows", "windows", "windows"]);
});

test("slow loads, different windows and intervening actions start a fresh observation sequence", async () => {
  const other = { hwnd: "20", title: "第二个窗口" };
  const inspect = hwnd => ({ op: "inspect", hwnd });
  const sequence = [
    { op: "windows" }, inspect(win.hwnd), inspect(win.hwnd), inspect(win.hwnd),
    inspect(win.hwnd), inspect(other.hwnd), inspect(other.hwnd),
    { op: "click", hwnd: other.hwnd, id: control.id },
    inspect(other.hwnd), inspect(other.hwnd), { op: "done", text: "完成" },
  ];
  const { options, requests, prompts } = fixture(sequence);
  const calls = [];
  options.execute = async a => {
    calls.push(a.op);
    if (a.op === "windows") return { windows: [win, other] };
    if (a.op === "inspect") return { controls: calls.length < 5 ? [] : [control] };
    return { text: "OK" };
  };
  assert.equal(await runInstruction(options), "完成");
  assert.equal(calls.filter(op => op === "click").length, 1);
  assert.equal(prompts.length, 5); // Windows, first target, changed content, second target, click.
  assert.deepEqual(requests.flatMap((r, i) => r.feedback ? [i] : []), [4]);
});

test("changed results require approval before sharing and identical writes always ask", async () => {
  for (const op of ["windows", "inspect"]) {
    const read = op === "windows" ? { op } : { op, hwnd: win.hwnd };
    const setup = op === "windows" ? [] : [{ op: "windows" }];
    const { options, requests } = fixture([...setup, read, read, read, { op: "done", text: "no" }]);
    let count = 0, confirmed = 0;
    options.execute = async action => {
      const changed = action.op === op && ++count === 3;
      return action.op === "windows" ? { windows: [changed ? { ...win, title: "private" } : win] } :
        { controls: [changed ? { ...control, name: "private" } : control] };
    };
    options.confirm = async prompt => {
      confirmed++;
      return !prompt.includes("已变化");
    };
    await assert.rejects(runInstruction(options), /拒绝/);
    assert.equal(confirmed, setup.length + 2);
    assert.equal(JSON.stringify(requests).includes("private"), false);
  }
  const type = { op: "type", hwnd: win.hwnd, text: "X" };
  const f = fixture([{ op: "windows" }, type, type, { op: "done", text: "完成" }]);
  await runInstruction(f.options);
  assert.equal(f.prompts.filter(p => p.includes("输入以下文字")).length, 2);
});

test("read permission stays within one task, target window and provider", async () => {
  const windows = { op: "windows" };
  const inspect = { op: "inspect", hwnd: win.hwnd };
  const done = { op: "done", text: "完成" };
  const { options, prompts } = fixture([windows, inspect, windows, inspect, done, windows, inspect, done]);
  let n = 0;
  options.execute = async action => action.op === "windows"
    ? { windows: [{ ...win, title: n++ ? "新标题" : win.title }] }
    : { controls: [control] };
  await runInstruction(options);
  assert.equal(prompts.length, 4);
  assert.match(prompts[2], /已变化/);
  assert.match(prompts[3], /新标题/);
  await runInstruction(options);
  assert.equal(prompts.length, 6);

  const rotated = fixture([windows, windows, done]);
  rotated.options.execute = async () => {
    rotated.options.planner.label = "另一个服务";
    return { windows: [win] };
  };
  await assert.rejects(runInstruction(rotated.options), /服务配置已变更/);
  assert.equal(rotated.prompts.length, 1);
  assert.equal(rotated.requests.length, 1);
});

test("the elapsed time updates only while waiting for a plan", async t => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"] });
  let resolve;
  const { options } = fixture();
  const logs = [];
  options.log = text => logs.push(text);
  options.planner.next = () => new Promise(done => { resolve = done; });
  const pending = runInstruction(options);
  t.mock.timers.tick(2000);
  assert.match(logs.at(-1), /第 1 步 · 2 秒/);
  resolve({ op: "done", text: "好" });
  await pending;
  const count = logs.length;
  t.mock.timers.tick(2000);
  assert.equal(logs.length, count);
});

test("explicit polling can wait for a slow target within the original step budget", async () => {
  const reads = Array.from({ length: 12 }, () => ({ op: "windows" }));
  const { options, requests } = fixture([...reads.slice(0, 6), { op: "done", text: "出现了" }]);
  options.text = "等待下载窗口出现后告诉我";
  options.execute = async () => ({ windows: requests.length < 6 ? [] : [win] });
  assert.equal(await runInstruction(options), "出现了");
  const polling = fixture(reads);
  await assert.rejects(runInstruction({ ...polling.options, text: "Wait for the download" }), /12 步/);
  assert.equal(polling.calls.length, 12);
  assert.equal(polling.prompts.length, 1);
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

test("50 consecutive approvals, cancellations and refusals cannot authorize a later task", async () => {
  const { options, calls } = fixture();
  const closed = new Set();
  const engine = createWindowsEngine({ isAvailable: () => true, execute: options.execute,
    closeReaders: signal => closed.add(signal) });
  let previous, allowed = 0;
  for (let i = 0; i < 50; i++) {
    const events = [];
    const task = { text: "在记事本里输入编号" + i, onEvent: e => events.push(e) };
    assert.ok(engine.runTask(task).ok);
    await tick();
    const { prompt, confirmationId } = events.at(-1);
    assert.ok(confirmationId);
    assert.notEqual(confirmationId, previous);
    assert.deepEqual(engine.getStatus().pendingConfirmation, { prompt, confirmationId });
    assert.equal(engine.respondConfirm(true, previous).ok, false);
    assert.equal(engine.respondConfirm(true).ok, false);
    if (i % 3 === 0) assert.ok(engine.stopTask().stopped);
    else {
      const allow = i % 3 === 1;
      assert.ok(engine.respondConfirm(allow, confirmationId).ok);
      if (allow) allowed++;
    }
    assert.equal(engine.respondConfirm(true, confirmationId).ok, false);
    await tick();
    assert.equal(engine.getStatus().pendingConfirmation, undefined);
    assert.equal(events.filter(e => e.type === "exit").length, 1);
    assert.equal(closed.size, i + 1);
    assert.equal(calls.filter(a => a.op === "type").length, allowed);
    previous = confirmationId;
  }
});

test("explicit rejection and failed writes never offer draft restoration", async () => {
  const engine = createWindowsEngine({
    isAvailable: () => true,
    execute: async ({ op }) => {
      if (op === "windows") return { windows: [win] };
      throw new Error("write outcome unknown");
    },
  });
  for (const allow of [false, true]) {
    const events = [];
    const result = engine.runTask({ text: "在记事本输入 X", onEvent: e => events.push(e) });
    assert.equal(result.ok, true);
    await tick();
    assert.equal(engine.respondConfirm(allow, events.at(-1).confirmationId).ok, true);
    await tick();
    assert.equal(events.at(-1).errorKind, "runtime");
    assert.match(events.at(-1).error, allow ? /unknown/ : /拒绝/);
  }
});

test("an unavailable explicit DeepSeek selection never falls through to an unrelated provider", async () => {
  const engine = createWindowsEngine({ isAvailable: () => true });
  const events = [];
  engine.runTask({ text: "执行测试任务", skydiveCfg: { windowsProvider: "deepseek" },
    onEvent: e => events.push(e) });
  await tick();
  assert.match(events.at(-1).error, /DeepSeek/);
  assert.equal(events.at(-1).errorKind, "planning");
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
    if (backend === "chat_completions") payload.choices[0].finish_reason = "length";
    if (backend === "messages") payload.stop_reason = "max_tokens";
    if (backend === "responses") payload.status = "incomplete";
    await assert.rejects(planner.next({}, signal), /完整/);
    proxy.routes.clear();
    await assert.rejects(planner.next({}, signal), /变更/);
  }
});
