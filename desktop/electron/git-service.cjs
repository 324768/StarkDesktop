const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

function runGit(cwd, args, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      { cwd, maxBuffer: 20 * 1024 * 1024, timeout: timeoutMs },
      (err, stdout, stderr) => {
        if (err) {
          const error = new Error((stderr || err.message || "git error").trim());
          error.stdout = stdout;
          error.stderr = stderr;
          error.code = err.code;
          return reject(error);
        }
        resolve({ stdout, stderr });
      }
    );
  });
}

// Sidebar labels need only the current ref, even for a very large worktree.
async function getBranchName(cwd) {
  try {
    const { stdout } = await runGit(cwd, [
      "rev-parse", "--show-toplevel", "--abbrev-ref", "--verify", "--quiet", "HEAD",
    ]);
    return stdout.trim().split("\n").at(-1);
  } catch (err) {
    // Git prints the root before failing to resolve an unborn HEAD. Outside
    // a worktree --show-toplevel fails first and produces no output.
    return err.stdout?.trim() ? "HEAD" : "";
  }
}

async function getRepoInfo(cwd) {
  try {
    const [location, branchRes] = await Promise.all([
      runGit(cwd, ["rev-parse", "--show-toplevel", "--git-common-dir", "--short", "--quiet", "HEAD"])
        .catch(err => err),
      runGit(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]).catch(() => ({ stdout: "HEAD" })),
    ]);
    // Wait for both processes to release cwd on Windows. An unborn HEAD
    // exits with code 1 but still yields the root and common directory.
    if (location instanceof Error && !(location.code === 1 && location.stdout)) throw location;
    const [root, commonRaw, commit = ""] = location.stdout.trimEnd().split(/\r?\n/);
    const commonAbs = path.resolve(cwd, commonRaw);
    const mainRoot = path.basename(commonAbs) === ".git" ? path.dirname(commonAbs) : root;
    const isWorktree = path.resolve(root) !== path.resolve(mainRoot);

    return {
      isGitRepo: true,
      root,
      mainRoot,
      isWorktree,
      branch: branchRes.stdout.trim() || "HEAD",
      commit,
    };
  } catch {
    return {
      isGitRepo: false,
      root: cwd,
      mainRoot: cwd,
      isWorktree: false,
      branch: "",
      commit: "",
    };
  }
}

function parseNumstat(output) {
  const map = new Map();
  const entries = output.split("\0");
  for (let i = 0; i < entries.length; i++) {
    const parts = entries[i].split("\t");
    if (parts.length < 3) continue;
    // --numstat -z emits an empty path followed by old and new names on rename.
    let filePath = parts.slice(2).join("\t");
    if (!filePath) {
      i += 2;
      filePath = entries[i];
    }
    if (!filePath) continue;
    const prev = map.get(filePath) || { additions: 0, deletions: 0 };
    prev.additions += Number(parts[0]) || 0;
    prev.deletions += Number(parts[1]) || 0;
    map.set(filePath, prev);
  }
  return map;
}

const UNTRACKED_LIMIT = 512 * 1024;

async function countUntrackedLines(root, relPath) {
  try {
    const abs = path.join(root, relPath);
    const stat = await fs.promises.stat(abs);
    if (!stat.isFile()) return 0;
    if (stat.size > UNTRACKED_LIMIT) return 1;
    const bytes = await fs.promises.readFile(abs);
    // Match buildUntrackedPatch's split("\n") without allocating a string or patch.
    let count = 1;
    for (let i = 0; i < bytes.length; i++) if (bytes[i] === 10) count++;
    return count;
  } catch {
    return 0;
  }
}

function buildUntrackedPatch(root, relPath) {
  try {
    const abs = path.join(root, relPath);
    const stat = fs.statSync(abs);
    if (!stat.isFile()) return { patch: "", additions: 0 };
    if (stat.size > UNTRACKED_LIMIT) {
      return { patch: `--- /dev/null\n+++ b/${relPath}\n@@ -0,0 +1,1 @@\n+[Binary or large file: ${stat.size} bytes]\n`, additions: 1 };
    }
    const content = fs.readFileSync(abs, "utf8");
    const lines = content.split("\n");
    const body = lines.map((l) => `+${l}`).join("\n");
    return {
      patch: `diff --git a/${relPath} b/${relPath}\nnew file mode 100644\n--- /dev/null\n+++ b/${relPath}\n@@ -0,0 +1,${lines.length} @@\n${body}\n`,
      additions: lines.length,
    };
  } catch {
    return { patch: "", additions: 0 };
  }
}

async function getStatusAndDiffs(cwd) {
  // Porcelain paths are root-relative. Request the same from diff so all
  // queries can start together, including when cwd is a nested directory.
  const [info, statusRes, unstagedStatsRes, stagedStatsRes] = await Promise.all([
    getRepoInfo(cwd),
    runGit(cwd, ["status", "--porcelain=v1", "-z", "-uall"]).catch(err => err),
    runGit(cwd, ["diff", "--numstat", "--no-relative", "-z"]).catch(() => ({ stdout: "" })),
    runGit(cwd, ["diff", "--cached", "--numstat", "--no-relative", "-z"]).catch(() => ({ stdout: "" })),
  ]);
  if (!info.isGitRepo) {
    return { ...info, files: [], totalAdditions: 0, totalDeletions: 0 };
  }
  if (statusRes instanceof Error) throw statusRes;

  const unstagedStats = parseNumstat(unstagedStatsRes.stdout);
  const stagedStats = parseNumstat(stagedStatsRes.stdout);

  const files = [];
  const entries = statusRes.stdout.split("\0");
  for (let i = 0; i < entries.length; i++) {
    const rawLine = entries[i];
    if (!rawLine || rawLine.length < 4) continue;
    const x = rawLine[0];
    const y = rawLine[1];
    const filePath = rawLine.slice(3);
    // Porcelain -z places the source name after the destination.
    if (/[RC]/.test(x + y)) i++;

    const isUntracked = x === "?" && y === "?";
    const staged = !isUntracked && x !== " ";
    const unstaged = isUntracked || y !== " ";

    let status = "modified";
    if (isUntracked) status = "untracked";
    else if (x === "A" || y === "A") status = "added";
    else if (x === "D" || y === "D") status = "deleted";
    else if (x === "R" || y === "R") status = "renamed";

    const stA = stagedStats.get(filePath) || { additions: 0, deletions: 0 };
    const stU = unstagedStats.get(filePath) || { additions: 0, deletions: 0 };

    files.push({
      path: filePath,
      status,
      staged,
      unstaged,
      untracked: isUntracked,
      additions: stA.additions + stU.additions,
      deletions: stA.deletions + stU.deletions,
    });
  }

  // Bound file descriptors and memory when a generated directory is untracked.
  const pending = files.filter(f => f.untracked);
  const batchSize = 16;
  for (let i = 0; i < pending.length; i += batchSize) {
    await Promise.all(pending.slice(i, i + batchSize).map(async f => {
      f.additions = await countUntrackedLines(info.root, f.path);
    }));
  }

  let totalAdditions = 0;
  let totalDeletions = 0;
  for (const f of files) {
    totalAdditions += f.additions;
    totalDeletions += f.deletions;
  }

  return {
    ...info,
    files,
    totalAdditions,
    totalDeletions,
  };
}

async function getFileDiff(cwd, filePath, options = {}) {
  const info = await getRepoInfo(cwd);
  if (!info.isGitRepo) return { patch: "" };
  const root = info.root;

  if (options.untracked) {
    return { patch: buildUntrackedPatch(root, filePath).patch };
  }

  const args = options.staged
    ? ["diff", "--cached", "--", filePath]
    : ["diff", "HEAD", "--", filePath];

  try {
    const res = await runGit(root, args);
    if (res.stdout.trim()) return { patch: res.stdout };
    // Fallback for newly staged or empty HEAD repos
    const fallback = await runGit(root, ["diff", "--cached", "--", filePath]).catch(() => ({ stdout: "" }));
    if (fallback.stdout.trim()) return { patch: fallback.stdout };
    const unstaged = await runGit(root, ["diff", "--", filePath]).catch(() => ({ stdout: "" }));
    return { patch: unstaged.stdout };
  } catch {
    const unstaged = await runGit(root, ["diff", "--", filePath]).catch(() => ({ stdout: "" }));
    return { patch: unstaged.stdout };
  }
}

async function stageFiles(cwd, paths) {
  const info = await getRepoInfo(cwd);
  const args = paths && paths.length > 0 ? ["add", "--", ...paths] : ["add", "-A"];
  await runGit(info.root, args);
  return getStatusAndDiffs(info.root);
}

async function unstageFiles(cwd, paths) {
  const info = await getRepoInfo(cwd);
  const args = paths && paths.length > 0 ? ["reset", "HEAD", "--", ...paths] : ["reset", "HEAD"];
  await runGit(info.root, args);
  return getStatusAndDiffs(info.root);
}

async function discardFile(cwd, filePath, untracked) {
  const info = await getRepoInfo(cwd);
  if (untracked) {
    const target = path.join(info.root, filePath);
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  } else {
    await runGit(info.root, ["checkout", "--", filePath]).catch(async () => {
      await runGit(info.root, ["restore", "--staged", "--worktree", "--", filePath]);
    });
  }
  return getStatusAndDiffs(info.root);
}

async function commitChanges(cwd, message) {
  const info = await getRepoInfo(cwd);
  const res = await runGit(info.root, ["commit", "-m", message]);
  return { output: res.stdout.trim(), status: await getStatusAndDiffs(info.root) };
}

async function listBranches(cwd) {
  const info = await getRepoInfo(cwd);
  if (!info.isGitRepo) return { current: "", branches: [] };
  const res = await runGit(info.root, [
    "branch",
    "--format=%(HEAD)|%(refname:short)|%(objectname:short)",
  ]);
  const branches = [];
  let current = info.branch;
  for (const line of res.stdout.split("\n")) {
    if (!line.trim()) continue;
    const [head, name, sha] = line.split("|");
    if (head === "*") current = name;
    branches.push({ name, sha, current: head === "*" });
  }
  return { current, branches };
}

async function checkoutBranch(cwd, branch, create = false) {
  const info = await getRepoInfo(cwd);
  const args = create ? ["checkout", "-b", branch] : ["checkout", branch];
  await runGit(info.root, args);
  return listBranches(info.root);
}

async function listWorktrees(cwd) {
  const res = await runGit(cwd, ["worktree", "list", "--porcelain"]).catch(async err => {
    if (!(await getRepoInfo(cwd)).isGitRepo) return { stdout: "" };
    throw err;
  });
  const worktrees = [];
  let current = null;
  for (const line of res.stdout.split("\n")) {
    if (line.startsWith("worktree ")) {
      if (current) worktrees.push(current);
      current = { path: line.slice(9).trim(), branch: "", head: "", bare: false };
    } else if (line.startsWith("HEAD ") && current) {
      current.head = line.slice(5).trim().slice(0, 8);
    } else if (line.startsWith("branch ") && current) {
      current.branch = line.slice(7).trim().replace(/^refs\/heads\//, "");
    } else if (line === "bare" && current) {
      current.bare = true;
    }
  }
  if (current) worktrees.push(current);
  // Git lists the main worktree first, even when invoked inside a linked tree.
  // A bare store has no working directory of its own.
  let mainRoot = worktrees[0]?.path;
  if (worktrees[0]?.bare) {
    const info = await getRepoInfo(cwd);
    if (!info.isGitRepo) return [];
    mainRoot = info.mainRoot;
  }
  return worktrees.map((w) => ({
    ...w,
    isMain: path.resolve(w.path) === path.resolve(mainRoot),
  }));
}

async function createWorktree(cwd, name) {
  const info = await getRepoInfo(cwd);
  if (!info.isGitRepo) {
    throw new Error("Current project is not a Git repository");
  }
  const repoName = path.basename(info.mainRoot);
  const safeName = (name || `wt-${Date.now().toString(36)}`)
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/^-+|-+$/g, "") || `wt-${Date.now().toString(36)}`;
  const wtBase = path.join(os.homedir(), ".stark", "worktrees", repoName);
  fs.mkdirSync(wtBase, { recursive: true });
  const wtPath = path.join(wtBase, safeName);
  const branchName = `stark/${safeName}`;

  await runGit(info.mainRoot, ["worktree", "add", "-b", branchName, wtPath, "HEAD"]);
  return {
    path: wtPath,
    branch: branchName,
    mainRoot: info.mainRoot,
  };
}

async function removeWorktree(cwd, worktreePath) {
  const info = await getRepoInfo(cwd);
  await runGit(info.mainRoot, ["worktree", "remove", "--force", worktreePath]);
  return listWorktrees(info.mainRoot);
}

module.exports = {
  getBranchName,
  getRepoInfo,
  getStatusAndDiffs,
  getFileDiff,
  stageFiles,
  unstageFiles,
  discardFile,
  commitChanges,
  listBranches,
  checkoutBranch,
  listWorktrees,
  createWorktree,
  removeWorktree,
};
