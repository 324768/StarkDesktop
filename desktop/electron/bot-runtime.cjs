const { createTextClient } = require("./model-text.cjs");
const { setTimeout: delay } = require("node:timers/promises");
const { makeCatalogKey } = require("./provider-service.cjs");
const { isBotSession } = require("./deepseek-bot.cjs");
const { rememberBotSession } = require("./bot-service.cjs");
const { buildStarkSystemPrompt } = require("./stark-system-prompt.cjs");

const usesDeepSeek = opts => Boolean(opts.deepSeekBot || opts.modelId === "deepseek-flash");

async function completePlan(client, opts, stillCurrent) {
  try {
    return await client.complete(opts.system, opts.input, opts.signal);
  } catch (err) {
    // Only this tool-free request is safe to replay. Some gateways fail to
    // buffer the answer but serve the same request as a stream.
    if (![502, 503, 504].includes(err.status)) throw err;
    opts.signal.throwIfAborted();
    opts.onRetry?.(err.status);
    await delay(500, undefined, { signal: opts.signal });
    if (!stillCurrent()) throw new Error("模型服务配置已变更，请重新提交任务。");
    return client.complete(opts.system, opts.input, opts.signal, { stream: true });
  }
}

function metaFor(opts) {
  const meta = { systemPromptOverride: buildStarkSystemPrompt(opts.rules), noReplay: true };
  if (opts.modelId) meta.modelId = opts.modelId;
  if (opts.approvalMode === "full") meta.yoloMode = true;
  if (opts.approvalMode === "auto") meta.autoMode = true;
  return meta;
}

// Runs assigned work in a fresh session. Only the Chief's own session is
// reused and written back to the originating chat by ChiefService.
class BotRuntime {
  constructor({ bridge, deepSeekBot, proxy, readStore, root }) {
    this.bridge = bridge;
    this.deepSeekBot = deepSeekBot;
    this.proxy = proxy;
    this.readStore = readStore;
    this.root = root;
    this.sessions = new Map();
    this.collectors = new Map();
    this.loading = new Set();
    bridge.on("exit", () => this.sessions.clear());
  }

  // Desktop notifications are routed here before reaching any renderer. Collect
  // only final answer chunks, not tool arguments, reasoning or replayed history.
  receive(payload) {
    const id = payload.params?.sessionId;
    if (!id) return false;
    if (this.loading.has(id)) return true;
    const collect = this.collectors.get(id);
    if (!collect) {
      if (this.sessions.has(id)) payload.params.botSession = true;
      return false;
    }
    const update = payload.params.update;
    if (update?.sessionUpdate === "agent_message_chunk") collect(update.content?.text || "");
    return true;
  }

  async plan(opts) {
    if (usesDeepSeek(opts)) {
      opts.signal.throwIfAborted();
      const bot = this.deepSeekBot;
      const model = await bot.prepare();
      const ready = bot.ready;
      const provider = {
        id: "deepseek", authMode: "none", models: [model], baseUrl: bot.proxy.routes.get("deepseek"),
      };
      const client = createTextClient({ activeProviderId: provider.id, providers: [provider] }, bot.proxy);
      if (!client) throw new Error("DeepSeek 服务未就绪，请检查模型提供商配置。");
      return completePlan(client, opts, () => bot.ready === ready);
    }
    const store = this.readStore(true);
    const active = store.providers.find(p => p.id === store.activeProviderId);
    if (active) {
      const model = opts.modelId
        ? active.models?.find(m => makeCatalogKey(active.id, m) === opts.modelId) : active.models?.[0];
      if (!model) throw new Error("Chief 的模型不属于当前服务商，请在成员设置中重新选择。");
      const client = createTextClient(store, this.proxy, fetch, model);
      if (client) return completePlan(client, opts, () => {
        const current = this.readStore(true);
        return current.activeProviderId === active.id &&
          current.providers.find(p => p.id === active.id)?.models?.includes(model);
      });
    }
    // Built-in providers expose inference only through the installed agent.
    return this.turn({
      ...opts, rules: opts.system, text: "[CHIEF_PLAN]\n" + opts.input,
      approvalMode: "ask", planning: true,
    });
  }

  async start(opts) {
    if (usesDeepSeek(opts)) return this.deepSeekBot.start(opts);
    const cwd = opts.cwd || this.root;
    const session = await this.bridge.request("session/new", { cwd, mcpServers: [], _meta: metaFor(opts) });
    if (!session.sessionId) throw new Error("无法创建团队会话。");
    rememberBotSession(session.sessionId);
    this.sessions.set(session.sessionId, { approvalMode: opts.approvalMode || "ask", planning: opts.planning });
    return session;
  }

  async send(opts) {
    const { sessionId, modelId, signal } = opts;
    signal?.throwIfAborted();
    if (isBotSession(sessionId) !== usesDeepSeek(opts)) {
      throw new Error("机器人会话与当前模型不匹配，请换段后重试。");
    }
    if (usesDeepSeek(opts)) return this.deepSeekBot.send(opts);
    rememberBotSession(sessionId);
    const cwd = opts.cwd || this.root;
    const meta = metaFor(opts);
    this.sessions.set(sessionId, { approvalMode: opts.approvalMode || "ask", planning: opts.planning });
    const reload = () => this.bridge.request("session/load", { sessionId, cwd, mcpServers: [], _meta: meta });
    this.loading.add(sessionId);
    try {
      const session = await reload();
      if (modelId && session?.models?.currentModelId !== modelId) {
        const result = await this.bridge.request("session/set_config_option", {
          sessionId, configId: "model", value: modelId,
        });
        if (result?.configOptions?.find(c => c.id === "model")?.currentValue !== modelId) {
          throw new Error("未能选中成员指定的模型，未发送任务。");
        }
        const restored = await reload();
        if (restored?.models?.currentModelId && restored.models.currentModelId !== modelId) {
          throw new Error("恢复会话时成员模型发生变化，请重新选择模型。");
        }
      }
      if (opts.reasoningEffort) {
        const effort = session?.configOptions?.find(c => c.id === "reasoning_effort");
        if (effort?.options?.some(o => o.value === opts.reasoningEffort)) {
          await this.bridge.request("session/set_config_option", {
            sessionId, configId: "reasoning_effort", value: opts.reasoningEffort,
          });
        }
      }
    } finally {
      this.loading.delete(sessionId);
    }
    signal?.throwIfAborted();
    return this.bridge.request("session/prompt", {
      sessionId, prompt: [{ type: "text", text: opts.text }],
    }, 30 * 60 * 1000);
  }

  async turn(opts) {
    const { signal } = opts;
    signal.throwIfAborted();
    const resume = opts.sessionId && isBotSession(opts.sessionId) === usesDeepSeek(opts);
    const id = resume ? opts.sessionId : (await this.start(opts)).sessionId;
    signal.throwIfAborted();
    if (!resume) opts.onSession?.(id);
    if (this.collectors.has(id)) throw new Error("该成员会话正在执行任务。");
    let output = "";
    this.collectors.set(id, text => {
      output += text;
      opts.onText?.(output);
    });
    let abort;
    try {
      const cancelled = new Promise((_, reject) => {
        abort = () => {
          const cancel = isBotSession(id) ? this.deepSeekBot.cancel(id)
            : this.bridge.notify("session/cancel", { sessionId: id });
          cancel.catch(() => {});
          reject(signal.reason);
        };
        signal.addEventListener("abort", abort, { once: true });
      });
      const result = await Promise.race([this.send({ ...opts, sessionId: id }), cancelled]);
      if (result?.stopReason && result.stopReason !== "end_turn") {
        throw new Error("执行中断（" + result.stopReason + "）");
      }
      return output.trim();
    } finally {
      this.collectors.delete(id);
      signal.removeEventListener("abort", abort);
    }
  }
}

module.exports = { BotRuntime };
