const childProcess = require("child_process");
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
  const windows = process.platform === "win32";
  // A plain object loses the case-insensitive lookup provided by process.env on Windows.
  if (windows) {
    for (const key of Object.keys(env)) {
      if (key !== "PATH" && key.toUpperCase() === "PATH") {
        env.PATH ||= env[key];
        delete env[key];
      }
    }
  }
  const cargoBin = path.join(os.homedir(), ".cargo", "bin");
  const inherited = env.PATH || (windows ? "" : "/usr/local/bin:/usr/bin:/bin");
  const hasCargo = inherited.split(path.delimiter).some((dir) =>
    windows ? dir.toLowerCase() === cargoBin.toLowerCase() : dir === cargoBin
  );
  if (!hasCargo) {
    env.PATH = [cargoBin, inherited].filter(Boolean).join(path.delimiter);
  }
  if (env.https_proxy || env.HTTPS_PROXY || env.http_proxy || env.HTTP_PROXY) {
    return ensureLoopbackNoProxy(env);
  }
  if (process.platform === "darwin") {
    try {
      const out = childProcess.execFileSync("scutil", ["--proxy"], { encoding: "utf8", timeout: 2000 });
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

// Selected once during startup, shared by the main and independent bot bridges.
// Never follow a pending install from disk while the app is serving sessions.
const managedBinaries = new Map();
function selectManagedBackend(repoRoot, binary) {
  if (binary) managedBinaries.set(repoRoot, binary);
  else managedBinaries.delete(repoRoot);
}

function resolveBackendBinary(repoRoot) {
  // An explicit path or command is authoritative, including when it fails to launch.
  const override = process.env.STARK_BACKEND_BIN?.trim();
  if (override) return override;
  if (managedBinaries.has(repoRoot)) return managedBinaries.get(repoRoot);
  const suffix = process.platform === "win32" ? ".exe" : "";
  const binary = "xai-grok-pager" + suffix;
  const target = path.join(repoRoot, "engines", "grok", "target");
  const candidates = [
    path.join(target, "release", binary),
    path.join(target, "debug", binary),
    // Checkouts upgraded from the original layout may still have a root build.
    path.join(repoRoot, "target", "release", binary),
    path.join(repoRoot, "target", "debug", binary),
    path.join(os.homedir(), ".grok", "bin", "grok" + suffix),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "grok" + suffix;
}

class AcpBridge extends EventEmitter {
  constructor(repoRoot, { grokHome } = {}) {
    super();
    this.grokHome = grokHome;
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
    const starting = this._start().finally(() => {
      if (this.startingPromise === starting) this.startingPromise = null;
    });
    this.startingPromise = starting;
    return starting;
  }

  async _start() {
    this.binaryPath = resolveBackendBinary(this.repoRoot);
    const env = detectSystemProxyEnv();
    if (this.grokHome) env.GROK_HOME = this.grokHome;
    env.GROK_DISABLE_AUTOUPDATER = "1";
    env.STARK_CLIENT_NAME = "S.T.A.R.K.";
    env.STARK_CLIENT_VERSION = "2.0.0";

    this.stderrRing = [];
    let proc;
    try {
      proc = childProcess.spawn(this.binaryPath, ["agent", "--no-leader", "stdio"], {
        cwd: this.repoRoot,
        env,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (err) {
      this.stderrRing.push(err.message);
      throw err;
    }
    this.proc = proc;
    const onError = (err) => {
      if (this.proc !== proc) return;
      this.stderrRing.push(err.message);
      this._disconnect(proc, err);
      if (this.listenerCount("error")) this.emit("error", err);
    };
    proc.on("error", onError);
    proc.once("exit", (code, signal) => {
      const err = new Error(`Backend process exited (code=${code}, signal=${signal})`);
      this._disconnect(proc, err, code, signal);
    });
    // A missing executable emits error without exit. Wait before touching the pipes.
    await EventEmitter.once(proc, "spawn");
    if (this.proc !== proc) throw new Error("Backend stopped during startup");

    proc.stdin.on("error", onError);
    proc.stderr.on("error", onError);
    this.rl = readline.createInterface({ input: proc.stdout });
    this.rl.on("error", onError);

    this.rl.on("line", (line) => {
      if (this.proc !== proc) return;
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

    proc.stderr.on("data", (chunk) => {
      if (this.proc !== proc) return;
      const text = chunk.toString();
      this.stderrRing.push(text);
      if (this.stderrRing.length > 60) this.stderrRing.shift();
      this.emit("stderr", text);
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
    }).catch((err) => {
      onError(err);
      throw err;
    });
    if (this.proc !== proc) throw new Error("Backend stopped during initialization");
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
        method,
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
    this.startingPromise = null;
    if (this.proc) this._disconnect(this.proc, new Error("Backend stopped"));
  }

  _disconnect(proc, err, code = null, signal = null) {
    // A previous process may exit after restart() has already spawned its replacement.
    if (this.proc !== proc) return;
    this.proc = null;
    this.initialized = false;
    this.initResult = null;
    this.rl?.close();
    this.rl = null;
    for (const { reject } of this.pending.values()) reject(err);
    this.pending.clear();
    if (code === null && signal === null && proc.pid && !proc.killed) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
    this.emit("exit", { code, signal, stderr: this.stderrRing.join("") });
  }
}

module.exports = { AcpBridge, detectSystemProxyEnv, resolveBackendBinary, selectManagedBackend };
