const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

function runGit(cwd, args, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      { cwd, windowsHide: true, maxBuffer: 20 * 1024 * 1024, timeout: timeoutMs },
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

async function inspectUntracked(root, relPath, preview = false) {
  const result = { patch: "", additions: 0 };
  try {
    const abs = path.join(root, relPath);
    const stat = await fs.promises.stat(abs);
    if (!stat.isFile()) return result;
    if (stat.size > UNTRACKED_LIMIT) {
      result.additions = 1;
      if (preview) result.patch = `--- /dev/null\n+++ b/${relPath}\n@@ -0,0 +1,1 @@\n+[Binary or large file: ${stat.size} bytes]\n`;
      return result;
    }
    const text = await fs.promises.readFile(abs, "utf8");
    // Count LF delimiters with native string search. Include the last row
    // even when it is empty, matching the patch renderer's split("\n").
    let count = 1;
    for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) count++;
    result.additions = count;
    if (preview) {
      const body = "+" + text.replaceAll("\n", "\n+");
      result.patch = `diff --git a/${relPath} b/${relPath}\nnew file mode 100644\n--- /dev/null\n+++ b/${relPath}\n@@ -0,0 +1,${count} @@\n${body}\n`;
    }
  } catch {
    // The file may have been removed since Git enumerated it.
  }
  return result;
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
      f.additions = (await inspectUntracked(info.root, f.path)).additions;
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
  if (!filePath) return { patch: "" };
  if (options.untracked) {
    const root = await runGit(cwd, ["rev-parse", "--show-toplevel"]).catch(() => null);
    if (!root) return { patch: "" };
    const { patch } = await inspectUntracked(root.stdout.trimEnd(), filePath, true);
    return { patch };
  }

  // Status paths are root-relative and literal, even from a nested cwd.
  // A path like note[1].txt must not match the unrelated note1.txt.
  const target = ":(top,literal)" + filePath;
  // HEAD is absent in an unborn repository. Try the index before falling
  // back to worktree-only changes, and never query the index twice.
  const modes = options.staged ? [["--cached"], []] : [["HEAD"], ["--cached"], []];
  for (const mode of modes) {
    const result = await runGit(cwd, ["diff", "--no-relative", ...mode, "--", target]).catch(() => null);
    if (result?.stdout.trim()) return { patch: result.stdout };
  }
  return { patch: "" };
}

function runGitForPaths(root, args, paths) {
  // A single selection is a filename from the drawer, not a Git wildcard.
  // Keep the existing pathspec behavior for explicit batches.
  const prefix = paths.length === 1 ? ["--literal-pathspecs"] : [];
  return runGit(root, [...prefix, ...args, "--", ...paths]);
}

async function stageFiles(cwd, paths) {
  const info = await getRepoInfo(cwd);
  if (paths?.length) await runGitForPaths(info.root, ["add"], paths);
  else await runGit(info.root, ["add", "-A"]);
  return getStatusAndDiffs(info.root);
}

async function unstageFiles(cwd, paths) {
  const info = await getRepoInfo(cwd);
  // Without a first commit, Git defaults to the empty tree. Naming HEAD
  // explicitly can instead be interpreted as an unknown revision or path.
  const args = info.commit ? ["reset", "HEAD"] : ["reset"];
  if (paths?.length) await runGitForPaths(info.root, args, paths);
  else await runGit(info.root, args);
  return getStatusAndDiffs(info.root);
}

async function discardFile(cwd, filePath, untracked) {
  const info = await getRepoInfo(cwd);
  if (untracked) {
    // The drawer may predate an add, branch switch or file replacement.
    // Discard only the exact untracked item, never a directory tree.
    if (info.isGitRepo && filePath && !filePath.endsWith("/")) {
      const { stdout } = await runGitForPaths(info.root,
        ["ls-files", "--others", "--exclude-standard", "-z"], [filePath]);
      if (stdout === filePath + "\0") {
        try {
          await fs.promises.unlink(path.join(info.root, filePath));
        } catch (err) {
          if (err.code !== "ENOENT") throw err;
        }
      }
    }
  } else {
    await runGitForPaths(info.root, ["checkout"], [filePath]).catch(async () => {
      await runGitForPaths(info.root, ["restore", "--staged", "--worktree"], [filePath]);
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
  // "checkout name" can overwrite an edited file named "name" if a
  // selected branch has disappeared since the menu was populated.
  const args = create ? ["switch", "-c", branch] : ["switch", "--", branch];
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
