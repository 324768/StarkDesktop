// Runs inside the offline, disposable profile from chief-electron.smoke.cjs --workspace.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

module.exports = async function checkWorkspace({ app, page, fixture, cwd, home }) {
  assert.equal(path.dirname(cwd), home);
  await require("./windows-titlebar.cjs")({ app, page });
  const name = "预览 样例.txt";
  const subdir = path.join(cwd, "中文目录");
  fs.mkdirSync(subdir);
  fs.writeFileSync(path.join(cwd, "notes.invalid"), "local-only-preview", "utf8");
  fs.writeFileSync(path.join(subdir, name), "hello, 世界 🌊\n", "utf8");
  fs.writeFileSync(path.join(subdir, "大文件.txt"), "a".repeat(119999) + "🌊欢迎".repeat(50000), "utf8");
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("console", msg => {
    if (msg.type() === "error") errors.push(msg.text().slice(0, 180));
  });

  const data = await page.evaluate(async cwd => {
    const s = window.stark;
    const usage = await s.queryProviderQuotas("smoke");
    const catalog = await s.getPluginCatalog();
    const current = await s.readPluginMemory("project", cwd);
    await s.writePluginMemory("project", cwd, "工作区测试");
    await s.appendPluginMemory("project", cwd, "这条只属于当前项目");
    const scoped = await s.readPluginMemory("project", cwd);
    const globalMemory = await s.readPluginMemory("mind", cwd);
    const pastes = await Promise.all(["粘贴 A", "粘贴 B"].map(text => s.powertoolsSavePaste(text)));
    const css = "/* 针对临时配置的样式 */";
    await s.powertoolsSaveCss(css);
    const tools = await s.powertoolsGetState();
    const original = await s.listAutomations();
    const items = [{ id: "fixture", enabled: false, title: "不运行的测试", prompt: "fixture" }];
    await s.saveAutomations(items);
    const stored = await s.listAutomations();
    await s.saveAutomations(original);
    return { quota: usage.quotas[0]?.items[0], plugins: catalog.length, scoped: scoped.content, global: globalMemory.content,
      path: current.path, pastes, css: tools.customCss === css, restored: (await s.listAutomations()).length,
      saved: JSON.stringify(stored) === JSON.stringify(items) };
  }, cwd);
  assert.ok(data.plugins > 0);
  assert.deepEqual([data.quota?.remaining, data.quota?.used, data.quota?.total], [3, 1, 4]);
  assert.ok(data.path.startsWith(home + path.sep));
  assert.match(data.scoped, /工作区测试[\s\S]*只属于当前项目/);
  assert.doesNotMatch(data.global, /工作区测试/);
  assert.ok(data.css && data.saved && data.restored === 0);
  assert.deepEqual(data.pastes.map(({ path: file }) => {
    assert.ok(file.startsWith(home + path.sep));
    return fs.readFileSync(file, "utf8");
  }), ["粘贴 A", "粘贴 B"]);
  console.log("Local quota, plugin catalog, memory isolation, PowerTools, pastes and disabled automation persistence passed");

  // Simulate ACP account results in this temporary client. No browser or
  // actual sign-in/logout call may leave the fixture.
  await app.evaluate(({ app }) => {
    const local = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/package.json");
    const { AcpBridge } = local("./electron/acp-bridge.cjs");
    const original = AcpBridge.prototype.request;
    let pending;
    let profile = { methodId: "xai.api_key" };
    AcpBridge.prototype.request = function (method, args, timeout) {
      if (method === "_x.ai/auth/info") return Promise.resolve(profile);
      if (method === "authenticate") {
        if (!args._meta.use_oauth) throw Error("browser flow not selected");
        return new Promise((resolve, reject) => {
          pending = reject;
          globalThis.finishMockSignIn = () => {
            profile = { email: "fixture@example.invalid", methodId: "grok.com" };
            resolve({});
          };
        });
      }
      if (method === "_x.ai/auth/cancel") {
        pending(Error("cancelled"));
        return Promise.resolve({});
      }
      if (method === "_x.ai/auth/logout") {
        profile = {};
        return Promise.resolve({ ok: true });
      }
      return original.call(this, method, args, timeout);
    };
  });
  await page.locator(".account-trigger").click();
  const accountAction = name => page.getByRole("button", { name, exact: true });
  assert.equal(await accountAction("退出登录").count(), 0);
  await accountAction("登录 xAI 账号").click();
  await accountAction("取消登录").click();
  await accountAction("浏览器登录").click();
  await accountAction("取消登录").waitFor();
  await app.evaluate(() => globalThis.finishMockSignIn());
  await page.getByText("fixture@example.invalid", { exact: true }).waitFor();
  await accountAction("退出登录").click();
  await accountAction("浏览器登录").waitFor();
  await page.locator(".settings-back-btn").click();
  await page.locator(".brand-switcher").waitFor();
  console.log("Account menu, browser sign-in, cancel, confirmed profile and logout passed with mock ACP auth");

  await page.keyboard.press("Control+,");
  const nav = page.locator(".settings-nav-item:not([title])");
  await nav.first().waitFor();
  const labels = await nav.allInnerTexts();
  assert.ok(labels.length >= 25, "settings navigation missing");
  const seen = [];
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i].trim();
    await nav.nth(i).click();
    assert.equal((await page.locator(".settings-nav-item.active").innerText()).trim(), label);
    const panel = page.locator(".settings-inner");
    assert.ok((await panel.innerText()).trim().length > 1, "empty settings: " + label);
    seen.push(label);
    if (label === "常规") {
      assert.match(await panel.innerText(), /Ctrl\+Enter/);
      await panel.getByText("引导", { exact: true }).click();
      await page.waitForFunction(async () => (await window.stark.getState()).followUpMode === "steer");
    }
    if (label === "键盘快捷键") assert.match(await panel.innerText(), /Ctrl\+K/);
    if (label === "个性化") {
      const chatRow = panel.locator(".settings-row-line").filter({
        has: page.getByText("S.T.A.R.K.", { exact: true }),
      });
      await chatRow.getByRole("button", { name: "编辑", exact: true }).click();
      const rules = panel.locator(".pers-instructions-textarea");
      await rules.fill("");
      await rules.pressSequentially("stark-local-persistence-1234");
      await panel.locator(".pers-save-pill").click();
      await page.waitForFunction(async () => (await window.stark.getState()).customInstructions === "stark-local-persistence-1234");
      assert.equal((await page.evaluate(() => window.stark.getState())).customInstructions, "stark-local-persistence-1234");
    }
    if (label === "模型提供商") {
      await panel.getByText(/Local smoke|smoke-chief/).first().waitFor();
      const gateway = panel.locator(".provider-row").filter({ hasText: "GPT Fixture" });
      const openWindow = async () => {
        await gateway.locator('button[title="Menu"]').click();
        await gateway.locator('[data-action="context-window"]').click();
      };
      const form = page.locator('dialog[aria-labelledby="quick-context-title"]');
      const tokens = form.locator("#quick-context-tokens");
      const save = form.getByRole("button", { name: "保存", exact: true });
      await openWindow();
      await form.locator("#quick-context-model").selectOption("gpt-6.3-astra");
      await tokens.fill("512k");
      assert.ok(await save.isDisabled());
      await tokens.fill("512000");
      await save.click();
      await form.waitFor({ state: "hidden" });
      const store = await page.evaluate(() => window.stark.listProviders());
      assert.equal(store.activeProviderId, "smoke");
      const gpt = store.providers.find(p => p.quickId === "openai");
      assert.equal(gpt.sealedKey, undefined);
      assert.deepEqual(gpt.modelContextWindows, { "gpt-6.3-astra": 512000 });
      const readToml = () => fs.readFileSync(path.join(home, ".grok", "config.toml"), "utf8");
      assert.equal(readToml().match(/context_window = 512000/g)?.length, 1);
      await openWindow();
      assert.equal(await tokens.inputValue(), "512000");
      await form.getByRole("button", { name: "恢复默认", exact: true }).click();
      await form.waitFor({ state: "hidden" });
      assert.doesNotMatch(readToml(), /context_window = 512000/);
      console.log("GPT per-model context window validation, save and reset passed");
    }
    if (label === "Freedive") {
      await panel.getByText("跟随当前服务商", { exact: true }).click();
      await panel.getByText("DeepSeek", { exact: true }).first().waitFor();
    }
  }
  console.log("Settings " + seen.length + ": " + seen.join(", "));
  await page.locator(".settings-back-btn").click();
  await page.locator(".brand-switcher").waitFor();
  await page.reload();
  await page.locator(".brand-switcher").waitFor();
  const persisted = await page.evaluate(() => window.stark.getState());
  assert.equal(persisted.followUpMode, "steer");
  assert.equal(persisted.customInstructions, "stark-local-persistence-1234");
  assert.equal(persisted.personalization.chatInstructions, persisted.customInstructions);
  console.log("Settings survived a renderer reload");

  await page.keyboard.press("Control+j");
  const side = page.locator(".side-pane");
  const open = async label => side.locator(".side-open-card").filter({ hasText: label }).click();
  const add = async () => side.locator('[title="新建标签页"]').click();
  await open("文件");
  await side.getByText("中文目录", { exact: true }).click();
  await side.getByText(name, { exact: true }).click();
  await side.locator("pre code").filter({ hasText: "hello, 世界 🌊" }).waitFor();
  await side.getByText("在文件管理器中显示", { exact: true }).waitFor();
  await side.locator(".side-tab-pill.active .side-tab-close-btn").click();
  await side.getByText("中文目录", { exact: true }).click();
  await side.getByText("大文件.txt", { exact: true }).click();
  await side.getByText("仅显示部分内容", { exact: true }).waitFor();
  assert.equal(await side.locator("pre code").evaluate(el => el.textContent.length), 119999);
  await add();
  const search = side.locator(".side-search-input");
  await search.fill("样例");
  await side.locator(".menu-item").filter({ hasText: name }).waitFor();
  await search.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  assert.equal(await search.inputValue(), "样例");
  await search.press("Enter");
  await side.locator("pre code").filter({ hasText: "hello, 世界 🌊" }).waitFor();
  console.log("File tree, Chinese paths, search and preview passed");
  await add();
  await search.fill("notes.invalid");
  await side.locator(".menu-item").filter({ hasText: "notes.invalid" }).waitFor();
  await search.press("Enter");
  await side.locator("pre code, .browser-pane").first().waitFor();
  assert.equal(await side.locator(".browser-pane").count(), 0, "local filename opened as a website");
  await side.locator("pre code").filter({ hasText: "local-only-preview" }).waitFor();

  await add();
  const url = "http://127.0.0.1:" + fixture.server.address().port + "/stark-browser";
  await search.fill(url);
  await search.press("Enter");
  await side.locator(".browser-webview-el").waitFor();
  let history;
  for (let attempt = 0; attempt < 60; attempt++) {
    history = await page.evaluate(() => window.stark.browserListHistory());
    if (history.some(h => h.url === url && h.title === "本地浏览器测试")) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.deepEqual(history.map(h => [h.url, h.title]), [[url, "本地浏览器测试"]]);
  await page.evaluate(() => window.stark.browserClearHistory());
  assert.deepEqual(await page.evaluate(() => window.stark.browserListHistory()), []);
  console.log("Embedded Electron webview loaded a local page and history passed");

  await add();
  await open("终端");
  const terminal = side.locator(".embedded-terminal-input");
  await terminal.fill("Write-Output '不应提交'");
  await terminal.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  assert.equal(await terminal.inputValue(), "Write-Output '不应提交'");
  await terminal.fill("Write-Output (1234 + 5678)");
  await terminal.press("Enter");
  await side.locator(".embedded-terminal-out").filter({ hasText: "6912" }).waitFor();
  await terminal.press("ArrowUp");
  assert.equal(await terminal.inputValue(), "Write-Output (1234 + 5678)");
  await side.locator('[title="清屏"]').click();
  assert.doesNotMatch(await side.locator(".embedded-terminal-out").innerText(), /6912/);
  await side.locator('[title="收起侧边工作区"]').click();
  await side.waitFor({ state: "hidden" });
  console.log("Terminal command, history and clear passed");
  const opening = app.waitForEvent("window", { timeout: 7000 });
  await page.keyboard.press("Control+Shift+n");
  const another = await opening;
  await another.locator(".brand-switcher").waitFor({ timeout: 8000 });
  assert.equal(await another.evaluate(async () => (await window.stark.getState()).customInstructions), persisted.customInstructions);
  await another.close();
  await page.locator(".brand-switcher").waitFor();
  assert.ok(await page.evaluate(async () => (await window.stark.backendStatus()).running));
  console.log("Second window shared saved preferences, closing it preserved the first window and backend");
  const sessionId = await page.evaluate(async cwd => {
    const s = window.stark;
    const { sessionId } = await s.newSession({ cwd, approvalMode: "ask" });
    await s.sendPrompt({ sessionId, text: "ARCHIVE_FIXTURE" });
    await s.saveState({ archivedSessionIds: [sessionId], threadTitles: { [sessionId]: "临时归档测试" } });
    return sessionId;
  }, cwd);
  await page.reload();
  await page.locator(".brand-switcher").waitFor();
  await page.keyboard.press("Control+,");
  await nav.filter({ hasText: "已归档的聊天" }).click();
  const archived = page.locator(".settings-row-line").filter({ hasText: "临时归档测试" });
  await archived.getByText("恢复", { exact: true }).click();
  await archived.waitFor({ state: "hidden" });
  assert.deepEqual(await page.evaluate(async () => (await window.stark.getState()).archivedSessionIds), []);
  assert.ok(await page.evaluate(async id => (await window.stark.listSessions(20)).some(s => s.sessionId === id), sessionId));
  console.log("Archived conversation restored and retained its backend session");
  await page.locator(".settings-back-btn").click();
  // Simulate overlapping requests without running commands, permitting real
  // tools, or contacting notification services.
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    globalThis.permissionAnswers = [];
    ipcMain.removeHandler("acp:respond-permission");
    ipcMain.handle("acp:respond-permission", (_, response) => {
      globalThis.permissionAnswers.push(response);
      return { ok: true };
    });
    const win = BrowserWindow.getAllWindows().find(w => w.isVisible());
    for (const [rpcId, command] of [[-81, "node --version"], [-81, "node --version"], [-82, "python --version"]]) {
      win.webContents.send("acp:permission-request", {
        rpcId, sessionId: "dsbot:test" + rpcId, botSession: true,
        toolCall: { title: "Execute " + command, kind: "execute", rawInput: { variant: "Bash", command, is_background: false } },
        options: [
          { kind: "allow_always", name: "Yes, and don't ask again for bash commands", optionId: "always-allow" },
          { kind: "allow_once", name: "Yes, proceed", optionId: "allow-once" },
          { kind: "reject_once", name: "No, and tell Grok what to do differently", optionId: "reject-once" },
        ],
      });
    }
  });
  const banner = page.locator(".permission-banner");
  await banner.waitFor();
  assert.equal(await banner.locator(".permission-preview").innerText(), "node --version");
  assert.doesNotMatch(await banner.innerText(), /always|don't ask|is_background/);
  await banner.getByRole("button", { name: "拒绝", exact: true }).click();
  await banner.locator(".permission-preview").filter({ hasText: "python --version" }).waitFor();
  await banner.getByRole("button", { name: "本次允许", exact: true }).click();
  await banner.waitFor({ state: "hidden" });
  assert.deepEqual(await app.evaluate(() => globalThis.permissionAnswers.map(a => [a.rpcId, a.optionId])),
    [[-81, "reject-once"], [-82, "allow-once"]]);
  console.log("Team approval queue removed duplicates and kept one-time decisions separate");
  assert.deepEqual(errors, []);
};
