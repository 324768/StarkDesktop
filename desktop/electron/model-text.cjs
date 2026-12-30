function extractText(payload, backend) {
  if (backend === "messages") return payload.content?.find(c => c.type === "text")?.text;
  if (backend === "responses") return payload.output_text ||
    payload.output?.flatMap(m => m.content || []).find(c => c.type === "output_text")?.text;
  return payload.choices?.[0]?.message?.content;
}

function createTextClient(store, proxy, fetchImpl = fetch, selectedModel) {
  const provider = store?.providers?.find(p => p.id === store.activeProviderId);
  const model = selectedModel || provider?.models?.[0];
  if (!provider || !model || !provider.models?.includes(model) || !provider.baseUrl) return null;
  const backend = provider.apiBackend || "chat_completions";
  if (!["responses", "chat_completions", "messages"].includes(backend)) return null;
  const route = proxy.getProxyBaseUrl(provider.id);
  const upstream = provider.baseUrl.replace(/\/+$/, "");
  if (!route || proxy.routes.get(provider.id) !== upstream) return null;
  const origin = new URL(upstream);
  const label = model + " (" + origin.host + (origin.protocol === "http:" ? " · HTTP 明文" : "") + ")";
  const headers = { "Content-Type": "application/json" };
  if (!provider.quickId && provider.authMode !== "none") {
    const key = provider.authMode === "env_key" ? process.env[provider.envKey] : provider.apiKey;
    if (!key && provider.authMode) return null;
    if (key) {
      if (backend === "messages") headers["x-api-key"] = key;
      else headers.Authorization = "Bearer " + key;
    }
  }
  if (backend === "messages") headers["anthropic-version"] = "2023-06-01";

  async function complete(system, input, signal) {
    if (proxy.routes.get(provider.id) !== upstream || proxy.getProxyBaseUrl(provider.id) !== route) {
      throw new Error("模型服务配置已变更，请重新提交任务。");
    }
    const user = { role: "user", content: input };
    let endpoint, body;
    if (backend === "responses") {
      endpoint = "/responses";
      body = { model, instructions: system, input, store: false };
    } else if (backend === "messages") {
      endpoint = "/messages";
      body = { model, system, max_tokens: 1024, messages: [user] };
    } else {
      endpoint = "/chat/completions";
      body = { model, messages: [{ role: "system", content: system }, user], stream: false };
    }
    let response;
    try {
      response = await fetchImpl(route + endpoint, {
        method: "POST", body: JSON.stringify(body), headers, redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
      });
    } catch {
      throw new Error("模型服务未响应，请检查连接。");
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 429) {
        throw Object.assign(new Error("模型服务已限流 (HTTP 429)，请稍后再试。"), { status: 429 });
      }
      throw new Error("模型请求失败 (HTTP " + response.status + ")，请检查模型配置和额度。");
    }
    try {
      const text = extractText(await response.json(), backend)?.trim();
      if (!text) throw new Error();
      return text;
    } catch {
      throw new Error("模型没有返回有效正文。");
    }
  }
  return { label, complete };
}

module.exports = { createTextClient };
