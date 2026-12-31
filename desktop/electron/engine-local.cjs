// Build the committed Stark tree plus the checked upstream revision. Only the
// disposable clone may fetch, check out, merge or run Cargo.
const childProcess = require("node:child_process");
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { mergeGrokTree } = require("./grok-tree.cjs");

const OFFICIAL = "https://github.com/xai-org/grok-build.git";
const MAIN = "refs/heads/main";
const WINDOWS = process.platform === "win32";
const EXE = "xai-grok-pager" + (WINDOWS ? ".exe" : "");
const MINUTE = 60_000;

function sha(value) {
  if (typeof value !== "string" || !/^[0-9a-f]{40}$/.test(value)) {
    throw new Error("无法确认引擎源码的 Git 提交，已停止更新。");
  }
  return value;
}

function environment() {
  // In particular, don't inherit Git directory overrides, credential helpers,
  // API tokens, compiler wrappers or a shared CARGO_TARGET_DIR from the app.
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(HOME|USERPROFILE|APPDATA|LOCALAPPDATA|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|PROGRAMFILES|PROGRAMFILES\(X86\)|PROGRAMDATA|TMPDIR|TMP|TEMP|LANG|LC_CTYPE|CARGO_HOME|RUSTUP_HOME|SDKROOT|DEVELOPER_DIR|PROTOC|HTTPS?_PROXY|ALL_PROXY|NO_PROXY|SSL_CERT_FILE|SSL_CERT_DIR)$/i.test(key)) {
      env[key] = value;
    }
  }
  env.PATH = [...new Set([
    path.join(process.env.CARGO_HOME || path.join(os.homedir(), ".cargo"), "bin"),
    ...(process.env.PATH || "").split(path.delimiter),
    ...(WINDOWS ? [] : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]),
  ].filter(p => path.isAbsolute(p)))].join(path.delimiter);
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: os.devNull,
    GIT_OPTIONAL_LOCKS: "0",
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_REPLACE_OBJECTS: "1",
    GIT_NO_LAZY_FETCH: "1",
    GIT_LFS_SKIP_SMUDGE: "1",
  };
}

function stopTree(child) {
  if (!child.pid) return;
  if (WINDOWS) {
    const taskkill = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe");
    childProcess.execFile(taskkill, ["/PID", String(child.pid), "/T", "/F"],
      { windowsHide: true, timeout: 5000 }, error => { if (error) child.kill(); });
  } else {
    try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
  }
}

// Don't surface raw Git/Cargo output: it can contain credentials or paths.
function run(program, args, { cwd, signal, timeout = 45_000, failure, accept = [0], protocol, input }) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const env = environment();
    if (protocol) env.GIT_ALLOW_PROTOCOL = protocol;
    const child = childProcess.spawn(program, args, {
      cwd, env, windowsHide: true, detached: !WINDOWS, stdio: [input ? "pipe" : "ignore", "pipe", "ignore"],
    });
    if (input) {
      child.stdin.on("error", () => {}); // Git reports a rejected input via its exit code.
      child.stdin.end(input);
    }
    let output = "";
    let stopped;
    const stop = (reason) => {
      if (stopped) return;
      stopped = reason;
      stopTree(child);
    };
    const cancel = () => stop(signal.reason || new Error("已取消引擎更新。"));
    const timer = setTimeout(() => stop(new Error(`${program} 执行超时，已停止更新。`)), timeout);
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) cancel();
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      if (output.length < 4096) output += chunk.slice(0, 4096 - output.length);
    });
    child.once("error", () => {
      stopped ??= new Error(`无法启动 ${program}，请检查安装和 PATH。`);
    });
    child.once("close", code => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      if (stopped) reject(stopped);
      else if (!accept.includes(code)) reject(new Error(failure));
      else resolve({ text: output.trim(), code });
    });
  });
}

function git(cwd, signal, args, options = {}) {
  return run("git", [
    "-c", `core.hooksPath=${os.devNull}`, "-c", "core.fsmonitor=false",
    "-c", "credential.helper=", "-c", "http.followRedirects=false",
    ...args,
  ], {
    cwd, signal, protocol: "https", failure: "读取 Git 历史失败，请检查本地 Stark 源码仓库。",
    ...options,
  });
}

async function headOf(cwd, signal, ref = "HEAD") {
  return sha((await git(cwd, signal, ["rev-parse", "--verify", ref + "^{commit}"])).text);
}

async function contains(cwd, signal, ancestor, tip) {
  const result = await git(cwd, signal, ["merge-base", "--is-ancestor", sha(ancestor), sha(tip)],
    { accept: [0, 1, 128] }); // 128 when the online revision has not been fetched locally.
  return result.code === 0;
}

const GROK_MARKER = "engines/grok/SOURCE_REV";

async function markerAt(repoRoot, signal, head) {
  const result = await git(repoRoot, signal, ["show", head + ":" + GROK_MARKER], { accept: [0, 128] });
  return result.code === 0 ? sha(result.text) : "";
}

async function baseline(repoRoot, signal, head) {
  // A move of SOURCE_REV into engines/grok is a Stark commit. Trace the
  // exact marker blob to the original mirror commit, including second parents.
  const nested = await markerAt(repoRoot, signal, head);
  if (nested) {
    const blob = sha((await git(repoRoot, signal, ["rev-parse", head + ":" + GROK_MARKER])).text);
    const change = (await git(repoRoot, signal, ["log", "-1", "--full-history", "--no-merges", "--format=%H",
      "--find-object=" + blob, "--diff-filter=AM", head, "--", "SOURCE_REV"])).text;
    if (!change) return "";
    const marker = await git(repoRoot, signal, ["show", sha(change) + ":SOURCE_REV"], { accept: [0, 128] });
    return marker.text === nested ? change : "";
  }
  // Keep recognizing debug binaries compiled before the directory migration.
  const marker = await git(repoRoot, signal, ["show", head + ":SOURCE_REV"], { accept: [0, 128] });
  if (marker.code !== 0) return "";
  sha(marker.text);
  return sha((await git(repoRoot, signal, ["log", "-1", "--format=%H", head, "--", "SOURCE_REV"])).text);
}

async function mergeRelocated(src, signal, sourceCommit, latest, marker) {
  const common = sha((await git(src, signal, ["merge-base", "--all", sourceCommit, latest])).text);
  if (marker !== (await git(src, signal, ["show", common + ":SOURCE_REV"])).text) {
    throw new Error("Grok 源码基准与官方历史不符，请检查是否丢失合并历史。");
  }
  const runGit = async (args, input) => (await git(src, signal, args, {
    input, timeout: 3 * MINUTE, failure: "合并 Grok 源码失败，请检查冲突及 Git 版本。",
  })).text;
  const tree = sha(await mergeGrokTree(runGit, { base: sourceCommit, upstream: latest, common }));
  return sha(await runGit(["-c", "user.name=Stark Local Build", "-c", "user.email=build@stark.invalid",
    "commit-tree", tree, "-p", sourceCommit, "-p", latest, "-m", "Update engines/grok to " + latest]));
}

// A developer may already have pulled a new tree but still be running an
// older debug binary. Prefer the revision embedded in that binary if known.
async function findBuiltUpstream(repoRoot, engineVersion, signal) {
  const abbrev = /\(([0-9a-f]{12})\)$/.exec(engineVersion)?.[1];
  if (!abbrev) return "";
  try {
    const head = await headOf(repoRoot, signal, abbrev);
    return await baseline(repoRoot, signal, head);
  } catch {
    return ""; // e.g. version built elsewhere, or a shallow local clone
  }
}

async function inspectLocal({ repoRoot, upstream, previous, signal }) {
  const head = await headOf(repoRoot, signal);
  // Run remote discovery outside the checkout so repository URL rewrites
  // cannot redirect the lookup to the user's origin or fork.
  const remote = await git(os.tmpdir(), signal, ["ls-remote", "--exit-code", "--refs", OFFICIAL, MAIN],
    { failure: "无法检查 xai-org/grok-build 的 main 分支，请检查网络后重试。" });
  const latest = sha(remote.text.match(/^([0-9a-f]{40})\s+refs\/heads\/main$/)?.[1]);
  const installed = upstream || previous?.upstream;
  const current = installed ? sha(installed)
    : await contains(repoRoot, signal, latest, head) ? latest : await baseline(repoRoot, signal, head);
  return { upstream: current, latest, available: latest !== current };
}

async function buildLocal({ repoRoot, outputDir, latest, previous, signal, onProgress = () => {} }) {
  sha(latest);
  signal?.throwIfAborted();
  const root = await fs.realpath(repoRoot);
  if (!(await fs.lstat(outputDir)).isDirectory() || (await fs.readdir(outputDir)).length) {
    throw new Error("引擎输出目录必须是新的空目录。");
  }
  const sourceCommit = await headOf(root, signal);
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "stark-engine-"));
  const src = path.join(scratch, "source");
  const target = path.join(scratch, "target");
  try {
    onProgress("正在复制已提交的 Stark 源码，未提交的修改不会参与构建。");
    await git(scratch, signal, ["clone", "--local", "--no-hardlinks", "--no-checkout", "--no-tags",
      "--single-branch", "--template=", "--", root, src], {
      protocol: "file", timeout: 5 * MINUTE, failure: "复制本地源码失败，请检查 Git 仓库和磁盘空间。",
    });
    if (await headOf(src, signal) !== sourceCommit) throw new Error("本地分支已变更，请重新检查更新。");
    onProgress("正在获取并校验 grok-build 官方 main 分支。");
    await git(src, signal, ["fetch", "--no-tags", "--no-recurse-submodules", OFFICIAL, MAIN], {
      timeout: 10 * MINUTE, failure: "获取 grok-build 官方源码失败，请检查网络后重试。",
    });
    if (await headOf(src, signal, "FETCH_HEAD") !== latest) {
      throw new Error("官方版本已变化，请重新检查更新。");
    }
    const marker = await markerAt(src, signal, sourceCommit);
    const base = await baseline(src, signal, sourceCommit);
    const included = await contains(src, signal, latest, sourceCommit);
    if ((!base && !included) || (base && !await contains(src, signal, base, latest))
        || (previous?.upstream && !await contains(src, signal, previous.upstream, latest))) {
      throw new Error("无法确认官方更新与当前版本具有连续历史，已停止更新，请手动检查上游分支。");
    }
    if (previous?.sourceCommit && !await contains(src, signal, previous.sourceCommit, sourceCommit)) {
      throw new Error("本地源码与上次构建的分支已分叉，请检查本地提交后再更新。");
    }
    onProgress("正在隔离目录中合并官方更新并保留 Stark 的定制。");
    const checkout = marker && !included ? await mergeRelocated(src, signal, sourceCommit, latest, marker) : sourceCommit;
    await git(src, signal, ["checkout", "--detach", checkout], { timeout: 3 * MINUTE });
    if (!marker && !included) {
      await git(src, signal, ["-c", "user.name=Stark Local Build", "-c", "user.email=build@stark.invalid",
        "merge", "--no-ff", "--no-edit", "--no-gpg-sign", latest], {
        timeout: 3 * MINUTE, failure: "官方更新与 Stark 源码合并失败，可能存在冲突，请手动处理后再试。",
      });
    }
    const commit = await headOf(src, signal);
    onProgress("正在编译 Rust 引擎，首次构建可能需要较长时间。");
    await run("cargo", ["build", "--locked", "-p", "xai-grok-pager-bin", "--release", "--target-dir", target], {
      cwd: marker ? path.join(src, "engines", "grok") : src, signal, timeout: 90 * MINUTE,
      failure: "Rust 引擎编译失败，请检查 Rust 工具链、DotSlash、依赖、网络和磁盘空间。",
    });
    if (await headOf(root, signal) !== sourceCommit) throw new Error("构建期间本地提交已变化，请重新检查更新。");
    const built = path.join(target, "release", EXE);
    const stat = await fs.lstat(built);
    if (!stat.isFile() || !stat.size || await fs.realpath(built) !== path.join(await fs.realpath(scratch), "target", "release", EXE)) {
      throw new Error("未找到有效的引擎构建产物。");
    }
    signal?.throwIfAborted();
    const binaryPath = path.join(outputDir, EXE);
    await fs.copyFile(built, binaryPath, constants.COPYFILE_EXCL);
    signal?.throwIfAborted();
    return { binaryPath, upstream: latest, commit, sourceCommit };
  } finally {
    await fs.rm(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
}

module.exports = { inspectLocal, buildLocal, findBuiltUpstream };
