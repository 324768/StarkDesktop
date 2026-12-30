const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { getBranchName, getStatusAndDiffs } = require("../electron/git-service.cjs");

test("branch labels match full Git status for normal, unborn, detached and non-repo projects", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stark-git-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (args, input = "") => execFileSync("git", args, {
    cwd: root, input, encoding: "utf8", windowsHide: true,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(root, "no-config") },
  }).trim();
  const check = async (cwd, expected) => {
    assert.equal(await getBranchName(cwd), expected);
    assert.equal((await getStatusAndDiffs(cwd)).branch, expected);
  };
  await check(root, "");
  git(["init", "--quiet", "--template=", "-b", "feature/test"]);
  await check(root, "HEAD");

  // Create an isolated fixture ref without user identity, signing or hooks.
  const tree = git(["mktree"]);
  const actor = "Fixture <fixture@example.invalid> 1700000000 +0000";
  const head = git(["hash-object", "-w", "-t", "commit", "--stdin"],
    "tree " + tree + "\nauthor " + actor + "\ncommitter " + actor + "\n\nfixture\n");
  git(["update-ref", "HEAD", head]);
  const child = path.join(root, "nested project");
  fs.mkdirSync(child);
  fs.writeFileSync(path.join(child, "untracked.txt"), "dirty");
  await check(child, "feature/test");
  git(["update-ref", "--no-deref", "HEAD", head]);
  await check(child, "HEAD");
});

test("a branch label needs just one revision query and no worktree content", async t => {
  const child = require("node:child_process");
  const exec = t.mock.method(child, "execFile", (cmd, args, options, cb) => cb(null, "/project\nmain\n", ""));
  const file = require.resolve("../electron/git-service.cjs");
  delete require.cache[file];
  const service = require(file);
  t.after(() => { delete require.cache[file]; });
  const read = t.mock.method(fs, "readFileSync", () => assert.fail("unexpected file read"));
  assert.equal(await service.getBranchName("/project"), "main");
  assert.equal(read.mock.callCount(), 0);
  assert.equal(exec.mock.callCount(), 1);
  const [cmd, args, options] = exec.mock.calls[0].arguments;
  assert.equal(cmd, "git");
  assert.equal(args[0], "rev-parse");
  assert.equal(options.cwd, "/project");
});
