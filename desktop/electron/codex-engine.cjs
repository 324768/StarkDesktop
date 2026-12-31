const { EventEmitter } = require("node:events");
const os = require("node:os");
const { CodexBridge } = require("./codex-bridge.cjs");
const {
  mapModels, sessionResponse, updatesForNotification, historyForThread, permissionRequest, permissionResult,
} = require("./codex-events.cjs");

const policy = { approvalPolicy: "on-request", approvalsReviewer: "user", sandbox: "workspace-write" };
const loginRequired = "请在终端运行 codex login，或在项目根目录运行 npm --prefix desktop run codex:login，登录后刷新。";
const CODEX_PERMISSION_BASE = 2 ** 40; // Distinct from Grok's RPC IDs and bot IDs.
let nextPermission = CODEX_PERMISSION_BASE;

function nativeId(sessionId) {
  if (typeof sessionId !== "string" || !/^codex:[\w-]+$/.test(sessionId)) throw new Error("无效的 Codex 会话 ID");
  return sessionId.slice(6);
}

async function collectPages(transport, method, params) {
  const rows = [];
  const seen = new Set();
  let cursor;
  do {
    if (seen.has(cursor)) throw new Error(`Codex returned a repeated cursor for ${method}`);
    seen.add(cursor);
    const page = await transport.request(method, { ...params, cursor });
    rows.push(...page.data);
    cursor = page.nextCursor;
  } while (cursor);
  return rows;
}

class CodexEngine extends EventEmitter {
  constructor({ binaryPath = "codex", root = os.homedir(), env = process.env, transport } = {}) {
    super();
    this.binaryPath = binaryPath;
    this.root = root;
    this.transport = transport || new CodexBridge({ binaryPath, root, env });
    this.models = [];
    this.sessions = new Map();
    this.loading = new Map();
    this.turns = new Map();
    this.permissions = new Map();
    this.transport.on("notification", msg => this._incoming(msg));
    this.transport.on("request", msg => this._incoming(msg));
    this.transport.on("exit", err => {
      // Keep only the metadata needed to resume on the next explicit request.
      for (const session of this.sessions.values()) session.loaded = false;
      this.loading.clear();
      this.models = [];
      for (const job of this.turns.values()) {
        this._finish(job, null, err instanceof Error ? err : new Error("Codex app-server disconnected"));
      }
      this.emit("exit");
    });
  }

  async info() {
    if (this.refreshing) return this.refreshing;
    this.refreshing = this._refresh().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  async _refresh() {
    // A CLI login in another terminal may not update a signed-out app-server's cached auth.
    if (this.needsLogin && !this.turns.size && !this.loading.size) this.transport.shutdown();
    try {
      const [auth, data, config] = await Promise.all([
        this.transport.request("account/read", { refreshToken: false }),
        collectPages(this.transport, "model/list", { limit: 100 }),
        this.transport.request("config/read", { includeLayers: false }).then(r => r.config).catch(() => null),
      ]);
      this.needsLogin = auth.requiresOpenaiAuth && !auth.account;
      this.models = mapModels(data);
      // Custom providers may configure a model that's absent from the built-in list.
      if (config?.model && !this.models.some(m => m.modelId === config.model)) {
        this.models.unshift(...mapModels([{ model: config.model }]));
      }
      const selected = this.models.find(m => m.modelId === config?.model)
        || this.models.find(m => m.isDefault) || this.models[0];
      if (selected?.reasoningEfforts.some(e => e.value === config?.model_reasoning_effort)) {
        selected.defaultReasoningEffort = config.model_reasoning_effort;
        for (const e of selected.reasoningEfforts) e.default = e.value === selected.defaultReasoningEffort;
      }
      return {
        running: true, binaryPath: this.binaryPath, models: this.models,
        currentModelId: selected?.modelId, account: auth.account?.type,
        error: this.needsLogin ? loginRequired : undefined,
      };
    } catch (err) {
      const error = err.code === "ENOENT"
        ? "未找到 Codex CLI。请在项目根目录运行 npm --prefix desktop install，或将 STARK_CODEX_BIN 指向 Codex 可执行文件。"
        : err.message;
      return { running: false, binaryPath: this.binaryPath, models: [], error };
    }
  }

  async newSession({ cwd, modelId, reasoningEffort, rules } = {}) {
    if (!this.models.length || this.needsLogin) {
      const status = await this.info();
      if (status.error) throw new Error(status.error);
    }
    const result = await this.transport.request("thread/start", {
      ...policy, cwd: cwd || this.root, model: modelId || undefined, developerInstructions: rules || undefined,
    });
    if (!result.thread?.id) throw new Error("Codex 未返回会话 ID");
    const sessionId = "codex:" + result.thread.id;
    return this._remember({ sessionId, cwd, modelId, reasoningEffort, rules }, result);
  }

  _remember(opts, result) {
    const modelId = result.model || opts.modelId;
    const model = this.models.find(m => m.modelId === modelId);
    const effort = opts.reasoningEffort || result.reasoningEffort;
    const session = {
      sessionId: opts.sessionId, cwd: result.cwd || result.thread.cwd || opts.cwd, rules: opts.rules,
      modelId, loaded: true, reasoningEffort: model?.reasoningEfforts.some(e => e.value === effort)
        ? effort : model?.defaultReasoningEffort ?? effort,
    };
    this.sessions.set(opts.sessionId, session);
    return sessionResponse({ ...session, models: this.models });
  }

  async loadSession(opts) {
    const { sessionId } = opts;
    const threadId = nativeId(sessionId);
    const session = this.sessions.get(sessionId);
    if (session?.loaded) return sessionResponse({ ...session, models: this.models });
    if (this.loading.has(sessionId)) return this.loading.get(sessionId);
    const resume = async () => {
      const saved = { ...session, ...opts };
      if (!this.models.length) {
        const status = await this.info();
        if (!status.running) throw new Error(status.error);
      }
      const result = await this.transport.request("thread/resume", {
        ...policy, threadId, cwd: saved.cwd, model: saved.modelId, developerInstructions: saved.rules || undefined,
        excludeTurns: true,
      });
      if (result.thread?.id !== threadId) throw new Error("Codex 恢复了错误的会话");
      return this._remember(saved, result);
    };
    const loading = resume().finally(() => {
      if (this.loading.get(sessionId) === loading) this.loading.delete(sessionId);
    });
    this.loading.set(sessionId, loading);
    return loading;
  }

  async readHistory(sessionId) {
    const threadId = nativeId(sessionId);
    try {
      const turns = await collectPages(this.transport, "thread/turns/list", {
        threadId, sortDirection: "asc", itemsView: "full", limit: 50,
      });
      return historyForThread({ turns });
    } catch (err) {
      // A thread is not persisted until its first prompt. Older CLIs use thread/read.
      if (/not materialized yet|before first user message/i.test(err.message)) return [];
      if (err.code !== -32601 && !/unknown (method|variant)|not supported/i.test(err.message)) throw err;
      const { thread } = await this.transport.request("thread/read", { threadId, includeTurns: true });
      return historyForThread(thread);
    }
  }

  async setOption({ sessionId, configId, value }) {
    await this.loadSession({ sessionId });
    const session = this.sessions.get(sessionId);
    value = value?.value ?? value;
    const selected = this.models.find(m => m.modelId === (configId === "model" ? value : session.modelId));
    if (configId === "model" && selected) {
      if (session.modelId !== value) session.reasoningEffort = selected.defaultReasoningEffort;
      session.modelId = value;
    } else if (configId === "reasoning_effort" && selected?.reasoningEfforts.some(e => e.value === value)) {
      session.reasoningEffort = value;
    } else {
      throw new Error(`Codex 不支持此设置：${configId} = ${value}`);
    }
    return sessionResponse({ ...session, models: this.models });
  }

  async sendPrompt({ sessionId, text }) {
    const threadId = nativeId(sessionId);
    if (this.turns.has(sessionId)) throw new Error("Codex 会话正在执行任务");
    // Register before awaiting resume or turn/start. Cancellation and streamed
    // events can arrive before the response supplies the turn ID.
    return new Promise((resolve, reject) => {
      const job = { threadId, sessionId, resolve, reject, early: [], state: new Map() };
      this.turns.set(sessionId, job);
      this._start(job, text).catch(err => this._finish(job, null, err));
    });
  }

  async _start(job, text) {
    const { sessionId, threadId } = job;
    await this.loadSession({ sessionId });
    if (this.turns.get(sessionId) !== job) return;
    if (this.needsLogin) throw new Error(loginRequired);
    const session = this.sessions.get(sessionId);
    job.sent = true;
    const { turn } = await this.transport.request("turn/start", {
      threadId, input: [{ type: "text", text, text_elements: [] }],
      model: session.modelId, effort: session.reasoningEffort || undefined,
    });
    if (this.turns.get(sessionId) !== job) return;
    if (!turn?.id) throw new Error("Codex 未返回轮次 ID");
    job.id = turn.id;
    for (const msg of job.early.splice(0)) this._incoming(msg);
    if (this.turns.get(sessionId) !== job) return;
    if (turn.status && turn.status !== "inProgress") this._finish(job, turn);
    else if (job.cancelled) await this._interrupt(job);
  }

  _incoming(msg) {
    const { method, params = {}, id } = msg;
    const sessionId = "codex:" + params.threadId;
    const job = this.turns.get(sessionId);
    if (method === "thread/closed") {
      const session = this.sessions.get(sessionId);
      if (session) session.loaded = false;
      if (job) this._finish(job, null, new Error("Codex 会话已关闭"));
      return;
    }
    if (method === "thread/tokenUsage/updated" && !job && (this.sessions.has(sessionId) || this.loading.has(sessionId))) {
      this.emit("token-usage", { sessionId, tokenUsage: params.tokenUsage });
      return;
    }
    if (job?.sent && !job.id) {
      job.early.push(msg);
      return;
    }
    const turnId = params.turnId || params.turn?.id;
    if (!job?.id || (turnId && turnId !== job.id)) {
      if (id != null) this._decline(msg);
      return;
    }
    if (id != null) {
      const rpcId = nextPermission++;
      const payload = permissionRequest(method, params, rpcId, sessionId, job.state);
      if (!payload || job.cancelled || !this.listenerCount("permission-request")) return this._decline(msg);
      this.permissions.set(rpcId, { id, method, params, sessionId });
      this.emit("permission-request", payload);
    } else if (method === "serverRequest/resolved") {
      for (const [rpcId, request] of this.permissions) {
        if (request.id === params.requestId && request.sessionId === sessionId) this._clearPermission(rpcId);
      }
    } else if (method === "turn/completed") {
      if (params.turn?.id === job.id) this._finish(job, params.turn);
    } else if (method === "error" && !params.willRetry) {
      job.error = params.error?.message;
    } else if (method === "thread/tokenUsage/updated") {
      this.emit("token-usage", { sessionId, tokenUsage: params.tokenUsage });
    } else {
      for (const update of updatesForNotification(method, params, job.state)) {
        this.emit("notification", { method: "session/update", params: { sessionId, update } });
      }
    }
  }

  _finish(job, turn, err) {
    if (this.turns.get(job.sessionId) !== job) return;
    this.turns.delete(job.sessionId);
    for (const [rpcId, request] of this.permissions) {
      if (request.sessionId === job.sessionId) this._clearPermission(rpcId);
    }
    if (err) job.reject(err);
    else if (turn?.status === "failed") job.reject(new Error(turn.error?.message || job.error || "Codex 任务失败"));
    else job.resolve({ stopReason: turn?.status === "interrupted" ? "cancelled" : "end_turn" });
  }

  _decline({ id, method, params }) {
    const result = permissionResult(method, { cancelled: true }, params);
    this.transport.respond(id, result, result ? undefined : `Unsupported Codex request: ${method}`);
  }

  _clearPermission(rpcId) {
    const { sessionId } = this.permissions.get(rpcId);
    this.permissions.delete(rpcId);
    this.emit("permission-resolved", { sessionId, rpcId });
  }

  respondPermission(opts) {
    const request = this.permissions.get(opts.rpcId);
    if (!request) return { ok: false };
    const { id, method, params } = request;
    this._clearPermission(opts.rpcId);
    this.transport.respond(id, permissionResult(method, opts, params));
    return { ok: true };
  }

  async cancel(sessionId) {
    const job = this.turns.get(sessionId);
    if (!job || job.cancelled) return;
    job.cancelled = true;
    if (!job.sent) return this._finish(job, { status: "interrupted" });
    for (const [rpcId, request] of this.permissions) {
      if (request.sessionId === sessionId) this.respondPermission({ rpcId, cancelled: true });
    }
    if (job.id) await this._interrupt(job);
  }

  async _interrupt(job) {
    try {
      await this.transport.request("turn/interrupt", { threadId: job.threadId, turnId: job.id });
    } catch (err) {
      if (this.turns.get(job.sessionId) !== job) return;
      job.cancelled = false;
      throw err;
    }
  }

  async archive(sessionId) {
    if (this.turns.has(sessionId)) throw new Error("请先停止正在执行的 Codex 任务");
    await this.transport.request("thread/archive", { threadId: nativeId(sessionId) });
    this.sessions.delete(sessionId);
    return { ok: true };
  }

  shutdown() {
    this.transport.shutdown();
  }
}

module.exports = { CodexEngine, CODEX_PERMISSION_BASE };
