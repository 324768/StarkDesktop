"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { codexProfile, inspectOfficial, inspectSigned } = require("../electron/codex-updates.cjs");
const { bundleBinary } = require("../electron/codex-bundle.cjs");
const { EngineUpdates } = require("../electron/engine-updates.cjs");
const { manifest } = require("../../.github/scripts/codex-source.cjs");

const platform = process.platform + "-" + process.arch;
const version = "0.180.0";
const integrity = "sha512-" + crypto.createHash("sha512").update("fixture").digest("base64");
const upstream = "f".repeat(40);
const signal = new AbortController().signal;
const native = version + "-" + platform;
const options = { signal, currentVersion: "0.99.0" };

function official(latest = {}, dist = {}) {
  return async (url, opts) => {
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    const registry = "https://registry.npmjs.org/@openai%2fcodex/";
    if (url === registry + "latest") return Response.json({
      name: "@openai/codex", version, optionalDependencies: { ["@openai/codex-" + platform]: "npm:@openai/codex@" + native },
      ...latest,
    });
    assert.equal(url, registry + native);
    return Response.json({ name: "@openai/codex", version: native,
      dist: { tarball: "https://registry.npmjs.org/@openai/codex/-/codex-" + native + ".tgz", integrity, ...dist } });
  };
}

test("direct updates follow exact stable aliases, compare numeric versions and never downgrade", async () => {
  const inspect = currentVersion => inspectOfficial({ signal, currentVersion, fetchImpl: official() });
  const next = await inspect("0.99.0");
  assert.equal(next.latest, version);
  assert.equal(next.platform, platform);
  assert.equal(next.integrity, integrity);
  assert.equal(next.available, true);
  assert.equal((await inspect(version)).available, false);
  assert.equal((await inspect("0.181.0")).available, false);
  assert.equal((await inspect("1.0.0")).available, false);
  assert.equal((await inspect("")).available, true);
  await assert.rejects(inspect("0.190.0-beta.1"));
});

test("untrusted npm redirects, prereleases, wrong aliases and missing digests cannot select a package", async () => {
  for (const fetchImpl of [
    official({ version: version + "-alpha.2" }), official({ version: "latest" }),
    official({ name: "other" }), official({ optionalDependencies: {} }),
    official({}, { integrity: "sha512-bad" }), official({}, { tarball: "https://example.org/untrusted.tgz" }),
    async () => Response.redirect("https://example.org"),
    async () => new Response("a".repeat(1024 * 1024 + 1)),
  ]) await assert.rejects(inspectOfficial({ ...options, fetchImpl }));
});

function teamFixture() {
  const pair = crypto.generateKeyPairSync("ed25519");
  const publicKey = pair.publicKey.export({ type: "spki", format: "pem" });
  const raw = manifest({ version, upstream, integrities: { "darwin-arm64": integrity, "win32-x64": integrity } });
  const tag = "stark-codex-" + version;
  const release = { tag_name: tag, published_at: "2026-12-31T00:00:00Z" };
  function inspect({ content = raw, signed = content, releases, ...extra } = {}) {
    const sig = crypto.sign(null, signed, pair.privateKey).toString("base64");
    const fetchImpl = async url => {
      if (url.includes("/releases?")) return Response.json(releases || [
        { ...release, tag_name: "stark-engine-" + upstream }, { ...release, draft: true },
        { ...release, tag_name: "stark-codex-9.0.0", prerelease: true }, release,
      ]);
      assert.ok(url.includes("/releases/download/" + tag + "/stark-codex.json"));
      return new Response(url.endsWith(".sig") ? sig : content);
    };
    return inspectSigned({ ...options, platform: "darwin-arm64", publicKey, fetchImpl, ...extra });
  }
  return { inspect, raw };
}

test("Codex only accepts its signed team manifest, correct platform, tag and publish history", async () => {
  const { inspect, raw } = teamFixture();
  const next = await inspect();
  assert.equal(next.available, true);
  assert.equal(next.upstream, upstream);
  assert.equal((await inspect({ platform: "win32-x64" })).integrity, integrity);
  assert.equal((await inspect({ previous: next })).available, false);
  await assert.rejects(inspect({ releases: [] }), { code: "NO_RELEASE" });
  await assert.rejects(inspect({ platform: "linux-x64" }), /平台/);
  await assert.rejects(inspect({ previous: { publishedAt: next.publishedAt + 1 } }), /不匹配/);
  await assert.rejects(inspect({ signed: Buffer.concat([raw, Buffer.from(" ")]) }), /签名/);
  const data = JSON.parse(raw);
  for (const bad of [{ engine: "grok" }, { version: "1.0.0" }, { upstream: "" },
    { assets: [data.assets[0], data.assets[0]] }, { assets: [{ ...data.assets[0], integrity: "" }] }]) {
    await assert.rejects(inspect({ content: Buffer.from(JSON.stringify({ ...data, ...bad })) }));
  }
});

function fixture(t) {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "codex-updates-"));
  const events = [], launches = [], instances = [];
  let now = 1000;
  const adapter = {
    inspect: opts => inspectOfficial({ ...opts, fetchImpl: official() }),
    async prepare({ outputDir }) {
      events.push("download");
      const binaryPath = bundleBinary(path.join(outputDir, "bundle"));
      fs.mkdirSync(path.dirname(binaryPath), { recursive: true });
      fs.writeFileSync(binaryPath, "codex test cli");
      fs.writeFileSync(path.join(outputDir, "bundle", "helper"), "resource");
      return { binaryPath };
    },
  };
  const create = (extra = {}) => {
    const service = new EngineUpdates({ repoRoot, stateDir: repoRoot, profile: codexProfile,
      trustedTeam: true, sources: { team: adapter, official: adapter }, now: () => now,
      version: async () => version, delay: 10, emit: state => {
        assert.equal(state.engine, "codex");
        if (state.notice) {
          assert.match(state.notice.title, /Codex CLI/);
          events.push(state.phase);
        }
      }, ...extra });
    instances.push(service);
    return service;
  };
  t.after(() => {
    instances.forEach(item => item.dispose());
    fs.rmSync(repoRoot, { recursive: true, force: true, maxRetries: 3 });
  });
  const boot = { select: file => launches.push(file), start: async () => ({ requiresOpenaiAuth: true, account: null }), stop() {} };
  return { create, repoRoot, events, launches, boot, nextDay() { now += 86400000; } };
}

test("Codex has a separate source, opt-in, delay, defer, activation and rollback from Grok", async t => {
  const { create, events, repoRoot, launches, boot, nextDay } = fixture(t);
  const grok = new EngineUpdates({ repoRoot, stateDir: repoRoot, trustedTeam: true });
  t.after(() => grok.dispose());
  grok.save({ auto: true, checkedAt: 123 });
  const before = create();
  assert.notEqual(before.file, grok.file);
  assert.equal(before.status().source, "team");
  assert.equal(before.status().auto, true);
  assert.equal((await before.configure({ source: "local" })).source, "team");
  assert.equal((await before.configure({ source: "official", auto: true })).auto, false);
  await before.configure({ auto: true });
  assert.equal(before.defer().phase, "deferred");
  await wait(30);
  assert.ok(!events.includes("download"));
  const restart = create();
  assert.equal((await restart.check(true)).phase, "deferred");
  nextDay();
  events.length = 0;
  assert.equal((await restart.check(true)).phase, "available");
  for (let i = 0; i < 100 && restart.status().phase !== "staged"; i++) await wait(10);
  assert.deepEqual(events, ["available", "updating", "download", "staged"]);
  assert.deepEqual(launches, []);
  const external = create({ external: true });
  await external.boot(boot);
  assert.match(external.status().message, /STARK_CODEX_BIN/);
  assert.deepEqual(launches, []);
  const active = create();
  await active.boot(boot);
  assert.equal(events.at(-1), "updated");
  assert.ok(fs.existsSync(launches[0]));
  assert.equal((await active.check()).phase, "current");
  assert.equal(active.rollback().phase, "staged");
  await create().boot(boot);
  assert.equal(launches.at(-1), null);
  assert.equal(events.at(-1), "rolled_back");
  assert.equal(JSON.parse(fs.readFileSync(grok.file)).checkedAt, 123);
});

test("unexpected CLI version is rejected before activation", async t => {
  const { create } = fixture(t);
  const service = create({ version: async () => "0.1.0" });
  await service.check();
  assert.equal((await service.apply()).phase, "error");
  assert.ok(!service.data.staged);
});

for (const kind of ["helper", "incompatible"]) {
  test("Codex rolls back before reporting success for " + kind, async t => {
    const { create, events, launches, boot } = fixture(t);
    const first = create();
    await first.check();
    assert.equal((await first.apply()).phase, "staged");
    if (kind === "helper") {
      const file = await first.binary(first.data.staged.target);
      fs.writeFileSync(path.resolve(file, "../../helper"), "tampered");
    } else {
      boot.start = async () => launches.at(-1) ? { protocolVersion: 1 } : { requiresOpenaiAuth: false };
    }
    const next = create();
    await next.boot(boot);
    assert.equal(next.status().phase, "error");
    assert.equal(next.status().auto, false);
    assert.equal(launches.at(-1), null);
    assert.ok(!events.includes("updated"));
    if (kind === "helper") assert.deepEqual(launches, [null]);
  });
}
