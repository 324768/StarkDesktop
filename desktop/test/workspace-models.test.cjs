const { test } = require("node:test");
const assert = require("node:assert/strict");
const { otherModels, ownerOf, switcher } = require("../electron/workspace-models.cjs");
const { buildManagedTomlBlock } = require("../electron/provider-service.cjs");

function fixture() {
  const original = { activeProviderId: "stark-quick-openai", providers: [
    { id: "stark-quick-openai", quickId: "openai", name: "GPT", baseUrl: "https://gateway.invalid/v1",
      models: ["gpt-demo"], sealedKey: "sensitive" },
    { id: "deepseek", name: "DeepSeek", baseUrl: "https://another.invalid/secret", authMode: "api_key",
      models: ["deepseek-flash", "deepseek-v4-pro"], apiKey: "sensitive" },
  ] };
  const target = { providerId: "deepseek", modelId: "deepseek-v4-pro" };
  let store = original;
  let busy = false;
  const restart = [];
  const select = switcher({
    read: () => store, busy: () => busy,
    apply: async next => { store = next; restart.push(next.activeProviderId); },
    restart: async () => {},
  });
  return { original, target, select, read: () => store, restart, setBusy: b => { busy = b; } };
}

test("switch candidates include only model metadata from other providers", () => {
  const { original } = fixture();
  const choices = otherModels(original);
  assert.deepEqual(choices.map(m => m.modelId), ["deepseek-flash", "deepseek-v4-pro"]);
  assert.equal(choices[0].providerName, "DeepSeek");
  assert.doesNotMatch(JSON.stringify(choices), /sensitive|secret|https|apiKey|sealedKey/);
  assert.equal(ownerOf(original, "stark-quick-openai/gpt-demo"), "stark-quick-openai");
  assert.equal(ownerOf(original, "deepseek-v4-pro"), "deepseek");
});

test("switching checks the requested provider and model and pins summaries to the chosen route", async () => {
  const f = fixture();
  await assert.rejects(f.select({ ...f.target, modelId: "gpt-demo" }));
  f.setBusy(true);
  await assert.rejects(f.select(f.target));
  assert.equal(f.read(), f.original);
  f.setBusy(false);
  await f.select(f.target);
  assert.deepEqual(f.restart, ["deepseek"]);
  assert.equal(f.read().activeProviderId, "deepseek");
  assert.equal(f.read().providers[1].models[0], "deepseek-v4-pro");
  assert.equal(f.original.providers[1].models[0], "deepseek-flash");
  assert.match(buildManagedTomlBlock(f.read()), /session_summary = "deepseek-v4-pro"/);
});

test("concurrent switches are rejected and failed restarts restore the previous configuration", async () => {
  const { target, original } = fixture();
  let writes = [], calls = 0;
  const change = switcher({
    read: () => original, busy: () => false,
    apply: store => writes.push(store),
    restart: async () => { if (!calls++) throw Error("restart failure"); },
  });
  const first = change(target);
  await assert.rejects(change(target));
  await assert.rejects(first);
  assert.equal(calls, 2);
  assert.equal(writes.length, 2);
  assert.deepEqual(writes.at(-1), original);
});
