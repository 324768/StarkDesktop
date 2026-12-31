const assert = require("node:assert/strict");
const cp = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { inspectLocal, buildLocal } = require("../electron/engine-local.cjs");

const OFFICIAL = "https://github.com/xai-org/grok-build.git";
const EXE = "xai-grok-pager" + (process.platform === "win32" ? ".exe" : "");
const git = (cwd, ...args) => cp.execFileSync("git", ["-c", "core.hooksPath=" + os.devNull,
  "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
  cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: os.devNull,
    GIT_CONFIG_NOSYSTEM: "1", GIT_ALLOW_PROTOCOL: "file" },
}).trim();

function commit(dir, files) {
  for (const [file, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), content);
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "Fixture commit");
  return git(dir, "rev-parse", "HEAD");
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stark local engine test "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const official = path.join(root, "official");
  const repoRoot = path.join(root, "desktop checkout");
  git(root, "init", "-q", "-b", "main", official);
  const base = commit(official, { SOURCE_REV: "1".repeat(40), runtime: "original" });
  git(root, "clone", "-q", "--no-hardlinks", official, repoRoot);
  git(repoRoot, "switch", "-qc", "dev");
  const source = commit(repoRoot, { stark: "custom" });
  const state = {
    root, repoRoot, base, source, official, builds: [],
    output: () => fs.mkdtempSync(path.join(root, "output-")),
    inspect: opts => inspectLocal({ repoRoot, ...opts }),
    build: (latest, opts) => buildLocal({ repoRoot, latest, outputDir: state.output(), ...opts }),
  };

  // Only our fixed local git repositories participate. Replace Cargo with a
  // tiny Node process that snapshots the checked-out tree, never real builds.
  const spawn = cp.spawn;
  t.mock.method(cp, "spawn", (cmd, args, opts) => {
    assert.equal(opts.shell, undefined);
    if (cmd === "git") {
      assert.ok(args.includes("core.hooksPath=" + os.devNull));
      if (args.includes("fetch") || args.includes("ls-remote")) {
        assert.ok(args.includes(OFFICIAL));
        assert.equal(args.at(-1), "refs/heads/main");
        assert.equal(opts.env.GIT_ALLOW_PROTOCOL, "https");
        args = args.map(value => value === OFFICIAL ? official : value);
      }
      return spawn(cmd, args, { ...opts, env: { ...opts.env, GIT_ALLOW_PROTOCOL: "file" } });
    }
    assert.equal(cmd, "cargo");
    assert.deepEqual(args.slice(0, 6), ["build", "--locked", "-p", "xai-grok-pager-bin", "--release", "--target-dir"]);
    assert.notEqual(opts.cwd, repoRoot);
    assert.equal(opts.env.CARGO_TARGET_DIR, undefined);
    const release = path.join(args.at(-1), "release");
    state.builds.push(opts.cwd);
    const writeBinary = `
      const fs = require("node:fs");
      const path = require("node:path");
      const read = file => fs.readFileSync(file, "utf8");
      fs.mkdirSync(process.argv[1], { recursive: true });
      fs.writeFileSync(path.join(process.argv[1], process.argv[2]), JSON.stringify({
        runtime: read("runtime"), stark: read("stark"), untracked: fs.existsSync("untracked")
      }), { mode: 0o700 });
    `;
    const child = spawn(process.execPath, ["-e", state.cargo || writeBinary, release, EXE], opts);
    state.onCompile?.();
    return child;
  });
  return state;
}

test("does not confuse SOURCE_REV or local Stark commits with new official commits", async (t) => {
  const f = fixture(t);
  assert.deepEqual(await f.inspect(), { upstream: f.base, latest: f.base, available: false });
  const result = await f.build(f.base);
  assert.equal(result.commit, f.source);
  assert.equal(result.sourceCommit, f.source);
  assert.equal(result.upstream, f.base);
  assert.equal(path.basename(result.binaryPath), EXE);
  assert.equal(fs.existsSync(f.builds[0]), false);
  const newTip = commit(f.official, { runtime: "changed" });
  git(f.repoRoot, "fetch", "-q", "origin");
  git(f.repoRoot, "merge", "-q", "--no-edit", "origin/main");
  assert.deepEqual(await f.inspect(), { upstream: newTip, latest: newTip, available: false });
  assert.deepEqual(await f.inspect({ previous: result }), { upstream: f.base, latest: newTip, available: true });
});

test("repeated isolated builds keep committed customizations and leave the working tree intact", async (t) => {
  const f = fixture(t);
  const rev = commit(f.official, { SOURCE_REV: "2".repeat(40), runtime: "second" });
  fs.writeFileSync(path.join(f.repoRoot, "runtime"), "staged");
  git(f.repoRoot, "add", "runtime");
  fs.writeFileSync(path.join(f.repoRoot, "stark"), "unsaved");
  fs.writeFileSync(path.join(f.repoRoot, "untracked"), "private");
  const snapshot = () => [git(f.repoRoot, "show-ref"), git(f.repoRoot, "status", "-sb"),
    git(f.repoRoot, "diff"), git(f.repoRoot, "diff", "--cached"),
    git(f.repoRoot, "config", "--local", "--list"), git(f.repoRoot, "stash", "list")];
  const original = snapshot();
  assert.deepEqual(await f.inspect(), { upstream: f.base, latest: rev, available: true });
  const previous = await f.build(rev);
  assert.match(previous.commit, /^[0-9a-f]{40}$/);
  assert.notEqual(previous.commit, f.source);
  assert.equal(previous.sourceCommit, f.source);
  assert.deepEqual(JSON.parse(fs.readFileSync(previous.binaryPath)), {
    runtime: "second", stark: "custom", untracked: false,
  });
  assert.deepEqual(await f.inspect({ previous }), { upstream: rev, latest: rev, available: false });
  const latest = commit(f.official, { SOURCE_REV: "3".repeat(40), runtime: "third" });
  assert.deepEqual(await f.inspect({ previous }), { upstream: rev, latest, available: true });
  const current = await f.build(latest, { previous });
  assert.equal(JSON.parse(fs.readFileSync(current.binaryPath)).runtime, "third");
  assert.deepEqual(snapshot(), original);
  assert.equal(f.builds.some(dir => fs.existsSync(dir)), false);
});

test("refuses unexpected tips, invalid IDs and rewritten upstream history before compiling", async (t) => {
  const f = fixture(t);
  const old = commit(f.official, { SOURCE_REV: "2".repeat(40), runtime: "old" });
  git(f.official, "switch", "-qc", "alternate", f.base);
  const other = commit(f.official, { SOURCE_REV: "a".repeat(40), runtime: "different" });
  git(f.official, "branch", "-m", "main", "old");
  git(f.official, "branch", "-m", "alternate", "main");
  await assert.rejects(f.build(old), /官方版本已变化/);
  await assert.rejects(f.build("--bad-argument"), /Git 提交/);
  await assert.rejects(f.build(other, { previous: { upstream: old } }), /连续历史/);
  await assert.rejects(f.build(other, { previous: { sourceCommit: old } }), /已分叉/);
  assert.deepEqual(f.builds, []);
});

test("merge conflicts never touch the user's index and never reach Cargo", async (t) => {
  const f = fixture(t);
  const source = commit(f.repoRoot, { runtime: "custom engine" });
  const latest = commit(f.official, { SOURCE_REV: "2".repeat(40), runtime: "official engine" });
  await assert.rejects(f.build(latest), /冲突/);
  assert.equal(git(f.repoRoot, "rev-parse", "HEAD"), source);
  assert.equal(git(f.repoRoot, "status", "--porcelain"), "");
  assert.deepEqual(f.builds, []);
});

test("failed and cancelled builds remove temporary source and publish nothing", async (t) => {
  const f = fixture(t);
  const outputDir = f.output();
  f.cargo = "process.exit(1)";
  await assert.rejects(f.build(f.base, { outputDir }), /编译失败/);
  const controller = new AbortController();
  f.onCompile = () => setImmediate(() => controller.abort());
  f.cargo = "setTimeout(() => {}, 60000)";
  await assert.rejects(f.build(f.base, { outputDir, signal: controller.signal }), { name: "AbortError" });
  await assert.rejects(f.inspect({ signal: controller.signal }), { name: "AbortError" });
  assert.deepEqual(fs.readdirSync(outputDir), []);
  assert.equal(f.builds.some(dir => fs.existsSync(dir)), false);
});

test("protects existing output files and rejects a source change during compilation", async (t) => {
  const f = fixture(t);
  const outputDir = f.output();
  fs.writeFileSync(path.join(outputDir, EXE), "previous engine");
  await assert.rejects(f.build(f.base, { outputDir }), /空目录/);
  assert.equal(fs.readFileSync(path.join(outputDir, EXE), "utf8"), "previous engine");
  f.onCompile = () => commit(f.repoRoot, { stark: "newer customization" });
  await assert.rejects(f.build(f.base), /构建期间/);
});

test("an older checked-out engine is distinguished from a newer source tree", async t => {
  const { findBuiltUpstream } = require("../electron/engine-local.cjs");
  const f = fixture(t);
  const next = commit(f.official, { SOURCE_REV: "2".repeat(40), runtime: "changed" });
  git(f.repoRoot, "fetch", "-q", "origin");
  git(f.repoRoot, "merge", "-q", "--no-edit", "origin/main");
  const installed = await findBuiltUpstream(f.repoRoot, "1.0.0 (" + f.source.slice(0, 12) + ")");
  assert.equal(installed, f.base);
  assert.deepEqual(await f.inspect({ upstream: installed }), { latest: next, upstream: f.base, available: true });
  assert.equal(await findBuiltUpstream(f.repoRoot, "unknown"), "");
});

test("relocated Grok merges only the official runtime and compiles from engines/grok", async t => {
  const f = fixture(t);
  // Simulate a real pre-migration official ancestor, then the move and
  // customizations on Stark, then an independent official release.
  git(f.official, "rm", "-q", "runtime");
  fs.mkdirSync(path.join(f.official, "crates"));
  const official = commit(f.official, { "crates/engine": "v1", "Cargo.toml": "[workspace]",
    "README.md": "upstream", SOURCE_REV: "2".repeat(40) });
  git(f.repoRoot, "fetch", "-q", "origin");
  git(f.repoRoot, "merge", "-q", "--no-edit", "origin/main");
  fs.mkdirSync(path.join(f.repoRoot, "engines/grok"), { recursive: true });
  git(f.repoRoot, "mv", "SOURCE_REV", "crates", "Cargo.toml", "engines/grok/");
  const moved = commit(f.repoRoot, {
    "engines/grok/crates/stark": "model routing", "README.md": "custom",
    "engines/codex-pin": "independent",
  });
  const latest = commit(f.official, { SOURCE_REV: "3".repeat(40), "crates/engine": "v2", "README.md": "changed" });
  assert.deepEqual(await f.inspect(), { upstream: official, latest, available: true });
  const { findBuiltUpstream } = require("../electron/engine-local.cjs");
  assert.equal(await findBuiltUpstream(f.repoRoot, "1.0 (" + moved.slice(0, 12) + ")"), official);
  f.cargo = `
    const fs = require("node:fs");
    const assert = require("node:assert/strict");
    assert.equal(fs.readFileSync("crates/engine", "utf8"), "v2");
    assert.equal(fs.readFileSync("crates/stark", "utf8"), "model routing");
    assert.equal(fs.readFileSync("../../README.md", "utf8"), "custom");
    assert.equal(fs.readFileSync("../codex-pin", "utf8"), "independent");
    assert.ok(!fs.existsSync("../../Cargo.toml"));
    fs.mkdirSync(process.argv[1], {recursive:true});
    fs.writeFileSync(require("node:path").join(process.argv[1],process.argv[2]), "ok");
  `;
  const result = await f.build(latest);
  assert.equal(result.sourceCommit, moved);
  assert.equal(result.upstream, latest);
  assert.ok(f.builds[0].endsWith(path.join("engines", "grok")));
  assert.equal(fs.readFileSync(path.join(f.repoRoot, "engines/grok/crates/engine"), "utf8"), "v1");
  assert.equal(git(f.repoRoot, "status", "--porcelain"), "");
  commit(f.repoRoot, { "engines/grok/crates/engine": "custom" });
  await assert.rejects(f.build(latest), /冲突/);
  assert.equal(f.builds.length, 1);
});
