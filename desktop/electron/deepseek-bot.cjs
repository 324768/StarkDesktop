const fs = require("node:fs");
const path = require("node:path");
const { AcpBridge } = require("./acp-bridge.cjs");
const { ProviderHeaderProxy } = require("./provider-header-proxy.cjs");
const { makeAuthorization } = require("./quick-providers.cjs");
const { discoverModels } = require("./quick-models.cjs");
const providers = require("./provider-service.cjs");
const { STARK_BASE_SYSTEM_PROMPT } = require("./stark-system-prompt.cjs");

const prefix = "dsbot:";
const isBotSession = (id) => typeof id === "string" && id.startsWith(prefix) && id.length > prefix.length;
const missing = "请在设置 → 模型提供商中配置 DeepSeek 官方 API 密钥。";

// This bot has its own model catalogue, sessions and summary model. Never switch
// the main workspace or send team history to a fallback provider.
function binding(store, storage) {
  const eligible = store.providers.filter(p => {
    if (!p || (p.quickId !== "deepseek" && p.kind !== "deepseek" && p.id !== "deepseek")) return false;
    return /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test(p.baseUrl) &&
      (p.quickId === "deepseek" ? !!p.sealedKey :
        p.authMode === "env_key" ? !!process.env[p.envKey] : p.authMode === "api_key" && !!p.apiKey);
  });
  const p = eligible.find(p => p.id === store.activeProviderId) || eligible.find(p => p.quickId) || eligible[0];
  if (!p) throw new Error(missing);
  const auth = p.quickId && makeAuthorization({ providers: [p], activeProviderId: p.id }, storage);
  const baseUrl = p.baseUrl.replace(/\/$/, "");
  const authorize = (key, target, method) => {
    if (key !== "deepseek" || method !== "POST" || target.href !== baseUrl + "/chat/completions") {
      throw new Error(missing);
    }
    if (auth) {
      const value = auth(p.id, target, method);
      if (!value) throw new Error(missing);
      return value;
    }
    return "Bearer " + (p.authMode === "env_key" ? process.env[p.envKey] : p.apiKey);
  };
  const models = (p.models || []).filter(m => /^deepseek-(?!chat$|reasoner$)[a-z0-9.-]+$/i.test(m));
  return { baseUrl, authorize, models, id: p.id };
}

function botPrompt({ rules, deepSeekBot, modelId, botName }) {
  // The dedicated bot keeps its own name. Other roles using this provider
  // receive their persona from the team's rules on both start and restore.
  const member = deepSeekBot || !modelId ? "DeepSeek Bot" : String(botName || "").trim().replace(/\s+/g, " ");
  const identity = "You are " + (member ? member + ", " : "") +
    "a member of the F.R.I.D.A.Y team in S.T.A.R.K. Desktop. Your model is provided by DeepSeek." +
    (member ? " When asked for your name, give your member name " + JSON.stringify(member) + "." : "");
  return STARK_BASE_SYSTEM_PROMPT.replace(/^[\s\S]*?<\/identity>/, identity)
    .replace(/<built_in_browser>[\s\S]*?<\/built_in_browser>/, "") + "\n\n" + (rules || "");
}

class DeepSeekBot {
  constructor({ root, home, storage, broadcast, readStore = providers.readProvidersStore, fetchImpl = fetch }) {
    this.root = root;
    this.home = home;
    this.storage = storage;
    this.broadcast = broadcast;
    this.readStore = readStore;
    this.fetchImpl = fetchImpl;
    this.acp = new AcpBridge(root, { grokHome: home });
    this.proxy = new ProviderHeaderProxy();
    this.loaded = new Set();
    this.replaying = new Set();
    this.pending = new Map();
    this.nextPermission = -1;
    this.acp.on("exit", () => { this.loaded.clear(); this.clearPermissions(); });
    this.acp.on("notification", ({ method, params }) => {
      const sid = params?.sessionId;
      if (method !== "session/update" || !sid || this.replaying.has(sid)) return;
      this.broadcast("acp:notification", { method, params: { ...params, sessionId: prefix + sid } });
    });
    this.acp.on("permission-request", (request) => {
      for (const pending of this.pending.values()) {
        if (pending.backendId === request.rpcId && pending.sid === request.sessionId) return;
      }
      const rpcId = this.nextPermission--;
      this.pending.set(rpcId, { backendId: request.rpcId, sid: request.sessionId });
      this.broadcast("acp:permission-request", { ...request, sessionId: prefix + request.sessionId, rpcId, botSession: true });
    });
    this.acp.on("agent-request", ({ rpcId }) => this.acp.respondAgentRequest(rpcId, null, "Unsupported request"));
  }

  clearPermissions(sid) {
    for (const [id, request] of this.pending) {
      if (sid !== undefined && sid !== request.sid) continue;
      this.pending.delete(id);
      this.broadcast("acp:permission-resolved", id);
    }
  }

  respond({ rpcId, optionId, cancelled }) {
    const pending = this.pending.get(rpcId);
    if (!pending) return false;
    this.acp.respondPermission(pending.backendId, optionId, cancelled);
    this.pending.delete(rpcId);
    this.broadcast("acp:permission-resolved", rpcId);
    return true;
  }

  async prepare() {
    if (!this.ready) {
      this.ready = this.configure().catch(err => {
        this.ready = null;
        this.proxy.stop();
        throw err;
      });
    }
    return this.ready;
  }

  async configure() {
    const { baseUrl, authorize, models } = binding(this.readStore(true), this.storage);
    let model = models.find(m => m === "deepseek-flash") || models[0];
    if (!model) {
      // Some manual profiles only list legacy aliases. Ask the account for
      // current IDs without overwriting that user's provider settings.
      const header = authorize("deepseek", new URL(baseUrl + "/chat/completions"), "POST");
      const result = await discoverModels("deepseek", header.slice(7), this.fetchImpl);
      if (!result.ok) throw new Error("DeepSeek · " + result.error);
      model = result.models[0];
    }
    await this.proxy.start();
    this.proxy.setRoutes({ deepseek: baseUrl }, authorize);
    const local = {
      id: "deepseek", name: "DeepSeek", quickId: "deepseek",
      apiBackend: "chat_completions", models: [model], baseUrl: this.proxy.getProxyBaseUrl("deepseek"),
    };
    const config = providers.buildManagedTomlBlock({ activeProviderId: local.id, providers: [local] }, false, null);
    fs.mkdirSync(this.home, { recursive: true });
    fs.writeFileSync(path.join(this.home, "config.toml"), config + "\n", { mode: 0o600 });
    return providers.makeCatalogKey(local.id, model);
  }

  async start(opts) {
    const modelId = await this.prepare();
    opts.signal?.throwIfAborted();
    const meta = { modelId, systemPromptOverride: botPrompt(opts) };
    if (opts.approvalMode === "full") meta.yoloMode = true;
    if (opts.approvalMode === "auto") meta.autoMode = true;
    const session = await this.acp.request("session/new", { cwd: opts.cwd || this.root, mcpServers: [], _meta: meta });
    if (!session.sessionId) throw new Error("DeepSeek Bot 会话创建失败。");
    this.loaded.add(session.sessionId);
    return { ...session, sessionId: prefix + session.sessionId };
  }

  async send(opts) {
    if (!isBotSession(opts.sessionId)) throw new Error("请给 DeepSeek Bot 换段后重试。");
    const sid = opts.sessionId.slice(prefix.length);
    const modelId = await this.prepare();
    const restore = async () => {
      opts.signal?.throwIfAborted();
      this.replaying.add(sid);
      try {
        const meta = { modelId, systemPromptOverride: botPrompt(opts), noReplay: true };
        if (opts.approvalMode === "full") meta.yoloMode = true;
        if (opts.approvalMode === "auto") meta.autoMode = true;
        const session = await this.acp.request("session/load", {
          cwd: opts.cwd || this.root, sessionId: sid, mcpServers: [],
          _meta: meta,
        });
        this.loaded.add(sid);
        return session?.models?.currentModelId;
      } finally {
        this.replaying.delete(sid);
      }
    };
    if (!this.loaded.has(sid)) await restore();
    opts.signal?.throwIfAborted();
    const selected = await this.acp.request("session/set_config_option", {
      sessionId: sid, configId: "model", value: modelId,
    });
    if (selected?.configOptions?.find(o => o.id === "model")?.currentValue !== modelId) {
      throw new Error("未能选中 DeepSeek 模型，本条消息未发送。请检查模型提供商配置。");
    }
    // Older prebuilt backends may replace the identity on model selection.
    const restoredModel = await restore();
    if (restoredModel && restoredModel !== modelId) throw new Error("恢复后 DeepSeek 模型已变更，本条消息未发送。");
    opts.signal?.throwIfAborted();
    try {
      return await this.acp.request("session/prompt", {
        sessionId: sid, prompt: [{ type: "text", text: opts.text }],
      }, 30 * 60 * 1000);
    } finally {
      this.clearPermissions(sid);
    }
  }

  async cancel(id) {
    if (!isBotSession(id)) return;
    const sessionId = id.slice(prefix.length);
    if (this.loaded.has(sessionId)) await this.acp.notify("session/cancel", { sessionId });
    this.clearPermissions(sessionId);
  }

  shutdown() {
    this.clearPermissions();
    this.acp.shutdown();
    this.proxy.stop();
    this.ready = null;
  }
}

module.exports = { DeepSeekBot, binding, isBotSession };
