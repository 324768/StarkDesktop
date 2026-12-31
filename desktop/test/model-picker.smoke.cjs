// Same isolated Playwright runtime as workspace-chat-ui.smoke.cjs. No provider requests.
const assert = require("node:assert/strict");
const path = require("node:path");
const { buildSync } = require("esbuild");
const { chromium } = require(process.env.STARK_PLAYWRIGHT_CORE || "playwright-core");
const root = path.resolve(__dirname, "..");

async function check() {
  const contents = `
    import React from "react";
    import { createRoot } from "react-dom/client";
    import { PowerSlider } from "./src/components/PowerSlider";
    const names = ["gpt-6.3-astra", ...Array.from({length: 23}, (_, i) => "gpt-local-" + i)];
    const models = names.map(name => ({ name: name + " · GPT 网关", modelId: "gateway/" + name,
      providerId:"gateway", providerName:"GPT 网关" }));
    const providerModels = ["deepseek-flash", "deepseek-v4-pro"].map(name => ({
      modelId: "ds-route/" + name, name, providerId:"ds-route", providerName:"DeepSeek" }));
    window.calls = [];
    createRoot(document.getElementById("root")).render(
      <PowerSlider models={models} selectedModel={models[0].modelId} sessionKey="test"
        providerModels={providerModels} onSwitchProvider={model => {
          window.calls.push(model.modelId);
          return new Promise(resolve => { window.finish = resolve; });
        }}
        onSelectModel={id => calls.push(id)} subagentBoost={false} reasoningEffort="high" />
    );
  `;
  const bundle = buildSync({ stdin:{ contents, loader:"tsx", resolveDir:root }, write:false,
    bundle:true, platform:"browser", loader:{ ".css":"empty" } }).outputFiles[0].text;
  const browser = await chromium.launch({ executablePath: process.env.STARK_CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport:{ width:960, height:630 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(2400);
    await page.setContent('<html lang="zh-CN"><body><div id="root" style="position:fixed;right:4px;bottom:12px;height:auto;width:auto"></div></body></html>');
    for (const sheet of ["codex.css", "power-slider.css"]) {
      await page.addStyleTag({ path:path.join(root, "src/styles", sheet) });
    }
    await page.addScriptTag({ content:bundle });
    const picker = page.locator(".ps-models");
    const search = picker.locator("input.ps-model-search");
    const rows = picker.locator(".ps-row");
    const inBounds = () => page.waitForFunction(() => {
      const r = document.querySelector(".ps-models")?.getBoundingClientRect();
      return r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    });
    await page.locator(".ps-chip").click();
    await page.locator(".ps-segment").click();
    await search.waitFor();
    assert.ok(await search.evaluate(el => el === document.activeElement));
    await inBounds();
    assert.ok(await page.evaluate(() => document.querySelector(".ps-models").getBoundingClientRect().bottom
      < document.querySelector(".ps-chip").getBoundingClientRect().top));
    assert.equal(await rows.count(), 26);
    await search.fill("gpt 网关 6.3");
    assert.equal(await rows.count(), 1);
    await search.fill("unknown-model");
    assert.equal(await rows.count(), 0);
    await search.press("Enter");
    await search.press("Escape");
    assert.equal(await search.inputValue(), "");
    await picker.locator(".ps-provider-filter").filter({ hasText: "DeepSeek" }).click();
    assert.equal(await rows.count(), 2);
    assert.ok(await picker.getByText("切换并新建对话", { exact:true }).isVisible());
    await picker.locator(".ps-provider-filter").first().click();
    for (const alias of ["深度求索", "DS", "ｄｓ"]) {
      await search.fill(alias);
      assert.equal(await rows.count(), 2);
    }
    assert.ok(await picker.evaluate(el =>
      el.getBoundingClientRect().bottom - el.querySelector(".ps-row:last-child").getBoundingClientRect().bottom < 32
    ), "short searches fit their results without a large empty panel");
    await page.setViewportSize({ width:305, height:340 });
    await inBounds();
    await search.dispatchEvent("keydown", { key:"Enter", isComposing:true });
    await search.dispatchEvent("keydown", { key:"Enter", keyCode:229 });
    assert.deepEqual(await page.evaluate(() => calls), []);
    await search.press("ArrowDown");
    await search.press("Enter");
    await page.keyboard.press("Enter");
    assert.deepEqual(await page.evaluate(() => calls), ["ds-route/deepseek-v4-pro"]);
    await page.evaluate(() => finish(false));
    await search.fill("ds flash");
    await rows.first().click();
    await page.evaluate(() => finish(true));
    await picker.waitFor({ state:"hidden" });
    await page.evaluate(() => { document.querySelector("#root").style.cssText="position:fixed;top:4px;left:4px;height:auto;width:auto"; });
    await page.locator(".ps-chip").click();
    await page.locator(".ps-segment").click();
    await inBounds();
    assert.equal(await search.inputValue(), "");
    assert.ok(await page.evaluate(() => document.querySelector(".ps-models").getBoundingClientRect().top
      > document.querySelector(".ps-chip").getBoundingClientRect().bottom));
    await search.fill("gateway/gpt-local-21");
    await search.press("Enter");
    assert.deepEqual(await page.evaluate(() => calls), ["ds-route/deepseek-v4-pro", "ds-route/deepseek-flash", "gateway/gpt-local-21"]);
    assert.deepEqual(errors, []);
    console.log("PASS model picker search, provider filters, Windows IME, keyboard, switching and viewport bounds");
  } finally { await browser.close(); }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
