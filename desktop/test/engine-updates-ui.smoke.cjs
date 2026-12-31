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
  for (const file of ["codex.css", "profile.css", "engine-updates.css"]) {
    await page.addStyleTag({ path: path.join(root, "src/styles", file) });
  }
  await page.evaluate(() => {
    const model = {
      phase: "updated", source: "team", auto: true, localAvailable: true,
      engineVersion: "1.2.3", desktopVersion: "4.5.6", upstream: "12345678".repeat(5),
      latest: "abcdef12".repeat(5), checkedAt: Date.now(), canApply: false, canRollback: true,
      message: "启动检查已通过",
    };
    const update = patch => ({ ...Object.assign(model, patch) });
    window.reads = 0;
    window.stark = {
      engineUpdateStatus: async () => {
        window.reads++;
        return { ...model, notice: { id: "1", title: "新版已生效", body: model.message } };
      },
      onEngineUpdate: cb => {
        window.emit = (patch, notice) => cb({ ...update(patch), notice });
        return () => { delete window.emit; };
      },
      onOpenEngineUpdates: cb => {
        window.openUpdates = cb;
        return () => { delete window.openUpdates; };
      },
      engineUpdateConfigure: async patch => update(patch),
      engineUpdateCheck: async () => update({ phase: "available", canApply: true, message: "有新版本" }),
      engineUpdateDefer: async () => update({ phase: "deferred", message: "明天提醒" }),
      engineUpdateApply: async () => update({ phase: "staged", canApply: false, message: "准备就绪" }),
      engineUpdateRollback: async () => update({ phase: "staged", canRollback: false, message: "已安排恢复" }),
      openExternal: async url => { window.opened = url; },
    };
  });
  await page.addScriptTag({ content: source });
  const text = name => page.getByText(name, { exact: true });
  const button = name => page.getByRole("button", { name, exact: true });
  const click = name => button(name).click();
  const pageOpen = () => page.getByRole("heading", { name: "关于与更新" }).waitFor();
  const notice = page.getByRole("complementary", { name: "引擎更新通知" });

  await text("新版已生效").waitFor();
  assert.equal(await page.evaluate(() => window.reads), 1);
  await page.evaluate(() => window.emit({ phase: "checking" }));
  await text("新版已生效").waitFor();
  await click("查看更新");
  await pageOpen();
  await text("S.T.A.R.K. Desktop v4.5.6").waitFor();
  await text("当前引擎 · 1.2.3").waitFor();
  await page.getByText("团队版对应的官方提交").waitFor();
  await click("abcdef12");
  assert.equal(await page.evaluate(() => window.opened), "https://github.com/xai-org/grok-build/commit/" + "abcdef12".repeat(5));
  assert(await button("检查更新").isDisabled());
  await page.evaluate(() => window.emit({ phase: "current" }));
  const toggle = page.getByRole("switch", { name: "自动更新引擎" });
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-checked"), "false");
  await click("检查更新");
  await text("有新版本").waitFor();
  await button("下载并安装").waitFor();
  await page.getByLabel("更新来源").selectOption("local");
  await page.getByText("官方最新提交").waitFor();
  await button("立即构建").waitFor();
  await click("推迟 24 小时");
  await text("明天提醒").waitFor();
  await click("立即构建");
  await text("下次启动时生效").waitFor();
  assert(await button("检查更新").isDisabled());
  assert(await toggle.isDisabled());
  await page.evaluate(() => window.emit({ phase: "updated", message: "验证通过" }));
  await click("恢复上一版");
  await click("取消");
  await click("恢复上一版");
  await click("确认恢复");
  await text("已安排恢复").waitFor();
  await click("安全与健康");
  await page.locator("main").getByRole("button", { name: "关于与更新" }).click();
  await pageOpen();
  await click("返回应用");
  await notice.waitFor({ state: "hidden" });

  await page.evaluate(() => window.emit({ phase: "available" }, { id: "2", title: "即将更新", body: "可暂缓" }));
  await notice.waitFor();
  await click("推迟 24 小时");
  await notice.waitFor({ state: "hidden" });
  await page.evaluate(() => window.emit({ phase: "error", message: "下载失败" }, { id: "3", title: "下载失败", body: "请重试" }));
  await notice.waitFor();
  await click("关闭通知");
  await notice.waitFor({ state: "hidden" });
  await page.evaluate(() => window.openUpdates());
  await pageOpen();
  await text("下载失败").waitFor();
  await page.evaluate(() => window.emit({ phase: "rolled_back", message: "恢复成功" }));
  await text("已恢复上一版").waitFor();
  await page.evaluate(() => window.emit({ phase: "current", message: "已有最新源码", canApply: true }));
  await text("已检查源码").waitFor();
  await page.evaluate(() => window.emit({ phase: "idle", external: true, message: "使用外部引擎" }));
  await text("使用外部引擎").waitFor();
  assert(await button("检查更新").isDisabled());
  assert(await toggle.isDisabled());
  assert(await page.getByLabel("更新来源").isDisabled());
  assert.equal(await button("立即构建").count(), 0);
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STARK_CHROMIUM_PATH });
  try {
    await test(await browser.newPage({ viewport: { width: 1024, height: 760 } }));
    console.log("PASS engine updates, startup notice, action routing, defer and rollback");
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
