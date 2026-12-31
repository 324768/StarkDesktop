"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { assetNames, manifest, sign } = require("./engine-manifest.cjs");
const { verifyManifest } = require("../../desktop/electron/engine-team.cjs");

function temp(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "stark-ci-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  return folder;
}

// These fixtures have no credentials and permit file transport only.
function fixture(t) {
  const dir = temp(t);
  const repo = path.join(dir, "stark");
  const remote = path.join(dir, "origin");
  const upstream = path.join(dir, "grok");
  const output = path.join(dir, "outputs");
  fs.writeFileSync(path.join(dir, "gh"), '#!/bin/sh\nif test "$1" = api; then echo "$MOCK_REVIEW"; exit; fi\ntest "$1 $2" = "pr list" || exit 1\necho "$MOCK_PR"\n', { mode: 0o700 });
  const env = {
    PATH: dir + path.delimiter + process.env.PATH, GIT_ALLOW_PROTOCOL: "file",
    GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1",
    GITHUB_REPOSITORY: "fixture/stark", GITHUB_OUTPUT: output,
    GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "ci@example.invalid",
    GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "ci@example.invalid",
  };
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  function commit(cwd, file, content) {
    const name = path.join(cwd, file);
    fs.mkdirSync(path.dirname(name), { recursive: true });
    fs.writeFileSync(name, content);
    git(cwd, "add", file);
    git(cwd, "commit", "-qm", "fixture");
    return git(cwd, "rev-parse", "HEAD");
  }
  git(dir, "init", "-q", "-b", "main", upstream);
  commit(upstream, "SOURCE_REV", "f".repeat(40));
  commit(upstream, "Cargo.toml", "[workspace]");
  commit(upstream, "README.md", "official");
  const first = commit(upstream, "crates/engine", "base");
  git(dir, "clone", "--bare", "-q", upstream, remote);
  git(dir, "clone", "-q", remote, repo);
  git(repo, "switch", "-qc", "dev");
  git(repo, "config", "url." + upstream + ".insteadOf", "https://github.com/xai-org/grok-build.git");
  fs.mkdirSync(path.join(repo, "engines/grok"), { recursive: true });
  git(repo, "mv", "Cargo.toml", "SOURCE_REV", "crates", "engines/grok/");
  git(repo, "update-index", "--add", "--cacheinfo", "160000," + "a".repeat(40) + ",engines/codex");
  fs.mkdirSync(path.join(repo, "engines/codex"));
  commit(repo, "README.md", "Stark");
  commit(repo, "engines/grok/crates/custom", "Stark customizations");
  const base = commit(repo, "desktop/stark", "custom");
  const push = () => {
    git(repo, "push", "-q", "origin", "dev");
    env.GITHUB_SHA = git(repo, "rev-parse", "HEAD");
  };
  push();
  function run(mode = "sync") {
    fs.writeFileSync(output, "");
    execFileSync(process.execPath, [path.join(__dirname, "engine-source.cjs"), mode],
      { cwd: repo, env, encoding: "utf8", stdio: "pipe" });
    return Object.fromEntries(fs.readFileSync(output, "utf8").split("\n").filter(Boolean).map(v => v.split("=")));
  }
  return { env, git, commit, repo, remote, upstream, base, first, run, push };
}

test("sync keeps both histories, retries safely and reports the actual integrated revision", t => {
  const f = fixture(t);
  assert.deepEqual(f.run(), {});
  f.commit(f.upstream, "README.md", "updated official");
  f.commit(f.upstream, "SOURCE_REV", "d".repeat(40));
  const tip = f.commit(f.upstream, "crates/engine", "v2");
  assert.deepEqual(f.run("release"), { upstream: f.first });
  const plan = f.run();
  assert.equal(plan.upstream, tip);
  assert.equal(plan.branch, "sync/grok-build-" + tip);
  assert.equal(f.git(f.remote, "rev-parse", "dev"), f.base);
  assert.equal(f.git(f.remote, "rev-parse", plan.branch), plan.candidate);
  assert.equal(f.git(f.remote, "show", "-s", "--format=%P", plan.candidate), [f.base, tip].join(" "));
  assert.equal(f.git(f.remote, "show", plan.candidate + ":engines/grok/crates/engine"), "v2");
  assert.equal(f.git(f.remote, "show", plan.candidate + ":desktop/stark"), "custom");
  assert.equal(f.git(f.remote, "show", plan.candidate + ":README.md"), "Stark");
  assert.equal(f.git(f.remote, "show", plan.candidate + ":engines/grok/crates/custom"), "Stark customizations");
  assert.equal(f.git(f.remote, "rev-parse", plan.candidate + ":engines/codex"), "a".repeat(40));
  assert.equal(f.git(f.remote, "diff", "--name-only", f.base, plan.candidate), "engines/grok/SOURCE_REV\nengines/grok/crates/engine");
  assert.deepEqual(f.run(), plan);
  f.env.MOCK_PR = "fixture-pr";
  assert.deepEqual(f.run(), {});
  delete f.env.MOCK_PR;
  f.env.MOCK_REVIEW = "fixture-issue";
  assert.deepEqual(f.run(), {});
  delete f.env.MOCK_REVIEW;
  f.git(f.repo, "merge", "--no-ff", "-q", "-m", "reviewed", plan.candidate);
  f.push();
  assert.deepEqual(f.run("release"), { upstream: tip });
  assert.deepEqual(f.run(), {});
  const next = f.commit(f.upstream, "crates/new-file", "more");
  const again = f.run();
  assert.equal(again.upstream, next);
  assert.equal(f.git(f.remote, "show", again.candidate + ":engines/grok/crates/new-file"), "more");
  assert.equal(f.git(f.remote, "show", again.candidate + ":engines/grok/crates/engine"), "v2");
  assert.equal(f.git(f.remote, "merge-base", again.candidate, next), next);
});

test("conflicts and changes to workflow code never reach the sync branch", t => {
  const f = fixture(t);
  f.env.GITHUB_SHA = f.commit(f.repo, "engines/grok/crates/engine", "custom");
  assert.throws(() => f.run(), /dev moved/);
  f.push();
  f.commit(f.upstream, "crates/engine", "different");
  assert.throws(() => f.run(), /merge conflict/);
  f.commit(f.upstream, ".github/workflows/other.yml", "untrusted");
  assert.throws(() => f.run(), /review workflow changes/);
  assert.equal(f.git(f.remote, "for-each-ref", "--format=%(refname)", "refs/heads/sync"), "");
  assert.equal(f.git(f.repo, "status", "--porcelain"), "");
});

test("sync rejects unknown repository layouts and malformed upstream markers", t => {
  const f = fixture(t);
  f.commit(f.upstream, "SOURCE_REV", "invalid");
  assert.throws(() => f.run(), /历史或源码树无效/);
  f.commit(f.upstream, "SOURCE_REV", "1".repeat(40));
  f.commit(f.upstream, "desktop/stark", "unrelated");
  assert.throws(() => f.run(), /目录结构已变化/);
  assert.equal(f.git(f.remote, "for-each-ref", "--format=%(refname)", "refs/heads/sync"), "");
});

test("release refuses an upstream marker that was copied without merging the history", t => {
  const f = fixture(t);
  f.commit(f.repo, "engines/grok/SOURCE_REV", "1".repeat(40));
  f.push();
  assert.throws(() => f.run("release"), /SOURCE_REV and Git ancestry disagree/);
});

test("the desktop verifier accepts only intact test manifests for the correct build", t => {
  const dir = temp(t);
  for (const filename of assetNames) fs.writeFileSync(path.join(dir, filename), "fixture-" + filename);
  const upstream = "a".repeat(40), commit = "b".repeat(40);
  const bytes = manifest(dir, upstream, commit);
  const keys = crypto.generateKeyPairSync("ed25519");
  const fixtureKey = keys.privateKey.export({ type: "pkcs8", format: "pem" });
  const pub = keys.publicKey.export({ type: "spki", format: "pem" });
  const tag = "stark-engine-" + commit;
  const signature = sign(bytes, fixtureKey, pub);
  for (const name of assetNames) {
    const file = Buffer.from("fixture-" + name);
    assert.deepEqual(verifyManifest(bytes, signature, pub, tag, name), {
      upstream, commit, name, size: file.length, sha256: crypto.createHash("sha256").update(file).digest("hex"),
    });
  }
  assert.throws(() => verifyManifest(bytes.subarray(0, -1), signature, pub, tag, assetNames[0]));
  assert.throws(() => verifyManifest(bytes, signature, pub, tag + "x", assetNames[0]));
  assert.throws(() => sign(bytes, "", pub), /STARK_ENGINE_SIGNING_KEY/);
  assert.throws(() => sign(bytes, fixtureKey, crypto.generateKeyPairSync("ed25519").publicKey.export({ type: "spki", format: "pem" })), /does not match/);
  assert.throws(() => manifest(dir, upstream, "bad-id"), /full Git/);
  fs.truncateSync(path.join(dir, assetNames[1]));
  assert.throws(() => manifest(dir, upstream, commit), /invalid engine/);
});

test("when bot PR creation is disabled, notify once with a manual dev comparison link", t => {
  const dir = temp(t);
  const run = name => {
    const file = fs.readFileSync(path.join(__dirname, "../workflows", name + ".yml"), "utf8");
    const body = file.match(/^        run: \|\n((?:          .*\n)+)/m)[1].replace(/^          /gm, "");
    return execFileSync("bash", ["-eo", "pipefail", "-c", body], { env, cwd: dir, encoding: "utf8", stdio: "pipe" });
  };
  const env = {
    PATH: dir + path.delimiter + process.env.PATH,
    GITHUB_SERVER_URL: "https://github.com",
    GITHUB_REPOSITORY: "324768/StarkDesktop",
    GITHUB_OUTPUT: path.join(dir, "output"),
    GITHUB_RUN_ID: "1234",
    CANDIDATE: "a".repeat(40),
    UPSTREAM: "b".repeat(40),
    BRANCH: "sync/grok-build-" + "b".repeat(40),
    TITLE: "fixture", ISSUES: "[]",
  };
  const mock = [
    "#!/bin/sh",
    'if [ "$1 $2" = "pr create" ]; then exit 1; fi',
    'if [ "$1 $2" = "api --paginate" ]; then echo "$ISSUES"; exit; fi',
    'if [ "$1 $2" = "api --silent" ]; then echo "$*" >> requests; exit; fi',
    'if [ "$1" = api ]; then echo "$CANDIDATE"; exit; fi',
    "exit 1",
  ].join("\n");
  fs.writeFileSync(path.join(dir, "gh"), mock, { mode: 0o700 });
  const url = "https://github.com/324768/StarkDesktop/compare/dev..." + env.BRANCH + "?expand=1";
  assert.ok(run("sync-grok").includes(url));
  assert.equal(fs.readFileSync(env.GITHUB_OUTPUT, "utf8"), "manual=" + env.UPSTREAM + "\n");
  env.REVIEW = env.UPSTREAM;
  run("engine-alert");
  env.ISSUES = JSON.stringify([{ number: 42, title: "[Stark engine] Review Grok Build " + env.REVIEW, user: { login: "github-actions[bot]" } }]);
  run("engine-alert");
  const requests = fs.readFileSync(path.join(dir, "requests"), "utf8").trim().split("\n");
  assert.equal(requests.length, 2);
  assert.ok(requests[0].includes("POST repos/324768/StarkDesktop/issues"));
  assert.ok(requests[1].includes("PATCH repos/324768/StarkDesktop/issues/42"));
  assert.ok(requests.every(request => request.includes(url) && request.includes("@324768")));
  const release = fs.readFileSync(path.join(__dirname, "../workflows/release-engine.yml"), "utf8");
  assert.match(release.split("workflow_dispatch:")[0], /- desktop\/electron\/engine-signing-public\.pem/);
});

test("the CI smoke check rejects an unexpected build or incompatible ACP response", t => {
  const dir = temp(t);
  const engine = path.join(dir, "fake-engine");
  const file = path.join(__dirname, "engine-smoke.cjs");
  const script = [
    "#!/usr/bin/env node",
    'if (process.argv.slice(2).join(" ") === "version --json") {',
    '  console.log(JSON.stringify({ currentVersion: "1.0 (abcde0123456)" }));',
    '} else if (process.argv.slice(2).join(" ") === "agent --no-leader stdio") {',
    '  process.stdin.once("data", data => {',
    '    const request = JSON.parse(data);',
    '    if (request.method !== "initialize") process.exit(3);',
    '    console.log(JSON.stringify({ id: request.id, result: { protocolVersion: +process.env.ACP } }));',
    '  });',
    '} else process.exit(4);',
  ].join("\n");
  fs.writeFileSync(engine, script, { mode: 0o700 });
  const invoke = (commit, version) => execFileSync(process.execPath, [file, engine, commit], {
    env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, ACP: String(version) },
    cwd: dir, encoding: "utf8", stdio: "pipe", timeout: 10000,
  });
  const correct = "abcde0123456".padEnd(40, "0");
  assert.match(invoke(correct, 1), /Stark ACP initialized/);
  assert.throws(() => invoke("e".repeat(40), 1), /Engine commit mismatch/);
  assert.throws(() => invoke(correct, 2), /Unexpected ACP version/);
});
