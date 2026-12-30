const test = require("node:test");
const assert = require("node:assert/strict");
const cp = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

function fixture(t) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "stark-git-refresh-"));
  const root = path.join(parent, "main project");
  const child = path.join(root, "nested");
  fs.mkdirSync(child, { recursive: true });
  const inherited = Object.entries(process.env).filter(([key]) => /^GIT_/i.test(key));
  for (const [key] of inherited) delete process.env[key];
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  process.env.GIT_CONFIG_GLOBAL = path.join(parent, "empty-config");
  const file = require.resolve("../electron/git-service.cjs");
  t.after(() => {
    delete process.env.GIT_CONFIG_NOSYSTEM;
    delete process.env.GIT_CONFIG_GLOBAL;
    for (const [key, value] of inherited) process.env[key] = value;
    delete require.cache[file];
    fs.rmSync(parent, { recursive: true, force: true });
  });
  const git = (args, input = "") => cp.execFileSync("git", args, {
    cwd: root, input, encoding: "utf8", windowsHide: true,
  }).trim();
  const init = () => git(["init", "--quiet", "--template=", "-b", "perf/test"]);
  const seed = () => {
    const tree = git(["write-tree"]);
    const actor = "Fixture <fixture@example.invalid> 1700000000 +0000";
    const head = git(["hash-object", "-w", "-t", "commit", "--stdin"],
      "tree " + tree + "\nauthor " + actor + "\ncommitter " + actor + "\n\nfixture\n");
    git(["update-ref", "HEAD", head]);
    return head;
  };
  const exec = t.mock.method(cp, "execFile");
  delete require.cache[file];
  return { root, child, parent, git, init, seed, exec, service: require(file) };
}

test("refresh discovers nested main and linked worktrees without duplicate metadata queries", async t => {
  const { root, child, parent, git, init, seed, exec, service } = fixture(t);
  init();
  const head = seed();
  const linked = path.join(parent, "linked project");
  git(["worktree", "add", "--quiet", "--detach", linked, "HEAD"]);
  for (const cwd of [child, linked]) {
    exec.mock.resetCalls();
    const [status, trees] = await Promise.all([service.getStatusAndDiffs(cwd), service.listWorktrees(cwd)]);
    assert.equal(path.resolve(status.root), cwd === child ? root : linked);
    assert.equal(status.mainRoot, root);
    assert.equal(status.isWorktree, cwd === linked);
    assert.equal(status.branch, cwd === child ? "perf/test" : "HEAD");
    assert.equal(status.commit, git(["rev-parse", "--short", "HEAD"]));
    assert.deepEqual(trees.map(w => [path.resolve(w.path), w.isMain, w.branch, w.head]), [
      [root, true, "perf/test", head.slice(0, 8)], [linked, false, "", head.slice(0, 8)],
    ]);
    assert.ok(exec.mock.callCount() <= 6, "expected at most six Git processes for a refresh");
  }
});

test("non-repository and unborn repositories keep their distinct status and worktree results", async t => {
  const { child, root, init, service } = fixture(t);
  assert.equal((await service.getRepoInfo(child)).isGitRepo, false);
  assert.deepEqual(await service.listWorktrees(child), []);
  init();
  const status = await service.getStatusAndDiffs(child);
  assert.equal(status.isGitRepo, true);
  assert.equal(status.branch, "HEAD");
  assert.equal(status.commit, "");
  assert.equal(status.mainRoot, root);
  const trees = await service.listWorktrees(child);
  assert.equal(trees.length, 1);
  assert.equal(trees[0].isMain, true);
  assert.equal(trees[0].branch, "perf/test");
});

test("the bare store itself has no project worktree", async t => {
  const { root, git, service } = fixture(t);
  git(["init", "--quiet", "--bare", "--template="]);
  assert.equal((await service.getRepoInfo(root)).isGitRepo, false);
  assert.deepEqual(await service.listWorktrees(root), []);
});
