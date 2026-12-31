const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { Notification, ipcMain } = require("electron");
const { resolveBackendBinary, selectManagedBackend } = require("./acp-bridge.cjs");
const { EngineUpdates } = require("./engine-updates.cjs");

const { codexProfile } = require("./codex-updates.cjs");

async function checkedStart(start) {
  let timer;
  try {
    return await Promise.race([start(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("引擎启动验证超时")), 30000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

function createEngineController({ repoRoot, stateDir, windows, createWindow, desktopVersion, silent }) {
  const renderer = pathToFileURL(path.join(__dirname, "../dist/index.html")).href;
  const notifications = new Set();
  const startupNotices = new Map();
  let managed = null;
  const trusted = window => {
    if (window.isDestroyed()) return false;
    const page = window.webContents.getURL().split(/[?#]/)[0];
    return page === renderer || (process.env.ELECTRON_DEV === "1" && page === "http://localhost:5178/");
  };
  function open() {
    const win = [...windows].find(w => trusted(w) && w.isFocused()) || [...windows].find(trusted);
    if (!win) return createWindow({ settings: "about" });
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    win.webContents.send("engine:open");
  }
  function emit(state) {
    const views = [...windows].filter(trusted);
    for (const win of views) win.webContents.send("engine:changed", state);
    if (!state.notice) return;
    if (!views.length) startupNotices.set(state.engine, state.notice);
    if (views.some(w => w.isFocused())) return;
    try {
      if (!Notification.isSupported()) return;
      const { title, body } = state.notice;
      const notification = new Notification({ title, body, silent: silent() });
      notifications.add(notification);
      notification.once("click", () => { notifications.delete(notification); open(); });
      notification.once("close", () => notifications.delete(notification));
      notification.once("failed", () => notifications.delete(notification));
      notification.show();
    } catch {
      // The in-app status and notice remain available when system banners are disabled.
    }
  }
  const service = new EngineUpdates({ repoRoot, stateDir, desktopVersion, emit,
    external: Boolean(process.env.STARK_BACKEND_BIN?.trim()) });
  const codex = new EngineUpdates({ repoRoot, stateDir, desktopVersion, emit, profile: codexProfile,
    external: Boolean(process.env.STARK_CODEX_BIN?.trim()) });
  function registerService(channel, service) {
    const handlers = {
      status: () => {
        const snapshot = service.status();
        if (startupNotices.has(snapshot.engine)) {
          snapshot.notice = startupNotices.get(snapshot.engine);
          startupNotices.delete(snapshot.engine);
        }
        return snapshot;
      },
      check: () => service.check(),
      configure: patch => service.configure(patch),
      apply: () => service.apply(),
      defer: () => service.defer(),
      rollback: () => service.rollback(),
    };
    for (const [name, handle] of Object.entries(handlers)) {
      ipcMain.handle(channel + ":" + name, (event, ...args) => {
        const win = [...windows].find(w => trusted(w) && w.webContents === event.sender);
        if (!win || event.senderFrame !== event.sender.mainFrame) throw new Error("仅允许 Stark 主窗口管理引擎");
        return handle(...args);
      });
    }
  }
  function register() {
    registerService("engine", service);
    registerService("codex-update", codex);
  }
  function activate(bridge, onSelect) {
    return service.boot({
      select(file) {
        managed = file;
        selectManagedBackend(repoRoot, file);
        bridge.binaryPath = resolveBackendBinary(repoRoot);
        onSelect();
      },
      start: () => checkedStart(() => bridge.ensureStarted()),
      stop: () => bridge.shutdown(),
    });
  }
  // Only called during startup, before any client has access to the transport.
  function activateCodex(engine) {
    const original = engine.binaryPath;
    return codex.boot({
      select(file) {
        engine.binaryPath = file || original;
        engine.transport.binaryPath = engine.binaryPath;
      },
      start: () => checkedStart(() => engine.transport.request("account/read", { refreshToken: false })),
      stop: () => engine.shutdown(),
    });
  }
  return {
    open, register, activate, activateCodex,
    isManaged: file => Boolean(managed && file === managed),
    schedule(file, codexFile) {
      service.schedule(file);
      codex.schedule(codexFile);
    },
    dispose() { service.dispose(); codex.dispose(); },
  };
}

module.exports = { createEngineController };
