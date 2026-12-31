const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { Notification, ipcMain } = require("electron");
const { resolveBackendBinary, selectManagedBackend } = require("./acp-bridge.cjs");
const { EngineUpdates } = require("./engine-updates.cjs");

function createEngineController({ repoRoot, stateDir, windows, createWindow, desktopVersion, silent }) {
  const renderer = pathToFileURL(path.join(__dirname, "../dist/index.html")).href;
  const notifications = new Set();
  let startupNotice;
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
    if (!views.length) startupNotice = state.notice;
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
  function register() {
    const handlers = {
      status: () => {
        const snapshot = service.status();
        if (startupNotice) snapshot.notice = startupNotice;
        startupNotice = undefined;
        return snapshot;
      },
      check: () => service.check(),
      configure: patch => service.configure(patch),
      apply: () => service.apply(),
      defer: () => service.defer(),
      rollback: () => service.rollback(),
    };
    for (const [name, handle] of Object.entries(handlers)) {
      ipcMain.handle("engine:" + name, (event, ...args) => {
        const win = [...windows].find(w => trusted(w) && w.webContents === event.sender);
        if (!win || event.senderFrame !== event.sender.mainFrame) throw new Error("仅允许 Stark 主窗口管理引擎");
        return handle(...args);
      });
    }
  }
  function activate(bridge, onSelect) {
    return service.boot({
      select(file) {
        managed = file;
        selectManagedBackend(repoRoot, file);
        bridge.binaryPath = resolveBackendBinary(repoRoot);
        onSelect();
      },
      start: async () => {
        let timer;
        try {
          return await Promise.race([bridge.ensureStarted(), new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error("引擎启动验证超时")), 30000);
          })]);
        } finally {
          clearTimeout(timer);
        }
      },
      stop: () => bridge.shutdown(),
    });
  }
  return {
    open, register, activate,
    isManaged: file => Boolean(managed && file === managed),
    schedule: file => service.schedule(file),
    dispose: () => service.dispose(),
  };
}

module.exports = { createEngineController };
