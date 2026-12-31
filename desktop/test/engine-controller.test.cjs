const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const Module = require("node:module");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const { pathToFileURL } = require("node:url");
const { EngineUpdates } = require("../electron/engine-updates.cjs");
const { AcpBridge, resolveBackendBinary, selectManagedBackend } = require("../electron/acp-bridge.cjs");

const renderer = pathToFileURL(path.join(__dirname, "../dist/index.html")).href;
const binary = "xai-grok-pager" + (process.platform === "win32" ? ".exe" : "");

function view(url = renderer) {
  return {
    url, messages: [], actions: [], focused: false, minimized: false, destroyed: false,
    isDestroyed() { return this.destroyed; },
    isFocused() { return this.focused; },
    isMinimized() { return this.minimized; },
    restore() { this.actions.push("restore"); },
    show() { this.actions.push("show"); },
    focus() { this.actions.push("focus"); },
    webContents: {
      mainFrame: {},
      getURL() { return this.owner.url; },
      send(...args) { this.owner.messages.push(args); },
    },
  };
}

function fixture(t, { external = "", supported = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stark-controller-"));
  const env = process.env;
  process.env = { ...env, ELECTRON_DEV: "0", STARK_BACKEND_BIN: external, HTTPS_PROXY: "http://test.invalid" };
  t.mock.method(os, "homedir", () => dir);
  t.mock.method(global, "fetch", () => { throw new Error("Unexpected network access"); });
  const options = { repoRoot: path.join(dir, "checkout"), stateDir: path.join(dir, "state"), desktopVersion: "test" };
  const { repoRoot } = options;
  const seed = new EngineUpdates(options);
  const target = {
    slot: "1".repeat(32), source: "team", version: "2.0.0", upstream: "2".repeat(40), commit: "3".repeat(40),
    sha256: crypto.createHash("sha256").update("fixture").digest("hex"),
  };
  const file = path.join(seed.root, target.slot, binary);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "fixture");
  seed.save({ staged: { target, rollback: false } });
  seed.dispose();
  const windows = new Set(), created = [], notices = [], handlers = new Map();
  const electron = {
    ipcMain: { handle: (channel, cb) => handlers.set(channel, cb) },
    Notification: class extends EventEmitter {
      static isSupported() { return supported; }
      constructor(opts) { super(); this.opts = opts; }
      show() { notices.push(this); }
    },
    contextBridge: { exposeInMainWorld: (key, value) => { electron[key] = value; } },
    ipcRenderer: new EventEmitter(),
  };
  const controllerPath = require.resolve("../electron/engine-controller.cjs");
  const preloadPath = require.resolve("../electron/preload.cjs");
  const load = Module._load;
  t.mock.method(Module, "_load", function (id, ...args) {
    return id === "electron" ? electron : load.call(this, id, ...args);
  });
  delete require.cache[controllerPath];
  delete require.cache[preloadPath];
  const { createEngineController } = require(controllerPath);
  require(preloadPath);
  const controller = createEngineController({
    ...options, windows, silent: () => true, createWindow: opts => created.push(opts),
  });
  controller.register();
  t.after(() => {
    controller.dispose();
    selectManagedBackend(repoRoot, null);
    process.env = env;
    delete require.cache[controllerPath];
    delete require.cache[preloadPath];
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  function add(url) {
    const win = view(url);
    win.webContents.owner = win;
    windows.add(win);
    return win;
  }
  function call(win, action = "status", frame = win.webContents.mainFrame, ...args) {
    return handlers.get(action.startsWith("codex-update:") ? action : "engine:" + action)({ sender: win.webContents, senderFrame: frame }, ...args);
  }
  const bridge = { ensureStarted: async () => ({ protocolVersion: 1 }), shutdown() {} };
  return { call, add, windows, created, notices, controller, file, repoRoot, bridge, electron,
    activate: () => controller.activate(bridge, () => {}) };
}

test("all engine IPC actions are restricted to a registered Stark main frame", t => {
  const f = fixture(t);
  const main = f.add(renderer + "?settings=about#updates");
  const remote = f.add("https://example.invalid/?next=" + renderer);
  const dev = f.add("http://localhost:5178/?settings=about");
  const closed = f.add();
  closed.destroyed = true;
  const unrelated = view();
  assert.equal(f.call(main).desktopVersion, "test");
  assert.equal(f.call(main).engine, "grok");
  assert.equal(f.call(main, "codex-update:status").engine, "codex");
  for (const action of ["status", "check", "configure", "apply", "defer", "rollback"]) {
    for (const win of [remote, dev, closed, unrelated]) {
      assert.throws(() => f.call(win, action), /主窗口/);
      assert.throws(() => f.call(win, "codex-update:" + action), /主窗口/);
    }
    assert.throws(() => f.call(main, action, {}), /主窗口/);
  }
  process.env.ELECTRON_DEV = "1";
  assert.equal(f.call(dev).desktopVersion, "test");
  dev.url = "http://localhost:5178/other";
  assert.throws(() => f.call(dev), /主窗口/);
  main.url = "https://example.invalid/";
  assert.throws(() => f.call(main), /主窗口/);
});

test("startup notices survive until a trusted status request even without native notifications", async t => {
  const f = fixture(t, { supported: false });
  await f.activate();
  assert.equal(f.notices.length, 0);
  assert.throws(() => f.call(f.add("https://example.invalid/")), /主窗口/);
  const win = f.add();
  const status = f.call(win);
  assert.equal(status.phase, "updated");
  assert.match(status.notice.title, /更新完成/);
  assert.equal(f.call(win).notice, undefined);
});

test("notifications only reach trusted windows and reopen a minimized window or create one", async t => {
  const f = fixture(t);
  const other = f.add("https://example.invalid/");
  const main = f.add();
  main.minimized = true;
  await f.activate();
  assert.equal(other.messages.length, 0);
  assert.equal(main.messages[0][0], "engine:changed");
  assert.equal(main.messages[0][1].phase, "updated");
  assert.equal(f.notices.length, 1);
  assert.equal(f.notices[0].opts.silent, true);
  f.notices[0].emit("click");
  assert.deepEqual(main.actions, ["restore", "show", "focus"]);
  assert.deepEqual(main.messages.at(-1), ["engine:open"]);
  main.destroyed = true;
  f.controller.open();
  assert.deepEqual(f.created, [{ settings: "about" }]);
});

test("a focused Stark window receives the notice in-app without a second system banner", async t => {
  const f = fixture(t);
  const a = f.add(), b = f.add();
  b.focused = true;
  await f.activate();
  assert.equal(f.notices.length, 0);
  assert.match(b.messages[0][1].notice.title, /更新完成/);
  assert.equal(a.messages.length, 1);
  f.controller.open();
  assert.deepEqual(b.messages.at(-1), ["engine:open"]);
  assert.equal(a.messages.length, 1);
});

test("an explicit binary takes precedence, keeping staged updates and automatic installation inactive", async t => {
  const f = fixture(t, { external: " user-command " });
  const win = f.add();
  await f.controller.activate(f.bridge, () => assert.fail("External engine must not be replaced"));
  assert.equal(resolveBackendBinary(f.repoRoot), "user-command");
  assert.equal(f.controller.isManaged(f.file), false);
  for (const action of ["status", "check", "configure", "apply", "defer", "rollback"]) {
    const status = await f.call(win, action, undefined, { auto: true });
    assert.equal(status.external, true);
    assert.equal(status.auto, false);
    assert.equal(status.canApply, false);
    assert.equal(status.canRollback, false);
  }
  assert.equal(f.notices.length, 0);
});

test("all ACP bridges, including a bot created before activation, start the selected engine", async t => {
  const f = fixture(t);
  const main = new AcpBridge(f.repoRoot);
  const bot = new AcpBridge(f.repoRoot, { grokHome: path.join(f.repoRoot, "bot") });
  const starts = [];
  t.mock.method(require("node:child_process"), "spawn", (file, args, { env }) => {
    starts.push([file, env.GROK_HOME]);
    const proc = new EventEmitter();
    proc.stdin = new PassThrough();
    proc.stdout = new PassThrough();
    proc.stderr = new PassThrough();
    proc.stdin.once("data", chunk => {
      const { id } = JSON.parse(chunk);
      proc.stdout.write(JSON.stringify({ id, result: { protocolVersion: 1 } }) + "\n");
    });
    queueMicrotask(() => proc.emit("spawn"));
    return proc;
  });
  const selected = [];
  await f.controller.activate(main, () => selected.push(main.binaryPath));
  await bot.ensureStarted();
  assert.deepEqual(selected, [f.file]);
  assert.deepEqual(starts.map(([file]) => file), [f.file, f.file]);
  assert.equal(starts[1][1], bot.grokHome);
  assert.equal(f.controller.isManaged(f.file), true);
  assert.equal(new AcpBridge(f.repoRoot).binaryPath, f.file);
  assert.notEqual(resolveBackendBinary(f.repoRoot + "-other"), f.file);
  process.env.STARK_BACKEND_BIN = "custom";
  assert.equal(resolveBackendBinary(f.repoRoot), "custom");
  main.shutdown();
  bot.shutdown();
});

test("preload exposes actions and removable listeners without passing privileged IPC events", t => {
  const { electron: { stark, ipcRenderer } } = fixture(t);
  const invocations = [];
  ipcRenderer.invoke = (...args) => invocations.push(args);
  stark.engineUpdateStatus();
  stark.engineUpdateCheck();
  stark.engineUpdateConfigure({ auto: false });
  stark.engineUpdateApply({ file: "ignored" });
  stark.engineUpdateDefer();
  stark.engineUpdateRollback();
  assert.deepEqual(invocations, [["engine:status"], ["engine:check"], ["engine:configure", { auto: false }],
    ["engine:apply"], ["engine:defer"], ["engine:rollback"]]);
  invocations.length = 0;
  stark.engineUpdateStatus("codex");
  stark.engineUpdateCheck("codex");
  stark.engineUpdateConfigure({ source: "official" }, "codex");
  stark.engineUpdateApply("codex");
  stark.engineUpdateDefer("codex");
  stark.engineUpdateRollback("codex");
  assert.deepEqual(invocations, [["codex-update:status"], ["codex-update:check"],
    ["codex-update:configure", { source: "official" }], ["codex-update:apply"],
    ["codex-update:defer"], ["codex-update:rollback"]]);
  const received = [];
  const off = stark.onEngineUpdate((...args) => received.push(args));
  const close = stark.onOpenEngineUpdates((...args) => received.push(args));
  for (let i = 0; i < 2; i++) {
    ipcRenderer.emit("engine:changed", { sender: "private" }, { phase: "updated" });
    ipcRenderer.emit("engine:open", { sender: "private" });
    off();
    close();
  }
  assert.deepEqual(received, [[{ phase: "updated" }], []]);
});
