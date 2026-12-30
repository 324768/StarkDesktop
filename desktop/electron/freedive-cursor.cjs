const { BrowserWindow, screen } = require("electron");

/**
 * Freedive Live Drop Cursor (1:1 match to Freefall's glossy red-orange teardrop cursor).
 * Tracks the real mouse pointer smoothly and morphs across Freefall's 7 states:
 *   idle | listening | thinking | working | paused | error | done
 * Never intercepts mouse clicks (setIgnoreMouseEvents(true)) so users and live injection
 * click straight through it cleanly.
 */
class FreediveDropCursor {
  constructor() {
    this.win = null;
    this.followTimer = null;
    this.resetTimer = null;
    this.state = "idle";
    this.followInIdle = false;
    this.lastX = -1;
    this.lastY = -1;
    this.size = 76;
    this.hotspotX = 16;
    this.hotspotY = 14;
  }

  setFollowInIdle(enabled) {
    this.followInIdle = Boolean(enabled);
    if (!this.followInIdle && (this.state === "idle" || this.state === "listening")) {
      this.hide();
    } else if (this.followInIdle) {
      this.show(this.state || "idle");
    }
  }

  _buildHtml() {
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    overflow: hidden; background: transparent;
    pointer-events: none; user-select: none;
  }
  .stage {
    position: relative; width: 76px; height: 76px;
    display: flex; align-items: center; justify-content: center;
  }
  .ring {
    position: absolute; left: 26px; top: 26px;
    width: 24px; height: 24px; border-radius: 50%;
    border: 2px solid rgba(255, 79, 26, 0.55);
    opacity: 0; pointer-events: none;
    transform: translate(-50%, -50%) scale(0.8);
  }
  .drop-wrap {
    position: absolute; left: 10px; top: 8px;
    width: 34px; height: 34px;
    transform-origin: 6px 6px;
    transition: filter 160ms ease, transform 180ms ease;
    filter: drop-shadow(0 5px 10px rgba(242, 62, 16, 0.42));
  }
  .badge {
    position: absolute; left: 29px; top: 29px;
    width: 15px; height: 15px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    opacity: 0; transform: scale(0.5);
    transition: opacity 150ms ease, transform 150ms ease;
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.25);
  }
  /* States */
  body[data-state="idle"] .drop-wrap {
    opacity: 0.72;
    animation: float-idle 2.8s ease-in-out infinite;
  }
  body[data-state="listening"] .ring.r1 {
    animation: listen-ring 1.5s ease-out infinite;
  }
  body[data-state="listening"] .ring.r2 {
    animation: listen-ring 1.5s ease-out 0.55s infinite;
  }
  body[data-state="thinking"] .drop-wrap {
    animation: shimmer-think 1.1s ease-in-out infinite;
    filter: drop-shadow(0 0 12px rgba(255, 112, 42, 0.78)) drop-shadow(0 4px 10px rgba(242, 62, 16, 0.35));
  }
  body[data-state="working"] .ring.r1 {
    border-color: rgba(255, 92, 32, 0.85);
    animation: click-pulse 0.75s ease-out infinite;
  }
  body[data-state="working"] .drop-wrap {
    animation: act-bob 0.55s ease-in-out infinite;
    filter: drop-shadow(0 0 10px rgba(255, 76, 20, 0.72));
  }
  body[data-state="paused"] .drop-wrap {
    filter: hue-rotate(30deg) saturate(1.1) brightness(1.08) drop-shadow(0 4px 8px rgba(217, 119, 6, 0.4));
  }
  body[data-state="paused"] .badge {
    opacity: 1; transform: scale(1); background: #d97706;
  }
  body[data-state="error"] .drop-wrap {
    animation: err-shake 0.45s ease-in-out;
    filter: hue-rotate(-14deg) saturate(1.2) drop-shadow(0 5px 10px rgba(220, 38, 38, 0.55));
  }
  body[data-state="error"] .badge {
    opacity: 1; transform: scale(1); background: #dc2626;
  }
  body[data-state="done"] .drop-wrap {
    filter: drop-shadow(0 0 12px rgba(22, 163, 74, 0.55)) drop-shadow(0 4px 10px rgba(242, 62, 16, 0.32));
  }
  body[data-state="done"] .badge {
    opacity: 1; transform: scale(1); background: #16a34a;
  }

  @keyframes float-idle {
    0%, 100% { transform: translate(0, 0) scale(1); }
    50% { transform: translate(0, -1.6px) scale(1.03); }
  }
  @keyframes listen-ring {
    0% { opacity: 0.85; transform: translate(-50%, -50%) scale(0.75); }
    100% { opacity: 0; transform: translate(-50%, -50%) scale(2.45); }
  }
  @keyframes shimmer-think {
    0%, 100% { transform: scale(1) rotate(0deg); opacity: 0.96; }
    50% { transform: scale(1.1) rotate(-4deg); opacity: 1; }
  }
  @keyframes act-bob {
    0%, 100% { transform: translate(0, 0) scale(1); }
    40% { transform: translate(-1px, -1px) scale(0.92); }
  }
  @keyframes click-pulse {
    0% { opacity: 0.95; transform: translate(-50%, -50%) scale(0.5); }
    100% { opacity: 0; transform: translate(-50%, -50%) scale(2.1); }
  }
  @keyframes err-shake {
    0%, 100% { transform: translateX(0); }
    20% { transform: translateX(-4px); }
    45% { transform: translateX(4px); }
    70% { transform: translateX(-2.5px); }
    90% { transform: translateX(2px); }
  }
</style>
</head>
<body data-state="idle">
  <div class="stage">
    <div class="ring r1"></div>
    <div class="ring r2"></div>
    <div class="drop-wrap">
      <svg width="34" height="34" viewBox="0 0 40 40" fill="none">
        <defs>
          <radialGradient id="ffDrop" cx="38%" cy="32%" r="72%">
            <stop offset="0%" stop-color="#ff8a50"/>
            <stop offset="38%" stop-color="#ff4b1f"/>
            <stop offset="82%" stop-color="#e52e0d"/>
            <stop offset="100%" stop-color="#b81d06"/>
          </radialGradient>
          <radialGradient id="ffGloss" cx="35%" cy="28%" r="48%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.88"/>
            <stop offset="65%" stop-color="#ffd5c2" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <!-- Glossy Freefall teardrop pointer pointing toward top-left (6,6) -->
        <path d="M5.5 5.5 L26.5 11.8 C33.5 14.0 36.2 21.8 32.1 28.1 C28.0 34.4 19.6 35.4 14.2 30.2 C11.1 27.2 9.6 22.8 8.3 17.5 Z"
              fill="url(#ffDrop)" stroke="rgba(255,255,255,0.45)" stroke-width="0.9"/>
        <!-- Specular glass highlight bubble -->
        <ellipse cx="22.8" cy="19.6" rx="6.6" ry="4.4" transform="rotate(-38 22.8 19.6)" fill="url(#ffGloss)"/>
        <circle cx="17.8" cy="14.2" r="1.4" fill="rgba(255,255,255,0.82)"/>
      </svg>
    </div>
    <div class="badge" id="badge"></div>
  </div>
  <script>
    window.__setDropState = (st) => {
      document.body.setAttribute('data-state', st || 'idle');
      const badge = document.getElementById('badge');
      if (st === 'done') {
        badge.innerHTML = '<svg width="9" height="9" viewBox="0 0 12 12" fill="none"><path d="M2.2 6.2L4.9 8.9L9.8 3.5" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      } else if (st === 'error') {
        badge.innerHTML = '<svg width="9" height="9" viewBox="0 0 12 12" fill="none"><path d="M6 2.5V6.7" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="6" cy="9.2" r="1" fill="#fff"/></svg>';
      } else if (st === 'paused') {
        badge.innerHTML = '<svg width="8" height="8" viewBox="0 0 12 12" fill="none"><rect x="2.5" y="2" width="2.4" height="8" rx="1" fill="#fff"/><rect x="7.1" y="2" width="2.4" height="8" rx="1" fill="#fff"/></svg>';
      } else {
        badge.innerHTML = '';
      }
    };
  </script>
</body>
</html>`;
  }

  show(initialState = "idle") {
    this.state = initialState;
    if (this.win && !this.win.isDestroyed()) {
      this.setState(initialState);
      if (!this.win.isVisible()) this.win.showInactive();
      this._startFollowing();
      return;
    }

    const pt = screen.getCursorScreenPoint();
    const win = new BrowserWindow({
      width: this.size,
      height: this.size,
      x: Math.round(pt.x - this.hotspotX + 10),
      y: Math.round(pt.y - this.hotspotY + 10),
      transparent: true,
      frame: false,
      hasShadow: false,
      resizable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    win.setIgnoreMouseEvents(true, { forward: true });
    if (process.platform === "darwin") {
      try {
        // Screen-saver level floats above all normal windows; keep visible across Spaces
        // without changing app Dock activation policy.
        win.setAlwaysOnTop(true, "screen-saver");
        win.setVisibleOnAllWorkspaces(true);
      } catch {}
    }

    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(this._buildHtml())}`);
    win.webContents.once("did-finish-load", () => {
      if (win.isDestroyed()) return;
      this.setState(this.state);
      win.showInactive();
    });
    win.on("closed", () => {
      if (this.win === win) this.win = null;
      this._stopFollowing();
    });

    this.win = win;
    this._startFollowing();
  }

  setState(nextState) {
    this.state = nextState || "idle";
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    const activeStates = new Set(["thinking", "working", "paused", "error", "done"]);
    if (!this.followInIdle && !activeStates.has(this.state)) {
      this.hide();
      return;
    }
    if (!this.win || this.win.isDestroyed()) {
      this.show(this.state);
      return;
    }
    if (!this.win.isVisible()) {
      this.win.showInactive();
      this._startFollowing();
    }
    this.win.webContents
      .executeJavaScript(`window.__setDropState && window.__setDropState(${JSON.stringify(this.state)});`)
      .catch(() => {});
    if (this.state === "done" || this.state === "error") {
      this.resetTimer = setTimeout(() => {
        this.setState("idle");
      }, 2400);
    }
  }

  _startFollowing() {
    if (this.followTimer) return;
    this.followTimer = setInterval(() => {
      if (!this.win || this.win.isDestroyed()) {
        this._stopFollowing();
        return;
      }
      const pt = screen.getCursorScreenPoint();
      const tx = Math.round(pt.x - this.hotspotX + 10);
      const ty = Math.round(pt.y - this.hotspotY + 10);
      if (tx !== this.lastX || ty !== this.lastY) {
        this.lastX = tx;
        this.lastY = ty;
        this.win.setPosition(tx, ty, false);
      }
    }, 16);
  }

  _stopFollowing() {
    if (this.followTimer) {
      clearInterval(this.followTimer);
      this.followTimer = null;
    }
  }

  hide() {
    this._stopFollowing();
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
      this.win = null;
    }
  }
}

module.exports = { FreediveDropCursor };
