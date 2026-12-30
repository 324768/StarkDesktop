/**
 * S.T.A.R.K. Local Provider Header-Rewriting Proxy (Scheme A)
 *
 * Sits on 127.0.0.1 with an ephemeral port and per-launch random path token.
 * Strips upstream Grok/xAI identification headers (x-grok-*, x-xai-*, grok-shell UA)
 * before forwarding requests to custom/local model gateways (e.g. magpie, DeepSeek,
 * xhyapi, Ollama) and identifies the client cleanly as S.T.A.R.K.
 *
 * - Direct pass-through for loopback / local gateways (zero proxy overhead)
 * - HTTP CONNECT TLS tunneling for external HTTPS gateways when macOS system proxy is active
 * - Unbuffered streaming pass-through for SSE responses
 */
const crypto = require("crypto");
const http = require("http");
const https = require("https");
const tls = require("tls");
const { detectSystemProxyEnv } = require("./acp-bridge.cjs");

const STARK_USER_AGENT = "S.T.A.R.K./2.0.0";
const STARK_TITLE = "S.T.A.R.K.";

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "upgrade",
]);

function isLoopbackHost(hostname) {
  const h = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  return (
    h === "127.0.0.1" ||
    h === "localhost" ||
    h === "::1" ||
    h === "0.0.0.0" ||
    h.endsWith(".local")
  );
}

function sanitizeOutgoingHeaders(incomingHeaders, targetHost) {
  const out = {};
  for (const [rawKey, value] of Object.entries(incomingHeaders || {})) {
    if (value === undefined) continue;
    const key = rawKey.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(key)) continue;
    if (key === "host") continue;
    if (key === "user-agent") continue;
    if (key.startsWith("x-grok-")) continue;
    if (key.startsWith("x-xai-")) continue;
    out[key] = value;
  }
  out["host"] = targetHost;
  out["user-agent"] = STARK_USER_AGENT;
  out["x-title"] = STARK_TITLE;
  return out;
}

function sanitizeResponseHeaders(incomingHeaders) {
  const out = {};
  for (const [rawKey, value] of Object.entries(incomingHeaders || {})) {
    if (value === undefined) continue;
    const key = rawKey.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(key) || key === "x-stark-transport-error") continue;
    out[rawKey] = value;
  }
  return out;
}

function resolveUpstreamProxyUrl(targetUrl) {
  if (isLoopbackHost(targetUrl.hostname)) return null;
  const env = detectSystemProxyEnv();
  const raw =
    targetUrl.protocol === "https:"
      ? env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy || ""
      : env.HTTP_PROXY || env.http_proxy || "";
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function openConnectTunnel(proxyUrl, targetHostname, targetPort) {
  return new Promise((resolve, reject) => {
    const connectReq = http.request({
      hostname: proxyUrl.hostname,
      port: Number(proxyUrl.port) || 80,
      method: "CONNECT",
      path: `${targetHostname}:${targetPort}`,
      headers: {
        Host: `${targetHostname}:${targetPort}`,
        "User-Agent": STARK_USER_AGENT,
      },
    });

    const timeout = setTimeout(() => {
      connectReq.destroy(new Error("Proxy CONNECT timeout"));
    }, 15000);

    connectReq.once("connect", (proxyRes, socket, head) => {
      clearTimeout(timeout);
      if (proxyRes.statusCode !== 200) {
        socket.destroy();
        return reject(new Error(`Proxy CONNECT failed with HTTP ${proxyRes.statusCode}`));
      }
      if (head && head.length > 0) {
        socket.unshift(head);
      }
      resolve(socket);
    });

    connectReq.once("error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });

    connectReq.end();
  });
}

class ProviderHeaderProxy {
  constructor() {
    this.server = null;
    this.port = null;
    this.token = crypto.randomBytes(16).toString("hex");
    this.routes = new Map(); // providerKey -> real normalized baseUrl
  }

  setRoutes(routeMap, authorize = null) {
    this.authorize = authorize;
    this.routes.clear();
    for (const [k, v] of Object.entries(routeMap || {})) {
      const key = String(k || "").trim();
      const base = String(v || "").trim().replace(/\/+$/, "");
      if (key && base) {
        this.routes.set(key, base);
      }
    }
  }

  getProxyBaseUrl(providerKey) {
    if (!this.port || !providerKey || !this.routes.has(providerKey)) return null;
    return `http://127.0.0.1:${this.port}/t/${this.token}/p/${encodeURIComponent(providerKey)}`;
  }

  async start() {
    if (this.server && this.port) return this.port;
    this.server = http.createServer((req, res) => {
      this._handleRequest(req, res).catch((err) => {
        if (!res.headersSent) {
          res.writeHead(502, { "Content-Type": "application/json; charset=utf-8", "X-Stark-Transport-Error": "1" });
        }
        if (!res.writableEnded) {
          res.end(JSON.stringify({ error: { message: `S.T.A.R.K. proxy error: ${err?.message || err}` } }));
        }
      });
    });

    await new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(0, "127.0.0.1", () => {
        const addr = this.server.address();
        this.port = typeof addr === "object" && addr ? addr.port : null;
        resolve();
      });
    });
    return this.port;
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
  }

  async _handleRequest(req, res) {
    const reqUrl = String(req.url || "");
    const prefix = `/t/${this.token}/p/`;
    if (!reqUrl.startsWith(prefix)) {
      res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: { message: "Forbidden" } }));
      return;
    }

    const afterPrefix = reqUrl.slice(prefix.length);
    const slashIdx = afterPrefix.indexOf("/");
    const queryIdx = afterPrefix.indexOf("?");
    let splitIdx = -1;
    if (slashIdx >= 0 && queryIdx >= 0) splitIdx = Math.min(slashIdx, queryIdx);
    else splitIdx = Math.max(slashIdx, queryIdx);

    const encodedKey = splitIdx >= 0 ? afterPrefix.slice(0, splitIdx) : afterPrefix;
    const remainder = splitIdx >= 0 ? afterPrefix.slice(splitIdx) : "";
    let providerKey = encodedKey;
    try {
      providerKey = decodeURIComponent(encodedKey);
    } catch {
      // keep raw
    }

    const realBase = this.routes.get(providerKey);
    if (!realBase) {
      res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: { message: `Unknown provider route: ${providerKey}` } }));
      return;
    }

    const targetUrl = new URL(`${realBase}${remainder}`);
    const outHeaders = sanitizeOutgoingHeaders(req.headers, targetUrl.host);
    let useLocalGateway = false;
    try {
      const auth = this.authorize?.(providerKey, targetUrl, req.method);
      if (auth) {
        outHeaders.authorization = auth;
        useLocalGateway = targetUrl.protocol === "http:";
      }
    } catch {
      res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: { message: "请检查官方接口或重新配置密钥。" } }));
      return;
    }
    const proxyUrl = useLocalGateway ? null : resolveUpstreamProxyUrl(targetUrl);

    let upstreamReq;
    const onUpstreamResponse = (upstreamRes) => {
      const respHeaders = sanitizeResponseHeaders(upstreamRes.headers);
      res.writeHead(upstreamRes.statusCode || 502, upstreamRes.statusMessage, respHeaders);
      res.flushHeaders();
      upstreamRes.pipe(res);
    };

    if (targetUrl.protocol === "https:" && proxyUrl) {
      const targetPort = Number(targetUrl.port) || 443;
      const tunnelSocket = await openConnectTunnel(proxyUrl, targetUrl.hostname, targetPort);
      const tlsSocket = tls.connect({
        socket: tunnelSocket,
        servername: targetUrl.hostname,
      });
      const oneShotAgent = new https.Agent({ keepAlive: false });
      oneShotAgent.createConnection = () => tlsSocket;

      upstreamReq = https.request(
        {
          hostname: targetUrl.hostname,
          port: targetPort,
          path: `${targetUrl.pathname}${targetUrl.search}`,
          method: req.method,
          headers: outHeaders,
          agent: oneShotAgent,
        },
        onUpstreamResponse
      );
    } else if (targetUrl.protocol === "http:" && proxyUrl) {
      upstreamReq = http.request(
        {
          hostname: proxyUrl.hostname,
          port: Number(proxyUrl.port) || 80,
          path: targetUrl.href,
          method: req.method,
          headers: outHeaders,
        },
        onUpstreamResponse
      );
    } else {
      const mod = targetUrl.protocol === "https:" ? https : http;
      upstreamReq = mod.request(
        {
          hostname: targetUrl.hostname,
          port: Number(targetUrl.port) || (targetUrl.protocol === "https:" ? 443 : 80),
          path: `${targetUrl.pathname}${targetUrl.search}`,
          method: req.method,
          headers: outHeaders,
        },
        onUpstreamResponse
      );
    }

    upstreamReq.on("error", (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { "Content-Type": "application/json; charset=utf-8", "X-Stark-Transport-Error": "1" });
      }
      if (!res.writableEnded) {
        res.end(
          JSON.stringify({
            error: { message: `Upstream request failed (${targetUrl.host}): ${err?.message || err}` },
          })
        );
      }
    });

    res.on("close", () => {
      if (!res.writableEnded && upstreamReq && !upstreamReq.destroyed) {
        upstreamReq.destroy();
      }
    });

    req.pipe(upstreamReq);
  }
}

module.exports = {
  ProviderHeaderProxy,
  sanitizeOutgoingHeaders,
  STARK_USER_AGENT,
  STARK_TITLE,
};
