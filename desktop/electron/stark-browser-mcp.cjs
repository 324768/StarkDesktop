#!/usr/bin/env node
/**
 * S.T.A.R.K. Built-in Browser MCP Server (Zero-Dependency Stdio JSON-RPC 2.0)
 *
 * Bridges the Rust S.T.A.R.K. Agent (`xai-grok-pager`) to the live visible
 * Chromium `<webview>` inside S.T.A.R.K. Desktop over authenticated loopback HTTP.
 * Both the human user and S.T.A.R.K. AI share the exact same browser session.
 */

const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const readline = require("readline");

const BRIDGE_INFO_FILE = path.join(os.homedir(), ".stark", "browser-bridge.json");

const TOOLS = [
  {
    name: "browser_open",
    description:
      "Open a URL in S.T.A.R.K. Desktop's visible built-in Chromium browser pane (auto-opens the right browser tab if closed) and wait for the page to load.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Target URL (e.g. https://github.com, http://localhost:3000) or search query.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "browser_snapshot",
    description:
      "Inspect the current page in S.T.A.R.K. Desktop's built-in browser. Returns URL, title, viewport, scroll position, visible text summary, and numbered interactive DOM element refs (e1, e2, ...) that can be passed to browser_click or browser_type.",
    inputSchema: {
      type: "object",
      properties: {
        maxElements: {
          type: "integer",
          description: "Maximum interactive elements to index (default 80, max 200).",
        },
        maxTextChars: {
          type: "integer",
          description: "Maximum visible body text characters to return (default 5000, max 16000).",
        },
      },
    },
  },
  {
    name: "browser_click",
    description:
      "Click an interactive element in the built-in browser by its snapshot ref (e.g. 'e1'), CSS selector, or visible button/link text. Highlights the clicked element visibly for the user.",
    inputSchema: {
      type: "object",
      properties: {
        ref: { type: "string", description: "Element ref from browser_snapshot, e.g. 'e1'." },
        selector: { type: "string", description: "Optional CSS selector fallback." },
        text: { type: "string", description: "Optional visible button/link text fallback." },
      },
    },
  },
  {
    name: "browser_type",
    description:
      "Type text into an input, textarea, select, or contenteditable element in the built-in browser (React/Vue compatible). Optionally press Enter to submit.",
    inputSchema: {
      type: "object",
      properties: {
        ref: { type: "string", description: "Element ref from browser_snapshot, e.g. 'e3'." },
        selector: { type: "string", description: "Optional CSS selector fallback." },
        text: { type: "string", description: "Text to enter." },
        clear: {
          type: "boolean",
          description: "Whether to clear existing value before typing (default true).",
        },
        submit: {
          type: "boolean",
          description: "Whether to press Enter after typing (default false).",
        },
      },
      required: ["text"],
    },
  },
  {
    name: "browser_scroll",
    description: "Scroll the built-in browser viewport up, down, to top, or to bottom.",
    inputSchema: {
      type: "object",
      properties: {
        direction: {
          type: "string",
          enum: ["down", "up", "top", "bottom"],
          description: "Scroll direction (default 'down').",
        },
        amount: {
          type: "integer",
          description: "Pixels to scroll for 'up' or 'down' (default 640).",
        },
      },
    },
  },
  {
    name: "browser_press_key",
    description: "Send a keyboard key event to the built-in browser (e.g. Enter, Escape, Tab, ArrowDown, Backspace).",
    inputSchema: {
      type: "object",
      properties: {
        key: { type: "string", description: "Key name such as Enter, Escape, Tab, ArrowDown." },
      },
      required: ["key"],
    },
  },
  {
    name: "browser_screenshot",
    description:
      "Capture a live PNG screenshot of the visible built-in browser viewport, save it under ~/.stark/browser-shots/, and return both the image and saved file path.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "browser_get_logs",
    description:
      "Retrieve captured browser console warnings/errors, page load failures, and failed HTTP (>=400) network requests from the built-in browser.",
    inputSchema: {
      type: "object",
      properties: {
        onlyErrors: {
          type: "boolean",
          description: "Return only error-level entries (default false).",
        },
        clear: {
          type: "boolean",
          description: "Clear buffered logs after reading (default false).",
        },
      },
    },
  },
  {
    name: "browser_eval",
    description:
      "Evaluate a read-only or inspection JavaScript expression inside the active built-in browser page and return its JSON-serialized value.",
    inputSchema: {
      type: "object",
      properties: {
        expression: {
          type: "string",
          description: "JavaScript expression to evaluate in page context.",
        },
      },
      required: ["expression"],
    },
  },
];

function readBridgeInfo() {
  if (!fs.existsSync(BRIDGE_INFO_FILE)) {
    throw new Error(
      "S.T.A.R.K. Desktop 内置浏览器控制桥接尚未启动（未找到 ~/.stark/browser-bridge.json）。请确认 S.T.A.R.K. Desktop 正在运行。"
    );
  }
  const raw = JSON.parse(fs.readFileSync(BRIDGE_INFO_FILE, "utf8"));
  if (!raw || !raw.port || !raw.token) {
    throw new Error("~/.stark/browser-bridge.json 配置无效，请重启 S.T.A.R.K. Desktop。");
  }
  return raw;
}

function callBridge(method, params = {}) {
  return new Promise((resolve, reject) => {
    let info;
    try {
      info = readBridgeInfo();
    } catch (err) {
      return reject(err);
    }

    const body = JSON.stringify({ method, params });
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: info.port,
        path: "/rpc",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          Authorization: `Bearer ${info.token}`,
        },
        timeout: 30000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const rawText = Buffer.concat(chunks).toString("utf8");
          try {
            const parsed = JSON.parse(rawText);
            if (!parsed.ok) {
              return reject(new Error(parsed.error || `Bridge HTTP ${res.statusCode}`));
            }
            resolve(parsed.result);
          } catch {
            reject(new Error(`Invalid bridge response (${res.statusCode}): ${rawText.slice(0, 200)}`));
          }
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("Built-in browser action timed out (30s)"));
    });
    req.on("error", (err) => {
      reject(new Error(`无法连接 S.T.A.R.K. 内置浏览器桥接 (${err.message})`));
    });
    req.write(body);
    req.end();
  });
}

function writeJson(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function writeResult(id, result) {
  writeJson({ jsonrpc: "2.0", id, result });
}

function writeError(id, code, message) {
  writeJson({ jsonrpc: "2.0", id, error: { code, message: String(message || "Internal error") } });
}

async function handleToolCall(name, args) {
  const safeArgs = args && typeof args === "object" ? args : {};
  const map = {
    browser_open: "open",
    browser_snapshot: "snapshot",
    browser_click: "click",
    browser_type: "type",
    browser_scroll: "scroll",
    browser_press_key: "press_key",
    browser_screenshot: "screenshot",
    browser_get_logs: "get_logs",
    browser_eval: "eval",
  };
  const rpcMethod = map[name];
  if (!rpcMethod) {
    return {
      isError: true,
      content: [{ type: "text", text: `Unknown tool: ${name}` }],
    };
  }

  try {
    const result = await callBridge(rpcMethod, safeArgs);

    if (name === "browser_screenshot" && result && result.base64) {
      const { base64, mimeType, ...meta } = result;
      return {
        content: [
          {
            type: "text",
            text: `Screenshot captured (${meta.width}x${meta.height}) from ${meta.url}\nTitle: ${meta.title}\nSaved to: ${meta.path}`,
          },
          {
            type: "image",
            mimeType: mimeType || "image/png",
            data: base64,
          },
        ],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: typeof result === "string" ? result : JSON.stringify(result, null, 2),
        },
      ],
    };
  } catch (err) {
    return {
      isError: true,
      content: [{ type: "text", text: err?.message || String(err) }],
    };
  }
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== "object") return;
  const { id, method, params } = msg;

  // Notifications have no id
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === "initialize") {
      const clientProto = params?.protocolVersion || "2024-11-05";
      return writeResult(id, {
        protocolVersion: clientProto,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: "stark-browser",
          version: "1.0.0",
        },
      });
    }

    if (method === "ping") {
      return writeResult(id, {});
    }

    if (method === "tools/list") {
      return writeResult(id, { tools: TOOLS });
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      const out = await handleToolCall(toolName, toolArgs);
      return writeResult(id, out);
    }

    if (method === "resources/list") {
      return writeResult(id, { resources: [] });
    }

    if (method === "prompts/list") {
      return writeResult(id, { prompts: [] });
    }

    return writeError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    return writeError(id, -32603, err?.message || String(err));
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return;
  }
  handleMessage(parsed).catch((err) => {
    process.stderr.write(`[stark-browser-mcp] error: ${err?.stack || err}\n`);
  });
});

process.stdin.on("end", () => {
  process.exit(0);
});
