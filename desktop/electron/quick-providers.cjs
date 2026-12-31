const { QUICK_PROVIDERS, discoverModels } = require("./quick-models.cjs");
const fs = require("fs");

const ids = Object.keys(QUICK_PROVIDERS);
const routeId = (id) => "stark-quick-" + id;
const failure = (error) => ({ ok: false, models: [], error });
const unavailable = "系统加密存储不可用，未保存密钥。";

// Addresses come from the local development profile, never an arbitrary renderer URL.
function readOpenAIEndpoint(file) {
  if (!fs.existsSync(file)) return QUICK_PROVIDERS.openai;
  try {
    const { baseUrl, apiBackend } = JSON.parse(fs.readFileSync(file, "utf8")).openai;
    const url = new URL(baseUrl);
    const local = require("net").isIPv4(url.hostname) &&
      /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(url.hostname);
    if ((url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
        url.username || url.password || url.search || url.hash ||
        !["chat_completions", "responses"].includes(apiBackend)) throw new Error();
    return { baseUrl: url.href.replace(/\/+$/, ""), apiBackend };
  } catch {
    throw new Error("请检查 quick-gateways.json 中的 GPT 网关地址与协议。");
  }
}

function selectEndpoint(id, input, recommended) {
  if (id !== "openai" || input.openaiBaseUrl === QUICK_PROVIDERS.openai.baseUrl) return QUICK_PROVIDERS[id];
  if (input.openaiBaseUrl !== recommended.baseUrl) {
    if (!input.openaiBaseUrl && recommended.baseUrl === QUICK_PROVIDERS.openai.baseUrl) return QUICK_PROVIDERS.openai;
    return null;
  }
  const apiBackend = input.openaiBackend || recommended.apiBackend;
  if (!["chat_completions", "responses"].includes(apiBackend)) return null;
  return { name: "GPT 网关", baseUrl: recommended.baseUrl, apiBackend };
}

function publicProvider(provider) {
  if (!provider?.quickId) return provider;
  const { sealedKey, apiKey, envKey, ...metadata } = provider;
  return metadata;
}

function publicStore(store) {
  return { ...store, providers: store.providers.map(publicProvider) };
}

function storageReady(storage) {
  return storage.isEncryptionAvailable() &&
    !(process.platform === "linux" && storage.getSelectedStorageBackend() === "basic_text");
}

function openKey(storage, record) {
  if (!storageReady(storage) || !record?.sealedKey) throw new Error(unavailable);
  const value = storage.decryptString(Buffer.from(record.sealedKey, "base64"));
  if (!value) throw new Error(unavailable);
  if (value.startsWith("{")) {
    const saved = JSON.parse(value);
    if (saved.id !== record.quickId || saved.baseUrl !== record.baseUrl || !saved.key) throw new Error(unavailable);
    return saved.key;
  }
  // Older profiles only stored a key and only supported the fixed official URLs.
  if (record.baseUrl !== QUICK_PROVIDERS[record.quickId]?.baseUrl) throw new Error(unavailable);
  return value;
}

// Validate only fields the user filled. Keep the old setting on failure or blank input.
async function prepareQuickProviders(input, storage, fetchImpl, recommended = QUICK_PROVIDERS.openai) {
  const { keys = {} } = input;
  const requested = ids.filter((id) => typeof keys[id] === "string" && keys[id].trim());
  if (!requested.length) throw new Error("请至少填写一家服务商的 API 密钥。");
  if (!storageReady(storage)) throw new Error(unavailable);
  return Promise.all(requested.map(async (id) => {
    const key = keys[id].trim();
    if (!/^[\x21-\x7e]{1,1024}$/.test(key)) {
      return { id, ...failure("请检查密钥中是否含空格、换行或多余字符。") };
    }
    const endpoint = selectEndpoint(id, input, recommended);
    if (!endpoint) return { id, ...failure("网关地址已变更，请重新打开模型设置后确认。") };
    const probe = await discoverModels(id, key, fetchImpl, endpoint.baseUrl);
    if (!probe.ok) return { id, ...probe };
    try {
      const sealedKey = storage.encryptString(JSON.stringify({ id, baseUrl: endpoint.baseUrl, key })).toString("base64");
      return { id, ...probe, sealedKey, endpoint };
    } catch {
      return { id, ...failure(unavailable) };
    }
  }));
}

// Merge against the latest store after network checks. Persist active selection only once.
function mergeQuickProviders(store, prepared, preferred) {
  const providers = [...store.providers];
  const results = [];
  for (const { sealedKey, endpoint, ...result } of prepared) {
    const { id, models } = result;
    if (!result.ok) {
      results.push(result);
      continue;
    }
    const key = routeId(id);
    const index = providers.findIndex((p) => p.id === key);
    if (index >= 0 && providers[index].quickId !== id) {
      results.push({ id, ...failure("已有同名自定义配置，已保留原配置。") });
      continue;
    }
    const record = {
      ...endpoint, id: key, quickId: id,
      kind: id === "deepseek" ? "deepseek" : "custom",
      authMode: "none", sealedKey, models,
      quotaConfig: providers[index]?.quotaConfig,
      updatedAt: new Date().toISOString(),
    };
    const old = providers[index];
    if (old?.modelContextWindows && old.baseUrl === record.baseUrl && old.apiBackend === record.apiBackend) {
      const kept = Object.entries(old.modelContextWindows).filter(([key]) => models.includes(key));
      if (kept.length) record.modelContextWindows = Object.fromEntries(kept);
    }
    if (index >= 0) providers[index] = record;
    else providers.push(record);
    results.push(result);
  }
  const chosen = results.find((r) => r.ok && r.id === preferred) || results.find((r) => r.ok);
  return {
    results,
    changed: !!chosen,
    store: { ...store, providers, activeProviderId: chosen ? routeId(chosen.id) : store.activeProviderId },
  };
}

async function testQuickProvider(store, id, storage, fetchImpl) {
  const record = store.providers.find((p) => p.quickId === id && p.id === routeId(id));
  if (!record || !ids.includes(id)) return failure("请先保存此服务商的密钥。");
  try {
    return await discoverModels(id, openKey(storage, record), fetchImpl, record.baseUrl);
  } catch {
    return failure("无法读取密钥，请在快速配置中重新填写。");
  }
}

// The key and its chosen destination are sealed together, including for local gateways.
function makeAuthorization(store, storage) {
  const records = new Map(store.providers.filter((p) => ids.includes(p.quickId)).map((p) => [p.id, p]));
  return (providerKey, target, method) => {
    const p = records.get(providerKey);
    if (!p) return null;
    const inference = p.apiBackend === "responses" ? "/responses" : "/chat/completions";
    const endpoint = new URL(p.baseUrl + (method === "GET" ? "/models" : inference));
    if (providerKey !== store.activeProviderId || providerKey !== routeId(p.quickId) ||
        !["GET", "POST"].includes(method) ||
        target.origin !== endpoint.origin || target.pathname !== endpoint.pathname ||
        target.username || target.password) {
      throw new Error("请求地址与已授权的模型接口不一致。");
    }
    return "Bearer " + openKey(storage, p);
  };
}

module.exports = { readOpenAIEndpoint, prepareQuickProviders, mergeQuickProviders, testQuickProvider, makeAuthorization, publicProvider, publicStore };
