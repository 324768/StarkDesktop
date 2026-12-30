// Run via node test/chief-electron.smoke.cjs --freedive. Reuse its disposable
// profile and loopback provider, with no real global shortcuts or desktop data.
const assert = require("node:assert/strict");

module.exports = async function checkFreedive({ app, page, fixture }) {
  await app.evaluate(({ app, globalShortcut }) => {
    const local = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/package.json");
    const native = local("./electron/freedive-native.cjs");
    globalThis.observed = { operations: [], hotkeys: [] };
    globalShortcut.register = key => {
      if (key === "Ctrl+F11") return false;
      globalThis.observed.hotkeys.push(key);
      return true;
    };
    globalShortcut.unregister = key => {
      const keys = globalThis.observed.hotkeys;
      if (keys.includes(key)) keys.splice(keys.indexOf(key), 1);
    };
    native.execute = async action => {
      globalThis.observed.operations.push(action.op);
      if (action.op === "windows") return { windows: [{ hwnd: "731", title: "临时表单" }] };
      if (action.hwnd !== "731" || action.title !== "临时表单") throw Error("wrong target");
      if (action.op === "inspect") return { controls: [{ id: "a".repeat(24), name: "测试按钮", type: "Button" }] };
      if (action.op === "click" && action.id === "a".repeat(24)) return { text: "已点击" };
      throw Error("unexpected action");
    };
  });
  const observed = () => app.evaluate(() => globalThis.observed);
  const register = hotkey => page.evaluate(hotkey => window.stark.skydiveSyncConfig({ hotkey }), hotkey);
  assert.ok((await register("Ctrl+F10")).ok);
  assert.ok((await register("Ctrl+F10")).ok);
  assert.equal((await register("Ctrl+F11")).ok, false);
  assert.deepEqual((await observed()).hotkeys, ["Ctrl+F10"]);
  assert.ok((await register("none")).ok);
  assert.deepEqual((await observed()).hotkeys, []);
  console.log("Shortcut conflict preserved previous registration");

  const opening = app.waitForEvent("window", { timeout: 12000 });
  assert.ok((await page.evaluate(() => window.stark.skydiveToggle(true))).ok);
  const overlay = await opening;
  overlay.setDefaultTimeout(9000);
  overlay.on("pageerror", error => fixture.failures.push(error.message.slice(0, 150)));
  const input = overlay.locator(".skydive-windows .skydive-overlay-input");
  const status = () => page.evaluate(async () => (await window.stark.skydiveStatus()).engine);
  const submit = async text => { await input.fill(text); await input.press("Enter"); };
  const message = text => overlay.locator(".skydive-windows-message").filter({ hasText: text }).waitFor();
  const answer = allow => overlay.getByRole("button", { name: allow ? "允许" : "拒绝", exact: true }).click();
  await submit("请问现在几点了？");
  await message(/\d+:\d+/);
  assert.equal(fixture.requests.length, 0);
  const instruction = "请查找临时表单里面的测试按钮并单击它";
  await submit(instruction);
  await message("标题列表");
  const old = (await status()).pendingConfirmation.confirmationId;
  await answer(false);
  await message("已拒绝");
  assert.deepEqual((await observed()).operations, []);
  await submit(instruction);
  await message("标题列表");
  assert.equal((await page.evaluate(id => window.stark.skydiveConfirmResponse(true, id), old)).ok, false);
  assert.deepEqual((await observed()).operations, []);
  await overlay.keyboard.press("Escape");
  await input.waitFor();
  assert.equal((await status()).runningTask, false);
  console.log("Local time, refusal, stale answer and Esc stopped before reading any titles");

  await submit(instruction);
  await message("标题列表");
  const fresh = (await status()).pendingConfirmation.confirmationId;
  await overlay.reload();
  await message("标题列表");
  assert.equal((await status()).pendingConfirmation.confirmationId, fresh);
  await answer(true);
  await message("可见控件名称");
  assert.deepEqual((await observed()).operations, ["windows"]);
  await answer(true);
  await message("点击「测试按钮」");
  assert.deepEqual((await observed()).operations, ["windows", "inspect"]);
  await answer(true);
  await message("测试按钮已点击");
  assert.deepEqual((await observed()).operations, ["windows", "inspect", "click"]);
  assert.equal((await status()).runningTask, false);
  const closing = overlay.waitForEvent("close");
  // The native window is destroyed on keydown, before Chromium can send keyup.
  await overlay.keyboard.down("Escape").catch(error => {
    if (!overlay.isClosed()) throw error;
  });
  await closing;
  assert.equal(await page.evaluate(async () => (await window.stark.skydiveStatus()).active), false);
  console.log("Restored a pending confirmation and finished three approved actions on a synthetic desktop");
};
