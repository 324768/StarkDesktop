// The application owns engine selection. Updates never restart an in-flight
// ACP process. Only the next launch may promote a prepared version.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { inspectTeam, downloadTeam, teamKey } = require("./engine-team.cjs");
const { inspectLocal, buildLocal, findBuiltUpstream } = require("./engine-local.cjs");

const HOUR = 3600000;
const SHA = /^[a-f0-9]{40}$/;
const BINARY = "xai-grok-pager" + (process.platform === "win32" ? ".exe" : "");
const versionRe = /\(([0-9a-f]{12})\)/;

async function readVersion(binary) {
  const home = await fs.promises.mkdtemp(path.join(os.tmpdir(), "stark-version-"));
  try {
    const { stdout } = await promisify(execFile)(binary, ["version", "--json"], {
      windowsHide: true, cwd: home, timeout: 15000, maxBuffer: 32768,
      env: { ...process.env, GROK_HOME: home, GROK_DISABLE_AUTOUPDATER: "1" },
    });
    const version = JSON.parse(stdout).currentVersion;
    if (typeof version !== "string" || !version || version.length > 128) throw new Error("引擎未返回有效版本");
    return version;
  } finally {
    await fs.promises.rm(home, { recursive: true, force: true }).catch(() => {});
  }
}

async function fileHash(file) {
  const st = await fs.promises.lstat(file);
  if (!st.isFile() || st.size < 1) throw new Error("未找到有效的引擎文件");
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

function errorText(err) {
  const msg = String(err?.message || err);
  if (/^Command failed|^spawn |^Unexpected token/i.test(msg)) return "无法验证引擎版本或运行所需的工具";
  return msg.split(/[\r\n]/)[0].replace(/https?:\/\/[^\s]+/g, "GitHub").slice(0, 200);
}

class EngineUpdates {
  constructor({ repoRoot, stateDir, desktopVersion, emit = () => {}, external = false,
    sources = { local: { inspect: inspectLocal, prepare: buildLocal }, team: { inspect: inspectTeam, prepare: downloadTeam } },
    version = readVersion, delay = 60000, now = Date.now, trustedTeam = Boolean(teamKey()) }) {
    this.repoRoot = repoRoot;
    this.external = external;
    // Separate checkouts may contain different local model/provider changes.
    const scope = crypto.createHash("sha256").update(path.resolve(repoRoot)).digest("hex").slice(0, 16);
    this.root = path.join(stateDir, "engines", scope);
    this.file = path.join(this.root, "state.json");
    this.emit = emit;
    this.sources = sources;
    this.version = version;
    this.delay = delay;
    this.now = now;
    this.controller = new AbortController();
    this.data = {};
    try {
      const stored = JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (stored?.schema === 1) this.data = stored;
    } catch (err) {
      if (err.code !== "ENOENT") this.readError = true;
    }
    const localAvailable = fs.existsSync(path.join(repoRoot, ".git")) && fs.existsSync(path.join(repoRoot, "Cargo.toml"));
    const source = localAvailable && (this.data.source === "local" || (!trustedTeam && !this.data.source)) ? "local" : "team";
    this.state = {
      phase: this.readError ? "error" : "idle", source, desktopVersion, localAvailable, external,
      auto: !external && (this.data.auto ?? (source === "team" && trustedTeam)),
      checkedAt: this.data.checkedAt || 0, engineVersion: "", upstream: "", latest: "",
      message: external ? "正在使用 STARK_BACKEND_BIN 指定的引擎，自动安装已暂停" :
        this.readError ? "更新记录损坏，已使用默认引擎" : "尚未检查更新",
    };
  }

  save(patch) {
    const data = { ...this.data, schema: 1, ...patch };
    fs.mkdirSync(this.root, { recursive: true, mode: 0o700 });
    const tmp = this.file + "." + crypto.randomUUID();
    try {
      fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
      fs.renameSync(tmp, this.file);
      this.data = data;
    } finally {
      try { fs.unlinkSync(tmp); } catch {}
    }
  }

  status() {
    const { phase } = this.state;
    const eligible = !this.external && !this.data.staged && !["checking", "updating"].includes(phase);
    return { ...this.state, canRollback: eligible && !!this.data.active && this.data.previous !== undefined,
      canApply: eligible && !!this.candidate && (["available", "deferred"].includes(phase) ||
        (phase === "current" && this.state.source === "local")) };
  }

  publish(patch, title, body) {
    Object.assign(this.state, patch);
    const snapshot = this.status();
    if (title) snapshot.notice = { id: crypto.randomUUID(), title, body: body || snapshot.message };
    if (!this.controller.signal.aborted) this.emit(snapshot);
    return this.status();
  }

  // Metadata never supplies an executable path. A slot is a child of our own
  // directory and its contents must still match the digest recorded at staging.
  async binary(record) {
    if (!record) return null;
    if (!/^[a-f0-9]{32}$/.test(record.slot) || !SHA.test(record.commit) || !SHA.test(record.upstream)) {
      throw new Error("无效的引擎安装记录");
    }
    const dir = path.join(this.root, record.slot);
    const file = path.join(dir, BINARY);
    if (!(await fs.promises.lstat(dir)).isDirectory() || await fileHash(file) !== record.sha256) {
      throw new Error("引擎文件已损坏或被修改");
    }
    return file;
  }

  // Called before any BrowserWindow or background session can start a task.
  async boot({ select, start, stop }) {
    if (this.external) return;
    const { staged, active, previous } = this.data;
    const attempt = async record => {
      const filename = await this.binary(record);
      select(filename);
      const result = await start();
      if (result?.protocolVersion !== 1) throw new Error("引擎 ACP 协议不兼容");
    };
    if (!staged && !active) return;
    try {
      if (staged?.booting) throw new Error("上次启用新引擎时意外退出");
      if (staged) this.save({ staged: { ...staged, booting: true } });
      const target = staged ? staged.target : active;
      await attempt(target);
      if (staged) {
        this.save({ active: target, previous: active || null, staged: null,
          deferred: null, ...(staged.rollback ? { auto: false } : {}) });
        if (staged.rollback) this.state.auto = false;
        const message = staged.rollback ? "已恢复上一版引擎，自动安装已暂停" :
          "新引擎已启动并通过连接验证 · " + target.version;
        this.publish({ phase: staged.rollback ? "rolled_back" : "updated", message,
          upstream: target?.upstream || "", engineVersion: target?.version || "" },
          staged.rollback ? "引擎已回退" : "Stark 引擎更新完成");
        this.prune();
      } else {
        this.publish({ engineVersion: active.version, upstream: active.upstream });
      }
    } catch (err) {
      stop();
      const fallback = (staged ? active : previous) || null;
      let restored = false;
      try {
        await attempt(fallback);
        restored = true;
      } catch {
        stop();
        select(null);
      }
      const kept = restored ? fallback : null;
      this.state.auto = false;
      let message = (restored ? "引擎启动失败，已恢复上一版。 " : "引擎及备用版本未通过启动验证，已选择默认引擎。 ") + errorText(err);
      try { this.save({ active: kept, previous: staged && restored ? previous : undefined, staged: null, auto: false }); }
      catch { message += " 无法保存回退记录。"; }
      this.publish({ phase: "error", message, engineVersion: kept?.version || "", upstream: kept?.upstream || "" },
        restored ? "引擎更新失败，已回退" : "引擎启动失败");
    }
  }

  prune() {
    const keep = new Set([this.data.active?.slot, this.data.previous?.slot, this.data.staged?.target?.slot]);
    fs.promises.readdir(this.root).then(names => Promise.all(names
      .filter(name => /^[a-f0-9]{32}$/.test(name) && !keep.has(name))
      .map(name => fs.promises.rm(path.join(this.root, name), { recursive: true, force: true })))).catch(() => {});
  }

  schedule(binary) {
    if (!this.state.engineVersion) {
      this.probe = this.version(binary).then(async engineVersion => {
        const upstream = this.state.localAvailable && !this.external
          ? await findBuiltUpstream(this.repoRoot, engineVersion, this.controller.signal) : "";
        this.publish({ engineVersion, ...(upstream ? { upstream } : {}) });
      }).catch(() => {});
    }
    if (this.external || this.readError) return;
    // Leave the result of activation visible and avoid immediately overwriting it.
    if (this.state.phase === "idle") this.first = setTimeout(() => this.check(true), 15000);
    this.interval = setInterval(() => this.check(true), 6 * HOUR);
  }

  configure({ source, auto } = {}) {
    if (this.external || this.data.staged || this.busy) return this.status();
    const changed = source !== undefined && source !== this.state.source;
    if (changed && !(source === "team" || (this.state.localAvailable && source === "local"))) return this.status();
    const next = { source: source || this.state.source, auto: typeof auto === "boolean" ? auto : this.state.auto };
    // Enabling local compilation is a separate opt-in from signed package updates.
    if (changed) next.auto = false;
    this.save({ ...next, ...(changed ? { deferred: null, checkedAt: 0 } : {}) });
    clearTimeout(this.timer);
    clearTimeout(this.first);
    if (changed) {
      this.candidate = null;
      Object.assign(next, { phase: "idle", latest: "", checkedAt: 0, message: "已切换更新来源" });
    }
    this.publish(next);
    return this.check();
  }

  async check(background = false) {
    if (this.busy || this.external || this.data.staged || this.controller.signal.aborted) return this.status();
    clearTimeout(this.first);
    clearTimeout(this.timer);
    this.busy = true;
    this.candidate = null;
    const source = this.state.source;
    this.publish({ phase: "checking", message: "正在检查引擎更新…" });
    try {
      await this.probe;
      const result = await this.sources[source].inspect({ repoRoot: this.repoRoot, previous: this.data.active,
        upstream: this.data.active?.upstream || this.state.upstream, signal: this.controller.signal });
      this.controller.signal.throwIfAborted();
      if (!SHA.test(result.latest)) throw new Error("无效的上游版本");
      const checkedAt = this.now();
      this.save({ checkedAt });
      this.candidate = result;
      const fields = { latest: result.latest, checkedAt,
        upstream: this.data.active?.upstream || (source === "local" ? result.upstream : this.state.upstream) };
      if (!result.available) return this.publish({ ...fields, phase: "current",
        message: source === "local" ? "当前引擎或本地源码已包含最新官方提交" : "已是团队发布的最新版本" });
      this.key = source + ":" + (result.commit || result.latest);
      if (this.data.deferred?.key === this.key && this.data.deferred.until > checkedAt) {
        return this.publish({ ...fields, phase: "deferred", message: "已暂缓此版本，仍可手动更新" });
      }
      const auto = this.state.auto;
      const message = "检测到新引擎 " + result.latest.slice(0, 8) +
        (auto ? "，将在 60 秒后自动准备更新，可在设置中暂缓" : "，可在设置中准备更新");
      if (auto) this.timer = setTimeout(() => this.apply(), this.delay);
      return this.publish({ ...fields, phase: "available", message }, "Stark 引擎有可用更新");
    } catch (err) {
      if (source === "team" && err.code === "NO_RELEASE") {
        const checkedAt = this.now();
        return this.publish({ phase: "idle", checkedAt, latest: "",
          message: "正在等待团队首次发布签名引擎，当前引擎可继续使用。" });
      }
      return this.publish({ phase: "error", message: "检查更新失败。 " + errorText(err) },
        background ? undefined : "无法检查引擎更新");
    } finally {
      this.busy = false;
    }
  }

  defer() {
    if (this.busy || this.state.phase !== "available") return this.status();
    clearTimeout(this.timer);
    this.save({ deferred: { key: this.key, until: this.now() + 24 * HOUR } });
    return this.publish({ phase: "deferred", message: "已暂缓 24 小时，仍可手动更新" });
  }

  async apply() {
    if (this.busy || !this.status().canApply || this.controller.signal.aborted) return this.status();
    clearTimeout(this.timer);
    this.busy = true;
    const { source } = this.state;
    const candidate = this.candidate;
    let workDir;
    const signal = this.controller.signal;
    const start = source === "local" ? "即将从已提交的 Stark 源码构建引擎，当前会话不受影响" : "即将下载并校验团队引擎，当前会话不受影响";
    this.publish({ phase: "updating", message: start }, "正在准备 Stark 引擎更新");
    try {
      fs.mkdirSync(this.root, { recursive: true, mode: 0o700 });
      workDir = await fs.promises.mkdtemp(path.join(this.root, ".prepare-"));
      const built = await this.sources[source].prepare({
        repoRoot: this.repoRoot, outputDir: workDir, latest: candidate.latest, previous: this.data.active,
        candidate, signal, onProgress: message => this.publish({ message }),
      });
      signal.throwIfAborted();
      if (!SHA.test(built.commit) || built.upstream !== candidate.latest || path.dirname(built.binaryPath) !== workDir) {
        throw new Error("构建结果不匹配，请重新检查更新");
      }
      this.publish({ message: "正在验证引擎版本…" });
      const sha256 = await fileHash(built.binaryPath);
      if (source === "team" && sha256 !== candidate.sha256) throw new Error("下载后校验未通过");
      const version = await this.version(built.binaryPath);
      if (versionRe.exec(version)?.[1] !== built.commit.slice(0, 12)) throw new Error("引擎版本与构建提交不一致");
      signal.throwIfAborted();
      const slot = crypto.randomBytes(16).toString("hex");
      const target = { slot, sha256, version, source, commit: built.commit, upstream: built.upstream,
        sourceCommit: built.sourceCommit, publishedAt: built.publishedAt };
      const folder = path.join(this.root, slot);
      fs.mkdirSync(folder, { mode: 0o700 });
      try {
        fs.renameSync(built.binaryPath, path.join(folder, BINARY));
        this.save({ staged: { target, rollback: false }, deferred: null });
      } catch (err) {
        fs.rmSync(folder, { recursive: true, force: true });
        throw err;
      }
      return this.publish({ phase: "staged", message: "引擎已就绪，完全退出并重新打开 Stark 后生效" }, "引擎更新已准备好");
    } catch (err) {
      return this.publish({ phase: "error", message: "更新未完成，仍使用原引擎。 " + errorText(err) }, "Stark 引擎更新失败");
    } finally {
      this.busy = false;
      if (workDir) await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  rollback() {
    if (this.busy || !this.status().canRollback) return this.status();
    clearTimeout(this.timer);
    this.save({ staged: { target: this.data.previous, rollback: true }, auto: false });
    return this.publish({ phase: "staged", auto: false, message: "下次启动时将恢复上一版引擎，自动安装已暂停" }, "已安排回退");
  }

  dispose() {
    this.controller.abort();
    clearTimeout(this.timer);
    clearTimeout(this.first);
    clearInterval(this.interval);
  }
}

module.exports = { EngineUpdates, readVersion };
