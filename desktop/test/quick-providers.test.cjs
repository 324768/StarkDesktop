const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const quick = require("../electron/quick-providers.cjs");
const service = require("../electron/provider-service.cjs");

function memoryStorage() {
  const vault = new Map();
  return {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "test-only",
    encryptString(value) {
      const tag = String(vault.size);
      vault.set(tag, value);
      return Buffer.from(tag);
    },
    decryptString: (data) => vault.get(data.toString()),
  };
}
const empty = { activeProviderId: "builtin-xai", providers: [] };
const synth = { deepseek: "fixture-1", openai: "fixture-2", gemini: "fixture-3" };
async function catalog(url, { headers }) {
  const ok = !Object.values(headers).some((v) => v.includes("bad-field"));
  const body = url.includes("googleapis") ? { models: [{ name: "models/gemini-2.5-flash" }] }
    : { data: [{ id: url.includes("deepseek") ? "deepseek-flash" : "gpt-5-mini" }] };
  return { ok, status: ok ? 200 : 401, json: async () => body };
}
async function configure(keys, preferred, store = empty, storage = memoryStorage()) {
  const prepared = await quick.prepareQuickProviders({ keys }, storage, catalog);
  return { ...quick.mergeQuickProviders(store, prepared, preferred), storage };
}

test("batch saves successful rows only and preserves blanks, custom entries and failed rotations", async () => {
  const custom = { id: "deepseek", name: "My gateway" };
  const before = { activeProviderId: custom.id, providers: [custom] };
  const first = await configure(synth, "gemini", before);
  assert.equal(first.store.providers.length, 4);
  assert.equal(first.store.activeProviderId, "stark-quick-gemini");
  const after = await configure({ openai: "changed", gemini: "bad-field", deepseek: " " }, "gemini", first.store, first.storage);
  assert.equal(after.store.providers.length, 4);
  assert.equal(after.store.activeProviderId, "stark-quick-openai");
  assert.deepEqual(after.results.map((r) => r.ok), [true, false]);
  for (const idx of [0, 1, 3]) assert.equal(after.store.providers[idx], first.store.providers[idx]);
  const failed = await configure({ deepseek: "bad-field" }, undefined, after.store);
  assert.equal(failed.changed, false);
  assert.deepEqual(failed.store, after.store);
  assert.ok((await quick.testQuickProvider(after.store, "gemini", after.storage, catalog)).ok);
});

test("no plaintext or sealed credential returned to the renderer, unavailable storage fails closed", async () => {
  const { results, store } = await configure(synth);
  assert.doesNotMatch(JSON.stringify(store), /fixture-/);
  assert.doesNotMatch(JSON.stringify([quick.publicStore(store), results]), /sealedKey|fixture-/);
  await assert.rejects(configure(synth, undefined, empty, { isEncryptionAvailable: () => false }), /加密/);
  await assert.rejects(configure({ deepseek: "  " }), /至少/);
});

test("only the active official endpoint receives the key from storage", async () => {
  const { storage, store } = await configure(synth, "openai");
  const header = quick.makeAuthorization(store, storage);
  const url = new URL("https://api.openai.com/v1/responses");
  assert.equal(header("stark-quick-openai", url, "POST"), "Bearer fixture-2");
  assert.equal(header("custom", url, "POST"), null);
  assert.throws(() => header("stark-quick-deepseek", new URL("https://api.deepseek.com/chat/completions"), "POST"));
  assert.throws(() => header("stark-quick-openai", new URL("https://example.org/v1/responses"), "POST"));
});

test("GPT gateway uses its own models route for setup, reload and inference without falling back to OpenAI", async () => {
  const gateway = { baseUrl: "http://127.0.0.1:8000/v1", apiBackend: "chat_completions" };
  const storage = memoryStorage();
  const requests = [];
  const list = async (url, options) => {
    requests.push(url);
    assert.equal(options.headers.Authorization, "Bearer " + synth.openai);
    assert.equal(options.redirect, "error");
    return { ok: true, status: 200, json: async () => ({ data: [{ id: "gpt-5-mini" }, { id: "openai/gpt-5" }] }) };
  };
  const input = { keys: { openai: synth.openai }, openaiBaseUrl: gateway.baseUrl };
  const prepared = await quick.prepareQuickProviders(input, storage, list, gateway);
  const { store, results } = quick.mergeQuickProviders(empty, prepared);
  assert.equal(results[0].ok, true);
  assert.equal(store.providers[0].apiBackend, "chat_completions");
  assert.deepEqual(store.providers[0].models, ["gpt-5-mini", "openai/gpt-5"]);
  const fromDisk = JSON.parse(JSON.stringify(store));
  assert.ok((await quick.testQuickProvider(fromDisk, "openai", storage, list)).ok);
  const headers = quick.makeAuthorization(fromDisk, storage);
  const path = new URL(gateway.baseUrl + "/chat/completions");
  assert.equal(headers(fromDisk.activeProviderId, path, "POST"), "Bearer " + synth.openai);
  fromDisk.providers[0].baseUrl = "https://api.openai.com/v1";
  assert.equal((await quick.testQuickProvider(fromDisk, "openai", storage, list)).ok, false);
  assert.throws(() => headers(fromDisk.activeProviderId, new URL("https://api.openai.com/v1/chat/completions"), "POST"));
  assert.deepEqual(requests, [gateway.baseUrl + "/models", gateway.baseUrl + "/models"]);
});

test("an unconfirmed or changed destination sends nothing and a rejected gateway key is not retried elsewhere", async () => {
  const gateway = { baseUrl: "http://127.0.0.1:8000/v1", apiBackend: "responses" };
  const storage = memoryStorage();
  const attempted = [];
  const denied = async (url) => {
    attempted.push(url);
    return { ok: false, status: 401, json: async () => ({ error: { code: "invalid_api_key" } }) };
  };
  const keys = { openai: synth.openai };
  for (const openaiBaseUrl of [undefined, "https://example.org/v1", gateway.baseUrl]) {
    const [result] = await quick.prepareQuickProviders({ keys, openaiBaseUrl }, storage, denied, gateway);
    assert.equal(result.ok, false);
    if (openaiBaseUrl === gateway.baseUrl) assert.match(result.error, /网关/);
  }
  assert.deepEqual(attempted, [gateway.baseUrl + "/models"]);
});

test("an isolated HTTP gateway handles both discovery and streaming via the app proxy", async (t) => {
  const http = require("node:http");
  const { ProviderHeaderProxy } = require("../electron/provider-header-proxy.cjs");
  const calls = [];
  const server = http.createServer((req, res) => {
    calls.push([req.method, req.url, req.headers.authorization === "Bearer " + synth.openai]);
    req.resume();
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "gpt-5-mini" }] }));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end("data: [DONE]\n\n");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const gateway = { baseUrl: "http://127.0.0.1:" + server.address().port + "/v1", apiBackend: "chat_completions" };
  const storage = memoryStorage();
  const prepared = await quick.prepareQuickProviders(
    { keys: { openai: synth.openai }, openaiBaseUrl: gateway.baseUrl }, storage, fetch, gateway
  );
  const { store, changed } = quick.mergeQuickProviders(empty, prepared);
  assert.ok(changed);
  const proxy = new ProviderHeaderProxy();
  await proxy.start();
  t.after(() => proxy.stop());
  proxy.setRoutes(service.buildProviderRouteMap(store), quick.makeAuthorization(store, storage));
  const res = await fetch(proxy.getProxyBaseUrl(store.activeProviderId) + "/chat/completions", {
    method: "POST", headers: { authorization: "Bearer local-proxy" }, body: "{}",
  });
  assert.equal(res.status, 200);
  assert.match(await res.text(), /\[DONE\]/);
  assert.deepEqual(calls, [["GET", "/v1/models", true], ["POST", "/v1/chat/completions", true]]);
});

test("the generated TOML keeps secrets out of the agent config and aligns session titles", async (t) => {
  const { store } = await configure(synth, "deepseek");
  let text = "";
  t.mock.method(fs, "mkdirSync", () => {});
  t.mock.method(fs, "readFileSync", () => text);
  t.mock.method(fs, "existsSync", (f) => f.endsWith("config.toml"));
  t.mock.method(fs, "writeFileSync", (_f, v) => { text = v; });
  t.mock.method(fs, "renameSync", () => {});
  service.setBaseUrlRewriter((id) => "http://127.0.0.1:1234/" + id);
  t.after(() => service.setBaseUrlRewriter(null));
  for (const initial of ["", '[models]\nother = true\ndefault = "old"\n[unrelated]\nvalue = 1']) {
    text = initial;
    service.syncProvidersToGrokConfig(store);
    service.syncProvidersToGrokConfig(store);
    assert.doesNotMatch(text, /fixture-|sealedKey/);
    assert.equal(text.match(/^default =/gm)?.length, 1);
    assert.match(text, /session_summary = "stark-quick-deepseek\/deepseek-flash"/);
    if (initial) assert.match(text, /\[unrelated\]\nvalue = 1/);
  }
});
