const assert = require("node:assert/strict");
const test = require("node:test");
const { QUICK_PROVIDERS, discoverModels } = require("../electron/quick-models.cjs");

const key = "mock-key-only";
const makeResponse = (payload, status = 200) => ({
  status, ok: status >= 200 && status < 300, json: async () => payload,
});
const byId = (...ids) => ({ data: ids.map((id) => ({ id })) });

test("discovery uses only fixed provider endpoints and header authentication", async () => {
  assert.ok(Object.isFrozen(QUICK_PROVIDERS));
  for (const [id, url, model, auth] of [
    ["deepseek", "https://api.deepseek.com/models", "deepseek-chat", { Authorization: "Bearer " + key }],
    ["openai", "https://api.openai.com/v1/models", "gpt-5-mini", { Authorization: "Bearer " + key }],
    ["gemini", "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
      "gemini-2.5-pro", { "x-goog-api-key": key }],
  ]) {
    assert.ok(Object.isFrozen(QUICK_PROVIDERS[id]));
    const calls = [];
    const result = await discoverModels(id, "  " + key + "  ", async (...args) => {
      calls.push(args);
      return makeResponse(id === "gemini" ? { models: [{ name: "models/" + model }] } : byId(model));
    });
    assert.equal(calls.length, 1);
    const [address, init] = calls[0];
    assert.equal(address, url);
    assert.equal(init.method, "GET");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal instanceof AbortSignal);
    assert.deepEqual(init.headers, auth);
    assert.equal(result.ok, true);
    assert.equal(result.status, 200);
    assert.ok(result.latencyMs >= 0);
    assert.deepEqual(result.models, [model]);
    assert.equal(JSON.stringify(result).includes(key), false);
  }
});

test("unknown providers and invalid keys never trigger a request", async () => {
  let calls = 0;
  for (const [id, token] of [
    ["constructor", key], ["__proto__", key], ["https://example.invalid", key], [["openai"], key],
    ["openai", null], ["gemini", "  "], ["deepseek", "abc\nxyz"], ["openai", {}],
  ]) {
    const result = await discoverModels(id, token, async () => { calls++; });
    assert.equal(result.ok, false);
    assert.deepEqual(result.models, []);
    assert.ok(result.error);
  }
  assert.equal(calls, 0);
});

test("DeepSeek prefers available Flash models without inventing any fallback", async () => {
  const entries = byId("deepseek-chat", "deepseek-v4-flash", "deepseek-flash", "deepseek-flash",
    "deepseek-embedding", "other", "deepseek-chat\n", "deepseek-foo/bar", null);
  entries.data.push({ id: "deepseek-dead", status: "retired" }, { id: "deepseek-past", expires_at: 1 });
  const result = await discoverModels("deepseek", key, async () => makeResponse(entries));
  assert.deepEqual(result.models, ["deepseek-flash", "deepseek-v4-flash", "deepseek-chat"]);
});

test("OpenAI prefers newer stable mini IDs and rejects special-purpose models", async () => {
  const entries = byId("gpt-5-mini-2025-10-10", "gpt-4o-mini", "gpt-5.2", "gpt-5.4-mini", "o3",
    "gpt-9-mini-preview", "text-embedding-3-small", "whisper-1", "gpt-image-1", "gpt-4o-mini-tts",
    "gpt-4o-transcribe", "gpt-4o-audio-preview", "gpt-4o-realtime", "gpt-4o-mini-search-preview",
    "o3-deep-research", "sora-2", "gpt-3.5-turbo-instruct");
  entries.data.push({ id: "gpt-5-dead", deprecated: true }, { id: "o1", active: false });
  const result = await discoverModels("openai", key, async () => makeResponse(entries));
  assert.deepEqual(result.models, ["gpt-5.4-mini", "gpt-4o-mini", "gpt-5.2", "o3", "gpt-5-mini-2025-10-10", "gpt-9-mini-preview"]);
});

test("Gemini strips the models prefix and checks generation support", async () => {
  const models = ["gemini-2.5-pro", "gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash",
    "gemini-3-flash-preview", "gemini-2.5-flash-native-audio-preview", "gemini-embedding-001",
    "gemini-2.5-flash-image", "gemini-2.5-pro-preview-tts", "veo-3"]
    .map((id) => ({ name: "models/" + id, supportedGenerationMethods: ["generateContent"] }));
  models.push({ name: "models/gemini-no-chat", supportedGenerationMethods: ["embedContent"] },
    { name: "models/gemini-old", expirationTime: "2020-01-01T00:00:00Z" });
  const result = await discoverModels("gemini", key, async () => makeResponse({ models }));
  assert.deepEqual(result.models, ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro", "gemini-3-flash-preview"]);
});

test("deduplication and sorting happen before truncation", async () => {
  const ids = Array.from({ length: 100 }, (_, i) => "gpt-" + (i + 1) + "-mini");
  const result = await discoverModels("openai", key, async () => makeResponse(byId(...ids, ...ids)));
  assert.equal(result.models.length, 32);
  assert.equal(new Set(result.models).size, 32);
  assert.equal(result.models[0], "gpt-100-mini");
});

test("network, timeout, redirect, HTTP, invalid and empty responses fail without echoing data", async () => {
  for (const request of [
    ...[302, 401, 403, 429, 500].map((status) => async () => makeResponse({ error: key }, status)),
    async () => { throw new Error(key); },
    async () => { throw new DOMException(key, "TimeoutError"); },
    async () => ({ ...makeResponse(byId("gpt-5")), redirected: true }),
    async () => ({ ...makeResponse({}), json: async () => { throw new SyntaxError(key); } }),
    async () => makeResponse({ error: { message: key } }),
    async () => makeResponse(byId("whisper-1")),
  ]) {
    const result = await discoverModels("openai", key, request);
    assert.equal(result.ok, false);
    assert.deepEqual(result.models, []);
    assert.match(result.error, /[\u4e00-\u9fff]/);
    assert.equal(JSON.stringify(result).includes(key), false);
  }
});

test("OpenAI authentication, project access and region errors are distinct and never echo the response", async () => {
  const cases = [
    [401, "invalid_api_key", "Incorrect API key provided", /官方 API/],
    [401, null, "Missing bearer authentication in header", /未收到/],
    [401, null, "IP not authorized", /IP/],
    [401, null, "Missing scopes: api.model.read", /读取模型列表/],
    [403, "insufficient_permissions", "Access denied", /读取模型列表/],
    [403, "unsupported_country_region_territory", "Access denied", /地区/],
    [403, "unknown", "Access denied", /拒绝访问/],
  ];
  for (const [status, code, message, pattern] of cases) {
    const r = await discoverModels("openai", key, async () =>
      makeResponse({ error: { code, message: message + " " + key } }, status)
    );
    assert.equal(r.ok, false);
    assert.match(r.error, new RegExp("HTTP " + status));
    assert.match(r.error, pattern);
    assert.ok(!JSON.stringify(r).includes(key));
  }
  const html = await discoverModels("openai", key, async () => ({
    ok: false, status: 403, json: async () => { throw new Error(key); },
  }));
  assert.match(html.error, /HTTP 403/);
  assert.doesNotMatch(html.error, /密钥无效/);
});
