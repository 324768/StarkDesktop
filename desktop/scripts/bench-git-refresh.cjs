// G1: reproduce the active-project refresh followed by DiffDrawer's first selection.
// Run with node desktop/scripts/bench-git-refresh.cjs. No network or user project needed.
const assert = require("node:assert/strict");
const cp = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { monitorEventLoopDelay } = require("node:perf_hooks");
const { setTimeout: wait } = require("node:timers/promises");

const tracked = 24, untracked = 256, lines = 1024;
const body = "A synthetic source line for the untracked file".padEnd(63, " ") + "\n";
const names = Array.from({ length: tracked }, (_, i) => "tracked/" + String(i).padStart(2, "0") + ".txt");
const warmups = 2, samples = 9;

function prepare(root) {
  // Exclude any inherited worktree, index, templates, hooks or provider configuration.
  for (const key of Object.keys(process.env)) if (/^GIT_/i.test(key)) delete process.env[key];
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  process.env.GIT_CONFIG_GLOBAL = path.join(root, "empty-config");
  const git = (args, input = "") => cp.execFileSync("git", args, {
    cwd: root, input, encoding: "utf8", windowsHide: true,
  }).trim();
  git(["init", "--quiet", "--template=", "-b", "benchmark"]);
  const cwd = path.join(root, "nested project");
  fs.mkdirSync(cwd);
  fs.mkdirSync(path.join(root, "tracked"));
  const write = (name, text) => fs.writeFileSync(path.join(root, name), text);
  for (const name of names) write(name, "original\n");
  git(["add", "--", "tracked"]);
  const actor = "Fixture <fixture@example.invalid> 1700000000 +0000";
  const tree = git(["write-tree"]);
  const head = git(["hash-object", "-w", "-t", "commit", "--stdin"],
    "tree " + tree + "\nauthor " + actor + "\ncommitter " + actor + "\n\nfixture\n");
  git(["update-ref", "HEAD", head]);
  for (const name of names) write(name, "updated " + name + "\n");
  git(["add", "--", ...names.filter((_, i) => i % 2)]);
  const text = body.repeat(lines);
  for (let i = 0; i < untracked; i++) write("new-" + i + ".txt", text);
  return { cwd, expectedPatch: git(["diff", "HEAD", "--", names[0]]), git: git(["--version"]) };
}

function median(values) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

async function benchmark(root) {
  const { cwd, expectedPatch, git } = prepare(root);
  let spawns = 0;
  const exec = cp.execFile;
  cp.execFile = (...args) => {
    if (args[0] === "git") spawns++;
    return exec(...args);
  };
  const service = require("../electron/git-service.cjs");
  const loop = monitorEventLoopDelay({ resolution: 1 });
  loop.enable();
  const results = [];
  try {
    for (let i = 0; i < warmups + samples; i++) {
      await wait(10);
      loop.reset();
      spawns = 0;
      const start = performance.now();
      const [status, worktrees] = await Promise.all([
        service.getStatusAndDiffs(cwd), service.listWorktrees(cwd),
      ]);
      const refreshed = performance.now();
      const refreshGit = spawns;
      const first = status.files[0];
      const { patch } = await service.getFileDiff(cwd, first.path, {
        staged: first.staged && !first.unstaged, untracked: first.untracked,
      });
      const end = performance.now();
      const totalGit = spawns;
      await wait(10);
      const maxLagMs = loop.max / 1e6;

      assert.equal(status.branch, "benchmark");
      assert.equal(worktrees.length, 1);
      assert.equal(worktrees[0].isMain, true);
      assert.equal(worktrees[0].branch, "benchmark");
      assert.equal(status.files.length, tracked + untracked);
      assert.equal(status.totalAdditions, tracked + untracked * (lines + 1));
      assert.equal(status.totalDeletions, tracked);
      for (const [index, entry] of status.files.entries()) {
        if (index < tracked) {
          assert.equal(entry.path, names[index]);
          assert.equal(entry.staged, Boolean(index % 2));
          assert.equal(entry.unstaged, !entry.staged);
          assert.equal(entry.additions, 1);
          assert.equal(entry.deletions, 1);
        } else {
          assert.equal(entry.untracked, true);
          assert.equal(entry.additions, lines + 1); // Existing split("\n") behavior.
        }
      }
      assert.ok(expectedPatch);
      assert.equal(patch.trim(), expectedPatch);
      if (i >= warmups) results.push({
        refreshMs: refreshed - start, firstDiffMs: end - refreshed, totalMs: end - start, maxLagMs,
        refreshGit, firstDiffGit: totalGit - refreshGit, totalGit,
      });
    }
    // On-demand untracked patches must remain available even if refresh skips building them.
    const preview = await service.getFileDiff(cwd, "new-0.txt", { untracked: true });
    assert.ok(preview.patch.endsWith(("+" + body).repeat(lines) + "+\n"));
  } finally {
    loop.disable();
    cp.execFile = exec;
  }
  const medians = {};
  for (const key of Object.keys(results[0])) {
    medians[key] = +median(results.map(row => row[key])).toFixed(2);
  }
  console.log(JSON.stringify({
    scenario: "G1", node: process.version, git, platform: process.platform, warmups, samples,
    tracked, untracked, bytesPerUntracked: lines * Buffer.byteLength(body), medians,
    totalsMs: results.map(row => +row.totalMs.toFixed(2)),
  }, null, 2));
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "stark-g1-"));
benchmark(root).finally(() => fs.rmSync(root, { recursive: true, force: true }));
