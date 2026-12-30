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
    assert.equal(path.dirname(parent), path.resolve(os.tmpdir()));
    assert.match(path.basename(parent), /^stark-git-refresh-[\w-]+$/);
    fs.rmSync(parent, { recursive: true, force: true, maxRetries: 5 });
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

test("new projects can unstage individual files and all files before the first commit", async t => {
  const { root, child, init, service } = fixture(t);
  init();
  const name = "草稿 [1].txt";
  const draft = path.join(root, name);
  fs.writeFileSync(draft, "初稿\n");
  fs.writeFileSync(path.join(root, "other.txt"), "other\n");
  await service.stageFiles(child);
  fs.writeFileSync(draft, "新稿\n");
  const one = await service.unstageFiles(child, [name]);
  assert.deepEqual(one.files.filter(f => f.staged).map(f => f.path), ["other.txt"]);
  assert.ok(one.files.find(f => f.path === name)?.untracked);
  const all = await service.unstageFiles(child);
  assert.equal(all.files.length, 2);
  assert.ok(all.files.every(f => f.untracked));
  assert.equal(fs.readFileSync(draft, "utf8"), "新稿\n");
});

test("a stale branch selection never restores a same-named file over local edits", async t => {
  const { root, child, git, init, seed, service } = fixture(t);
  init();
  const name = "发布";
  const file = path.join(root, name);
  fs.writeFileSync(file, "original\n");
  git(["add", "-A"]);
  seed();
  fs.writeFileSync(file, "keep edits\n");
  await assert.rejects(service.checkoutBranch(child, name));
  assert.equal(fs.readFileSync(file, "utf8"), "keep edits\n");
  assert.equal((await service.listBranches(child)).current, "perf/test");
});

test("untracked discard refreshes stale entries without deleting tracked files or replacement folders", async t => {
  const { root, child, git, init, seed, service } = fixture(t);
  init();
  seed();
  const name = "临时 [1].txt";
  const file = path.join(root, name);
  fs.writeFileSync(file, "draft\n");
  const entry = (await service.getStatusAndDiffs(child)).files[0];
  assert.ok(entry.untracked);
  git(["add", "-A"]);
  fs.writeFileSync(file, "keep unstaged edits\n");
  const status = await service.discardFile(child, entry.path, entry.untracked);
  assert.equal(fs.readFileSync(file, "utf8"), "keep unstaged edits\n");
  assert.ok(status.files[0].staged && status.files[0].unstaged);
  const folder = path.join(root, "replacement");
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, "new.txt"), "keep\n");
  await service.discardFile(child, "replacement", true);
  assert.equal(fs.readFileSync(path.join(folder, "new.txt"), "utf8"), "keep\n");
  fs.writeFileSync(path.join(folder, "new[1].txt"), "discard\n");
  await service.discardFile(child, "replacement/new[1].txt", true);
  assert.equal(fs.existsSync(path.join(folder, "new[1].txt")), false);
  assert.equal(fs.readFileSync(path.join(folder, "new.txt"), "utf8"), "keep\n");
});

test("Chinese linked worktrees retain local paths, staged and unstaged edits, and branch switches", async t => {
  const { root, parent, git, init, seed, service } = fixture(t);
  init();
  const name = "目录 空格/说明 [1].md";
  fs.mkdirSync(path.join(root, "目录 空格"));
  fs.writeFileSync(path.join(root, name), "初稿\n");
  git(["add", "-A"]);
  seed();
  const linked = path.join(parent, "中文 工作树 [2]");
  git(["worktree", "add", "--quiet", "-b", "文档/联调", linked, "HEAD"]);
  const cwd = path.join(linked, "目录 空格");
  const trees = await service.listWorktrees(cwd);
  assert.equal(path.resolve(trees[1].path), linked);
  assert.equal(trees[1].branch, "文档/联调");
  assert.equal((await service.checkoutBranch(cwd, "文档/测试", true)).current, "文档/测试");
  fs.writeFileSync(path.join(linked, name), "第二稿\n");
  await service.stageFiles(cwd, [name]);
  fs.writeFileSync(path.join(linked, name), "第三稿\n");
  assert.match((await service.getFileDiff(cwd, name, { staged: true })).patch, /\+第二稿/);
  assert.match((await service.getFileDiff(cwd, name)).patch, /\+第三稿/);
  assert.equal((await service.checkoutBranch(cwd, "文档/联调")).current, "文档/联调");
  assert.equal(fs.readFileSync(path.join(linked, name), "utf8").trim(), "第三稿");
  assert.equal(fs.readFileSync(path.join(root, name), "utf8").trim(), "初稿");
});
