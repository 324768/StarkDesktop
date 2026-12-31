// Offline. Set STARK_PLAYWRIGHT_CORE and STARK_CHROMIUM_PATH for a non-default installation.
const assert = require("node:assert/strict");
const path = require("node:path");
const { buildSync } = require("esbuild");
const { chromium } = require(process.env.STARK_PLAYWRIGHT_CORE || "playwright-core");
const root = path.resolve(__dirname, "..");

const source = buildSync({
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import React, { useState } from "react";
    import { createRoot } from "react-dom/client";
    import { I18nProvider } from "./src/i18n";
    import { EngineUpdateNotice, useEngineUpdates } from "./src/components/EngineUpdates";
    import { SettingsPage } from "./src/components/SettingsPage";
    function Test() {
      const updates = useEngineUpdates();
      const [section, setSection] = useState("");
      return section
        ? <SettingsPage initialSection={section} engineUpdates={updates}
            onBack={() => setSection("")} effectiveTheme="light" profile={{}}
            desktopState={{ logoVariant: "auto" }} backendStatus={{ running: true }} />
        : <EngineUpdateNotice updates={updates} onOpen={() => setSection("about")} />;
    }
    createRoot(document.getElementById("root")).render(
      <React.StrictMode><I18nProvider appLanguage="zh-CN"><Test /></I18nProvider></React.StrictMode>
    );
  ` },
  bundle: true, write: false, loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" },
}).outputFiles[0].text;

async function test(page) {
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  page.setDefaultTimeout(4000);
  await page.route("**/*", route => route.abort());
  await page.setContent('<div id="root"></div>');
  for (const file of ["codex.css", "profile.css", "chat-engine.css", "engine-updates.css"]) {
    await page.addStyleTag({ path: path.join(root, "src/styles", file) });
  }
  await page.evaluate(() => {
    const shared = {
      phase: "updated", source: "team", auto: true, desktopVersion: "1.0.0",
      checkedAt: Date.now(), canApply: false, canRollback: true,
      message: "启动检查已通过",
    };
    const models = {
      grok: { ...shared, engine: "grok", localAvailable: true, engineVersion: "1.0.45 (a3e4d8693ead)",
        upstream: "2bdd1d6a".repeat(5), latest: "abcdef12".repeat(5) },
      codex: { ...shared, engine: "codex", localAvailable: false, engineVersion: "0.175.0",
        upstream: "0.175.0", latest: "0.180.0" },
    };
    const update = (id, patch) => ({ ...Object.assign(models[id], patch) });
    window.reads = { grok: 0, codex: 0 };
    window.stark = {
      engineUpdateStatus: async id => {
        window.reads[id]++;
        return { ...models[id], notice: { id, title: "新版已生效", body: models[id].message } };
      },
      onEngineUpdate: cb => {
        window.emit = (id, patch, notice) => cb({ ...update(id, patch), notice });
        return () => { delete window.emit; };
      },
      onOpenEngineUpdates: cb => {
        window.openUpdates = cb;
        return () => { delete window.openUpdates; };
      },
      engineUpdateConfigure: async (patch, id) => update(id, patch.source ? { ...patch, auto: false } : patch),
      engineUpdateCheck: async id => {
        if (window.hold === id) await new Promise(resolve => { window.release = resolve; });
        if (window.fail === id) throw Error("检查失败 " + id);
        return update(id, { phase: "available", canApply: true, message: "有新版本" });
      },
      engineUpdateDefer: async id => update(id, { phase: "deferred", message: "明天提醒" }),
      engineUpdateApply: async id => update(id, { phase: "staged", canApply: false, canRollback: false, message: "准备就绪" }),
      engineUpdateRollback: async id => update(id, { phase: "staged", canRollback: false, message: "已安排恢复" }),
      openExternal: async url => { window.opened = url; },
    };
  });
  await page.addScriptTag({ content: source });
  const text = name => page.getByText(name, { exact: true });
  const button = (parent, name) => parent.getByRole("button", { name, exact: true });
  const click = (parent, name) => button(parent, name).click();
  const pageOpen = () => page.getByRole("heading", { name: "关于与更新" }).waitFor();
  const banner = name => page.getByRole("complementary", { name: name + " · 引擎更新通知" });
  const grokNotice = banner("Grok Build");
  const codexNotice = banner("Codex CLI");
  const panel = name => page.getByRole("region", { name, exact: true });
  const grok = panel("Grok Build"), codex = panel("Codex CLI");
  const toggle = parent => parent.getByRole("switch", { name: "自动更新引擎" });
  const sourceOf = parent => parent.getByLabel("更新来源");
  const emit = (id, patch, notice) => page.evaluate(args => window.emit(...args), [id, patch, notice]);

  await grokNotice.getByText("Grok Build · 新版已生效").waitFor();
  await codexNotice.getByText("Codex CLI · 新版已生效").waitFor();
  assert.deepEqual(await page.evaluate(() => window.reads), { grok: 1, codex: 1 });
  const first = await grokNotice.boundingBox(), second = await codexNotice.boundingBox();
  assert.ok(first.y + first.height < second.y);
  await emit("grok", { phase: "checking" });
  await grokNotice.getByText("Grok Build · 新版已生效").waitFor();
  await click(codexNotice, "关闭通知");
  await codexNotice.waitFor({ state: "hidden" });
  await click(grokNotice, "查看更新");
  await pageOpen();
  await text("S.T.A.R.K. Desktop v1.0.0").waitFor();
  const logos = await page.locator(".engine-version h2 .engine-icon").evaluateAll(async icons => {
    await Promise.all(icons.map(icon => icon.decode()));
    return icons.map(icon => icon.currentSrc);
  });
  assert.equal(new Set(logos).size, 2);
  await grok.getByText("1.0.45 (a3e4d8693ead)").waitFor();
  await grok.getByText("团队版对应的官方提交").waitFor();
  await click(grok, "abcdef12");
  assert.equal(await page.evaluate(() => window.opened), "https://github.com/xai-org/grok-build/commit/" + "abcdef12".repeat(5));
  assert(await button(grok, "检查更新").isDisabled());
  assert(await button(codex, "检查更新").isEnabled());
  assert.equal(await sourceOf(codex).locator("option").evaluateAll(opts => opts.map(o => o.value).join()), "team,official");
  await codex.getByText("团队最新版本").waitFor();
  await click(codex, "0.180.0");
  assert.equal(await page.evaluate(() => window.opened), "https://github.com/openai/codex/releases/tag/rust-v0.180.0");
  await click(codex, "0.175.0");
  assert.equal(await page.evaluate(() => window.opened), "https://github.com/openai/codex/releases/tag/rust-v0.175.0");
  await emit("grok", { phase: "current", latest: "2bdd1d6a".repeat(5), canRollback: false, message: "已是团队发布的最新版本" });
  await emit("codex", { phase: "available", canApply: true, canRollback: false,
    message: "检测到新版本 0.180.0，将在 60 秒后自动准备更新。" });
  await button(codex, "下载并安装").waitFor();
  assert.ok((await codex.boundingBox()).y < 600);
  await sourceOf(codex).selectOption("official");
  await codex.getByText("官方最新稳定版").waitFor();
  await codex.getByText(/npm.*跳过 Stark 团队审核/).waitFor();
  assert.equal(await sourceOf(grok).inputValue(), "team");
  assert.equal(await toggle(codex).getAttribute("aria-checked"), "false");
  assert.equal(await toggle(grok).getAttribute("aria-checked"), "true");
  await toggle(codex).click();
  assert.equal(await toggle(codex).getAttribute("aria-checked"), "true");
  if (process.env.STARK_ENGINE_UI_SCREENSHOT) {
    await page.mouse.move(0, 0);
    await page.locator(".engine-identity").evaluate(logo => {
      for (const animation of logo.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = 3600;
      }
    });
    await page.screenshot({ path: process.env.STARK_ENGINE_UI_SCREENSHOT });
  }
  await toggle(grok).click();
  assert.equal(await toggle(grok).getAttribute("aria-checked"), "false");
  assert.equal(await toggle(codex).getAttribute("aria-checked"), "true");
  await page.evaluate(() => { window.hold = "grok"; window.fail = "codex"; });
  await click(grok, "检查更新");
  await page.waitForFunction(() => !!window.release);
  assert(await toggle(grok).isDisabled());
  await click(codex, "检查更新");
  await codex.getByRole("alert").getByText("检查失败 codex").waitFor();
  assert.equal(await grok.getByRole("alert").count(), 0);
  await page.evaluate(() => { window.hold = window.fail = null; window.release(); });
  await grok.getByText("有新版本").waitFor();
  await button(grok, "下载并安装").waitFor();
  await click(codex, "检查更新");
  await codex.getByText("有新版本").waitFor();
  assert.equal(await codex.getByRole("alert").count(), 0);
  await sourceOf(grok).selectOption("local");
  await emit("grok", { latest: "abcdef12".repeat(5) });
  await grok.getByText("官方最新提交").waitFor();
  await button(grok, "立即构建").waitFor();
  await click(grok, "推迟 24 小时");
  await grok.getByText("明天提醒").waitFor();
  await click(codex, "下载并安装");
  await codex.getByText("下次启动时生效").waitFor();
  assert(await toggle(codex).isDisabled());
  assert(await toggle(grok).isEnabled());
  await click(grok, "立即构建");
  await grok.getByText("下次启动时生效").waitFor();
  assert(await button(grok, "检查更新").isDisabled());
  assert(await toggle(grok).isDisabled());

  for (const id of ["grok", "codex"]) await emit(id, { phase: "updated", message: "验证通过", canRollback: true });
  await click(grok, "恢复上一版");
  await click(codex, "恢复上一版");
  await click(grok, "取消");
  await click(codex, "确认恢复");
  await codex.getByText("已安排恢复").waitFor();
  await click(grok, "恢复上一版");
  await click(grok, "确认恢复");
  await grok.getByText("已安排恢复").waitFor();
  await click(page, "安全与健康");
  await page.locator("main").getByRole("button", { name: "关于与更新" }).click();
  await pageOpen();
  await click(page, "返回应用");
  await grokNotice.waitFor({ state: "hidden" });
  await codexNotice.waitFor({ state: "hidden" });

  for (const id of ["grok", "codex"]) await emit(id, { phase: "available" }, { id, title: "即将更新", body: "可暂缓" });
  await click(codexNotice, "推迟 24 小时");
  await codexNotice.waitFor({ state: "hidden" });
  await click(grokNotice, "推迟 24 小时");
  await grokNotice.waitFor({ state: "hidden" });
  await emit("codex", { phase: "error", message: "下载失败" }, { id: "3", title: "下载失败", body: "请重试" });
  await click(codexNotice, "关闭通知");
  await codexNotice.waitFor({ state: "hidden" });
  await page.evaluate(() => window.openUpdates());
  await pageOpen();
  await codex.getByText("下载失败").waitFor();
  await emit("grok", { phase: "rolled_back", message: "恢复成功" });
  await grok.getByText("已恢复上一版").waitFor();
  await emit("grok", { phase: "current", message: "已有最新源码", canApply: true });
  await grok.getByText("已检查源码").waitFor();
  for (const [id, item] of [["grok", grok], ["codex", codex]]) {
    await emit(id, { phase: "idle", external: true, message: "使用外部引擎" });
    await item.getByText("使用外部引擎").waitFor();
    assert(await button(item, "检查更新").isDisabled());
    assert(await toggle(item).isDisabled());
    assert(await sourceOf(item).isDisabled());
    assert.equal(await button(item, id === "grok" ? "立即构建" : "下载并安装").count(), 0);
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STARK_CHROMIUM_PATH });
  try {
    await test(await browser.newPage({ viewport: { width: 1024, height: 760 } }));
    console.log("PASS independent Grok and Codex updates, concurrent notices, actions, errors, defer and rollback");
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
