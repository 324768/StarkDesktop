// Opt-in: node test/freedive-ui.smoke.cjs. Browser-only, no Electron, native
// actions, application state, clipboard or network. Set STARK_PLAYWRIGHT_CORE
// and STARK_CHROMIUM_PATH if the browser is not installed locally.
const assert = require("node:assert/strict");
const path = require("node:path");
const { buildSync } = require("esbuild");
const { chromium } = require(process.env.STARK_PLAYWRIGHT_CORE || "playwright-core");
const root = path.resolve(__dirname, "..");

function renderer() {
  const contents = `
    import React, { useState } from "react";
    import { createRoot } from "react-dom/client";
    import { SkydiveOverlayWindow } from "./src/components/SkydiveOverlayWindow";
    import { SkydiveSettingsSection } from "./src/components/SkydiveSettingsSection";
    function Settings() {
      const [state, change] = useState({ skydive: { hotkey: "none", customInstructions: window.sample || "" } });
      return <SkydiveSettingsSection desktopState={state} onShowToast={text => window.toasts.push(text)}
        onUpdateState={patch => {window.saved.push(patch.skydive); change(patch)}} />;
    }
    createRoot(document.getElementById("root")).render(window.settings ? <Settings /> : <SkydiveOverlayWindow />);
  `;
  return buildSync({ stdin: { contents, resolveDir: root, loader: "tsx" }, platform: "browser",
    bundle: true, write: false, loader: { ".css": "empty" } }).outputFiles[0].text;
}

function mock(options) {
  Object.assign(window, options, { calls: [], saved: [], toasts: [], held: {}, response: {} });
  const engine = { platform: "win32", brainReady: true, runningTask: false, ...options.engine };
  const ipc = name => async (...args) => {
    calls.push({ name, args });
    if (name === "confirm" && options.nextPrompt && args[1] === "A") {
      window.emit({ type: "confirm", confirmationId: "B", prompt: "第二项需要确认" });
    }
    if (held[name]) return new Promise(resolve => { held[name] = resolve; });
    if (response[name] === "reject") throw new Error("fixture failure");
    return response[name] || { ok: true };
  };
  let checks = 0;
  window.stark = {
    getState: async () => ({ theme: "light" }),
    skydiveStatus: async () => {
      if (options.failStatus && !checks++) throw new Error("unavailable");
      return { engine };
    },
    onSkydiveTaskEvent: cb => { window.emit = cb; return () => {}; },
    onSkydiveStatus: cb => { window.pushStatus = cb; return () => {}; },
    skydiveRunTask: ipc("start"), skydiveConfirmResponse: ipc("confirm"),
    skydiveStopTask: ipc("stop"), skydiveToggle: ipc("toggle"), skydiveSyncConfig: ipc("sync"),
  };
}

const scenarios = [];
const test = (name, options, fn) => scenarios.push({ name, options, fn });
const button = (p, name) => p.getByRole("button", { name, exact: true });
const input = p => p.getByRole("textbox", { name: "输入电脑操控指令" });
const count = (p, name) => p.evaluate(name => calls.filter(c => c.name === name).length, name);
const emit = (p, e) => p.evaluate(e => window.emit(e), e);
const prompt = (p, id, text = "允许在记事本输入测试文字吗？") =>
  emit(p, { type: "confirm", confirmationId: id, prompt: text });
async function start(p) {
  await input(p).fill("打开记事本");
  await input(p).press("Enter");
  await button(p, "停止任务").waitFor();
}
async function noOverflow(p) {
  const bounds = await p.evaluate(() => [...document.querySelectorAll("button, .skydive-windows-message")]
    .filter(el => el.offsetHeight).map(el => {
      const r = el.getBoundingClientRect();
      return [el.textContent.slice(0, 12), r.left, r.right, r.bottom, el.scrollWidth - el.clientWidth];
    }));
  const { width, height } = p.viewportSize();
  for (const row of bounds) {
    assert.ok(row[1] >= 0 && row[2] <= width && row[3] <= height && row[4] <= 2, JSON.stringify(row));
  }
}

test("start guard, Chinese IME, failed startup and next instruction", {}, async p => {
  assert.ok(await button(p, "发送").isDisabled());
  await input(p).fill("列出窗口");
  const cancelled = await input(p).evaluate(el => !el.dispatchEvent(new KeyboardEvent("keydown", {
    key: "Enter", keyCode: 229, bubbles: true, cancelable: true,
  })));
  assert.equal(cancelled, true);
  await p.evaluate(() => { response.start = { ok: false, error: "暂不可用" }; });
  await input(p).press("Enter");
  await p.getByText("暂不可用").waitFor();
  assert.equal(await input(p).inputValue(), "列出窗口");
  await p.evaluate(() => { delete response.start; });
  await button(p, "发送").evaluate(el => { el.click(); el.click(); });
  assert.equal(await count(p, "start"), 2);
  await emit(p, { type: "exit", code: 1, error: "执行中断" });
  await p.getByText("执行中断").waitFor();
  await start(p);
  await emit(p, { type: "exit", code: 0, reply: "已完成测试" });
  await p.getByText("已完成测试").waitFor();
  assert.equal(await count(p, "start"), 3);
});

test("only a pre-action failure restores the draft, without replay", {}, async p => {
  await start(p);
  await emit(p, { type: "log", line: "正在分析第 1 步 · 9 秒" });
  await p.getByText("正在分析第 1 步 · 9 秒").waitFor();
  await emit(p, { type: "exit", code: 1, error: "超时", errorKind: "planning" });
  await input(p).waitFor();
  assert.equal(await input(p).inputValue(), "打开记事本");
  assert.equal(await count(p, "start"), 1);
  await input(p).press("Enter");
  await button(p, "停止任务").waitFor();
  await emit(p, { type: "exit", code: 1, error: "执行失败", errorKind: "runtime" });
  await input(p).waitFor();
  assert.equal(await input(p).inputValue(), "");
  assert.equal(await count(p, "start"), 2);
});

test("a double click on send does not immediately stop the task", {}, async p => {
  await input(p).fill("打开记事本");
  await button(p, "发送").dblclick({ delay: 15 });
  assert.equal(await count(p, "start"), 1);
  assert.equal(await count(p, "stop"), 0);
  await button(p, "停止任务").waitFor();
});

test("deduplicate stop and Esc, keep permission on failed stop", {}, async p => {
  await start(p);
  await prompt(p, "one");
  await p.evaluate(() => { held.stop = true; });
  await button(p, "停止任务").evaluate(el => { el.click(); el.click(); });
  await p.keyboard.press("Escape");
  assert.equal(await count(p, "stop"), 1);
  await emit(p, { type: "log", line: "迟到的进度" });
  await p.evaluate(() => held.stop({ ok: false }));
  await button(p, "拒绝").waitFor();
  assert.equal(await count(p, "confirm"), 0);
  await p.evaluate(() => { delete held.stop; });
  await p.keyboard.press("Escape");
  await input(p).waitFor();
  assert.equal(await count(p, "stop"), 2);
  assert.equal(await count(p, "toggle"), 0);
});

test("confirmation identities, long Chinese prompts, next prompt and rejection", { width: 300 }, async p => {
  await start(p);
  await p.evaluate(() => { held.confirm = true; });
  await prompt(p, "A", "请确认是否操作此窗口。".repeat(120));
  await emit(p, { type: "log", line: "等待中" });
  await button(p, "允许").waitFor();
  await noOverflow(p);
  await button(p, "允许").evaluate(el => { el.click(); el.click(); });
  assert.equal(await count(p, "confirm"), 1);
  await prompt(p, "B");
  await p.evaluate(() => { held.confirm({ ok: false }); delete held.confirm; });
  await button(p, "允许").dispatchEvent("click", { detail: 2 });
  assert.equal(await count(p, "confirm"), 1);
  await button(p, "拒绝").click();
  assert.deepEqual(await p.evaluate(() => calls.filter(c => c.name === "confirm").map(c => c.args)),
    [[true, "A"], [false, "B"]]);
  await emit(p, { type: "exit", code: 1, error: "已拒绝，任务停止。" });
  await input(p).waitFor();
  assert.equal(await count(p, "stop"), 0);
});

test("late task response does not reset a newer task", {}, async p => {
  await p.evaluate(() => { held.start = true; });
  await start(p);
  await emit(p, { type: "exit", code: 0, reply: "第一次完成" });
  await p.evaluate(() => { window.late = held.start; delete held.start; });
  await start(p);
  await p.evaluate(() => late({ ok: false, error: "旧请求失败" }));
  await prompt(p, "current");
  await button(p, "允许").waitFor();
  assert.equal(await p.getByText("旧请求失败").count(), 0);
  await p.evaluate(() => { response.confirm = "reject"; });
  await button(p, "拒绝").click();
  await input(p).waitFor();
  assert.equal(await count(p, "stop"), 1);
});

test("status retry without restarting the overlay", { failStatus: true }, async p => {
  await button(p, "重试").click();
  await input(p).waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await count(p, "toggle"), 1);
});

test("restore pending confirmation and ignore replay after approval", {
  engine: { runningTask: true, pendingConfirmation: { prompt: "恢复的确认", confirmationId: "restored" } },
}, async p => {
  await p.getByText("恢复的确认").waitFor();
  await button(p, "允许").click();
  await prompt(p, "restored", "恢复的确认");
  assert.equal(await button(p, "允许").count(), 0);
  assert.deepEqual(await p.evaluate(() => calls.filter(c => c.name === "confirm").map(c => c.args)),
    [[true, "restored"]]);
  assert.equal(await count(p, "start"), 0);
  await emit(p, { type: "exit", code: 0, reply: "执行结束" });
  await input(p).waitFor();
});

test("a double click must not authorize a new prompt at the same coordinates", { nextPrompt: true }, async p => {
  await start(p);
  await prompt(p, "A", "第一项需要确认");
  await button(p, "允许").dblclick({ delay: 15 });
  assert.equal(await count(p, "confirm"), 1);
  await p.getByText("第二项需要确认").waitFor();
  await button(p, "拒绝").click();
  assert.deepEqual(await p.evaluate(() => calls.filter(c => c.name === "confirm").map(c => c.args)),
    [[true, "A"], [false, "B"]]);
});

test("a failed close can be retried and cannot interfere with a pending approval", {}, async p => {
  await start(p);
  await prompt(p, "current");
  await p.evaluate(() => { held.toggle = true; });
  await button(p, "关闭 Freedive").evaluate(el => { el.click(); el.click(); });
  assert.equal(await count(p, "toggle"), 1);
  await button(p, "允许").click();
  assert.equal(await count(p, "confirm"), 0);
  await p.evaluate(() => { held.toggle({ ok: false }); delete held.toggle; });
  await button(p, "拒绝").click();
  assert.equal(await count(p, "confirm"), 1);
  await button(p, "关闭 Freedive").click();
  assert.equal(await count(p, "toggle"), 2);
});

test("settings reject a conflicting accelerator before saving", { settings: true }, async p => {
  await p.evaluate(() => { response.sync = { ok: false }; });
  await button(p, "无快捷键").click();
  await p.getByRole("option", { name: "Ctrl + Shift + K" }).click();
  assert.equal(await p.evaluate(() => saved.length), 0);
  assert.ok(await p.evaluate(() => toasts.some(t => t.includes("快捷键"))));
  await p.evaluate(() => { delete response.sync; });
  await button(p, "无快捷键").click();
  await p.getByRole("option", { name: "Ctrl + Shift + K" }).click();
  assert.equal(await p.evaluate(() => saved.at(-1)?.hotkey), "Control+Shift+K");
});

test("settings prevent duplicate open; cancel custom instructions and recover from failed open", { settings: true }, async p => {
  await p.evaluate(() => { held.toggle = true; });
  await button(p, "打开 Freedive").evaluate(el => { el.click(); el.click(); });
  assert.equal(await count(p, "toggle"), 1);
  await p.evaluate(() => { held.toggle({ ok: false }); delete held.toggle; });
  await button(p, "打开 Freedive").click();
  assert.equal(await count(p, "toggle"), 2);
  await button(p, "编辑...").click();
  await p.locator("textarea").fill("本次不保存");
  await p.keyboard.press("Escape");
  assert.equal(await p.locator("textarea").count(), 0);
  assert.equal(await p.evaluate(() => saved.length), 0);
});

test("narrow Chinese settings and custom instruction preview", { settings: true, width: 320, sample: "中文偏好".repeat(120) }, async p => {
  await button(p, "打开 Freedive").waitFor();
  await noOverflow(p);
  await button(p, "无快捷键").click();
  await p.keyboard.press("Escape");
  assert.equal(await p.getByRole("option").count(), 0);
});

test("failed preference sync keeps the edited text; later saves preserve other choices", { settings: true }, async p => {
  await button(p, "跟随当前服务商").click();
  await p.getByRole("option", { name: "DeepSeek" }).click();
  await button(p, "编辑...").click();
  await p.locator("textarea").fill("请用中文简短回复");
  await p.evaluate(() => { response.sync = "reject"; });
  await button(p, "保存").click();
  assert.equal(await p.locator("textarea").inputValue(), "请用中文简短回复");
  assert.equal(await p.evaluate(() => saved.length), 1);
  await p.evaluate(() => { delete response.sync; });
  await button(p, "保存").evaluate(el => { el.click(); el.click(); });
  await p.getByText("请用中文简短回复", { exact: true }).waitFor();
  assert.equal(await p.evaluate(() => saved.length), 2);
  assert.equal(await p.evaluate(() => saved.at(-1).windowsProvider), "deepseek");
  assert.equal(await p.evaluate(() => saved.at(-1).customInstructions), "请用中文简短回复");
});

(async () => {
  const source = renderer();
  const browser = await chromium.launch({ executablePath: process.env.STARK_CHROMIUM_PATH });
  try {
    for (const { name, options, fn } of scenarios) {
      const p = await browser.newPage({ viewport: { width: options.width || 360, height: options.settings ? 820 : 240 } });
      const errors = [];
      p.on("pageerror", e => errors.push(e.message));
      p.setDefaultTimeout(1800);
      try {
        await p.route("**/*", route => route.abort());
        await p.setContent('<html lang="zh-CN"><body><div id="root"></div></body></html>');
        await p.addStyleTag({ path: path.join(root, "src/styles/codex.css") });
        await p.evaluate(mock, options);
        await p.addScriptTag({ content: source });
        await fn(p);
        assert.deepEqual(errors, []);
        console.log("PASS", name);
      } catch (error) {
        console.error("FAIL", name, error.message.slice(0, 220));
        process.exitCode = 1;
      } finally { await p.close(); }
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
