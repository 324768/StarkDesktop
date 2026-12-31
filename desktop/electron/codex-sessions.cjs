const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const isCodexSession = id => typeof id === "string" && id.startsWith("codex:");

function codexLaunchOptions(repoRoot, env) {
  const windows = process.platform === "win32";
  const name = windows ? "codex.exe" : "codex";
  const home = os.homedir();
  // Finder launches without the user's login-shell PATH. The npm shim also
  // needs node on PATH, even if the shim's own absolute path is known.
  const dirs = [...new Set([
    ...(env.PATH || "").split(path.delimiter).filter(dir => path.isAbsolute(dir)),
    path.join(home, ".npm-global", "bin"), path.join(home, ".local", "bin"),
    ...(windows ? [] : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]),
  ])];
  const target = path.join(repoRoot, "engines", "codex", "codex-rs", "target");
  // Match the official CLI's vendor layout. Spawn the native binary directly
  // so the bundled app-server does not depend on a global node installation.
  const cpu = process.arch === "arm64" ? "aarch64" : "x86_64";
  const osTarget = { darwin: "apple-darwin", linux: "unknown-linux-musl", win32: "pc-windows-msvc" };
  const triple = cpu + "-" + osTarget[process.platform];
  const packageName = "codex-" + process.platform + "-" + process.arch;
  const modules = path.join(repoRoot, "desktop", "node_modules", "@openai");
  const bundled = path.join(packageName, "vendor", triple, "bin", name);
  const candidates = [
    path.join(target, "release", name), path.join(target, "debug", name),
    path.join(modules, bundled),
    path.join(modules, "codex", "node_modules", "@openai", bundled),
    ...dirs.map(dir => path.join(dir, name)),
  ];
  // On Windows npm installs a .cmd wrapper. Resolve its native binary
  // directly so that no shell has to interpret the command line.
  if (windows) {
    for (const dir of dirs) {
      const vendor = path.join(dir, "node_modules", "@openai", "codex", "node_modules",
        "@openai", packageName, "vendor", triple);
      for (const bin of ["bin", "codex"]) candidates.push(path.join(vendor, bin, name));
    }
  }
  const binaryPath = env.STARK_CODEX_BIN?.trim() || candidates.find(file => fs.existsSync(file)) || name;
  return { root: home, binaryPath, env: { ...env, PATH: dirs.join(path.delimiter) } };
}

function mergeSessions(grok, codex, limit) {
  if (!codex.length) return grok.slice(0, limit);
  const time = row => Date.parse(row.lastActiveAt || row.updatedAt || row.createdAt) || 0;
  return [...grok, ...codex].sort((a, b) => time(b) - time(a)).slice(0, limit);
}

// Index only the threads created in this desktop. Calling thread/list on the
// user's shared CODEX_HOME would import unrelated CLI and IDE conversations.
// Transcripts and account credentials stay with Codex.
class CodexSessions {
  constructor({ stateDir, engine, broadcast }) {
    this.file = path.join(stateDir, "codex-sessions.json");
    this.engine = engine;
    this.usage = new Map();
    engine.on("notification", payload => broadcast("acp:notification", payload));
    engine.on("permission-request", payload => broadcast("acp:permission-request", payload));
    engine.on("permission-resolved", payload => broadcast("acp:permission-resolved", payload));
    engine.on("token-usage", ({ sessionId, tokenUsage }) => this.usage.set(sessionId, tokenUsage));
  }

  rows() {
    if (this.index) return this.index;
    const entries = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, "utf8")) : [];
    this.index = new Map(entries.filter(r => isCodexSession(r?.sessionId)).map(r => [r.sessionId, r]));
    return this.index;
  }

  list() {
    return Array.from(this.rows().values());
  }

  get(sessionId) {
    const row = this.rows().get(sessionId);
    if (!row) throw new Error("找不到此 S.T.A.R.K. 的 Codex 会话。");
    return row;
  }

  save(sessionId, row) {
    const next = new Map(this.rows());
    if (row) next.set(sessionId, row);
    else next.delete(sessionId);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = this.file + "." + process.pid + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(Array.from(next.values())), { mode: 0o600 });
    fs.renameSync(temp, this.file);
    this.index = next;
  }

  async create({ cwd, modelId, reasoningEffort, rules }) {
    const session = await this.engine.newSession({ cwd, modelId, reasoningEffort, rules });
    const { sessionId } = session;
    if (!isCodexSession(sessionId)) throw new Error("Codex 没有返回有效会话。");
    this.save(sessionId, {
      sessionId, cwd, engine: "codex", updatedAt: new Date().toISOString(),
      modelId: session.models?.currentModelId || modelId,
      reasoningEffort: session.configOptions?.find(o => o.id === "reasoning_effort")?.currentValue ?? reasoningEffort,
    });
    return session;
  }

  async configure({ sessionId, configId, value }) {
    this.get(sessionId);
    const result = await this.engine.setOption({ sessionId, configId, value });
    const row = this.get(sessionId);
    const effort = result?.configOptions?.find(o => o.id === "reasoning_effort");
    this.save(sessionId, {
      ...row,
      modelId: configId === "model" ? value : row.modelId,
      reasoningEffort: effort?.currentValue ?? (configId === "reasoning_effort" ? value
        : configId === "model" ? undefined : row.reasoningEffort),
    });
    return result;
  }

  async send({ sessionId, text }) {
    this.save(sessionId, { ...this.get(sessionId), updatedAt: new Date().toISOString() });
    return this.engine.sendPrompt({ sessionId, text });
  }

  async remove(sessionId) {
    try {
      this.get(sessionId);
      await this.engine.archive(sessionId);
      this.save(sessionId, null);
      this.usage.delete(sessionId);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }
}

module.exports = { CodexSessions, codexLaunchOptions, isCodexSession, mergeSessions };
