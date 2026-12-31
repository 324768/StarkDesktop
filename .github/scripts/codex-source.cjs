"use strict";

// Codex distributes its complete native runtime as platform-specific npm aliases.
// Keep the JS launcher, every native package and the official Git submodule in lockstep.
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { sha } = require("./engine-source.cjs");
const { sign } = require("./engine-manifest.cjs");

const name = "@openai/codex";
const official = "https://github.com/openai/codex.git";
const platforms = ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64", "win32-arm64", "win32-x64"];
const supported = ["darwin-arm64", "win32-x64"];
const pkgFile = "desktop/package.json", lockFile = "desktop/package-lock.json";
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", timeout: 120000 }).trim();

function stable(v) {
  if (typeof v !== "string" || !/^(0|[1-9]\d{0,8})(\.(0|[1-9]\d{0,8})){2}$/.test(v)) {
    throw Error("Expected an exact stable Codex CLI version");
  }
  return v;
}

function compare(a, b) {
  const x = stable(a).split(".").map(Number), y = stable(b).split(".").map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function tagCommit(version, lsRemote) {
  const ref = "refs/tags/rust-v" + stable(version);
  const refs = new Map(lsRemote.split("\n").map(line => line.split("\t").reverse()));
  return sha(refs.get(ref + "^{}") || refs.get(ref));
}

function tarball(version) {
  return "https://registry.npmjs.org/@openai/codex/-/codex-" + version + ".tgz";
}

function checkDist(version, url, integrity) {
  assert.equal(url, tarball(version));
  assert.match(integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
}

function aliases(version) {
  return Object.fromEntries(platforms.map(p => [name + "-" + p, "npm:" + name + "@" + version + "-" + p]));
}

async function metadata(key) {
  const response = await fetch("https://registry.npmjs.org/@openai%2fcodex/" + key, {
    redirect: "error", signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw Error("Codex registry metadata unavailable: " + response.status);
  const pkg = await response.json();
  assert.equal(pkg.name, name);
  return pkg;
}

// Only copy validated SRI digests from npm. No dependency scripts run in a write job.
async function lookup(version) {
  const ref = "refs/tags/rust-v" + stable(version);
  const upstream = tagCommit(version, git("ls-remote", official, ref, ref + "^{}"));
  const integrities = {};
  await Promise.all(["", ...platforms].map(async platform => {
    const v = version + (platform ? "-" + platform : "");
    const item = await metadata(v);
    assert.equal(item.version, v);
    checkDist(v, item.dist.tarball, item.dist.integrity);
    assert.equal(item.license, "Apache-2.0");
    assert.deepEqual(item.engines, { node: ">=16" });
    assert.deepEqual(item.dependencies || {}, {});
    assert.deepEqual(item.scripts || {}, {});
    assert.deepEqual(item.optionalDependencies || {}, platform ? {} : aliases(version));
    if (platform) {
      const [os, cpu] = platform.split("-");
      assert.deepEqual(item.os, [os]);
      assert.deepEqual(item.cpu, [cpu]);
    } else {
      assert.deepEqual(item.bin, { codex: "bin/codex.js" });
    }
    integrities[platform] = item.dist.integrity;
  }));
  return { version, upstream, integrities };
}

function pins(pkg, lock, upstream) {
  const version = stable(pkg.optionalDependencies[name]);
  assert.equal(lock.lockfileVersion, 3);
  assert.equal(lock.packages[""].optionalDependencies[name], version);
  const integrities = {};
  for (const platform of ["", ...platforms]) {
    const suffix = platform ? "-" + platform : "";
    const entry = lock.packages["node_modules/" + name + suffix];
    assert.equal(entry.version, version + suffix);
    assert.equal(entry.optional, true);
    checkDist(entry.version, entry.resolved, entry.integrity);
    if (platform) {
      const [os, cpu] = platform.split("-");
      assert.equal(entry.name, name);
      assert.deepEqual(entry.os, [os]);
      assert.deepEqual(entry.cpu, [cpu]);
    } else {
      assert.deepEqual(entry.optionalDependencies, aliases(version));
    }
    integrities[platform] = entry.integrity;
  }
  return { version, upstream: sha(upstream), integrities };
}

function current() {
  assert.equal(git("config", "-f", ".gitmodules", "submodule.engines/codex.url"), official);
  const link = /^160000 ([a-f0-9]{40}) 0\tengines\/codex$/.exec(git("ls-files", "-s", "engines/codex"));
  if (!link) throw Error("Missing engines/codex gitlink");
  return pins(read(pkgFile), read(lockFile), link[1]);
}

function updated(pkg, lock, next) {
  if (compare(next.version, pkg.optionalDependencies[name]) <= 0) throw Error("Expected a newer Codex CLI");
  pkg.optionalDependencies[name] = lock.packages[""].optionalDependencies[name] = next.version;
  for (const platform of ["", ...platforms]) {
    const suffix = platform ? "-" + platform : "";
    const entry = lock.packages["node_modules/" + name + suffix];
    entry.version = next.version + suffix;
    entry.resolved = tarball(entry.version);
    entry.integrity = next.integrities[platform];
    if (!platform) entry.optionalDependencies = aliases(next.version);
  }
  assert.deepEqual(pins(pkg, lock, next.upstream), next);
  return { pkg, lock };
}

function bump(next) {
  const { pkg, lock } = updated(read(pkgFile), read(lockFile), next);
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + "\n");
  fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2) + "\n");
  git("update-index", "--cacheinfo", "160000," + next.upstream + ",engines/codex");
  git("add", "--", pkgFile, lockFile);
  assert.deepEqual(current(), next);
}

function manifest({ version, upstream, integrities }) {
  const assets = supported.map(platform => ({ platform, integrity: integrities[platform] }));
  return Buffer.from(JSON.stringify({ schema: 1, engine: "codex", version: stable(version), upstream: sha(upstream), assets }) + "\n");
}

function output(fields) {
  for (const [k, v] of Object.entries(fields)) fs.appendFileSync(process.env.GITHUB_OUTPUT, k + "=" + v + "\n");
}

function prepare(base, branch) {
  const tree = sha(git("write-tree"));
  const ref = "refs/heads/" + branch;
  const previous = git("ls-remote", "origin", ref).split("\t")[0];
  if (previous) {
    git("fetch", "--no-tags", "origin", ref);
    assert.equal(git("show", "-s", "--format=%T %P", sha(previous)), tree + " " + base,
      "Existing sync branch has different content or base. Review it before retrying.");
    return previous;
  }
  const candidate = sha(git("-c", "user.name=github-actions[bot]", "-c",
    "user.email=41898282+github-actions[bot]@users.noreply.github.com",
    "commit-tree", tree, "-p", base, "-m", "Update Codex CLI " + branch));
  git("-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential",
    "push", "origin", candidate + ":" + ref);
  return candidate;
}

async function run(mode, requested) {
  const pin = current();
  const { GITHUB_SHA, GITHUB_REPOSITORY, GITHUB_REF } = process.env;
  if (mode === "preview" || mode === "bump") {
    const next = await lookup(stable(requested || (await metadata("latest")).version));
    console.log(pin.version + " -> " + next.version + " (" + next.upstream + ")");
    if (mode === "bump") bump(next);
    return;
  }
  assert.equal(GITHUB_REPOSITORY, "324768/StarkDesktop");
  assert.equal(GITHUB_REF, "refs/heads/dev");
  const base = sha(git("rev-parse", "HEAD"));
  assert.equal(base, GITHUB_SHA);
  if (mode === "sign") {
    assert.equal(pin.version, process.env.VERSION);
    const data = manifest(pin);
    const pub = process.env.STARK_ENGINE_PUBLIC_KEY?.trim() || fs.readFileSync("desktop/electron/engine-signing-public.pem");
    const sig = sign(data, process.env.STARK_ENGINE_SIGNING_KEY, pub);
    fs.writeFileSync("stark-codex.json", data, { flag: "wx" });
    fs.writeFileSync("stark-codex.json.sig", sig, { flag: "wx" });
    return;
  }
  assert.equal(git("ls-remote", "origin", "refs/heads/dev").split("\t")[0], base, "dev moved. Relaunch on latest dev.");
  if (mode === "release") {
    assert.deepEqual(pin, await lookup(pin.version), "Codex lockfile, tag or registry metadata mismatch");
    const tag = "stark-codex-" + pin.version;
    if (process.env.PUBLISH === "true" && git("ls-remote", "origin", "refs/tags/" + tag)) {
      console.log("Already tagged, skipping publication: " + tag);
      return;
    }
    return output({ version: pin.version, upstream: pin.upstream });
  }
  assert.equal(mode, "sync");
  const version = stable((await metadata("latest")).version);
  if (compare(version, pin.version) <= 0) {
    console.log("No newer stable Codex CLI than " + pin.version);
    return;
  }
  const branch = "sync/codex-" + version;
  const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" }).trim();
  if (gh("pr", "list", "--repo", GITHUB_REPOSITORY, "--base", "dev", "--head", branch,
    "--state", "open", "--json", "url", "--jq", ".[0].url // empty")) {
    console.log("Awaiting PR review: " + branch);
    return;
  }
  try {
    const issue = gh("api", "--paginate", "repos/" + GITHUB_REPOSITORY + "/issues?state=open&per_page=100", "--jq",
      '.[] | select(.user.login == "github-actions[bot]" and .pull_request == null and .title == "[Stark engine] Review Codex CLI ' + version + '") | .html_url');
    if (issue) return console.log("Awaiting manual PR: " + issue);
  } catch {
    console.warn("::warning::Issues unavailable, using the run summary as fallback.");
  }
  assert.equal(git("status", "--porcelain"), "", "Sync requires a clean checkout");
  const next = await lookup(version);
  bump(next);
  const candidate = prepare(base, branch);
  output({ version, branch, candidate, upstream: next.upstream });
}

if (require.main === module) run(process.argv[2], process.argv[3]).catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
module.exports = { stable, compare, tagCommit, aliases, tarball, pins, updated, bump, current, lookup, manifest, prepare };
