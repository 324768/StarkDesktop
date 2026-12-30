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
  assert.deepEqual((await service.getStatusAndDiffs(child)).files, []);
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

test("nested refresh keeps exact names and counts for both sides of the index and renames", async t => {
  const { root, child, git, init, seed, service } = fixture(t);
  init();
  git(["config", "diff.relative", "true"]);
  const names = [" 中文 名称.txt", "second.txt"];
  if (process.platform !== "win32") names.push("line\nbreak\twith tab.txt", "name -> arrow.txt");
  const write = (name, data) => fs.writeFileSync(path.join(root, name), data);
  for (const name of names) write(name, "original\n");
  write("before.txt", "stable line\n".repeat(10));
  git(["add", "--", ...names, "before.txt"]);
  seed();
  for (const name of names) write(name, "replaced\n");
  const renamed = "重命名 文档.txt";
  git(["mv", "--", "before.txt", renamed]);
  write(renamed, "stable line\n".repeat(10) + "added\n");
  git(["add", "--", ...names, renamed]);
  for (const name of names) write(name, "replaced\nadded\n");
  const status = await service.getStatusAndDiffs(child);
  assert.equal(status.files.length, names.length + 1);
  for (const name of names) {
    assert.deepEqual(status.files.find(f => f.path === name), {
      path: name, status: "modified", staged: true, unstaged: true, untracked: false,
      additions: 2, deletions: 1,
    });
  }
  const entry = status.files.find(f => f.path === renamed);
  assert.equal(entry.status, "renamed");
  assert.equal(entry.additions, 1);
  assert.equal(status.totalAdditions, 2 * names.length + 1);
  assert.equal(status.totalDeletions, names.length);
});

test("NUL-delimited Git records preserve embedded tabs and newlines on every platform", async t => {
  // Windows cannot create these names, so supply the exact Git wire format.
  const { root, exec, service } = fixture(t);
  const name = "tabs\tand\nnewlines -> data.txt";
  exec.mock.mockImplementation((cmd, args, opts, done) => {
    let output;
    if (args[0] === "rev-parse") {
      output = args.includes("--show-toplevel") ? root + "\n.git\nabcd123\n" : "main\n";
    } else if (args[0] === "status") {
      output = "R  " + name + "\0old\nfile.txt\0 M second\0";
    } else {
      output = args.includes("--cached")
        ? "1\t2\t\0old\nfile.txt\0" + name + "\0" : "3\t4\tsecond\0";
    }
    done(null, output, "");
  });
  const status = await service.getStatusAndDiffs(root);
  assert.deepEqual(status.files.map(f => [f.path, f.additions, f.deletions]), [[name, 1, 2], ["second", 3, 4]]);
});

test("untracked counts match on-demand patches without synchronous reads or stale results", async t => {
  const { root, child, init, service } = fixture(t);
  init();
  const rows = [
    ["empty", "", 1], ["标题 草稿.txt", "第一行\r\n第二行\n", 3],
    ["partial", "one\ntwo", 2], ["bytes", Buffer.from([0xff, 10, 0x00]), 2],
    ["boundary", "\n".repeat(512 * 1024), 512 * 1024 + 1],
    ["large", "\n".repeat(512 * 1024 + 1), 1],
  ];
  for (const [name, text] of rows) fs.writeFileSync(path.join(root, name), text);
  const read = t.mock.method(fs, "readFileSync");
  const stat = t.mock.method(fs, "statSync");
  const status = await service.getStatusAndDiffs(child);
  assert.equal(read.mock.callCount(), 0);
  assert.equal(stat.mock.callCount(), 0);
  assert.equal(status.files.length, rows.length);
  for (const [name, , count] of rows) {
    const entry = status.files.find(f => f.path === name);
    assert.equal(entry.untracked, true);
    assert.equal(entry.additions, count);
    const { patch } = await service.getFileDiff(child, name, { untracked: true });
    assert.ok(patch.includes("@@ -0,0 +1," + count + " @@"));
  }
  fs.writeFileSync(path.join(root, "partial"), "changed");
  const refreshed = await service.getStatusAndDiffs(child);
  assert.equal(refreshed.files.find(f => f.path === "partial").additions, 1);
});

test("a linked worktree counts its own files from a nested directory", async t => {
  const { root, parent, git, init, seed, service } = fixture(t);
  init();
  seed();
  const linked = path.join(parent, "linked");
  git(["worktree", "add", "--quiet", "--detach", linked, "HEAD"]);
  const child = path.join(linked, "child");
  fs.mkdirSync(child);
  fs.writeFileSync(path.join(root, "same.txt"), "main\n");
  fs.writeFileSync(path.join(linked, "same.txt"), "linked\nonly\n");
  const status = await service.getStatusAndDiffs(child);
  assert.equal(status.files[0].additions, 3);
  const { patch } = await service.getFileDiff(child, "same.txt", { untracked: true });
  assert.match(patch, /\+linked\n\+only/);
});

test("tracked previews match root Git patches with one query even for literal pathspecs in nested projects", async t => {
  const { root, child, git, exec, init, seed, service } = fixture(t);
  init();
  git(["config", "diff.relative", "true"]);
  const names = ["--help.txt", " [中文] 空格.txt", "note[1].txt", "note1.txt", "nested/path.txt"];
  if (process.platform !== "win32") names.push(":leading", "line\nbreak.txt", "star*.txt");
  for (const name of names) fs.writeFileSync(path.join(root, name), "initial\n");
  git(["add", "-A"]);
  seed();
  for (const name of names) fs.writeFileSync(path.join(root, name), "changed " + name + "\n");
  git(["add", "--", "--help.txt"]);
  for (const name of names) {
    const staged = name === "--help.txt";
    const expected = git(["--literal-pathspecs", "diff", staged ? "--cached" : "HEAD", "--", name]);
    exec.mock.resetCalls();
    const { patch } = await service.getFileDiff(child, name, { staged });
    assert.ok(expected);
    assert.equal(patch.trim(), expected);
    assert.equal(exec.mock.callCount(), 1);
  }
});

test("non-repository, unborn index, renamed and detached previews keep the appropriate source", async t => {
  const { root, child, parent, git, exec, init, seed, service } = fixture(t);
  assert.equal((await service.getFileDiff(child, "file.txt")).patch, "");
  assert.equal((await service.getFileDiff(child, "file.txt", { untracked: true })).patch, "");
  init();
  fs.writeFileSync(path.join(root, "file.txt"), "staged\n");
  git(["add", "--", "file.txt"]);
  assert.match((await service.getFileDiff(child, "file.txt")).patch, /\+staged/);
  seed();
  const renamed = "新名字 [1].txt";
  git(["mv", "--", "file.txt", renamed]);
  const { patch } = await service.getFileDiff(child, renamed, { staged: true });
  assert.match(patch, /\+staged/);
  const linked = path.join(parent, "linked");
  git(["worktree", "add", "--quiet", "--detach", linked, "HEAD"]);
  fs.writeFileSync(path.join(linked, "file.txt"), "linked\n");
  exec.mock.resetCalls();
  assert.match((await service.getFileDiff(linked, "file.txt")).patch, /\+linked/);
  assert.equal(exec.mock.callCount(), 1);
});

test("single-file index and discard operations never match a neighbouring path", async t => {
  const { root, child, init, seed, git, service } = fixture(t);
  init();
  const special = ["note[1].txt"];
  if (process.platform !== "win32") special.push("*");
  const neighbour = "note1.txt";
  const paths = [...special, neighbour];
  const write = (name, text) => fs.writeFileSync(path.join(root, name), text);
  for (const name of paths) write(name, "original\n");
  git(["add", "-A"]);
  seed();
  for (const name of special) {
    write(name, "chosen\n");
    write(neighbour, "keep me\n");
    const staged = await service.stageFiles(child, [name]);
    assert.deepEqual(staged.files.filter(f => f.staged).map(f => f.path), [name]);
    await service.stageFiles(child, []);
    const undone = await service.unstageFiles(child, [name]);
    assert.deepEqual(undone.files.filter(f => f.staged).map(f => f.path), [neighbour]);
    await service.unstageFiles(child);
    const discarded = await service.discardFile(child, name, false);
    assert.deepEqual(discarded.files.map(f => f.path), [neighbour]);
    assert.equal(fs.readFileSync(path.join(root, name), "utf8"), "original\n");
    assert.equal(fs.readFileSync(path.join(root, neighbour), "utf8"), "keep me\n");
  }
});

test("a literal star stays a single-file argument even on Windows, including the restore fallback", async t => {
  const { execFile } = cp;
  const { root, exec, init, seed, service } = fixture(t);
  init();
  seed();
  // '*' cannot be created on NTFS. Capture all mutations before Git sees them.
  const mutations = [];
  exec.mock.mockImplementation((cmd, args, options, done) => {
    if (!args.some(a => ["add", "reset", "checkout", "restore"].includes(a))) {
      return execFile(cmd, args, options, done);
    }
    mutations.push(args);
    done(args.includes("checkout") ? new Error("exercise restore") : null, "", "");
  });
  await service.stageFiles(root, ["*"]);
  await service.unstageFiles(root, ["*"]);
  await service.discardFile(root, "*", false);
  await service.stageFiles(root, ["a", "b"]);
  await service.unstageFiles(root, ["a", "b"]);
  await service.stageFiles(root);
  await service.unstageFiles(root, []);
  assert.deepEqual(mutations, [
    ["--literal-pathspecs", "add", "--", "*"],
    ["--literal-pathspecs", "reset", "HEAD", "--", "*"],
    ["--literal-pathspecs", "checkout", "--", "*"],
    ["--literal-pathspecs", "restore", "--staged", "--worktree", "--", "*"],
    ["add", "--", "a", "b"], ["reset", "HEAD", "--", "a", "b"],
    ["add", "-A"], ["reset", "HEAD"],
  ]);
});
