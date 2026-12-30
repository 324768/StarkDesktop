const { app, BrowserWindow, ipcMain, nativeImage, screen } = require("electron");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const freefallService = require("./freefall-service.cjs");
const providerService = require("./provider-service.cjs");

const DESKTOP_ROOT = path.resolve(__dirname, "..");
const STATE_DIR = path.join(os.homedir(), ".stark");
const STATE_FILE = path.join(STATE_DIR, "desktop-state.json");
const BRIDGE_FILE = path.join(STATE_DIR, "freedive-bridge.json");
const FREEDIVE_DOCK_ICONS_DIR = path.join(STATE_DIR, "freedive-dock-icons");
const DOCK_ICON_PATH = path.join(DESKTOP_ROOT, "assets", "freedive-dock-icon.png");

function resolveLocalDockIconPath() {
  try {
    const st = readLocalDesktopState();
    const sd = st.skydive || {};
    const activeId = typeof sd.dockIconId === "string" ? sd.dockIconId : "builtin:freedive";
    if (activeId.startsWith("custom-")) {
      const list = Array.isArray(sd.customDockIcons) ? sd.customDockIcons : [];
      const entry = list.find((item) => item && item.id === activeId);
      if (entry && entry.fileName) {
        const customPath = path.join(FREEDIVE_DOCK_ICONS_DIR, path.basename(entry.fileName));
        if (fs.existsSync(customPath)) return customPath;
      }
    }
  } catch {}
  return DOCK_ICON_PATH;
}

function applyFreediveDockIcon(iconPath) {
  if (process.platform !== "darwin" || !app.dock) return;
  try {
    const target = iconPath && fs.existsSync(iconPath) ? iconPath : resolveLocalDockIconPath();
    if (target && fs.existsSync(target)) {
      const img = nativeImage.createFromPath(target);
      if (!img.isEmpty()) app.dock.setIcon(img);
    }
  } catch {}
}

app.setName("Freedive");

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let overlayWin = null;
let sseReq = null;
let sseRetryTimer = null;
let quitting = false;

function readBridgeInfo() {
  try {
    if (!fs.existsSync(BRIDGE_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(BRIDGE_FILE, "utf8"));
    if (parsed && parsed.port && parsed.token) return parsed;
  } catch {}
  return null;
}

function readLocalDesktopState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    }
  } catch {}
  return { theme: "light", skydive: {} };
}

function bridgeRequest(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const info = readBridgeInfo();
    if (!info) return reject(new Error("S.T.A.R.K. 主程序未运行"));
    const payload = body !== undefined ? JSON.stringify(body) : "";
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: info.port,
        path: urlPath,
        method,
        headers: {
          Authorization: `Bearer ${info.token}`,
          ...(payload
            ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }
            : {}),
        },
        timeout: 10 * 60 * 1000,
      },
      (res) => {
        let data = "";
        res.on("data", (c) => {
          data += String(c || "");
        });
        res.on("end", () => {
          try {
            resolve(data ? JSON.parse(data) : { ok: res.statusCode < 400 });
          } catch {
            resolve({ ok: res.statusCode < 400 });
          }
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function sendToOverlay(channel, payload) {
  if (overlayWin && !overlayWin.isDestroyed()) {
    overlayWin.webContents.send(channel, payload);
  }
}

function focusOverlay() {
  if (!overlayWin || overlayWin.isDestroyed()) return;
  try {
    overlayWin.setAlwaysOnTop(true, "floating");
  } catch {}
  if (!overlayWin.isVisible()) overlayWin.show();
  overlayWin.moveTop();
  overlayWin.focus();
}

function connectBridgeSse() {
  if (quitting) return;
  if (sseReq) {
    try {
      sseReq.destroy();
    } catch {}
    sseReq = null;
  }
  const info = readBridgeInfo();
  if (!info) {
    sseRetryTimer = setTimeout(connectBridgeSse, 1500);
    return;
  }

  const req = http.get(
    {
      hostname: "127.0.0.1",
      port: info.port,
      path: `/events?token=${encodeURIComponent(info.token)}`,
      headers: { Accept: "text/event-stream" },
    },
    (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        if (!quitting) sseRetryTimer = setTimeout(connectBridgeSse, 1500);
        return;
      }
      let buf = "";
      res.on("data", (chunk) => {
        buf += String(chunk || "");
        const parts = buf.split("\n\n");
        buf = parts.pop() || "";
        for (const part of parts) {
          const line = part
            .split("\n")
            .find((l) => l.startsWith("data:"));
          if (!line) continue;
          try {
            const msg = JSON.parse(line.slice(5).trim());
            if (msg.type === "status") sendToOverlay("skydive:status", msg.payload);
            else if (msg.type === "config-updated") sendToOverlay("skydive:config-updated", msg.payload);
            else if (msg.type === "task-event") sendToOverlay("skydive:task-event", msg.payload);
            else if (msg.type === "update-progress") sendToOverlay("skydive:update-progress", msg.payload);
            else if (msg.type === "dock-icon-updated") applyFreediveDockIcon(msg.payload?.iconPath);
            else if (msg.type === "focus") focusOverlay();
            else if (msg.type === "quit") {
              quitting = true;
              app.quit();
            }
          } catch {}
        }
      });
      res.on("end", () => {
        if (!quitting) sseRetryTimer = setTimeout(connectBridgeSse, 1500);
      });
    }
  );
  req.on("error", () => {
    if (!quitting) sseRetryTimer = setTimeout(connectBridgeSse, 1500);
  });
  sseReq = req;
}

function createOverlayWindow() {
  const targetDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const workArea = (targetDisplay || screen.getPrimaryDisplay()).workArea;
  const winW = 360;
  const winH = 240;
  const x = Math.round(workArea.x + workArea.width - winW - 28);
  const y = Math.round(workArea.y + 8);

  const win = new BrowserWindow({
    width: winW,
    height: winH,
    x,
    y,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.platform === "darwin") {
    try {
      // Keep Freedive visible across desktops WITHOUT visibleOnFullScreen:true so its Dock icon stays visible!
      win.setVisibleOnAllWorkspaces(true);
      win.setAlwaysOnTop(true, "floating");
    } catch {}
  }

  overlayWin = win;

  if (process.env.ELECTRON_DEV === "1") {
    win.loadURL("http://localhost:5178/?mode=skydive-overlay");
  } else {
    win.loadFile(path.join(DESKTOP_ROOT, "dist", "index.html"), {
      query: { mode: "skydive-overlay" },
    });
  }

  win.webContents.once("did-finish-load", () => focusOverlay());
  win.once("ready-to-show", () => focusOverlay());
  win.on("closed", () => {
    overlayWin = null;
    if (!quitting) {
      quitting = true;
      app.quit();
    }
  });
}

function registerIpc() {
  ipcMain.handle("state:get", async () => {
    try {
      return await bridgeRequest("GET", "/state");
    } catch {
      return readLocalDesktopState();
    }
  });

  ipcMain.handle("skydive:status", async () => {
    try {
      return await bridgeRequest("GET", "/status");
    } catch {
      return { active: true, engine: freefallService.getStatus() };
    }
  });

  ipcMain.handle("skydive:run-task", async (_, text) => {
    // Yield keyboard focus back to desktop/active app so Spotlight (Cmd+Space) & typing land outside Freedive!
    if (overlayWin && !overlayWin.isDestroyed()) {
      setTimeout(() => {
        try {
          if (overlayWin && !overlayWin.isDestroyed()) overlayWin.blur();
        } catch {}
      }, 60);
    }
    try {
      return await bridgeRequest("POST", "/run-task", { text });
    } catch {
      // Fallback if launched standalone without S.T.A.R.K.
      const st = readLocalDesktopState();
      const providerStore = providerService.readProvidersStore();
      return freefallService.runTask({
        text,
        skydiveCfg: st.skydive || {},
        providerStore,
        onEvent: (ev) => sendToOverlay("skydive:task-event", ev),
      });
    }
  });

  ipcMain.handle("skydive:confirm-response", async (_, allow) => {
    try {
      return await bridgeRequest("POST", "/confirm-response", { allow: Boolean(allow) });
    } catch {
      return freefallService.respondConfirm(Boolean(allow));
    }
  });

  ipcMain.handle("skydive:stop-task", async () => {
    try {
      return await bridgeRequest("POST", "/stop-task");
    } catch {
      return freefallService.stopTask();
    }
  });

  ipcMain.handle("skydive:toggle", async (_, forceState) => {
    if (forceState === false) {
      quitting = true;
      try {
        await bridgeRequest("POST", "/stop-task");
      } catch {}
      setTimeout(() => app.quit(), 40);
      return { ok: true, active: false };
    }
    focusOverlay();
    return { ok: true, active: true };
  });

  ipcMain.handle("skydive:install-update", async () => {
    try {
      return await bridgeRequest("POST", "/install-update");
    } catch {
      return await freefallService.installOrUpdate((prog) =>
        sendToOverlay("skydive:update-progress", prog)
      );
    }
  });

  ipcMain.handle("skydive:request-permission", async (_, kind) => {
    try {
      return await bridgeRequest("POST", "/request-permission", { kind });
    } catch {
      return { ok: false, permissions: { screen: false, accessibility: false, microphone: false } };
    }
  });

  ipcMain.handle("skydive:get-bounds", () => {
    if (!overlayWin || overlayWin.isDestroyed()) return null;
    return overlayWin.getBounds();
  });

  ipcMain.on("skydive:move-overlay", (_, x, y) => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const b = overlayWin.getBounds();
      overlayWin.setBounds({ x: Math.round(x), y: Math.round(y), width: b.width, height: b.height }, false);
    }
  });
}

app.on("second-instance", () => focusOverlay());

app.whenReady().then(() => {
  if (process.platform === "darwin" && app.dock) {
    try {
      applyFreediveDockIcon();
      app.dock.show();
    } catch {}
  }

  registerIpc();
  createOverlayWindow();
  connectBridgeSse();

  app.on("activate", () => {
    if (!overlayWin || overlayWin.isDestroyed()) createOverlayWindow();
    else focusOverlay();
  });
});

app.on("before-quit", () => {
  quitting = true;
  if (sseRetryTimer) clearTimeout(sseRetryTimer);
  if (sseReq) {
    try {
      sseReq.destroy();
    } catch {}
  }
  bridgeRequest("POST", "/closed").catch(() => {});
});
