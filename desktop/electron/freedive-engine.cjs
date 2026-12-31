const { setTimeout: wait } = require("node:timers/promises");
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const native = require("./freedive-native.cjs");
const { createPlanner, deepSeekPlanner } = require("./freedive-planner.cjs");

const APPS = {
  calculator: ["计算器", "Calculator", "calc"], notepad: ["记事本", "Notepad"],
  explorer: ["文件资源管理器", "资源管理器", "Explorer"], paint: ["画图", "Paint"],
  settings: ["设置", "系统设置", "Settings"],
};
const label = s => String(s).replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, " ");
const cancelError = () => new Error("已停止");

const keyNames = new Map(Object.entries({
  回车: "enter", 换行: "enter", 制表: "tab", 退出: "escape", esc: "escape", 退格: "backspace",
  上: "up", 下: "down", 左: "left", 右: "right",
}));

// Match complete forms of address only. Never strip words inside a target or typed text.
const address = /^(?:你好[啊呀]?|您好|在吗|嗨|哈喽|hello|hi|hey|freedive|stark|s\.t\.a\.r\.k\.?)(?:[\s，,。.!！?？:：、]+|$|(?=请|帮我|打开|启动|列出|查看|现在几点|切换到))/i;

function localCommand(text) {
  let line = text.trim();
  for (let i = 0; i < 3 && address.test(line); i++) {
    line = line.replace(address, "");
    if (!line) return { op: "greeting" };
  }
  line = line.replace(/^(?:请问|请帮我|请|帮我)\s*/, "");
  const ask = line.replace(/[。！!？?]$/, "");
  if (/^(?:现在几点(?:了)?|当前时间|今天几号|今天星期几|日期|时间|time|date)$/i.test(ask)) return { op: "time" };
  if (/^(?:(?:列出|查看|显示|看看)?(?:当前|现在)?(?:所有|全部|有哪些)?窗口(?:列表)?|list windows)$/i.test(ask)) return { op: "windows" };
  const open = ask.match(/^(?:打开|启动|运行|open\s+)\s*(.+)$/i);
  if (open) {
    const app = Object.keys(APPS).find(key => APPS[key].some(n => n.toLowerCase() === open[1].toLowerCase()));
    if (app) return { op: "open", app };
  }
  // Do not silently type the remaining steps of a multi-action instruction.
  const compound = /(?:然后|接着|之后|再|并且?|[，,。；;])\s*(?:请|帮我)?(?:按|点击|输入|打开|关闭|切换|滚动|保存|发送|提交)/;
  const type = line.match(/^(?:在|向)\s*(.{1,100}?)\s*(?:中|里)?输入[：: ]*\s*(.+)$/);
  if (type && (!compound.test(line) ||
      (/^(?:“[^”]*”|"[^"]*")$/.test(type[2]) && !compound.test(line.slice(0, -type[2].length))))) {
    return { op: "type", target: type[1], text: type[2] };
  }
  if (compound.test(line)) return null;
  const focus = ask.match(/^(?:切换到|切换至|激活窗口)\s*(.+)$/);
  if (focus) return { op: "focus", target: focus[1] };
  const press = ask.match(/^在\s*(.{1,100}?)\s*(?:中|里)?按(?:下)?\s*(.+)$/);
  if (press) {
    const alias = press[2].toLowerCase().replace(/\s+/g, "").replace(/(?:方向)?键$/, "");
    const key = keyNames.get(alias) || alias;
    if (native.validKey(key)) return { op: "key", target: press[1], key };
  }
  const scroll = ask.match(/^在\s*(.{1,100}?)\s*(?:中|里)?(?:向|往)(上|下)滚动$/);
  if (scroll) return { op: "scroll", target: scroll[1], direction: scroll[2] === "上" ? "up" : "down" };
  const click = ask.match(/^在\s*(.{1,100}?)\s*(?:中|里)?点击\s*(.+)$/);
  if (click) return { op: "click", target: click[1], name: click[2] };
  const inspect = ask.match(/^(?:列出|查看)(.+?)的控件$/);
  if (inspect) return { op: "inspect", target: inspect[1] };
  return null;
}

function unique(items, field, name) {
  const query = name.trim().toLowerCase();
  const exact = items.filter(i => i[field].toLowerCase() === query);
  const matches = exact.length ? exact : items.filter(i => i[field].toLowerCase().includes(query));
  const noun = field === "title" ? "窗口" : "控件";
  if (!query || !matches.length) throw new Error("未找到" + noun + "“" + label(name) + "”。");
  if (matches.length > 1) throw new Error("有多个匹配的" + noun + "，请使用完整名称。");
  return matches[0];
}

async function runInstruction({ text, confirm, log, execute, planner, fallback, signal, cfg }) {
  const local = localCommand(text);
  const delay = { slow: 850, default: 350, fast: 120, instant: 0 }[cfg.mouseSpeed] ?? 350;
  const check = () => { if (signal.aborted) throw cancelError(); };
  const perform = async action => {
    check();
    const result = await execute(action, signal);
    check();
    return result;
  };
  const approve = async prompt => {
    check();
    if (!await confirm(prompt)) throw new Error("已拒绝，任务停止。");
    check();
  };
  if (local?.op === "greeting") return "在。";
  if (local?.op === "time") return new Date().toLocaleString("zh-CN", { dateStyle: "full", timeStyle: "medium" });
  if (local?.op === "open") return (await perform(local)).text;
  if (!local && !planner) throw new Error("请先配置对话模型，或使用本地指令，如“打开记事本”“列出窗口”。");

  let windows = [];
  let controls = [];
  let inspected;
  const steps = [];
  // Scope each consent to the latest exact result for this target and planner.
  // First ask before reading. Recheck subsequent reads locally before sharing.
  const observations = new Map();
  let recipient;
  function checkRecipient() {
    if (recipient && (recipient.planner !== planner || recipient.label !== planner.label)) {
      throw new Error("模型服务配置已变更，请重新提交任务。");
    }
  }
  async function observe(action, description, field) {
    recipient ??= { planner, label: planner.label };
    checkRecipient();
    const key = JSON.stringify([action.op, action.hwnd, action.title]);
    const previous = observations.get(key);
    const permission = "允许把" + description + "发送给 " + planner.label +
      "？本次任务会重新读取，结果相同时不再询问。";
    if (!previous) await approve(permission);
    checkRecipient();
    const result = await perform(action);
    const snapshot = structuredClone(result[field]);
    if (previous && !isDeepStrictEqual(previous, snapshot)) {
      await approve("内容已变化。" + permission);
    }
    observations.set(key, snapshot);
    return snapshot;
  }
  async function plan(input, step) {
    checkRecipient();
    const start = Date.now();
    const stage = input.feedback ? "结果未变，重新分析" : "正在分析第 " + step + " 步";
    const report = () => log(stage + " · " + Math.floor((Date.now() - start) / 1000) + " 秒");
    report();
    const timer = setInterval(report, 1000);
    try {
      return await planner.next(input, signal);
    } finally {
      clearInterval(timer);
    }
  }
  // Polling for a requested change may legitimately need the full step budget.
  const polling = /等待|等候|等到|稍等|等.{0,20}(出现|完成|就绪|加载)|轮询|监控|持续检查|\b(wait|waiting|poll|polling|monitor|until)\b/i.test(text);
  let sameReads = 0;
  if (local) {
    windows = (await perform({ op: "windows" })).windows;
    if (local.op === "windows") return windows.map(w => w.title).join("\n") || "没有可见的应用窗口。";
    const target = unique(windows, "title", local.target);
    local.hwnd = target.hwnd;
    if (local.op === "inspect" || local.op === "click") {
      inspected = target.hwnd;
      controls = (await perform({ op: "inspect", hwnd: target.hwnd, title: target.title })).controls;
      if (local.op === "inspect") return controls.map(c => c.name).join("\n") || "未发现可访问的控件。";
      local.id = unique(controls, "name", local.name).id;
    }
  }
  for (let i = 0; i < 12; i++) {
    check();
    let action = local;
    if (!action) {
      const input = {
        instruction: text, preferences: String(cfg.customInstructions || "").slice(0, 4000),
        steps: steps.slice(-6),
      };
      if (sameReads === 3) {
        input.feedback = "连续 3 次观察结果没有变化。请利用已有信息判断下一步，无法继续时用 done 说明原因。不要为打破重复而执行无关操作。";
      }
      try {
        action = await plan(input, i + 1);
      } catch (err) {
        // Don't transfer observations or replay actions when changing providers.
        if (i > 0 || !fallback || err.status !== 429) throw err;
        await approve("当前服务商限流 (HTTP 429)。仅本次把指令及自定义指令发给 DeepSeek 官方接口处理？");
        planner = await fallback();
        check();
        action = await plan(input, i + 1);
      }
      check();
    }
    const { op, hwnd, id, app, key, direction } = action || {};
    const win = windows.find(w => w.hwnd === hwnd);
    let result;
    if (op === "done" && typeof action.text === "string" && action.text.trim()) return action.text.trim();
    if (op === "windows") {
      windows = await observe({ op }, "当前可见窗口的标题列表", "windows");
      controls = [];
    } else if (op === "open" && typeof app === "string" && Object.hasOwn(APPS, app)) {
      await approve("打开" + APPS[app][0] + "？");
      result = await perform({ op, app });
    } else if (win && op === "inspect") {
      controls = await observe({ op, hwnd, title: win.title }, "「" + label(win.title) + "」的可见控件名称", "controls");
      inspected = hwnd;
    } else if (win) {
      const control = inspected === hwnd && controls.find(c => c.id === id);
      let summary;
      if (op === "focus") summary = "切换到此窗口";
      if (op === "click" && control) summary = "点击「" + label(control.name) + "」";
      if (op === "key" && typeof key === "string") summary = "发送按键 " + label(key);
      if (op === "type" && typeof action.text === "string") summary = "输入以下文字\n" + label(action.text);
      if (op === "scroll" && ["up", "down"].includes(direction)) summary = direction === "up" ? "向上滚动" : "向下滚动";
      if (!summary) throw new Error("操作或控件不可用，请重新描述任务。");
      await approve("目标窗口「" + label(win.title) + "」\n" + summary);
      log("正在操作目标窗口…");
      result = await perform({ op, hwnd, title: win.title, id, text: action.text, key, direction });
      if (local) return result.text;
    } else {
      throw new Error("目标窗口或操作不在当前可用范围内。");
    }
    // A native action may return a changed window title. Only share metadata
    // from explicitly approved list/inspect requests.
    const observation = op === "windows" ? { windows } : op === "inspect" ? { controls } : null;
    if (observation && !polling) {
      const previous = steps.at(-1);
      const repeated = previous?.action.op === op && (op === "windows" || previous.action.hwnd === hwnd) &&
        isDeepStrictEqual(previous.result, observation);
      sameReads = repeated ? sameReads + 1 : 1;
      if (sameReads >= 4) {
        const target = op === "windows" ? "窗口列表" : "目标窗口的控件";
        throw new Error("连续 4 次查看" + target + "，结果没有变化，已停止重复检查。请确认目标已就绪，或明确要求等待。");
      }
    } else {
      sameReads = 0;
    }
    steps.push({ action, result: observation || result.text });
    if (delay) await wait(delay, null, { signal });
  }
  throw new Error("已达到 12 步上限，请确认执行结果。");
}

function createWindowsEngine(adapter = native) {
  let current = null;
  function getStatus() {
    const installed = adapter.isAvailable();
    return {
      platform: "win32", arch: process.arch, supported: true, installed, brainReady: installed,
      repo: "Stark Desktop", repoUrl: "", appPath: null, installedVersion: installed ? "内置" : null,
      latestVersion: null, latestTag: null, releaseUrl: "", publishedAt: null, lastCheckedAt: null,
      hasUpdate: false, updating: false, runningTask: !!current,
      pendingConfirmation: current?.pendingConfirmation && { ...current.pendingConfirmation },
      error: installed ? undefined : "找不到 Windows PowerShell 或内置组件。",
    };
  }
  function finish(task, event) {
    if (current !== task) return;
    current = null;
    adapter.closeReaders?.(task.controller.signal);
    task.resolve?.(false);
    task.onEvent({ type: "exit", ...event });
  }
  function runTask({ text, skydiveCfg = {}, providerStore, providerProxy, deepSeekBot, onEvent = () => {}, computerUse }) {
    const instruction = String(text || "").trim();
    if (!instruction) return { ok: false, error: "指令为空" };
    if (current) return { ok: false, error: "已有任务正在运行，请先停止。" };
    const status = getStatus();
    if (!status.installed) return { ok: false, error: status.error };
    if (computerUse?.anyAppControl === false && !["time", "greeting"].includes(localCommand(instruction)?.op)) {
      return { ok: false, error: "请在设置 → 电脑操控中开启“任意应用”。" };
    }
    const task = { onEvent, controller: new AbortController(), canRestore: true };
    current = task;
    setImmediate(async () => {
      if (current !== task) return;
      try {
        const active = providerStore?.providers?.find(p => p.id === providerStore.activeProviderId);
        const useDeepSeek = skydiveCfg.windowsProvider === "deepseek" || active?.kind === "deepseek" &&
          /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test(active.baseUrl);
        const hasDeepSeek = providerStore?.providers?.some(p => p.kind === "deepseek" || p.quickId === "deepseek");
        const local = localCommand(instruction);
        if (!local && useDeepSeek && !deepSeekBot) throw new Error("DeepSeek 服务未就绪，请检查模型提供商配置。");
        const planner = local ? null : useDeepSeek
          ? await deepSeekPlanner(deepSeekBot) : createPlanner(providerStore, providerProxy);
        const reply = await runInstruction({
          text: instruction, cfg: skydiveCfg, signal: task.controller.signal,
          execute: (action, signal) => {
            if (action.op !== "windows" && action.op !== "inspect") task.canRestore = false;
            return adapter.execute(action, signal);
          },
          planner,
          fallback: !useDeepSeek && hasDeepSeek && deepSeekBot ? () => deepSeekPlanner(deepSeekBot) : null,
          log: line => { if (current === task) onEvent({ type: "log", line }); },
          confirm: prompt => new Promise(resolve => {
            task.resolve = resolve;
            task.pendingConfirmation = { prompt, confirmationId: randomUUID() };
            onEvent({ type: "confirm", ...task.pendingConfirmation });
          }),
        });
        finish(task, { code: 0, reply });
      } catch (err) {
        finish(task, { code: 1, errorKind: task.canRestore ? "planning" : "runtime", error: err.message || "任务执行失败。" });
      }
    });
    return { ok: true };
  }
  function respondConfirm(allow, confirmationId) {
    if (!current?.resolve || !confirmationId || current.pendingConfirmation?.confirmationId !== confirmationId) {
      return { ok: false };
    }
    const resolve = current.resolve;
    if (allow !== true) current.canRestore = false;
    current.resolve = null;
    current.pendingConfirmation = undefined;
    resolve(allow === true);
    return { ok: true };
  }
  function stopTask() {
    if (!current) return { ok: true, stopped: false };
    const task = current;
    task.controller.abort();
    finish(task, { code: 1, errorKind: "cancelled", error: "已停止" });
    return { ok: true, stopped: true };
  }
  const bundled = async () => ({ ok: getStatus().installed, ...getStatus() });
  return {
    getStatus, runTask, respondConfirm, stopTask, checkForUpdate: bundled, installOrUpdate: bundled,
    clearTaskMemory: () => ({ ok: true, cleared: 0 }),
  };
}

module.exports = { createWindowsEngine, runInstruction, localCommand };
