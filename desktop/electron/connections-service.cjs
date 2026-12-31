const crypto = require("crypto");
const EventEmitter = require("events");
const fs = require("fs");
const http = require("http");
const https = require("https");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { execFile, exec, spawn } = require("child_process");
const QRCode = require("qrcode");
const { buildPwaManifest, PWA_ICON_SVG, buildRemotePwaHtml } = require("./remote-pwa-html.cjs");

const HOME = os.homedir();
const STARK_DIR = path.join(HOME, ".stark");
const STARK_BIN_DIR = path.join(STARK_DIR, "bin");
const MANAGED_CLOUDFLARED = path.join(
  STARK_BIN_DIR,
  process.platform === "win32" ? "cloudflared.exe" : "cloudflared"
);
const CONNECTIONS_FILE = path.join(STARK_DIR, "connections.json");
const SSH_DIR = path.join(HOME, ".ssh");
const SSH_CONFIG_FILE = path.join(SSH_DIR, "config");

function detectSystemProxyUrl() {
  if (process.env.HTTPS_PROXY || process.env.https_proxy) {
    return process.env.HTTPS_PROXY || process.env.https_proxy;
  }
  if (process.env.HTTP_PROXY || process.env.http_proxy) {
    return process.env.HTTP_PROXY || process.env.http_proxy;
  }
  if (process.platform === "darwin") {
    try {
      const { execFileSync } = require("child_process");
      const out = execFileSync("/usr/sbin/scutil", ["--proxy"], {
        encoding: "utf8",
        timeout: 1500,
      });
      const enabled = /HTTPEnable\s*:\s*1/.test(out) || /HTTPSEnable\s*:\s*1/.test(out);
      const hostM = out.match(/HTTPSProxy\s*:\s*(\S+)/) || out.match(/HTTPProxy\s*:\s*(\S+)/);
      const portM = out.match(/HTTPSPort\s*:\s*(\d+)/) || out.match(/HTTPPort\s*:\s*(\d+)/);
      if (enabled && hostM && portM) {
        return `http://${hostM[1]}:${portM[1]}`;
      }
    } catch {}
  }
  return null;
}

function defaultStore() {
  return {
    server: {
      enabled: false,
      port: 38420,
      customPublicUrl: "",
      autoStart: false,
    },
    pairedDevices: [],
    controlledDevices: [],
    sshHosts: [],
  };
}

function readStore() {
  try {
    if (!fs.existsSync(CONNECTIONS_FILE)) return defaultStore();
    const parsed = JSON.parse(fs.readFileSync(CONNECTIONS_FILE, "utf8"));
    const def = defaultStore();
    return {
      server: { ...def.server, ...(parsed.server || {}) },
      pairedDevices: Array.isArray(parsed.pairedDevices) ? parsed.pairedDevices : [],
      controlledDevices: Array.isArray(parsed.controlledDevices) ? parsed.controlledDevices : [],
      sshHosts: Array.isArray(parsed.sshHosts) ? parsed.sshHosts : [],
    };
  } catch {
    return defaultStore();
  }
}

function writeStore(next) {
  fs.mkdirSync(STARK_DIR, { recursive: true });
  fs.writeFileSync(CONNECTIONS_FILE, JSON.stringify(next, null, 2), "utf8");
  return next;
}

function detectNetworkAddresses() {
  const ifaces = os.networkInterfaces();
  const lan = [];
  let tailscaleIp = null;

  for (const [name, list] of Object.entries(ifaces || {})) {
    for (const info of list || []) {
      if (!info || info.internal || info.family !== "IPv4") continue;
      if (info.address.startsWith("100.") && /utun|tailscale/i.test(name)) {
        tailscaleIp = info.address;
      } else if (!info.address.startsWith("169.254.")) {
        lan.push({ iface: name, address: info.address });
      }
    }
  }
  // Prefer en0 (Wi-Fi) first on macOS
  lan.sort((a, b) => (a.iface === "en0" ? -1 : b.iface === "en0" ? 1 : 0));
  return {
    lanAddresses: lan,
    primaryLanIp: lan[0]?.address || "127.0.0.1",
    tailscaleIp,
    hostName: os.hostname().replace(/\.local$/i, ""),
  };
}

function parseUserAgentInfo(ua = "") {
  const s = String(ua || "");
  let osLabel = "Unknown";
  let kind = "desktop";
  if (/iPhone/i.test(s)) {
    osLabel = "iOS · iPhone";
    kind = "mobile";
  } else if (/iPad/i.test(s)) {
    osLabel = "iPadOS · iPad";
    kind = "tablet";
  } else if (/Android/i.test(s)) {
    osLabel = "Android";
    kind = "mobile";
  } else if (/S\.T\.A\.R\.K\.|Electron/i.test(s)) {
    osLabel = "S.T.A.R.K. Desktop";
    kind = "desktop";
  } else if (/Macintosh|Mac OS X/i.test(s)) {
    osLabel = "macOS";
    kind = "desktop";
  } else if (/Windows/i.test(s)) {
    osLabel = "Windows";
    kind = "desktop";
  } else if (/Linux/i.test(s)) {
    osLabel = "Linux";
    kind = "desktop";
  }

  let browser = "";
  if (/CriOS|Chrome/i.test(s) && !/Edg/i.test(s)) browser = "Chrome";
  else if (/Safari/i.test(s) && !/Chrome/i.test(s)) browser = "Safari";
  else if (/Firefox/i.test(s)) browser = "Firefox";
  else if (/S\.T\.A\.R\.K\./i.test(s)) browser = "Desktop";

  return { osLabel, kind, browser };
}

function readBodyJson(req, limitBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk.toString("utf8");
      if (raw.length > limitBytes) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function httpJsonRequest(urlStr, opts = {}) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch {
      return reject(new Error("无效的 URL 地址"));
    }
    const lib = parsed.protocol === "https:" ? https : http;
    const bodyStr = opts.body ? JSON.stringify(opts.body) : null;
    const headers = {
      Accept: "application/json",
      ...(bodyStr ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(bodyStr) } : {}),
      ...(opts.headers || {}),
    };
    const started = Date.now();
    const req = lib.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: opts.method || "GET",
        headers,
        timeout: opts.timeoutMs || 8000,
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c.toString("utf8")));
        res.on("end", () => {
          const latencyMs = Date.now() - started;
          let json = null;
          try {
            json = JSON.parse(data);
          } catch {}
          resolve({ status: res.statusCode || 0, latencyMs, json, text: data });
        });
      }
    );
    req.on("timeout", () => {
      req.destroy(new Error("连接超时"));
    });
    req.on("error", reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function shellEscape(arg) {
  return `'${String(arg || "").replace(/'/g, `'\\''`)}'`;
}

class ConnectionsService extends EventEmitter {
  constructor() {
    super();
    this.httpServer = null;
    this.boundPort = null;
    this.activePairing = null; // { id, code, pin, expiresAt }
    this.pairingRevision = 0;
    this.sseClients = new Map(); // clientId -> { res, deviceId }
    this.pendingPermissions = new Map(); // rpcId -> payload
    this.tunnelProc = null;
    this.tunnelUrl = null;
    this.tunnelProvider = null; // "cloudflare" | "localhost.run" | null
    this.tunnelStatus = "stopped"; // stopped | installing | starting | running | error
    this.tunnelError = null;
    this.handlers = {
      getStatus: async () => ({}),
      listSessions: async () => [],
      getSessionMessages: async () => [],
      listModels: async () => ({ models: [], currentModelId: "", reasoningEffort: "high" }),
      listPlugins: async () => [],
      togglePlugin: async () => ({ ok: false }),
      listSkills: async () => [],
      newSession: async () => ({}),
      sendPrompt: async () => ({}),
      rewindSession: async () => ({ ok: false, error: "当前服务不支持撤回消息。" }),
      cancelSession: async () => ({ ok: true }),
      setConfigOption: async () => ({ ok: true }),
      respondPermission: async () => ({ ok: true }),
      getGitStatus: async () => ({ ok: false }),
      getActiveCwd: () => HOME,
      getAccountInfo: async () => ({}),
      getDesktopUiState: () => ({}),
      getWelcomeLogoFile: () => null,
    };
  }

  setRuntimeHandlers(handlers = {}) {
    this.handlers = { ...this.handlers, ...handlers };
  }

  emitStateChanged() {
    this.emit("changed", this.getState());
  }

  broadcastEvent(obj) {
    if (this.sseClients.size === 0) return;
    const msg = `data: ${JSON.stringify(obj)}\n\n`;
    for (const entry of this.sseClients.values()) {
      try {
        entry.res.write(msg);
      } catch {}
    }
  }

  // Forward live ACP stream events & permissions to all paired connected phones/browsers
  broadcastAcpNotification(payload) {
    this.broadcastEvent({ type: "acp", payload });
  }

  broadcastUserMessage(sessionId, text, timestamp = Date.now(), cwd = "") {
    this.broadcastEvent({ type: "user_message", sessionId, text, timestamp, cwd });
  }

  broadcastDesktopUi(desktopUi) {
    if (!desktopUi) return;
    this.broadcastEvent({ type: "desktop_ui", desktopUi });
  }

  broadcastSessionCreated(session) {
    this.broadcastEvent({ type: "session_created", session });
  }

  broadcastTurnDone(sessionId) {
    this.broadcastEvent({ type: "turn_done", sessionId });
  }

  notifyPermissionRequest(payload) {
    if (payload && typeof payload.rpcId === "number") {
      this.pendingPermissions.set(payload.rpcId, payload);
    }
    if (this.sseClients.size === 0) return;
    const msg = `data: ${JSON.stringify({ type: "permission", payload })}\n\n`;
    for (const entry of this.sseClients.values()) {
      try {
        entry.res.write(msg);
      } catch {}
    }
  }

  notifyPermissionResolved(rpcId) {
    this.pendingPermissions.delete(rpcId);
    if (this.sseClients.size === 0) return;
    const msg = `data: ${JSON.stringify({ type: "permission-resolved", rpcId })}\n\n`;
    for (const entry of this.sseClients.values()) {
      try {
        entry.res.write(msg);
      } catch {}
    }
  }

  // --- Remote Gateway Lifecycle (Tab 1: 控制这台 Mac) ---
  getBaseUrls() {
    const store = readStore();
    const net = detectNetworkAddresses();
    const port = this.boundPort || store.server.port || 38420;
    const lanUrl = `http://${net.primaryLanIp}:${port}`;
    const tailscaleUrl = net.tailscaleIp ? `http://${net.tailscaleIp}:${port}` : null;
    const customUrl = String(store.server.customPublicUrl || "").trim().replace(/\/+$/, "") || null;
    const preferredUrl = this.tunnelUrl || customUrl || tailscaleUrl || lanUrl;
    return {
      port,
      hostName: net.hostName,
      lanAddresses: net.lanAddresses,
      lanUrl,
      tailscaleUrl,
      tunnelUrl: this.tunnelUrl,
      customUrl,
      preferredUrl,
    };
  }

  authenticateRequest(req, urlObj) {
    const authHeader = String(req.headers.authorization || "");
    let tok = "";
    if (authHeader.startsWith("Bearer ")) {
      tok = authHeader.slice(7).trim();
    } else if (urlObj && urlObj.searchParams.get("token")) {
      tok = urlObj.searchParams.get("token").trim();
    }
    if (!tok) return null;
    const store = readStore();
    const dev = store.pairedDevices.find((d) => d.token === tok);
    if (!dev) return null;
    return dev;
  }

  touchDevice(deviceId, remoteIp) {
    const store = readStore();
    const idx = store.pairedDevices.findIndex((d) => d.id === deviceId);
    if (idx >= 0) {
      store.pairedDevices[idx].lastSeenAt = Date.now();
      if (remoteIp) store.pairedDevices[idx].ip = remoteIp;
      writeStore(store);
    }
  }

  async handleHttpRequest(req, res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = urlObj.pathname;
    const remoteIp = String(req.socket?.remoteAddress || "").replace(/^::ffff:/, "");

    const sendJson = (code, data) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(data));
    };

    try {
      // Static PWA routes — serve full Vite-built React mobile app reusing Desktop MessageStream & WelcomeView
      if (req.method === "GET" && (pathname === "/" || pathname === "/pair")) {
        const net = detectNetworkAddresses();
        const distMobilePath = path.resolve(__dirname, "..", "dist", "mobile.html");
        if (fs.existsSync(distMobilePath)) {
          const safeHost = String(net.hostName || "Mac")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
          let html = fs.readFileSync(distMobilePath, "utf8");
          html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>S.T.A.R.K. · ${safeHost}</title>`);
          const bootScript = `<script>window.__STARK_HOST_NAME__=${JSON.stringify(net.hostName || "Mac")};</script>`;
          html = html.replace("</head>", `${bootScript}\n</head>`);
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
          res.end(html);
          return;
        }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        res.end(buildRemotePwaHtml(net.hostName));
        return;
      }
      if ((req.method === "GET" || req.method === "HEAD") && pathname.startsWith("/assets/")) {
        const distAssetsDir = path.resolve(__dirname, "..", "dist", "assets");
        const rel = pathname.slice("/assets/".length);
        const target = path.resolve(distAssetsDir, rel);
        if (target.startsWith(distAssetsDir + path.sep) && fs.existsSync(target) && fs.statSync(target).isFile()) {
          const ext = path.extname(target).toLowerCase();
          const mimeMap = {
            ".js": "application/javascript; charset=utf-8",
            ".mjs": "application/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".svg": "image/svg+xml; charset=utf-8",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
            ".gif": "image/gif",
            ".woff": "font/woff",
            ".woff2": "font/woff2",
            ".ttf": "font/ttf",
            ".json": "application/json; charset=utf-8",
          };
          const compressible = ext === ".js" || ext === ".mjs" || ext === ".css" || ext === ".svg" || ext === ".json";
          const acceptEnc = String(req.headers["accept-encoding"] || "");
          const rawBuf = fs.readFileSync(target);
          const useGzip = compressible && acceptEnc.includes("gzip");
          const outBuf = useGzip ? zlib.gzipSync(rawBuf, { level: 6 }) : rawBuf;
          const headers = {
            "Content-Type": mimeMap[ext] || "application/octet-stream",
            "Cache-Control": "public, max-age=31536000, immutable",
            "Content-Length": String(outBuf.length),
          };
          if (useGzip) headers["Content-Encoding"] = "gzip";
          res.writeHead(200, headers);
          if (req.method === "HEAD") res.end();
          else res.end(outBuf);
          return;
        }
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      if (req.method === "GET" && pathname === "/manifest.json") {
        const net = detectNetworkAddresses();
        res.writeHead(200, { "Content-Type": "application/manifest+json; charset=utf-8" });
        res.end(buildPwaManifest(net.hostName));
        return;
      }
      if (req.method === "GET" && pathname === "/icon.svg") {
        res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8" });
        res.end(PWA_ICON_SVG);
        return;
      }
      if (req.method === "GET" && pathname === "/otty-face.svg") {
        const ottyPath = path.resolve(__dirname, "..", "src", "assets", "otty-face.svg");
        if (fs.existsSync(ottyPath)) {
          res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=3600" });
          res.end(fs.readFileSync(ottyPath, "utf8"));
          return;
        }
      }
      if (req.method === "GET" && pathname === "/api/health") {
        const net = detectNetworkAddresses();
        sendJson(200, {
          ok: true,
          product: "S.T.A.R.K.",
          hostName: net.hostName,
          platform: `${process.platform} (${os.arch()})`,
        });
        return;
      }

      // Pairing handshake (one-time code or 6-digit PIN)
      if (req.method === "POST" && pathname === "/api/pair") {
        const body = await readBodyJson(req);
        const code = String(body.code || body.pin || "").trim();
        if (!this.activePairing || Date.now() >= this.activePairing.expiresAt) {
          sendJson(400, { ok: false, error: "配对码已失效，请重新扫描 Mac 上的最新二维码" });
          return;
        }
        if (code !== this.activePairing.code && code !== this.activePairing.pin) {
          sendJson(403, { ok: false, error: "配对码不正确或已刷新，请重新扫描 Mac 上的最新二维码" });
          return;
        }

        const uaInfo = parseUserAgentInfo(body.userAgent || req.headers["user-agent"] || "");
        const deviceId = `dev-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
        const token = `stark_dev_${crypto.randomBytes(24).toString("hex")}`;
        const device = {
          id: deviceId,
          name: String(body.deviceName || "").trim() || uaInfo.osLabel,
          kind: uaInfo.kind,
          osLabel: uaInfo.osLabel,
          browser: uaInfo.browser,
          ip: remoteIp || "LAN",
          token,
          pairedAt: Date.now(),
          lastSeenAt: Date.now(),
          permissions: {
            canChat: true,
            canApprove: true,
            canRunShell: true,
          },
        };

        const store = readStore();
        store.pairedDevices.unshift(device);
        writeStore(store);

        // Consume both credentials and discard any QR still being rendered.
        this.pairingRevision++;
        this.activePairing = null;
        this.emitStateChanged();

        const net = detectNetworkAddresses();
        sendJson(200, {
          ok: true,
          token,
          deviceId,
          hostName: net.hostName,
          platform: `${process.platform} (${os.arch()})`,
        });
        return;
      }

      // All remaining /api/* endpoints require valid device bearer token
      const device = this.authenticateRequest(req, urlObj);
      if (!device) {
        sendJson(401, { ok: false, error: "未授权或连接已断开" });
        return;
      }
      this.touchDevice(device.id, remoteIp);

      // Live SSE stream
      if (req.method === "GET" && pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        });
        res.write(`data: ${JSON.stringify({ type: "connected", deviceId: device.id })}\n\n`);
        const cid = `${device.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        this.sseClients.set(cid, { res, deviceId: device.id });
        this.emitStateChanged();

        const keepAlive = setInterval(() => {
          try {
            res.write(": ping\n\n");
          } catch {}
        }, 20000);

        req.on("close", () => {
          clearInterval(keepAlive);
          this.sseClients.delete(cid);
          this.emitStateChanged();
        });
        return;
      }

      if (req.method === "GET" && pathname === "/api/status") {
        const net = detectNetworkAddresses();
        const store = readStore();
        const [rtStatus, sessions, account, modelMeta] = await Promise.all([
          this.handlers.getStatus().catch(() => ({})),
          this.handlers.listSessions().catch(() => []),
          this.handlers.getAccountInfo().catch(() => ({})),
          this.handlers.listModels().catch(() => ({ models: [], currentModelId: "", reasoningEffort: "high" })),
        ]);
        const desktopUi = await Promise.resolve(this.handlers.getDesktopUiState()).catch(() => ({}));
        sendJson(200, {
          ok: true,
          hostName: net.hostName,
          platform: `${process.platform} (${os.arch()})`,
          activeCwd: this.handlers.getActiveCwd(),
          backendRunning: Boolean(rtStatus?.running),
          pairedCount: store.pairedDevices.length,
          account,
          desktopUi,
          models: Array.isArray(modelMeta?.models) ? modelMeta.models : [],
          currentModelId: modelMeta?.currentModelId || "",
          reasoningEffort: modelMeta?.reasoningEffort ?? "high",
          webSearchMode: modelMeta?.webSearchMode || "auto",
          sessions: Array.isArray(sessions) ? sessions.slice(0, 80) : [],
          pendingPermissions: Array.from(this.pendingPermissions.values()),
        });
        return;
      }

      if (req.method === "GET" && pathname === "/api/welcome-logo") {
        const logoFile = await Promise.resolve(this.handlers.getWelcomeLogoFile()).catch(() => null);
        const bodyBuf = logoFile?.buf || (logoFile?.fullPath && fs.existsSync(logoFile.fullPath) ? fs.readFileSync(logoFile.fullPath) : null);
        if (!logoFile || !bodyBuf) {
          res.writeHead(404);
          res.end("No custom welcome logo");
          return;
        }
        res.writeHead(200, {
          "Content-Type": logoFile.mime || "image/png",
          "Cache-Control": "private, max-age=300",
        });
        res.end(bodyBuf);
        return;
      }

      if (req.method === "GET" && pathname === "/api/plugins") {
        const plugins = await this.handlers.listPlugins().catch(() => []);
        sendJson(200, { ok: true, plugins: Array.isArray(plugins) ? plugins : [] });
        return;
      }

      if (req.method === "POST" && pathname === "/api/plugins/toggle") {
        const body = await readBodyJson(req);
        const res = await this.handlers.togglePlugin(body.pluginId, Boolean(body.enabled)).catch((e) => ({ ok: false, error: e.message }));
        sendJson(200, { ok: true, ...res });
        return;
      }

      if (req.method === "GET" && pathname === "/api/skills") {
        const skills = await this.handlers.listSkills().catch(() => []);
        sendJson(200, { ok: true, skills: Array.isArray(skills) ? skills : [] });
        return;
      }

      const histMatch = req.method === "GET" && pathname.match(/^\/api\/sessions\/([^/]+)\/messages$/);
      if (histMatch) {
        const sid = decodeURIComponent(histMatch[1]);
        const cwd = urlObj.searchParams.get("cwd") || "";
        const messages = await this.handlers.getSessionMessages(sid, cwd).catch(() => []);
        sendJson(200, { ok: true, sessionId: sid, messages: Array.isArray(messages) ? messages : [] });
        return;
      }

      if (req.method === "POST" && pathname === "/api/upload") {
        if (device.permissions?.canChat === false) {
          sendJson(403, { ok: false, error: "此设备未获得上传权限" });
          return;
        }
        const body = await readBodyJson(req, 18 * 1024 * 1024);
        const rawName = String(body.name || "upload.bin").replace(/[^a-zA-Z0-9._\u4e00-\u9fa5-]/g, "_");
        const b64 = String(body.dataBase64 || "").replace(/^data:[^;]+;base64,/, "");
        if (!b64) {
          sendJson(400, { ok: false, error: "文件内容为空" });
          return;
        }
        const uploadDir = path.join(STARK_DIR, "remote-uploads");
        fs.mkdirSync(uploadDir, { recursive: true });
        const destName = `${Date.now()}-${rawName}`;
        const destPath = path.join(uploadDir, destName);
        fs.writeFileSync(destPath, Buffer.from(b64, "base64"));
        const isImage = /\.(png|jpe?g|webp|gif|heic)$/i.test(rawName) || String(body.mimeType || "").startsWith("image/");
        sendJson(200, { ok: true, path: destPath, name: rawName, isImage });
        return;
      }

      if (req.method === "POST" && pathname === "/api/config") {
        const body = await readBodyJson(req);
        const result = await this.handlers.setConfigOption({
          sessionId: body.sessionId || "",
          configId: body.configId,
          value: body.value,
        }).catch((e) => ({ ok: false, error: e.message }));
        sendJson(200, { ok: true, ...(result && typeof result === "object" ? result : {}) });
        return;
      }

      if (req.method === "POST" && pathname === "/api/sessions/new") {
        if (device.permissions?.canChat === false) {
          sendJson(403, { ok: false, error: "此设备未获得对话控制权限" });
          return;
        }
        const body = await readBodyJson(req);
        const created = await this.handlers.newSession({
          cwd: body.cwd || this.handlers.getActiveCwd(),
          title: body.title,
        });
        sendJson(200, { ok: true, sessionId: created?.sessionId || "", session: created });
        return;
      }

      if (req.method === "POST" && pathname === "/api/prompt") {
        if (device.permissions?.canChat === false) {
          sendJson(403, { ok: false, error: "此设备未获得对话控制权限" });
          return;
        }
        const body = await readBodyJson(req);
        const sid = String(body.sessionId || "").trim();
        const text = String(body.text || "").trim();
        if (!sid || !text) {
          sendJson(400, { ok: false, error: "缺少 sessionId 或消息内容" });
          return;
        }
        const result = await this.handlers.sendPrompt({
          sessionId: sid,
          text,
          displayText: body.displayText || text,
          attachments: Array.isArray(body.attachments) ? body.attachments : [],
          modelId: body.modelId,
          reasoningEffort: body.reasoningEffort,
          webSearchMode: body.webSearchMode,
          deepThink: body.deepThink,
          webSearch: body.webSearch,
        });
        sendJson(200, { ok: true, result });
        return;
      }

      if (req.method === "POST" && pathname === "/api/rewind") {
        if (device.permissions?.canChat !== true) {
          sendJson(403, { ok: false, error: "此设备未获得对话控制权限" });
          return;
        }
        const body = await readBodyJson(req);
        const result = await this.handlers.rewindSession(body);
        sendJson(result.ok ? 200 : 409, result);
        return;
      }

      if (req.method === "POST" && pathname === "/api/cancel") {
        const body = await readBodyJson(req);
        if (body.sessionId) {
          await this.handlers.cancelSession(body.sessionId);
        }
        sendJson(200, { ok: true });
        return;
      }

      if (req.method === "POST" && pathname === "/api/permission") {
        if (device.permissions?.canApprove === false) {
          sendJson(403, { ok: false, error: "此设备未获得权限审批授权" });
          return;
        }
        const body = await readBodyJson(req);
        await this.handlers.respondPermission({
          rpcId: Number(body.rpcId),
          optionId: body.optionId,
          cancelled: Boolean(body.cancelled),
        });
        this.notifyPermissionResolved(Number(body.rpcId));
        sendJson(200, { ok: true });
        return;
      }

      if (req.method === "POST" && pathname === "/api/shell") {
        if (device.permissions?.canRunShell === false) {
          sendJson(403, { ok: false, error: "此设备未获得远程终端执行权限" });
          return;
        }
        const body = await readBodyJson(req);
        const command = String(body.command || "").trim();
        const cwd = body.cwd || this.handlers.getActiveCwd() || HOME;
        if (!command) {
          sendJson(400, { ok: false, error: "命令不能为空" });
          return;
        }
        exec(
          command,
          { cwd, timeout: 30000, maxBuffer: 512 * 1024, env: process.env },
          (err, stdout, stderr) => {
            sendJson(200, {
              ok: !err,
              code: err ? err.code || 1 : 0,
              stdout: String(stdout || ""),
              stderr: String(stderr || ""),
              error: err ? err.message : undefined,
            });
          }
        );
        return;
      }

      if (req.method === "GET" && pathname === "/api/git") {
        const cwd = this.handlers.getActiveCwd() || HOME;
        const status = await this.handlers.getGitStatus(cwd).catch(() => null);
        sendJson(200, { ok: Boolean(status?.isGitRepo), cwd, status });
        return;
      }

      sendJson(404, { ok: false, error: "Not found" });
    } catch (err) {
      sendJson(500, { ok: false, error: err?.message || String(err) });
    }
  }

  async startServer(preferredPort) {
    if (this.httpServer && this.boundPort) {
      return { ok: true, ...this.getBaseUrls() };
    }
    const store = readStore();
    const targetPort = Number(preferredPort || store.server.port || 38420);

    const tryListen = (port) =>
      new Promise((resolve, reject) => {
        const srv = http.createServer((req, res) => this.handleHttpRequest(req, res));
        srv.once("error", reject);
        srv.listen(port, "0.0.0.0", () => {
          srv.removeAllListeners("error");
          const addr = srv.address();
          resolve({ srv, port: typeof addr === "object" && addr ? addr.port : port });
        });
      });

    let bound;
    try {
      bound = await tryListen(targetPort);
    } catch {
      bound = await tryListen(0);
    }

    this.httpServer = bound.srv;
    this.boundPort = bound.port;
    store.server.enabled = true;
    store.server.port = bound.port;
    writeStore(store);
    this.emitStateChanged();
    return { ok: true, ...this.getBaseUrls() };
  }

  async stopServer() {
    this.stopTunnel();
    this.pairingRevision++;
    this.activePairing = null;
    for (const entry of this.sseClients.values()) {
      try {
        entry.res.end();
      } catch {}
    }
    this.sseClients.clear();
    if (this.httpServer) {
      await new Promise((r) => this.httpServer.close(() => r()));
      this.httpServer = null;
    }
    this.boundPort = null;
    const store = readStore();
    store.server.enabled = false;
    writeStore(store);
    this.emitStateChanged();
    return { ok: true };
  }

  async createPairingSession(accessMode = "auto", renewId) {
    // A delayed timer may only renew its own unused session, never restart the gateway.
    if (renewId !== undefined && (!this.httpServer || this.activePairing?.id !== renewId)) {
      return { ok: false, reason: "inactive" };
    }
    const revision = ++this.pairingRevision;
    if (!this.httpServer) {
      await this.startServer();
    }
    const code = crypto.randomBytes(12).toString("hex");

    const urls = this.getBaseUrls();
    let baseUrl = urls.lanUrl;
    if (accessMode === "tunnel" && urls.tunnelUrl) baseUrl = urls.tunnelUrl;
    else if (accessMode === "tailscale" && urls.tailscaleUrl) baseUrl = urls.tailscaleUrl;
    else if (accessMode === "custom" && urls.customUrl) baseUrl = urls.customUrl;
    else if (accessMode === "auto") baseUrl = urls.preferredUrl;

    const pairUrl = `${baseUrl}/pair?code=${encodeURIComponent(code)}`;
    const qrSvg = await QRCode.toString(pairUrl, {
      type: "svg",
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#111827", light: "#ffffff" },
    });

    // Publish only after rendering succeeds, and only if this request is still current.
    if (revision !== this.pairingRevision || !this.httpServer) {
      return { ok: false, reason: "inactive" };
    }
    const id = crypto.randomUUID();
    let pin;
    do {
      pin = String(crypto.randomInt(100000, 1000000));
    } while (pin === this.activePairing?.pin);
    const expiresAt = Date.now() + 5 * 60 * 1000;
    this.activePairing = { id, code, pin, expiresAt };
    this.emitStateChanged();
    return {
      ok: true,
      id,
      code,
      pin,
      expiresAt,
      baseUrl,
      pairUrl,
      qrSvg,
      urls,
    };
  }

  updateServerConfig(patch = {}) {
    const store = readStore();
    store.server = { ...store.server, ...patch };
    writeStore(store);
    this.emitStateChanged();
    return { ok: true, state: this.getState() };
  }

  // Cross-network HTTPS Tunnel (Cloudflare Quick Tunnel with auto-install + SSH localhost.run fallback)
  detectCloudflared() {
    const candidates = [
      MANAGED_CLOUDFLARED,
      "/opt/homebrew/bin/cloudflared",
      "/usr/local/bin/cloudflared",
      "/usr/bin/cloudflared",
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  async ensureCloudflaredInstalled() {
    const existing = this.detectCloudflared();
    if (existing) return existing;
    if (process.platform !== "darwin" && process.platform !== "linux") return null;

    fs.mkdirSync(STARK_BIN_DIR, { recursive: true });
    const arch = process.arch === "arm64" ? "arm64" : "amd64";
    const isDarwin = process.platform === "darwin";
    const url = isDarwin
      ? `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-${arch}.tgz`
      : `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}`;

    const proxy = detectSystemProxyUrl();
    const proxyArgs = proxy ? ["-x", proxy] : [];

    this.tunnelStatus = "installing";
    this.tunnelError = null;
    this.emitStateChanged();

    if (isDarwin) {
      const tmpTgz = path.join(STARK_BIN_DIR, `cloudflared-${Date.now()}.tgz`);
      try {
        await new Promise((resolve, reject) => {
          execFile(
            "/usr/bin/curl",
            ["-fL", "--connect-timeout", "15", "--max-time", "90", ...proxyArgs, "-o", tmpTgz, url],
            { timeout: 95000 },
            (err) => (err ? reject(err) : resolve())
          );
        });
        await new Promise((resolve, reject) => {
          execFile(
            "/usr/bin/tar",
            ["-xzf", tmpTgz, "-C", STARK_BIN_DIR],
            { timeout: 20000 },
            (err) => (err ? reject(err) : resolve())
          );
        });
        if (fs.existsSync(MANAGED_CLOUDFLARED)) {
          fs.chmodSync(MANAGED_CLOUDFLARED, 0o755);
          return MANAGED_CLOUDFLARED;
        }
      } catch {
        // fallback below
      } finally {
        try {
          if (fs.existsSync(tmpTgz)) fs.unlinkSync(tmpTgz);
        } catch {}
      }
      return null;
    }

    try {
      await new Promise((resolve, reject) => {
        execFile(
          "/usr/bin/curl",
          ["-fL", "--connect-timeout", "15", "--max-time", "90", ...proxyArgs, "-o", MANAGED_CLOUDFLARED, url],
          { timeout: 95000 },
          (err) => (err ? reject(err) : resolve())
        );
      });
      fs.chmodSync(MANAGED_CLOUDFLARED, 0o755);
      return MANAGED_CLOUDFLARED;
    } catch {
      return null;
    }
  }

  startSshFallbackTunnel(port) {
    return new Promise((resolve) => {
      const proc = spawn(
        "/usr/bin/ssh",
        [
          "-o", "StrictHostKeyChecking=no",
          "-o", "UserKnownHostsFile=/dev/null",
          "-o", "ServerAliveInterval=30",
          "-o", "ExitOnForwardFailure=yes",
          "-R", `80:127.0.0.1:${port}`,
          "nokey@localhost.run",
        ],
        { stdio: ["ignore", "pipe", "pipe"] }
      );
      this.tunnelProc = proc;
      let settled = false;

      const onData = (buf) => {
        const txt = buf.toString("utf8");
        const m = txt.match(/https:\/\/[a-z0-9-]+\.lhr\.life/i);
        if (m && !settled) {
          settled = true;
          this.tunnelUrl = m[0];
          this.tunnelProvider = "localhost.run";
          this.tunnelStatus = "running";
          this.emitStateChanged();
          resolve({ ok: true, url: m[0], provider: "localhost.run" });
        }
      };

      proc.stdout.on("data", onData);
      proc.stderr.on("data", onData);
      proc.on("exit", () => {
        if (this.tunnelProc === proc) {
          this.tunnelProc = null;
          this.tunnelUrl = null;
          this.tunnelProvider = null;
          this.tunnelStatus = "stopped";
          this.emitStateChanged();
        }
        if (!settled) {
          settled = true;
          resolve({ ok: false, error: "公网隧道建立失败，请检查网络连接" });
        }
      });

      setTimeout(() => {
        if (!settled) {
          settled = true;
          try { proc.kill("SIGTERM"); } catch {}
          resolve({ ok: false, error: "备用 SSH 公网隧道建立超时" });
        }
      }, 15000);
    });
  }

  async startTunnel() {
    if (this.tunnelProc && this.tunnelUrl) {
      return { ok: true, url: this.tunnelUrl, provider: this.tunnelProvider };
    }
    if (!this.httpServer) {
      await this.startServer();
    }
    this.stopTunnel();

    const bin = await this.ensureCloudflaredInstalled();
    this.tunnelStatus = "starting";
    this.tunnelError = null;
    this.emitStateChanged();

    if (bin) {
      const cfRes = await new Promise((resolve) => {
        const proxy = detectSystemProxyUrl();
        const env = {
          ...process.env,
          ...(proxy ? { HTTPS_PROXY: proxy, HTTP_PROXY: proxy, ALL_PROXY: proxy } : {}),
        };
        const proc = spawn(
          bin,
          [
            "tunnel",
            "--url",
            `http://127.0.0.1:${this.boundPort}`,
            "--protocol",
            "http2",
            "--no-autoupdate",
          ],
          { stdio: ["ignore", "pipe", "pipe"], env }
        );
        this.tunnelProc = proc;
        let settled = false;

        const onData = (buf) => {
          const txt = buf.toString("utf8");
          const m = txt.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
          if (m && !settled) {
            settled = true;
            this.tunnelUrl = m[0];
            this.tunnelProvider = "cloudflare";
            this.tunnelStatus = "running";
            this.emitStateChanged();
            resolve({ ok: true, url: m[0], provider: "cloudflare" });
          }
        };

        proc.stdout.on("data", onData);
        proc.stderr.on("data", onData);
        proc.on("exit", () => {
          if (this.tunnelProc === proc) {
            this.tunnelProc = null;
            this.tunnelUrl = null;
            this.tunnelProvider = null;
            this.tunnelStatus = "stopped";
            this.emitStateChanged();
          }
          if (!settled) {
            settled = true;
            resolve({ ok: false, error: "Cloudflare Tunnel 启动失败" });
          }
        });

        setTimeout(() => {
          if (!settled) {
            settled = true;
            try { proc.kill("SIGTERM"); } catch {}
            resolve({ ok: false, error: "Cloudflare Tunnel 启动超时" });
          }
        }, 18000);
      });

      if (cfRes.ok) return cfRes;
    }

    // Automatic zero-dependency fallback via built-in macOS SSH reverse tunnel
    const fallbackRes = await this.startSshFallbackTunnel(this.boundPort);
    if (!fallbackRes.ok) {
      this.tunnelStatus = "error";
      this.tunnelError = fallbackRes.error || "公网隧道启动失败";
      this.emitStateChanged();
    }
    return fallbackRes;
  }

  stopTunnel() {
    if (this.tunnelProc) {
      try {
        this.tunnelProc.kill("SIGTERM");
      } catch {}
      this.tunnelProc = null;
    }
    this.tunnelUrl = null;
    this.tunnelProvider = null;
    this.tunnelStatus = "stopped";
    this.tunnelError = null;
    this.emitStateChanged();
    return { ok: true };
  }

  updatePairedDevice(id, patch = {}) {
    const store = readStore();
    store.pairedDevices = store.pairedDevices.map((d) =>
      d.id === id
        ? {
            ...d,
            ...(patch.name !== undefined ? { name: String(patch.name).trim() || d.name } : {}),
            ...(patch.permissions ? { permissions: { ...d.permissions, ...patch.permissions } } : {}),
          }
        : d
    );
    writeStore(store);
    this.emitStateChanged();
    return { ok: true, state: this.getState() };
  }

  revokePairedDevice(id) {
    const store = readStore();
    store.pairedDevices = store.pairedDevices.filter((d) => d.id !== id);
    writeStore(store);

    // Kick any live SSE stream for that device
    for (const [cid, entry] of this.sseClients.entries()) {
      if (entry.deviceId === id) {
        try {
          entry.res.write(`data: ${JSON.stringify({ type: "revoked" })}\n\n`);
          entry.res.end();
        } catch {}
        this.sseClients.delete(cid);
      }
    }
    this.emitStateChanged();
    return { ok: true, state: this.getState() };
  }

  // --- Tab 2: 控制其他设备 (Control Other S.T.A.R.K. / Agent Devices) ---
  async addControlledDevice(input = {}) {
    let baseUrl = String(input.url || "").trim();
    let code = String(input.code || input.pin || "").trim();
    let token = String(input.token || "").trim();

    // Allow pasting a full pairing URL directly (e.g. http://192.168.1.8:38420/pair?code=xxx)
    if (baseUrl.includes("/pair")) {
      try {
        const u = new URL(baseUrl);
        if (!code && u.searchParams.get("code")) code = u.searchParams.get("code");
        baseUrl = `${u.protocol}//${u.host}`;
      } catch {}
    }
    if (!baseUrl) return { ok: false, error: "请输入远程设备的连接地址或配对链接" };
    if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `http://${baseUrl}`;
    baseUrl = baseUrl.replace(/\/+$/, "");

    const myHost = detectNetworkAddresses().hostName;
    let hostName = String(input.name || "").trim();
    let platform = "Remote Host";
    let latencyMs = null;

    if (code && !token) {
      const pairRes = await httpJsonRequest(`${baseUrl}/api/pair`, {
        method: "POST",
        body: {
          code,
          deviceName: `${myHost} (S.T.A.R.K. Desktop)`,
          userAgent: `S.T.A.R.K. Desktop (${process.platform})`,
        },
      });
      if (!pairRes.json?.ok || !pairRes.json?.token) {
        return {
          ok: false,
          error: pairRes.json?.error || `配对失败 (HTTP ${pairRes.status})`,
        };
      }
      token = pairRes.json.token;
      hostName = hostName || pairRes.json.hostName || new URL(baseUrl).hostname;
      platform = pairRes.json.platform || platform;
      latencyMs = pairRes.latencyMs;
    } else {
      // Verify reachability via /api/health (supports custom token or generic remote agent server)
      const health = await httpJsonRequest(`${baseUrl}/api/health`).catch((e) => ({
        error: e.message,
      }));
      if (health.error) {
        return { ok: false, error: `无法连接到远程设备：${health.error}` };
      }
      latencyMs = health.latencyMs;
      hostName = hostName || health.json?.hostName || new URL(baseUrl).hostname;
      platform = health.json?.platform || platform;
    }

    const store = readStore();
    const item = {
      id: `peer-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
      name: hostName || new URL(baseUrl).hostname,
      url: baseUrl,
      token,
      platform,
      online: true,
      latencyMs,
      addedAt: Date.now(),
      lastCheckedAt: Date.now(),
    };
    store.controlledDevices.unshift(item);
    writeStore(store);
    this.emitStateChanged();
    return { ok: true, device: item, state: this.getState() };
  }

  async probeControlledDevice(id) {
    const store = readStore();
    const idx = store.controlledDevices.findIndex((d) => d.id === id);
    if (idx < 0) return { ok: false, error: "未找到该设备" };
    const dev = store.controlledDevices[idx];

    try {
      const endpoint = dev.token ? `${dev.url}/api/status` : `${dev.url}/api/health`;
      const res = await httpJsonRequest(endpoint, {
        headers: dev.token ? { Authorization: `Bearer ${dev.token}` } : {},
      });
      const ok = res.status >= 200 && res.status < 300;
      store.controlledDevices[idx] = {
        ...dev,
        online: ok,
        latencyMs: res.latencyMs,
        platform: res.json?.platform || dev.platform,
        activeCwd: res.json?.activeCwd || dev.activeCwd,
        sessionCount: Array.isArray(res.json?.sessions) ? res.json.sessions.length : dev.sessionCount,
        lastCheckedAt: Date.now(),
        lastError: ok ? undefined : `HTTP ${res.status}`,
      };
      writeStore(store);
      this.emitStateChanged();
      return { ok, device: store.controlledDevices[idx], statusData: res.json, state: this.getState() };
    } catch (err) {
      store.controlledDevices[idx] = {
        ...dev,
        online: false,
        lastCheckedAt: Date.now(),
        lastError: err?.message || "连接失败",
      };
      writeStore(store);
      this.emitStateChanged();
      return { ok: false, error: err?.message || "连接失败", device: store.controlledDevices[idx], state: this.getState() };
    }
  }

  async execControlledDeviceShell(id, command) {
    const store = readStore();
    const dev = store.controlledDevices.find((d) => d.id === id);
    if (!dev) return { ok: false, error: "未找到该设备" };
    try {
      const res = await httpJsonRequest(`${dev.url}/api/shell`, {
        method: "POST",
        headers: dev.token ? { Authorization: `Bearer ${dev.token}` } : {},
        body: { command },
        timeoutMs: 30000,
      });
      return res.json || { ok: false, error: `HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, error: err?.message || "执行失败" };
    }
  }

  removeControlledDevice(id) {
    const store = readStore();
    store.controlledDevices = store.controlledDevices.filter((d) => d.id !== id);
    writeStore(store);
    this.emitStateChanged();
    return { ok: true, state: this.getState() };
  }

  // --- Tab 3: Real SSH Connections ---
  listLocalSshKeys() {
    const keys = [];
    if (!fs.existsSync(SSH_DIR)) return keys;
    try {
      for (const ent of fs.readdirSync(SSH_DIR, { withFileTypes: true })) {
        if (!ent.isFile()) continue;
        if (
          ent.name.endsWith(".pub") ||
          ent.name.startsWith("known_hosts") ||
          ent.name === "config" ||
          ent.name === "authorized_keys" ||
          ent.name.startsWith(".")
        ) {
          continue;
        }
        const full = path.join(SSH_DIR, ent.name);
        try {
          const head = fs.readFileSync(full, "utf8").slice(0, 80);
          if (head.includes("PRIVATE KEY")) {
            keys.push({ name: ent.name, path: full });
          }
        } catch {}
      }
    } catch {}
    return keys;
  }

  parseSshConfigFile() {
    if (!fs.existsSync(SSH_CONFIG_FILE)) return [];
    const results = [];
    try {
      const lines = fs.readFileSync(SSH_CONFIG_FILE, "utf8").split(/\r?\n/);
      let cur = null;
      for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith("#")) continue;
        const parts = line.split(/\s+/);
        const key = parts[0].toLowerCase();
        const val = parts.slice(1).join(" ").replace(/^"(.*)"$/, "$1");
        if (key === "host") {
          if (cur && cur.host) results.push(cur);
          const alias = val.split(/\s+/)[0];
          if (!alias || alias.includes("*") || alias.includes("?")) {
            cur = null;
            continue;
          }
          cur = { name: alias, host: alias, port: 22, user: os.userInfo().username, identityFile: "", proxyJump: "" };
        } else if (cur) {
          if (key === "hostname") cur.host = val;
          else if (key === "user") cur.user = val;
          else if (key === "port") cur.port = Number(val) || 22;
          else if (key === "identityfile") cur.identityFile = val.replace(/^~\//, `${HOME}/`);
          else if (key === "proxyjump") cur.proxyJump = val;
        }
      }
      if (cur && cur.host) results.push(cur);
    } catch {}
    return results;
  }

  importFromSshConfig() {
    const parsed = this.parseSshConfigFile();
    if (parsed.length === 0) {
      return { ok: false, imported: 0, error: "未在 ~/.ssh/config 中发现可导入的主机配置" };
    }
    const store = readStore();
    const existingKeys = new Set(store.sshHosts.map((h) => `${h.user}@${h.host}:${h.port}`));
    let imported = 0;
    for (const item of parsed) {
      const sig = `${item.user}@${item.host}:${item.port}`;
      if (existingKeys.has(sig)) continue;
      existingKeys.add(sig);
      store.sshHosts.push({
        id: `ssh-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
        name: item.name,
        host: item.host,
        port: item.port || 22,
        user: item.user || os.userInfo().username,
        identityFile: item.identityFile || "",
        remotePath: "",
        proxyJump: item.proxyJump || "",
        createdAt: Date.now(),
      });
      imported += 1;
    }
    writeStore(store);
    this.emitStateChanged();
    return { ok: true, imported, state: this.getState() };
  }

  saveSshHost(input = {}) {
    const host = String(input.host || "").trim();
    if (!host) return { ok: false, error: "请输入服务器主机名或 IP 地址" };
    const user = String(input.user || os.userInfo().username || "root").trim();
    const port = Math.max(1, Math.min(65535, Number(input.port) || 22));
    const name = String(input.name || "").trim() || `${user}@${host}`;
    const identityFile = String(input.identityFile || "").trim().replace(/^~\//, `${HOME}/`);
    const remotePath = String(input.remotePath || "").trim();
    const proxyJump = String(input.proxyJump || "").trim();

    const store = readStore();
    const now = Date.now();
    let saved;
    if (input.id) {
      const idx = store.sshHosts.findIndex((h) => h.id === input.id);
      if (idx >= 0) {
        saved = {
          ...store.sshHosts[idx],
          name,
          host,
          port,
          user,
          identityFile,
          remotePath,
          proxyJump,
          updatedAt: now,
        };
        store.sshHosts[idx] = saved;
      }
    }
    if (!saved) {
      saved = {
        id: `ssh-${now.toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
        name,
        host,
        port,
        user,
        identityFile,
        remotePath,
        proxyJump,
        createdAt: now,
        updatedAt: now,
      };
      store.sshHosts.unshift(saved);
    }
    writeStore(store);

    if (input.syncToSshConfig) {
      this.appendHostToSshConfig(saved);
    }

    this.emitStateChanged();
    return { ok: true, host: saved, state: this.getState() };
  }

  appendHostToSshConfig(item) {
    try {
      fs.mkdirSync(SSH_DIR, { recursive: true, mode: 0o700 });
      const alias = item.name.replace(/[^a-zA-Z0-9._-]/g, "-") || item.host;
      const existing = fs.existsSync(SSH_CONFIG_FILE) ? fs.readFileSync(SSH_CONFIG_FILE, "utf8") : "";
      if (new RegExp(`^Host\\s+${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m").test(existing)) {
        return;
      }
      const block = [
        "",
        `# Added by S.T.A.R.K. Desktop`,
        `Host ${alias}`,
        `  HostName ${item.host}`,
        `  User ${item.user}`,
        `  Port ${item.port || 22}`,
        ...(item.identityFile ? [`  IdentityFile ${item.identityFile}`] : []),
        ...(item.proxyJump ? [`  ProxyJump ${item.proxyJump}`] : []),
        "",
      ].join("\n");
      fs.appendFileSync(SSH_CONFIG_FILE, block, { encoding: "utf8", mode: 0o600 });
    } catch {}
  }

  deleteSshHost(id) {
    const store = readStore();
    store.sshHosts = store.sshHosts.filter((h) => h.id !== id);
    writeStore(store);
    this.emitStateChanged();
    return { ok: true, state: this.getState() };
  }

  buildSshArgs(item, { batch = false, tty = false } = {}) {
    const args = [];
    if (tty) args.push("-t");
    if (batch) {
      args.push(
        "-o", "BatchMode=yes",
        "-o", "ConnectTimeout=8",
        "-o", "StrictHostKeyChecking=accept-new"
      );
    } else {
      args.push("-o", "StrictHostKeyChecking=accept-new");
    }
    if (item.port && Number(item.port) !== 22) {
      args.push("-p", String(item.port));
    }
    if (item.identityFile) {
      args.push("-i", item.identityFile);
    }
    if (item.proxyJump) {
      args.push("-J", item.proxyJump);
    }
    args.push(`${item.user}@${item.host}`);
    return args;
  }

  buildInteractiveSshCommand(item) {
    const args = this.buildSshArgs(item, { batch: false, tty: true });
    let cmd = ["ssh", ...args.map(shellEscape)].join(" ");
    if (item.remotePath) {
      cmd += ` ${shellEscape(`cd ${shellEscape(item.remotePath)} && exec $SHELL -l`)}`;
    }
    return cmd;
  }

  testSshHost(id) {
    const store = readStore();
    const idx = store.sshHosts.findIndex((h) => h.id === id);
    if (idx < 0) return Promise.resolve({ ok: false, error: "未找到该 SSH 连接" });
    const item = store.sshHosts[idx];
    const probeScript =
      'echo "STARK_OK"; hostname; uname -srm; pwd; for t in git node python3 grok codex; do command -v $t >/dev/null 2>&1 && printf "%s " "$t"; done; echo ""';
    const args = [...this.buildSshArgs(item, { batch: true }), probeScript];
    const started = Date.now();

    return new Promise((resolve) => {
      execFile("/usr/bin/ssh", args, { timeout: 12000, maxBuffer: 256 * 1024 }, (err, stdout, stderr) => {
        const latencyMs = Date.now() - started;
        if (err) {
          const reason = (stderr || err.message || "SSH 连接失败").trim().split("\n")[0];
          store.sshHosts[idx] = {
            ...item,
            lastStatus: "error",
            lastError: reason,
            lastCheckedAt: Date.now(),
          };
          writeStore(store);
          this.emitStateChanged();
          resolve({ ok: false, error: reason, latencyMs, host: store.sshHosts[idx], state: this.getState() });
          return;
        }
        const lines = String(stdout || "").trim().split(/\r?\n/);
        const remoteHost = lines[1] || item.host;
        const remoteOs = lines[2] || "Unix";
        const remotePwd = lines[3] || "~";
        const tools = (lines[4] || "").trim().split(/\s+/).filter(Boolean);
        store.sshHosts[idx] = {
          ...item,
          lastStatus: "ok",
          lastError: undefined,
          latencyMs,
          remoteHost,
          remoteOs,
          remotePwd,
          detectedTools: tools,
          lastCheckedAt: Date.now(),
        };
        writeStore(store);
        this.emitStateChanged();
        resolve({ ok: true, latencyMs, host: store.sshHosts[idx], state: this.getState() });
      });
    });
  }

  execSshCommand(id, command, remoteCwd) {
    const store = readStore();
    const item = store.sshHosts.find((h) => h.id === id);
    if (!item) return Promise.resolve({ ok: false, error: "未找到该 SSH 连接" });
    const dir = remoteCwd || item.remotePath;
    const wrapped = dir ? `cd ${shellEscape(dir)} && ${command}` : command;
    const args = [...this.buildSshArgs(item, { batch: true }), wrapped];
    const started = Date.now();
    return new Promise((resolve) => {
      execFile("/usr/bin/ssh", args, { timeout: 30000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err ? err.code || 1 : 0,
          latencyMs: Date.now() - started,
          stdout: String(stdout || ""),
          stderr: String(stderr || ""),
          error: err ? (stderr || err.message || "执行失败").trim() : undefined,
        });
      });
    });
  }

  getState() {
    const store = readStore();
    const urls = this.getBaseUrls();
    const onlineDeviceIds = new Set(Array.from(this.sseClients.values()).map((c) => c.deviceId));
    const discoveredSshHosts = this.parseSshConfigFile();

    return {
      activePairingId: this.activePairing?.id ?? null,
      server: {
        running: Boolean(this.httpServer && this.boundPort),
        port: this.boundPort || store.server.port || 38420,
        customPublicUrl: store.server.customPublicUrl || "",
        autoStart: Boolean(store.server.autoStart),
        hostName: urls.hostName,
        lanAddresses: urls.lanAddresses,
        lanUrl: urls.lanUrl,
        tailscaleUrl: urls.tailscaleUrl,
        tunnelUrl: this.tunnelUrl,
        tunnelProvider: this.tunnelProvider,
        tunnelStatus: this.tunnelStatus,
        tunnelError: this.tunnelError,
        cloudflaredAvailable: Boolean(this.detectCloudflared()),
        preferredUrl: urls.preferredUrl,
      },
      pairedDevices: store.pairedDevices.map((d) => ({
        id: d.id,
        name: d.name,
        kind: d.kind,
        osLabel: d.osLabel,
        browser: d.browser,
        ip: d.ip,
        pairedAt: d.pairedAt,
        lastSeenAt: d.lastSeenAt,
        online: onlineDeviceIds.has(d.id),
        permissions: d.permissions || { canChat: true, canApprove: true, canRunShell: true },
      })),
      controlledDevices: store.controlledDevices.map((d) => ({
        ...d,
        hasToken: Boolean(d.token),
      })),
      sshHosts: store.sshHosts.map((h) => ({
        ...h,
        sshCommand: this.buildInteractiveSshCommand(h),
      })),
      discoveredSshHosts,
      sshKeys: this.listLocalSshKeys(),
      sshConfigCount: discoveredSshHosts.length,
    };
  }
}

module.exports = { ConnectionsService };
