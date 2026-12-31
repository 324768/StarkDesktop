const childProcess = require("node:child_process");
const { EventEmitter, once } = require("node:events");
const readline = require("node:readline");

// Codex app-server uses line-delimited JSON-RPC without a jsonrpc version field.
// A connection owns its request IDs, handshake and pending calls.
class CodexBridge extends EventEmitter {
  constructor({ binaryPath, root, env }) {
    super();
    this.binaryPath = binaryPath;
    this.root = root;
    this.env = env;
    this.connection = null;
  }

  _connect() {
    const proc = childProcess.spawn(this.binaryPath, ["app-server", "--listen", "stdio://"], {
      cwd: this.root, env: this.env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
    });
    const connection = { proc, nextId: 1, pending: new Map() };
    this.connection = connection;
    let configError = false;
    const disconnect = err => this._disconnect(connection, configError
      ? new Error("Codex CLI 配置加载失败。请检查 CODEX_HOME 下的 config.toml（默认 ~/.codex/config.toml）。")
      : err);
    proc.on("error", disconnect);
    proc.on("exit", (code, signal) => disconnect(new Error(`Codex app-server exited (${signal || code})`)));
    proc.stdin.on("error", disconnect);
    proc.stdout.on("error", disconnect);
    proc.stderr.on("error", disconnect);
    // Config errors may quote a line containing API keys. Retain only a
    // classification, never the raw diagnostic or the line from the file.
    proc.stderr.on("data", chunk => {
      if (!connection.initialized && /config\.toml|toml parse error|error loading config|invalid configuration/i.test(chunk)) {
        configError = true;
      }
    });
    const lines = readline.createInterface({ input: proc.stdout });
    lines.on("error", disconnect);
    lines.on("close", () => disconnect(new Error("Codex app-server closed its output")));
    lines.on("line", line => {
      if (this.connection !== connection) return;
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (msg?.method) {
        this.emit(msg.id == null ? "notification" : "request", msg);
        return;
      }
      const call = connection.pending.get(msg?.id);
      if (!call) return;
      if (msg.error) {
        call.reject(Object.assign(new Error(msg.error.message || "Codex RPC failed"), { code: msg.error.code }));
      } else {
        call.resolve(msg.result);
      }
    });
    connection.ready = once(proc, "spawn").then(async () => {
      await this._rpc(connection, "initialize", {
        clientInfo: { name: "stark_desktop", title: "S.T.A.R.K. Desktop", version: "1.0.0" },
      });
      this._write(connection, { method: "initialized", params: {} });
      connection.initialized = true;
      configError = false;
    }).catch(err => {
      disconnect(err);
      throw err;
    });
    return connection;
  }

  _write(connection, msg) {
    if (!connection || this.connection !== connection || !connection.proc.stdin.writable) {
      throw new Error("Codex app-server disconnected");
    }
    connection.proc.stdin.write(JSON.stringify(msg) + "\n");
  }

  _rpc(connection, method, params) {
    const id = connection.nextId++;
    let timer;
    return new Promise((resolve, reject) => {
      connection.pending.set(id, { resolve, reject });
      timer = setTimeout(() => reject(new Error(`Codex RPC timeout: ${method}`)), 120000);
      this._write(connection, { id, method, params });
    }).finally(() => {
      clearTimeout(timer);
      connection.pending.delete(id);
    });
  }

  async request(method, params = {}) {
    const connection = this.connection || this._connect();
    await connection.ready;
    return this._rpc(connection, method, params);
  }

  respond(id, result, errorMessage) {
    this._write(this.connection, errorMessage
      ? { id, error: { code: -32601, message: errorMessage } }
      : { id, result });
  }

  _disconnect(connection, err) {
    if (!connection || this.connection !== connection) return;
    this.connection = null;
    for (const { reject } of connection.pending.values()) reject(err);
    connection.pending.clear();
    const { proc } = connection;
    if (proc.pid && proc.exitCode == null && proc.signalCode == null) {
      proc.stdin.end();
      // Allow app-server to flush thread history before terminating a stuck child.
      setTimeout(() => {
        if (proc.exitCode == null && proc.signalCode == null) proc.kill();
      }, 2000).unref();
    }
    this.emit("exit", err);
  }

  shutdown() {
    this._disconnect(this.connection, new Error("Codex app-server stopped"));
  }
}

module.exports = { CodexBridge };
