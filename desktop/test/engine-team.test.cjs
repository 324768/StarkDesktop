const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { setup } = require("../scripts/engine-signing.cjs");
const { assetNames, manifest, sign } = require("../../.github/scripts/engine-manifest.cjs");
const { platformAsset, verifyManifest, inspectTeam, downloadTeam } = require("../electron/engine-team.cjs");

const upstream = "a".repeat(40);
const commit = "b".repeat(40);
const tag = "stark-engine-" + commit;
const api = "https://api.github.com/repos/324768/StarkDesktop/releases?per_page=30";
const assets = "https://github.com/324768/StarkDesktop/releases/download/" + tag + "/";
const stable = { tag_name: tag, draft: false, prerelease: false, published_at: "2026-04-01T00:00:00Z" };
const binary = Buffer.from("test build, never executed");

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stark-team-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const vault = path.join(dir, "test-keys");
  const pub = path.join(dir, "test-only-public.pem");
  const secret = setup(vault, pub);
  const publicKey = fs.readFileSync(pub);
  const signed = bytes => sign(bytes, fs.readFileSync(secret), publicKey);
  for (const name of assetNames) fs.writeFileSync(path.join(dir, name), binary);
  const release = manifest(dir, upstream, commit);
  const content = JSON.parse(release);
  // Exercise the production manifest on any host, even when the host platform
  // is not one of the platforms currently produced by the release workflow.
  if (!assetNames.includes(platformAsset())) {
    content.assets.push({ ...content.assets[0], name: platformAsset() });
  }
  const raw = Buffer.from(JSON.stringify(content) + "\n");
  const sig = signed(raw);
  const signal = new AbortController().signal;
  const calls = [];
  function fetchImpl(overrides = {}) {
    return async (url, opts) => {
      opts.signal.throwIfAborted();
      assert.equal(opts.redirect, "manual");
      assert.equal(opts.credentials, "omit");
      assert.equal(opts.cache, "no-store");
      calls.push(url);
      if (Object.hasOwn(overrides, url)) return overrides[url]();
      switch (url) {
        case api: return Response.json([stable]);
        case assets + "stark-engine.json": return new Response(raw);
        case assets + "stark-engine.json.sig": return new Response(sig);
        case assets + platformAsset(): return new Response(binary);
        default: throw new Error("Unexpected fixture request " + url);
      }
    };
  }
  const inspect = (args, overrides) => inspectTeam({ publicKey, signal, ...args, fetchImpl: fetchImpl(overrides) });
  const output = () => fs.mkdtempSync(path.join(dir, "install-"));
  const download = (candidate, args, overrides) => downloadTeam({
    candidate, signal, outputDir: output(), ...args, fetchImpl: fetchImpl(overrides),
  });
  return { dir, vault, secret, pub, publicKey, signed, release, content, raw, sig, calls, inspect, download, output };
}

test("maintainer setup creates private test keys once, refuses overwrite and reuses the same key", t => {
  const f = fixture(t);
  assert.match(f.publicKey.toString(), /^-----BEGIN PUBLIC KEY-----/);
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(f.vault).mode & 0o077, 0);
    assert.equal(fs.statSync(f.secret).mode & 0o077, 0);
  }
  assert.throws(() => setup(f.vault, f.pub), /已有团队公钥/);
  const other = path.join(f.dir, "second.pem");
  assert.equal(setup(f.vault, other), f.secret);
  assert.deepEqual(fs.readFileSync(other), f.publicKey);
});

test("desktop verifies the CI manifest against the intended platform asset and release tag", t => {
  const f = fixture(t);
  const signature = f.signed(f.release);
  const mac = platformAsset("darwin", "arm64");
  const windows = platformAsset("win32", "x64");
  assert.equal(mac, "stark-engine-darwin-arm64");
  assert.equal(windows, "stark-engine-win32-x64.exe");
  for (const name of [mac, windows]) {
    const asset = verifyManifest(f.release, signature, f.publicKey, tag, name);
    assert.deepEqual(asset, { upstream, commit, ...JSON.parse(f.release).assets.find(a => a.name === name) });
  }
  assert.throws(() => verifyManifest(f.release, signature, f.publicKey, tag, "unsupported"), /当前系统/);
  assert.throws(() => verifyManifest(f.release, signature, f.publicKey, tag + "-other", mac), /发布版本/);
});

test("only the newest stable Stark release is chosen and verified before installing", async t => {
  const f = fixture(t);
  const newer = { ...stable, tag_name: "stark-engine-" + "c".repeat(40), published_at: "2026-05-01T00:00:00Z" };
  const releases = [{ ...newer, draft: true }, { ...newer, prerelease: true },
    { ...newer, tag_name: "desktop-2.0" }, { ...newer, published_at: "2026-03-01T00:00:00Z" }, stable];
  const candidate = await f.inspect({}, { [api]: () => Response.json(releases) });
  assert.equal(candidate.latest, upstream);
  assert.equal(candidate.commit, commit);
  assert.equal(candidate.available, true);
  assert.deepEqual(f.calls, [api, assets + "stark-engine.json", assets + "stark-engine.json.sig"]);
  const progress = [];
  const cdn = "https://release-assets.githubusercontent.com/test/engine";
  const result = await f.download(candidate, { onProgress: text => progress.push(text) }, {
    [assets + platformAsset()]: () => Response.redirect(cdn, 302),
    [cdn]: () => new Response(binary),
  });
  assert.equal(result.sha256, candidate.sha256);
  assert.equal(f.calls.at(-1), cdn);
  assert.deepEqual(fs.readFileSync(result.binaryPath), binary);
  assert.match(progress.at(-1), /100%/);
  if (process.platform !== "win32") assert.equal(fs.statSync(result.binaryPath).mode & 0o777, 0o700);
  await assert.rejects(f.download(candidate, { outputDir: path.dirname(result.binaryPath) }), { code: "EEXIST" });
});

test("team checks distinguish local builds, already installed releases and earlier releases", async t => {
  const f = fixture(t);
  const previous = { ...await f.inspect(), source: "team" };
  assert.equal((await f.inspect({ previous })).available, false);
  assert.equal((await f.inspect({ previous: { ...previous, source: "local" } })).available, true);
  assert.equal((await f.inspect({ previous: { ...previous, commit: "d".repeat(40) } })).available, true);
  await assert.rejects(f.inspect({ previous: { ...previous, publishedAt: previous.publishedAt + 1000 } }), /较旧/);
  await assert.rejects(f.inspect({}, { [api]: () => Response.json([{ ...stable, published_at: "invalid" }]) }), /日期/);
  await assert.rejects(f.inspect({}, { [api]: () => Response.json([{ ...stable, draft: true }]) }), /稳定版/);
});

test("missing trust key, mismatched signer, invalid signature and changed manifest all fail closed", async t => {
  const f = fixture(t);
  const stranger = fixture(t);
  await assert.rejects(f.inspect({ publicKey: "" }), /公钥/);
  assert.equal(f.calls.length, 0);
  await assert.rejects(f.inspect({ publicKey: stranger.publicKey }), /签名校验失败/);
  await assert.rejects(f.inspect({}, { [assets + "stark-engine.json.sig"]: () => new Response("invalid") }), /签名/);
  await assert.rejects(f.inspect({}, {
    [assets + "stark-engine.json"]: () => new Response(Buffer.concat([f.raw, Buffer.from("\n")])),
  }), /签名/);
  assert.equal(f.calls.includes(assets + platformAsset()), false);
});

test("a valid signature cannot authorize malformed, oversized or ambiguous asset metadata", t => {
  const f = fixture(t);
  const asset = f.content.assets.find(a => a.name === platformAsset());
  for (const patch of [
    { schema: 2 }, { upstream: "broken" }, { commit: "d".repeat(40) }, { assets: [asset, asset] },
    { assets: [{ ...asset, sha256: "bad" }] }, { assets: [{ ...asset, size: 0 }] },
    { assets: [{ ...asset, size: 512 * 1024 * 1024 + 1 }] },
  ]) {
    const raw = Buffer.from(JSON.stringify({ ...f.content, ...patch }));
    assert.throws(() => verifyManifest(raw, f.signed(raw), f.publicKey, tag), /发布版本|引擎包/);
  }
});

test("download rejects wrong hashes, short and oversized bodies and incompatible platforms", async t => {
  const f = fixture(t);
  const candidate = await f.inspect();
  const url = assets + platformAsset();
  await assert.rejects(f.download(candidate, {}, { [url]: () => new Response(Buffer.alloc(binary.length)) }), /校验失败/);
  await assert.rejects(f.download(candidate, {}, { [url]: () => new Response(binary.subarray(1)) }), /校验失败/);
  await assert.rejects(f.download(candidate, {}, { [url]: () => new Response(Buffer.alloc(binary.length + 1)) }), /超过/);
  const before = f.calls.length;
  await assert.rejects(f.download({ ...candidate, name: "other-platform" }), /平台/);
  assert.equal(f.calls.length, before);
});

test("every redirect must remain on trusted HTTPS hosts and redirect loops are bounded", async t => {
  const f = fixture(t);
  const candidate = await f.inspect();
  for (const location of ["http://github.com/engine", "https://github.com.example.invalid/a",
    "https://github.com:8443/engine", "https://name@github.com/engine"]) {
    await assert.rejects(f.download(candidate, {}, {
      [assets + platformAsset()]: () => new Response(null, { status: 307, headers: { location } }),
    }), /不受信任/);
    assert.equal(f.calls.includes(location), false);
  }
  await assert.rejects(f.inspect({}, { [api]: () => Response.redirect(api, 301) }), /重定向次数过多/);
});

test("offline HTTP failures, excessive metadata and cancellation never produce a candidate", async t => {
  const f = fixture(t);
  await assert.rejects(f.inspect({}, { [api]: () => new Response(null, { status: 403 }) }), /HTTP 403/);
  await assert.rejects(f.inspect({}, {
    [assets + "stark-engine.json"]: () => new Response(Buffer.alloc(32769)),
  }), /响应过大/);
  await assert.rejects(f.inspect({ signal: AbortSignal.abort() }), { name: "AbortError" });
});
