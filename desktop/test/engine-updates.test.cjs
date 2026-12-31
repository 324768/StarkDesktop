const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { EngineUpdates } = require("../electron/engine-updates.cjs");

const upstream = "1".repeat(40);
const latest = "2".repeat(40);
const commit = "a".repeat(40);
const version = "1.2.3 (" + commit.slice(0, 12) + ")";
const day = 24 * 3600 * 1000;

function fixture(t, overrides = {}) {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "engine-lifecycle-"));
  fs.mkdirSync(path.join(repoRoot, ".git"));
  fs.writeFileSync(path.join(repoRoot, "Cargo.toml"), "");
  const notices = [], launches = [], instances = [];
  let now = 1000000;
  const local = {
    async inspect() { return { upstream, latest, available: true }; },
    async prepare({ outputDir, onProgress }) {
      notices.push("build");
      onProgress("building");
      const binaryPath = path.join(outputDir, "agent");
      fs.writeFileSync(binaryPath, "validated fixture");
      return { binaryPath, upstream: latest, commit, sourceCommit: commit };
    },
  };
  const create = (more = {}) => {
    const instance = new EngineUpdates({
      repoRoot, stateDir: path.join(repoRoot, "state"), desktopVersion: "1.0.0",
      trustedTeam: false, sources: { local }, version: async () => version,
      now: () => now, delay: 20,
      emit: state => { if (state.notice) notices.push(state.phase); },
      ...overrides, ...more,
    });
    instances.push(instance);
    return instance;
  };
  const launch = {
    select(file) { launches.push(file); },
    start: async () => ({ protocolVersion: 1 }),
    stop() { launches.push("stop"); },
  };
  t.after(() => {
    instances.forEach(instance => instance.dispose());
    fs.rmSync(repoRoot, { recursive: true, force: true });
  });
  return { create, local, launch, launches, notices, advance(ms) { now += ms; } };
}

test("manual update only changes the binary after restart and successful ACP initialization", async t => {
  const { create, notices, launches, launch } = fixture(t);
  const before = create();
  assert.equal(before.status().auto, false);
  assert.equal((await before.check()).canApply, true);
  const staged = await before.apply();
  assert.equal(staged.phase, "staged");
  assert.equal(staged.canApply, false);
  assert.deepEqual(launches, []);
  assert.deepEqual(notices, ["available", "updating", "build", "staged"]);
  assert.equal((await before.check()).phase, "staged");
  const after = create();
  await after.boot(launch);
  assert.equal(launches.length, 1);
  assert.equal(fs.readFileSync(launches[0], "utf8"), "validated fixture");
  assert.equal(after.status().phase, "updated");
  assert.equal(after.status().engineVersion, version);
  assert.equal(after.status().upstream, latest);
  assert.equal(after.status().canRollback, true);
  assert.equal(notices.at(-1), "updated");
  assert.equal(after.rollback().phase, "staged");
  const restored = create();
  await restored.boot(launch);
  assert.equal(launches.at(-1), null);
  assert.equal(restored.status().phase, "rolled_back");
  assert.equal(restored.status().auto, false);
  assert.equal(restored.status().canRollback, false);
});

test("automatic updates notify first, defer a specific release across launches, and resume after 24h", async t => {
  const { create, advance, notices } = fixture(t);
  const service = create();
  await service.configure({ auto: true });
  assert.deepEqual(notices, ["available"]);
  assert.equal(service.defer().phase, "deferred");
  await wait(50);
  assert.deepEqual(notices, ["available"]);
  const restarted = create();
  assert.equal((await restarted.check(true)).phase, "deferred");
  advance(day);
  assert.equal((await restarted.check(true)).phase, "available");
  for (let i = 0; i < 50 && restarted.status().phase !== "staged"; i++) await wait(10);
  assert.deepEqual(notices, ["available", "available", "updating", "build", "staged"]);
});

test("no new upstream never starts an unattended local rebuild", async t => {
  const { create, local, notices } = fixture(t);
  local.inspect = async () => ({ latest, upstream: latest, available: false });
  const service = create();
  const result = await service.configure({ auto: true });
  assert.equal(result.phase, "current");
  assert.equal(result.canApply, true);
  await wait(50);
  assert.deepEqual(notices, []);
  assert.equal((await service.apply()).phase, "staged");
});

test("commit mismatch never stages a binary and concurrent requests never prepare twice", async t => {
  const { create, notices, launches, launch } = fixture(t, { version: async () => "wrong" });
  const service = create();
  await service.check();
  await Promise.all([service.apply(), service.apply(), service.check(), service.configure({ source: "team" })]);
  assert.equal(service.status().phase, "error");
  assert.equal(service.status().source, "local");
  assert.deepEqual(notices, ["available", "updating", "build", "error"]);
  await create().boot(launch);
  assert.deepEqual(launches, []);
});

for (const failure of ["tamper", "protocol", "crash"]) {
  test("failed promotion restores original engine and pauses auto updates: " + failure, async t => {
    const { create, notices, launches, launch } = fixture(t);
    const before = create();
    await before.configure({ auto: true });
    await before.apply();
    if (failure === "tamper") fs.appendFileSync(await before.binary(before.data.staged.target), "changed");
    if (failure === "crash") before.save({ staged: { ...before.data.staged, booting: true } });
    if (failure === "protocol") launch.start = async () => ({ protocolVersion: launches.at(-1) ? 2 : 1 });
    const next = create();
    await next.boot(launch);
    assert.equal(next.status().phase, "error");
    assert.equal(next.status().auto, false);
    assert.match(next.status().message, /恢复上一版/);
    assert.equal(notices.at(-1), "error");
    assert.equal(launches.at(-1), null);
    if (failure !== "protocol") assert.deepEqual(launches, ["stop", null]);
    assert.ok(!create().data.staged);
  });
}

test("a failed second update retains the last known good managed engine", async t => {
  const { create, launch, launches } = fixture(t);
  const initial = create();
  await initial.check();
  await initial.apply();
  const second = create();
  await second.boot(launch);
  const original = launches[0];
  await second.check();
  await second.apply();
  const next = create();
  await next.boot({ ...launch, start: async () => {
    if (launches.at(-1) !== original) throw new Error("bad update");
    return { protocolVersion: 1 };
  } });
  assert.equal(launches.at(-1), original);
  assert.equal(next.status().engineVersion, version);
  assert.equal(next.status().canRollback, true);
  assert.equal(next.status().phase, "error");
});

test("explicit binary override leaves a pending update untouched", async t => {
  const { create, launch, launches } = fixture(t);
  const service = create();
  await service.check();
  await service.apply();
  const override = create({ external: true });
  await override.boot(launch);
  assert.deepEqual(launches, []);
  assert.equal((await override.check()).canApply, false);
  assert.ok(override.data.staged);
  await create().boot(launch);
  assert.equal(launches.length, 1);
});

test("a team checkout waiting for its first release never runs a local build", async t => {
  const { create, notices } = fixture(t, {
    trustedTeam: true,
    sources: { team: { async inspect() { throw Object.assign(new Error("pending"), { code: "NO_RELEASE" }); } } },
  });
  const service = create();
  const state = await service.check();
  assert.equal(state.source, "team");
  assert.equal(state.phase, "idle");
  assert.match(state.message, /等待团队首次发布/);
  assert.equal(state.auto, true);
  assert.equal(state.canApply, false);
  assert.deepEqual(notices, []);
});

test("selecting local source explicitly requires opting in again to automatic builds", async t => {
  const { create, notices } = fixture(t, { trustedTeam: true });
  const service = create();
  assert.equal(service.status().source, "team");
  assert.equal(service.status().auto, true);
  const state = await service.configure({ source: "local", auto: true });
  assert.equal(state.auto, false);
  assert.equal(state.phase, "available");
  await wait(50);
  assert.deepEqual(notices, ["available"]);
});
