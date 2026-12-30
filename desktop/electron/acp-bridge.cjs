const { spawn, execFileSync } = require("child_process");
const EventEmitter = require("events");
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");
const { buildStarkSystemPrompt } = require("./stark-system-prompt.cjs");

function ensureLoopbackNoProxy(env) {
  const existing = String(env.NO_PROXY || env.no_proxy || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const host of ["127.0.0.1", "localhost", "::1"]) {
    if (!existing.includes(host)) existing.push(host);
  }
  const merged = existing.join(",");
  env.NO_PROXY = merged;
  env.no_proxy = merged;
  return env;
}

function detectSystemProxyEnv() {
  const env = { ...process.env };
  const cargoBin = path.join(os.homedir(), ".cargo", "bin");
  if (!env.PATH || !env.PATH.includes(cargoBin)) {
    env.PATH = `${cargoBin}:${env.PATH || "/usr/local/bin:/usr/bin:/bin"}`;
  }
  if (env.https_proxy || env.HTTPS_PROXY || env.http_proxy || env.HTTP_PROXY) {
    return ensureLoopbackNoProxy(env);
  }
  if (process.platform === "darwin") {
    try {
      const out = execFileSync("scutil", ["--proxy"], { encoding: "utf8", timeout: 2000 });
      const httpEnabled = /HTTPEnable\s*:\s*1/.test(out);
      const httpsEnabled = /HTTPSEnable\s*:\s*1/.test(out);
      const hostMatch = out.match(/HTTPSProxy\s*:\s*(\S+)/) || out.match(/HTTPProxy\s*:\s*(\S+)/);
      const portMatch = out.match(/HTTPSPort\s*:\s*(\d+)/) || out.match(/HTTPPort\s*:\s*(\d+)/);
      if ((httpEnabled || httpsEnabled) && hostMatch && portMatch) {
        const proxyUrl = `http://${hostMatch[1]}:${portMatch[1]}`;
        env.http_proxy = proxyUrl;
        env.https_proxy = proxyUrl;
        env.HTTP_PROXY = proxyUrl;
        env.HTTPS_PROXY = proxyUrl;
        env.ALL_PROXY = proxyUrl;
      }
    } catch {
      // ignore proxy detection failure
    }
  }
  return ensureLoopbackNoProxy(env);
}

function resolveBackendBinary(repoRoot) {
  const candidates = [
    process.env.STARK_BACKEND_BIN,
    path.join(repoRoot, "target", "release", "xai-grok-pager"),
    path.join(repoRoot, "target", "debug", "xai-grok-pager"),
    path.join(os.homedir(), ".grok", "bin", "grok"),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "grok";
}

class AcpBridge extends EventEmitter {
  constructor(repoRoot) {
    super();
    this.repoRoot = repoRoot;
    this.binaryPath = resolveBackendBinary(repoRoot);
    this.proc = null;
    this.rl = null;
    this.nextId = 1;
    this.pending = new Map();
    this.initialized = false;
    this.initResult = null;
    this.startingPromise = null;
    this.stderrRing = [];
  }

  async ensureStarted() {
    if (this.proc && !this.proc.killed && this.initialized) {
      return this.initResult;
    }
    if (this.startingPromise) {
      return this.startingPromise;
    }
    this.startingPromise = this._start().finally(() => {
      this.startingPromise = null;
    });
    return this.startingPromise;
  }

  async _start() {
    this.binaryPath = resolveBackendBinary(this.repoRoot);
    const env = detectSystemProxyEnv();
    env.GROK_DISABLE_AUTOUPDATER = "1";
    env.STARK_CLIENT_NAME = "S.T.A.R.K.";
    env.STARK_CLIENT_VERSION = "2.0.0";

    this.proc = spawn(this.binaryPath, ["agent", "--no-leader", "stdio"], {
      cwd: this.repoRoot,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    this.rl = readline.createInterface({ input: this.proc.stdout });

    this.rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        return;
      }
      this._handleIncoming(msg);
    });

    this.proc.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      this.stderrRing.push(text);
      if (this.stderrRing.length > 60) this.stderrRing.shift();
      this.emit("stderr", text);
    });

    this.proc.on("exit", (code, signal) => {
      const err = new Error(`Backend process exited (code=${code}, signal=${signal})`);
      for (const { reject } of this.pending.values()) {
        reject(err);
      }
      this.pending.clear();
      this.initialized = false;
      this.proc = null;
      this.emit("exit", { code, signal, stderr: this.stderrRing.join("") });
    });

    this.proc.on("error", (err) => {
      this.emit("error", err);
    });

    const result = await this._rawRequest("initialize", {
      protocolVersion: 1,
      clientInfo: {
        name: "S.T.A.R.K. Desktop",
        version: "2.0.0",
      },
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
      },
      _meta: {
        systemPromptOverride: buildStarkSystemPrompt(),
      },
    });
    this.initialized = true;
    this.initResult = result;
    this.emit("ready", { binaryPath: this.binaryPath, initResult: result });
    return result;
  }

  _handleIncoming(msg) {
    // Response to one of our outgoing requests
    if (msg.id !== undefined && msg.method === undefined) {
      const entry = this.pending.get(msg.id);
      if (entry) {
        this.pending.delete(msg.id);
        if (msg.error) {
          const baseMsg = msg.error.message || JSON.stringify(msg.error);
          const detail =
            msg.error.data !== undefined && msg.error.data !== null
              ? typeof msg.error.data === "string"
                ? msg.error.data
                : JSON.stringify(msg.error.data)
              : "";
          const fullMsg = detail && !baseMsg.includes(detail) ? `${baseMsg}: ${detail}` : baseMsg;
          const e = new Error(fullMsg);
          e.code = msg.error.code;
          e.data = msg.error.data;
          entry.reject(e);
        } else {
          entry.resolve(msg.result);
        }
      }
      return;
    }

    // Incoming request from agent (has both id and method)
    if (msg.id !== undefined && msg.method !== undefined) {
      this._handleAgentRequest(msg);
      return;
    }

    // Notification from agent
    if (msg.method) {
      this.emit("notification", { method: msg.method, params: msg.params });
    }
  }

  async _handleAgentRequest(msg) {
    const { id, method, params } = msg;
    if (method === "session/request_permission") {
      this.emit("permission-request", { rpcId: id, ...(params || {}) });
      return;
    }
    if (method === "fs/read_text_file") {
      try {
        const content = fs.readFileSync(params.path, "utf8");
        this._sendResponse(id, { content });
      } catch (e) {
        this._sendError(id, -32000, e.message);
      }
      return;
    }
    if (method === "fs/write_text_file") {
      try {
        fs.mkdirSync(path.dirname(params.path), { recursive: true });
        fs.writeFileSync(params.path, params.content ?? "", "utf8");
        this._sendResponse(id, {});
      } catch (e) {
        this._sendError(id, -32000, e.message);
      }
      return;
    }
    // Never leave an unsupported incoming JSON-RPC request hanging (would deadlock the agent turn)
    this._sendError(id, -32601, `Method not supported by desktop client: ${method}`);
  }

  respondPermission(rpcId, optionId, cancelled = false) {
    if (cancelled || !optionId) {
      this._sendResponse(rpcId, { outcome: { outcome: "cancelled" } });
    } else {
      this._sendResponse(rpcId, {
        outcome: { outcome: "selected", optionId },
      });
    }
  }

  respondAgentRequest(rpcId, result, error) {
    if (error) {
      this._sendError(rpcId, -32000, String(error));
    } else {
      this._sendResponse(rpcId, result ?? {});
    }
  }

  _sendResponse(id, result) {
    if (!this.proc || !this.proc.stdin.writable) return;
    this.proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
  }

  _sendError(id, code, message) {
    if (!this.proc || !this.proc.stdin.writable) return;
    this.proc.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n"
    );
  }

  _rawRequest(method, params = {}, timeoutMs = 120000) {
    return new Promise((resolve, reject) => {
      if (!this.proc || !this.proc.stdin.writable) {
        return reject(new Error("Backend process is not running"));
      }
      const id = this.nextId++;
      let timer = null;
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          if (this.pending.has(id)) {
            this.pending.delete(id);
            reject(new Error(`RPC timeout for ${method}`));
          }
        }, timeoutMs);
      }
      this.pending.set(id, {
        resolve: (val) => {
          if (timer) clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          if (timer) clearTimeout(timer);
          reject(err);
        },
      });
      this.proc.stdin.write(
        JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"
      );
    });
  }

  async request(method, params = {}, timeoutMs = 120000) {
    await this.ensureStarted();
    return this._rawRequest(method, params, timeoutMs);
  }

  async notify(method, params = {}) {
    await this.ensureStarted();
    if (!this.proc || !this.proc.stdin.writable) return;
    this.proc.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n"
    );
  }

  getStatus() {
    return {
      running: Boolean(this.proc && !this.proc.killed && this.initialized),
      binaryPath: this.binaryPath,
      capabilities: this.initResult?.agentCapabilities || null,
      recentStderr: this.stderrRing.slice(-10).join(""),
    };
  }

  async restart() {
    this.shutdown();
    return this.ensureStarted();
  }

  shutdown() {
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
    this.proc = null;
    this.initialized = false;
  }
}

module.exports = { AcpBridge, detectSystemProxyEnv, resolveBackendBinary };
