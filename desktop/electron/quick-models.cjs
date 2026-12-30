const QUICK_PROVIDERS = Object.freeze({
  deepseek: Object.freeze({
    name: "DeepSeek", baseUrl: "https://api.deepseek.com", apiBackend: "chat_completions",
  }),
  openai: Object.freeze({
    name: "OpenAI", baseUrl: "https://api.openai.com/v1", apiBackend: "responses",
  }),
  gemini: Object.freeze({
    name: "Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiBackend: "chat_completions",
  }),
});

const MODEL_FAMILIES = {
  deepseek: /^deepseek-/i,
  openai: /^(?:openai\/)?(?:gpt-\d|o\d+(?:-|$)|codex-)/i,
  gemini: /^gemini-/i,
};
const NON_CHAT = /(?:^|[-_.])(?:embeddings?|images?|imagen|video|audio|speech|tts|transcribe|realtime|live|whisper|moderation|instruct|search|deep-research|computer-use|robotics|music|rerank|deprecated|expired|retired)(?:[-_.]|$)/i;
const VERSION_ORDER = new Intl.Collator("en", { numeric: true });

function activeChatModel(provider, model) {
  if (!model || typeof model !== "object") return null;
  const raw = provider === "gemini" ? model.name : model.id;
  if (typeof raw !== "string") return null;
  const id = provider === "gemini" ? raw.replace(/^models\//, "") : raw;
  if (!/^(?:openai\/)?[a-z0-9][a-z0-9._-]{1,127}$/i.test(id) || !MODEL_FAMILIES[provider].test(id) || NON_CHAT.test(id)) return null;
  if (model.deprecated || model.expired || model.disabled || model.active === false ||
      /deprecated|expired|retired|disabled|unavailable|archived|decommissioned|shutdown/i.test(model.status || model.state || "")) return null;
  const expiry = model.expires_at ?? model.expirationTime;
  if (expiry != null) {
    const end = typeof expiry === "number" ? (expiry < 1e12 ? expiry * 1000 : expiry) : Date.parse(expiry);
    if (end <= Date.now()) return null;
  }
  if (provider === "gemini" && model.supportedGenerationMethods != null) {
    const methods = model.supportedGenerationMethods;
    if (!Array.isArray(methods) || !methods.includes("generateContent")) return null;
  }
  return id;
}

// Prefer stable, economical aliases. Rank only IDs returned by this account.
function rank(provider, id) {
  const preview = /-(?:preview|experimental|exp|beta|alpha)(?:-|$)/i.test(id);
  const dated = /-\d{4}-\d\d-\d\d(?:-|$)/.test(id);
  const penalty = preview ? 20 : dated ? 10 : 0;
  if (provider === "deepseek") {
    if (id === "deepseek-flash") return 0;
    return penalty + (/-flash\b/i.test(id) ? 1 : id === "deepseek-chat" ? 2 : 3);
  }
  if (provider === "gemini") {
    return penalty + (/-flash-lite\b/i.test(id) ? 1 : /-flash\b/i.test(id) ? 0 : 2);
  }
  if (/^gpt-.*-mini\b/i.test(id)) return penalty;
  if (/^gpt-/i.test(id) && !/-(?:pro|nano|codex)\b/i.test(id)) return penalty + 1;
  return penalty + 2;
}

async function failureMessage(id, status, response, gateway) {
  if (gateway) {
    if (status === 401) return "HTTP 401 · 网关未接受这把密钥，请核对网关地址和令牌。";
    if (status === 403) return "HTTP 403 · 网关拒绝读取模型，请检查令牌的模型权限。";
    if (status === 404) return "HTTP 404 · 网关没有提供模型列表，请检查基础地址。";
  }
  if (status === 401 || status === 403) {
    const prefix = "HTTP " + status + " · ";
    if (id === "openai") {
      // API errors sometimes quote the submitted key. Only return fixed descriptions.
      let detail;
      try {
        detail = (await response.json())?.error;
      } catch {
        // A gateway may send HTML instead of the API's JSON response.
      }
      const code = String(detail?.code || detail?.type || "").toLowerCase();
      const message = typeof detail?.message === "string" ? detail.message : "";
      if (code === "unsupported_country_region_territory" || /country, region, or territory not supported/i.test(message)) {
        return prefix + "OpenAI 提示当前访问地区不受支持。";
      }
      if (/ip[_ ](?:not[_ ]authorized|not[_ ]allowed|allowlist)/i.test(code + " " + message)) {
        return prefix + "当前出口 IP 未获授权，请检查 OpenAI 项目或组织的 IP 白名单。";
      }
      if (code === "insufficient_permissions" || /missing scopes|insufficient permissions|api\.model\.read/i.test(message)) {
        return prefix + "当前凭证无权读取模型列表，请核对 OpenAI 项目角色与密钥权限。";
      }
      if (/missing bearer|missing authentication|didn.t provide an api key/i.test(message)) {
        return prefix + "OpenAI 未收到认证信息，请检查连接或代理是否保留认证请求头。";
      }
      if (code === "invalid_api_key" || /incorrect api key provided/i.test(message)) {
        return prefix + "OpenAI 不接受这把密钥。请填写官方 API 密钥，中转服务请用「添加」配置对应地址。";
      }
    }
    return prefix + (status === 401
      ? "身份验证未通过，请核对密钥来源和账户权限。"
      : "服务拒绝访问模型列表，请核对项目权限和服务可用地区。");
  }
  if (status === 429) return "请求过于频繁或额度不足，请检查账户额度并稍后重试。";
  if (status >= 500) return "模型服务暂时不可用，请稍后重试。";
  return "无法读取模型列表，请检查密钥和服务是否可用。";
}

async function discoverModels(id, key, fetchImpl = globalThis.fetch, openaiBaseUrl = QUICK_PROVIDERS.openai.baseUrl) {
  const start = performance.now();
  let status;
  const result = (models, error) => ({
    ok: !error, models, latencyMs: Math.round(performance.now() - start),
    ...(error && { error }), ...(status && { status }),
  });
  if (typeof id !== "string" || !Object.hasOwn(QUICK_PROVIDERS, id)) return result([], "不支持的模型提供商。");
  const token = typeof key === "string" ? key.trim() : "";
  if (!/^[!-~]{1,4096}$/.test(token)) return result([], "请填写有效的 API 密钥。");

  const gemini = id === "gemini";
  const gateway = id === "openai" && openaiBaseUrl !== QUICK_PROVIDERS.openai.baseUrl;
  const url = gemini
    ? "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000"
    : (gateway ? openaiBaseUrl : QUICK_PROVIDERS[id].baseUrl) + "/models";
  const headers = gemini ? { "x-goog-api-key": token } : { Authorization: "Bearer " + token };
  const signal = AbortSignal.timeout(12000);
  try {
    const response = await fetchImpl(url, {
      method: "GET", headers, credentials: "omit", redirect: "error", cache: "no-store", signal,
    });
    if (Number.isInteger(response.status)) status = response.status;
    if (!response.ok || response.redirected || (status && (status < 200 || status >= 300))) {
      return result([], await failureMessage(id, status, response, gateway));
    }
    const payload = await response.json();
    const entries = gemini ? payload?.models : payload?.data;
    if (!Array.isArray(entries)) return result([], "模型列表格式异常，请稍后重试。");
    const ids = new Set();
    for (const entry of entries) {
      const model = activeChatModel(id, entry);
      if (model) ids.add(model);
    }
    const models = [...ids]
      .sort((a, b) => rank(id, a) - rank(id, b) || VERSION_ORDER.compare(b, a))
      .slice(0, 32);
    if (!models.length) return result([], "当前密钥未列出可用的对话模型，请检查模型权限。");
    return result(models);
  } catch (error) {
    // Don't forward upstream bodies or exception text, which could contain credentials.
    if (signal.aborted || error?.name === "TimeoutError" || error?.name === "AbortError") {
      return result([], "模型列表请求超时，请检查网络后重试。");
    }
    return result([], status ? "模型列表读取失败，请稍后重试。" : "连接模型服务失败，请检查网络后重试。");
  }
}

module.exports = { QUICK_PROVIDERS, discoverModels };
