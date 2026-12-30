const crypto = require("crypto");
const EventEmitter = require("events");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { session, webContents } = require("electron");
const { detectSystemProxyEnv } = require("./acp-bridge.cjs");

const STARK_DIR = path.join(os.homedir(), ".stark");
const BRIDGE_INFO_FILE = path.join(STARK_DIR, "browser-bridge.json");
const SHOTS_DIR = path.join(STARK_DIR, "browser-shots");
const HISTORY_FILE = path.join(STARK_DIR, "browser-history.json");
const DOWNLOADS_FILE = path.join(STARK_DIR, "browser-downloads.json");
const BROWSER_PARTITION = "persist:stark-browser";
const MAX_LOGS_PER_VIEW = 200;
const MAX_HISTORY_ITEMS = 300;
const MAX_DOWNLOAD_ITEMS = 120;

function normalizeBrowserUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s) || /^about:/i.test(s) || /^file:\/\//i.test(s)) {
    return s;
  }
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/.*)?$/i.test(s)) {
    return `http://${s}`;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(s)) {
    return `http://${s}`;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(s)) {
    return `https://${s}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(s)}`;
}

function buildCleanChromeUserAgent(rawUa) {
  const base = String(rawUa || "");
  const cleaned = base
    .replace(/\s*Electron\/[^\s]+/gi, "")
    .replace(/\s*S\.T\.A\.R\.K\.\/[^\s]+/gi, "")
    .replace(/\s*stark-desktop\/[^\s]+/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (cleaned && /Chrome\//i.test(cleaned)) return cleaned;
  return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36";
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class BrowserBridge extends EventEmitter {
  constructor() {
    super();
    this.server = null;
    this.port = null;
    this.token = crypto.randomBytes(32).toString("hex");
    this.sessionConfigured = false;
    this.activeWebContentsId = null;
    this.attachedIds = new Set();
    this.logsByWc = new Map();
    this.waitersForWebview = [];
    this.pickerActiveByWc = new Set();
    this.settings = {
      enabled: true,
      gpcEnabled: false,
      cdpEnabled: false,
      downloadDir: "",
      askBeforeDownload: false,
      siteSettings: {
        camera: "ask",
        microphone: "ask",
        notifications: "ask",
        geolocation: "ask",
      },
      sitePermissions: [],
    };
  }

  applySettings(nextSettings = {}) {
    this.settings = {
      ...this.settings,
      ...(nextSettings || {}),
      siteSettings: {
        ...this.settings.siteSettings,
        ...(nextSettings?.siteSettings || {}),
      },
      sitePermissions: Array.isArray(nextSettings?.sitePermissions)
        ? nextSettings.sitePermissions
        : this.settings.sitePermissions,
    };
    return this.settings;
  }

  _readJsonList(filePath) {
    try {
      if (!fs.existsSync(filePath)) return [];
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _writeJsonList(filePath, list) {
    try {
      fs.mkdirSync(STARK_DIR, { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(list, null, 2), "utf8");
    } catch {
      // ignore
    }
  }

  recordHistory(url, title = "") {
    const cleanUrl = String(url || "").trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return;
    const prev = this._readJsonList(HISTORY_FILE);
    if (prev[0] && prev[0].url === cleanUrl && Date.now() - (prev[0].visitedAt || 0) < 4000) {
      // did-navigate usually arrives before Chromium has the document title.
      const updated = String(title || "").trim().slice(0, 160);
      if (updated && updated !== prev[0].title && updated !== cleanUrl) {
        prev[0].title = updated;
        this._writeJsonList(HISTORY_FILE, prev);
      }
      return prev[0].id;
    }
    const item = {
      id: `bh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      url: cleanUrl,
      title: String(title || cleanUrl).slice(0, 160),
      visitedAt: Date.now(),
    };
    this._writeJsonList(HISTORY_FILE, [item, ...prev].slice(0, MAX_HISTORY_ITEMS));
    return item.id;
  }

  listHistory() {
    return this._readJsonList(HISTORY_FILE);
  }

  deleteHistoryItem(id) {
    const next = this._readJsonList(HISTORY_FILE).filter((x) => x.id !== id);
    this._writeJsonList(HISTORY_FILE, next);
    return next;
  }

  clearHistory() {
    this._writeJsonList(HISTORY_FILE, []);
    return [];
  }

  listDownloads() {
    return this._readJsonList(DOWNLOADS_FILE);
  }

  deleteDownloadItem(id) {
    const next = this._readJsonList(DOWNLOADS_FILE).filter((x) => x.id !== id);
    this._writeJsonList(DOWNLOADS_FILE, next);
    return next;
  }

  clearDownloads() {
    this._writeJsonList(DOWNLOADS_FILE, []);
    return [];
  }

  async clearBrowsingData() {
    const ses = session.fromPartition(BROWSER_PARTITION);
    await Promise.allSettled([
      ses.clearStorageData(),
      ses.clearCache(),
      ses.clearHostResolverCache(),
      ses.clearAuthCache(),
    ]);
    this.clearHistory();
    this.clearDownloads();
    return { ok: true };
  }

  listExtensions() {
    const ses = session.fromPartition(BROWSER_PARTITION);
    try {
      const exts = ses.extensions?.getAllExtensions
        ? ses.extensions.getAllExtensions()
        : typeof ses.getAllExtensions === "function"
          ? ses.getAllExtensions()
          : [];
      return exts.map((ext) => ({
        id: ext.id,
        name: ext.name || ext.id,
        version: ext.version || "",
        path: ext.path || "",
        description: ext.manifest?.description || "",
      }));
    } catch {
      return [];
    }
  }

  async loadExtension(dirPath) {
    const ses = session.fromPartition(BROWSER_PARTITION);
    if (!dirPath || !fs.existsSync(dirPath)) {
      return { ok: false, error: "请选择有效的 Chrome 扩展目录（含 manifest.json）" };
    }
    try {
      const ext = ses.extensions?.loadExtension
        ? await ses.extensions.loadExtension(dirPath, { allowFileAccess: true })
        : await ses.loadExtension(dirPath, { allowFileAccess: true });
      return { ok: true, id: ext.id, extensions: this.listExtensions() };
    } catch (e) {
      return { ok: false, error: e?.message || "加载扩展程序失败" };
    }
  }

  async removeExtension(extId) {
    const ses = session.fromPartition(BROWSER_PARTITION);
    try {
      if (ses.extensions?.removeExtension) {
        ses.extensions.removeExtension(extId);
      } else if (typeof ses.removeExtension === "function") {
        ses.removeExtension(extId);
      }
      return { ok: true, extensions: this.listExtensions() };
    } catch (e) {
      return { ok: false, error: e?.message || "移除扩展程序失败" };
    }
  }

  configureSession() {
    if (this.sessionConfigured) return;
    this.sessionConfigured = true;

    const ses = session.fromPartition(BROWSER_PARTITION);
    const cleanUa = buildCleanChromeUserAgent(ses.getUserAgent());
    ses.setUserAgent(cleanUa);

    // Apply system proxy if present (e.g. macOS local proxy), always bypassing localhost
    try {
      const env = detectSystemProxyEnv();
      const proxyUrl = env.https_proxy || env.HTTPS_PROXY || env.http_proxy || env.HTTP_PROXY;
      if (proxyUrl) {
        const parsed = new URL(proxyUrl);
        const hostPort = `${parsed.hostname}:${parsed.port}`;
        ses
          .setProxy({
            proxyRules: `http=${hostPort};https=${hostPort}`,
            proxyBypassRules: "localhost,127.0.0.1,::1,*.local,<local>",
          })
          .catch(() => {});
      }
    } catch {
      // ignore proxy config error
    }

    // Capture failed HTTP responses (>=400) per webview + Global Privacy Control (Sec-GPC)
    try {
      ses.webRequest.onBeforeSendHeaders({ urls: ["http://*/*", "https://*/*"] }, (details, callback) => {
        const headers = { ...(details.requestHeaders || {}) };
        if (this.settings.gpcEnabled) {
          headers["Sec-GPC"] = "1";
        }
        callback({ requestHeaders: headers });
      });

      ses.setPermissionRequestHandler((_wc, permission, callback) => {
        const site = this.settings.siteSettings || {};
        if (permission === "media" || permission === "camera" || permission === "microphone") {
          const policy =
            permission === "camera"
              ? site.camera
              : permission === "microphone"
                ? site.microphone
                : site.camera === "block" && site.microphone === "block"
                  ? "block"
                  : site.camera === "allow" || site.microphone === "allow"
                    ? "allow"
                    : "ask";
          callback(policy !== "block");
          return;
        }
        if (permission === "notifications") {
          callback(site.notifications === "allow");
          return;
        }
        if (permission === "geolocation") {
          callback(site.geolocation === "allow");
          return;
        }
        callback(true);
      });

      ses.on("will-download", (_event, item) => {
        const fileName = item.getFilename();
        const url = item.getURL();
        const customDir = this.settings.downloadDir;
        if (!this.settings.askBeforeDownload && customDir && fs.existsSync(customDir)) {
          try {
            item.setSavePath(path.join(customDir, fileName));
          } catch {
            // fallback to Electron default
          }
        }
        const dlId = `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        item.once("done", (_evt, state) => {
          const rec = {
            id: dlId,
            fileName,
            url,
            savePath: item.getSavePath() || "",
            totalBytes: item.getTotalBytes() || 0,
            state,
            finishedAt: Date.now(),
          };
          const prev = this._readJsonList(DOWNLOADS_FILE);
          this._writeJsonList(DOWNLOADS_FILE, [rec, ...prev].slice(0, MAX_DOWNLOAD_ITEMS));
        });
      });

      ses.webRequest.onCompleted({ urls: ["http://*/*", "https://*/*"] }, (details) => {
        if (!details || !details.webContentsId) return;
        if (details.statusCode >= 400) {
          this.appendLog(details.webContentsId, {
            source: "network",
            level: details.statusCode >= 500 ? "error" : "warn",
            statusCode: details.statusCode,
            method: details.method || "GET",
            url: details.url || "",
            text: `HTTP ${details.statusCode} ${details.method || "GET"} ${details.url || ""}`,
          });
        }
      });

      ses.webRequest.onErrorOccurred({ urls: ["http://*/*", "https://*/*"] }, (details) => {
        if (!details || !details.webContentsId) return;
        const err = String(details.error || "");
        if (err === "net::ERR_ABORTED" || err === "net::ERR_CACHE_MISS") return;
        this.appendLog(details.webContentsId, {
          source: "network",
          level: "error",
          url: details.url || "",
          text: `Network error ${err}: ${details.method || "GET"} ${details.url || ""}`,
        });
      });
    } catch {
      // ignore webRequest hook failure
    }
  }

  attachWebContents(wc) {
    if (!wc || wc.isDestroyed()) return;
    if (this.attachedIds.has(wc.id)) return;
    this.attachedIds.add(wc.id);
    this.activeWebContentsId = wc.id;

    // Open target="_blank" and window.open() inside the same built-in browser view
    wc.setWindowOpenHandler(({ url }) => {
      if (url && /^https?:\/\//i.test(url)) {
        wc.loadURL(url).catch(() => {});
      }
      return { action: "deny" };
    });

    // Capture console warnings and errors
    wc.on("console-message", (_evt, level, message, line, sourceId) => {
      // Electron console levels: 0=verbose, 1=info, 2=warning, 3=error
      if (level < 2) return;
      const loc = sourceId ? ` (${sourceId}${line ? `:${line}` : ""})` : "";
      this.appendLog(wc.id, {
        source: "console",
        level: level >= 3 ? "error" : "warn",
        text: `${String(message || "").trim()}${loc}`,
        url: sourceId || "",
      });
    });

    wc.on("did-fail-load", (_evt, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (errorCode === -3) return; // ERR_ABORTED on fast navigation
      if (!isMainFrame) return;
      this.appendLog(wc.id, {
        source: "load",
        level: "error",
        url: validatedURL || "",
        text: `Page load failed (${errorCode} ${errorDescription}): ${validatedURL || ""}`,
      });
    });

    wc.on("did-start-navigation", (_evt, _url, isInPlace, isMainFrame) => {
      if (isMainFrame && !isInPlace) {
        this.pickerActiveByWc.delete(wc.id);
      }
    });

    let visitId;
    wc.on("did-navigate", (_evt, navUrl) => {
      visitId = this.recordHistory(navUrl, wc.getTitle());
    });

    wc.on("did-navigate-in-page", (_evt, navUrl, isMainFrame) => {
      if (isMainFrame) visitId = this.recordHistory(navUrl, wc.getTitle());
    });

    wc.on("page-title-updated", (_evt, title) => {
      // Background tabs can change titles long after navigation. An update
      // must never create a new visit, especially after clearing history.
      const updated = String(title || "").trim().slice(0, 160);
      if (!visitId || !updated) return;
      const history = this.listHistory();
      const visit = history.find(h => h.id === visitId && h.url === wc.getURL());
      if (visit && updated !== visit.title && updated !== visit.url) {
        visit.title = updated;
        this._writeJsonList(HISTORY_FILE, history);
      }
    });

    wc.on("destroyed", () => {
      this.attachedIds.delete(wc.id);
      this.logsByWc.delete(wc.id);
      this.pickerActiveByWc.delete(wc.id);
      if (this.activeWebContentsId === wc.id) {
        const remaining = Array.from(this.attachedIds);
        this.activeWebContentsId = remaining.length > 0 ? remaining[remaining.length - 1] : null;
      }
    });

    // Wake any MCP browser_open calls waiting for the <webview> to mount
    if (this.waitersForWebview.length > 0) {
      const list = this.waitersForWebview.splice(0, this.waitersForWebview.length);
      for (const resolve of list) {
        try {
          resolve(wc);
        } catch {
          // ignore
        }
      }
    }
  }

  setActiveWebContentsId(wcId) {
    const id = Number(wcId);
    if (!id) {
      this.activeWebContentsId = null;
      return { ok: true, webContentsId: null };
    }
    const wc = webContents.fromId(id);
    if (wc && !wc.isDestroyed()) {
      this.attachWebContents(wc);
      this.activeWebContentsId = id;
      return { ok: true, webContentsId: id };
    }
    return { ok: false };
  }

  clearActiveWebContents() {
    this.activeWebContentsId = null;
    return { ok: true };
  }

  getTargetWebContents(wcId) {
    if (wcId) {
      const explicit = webContents.fromId(Number(wcId));
      if (explicit && !explicit.isDestroyed()) {
        this.attachWebContents(explicit);
        return explicit;
      }
    }
    if (this.activeWebContentsId) {
      const active = webContents.fromId(this.activeWebContentsId);
      if (active && !active.isDestroyed()) return active;
    }
    for (const id of Array.from(this.attachedIds).reverse()) {
      const wc = webContents.fromId(id);
      if (wc && !wc.isDestroyed()) {
        this.activeWebContentsId = id;
        return wc;
      }
    }
    const all = webContents.getAllWebContents();
    for (let i = all.length - 1; i >= 0; i--) {
      const wc = all[i];
      if (!wc.isDestroyed() && wc.getType() === "webview") {
        this.attachWebContents(wc);
        return wc;
      }
    }
    return null;
  }

  appendLog(wcId, entry) {
    const id = Number(wcId);
    if (!id) return;
    let list = this.logsByWc.get(id);
    if (!list) {
      list = [];
      this.logsByWc.set(id, list);
    }
    const record = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      source: entry.source || "console",
      level: entry.level || "error",
      text: String(entry.text || "").slice(0, 2000),
      url: entry.url || "",
      statusCode: entry.statusCode,
    };
    list.push(record);
    if (list.length > MAX_LOGS_PER_VIEW) {
      list.splice(0, list.length - MAX_LOGS_PER_VIEW);
    }
    const errorCount = list.filter((x) => x.level === "error").length;
    const warnCount = list.filter((x) => x.level === "warn").length;
    this.emit("logs-updated", { webContentsId: id, errorCount, warnCount, total: list.length });
  }

  getLogs(wcId, opts = {}) {
    const wc = this.getTargetWebContents(wcId);
    const id = wc ? wc.id : Number(wcId) || this.activeWebContentsId;
    const raw = (id && this.logsByWc.get(id)) || [];
    const filtered = opts.onlyErrors ? raw.filter((x) => x.level === "error") : raw;
    const items = filtered.slice(-100);
    if (opts.clear && id) {
      this.logsByWc.set(id, []);
      this.emit("logs-updated", { webContentsId: id, errorCount: 0, warnCount: 0, total: 0 });
    }
    return {
      ok: true,
      webContentsId: id || null,
      url: wc && !wc.isDestroyed() ? wc.getURL() : "",
      total: items.length,
      errorCount: items.filter((x) => x.level === "error").length,
      warnCount: items.filter((x) => x.level === "warn").length,
      logs: items,
    };
  }

  clearLogs(wcId) {
    const wc = this.getTargetWebContents(wcId);
    const id = wc ? wc.id : Number(wcId) || this.activeWebContentsId;
    if (id) {
      this.logsByWc.set(id, []);
      this.emit("logs-updated", { webContentsId: id, errorCount: 0, warnCount: 0, total: 0 });
    }
    return { ok: true };
  }

  waitForWebviewMount(timeoutMs = 10000) {
    const existing = this.getTargetWebContents();
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waitersForWebview.indexOf(onMounted);
        if (idx >= 0) this.waitersForWebview.splice(idx, 1);
        const retry = this.getTargetWebContents();
        if (retry) return resolve(retry);
        reject(new Error("内置浏览器未能及时就绪，请检查 S.T.A.R.K. Desktop 窗口是否已打开。"));
      }, timeoutMs);
      const onMounted = (wc) => {
        clearTimeout(timer);
        resolve(wc);
      };
      this.waitersForWebview.push(onMounted);
    });
  }

  waitForLoad(wc, timeoutMs = 12000) {
    if (!wc || wc.isDestroyed()) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (!wc.isDestroyed()) {
          wc.removeListener("did-stop-loading", onStop);
          wc.removeListener("did-fail-load", onFail);
        }
        resolve();
      };
      const onStop = () => setTimeout(finish, 260);
      const onFail = (_evt, code, _desc, _url, isMain) => {
        if (isMain && code !== -3) finish();
      };
      const timer = setTimeout(finish, timeoutMs);
      wc.on("did-stop-loading", onStop);
      wc.on("did-fail-load", onFail);
      if (!wc.isLoading()) {
        setTimeout(() => {
          if (!wc.isDestroyed() && !wc.isLoading()) finish();
        }, 450);
      }
    });
  }

  async openUrl(rawUrl) {
    const url = normalizeBrowserUrl(rawUrl);
    if (!url) throw new Error("URL 不能为空");

    // Ask renderer to open / focus the built-in browser tab with this URL
    this.emit("open-request", { url });

    const existing = this.getTargetWebContents();
    let wc = existing;
    if (!wc) {
      wc = await this.waitForWebviewMount(10000);
      // Give renderer a beat to set src or loadURL
      await delay(250);
    }

    if (!wc || wc.isDestroyed()) {
      throw new Error("内置浏览器视图不可用");
    }

    const currentUrl = wc.getURL();
    if (currentUrl !== url) {
      try {
        await wc.loadURL(url);
      } catch (err) {
        // ERR_ABORTED can occur when renderer concurrently navigated to the same URL
        if (!String(err?.message || "").includes("ERR_ABORTED")) {
          throw err;
        }
      }
    }
    await this.waitForLoad(wc, 12000);

    return {
      ok: true,
      url: wc.isDestroyed() ? url : wc.getURL() || url,
      title: wc.isDestroyed() ? "" : wc.getTitle() || "",
      webContentsId: wc.id,
    };
  }

  async snapshot(params = {}) {
    const wc = this.getTargetWebContents(params.webContentsId);
    if (!wc) {
      throw new Error("当前未打开内置浏览器，请先调用 browser_open 打开目标网页。");
    }
    const maxElements = Math.max(10, Math.min(200, Number(params.maxElements) || 80));
    const maxTextChars = Math.max(500, Math.min(16000, Number(params.maxTextChars) || 5000));

    const script = `(() => {
      const maxElements = ${maxElements};
      const maxTextChars = ${maxTextChars};
      const prev = document.querySelectorAll('[data-stark-ref]');
      for (const el of prev) el.removeAttribute('data-stark-ref');

      const isVisible = (el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return false;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
        return true;
      };

      const selector = [
        'a[href]',
        'button',
        'input:not([type="hidden"])',
        'textarea',
        'select',
        'summary',
        '[role="button"]',
        '[role="link"]',
        '[role="textbox"]',
        '[role="searchbox"]',
        '[role="combobox"]',
        '[role="tab"]',
        '[role="menuitem"]',
        '[role="checkbox"]',
        '[role="switch"]',
        '[contenteditable="true"]'
      ].join(',');

      const nodes = Array.from(document.querySelectorAll(selector));
      const elements = [];
      let counter = 0;

      for (const el of nodes) {
        if (elements.length >= maxElements) break;
        if (!isVisible(el)) continue;
        counter += 1;
        const ref = 'e' + counter;
        el.setAttribute('data-stark-ref', ref);
        const rect = el.getBoundingClientRect();
        const tag = el.tagName.toLowerCase();
        const role = el.getAttribute('role') || '';
        const type = (el.getAttribute('type') || '').toLowerCase();
        const aria = el.getAttribute('aria-label') || el.getAttribute('title') || '';
        const placeholder = el.getAttribute('placeholder') || '';
        const rawText = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
        const val = (tag === 'input' || tag === 'textarea' || tag === 'select')
          ? (type === 'password' ? '***' : String(el.value || '').slice(0, 120))
          : '';
        const href = tag === 'a' ? (el.getAttribute('href') || '').slice(0, 180) : '';
        const inViewport = rect.bottom >= 0 && rect.top <= window.innerHeight && rect.right >= 0 && rect.left <= window.innerWidth;
        elements.push({
          ref,
          tag,
          role: role || undefined,
          type: type || undefined,
          label: (aria || rawText || placeholder || el.getAttribute('name') || '').slice(0, 120),
          placeholder: placeholder ? placeholder.slice(0, 80) : undefined,
          value: val || undefined,
          href: href || undefined,
          disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true') || undefined,
          inViewport,
          rect: {
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            w: Math.round(rect.width),
            h: Math.round(rect.height),
          },
        });
      }

      const bodyText = (document.body?.innerText || '')
        .replace(/[ \\t]+/g, ' ')
        .replace(/\\n{3,}/g, '\\n\\n')
        .trim();

      return {
        url: window.location.href,
        title: document.title || '',
        viewport: { width: window.innerWidth, height: window.innerHeight },
        scroll: {
          x: Math.round(window.scrollX),
          y: Math.round(window.scrollY),
          height: document.documentElement?.scrollHeight || 0,
        },
        elementCount: elements.length,
        elements,
        textPreview: bodyText.slice(0, maxTextChars),
        textTruncated: bodyText.length > maxTextChars,
      };
    })()`;

    const data = await wc.executeJavaScript(script, true);
    const logs = this.getLogs(wc.id, { onlyErrors: true });
    return {
      ok: true,
      ...data,
      recentErrorCount: logs.errorCount,
    };
  }

  async click(params = {}) {
    const wc = this.getTargetWebContents(params.webContentsId);
    if (!wc) throw new Error("当前未打开内置浏览器，请先调用 browser_open。");

    const ref = params.ref ? String(params.ref).trim() : "";
    const selector = params.selector ? String(params.selector).trim() : "";
    const text = params.text ? String(params.text).trim() : "";
    if (!ref && !selector && !text) {
      throw new Error("请提供 ref（如 e1）、selector 或 text 参数之一。");
    }

    const script = `(() => {
      const ref = ${JSON.stringify(ref)};
      const selector = ${JSON.stringify(selector)};
      const text = ${JSON.stringify(text)};
      let el = null;
      if (ref) el = document.querySelector('[data-stark-ref="' + CSS.escape(ref) + '"]');
      if (!el && selector) el = document.querySelector(selector);
      if (!el && text) {
        const lower = text.toLowerCase();
        const cands = Array.from(document.querySelectorAll('a,button,[role="button"],[role="link"],input[type="submit"],summary,[role="tab"]'));
        el = cands.find((n) => ((n.innerText || n.textContent || n.getAttribute('aria-label') || '').trim().toLowerCase().includes(lower)));
      }
      if (!el) return { ok: false, error: '未在当前页面找到匹配的元素（建议先调用 browser_snapshot 获取最新 ref）。' };

      el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
      const rect = el.getBoundingClientRect();

      // Visual pulse so user can watch S.T.A.R.K. click live
      try {
        const ring = document.createElement('div');
        ring.style.cssText = [
          'position:fixed',
          'z-index:2147483647',
          'pointer-events:none',
          'left:' + Math.max(0, rect.left - 3) + 'px',
          'top:' + Math.max(0, rect.top - 3) + 'px',
          'width:' + Math.max(12, rect.width + 6) + 'px',
          'height:' + Math.max(12, rect.height + 6) + 'px',
          'border:2px solid #1d64c8',
          'border-radius:8px',
          'background:rgba(29,100,200,0.14)',
          'box-shadow:0 0 0 4px rgba(29,100,200,0.18)',
          'transition:opacity 0.35s ease',
        ].join(';');
        document.documentElement.appendChild(ring);
        setTimeout(() => { ring.style.opacity = '0'; }, 420);
        setTimeout(() => { ring.remove(); }, 800);
      } catch {}

      try { el.focus({ preventScroll: true }); } catch {}
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const common = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy };
      el.dispatchEvent(new MouseEvent('mouseover', common));
      el.dispatchEvent(new MouseEvent('mousedown', common));
      el.dispatchEvent(new MouseEvent('mouseup', common));
      el.click();
      return {
        ok: true,
        tag: el.tagName.toLowerCase(),
        label: ((el.getAttribute('aria-label') || el.innerText || el.textContent || '')).replace(/\\s+/g, ' ').trim().slice(0, 120),
        url: window.location.href,
      };
    })()`;

    const res = await wc.executeJavaScript(script, true);
    if (!res?.ok) throw new Error(res?.error || "点击元素失败");
    await delay(350);
    return {
      ...res,
      url: wc.isDestroyed() ? res.url : wc.getURL(),
      title: wc.isDestroyed() ? "" : wc.getTitle(),
    };
  }

  async type(params = {}) {
    const wc = this.getTargetWebContents(params.webContentsId);
    if (!wc) throw new Error("当前未打开内置浏览器，请先调用 browser_open。");

    const ref = params.ref ? String(params.ref).trim() : "";
    const selector = params.selector ? String(params.selector).trim() : "";
    const text = String(params.text ?? "");
    const clear = params.clear !== false;
    const submit = Boolean(params.submit);

    if (!ref && !selector) {
      throw new Error("请提供 ref（如 e3）或 selector 参数。");
    }

    const script = `(() => {
      const ref = ${JSON.stringify(ref)};
      const selector = ${JSON.stringify(selector)};
      const text = ${JSON.stringify(text)};
      const clear = ${JSON.stringify(clear)};
      let el = null;
      if (ref) el = document.querySelector('[data-stark-ref="' + CSS.escape(ref) + '"]');
      if (!el && selector) el = document.querySelector(selector);
      if (!el) return { ok: false, error: '未找到输入框元素（建议先调用 browser_snapshot 获取最新 ref）。' };

      el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
      const rect = el.getBoundingClientRect();
      try {
        const ring = document.createElement('div');
        ring.style.cssText = [
          'position:fixed',
          'z-index:2147483647',
          'pointer-events:none',
          'left:' + Math.max(0, rect.left - 3) + 'px',
          'top:' + Math.max(0, rect.top - 3) + 'px',
          'width:' + Math.max(12, rect.width + 6) + 'px',
          'height:' + Math.max(12, rect.height + 6) + 'px',
          'border:2px solid #1d64c8',
          'border-radius:8px',
          'background:rgba(29,100,200,0.12)',
          'transition:opacity 0.35s ease',
        ].join(';');
        document.documentElement.appendChild(ring);
        setTimeout(() => { ring.style.opacity = '0'; }, 420);
        setTimeout(() => { ring.remove(); }, 800);
      } catch {}

      el.focus();
      const tag = el.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea') {
        const proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const desc = Object.getOwnPropertyDescriptor(proto, 'value');
        const nextVal = clear ? text : String(el.value || '') + text;
        if (desc && desc.set) desc.set.call(el, nextVal);
        else el.value = nextVal;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (el.isContentEditable) {
        if (clear) el.textContent = text;
        else el.textContent = (el.textContent || '') + text;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
      } else if (tag === 'select') {
        el.value = text;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        return { ok: false, error: '目标元素 <' + tag + '> 不支持文本输入。' };
      }

      return { ok: true, tag, typedLength: text.length };
    })()`;

    const res = await wc.executeJavaScript(script, true);
    if (!res?.ok) throw new Error(res?.error || "输入文本失败");

    if (submit) {
      await this.pressKey({ webContentsId: wc.id, key: "Enter" });
      await delay(350);
    }

    return {
      ...res,
      submitted: submit,
      url: wc.isDestroyed() ? "" : wc.getURL(),
      title: wc.isDestroyed() ? "" : wc.getTitle(),
    };
  }

  async scroll(params = {}) {
    const wc = this.getTargetWebContents(params.webContentsId);
    if (!wc) throw new Error("当前未打开内置浏览器，请先调用 browser_open。");

    const direction = String(params.direction || "down").toLowerCase();
    const amount = Math.max(100, Math.min(4000, Number(params.amount) || 640));

    const script = `(() => {
      const dir = ${JSON.stringify(direction)};
      const amount = ${amount};
      if (dir === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (dir === 'bottom') window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
      else if (dir === 'up') window.scrollBy({ top: -amount, behavior: 'smooth' });
      else window.scrollBy({ top: amount, behavior: 'smooth' });
      return {
        ok: true,
        scrollY: Math.round(window.scrollY),
        scrollHeight: document.documentElement?.scrollHeight || 0,
        viewportHeight: window.innerHeight,
      };
    })()`;

    const res = await wc.executeJavaScript(script, true);
    await delay(260);
    return res;
  }

  async pressKey(params = {}) {
    const wc = this.getTargetWebContents(params.webContentsId);
    if (!wc) throw new Error("当前未打开内置浏览器，请先调用 browser_open。");
    const key = String(params.key || "Enter");
    wc.focus();
    wc.sendInputEvent({ type: "keyDown", keyCode: key });
    if (key.length === 1) {
      wc.sendInputEvent({ type: "char", keyCode: key });
    }
    wc.sendInputEvent({ type: "keyUp", keyCode: key });
    await delay(150);
    return {
      ok: true,
      key,
      url: wc.isDestroyed() ? "" : wc.getURL(),
      title: wc.isDestroyed() ? "" : wc.getTitle(),
    };
  }

  async screenshot(params = {}) {
    const wc = this.getTargetWebContents(params.webContentsId);
    if (!wc) throw new Error("当前未打开内置浏览器，请先调用 browser_open。");

    let rectArg;
    if (params.rect && typeof params.rect === "object") {
      const x = Math.max(0, Math.floor(Number(params.rect.x) || 0));
      const y = Math.max(0, Math.floor(Number(params.rect.y) || 0));
      const width = Math.max(16, Math.ceil(Number(params.rect.width) || 0));
      const height = Math.max(16, Math.ceil(Number(params.rect.height) || 0));
      if (width > 16 && height > 16) {
        rectArg = { x, y, width, height };
      }
    }

    const img = rectArg ? await wc.capturePage(rectArg) : await wc.capturePage();
    if (!img || img.isEmpty()) {
      throw new Error("页面尚未渲染完成，截图为空。");
    }
    const size = img.getSize();
    const pngBuffer = img.toPNG();
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    const prefix = rectArg ? "region" : "shot";
    const filePath = path.join(SHOTS_DIR, `${prefix}-${Date.now()}.png`);
    fs.writeFileSync(filePath, pngBuffer);

    return {
      ok: true,
      path: filePath,
      width: size.width,
      height: size.height,
      url: wc.getURL(),
      title: wc.getTitle(),
      mimeType: "image/png",
      base64: pngBuffer.toString("base64"),
    };
  }

  async evalJs(params = {}) {
    const wc = this.getTargetWebContents(params.webContentsId);
    if (!wc) throw new Error("当前未打开内置浏览器，请先调用 browser_open。");
    const expr = String(params.expression || "").trim();
    if (!expr) throw new Error("expression 不能为空");

    const wrapped = `(async () => {
      try {
        const __val = await (async () => { return (${expr}); })();
        let serialized;
        try { serialized = JSON.stringify(__val, null, 2); }
        catch { serialized = String(__val); }
        if (serialized && serialized.length > 12000) {
          serialized = serialized.slice(0, 12000) + "\\n...[truncated]";
        }
        return { ok: true, result: serialized ?? "undefined" };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    })()`;

    const res = await wc.executeJavaScript(wrapped, true);
    if (!res?.ok) throw new Error(res?.error || "JS 执行失败");
    return res;
  }

  toggleDevTools(wcId) {
    const wc = this.getTargetWebContents(wcId);
    if (!wc) return { ok: false, error: "无活跃浏览器视图" };
    if (wc.isDevToolsOpened()) {
      wc.closeDevTools();
      return { ok: true, opened: false };
    }
    wc.openDevTools({ mode: "detach" });
    return { ok: true, opened: true };
  }

  async startElementPicker(wcId) {
    const wc = this.getTargetWebContents(wcId);
    if (!wc) return { ok: false, error: "无活跃浏览器视图" };
    this.pickerActiveByWc.add(wc.id);

    const script = `new Promise((resolve) => {
      if (window.__starkClearAnnotation) {
        try { window.__starkClearAnnotation(); } catch {}
      }
      if (window.__starkCancelPicker) {
        try { window.__starkCancelPicker(); } catch {}
      }

      const rgbToHex = (rgb) => {
        if (!rgb) return '';
        const m = String(rgb).match(/rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)/i);
        if (!m) return String(rgb);
        const h = (n) => Number(n).toString(16).padStart(2, '0').toUpperCase();
        return '#' + h(m[1]) + h(m[2]) + h(m[3]);
      };

      const buildSelector = (el) => {
        if (!el || el.nodeType !== 1) return '';
        if (el.id) return '#' + CSS.escape(el.id);
        const parts = [];
        let cur = el;
        let depth = 0;
        while (cur && cur.nodeType === 1 && depth < 4) {
          let part = cur.tagName.toLowerCase();
          const cls = Array.from(cur.classList || []).filter((c) => c && !c.startsWith('__stark')).slice(0, 2);
          if (cls.length) part += '.' + cls.map((c) => CSS.escape(c)).join('.');
          if (cur.parentElement) {
            const same = Array.from(cur.parentElement.children).filter((s) => s.tagName === cur.tagName);
            if (same.length > 1) {
              part += ':nth-of-type(' + (same.indexOf(cur) + 1) + ')';
            }
          }
          parts.unshift(part);
          if (cur.id) { parts[0] = '#' + CSS.escape(cur.id); break; }
          cur = cur.parentElement;
          depth++;
        }
        return parts.join(' > ');
      };

      // Transparent interaction shield that captures hover/click/drag unless Space is held
      const shield = document.createElement('div');
      shield.dataset.starkAnnotator = '1';
      shield.style.cssText = 'position:fixed;inset:0;z-index:2147483644;cursor:crosshair;background:transparent;';

      // Blue highlight outline + top-edge Codex speech droplet pin
      const box = document.createElement('div');
      box.dataset.starkAnnotator = '1';
      box.style.cssText = 'position:fixed;z-index:2147483645;pointer-events:none;border:2px solid #1d64c8;background:rgba(29,100,200,0.06);border-radius:3px;display:none;box-sizing:border-box;';

      const pin = document.createElement('div');
      pin.dataset.starkAnnotator = '1';
      pin.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;width:18px;height:18px;border-radius:50% 50% 50% 3px;background:#2563eb;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(37,99,235,0.42);display:none;transform:translate(-50%,-50%);';

      // Bottom-left CSS Inspector Card (exact Codex Image 4)
      const inspector = document.createElement('div');
      inspector.dataset.starkAnnotator = '1';
      inspector.style.cssText = [
        'position:fixed',
        'left:10px',
        'bottom:10px',
        'z-index:2147483647',
        'pointer-events:none',
        'background:rgba(255,255,255,0.97)',
        'color:#111827',
        'border:1px solid rgba(15,23,42,0.12)',
        'border-radius:10px',
        'padding:8px 11px',
        'min-width:210px',
        'max-width:300px',
        'box-shadow:0 8px 24px rgba(0,0,0,0.14)',
        'font:400 12px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif',
        'display:none',
      ].join(';');

      document.documentElement.appendChild(shield);
      document.documentElement.appendChild(box);
      document.documentElement.appendChild(pin);
      document.documentElement.appendChild(inspector);

      let finished = false;
      let spaceHeld = false;
      let dragging = false;
      let dragStart = null;
      let hoveredEl = null;

      const elementUnderPoint = (x, y) => {
        shield.style.pointerEvents = 'none';
        const el = document.elementFromPoint(x, y);
        if (!spaceHeld) shield.style.pointerEvents = 'auto';
        if (!el || el.dataset?.starkAnnotator === '1') return null;
        return el;
      };

      const renderBox = (left, top, width, height, pinX, pinY, dashed = false) => {
        box.style.display = 'block';
        box.style.left = left + 'px';
        box.style.top = top + 'px';
        box.style.width = Math.max(4, width) + 'px';
        box.style.height = Math.max(4, height) + 'px';
        box.style.borderStyle = dashed ? 'dashed' : 'solid';
        pin.style.display = 'block';
        pin.style.left = Math.max(12, Math.min(window.innerWidth - 12, pinX)) + 'px';
        pin.style.top = Math.max(12, Math.min(window.innerHeight - 12, pinY)) + 'px';
      };

      const renderInspector = (titleLeft, titleRight, colorHex, fontText) => {
        const row = (l, r, bold = false) =>
          '<div style="display:flex;justify-content:space-between;gap:14px;align-items:center;">' +
          '<span style="color:' + (bold ? '#111827' : '#6b7280') + ';font-weight:' + (bold ? '600' : '400') + ';flex-shrink:0;">' + l + '</span>' +
          '<span style="color:#111827;font-family:SF Mono,ui-monospace,monospace;font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + r + '</span>' +
          '</div>';
        const safe = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
        inspector.innerHTML =
          row(safe(titleLeft), safe(titleRight), true) +
          (colorHex ? row('颜色', safe(colorHex)) : '') +
          (fontText ? row('字体', safe(fontText)) : '');
        inspector.style.display = 'block';
      };

      const removeListeners = () => {
        shield.removeEventListener('mousemove', onMove);
        shield.removeEventListener('mousedown', onDown);
        window.removeEventListener('mousemove', onWinMove, true);
        window.removeEventListener('mouseup', onUp, true);
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('keyup', onKeyUp, true);
      };

      const removeAllNodes = () => {
        shield.remove();
        box.remove();
        pin.remove();
        inspector.remove();
      };

      window.__starkClearAnnotation = () => {
        removeListeners();
        removeAllNodes();
        delete window.__starkClearAnnotation;
      };

      const finish = (val, keepFrozenHighlight = false) => {
        if (finished) return;
        finished = true;
        removeListeners();
        shield.remove();
        inspector.remove();
        if (!keepFrozenHighlight) {
          box.remove();
          pin.remove();
          delete window.__starkClearAnnotation;
        }
        delete window.__starkCancelPicker;
        resolve(val);
      };

      window.__starkCancelPicker = () => finish({ cancelled: true }, false);

      const onMove = (e) => {
        if (spaceHeld || dragging) return;
        const el = elementUnderPoint(e.clientX, e.clientY);
        if (!el) return;
        hoveredEl = el;
        const r = el.getBoundingClientRect();
        const st = window.getComputedStyle(el);
        const colorHex = rgbToHex(st.color);
        const rawFam = (st.fontFamily || '').replace(/["']/g, '').split(',').slice(0, 2).join(', ').trim();
        const fontText = (st.fontSize || '') + (rawFam ? ' ' + rawFam : '');
        renderBox(r.left, r.top, r.width, r.height, r.left + Math.min(r.width * 0.25, 110), r.top, false);
        renderInspector(el.tagName.toLowerCase(), Math.round(r.width) + 'x' + Math.round(r.height), colorHex, fontText);
      };

      const onDown = (e) => {
        if (spaceHeld || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        dragStart = { x: e.clientX, y: e.clientY };
      };

      const onWinMove = (e) => {
        if (!dragging || !dragStart) return;
        const dx = Math.abs(e.clientX - dragStart.x);
        const dy = Math.abs(e.clientY - dragStart.y);
        if (dx > 6 || dy > 6) {
          const left = Math.min(dragStart.x, e.clientX);
          const top = Math.min(dragStart.y, e.clientY);
          const width = Math.abs(e.clientX - dragStart.x);
          const height = Math.abs(e.clientY - dragStart.y);
          renderBox(left, top, width, height, left + width, top + height / 2, true);
          renderInspector('区域选框', Math.round(width) + 'x' + Math.round(height), '', '松开鼠标添加批注');
        }
      };

      const onUp = (e) => {
        if (!dragging || !dragStart) return;
        dragging = false;
        const dx = Math.abs(e.clientX - dragStart.x);
        const dy = Math.abs(e.clientY - dragStart.y);

        // Mode 1: Dragged region selection
        if (dx > 8 || dy > 8) {
          const left = Math.min(dragStart.x, e.clientX);
          const top = Math.min(dragStart.y, e.clientY);
          const width = Math.abs(e.clientX - dragStart.x);
          const height = Math.abs(e.clientY - dragStart.y);
          renderBox(left, top, width, height, left + width, top + Math.min(20, height / 2), false);
          const centerEl = elementUnderPoint(left + width / 2, top + height / 2);
          const sel = centerEl ? buildSelector(centerEl) : 'region';
          const text = centerEl ? (centerEl.innerText || centerEl.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 260) : '';
          finish(
            {
              ok: true,
              cancelled: false,
              mode: 'region',
              tag: centerEl ? centerEl.tagName.toLowerCase() : 'region',
              selector: sel,
              text,
              rect: { x: Math.round(left), y: Math.round(top), width: Math.round(width), height: Math.round(height) },
              anchor: { x: Math.round(left + width), y: Math.round(top + Math.min(20, height / 2)) },
              url: window.location.href,
              title: document.title || '',
            },
            true
          );
          return;
        }

        // Mode 2: Clicked element annotation
        const el = elementUnderPoint(e.clientX, e.clientY) || hoveredEl;
        if (!el) return finish({ cancelled: true }, false);
        const r = el.getBoundingClientRect();
        const st = window.getComputedStyle(el);
        const colorHex = rgbToHex(st.color);
        const rawFam = (st.fontFamily || '').replace(/["']/g, '').split(',').slice(0, 2).join(', ').trim();
        const fontText = (st.fontSize || '') + (rawFam ? ' ' + rawFam : '');
        const sel = buildSelector(el);
        const text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 300);
        const outer = String(el.outerHTML || '').replace(/\\s+/g, ' ').trim().slice(0, 500);
        const pinX = Math.min(r.right, Math.max(r.left + 16, e.clientX));
        const pinY = r.top + Math.min(r.height / 2, 20);
        renderBox(r.left, r.top, r.width, r.height, pinX, pinY, false);

        finish(
          {
            ok: true,
            cancelled: false,
            mode: 'element',
            tag: el.tagName.toLowerCase(),
            id: el.id || '',
            classes: Array.from(el.classList || []),
            selector: sel,
            colorHex,
            fontSummary: fontText,
            text,
            htmlSnippet: outer,
            rect: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
            anchor: { x: Math.round(pinX), y: Math.round(pinY) },
            url: window.location.href,
            title: document.title || '',
          },
          true
        );
      };

      const onKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish({ cancelled: true }, false);
        } else if (e.code === 'Space' && !spaceHeld) {
          spaceHeld = true;
          shield.style.pointerEvents = 'none';
          box.style.opacity = '0.25';
          pin.style.opacity = '0.25';
          inspector.style.opacity = '0.25';
        }
      };

      const onKeyUp = (e) => {
        if (e.code === 'Space' && spaceHeld) {
          spaceHeld = false;
          shield.style.pointerEvents = 'auto';
          box.style.opacity = '1';
          pin.style.opacity = '1';
          inspector.style.opacity = '1';
        }
      };

      shield.addEventListener('mousemove', onMove);
      shield.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onWinMove, true);
      window.addEventListener('mouseup', onUp, true);
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('keyup', onKeyUp, true);
    })`;

    try {
      const result = await wc.executeJavaScript(script, true);
      return result || { cancelled: true };
    } catch (err) {
      return { ok: false, cancelled: true, error: err?.message || String(err) };
    } finally {
      this.pickerActiveByWc.delete(wc.id);
    }
  }

  async cancelElementPicker(wcId) {
    const wc = this.getTargetWebContents(wcId);
    if (!wc) return { ok: true };
    this.pickerActiveByWc.delete(wc.id);
    try {
      await wc.executeJavaScript(
        "if (window.__starkCancelPicker) window.__starkCancelPicker(); if (window.__starkClearAnnotation) window.__starkClearAnnotation();",
        true
      );
    } catch {
      // ignore
    }
    return { ok: true };
  }

  async handleRpc(method, params = {}) {
    if (method !== "status" && this.settings.enabled === false) {
      throw new Error("内置浏览器 AI 控制已在「设置 → 浏览器」中关闭。");
    }
    const detail =
      params.url || params.ref || params.selector || params.text || params.direction || params.key || "";
    this.emit("ai-activity", { active: true, action: method, detail: String(detail).slice(0, 80) });
    try {
      switch (method) {
        case "open":
          return await this.openUrl(params.url);
        case "snapshot":
          return await this.snapshot(params);
        case "click":
          return await this.click(params);
        case "type":
          return await this.type(params);
        case "scroll":
          return await this.scroll(params);
        case "press_key":
          return await this.pressKey(params);
        case "screenshot":
          return await this.screenshot(params);
        case "get_logs":
          return this.getLogs(params.webContentsId, params);
        case "eval":
          return await this.evalJs(params);
        case "cdp_command": {
          if (!this.settings.cdpEnabled) {
            throw new Error("完整 CDP 访问权限尚未开启，请在「设置 → 浏览器 → 开发者模式」中开启。");
          }
          const wc = this.getTargetWebContents(params.webContentsId);
          if (!wc) throw new Error("当前未打开内置浏览器，请先调用 browser_open。");
          if (!wc.debugger.isAttached()) wc.debugger.attach("1.3");
          return await wc.debugger.sendCommand(String(params.command || ""), params.args || {});
        }
        case "status": {
          const wc = this.getTargetWebContents();
          return {
            ok: true,
            running: true,
            hasActiveBrowser: Boolean(wc),
            url: wc ? wc.getURL() : "",
            title: wc ? wc.getTitle() : "",
          };
        }
        default:
          throw new Error(`Unknown browser bridge method: ${method}`);
      }
    } finally {
      this.emit("ai-activity", { active: false, action: method });
    }
  }

  start() {
    this.configureSession();
    if (this.server) return Promise.resolve({ port: this.port });

    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");

        const auth = String(req.headers.authorization || "");
        if (auth !== `Bearer ${this.token}`) {
          res.statusCode = 401;
          res.end(JSON.stringify({ ok: false, error: "Unauthorized" }));
          return;
        }

        if (req.method === "GET" && req.url === "/health") {
          res.statusCode = 200;
          res.end(JSON.stringify({ ok: true, pid: process.pid, hasActiveBrowser: Boolean(this.getTargetWebContents()) }));
          return;
        }

        if (req.method !== "POST" || req.url !== "/rpc") {
          res.statusCode = 404;
          res.end(JSON.stringify({ ok: false, error: "Not found" }));
          return;
        }

        const chunks = [];
        let total = 0;
        req.on("data", (chunk) => {
          total += chunk.length;
          if (total > 2 * 1024 * 1024) {
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        req.on("end", async () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
            const result = await this.handleRpc(body.method, body.params || {});
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, result }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
          }
        });
      });

      server.on("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        this.server = server;
        this.port = addr && typeof addr === "object" ? addr.port : null;
        try {
          fs.mkdirSync(STARK_DIR, { recursive: true });
          fs.writeFileSync(
            BRIDGE_INFO_FILE,
            JSON.stringify(
              {
                port: this.port,
                token: this.token,
                pid: process.pid,
                updatedAt: new Date().toISOString(),
              },
              null,
              2
            ),
            { encoding: "utf8", mode: 0o600 }
          );
          try {
            fs.chmodSync(BRIDGE_INFO_FILE, 0o600);
          } catch {
            // ignore on Windows
          }
        } catch {
          // ignore
        }
        resolve({ port: this.port });
      });
    });
  }

  getStatus() {
    const wc = this.getTargetWebContents();
    return {
      running: Boolean(this.server && this.port),
      port: this.port,
      hasActiveBrowser: Boolean(wc),
      activeUrl: wc ? wc.getURL() : "",
    };
  }

  stop() {
    if (this.server) {
      try {
        this.server.close();
      } catch {
        // ignore
      }
      this.server = null;
      this.port = null;
    }
    try {
      if (fs.existsSync(BRIDGE_INFO_FILE)) {
        const cur = JSON.parse(fs.readFileSync(BRIDGE_INFO_FILE, "utf8"));
        if (cur && cur.pid === process.pid) {
          fs.unlinkSync(BRIDGE_INFO_FILE);
        }
      }
    } catch {
      // ignore
    }
  }
}

module.exports = {
  BrowserBridge,
  BROWSER_PARTITION,
  BRIDGE_INFO_FILE,
  normalizeBrowserUrl,
};
