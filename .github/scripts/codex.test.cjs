"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { stable, compare, tagCommit, updated, pins, manifest } = require("./codex-source.cjs");
const { sign } = require("./engine-manifest.cjs");
const { inspectSigned } = require("../../desktop/electron/codex-updates.cjs");

const pkg = () => structuredClone(require("../../desktop/package.json"));
const lock = () => structuredClone(require("../../desktop/package-lock.json"));
const sha = "a".repeat(40);

function candidate() {
  const { integrities } = pins(pkg(), lock(), sha);
  for (const k of Object.keys(integrities)) {
    integrities[k] = "sha512-" + crypto.createHash("sha512").update(k).digest("base64");
  }
  return { version: "999.9.9", upstream: "b".repeat(40), integrities };
}

test("Codex follows exact stable versions and peels annotated Git tags", () => {
  for (const value of ["latest", "0.176.0-alpha.1", "01.2.3", "1.3", "1.1.0\nX=bad", "~1.0.0"]) {
    assert.throws(() => stable(value));
  }
  assert.ok(compare("0.100.0", "0.99.9") > 0);
  assert.ok(compare("0.1.0", "1.0.0") < 0);
  const ref = "refs/tags/rust-v1.0.0";
  const tagged = sha + "\t" + ref;
  assert.equal(tagCommit("1.0.0", tagged), sha);
  const peeled = "b".repeat(40);
  assert.equal(tagCommit("1.0.0", tagged + "\n" + peeled + "\t" + ref + "^{}"), peeled);
  assert.throws(() => tagCommit("1.0.1", tagged));
});

test("all Codex aliases move together, preserving unrelated dependencies", () => {
  const next = candidate();
  const result = updated(pkg(), lock(), next);
  assert.deepEqual(pins(result.pkg, result.lock, next.upstream), next);
  assert.deepEqual(result.pkg.dependencies, pkg().dependencies);
  for (const [k, v] of Object.entries(lock().packages)) {
    if (k && !k.startsWith("node_modules/@openai/codex")) assert.deepEqual(result.lock.packages[k], v);
  }
  assert.throws(() => updated(result.pkg, result.lock, next));
  assert.throws(() => updated(result.pkg, result.lock, { ...next, version: "1.0.0" }));
});

test("reject inconsistent or redirected Codex packages before signing", () => {
  for (const [key, value] of [["integrity", "sha512-bad"], ["resolved", "https://example.org/file"],
    ["version", "0.0.1-win32-x64"], ["name", "codex"], ["cpu", ["arm64"]]]) {
    const bad = lock();
    bad.packages["node_modules/@openai/codex-win32-x64"][key] = value;
    assert.throws(() => pins(pkg(), bad, sha));
  }
  const bad = lock();
  delete bad.packages["node_modules/@openai/codex-linux-arm64"];
  assert.throws(() => pins(pkg(), bad, sha));
  assert.throws(() => pins(pkg(), lock(), "missing"));
});

test("a Codex release signs raw JSON containing only the two tested platforms", async () => {
  const pin = candidate();
  const data = manifest(pin);
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const pub = publicKey.export({ type: "spki", format: "pem" });
  const sig = sign(data, privateKey.export({ type: "pkcs8", format: "pem" }), pub);
  assert.ok(crypto.verify(null, data, publicKey, Buffer.from(sig, "base64")));
  assert.deepEqual(JSON.parse(data), {
    schema: 1, engine: "codex", version: pin.version, upstream: pin.upstream,
    assets: ["darwin-arm64", "win32-x64"].map(platform => ({ platform, integrity: pin.integrities[platform] })),
  });
  const release = { tag_name: "stark-codex-" + pin.version, published_at: "2026-01-01T00:00:00Z" };
  const fetchImpl = async url => {
    if (url.endsWith("/releases?per_page=30")) return Response.json([release]);
    if (url.endsWith("/stark-codex.json")) return new Response(data);
    if (url.endsWith("/stark-codex.json.sig")) return new Response(sig);
    throw Error("Unexpected URL");
  };
  for (const platform of ["darwin-arm64", "win32-x64"]) {
    const candidate = await inspectSigned({ publicKey: pub, signal: new AbortController().signal, fetchImpl,
      currentVersion: "0.1.0", platform });
    assert.equal(candidate.available, true);
    assert.equal(candidate.version, pin.version);
    assert.equal(candidate.integrity, pin.integrities[platform]);
  }
});

test("sync creates only the isolated branch, retries exactly and rejects changed candidates", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stark-codex-sync-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const cwd = path.join(root, "repo"), remote = path.join(root, "origin.git");
  fs.mkdirSync(path.join(cwd, "desktop"), { recursive: true });
  const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const git = (...args) => run("git", ...args);
  git("init", "-q", "-b", "dev");
  git("init", "--bare", "-q", remote);
  git("remote", "add", "origin", remote);
  fs.copyFileSync(path.resolve(__dirname, "../../.gitmodules"), path.join(cwd, ".gitmodules"));
  fs.writeFileSync(path.join(cwd, "desktop/package.json"), JSON.stringify(pkg()));
  fs.writeFileSync(path.join(cwd, "desktop/package-lock.json"), JSON.stringify(lock()));
  git("add", "--", "desktop", ".gitmodules");
  git("update-index", "--add", "--cacheinfo", "160000," + sha + ",engines/codex");
  git("-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", "commit", "-qm", "base");
  git("push", "origin", "dev");
  const base = git("rev-parse", "HEAD");
  const next = candidate();
  const branch = "sync/codex-" + next.version;
  const script = require.resolve("./codex-source.cjs");
  const call = (code, ...args) => run(process.execPath, "-e", "const src = require(process.argv[1]);" + code, script, ...args);
  call("src.bump(JSON.parse(process.argv[2]))", JSON.stringify(next));
  const prepare = () => call("console.log(src.prepare(process.argv[2], process.argv[3]))", base, branch);
  const id = prepare();
  assert.equal(prepare(), id);
  assert.equal(git("rev-parse", "HEAD", "origin/dev"), [base, base].join("\n"));
  assert.equal(git("rev-parse", "origin/" + branch), id);
  assert.equal(git("rev-parse", id + ":engines/codex"), next.upstream);
  fs.appendFileSync(path.join(cwd, "desktop/package.json"), "\n");
  git("add", "--", "desktop/package.json");
  assert.throws(prepare);
  assert.equal(git("rev-parse", "origin/" + branch), id);
});
