const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { detectSystemProxyEnv } = require("./acp-bridge.cjs");

const GROK_DIR = path.join(os.homedir(), ".grok");
const GROK_CONFIG_FILE = path.join(GROK_DIR, "config.toml");
const STARK_DIR = path.join(os.homedir(), ".stark");
const PROVIDERS_FILE = path.join(STARK_DIR, "providers.json");

const MANAGED_START = "# >>> S.T.A.R.K. MANAGED PROVIDERS START >>>";
const MANAGED_END = "# <<< S.T.A.R.K. MANAGED PROVIDERS END <<<";

let baseUrlRewriter = null;

function setBaseUrlRewriter(fn) {
  baseUrlRewriter = typeof fn === "function" ? fn : null;
}

function buildProviderRouteMap(store) {
  const routes = {};
  for (const p of store?.providers || []) {
    if (!p || !p.baseUrl) continue;
    const pKey = slugifyId(p.id || p.name);
    routes[pKey] = normalizeBaseUrl(p.baseUrl);
  }
  return routes;
}

function slugifyId(name) {
  const base = String(name || "provider")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `provider-${Date.now().toString(36)}`;
}

function tomlString(str) {
  return JSON.stringify(String(str ?? ""));
}

function normalizeBaseUrl(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

function readProvidersStore(strict = false) {
  const fallback = { activeProviderId: "builtin-xai", providers: [] };
  try {
    if (fs.existsSync(PROVIDERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PROVIDERS_FILE, "utf8"));
      if (strict && !Array.isArray(parsed?.providers)) throw new Error("Invalid provider store");
      return {
        activeProviderId: parsed?.activeProviderId || "builtin-xai",
        providers: Array.isArray(parsed?.providers) ? parsed.providers : [],
      };
    }
  } catch {
    if (strict) throw new Error("已有模型配置无法读取，未覆盖原文件。");
  }
  return fallback;
}

function writeAtomic(file, content) {
  const tmp = file + "." + process.pid + ".tmp";
  try {
    fs.writeFileSync(tmp, content, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

function writeProvidersStore(store) {
  fs.mkdirSync(STARK_DIR, { recursive: true });
  const next = {
    activeProviderId: store?.activeProviderId || "builtin-xai",
    providers: Array.isArray(store?.providers) ? store.providers : [],
  };
  writeAtomic(PROVIDERS_FILE, JSON.stringify(next, null, 2));
  return next;
}

function stripManagedBlock(tomlText) {
  const startIdx = tomlText.indexOf(MANAGED_START);
  const endIdx = tomlText.indexOf(MANAGED_END);
  if (startIdx >= 0 && endIdx > startIdx) {
    const before = tomlText.slice(0, startIdx).replace(/\s+$/, "");
    const after = tomlText.slice(endIdx + MANAGED_END.length).replace(/^\s+/, "");
    return [before, after].filter(Boolean).join("\n\n");
  }
  return tomlText.trimEnd();
}

// The renderer and the ACP catalog must offer the same selectors. DeepSeek's
// Chat Completions API maps medium and xhigh to high. Off needs a separate
// thinking switch, so it is not advertised as an effort on this transport.
// https://api-docs.deepseek.com/guides/thinking_mode/
function providerEfforts(backend, modelId) {
  if (backend === "chat_completions" && /(?:^|\/)deepseek-(?:flash|v4-(?:flash|pro))$/i.test(modelId)) {
    return ["low", "high", "max"];
  }
  return [];
}

function validWindow(value) {
  return Number.isSafeInteger(value) && value >= 1024 && value <= 10_000_000;
}

function modelWindow(provider, modelId) {
  const override = provider.modelContextWindows?.[modelId];
  if (validWindow(override)) return override;
  const fallback = Math.round(Number(provider.contextWindow));
  // A missing value lets ACP choose its default. Never replace live metadata
  // with a made-up limit when quick setup returned only model IDs.
  return Number.isSafeInteger(fallback) && fallback > 0 ? fallback : null;
}

function withQuickContextWindow(store, { providerId, modelId, contextWindow } = {}) {
  const provider = store.providers.find(p => p.id === providerId);
  if (providerId !== "stark-quick-openai" || provider?.quickId !== "openai" ||
      typeof modelId !== "string" || !provider.models?.includes(modelId)) {
    throw new Error("模型配置已变化，请刷新后重试。");
  }
  if (contextWindow !== null && !validWindow(contextWindow)) {
    throw new Error("上下文窗口必须是 1024 到 10000000 之间的整数。");
  }
  const next = { ...provider, updatedAt: new Date().toISOString() };
  const windows = { ...provider.modelContextWindows, [modelId]: contextWindow };
  if (contextWindow === null) delete windows[modelId];
  if (Object.keys(windows).length) next.modelContextWindows = windows;
  else delete next.modelContextWindows;
  return { ...store, providers: store.providers.map(p => p === provider ? next : p) };
}

function buildManagedTomlBlock(store, hasExternalModelsSection = false, rewrite = baseUrlRewriter) {
  const providers = (store.providers || []).filter((p) => p && p.baseUrl);
  if (providers.length === 0) return "";

  const lines = [MANAGED_START];

  // If a custom provider is selected as active and has at least one model, set [models].default
  const activeCustom = providers.find((p) => p.id === store.activeProviderId);
  if (
    !hasExternalModelsSection &&
    activeCustom &&
    Array.isArray(activeCustom.models) &&
    activeCustom.models.length > 0
  ) {
    const firstModel = activeCustom.models[0];
    const catalogKey = makeCatalogKey(activeCustom.id, firstModel);
    lines.push("[models]");
    lines.push(`default = ${tomlString(catalogKey)}`);
    if (activeCustom.quickId || activeCustom.useForSessionSummary) {
      lines.push(`session_summary = ${tomlString(catalogKey)}`);
    }
    lines.push("");
  }

  for (const p of providers) {
    const pKey = slugifyId(p.id || p.name);
    const baseUrl = normalizeBaseUrl(p.baseUrl);
    const effectiveBaseUrl = rewrite ? rewrite(pKey, baseUrl) || baseUrl : baseUrl;
    const backend = p.apiBackend || "chat_completions";

    lines.push(`[model_providers.${tomlString(pKey)}]`);
    lines.push(`base_url = ${tomlString(effectiveBaseUrl)}`);
    lines.push(`api_backend = ${tomlString(backend)}`);

    if (p.contextWindow && Number(p.contextWindow) > 0) {
      lines.push(`context_window = ${Math.round(Number(p.contextWindow))}`);
    }

    if (p.quickId) {
      // The agent requires an auth indicator. Only the local proxy uses the actual key.
      if (effectiveBaseUrl.startsWith("http://127.0.0.1:")) lines.push('api_key = "local-proxy"');
    } else if (backend === "messages") {
      // Anthropic Messages uses x-api-key + anthropic-version headers
      if (p.authMode === "api_key" && p.apiKey) {
        lines.push(
          `extra_headers = { "x-api-key" = ${tomlString(p.apiKey)}, "anthropic-version" = "2023-06-01" }`
        );
      } else if (p.authMode === "env_key" && p.envKey) {
        lines.push(`extra_headers = { "anthropic-version" = "2023-06-01" }`);
        lines.push(`env_http_headers = { "x-api-key" = ${tomlString(p.envKey)} }`);
      } else {
        lines.push(`extra_headers = { "anthropic-version" = "2023-06-01" }`);
      }
    } else {
      if (p.authMode === "api_key" && p.apiKey) {
        lines.push(`api_key = ${tomlString(p.apiKey)}`);
      } else if (p.authMode === "env_key" && p.envKey) {
        lines.push(`env_key = ${tomlString(p.envKey)}`);
      }
    }

    lines.push("");

    const modelList =
      Array.isArray(p.models) && p.models.length > 0 ? p.models : [];

    for (const rawModelId of modelList) {
      const mId = String(rawModelId || "").trim();
      if (!mId) continue;
      const catalogKey = makeCatalogKey(pKey, mId);
      const displayName =
        p.name && !mId.toLowerCase().includes(p.name.toLowerCase())
          ? `${mId} (${p.name})`
          : mId;

      lines.push(`[model.${tomlString(catalogKey)}]`);
      lines.push(`model = ${tomlString(mId)}`);
      lines.push(`name = ${tomlString(displayName)}`);
      lines.push(`description = ${tomlString(`${p.name} · ${baseUrl}`)}`);
      lines.push(`model_provider = ${tomlString(pKey)}`);
      const efforts = providerEfforts(backend, mId);
      if (efforts.length) {
        lines.push(`reasoning_efforts = [${efforts.map(tomlString).join(", ")}]`);
        lines.push('reasoning_effort = "high"');
      }
      if (p.kind === "bedrock-mantle" || backend === "responses") {
        if (p.kind === "bedrock-mantle") {
          lines.push(`reasoning_summary = "none"`);
        }
      }
      const limit = modelWindow(p, mId);
      if (limit) lines.push(`context_window = ${limit}`);
      lines.push("");
    }
  }

  lines.push(MANAGED_END);
  return lines.join("\n");
}

function makeCatalogKey(providerId, modelId) {
  const m = String(modelId || "").trim();
  const p = slugifyId(providerId);
  if (m.toLowerCase().startsWith(`${p}-`) || m.toLowerCase().startsWith(`${p}/`)) {
    return m;
  }
  return `${p}/${m}`;
}

function syncProvidersToGrokConfig(store) {
  fs.mkdirSync(GROK_DIR, { recursive: true });
  const existing = fs.existsSync(GROK_CONFIG_FILE)
    ? fs.readFileSync(GROK_CONFIG_FILE, "utf8")
    : "";
  let cleaned = stripManagedBlock(existing);
  const hasExternalModels = /^\s*\[models\]\s*$/m.test(cleaned);
  if (hasExternalModels) {
    const activeCustom = (store.providers || []).find((p) => p.id === store.activeProviderId);
    if (activeCustom && Array.isArray(activeCustom.models) && activeCustom.models.length > 0) {
      const catalogKey = makeCatalogKey(activeCustom.id, activeCustom.models[0]);
      cleaned = cleaned.replace(/^([ \t]*\[models\][ \t]*\r?\n?)([\s\S]*?)(?=^[ \t]*\[|(?![\s\S]))/m, (_, hdr, body) => {
        const keys = activeCustom.quickId || activeCustom.useForSessionSummary
          ? ["default", "session_summary"] : ["default"];
        for (const key of keys) {
          const line = key + " = " + tomlString(catalogKey);
          const pattern = new RegExp("^[ \\t]*" + key + "\\s*=.*$", "m");
          body = pattern.test(body) ? body.replace(pattern, () => line) : line + "\n" + body;
        }
        return hdr.trimEnd() + "\n" + body;
      });
    }
  }
  const block = buildManagedTomlBlock(store, hasExternalModels);
  const next = [cleaned, block].filter(Boolean).join("\n\n") + "\n";
  if (next !== existing) writeAtomic(GROK_CONFIG_FILE, next);
}

function buildCustomModelOptions(store, activeOnly = false) {
  const out = [];
  const activeId = store.activeProviderId || "builtin-xai";
  let targetProviders = [...(store.providers || [])];
  if (activeOnly) {
    targetProviders = targetProviders.filter((p) => p.id === activeId);
  } else {
    targetProviders.sort((a, b) => {
      if (a.id === activeId) return -1;
      if (b.id === activeId) return 1;
      return 0;
    });
  }

  for (const p of targetProviders) {
    const pKey = slugifyId(p.id || p.name);
    for (const rawModelId of p.models || []) {
      const mId = String(rawModelId || "").trim();
      if (!mId) continue;
      const catalogKey = makeCatalogKey(pKey, mId);
      const backend = p.apiBackend || "chat_completions";
      const efforts = providerEfforts(backend, mId);
      const supported = efforts.length > 0 || backend === "messages";
      out.push({
        modelId: catalogKey,
        name:
          p.name && !mId.toLowerCase().includes(p.name.toLowerCase())
            ? `${mId} · ${p.name}`
            : mId,
        description: `${p.name} (${normalizeBaseUrl(p.baseUrl)})`,
        contextWindow: modelWindow(p, mId),
        supportsReasoningEffort: supported,
        defaultReasoningEffort: supported ? "high" : undefined,
        reasoningEfforts: efforts.map((value) => ({ id: value, value, label: value, default: value === "high" })),
        baseUrl: normalizeBaseUrl(p.baseUrl),
        providerId: p.id,
        providerName: p.name,
      });
    }
  }
  return out;
}

function saveProvider(input) {
  const store = readProvidersStore();
  const baseUrl = normalizeBaseUrl(input.baseUrl);
  const name = String(input.name || "").trim();
  if (!name || !baseUrl) {
    throw new Error("名称和基础 URL 不能为空");
  }

  const id = input.id ? String(input.id) : slugifyId(name);
  if (store.providers.some((p) => p.quickId && p.id === id)) {
    throw new Error("请使用快速配置更新此服务商。");
  }
  const models = Array.isArray(input.models)
    ? Array.from(new Set(input.models.map((m) => String(m || "").trim()).filter(Boolean)))
    : [];

  const record = {
    id,
    name,
    kind: input.kind || "custom",
    baseUrl,
    apiBackend: input.apiBackend || "chat_completions",
    authMode: input.authMode || "api_key",
    apiKey: input.authMode === "api_key" ? String(input.apiKey || "").trim() : "",
    envKey: input.authMode === "env_key" ? String(input.envKey || "").trim() : "",
    models,
    contextWindow: Number(input.contextWindow) || 128000,
    updatedAt: new Date().toISOString(),
  };

  const idx = store.providers.findIndex((p) => p.id === id);
  if (idx >= 0) {
    // Preserve existing cc-switch quotaConfig unless explicitly passed
    record.quotaConfig =
      input.quotaConfig !== undefined ? input.quotaConfig : store.providers[idx].quotaConfig;
    if (store.providers[idx].useForSessionSummary) record.useForSessionSummary = true;
    store.providers[idx] = record;
  } else {
    if (input.quotaConfig !== undefined) record.quotaConfig = input.quotaConfig;
    store.providers.push(record);
  }

  if (input.setAsActive) {
    store.activeProviderId = id;
  }

  writeProvidersStore(store);
  syncProvidersToGrokConfig(store);
  return { store, provider: record };
}

function deleteProvider(id) {
  const store = readProvidersStore();
  store.providers = store.providers.filter((p) => p.id !== id);
  if (store.activeProviderId === id) {
    store.activeProviderId = "builtin-xai";
  }
  writeProvidersStore(store);
  syncProvidersToGrokConfig(store);
  return store;
}

function setActiveProvider(id) {
  const store = readProvidersStore();
  if (id === "builtin-xai" || store.providers.some((p) => p.id === id)) {
    store.activeProviderId = id;
  }
  writeProvidersStore(store);
  syncProvidersToGrokConfig(store);
  return store;
}

function testProviderConnection(input) {
  return new Promise((resolve) => {
    const baseUrl = normalizeBaseUrl(input?.baseUrl);
    if (!baseUrl) {
      return resolve({ ok: false, error: "缺少基础 URL", models: [] });
    }

    const env = detectSystemProxyEnv();
    const backend = input?.apiBackend || "chat_completions";
    let token = "";
    if (input?.authMode === "api_key") {
      token = String(input?.apiKey || "").trim();
    } else if (input?.authMode === "env_key" && input?.envKey) {
      token = String(env[input.envKey] || process.env[input.envKey] || "").trim();
    }

    const modelsUrl = `${baseUrl}/models`;
    const args = [
      "-sS",
      "--max-time",
      "12",
      "-w",
      "\n__HTTP_CODE__:%{http_code}",
      "-H",
      "Accept: application/json",
    ];

    if (backend === "messages") {
      args.push("-H", "anthropic-version: 2023-06-01");
      if (token) args.push("-H", `x-api-key: ${token}`);
    } else if (token) {
      args.push("-H", `Authorization: Bearer ${token}`);
    }

    args.push(modelsUrl);

    const startedAt = Date.now();
    execFile("curl", args, { env, maxBuffer: 5 * 1024 * 1024 }, (err, stdout, stderr) => {
      const latencyMs = Date.now() - startedAt;
      if (err) {
        return resolve({
          ok: false,
          latencyMs,
          error: (stderr || err.message || "网络请求失败").trim(),
          models: [],
        });
      }

      const raw = String(stdout || "");
      const markerIdx = raw.lastIndexOf("\n__HTTP_CODE__:");
      const bodyStr = markerIdx >= 0 ? raw.slice(0, markerIdx).trim() : raw.trim();
      const statusCode =
        markerIdx >= 0 ? parseInt(raw.slice(markerIdx + "\n__HTTP_CODE__:".length).trim(), 10) : 0;

      if (statusCode >= 200 && statusCode < 300) {
        let discovered = [];
        try {
          const parsed = JSON.parse(bodyStr);
          if (Array.isArray(parsed?.data)) {
            discovered = parsed.data.map((m) => m?.id || m?.name).filter(Boolean);
          } else if (Array.isArray(parsed?.models)) {
            discovered = parsed.models.map((m) => m?.id || m?.name).filter(Boolean);
          }
        } catch {
          // non-JSON 200 still means endpoint reachable
        }
        return resolve({
          ok: true,
          status: statusCode,
          latencyMs,
          models: Array.from(new Set(discovered)),
        });
      }

      let errMsg = `HTTP ${statusCode}`;
      try {
        const parsedErr = JSON.parse(bodyStr);
        const detail =
          parsedErr?.error?.message ||
          parsedErr?.message ||
          parsedErr?.detail ||
          (typeof parsedErr?.error === "string" ? parsedErr.error : "");
        if (detail) errMsg = `HTTP ${statusCode}: ${detail}`;
      } catch {
        if (bodyStr) errMsg = `HTTP ${statusCode}: ${bodyStr.slice(0, 140)}`;
      }

      resolve({
        ok: false,
        status: statusCode,
        latencyMs,
        error: errMsg,
        models: [],
      });
    });
  });
}

module.exports = {
  withQuickContextWindow,
  buildManagedTomlBlock,
  readProvidersStore,
  writeProvidersStore,
  syncProvidersToGrokConfig,
  setBaseUrlRewriter,
  buildProviderRouteMap,
  buildCustomModelOptions,
  saveProvider,
  deleteProvider,
  setActiveProvider,
  testProviderConnection,
  makeCatalogKey,
};
