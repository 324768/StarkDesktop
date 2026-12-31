const assert = require("node:assert/strict");
const path = require("node:path");

module.exports = async function checkProviders({ page, fixture, until, cwd }) {
  await page.waitForFunction(async () => (await window.stark.backendStatus()).running);
  const draft = page.locator(".composer-textarea").first();
  const menu = page.locator(".ps-models");
  const search = menu.locator(".ps-model-search");
  const chip = page.locator(".ps-chip").first();
  const open = async query => {
    await chip.click();
    await page.locator(".ps-segment").click();
    await search.fill(query);
  };
  const send = async (text, model) => {
    await draft.fill(text);
    await draft.press("Enter");
    await until(() => fixture.requests.some(r => r.latest.includes(text)), "prompt for " + model, 10000);
    await page.locator(".om-action-btn.responding").waitFor({ state:"hidden" });
    assert.equal(fixture.requests.find(r => r.latest.includes(text)).model, model);
  };
  await chip.filter({ hasText: "smoke-chief" }).waitFor();
  await send("ORIGINAL_PROVIDER_ONLY", "smoke-chief");
  const sessionId = await page.evaluate(async () => (await window.stark.listSessions(10))[0].sessionId);
  await draft.fill("old conversation draft");
  await open("ds");
  await menu.locator(".ps-row").nth(1).waitFor();
  assert.equal(await menu.locator(".ps-row").count(), 2);
  if (process.env.STARK_QA_CAPTURE) {
    await page.screenshot({ path: path.join(process.env.STARK_QA_CAPTURE, "provider-search.png") });
  }
  await search.press("ArrowDown");
  await search.press("Enter");
  await chip.filter({ hasText: "deepseek-v4-pro" }).waitFor({ timeout: 6000 });
  assert.equal(await draft.inputValue(), "");
  assert.equal(await page.locator(".msg-user-bubble").count(), 0);
  await send("DEEPSEEK_ONLY", "deepseek-v4-pro");
  assert.equal((await page.evaluate(() => window.stark.getCachedModels()))[0].modelId, "deepseek-v4-pro");
  await assert.rejects(page.evaluate(id => window.stark.sendPrompt({ sessionId:id, text:"ORIGINAL_PROVIDER_ONLY" }), sessionId), /原服务商/);
  await page.keyboard.press("Control+n");
  await draft.fill("new chat draft");
  await open("smoke-writer");
  await menu.locator(".ps-row").click();
  await chip.filter({ hasText: "smoke-writer" }).waitFor({ timeout:6000 });
  assert.equal(await draft.inputValue(), "new chat draft");
  await send("BACK_ON_ORIGINAL", "smoke-writer");
  await page.evaluate(async ({sessionId, cwd}) => {
    await window.stark.loadSession({ sessionId, cwd });
    await window.stark.sendPrompt({ sessionId, text: "RESUMED_ORIGINAL" });
  }, { sessionId, cwd });
  assert.equal(fixture.requests.find(r => r.latest.includes("RESUMED_ORIGINAL"))?.model, "smoke-chief");
  console.log("Search, separate provider routes, new draft retention and isolated history passed");
};
