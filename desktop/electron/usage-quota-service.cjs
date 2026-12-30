/**
 * Multi-provider automatic quota / balance fetcher & local session usage statistics.
 * Adapted from cc-switch's balance.rs, usage_script.rs, and session_usage_grokbuild.rs (MIT/Apache-2.0).
 * ZERO mock data: every quota comes from real HTTP requests and every statistic comes from ~/.grok session logs.
 */
const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { detectSystemProxyEnv } = require("./acp-bridge.cjs");
const providerService = require("./provider-service.cjs");

const GROK_DIR = path.join(os.homedir(), ".grok");
const CODEX_AUTH_FILE = path.join(os.homedir(), ".codex", "auth.json");

// Transparent per-million-token USD pricing table for fallback cost estimation when CLI doesn't self-report costUsdTicks
const MODEL_PRICING_PER_M = [
  { name: "DeepSeek V4 Pro / Reasoner", match: /deepseek[-_]?v4[-_]?pro|deepseek[-_]?reasoner|deepseek[-_]?r1/i, input: 0.55, output: 2.19, cacheRead: 0.14 },
  { name: "DeepSeek V4 Flash / Chat / V3", match: /deepseek[-_]?v4[-_]?flash|deepseek[-_]?chat|deepseek[-_]?v3|deepseek[-_]?flash/i, input: 0.27, output: 1.1, cacheRead: 0.07 },
  { name: "OpenAI GPT-5 / Codex / o3", match: /gpt[-_]?5|gpt[-_]?6|codex|o3|o4/i, input: 2.0, output: 8.0, cacheRead: 0.5 },
  { name: "OpenAI GPT-4o mini", match: /gpt[-_]?4o[-_]?mini/i, input: 0.15, output: 0.6, cacheRead: 0.075 },
  { name: "OpenAI GPT-4o / 4.1", match: /gpt[-_]?4o|gpt[-_]?4\.1/i, input: 2.5, output: 10.0, cacheRead: 1.25 },
  { name: "Anthropic Claude Opus", match: /claude.*opus/i, input: 15.0, output: 75.0, cacheRead: 1.5 },
  { name: "Anthropic Claude Sonnet", match: /claude.*sonnet/i, input: 3.0, output: 15.0, cacheRead: 0.3 },
  { name: "Anthropic Claude Haiku", match: /claude.*haiku/i, input: 0.8, output: 4.0, cacheRead: 0.08 },
  { name: "Google Gemini Pro", match: /gemini.*pro/i, input: 1.25, output: 10.0, cacheRead: 0.31 },
  { name: "Google Gemini Flash", match: /gemini.*flash/i, input: 0.15, output: 0.6, cacheRead: 0.0375 },
  { name: "xAI Grok", match: /grok/i, input: 2.0, output: 6.0, cacheRead: 0.3 },
  { name: "Moonshot Kimi", match: /kimi|moonshot/i, input: 0.6, output: 2.5, cacheRead: 0.15 },
  { name: "Zhipu GLM", match: /glm|zhipu/i, input: 0.5, output: 2.0, cacheRead: 0.1 },
  { name: "Alibaba Qwen", match: /qwen/i, input: 0.4, output: 1.6, cacheRead: 0.1 },
];

function estimateCostUsd(modelId, inputTokens, outputTokens, cachedTokens) {
  const m = String(modelId || "");
  const rule = MODEL_PRICING_PER_M.find((r) => r.match.test(m));
  if (!rule) return 0;
  const cached = Math.max(0, Math.min(Number(cachedTokens) || 0, Number(inputTokens) || 0));
  const uncachedInput = Math.max(0, (Number(inputTokens) || 0) - cached);
  const out = Math.max(0, Number(outputTokens) || 0);
  return (
    (uncachedInput * rule.input + cached * rule.cacheRead + out * rule.output) / 1_000_000
  );
}

function parseNumber(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const cleaned = val.trim().replace(/,/g, "");
    if (!cleaned) return null;
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function getOrigin(urlStr) {
  try {
    const u = new URL(String(urlStr || "").trim());
    return `${u.protocol}//${u.host}`;
  } catch {
    return String(urlStr || "").trim().replace(/\/+$/, "").replace(/\/v1$/i, "");
  }
}

function getHost(urlStr) {
  try {
    return new URL(String(urlStr || "").trim()).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

function hostMatches(host, suffixes) {
  return suffixes.some((s) => host === s || host.endsWith(`.${s}`));
}

function resolveProviderApiKey(provider) {
  const env = detectSystemProxyEnv();
  if (provider.authMode === "api_key" && provider.apiKey) {
    return String(provider.apiKey).trim();
  }
  if (provider.authMode === "env_key" && provider.envKey) {
    return String(env[provider.envKey] || process.env[provider.envKey] || "").trim();
  }
  return String(provider.apiKey || "").trim();
}

function httpRequestJson({ url, method = "GET", headers = {}, body = null, timeoutSec = 10 }) {
  return new Promise((resolve) => {
    const env = detectSystemProxyEnv();
    const args = [
      "-sS",
      "--max-time",
      String(Math.max(3, Math.min(30, Number(timeoutSec) || 10))),
      "-X",
      String(method || "GET").toUpperCase(),
      "-w",
      "\n__HTTP_CODE__:%{http_code}",
      "-H",
      "Accept: application/json",
      "-H",
      "User-Agent: S.T.A.R.K.-Desktop/1.0",
    ];
    for (const [k, v] of Object.entries(headers || {})) {
      if (v !== undefined && v !== null && String(v) !== "") {
        args.push("-H", `${k}: ${v}`);
      }
    }
    if (body !== null && body !== undefined) {
      args.push("-d", typeof body === "string" ? body : JSON.stringify(body));
    }
    args.push(url);

    execFile("curl", args, { env, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        return resolve({ ok: false, status: 0, error: (stderr || err.message || "网络请求失败").trim() });
      }
      const raw = String(stdout || "");
      const idx = raw.lastIndexOf("\n__HTTP_CODE__:");
      const bodyStr = idx >= 0 ? raw.slice(0, idx).trim() : raw.trim();
      const status = idx >= 0 ? parseInt(raw.slice(idx + "\n__HTTP_CODE__:".length).trim(), 10) : 0;
      let json = null;
      try {
        json = JSON.parse(bodyStr);
      } catch {
        // non-JSON
      }
      if (status >= 200 && status < 300 && json !== null) {
        return resolve({ ok: true, status, json, raw: bodyStr });
      }
      if (status === 401 || status === 403) {
        return resolve({ ok: false, status, authError: true, json, error: `认证失败 (HTTP ${status})` });
      }
      const errDetail =
        json?.error?.message ||
        json?.message ||
        json?.detail ||
        (status ? `HTTP ${status}` : "响应格式非 JSON");
      return resolve({ ok: false, status, json, error: String(errDetail).slice(0, 180) });
    });
  });
}

// ── Individual Built-in Quota Parsers (ported from cc-switch balance.rs & subscription.rs) ──

async function queryDeepSeek(apiKey, baseUrl) {
  const origin = getOrigin(baseUrl) || "https://api.deepseek.com";
  const url = `${origin}/user/balance`;
  const res = await httpRequestJson({
    url,
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return { supported: true, ok: false, source: "deepseek", error: res.error, items: [] };
  const infos = Array.isArray(res.json?.balance_infos) ? res.json.balance_infos : [];
  let items = infos.map((info) => {
    const currency = info.currency || "CNY";
    const remaining = parseNumber(info.total_balance);
    const granted = parseNumber(info.granted_balance);
    const toppedUp = parseNumber(info.topped_up_balance);
    const extras = [];
    if (toppedUp !== null && toppedUp > 0) extras.push(`充值 ${toppedUp.toFixed(2)}`);
    if (granted !== null && granted > 0) extras.push(`赠送 ${granted.toFixed(2)}`);
    return {
      planName: `DeepSeek (${currency})`,
      remaining,
      unit: currency,
      isValid: true,
      toppedUp: toppedUp !== null && toppedUp > 0 ? toppedUp : undefined,
      granted: granted !== null && granted > 0 ? granted : undefined,
      extra: extras.join(" · ") || undefined,
    };
  });
  // cc-switch rule: hide empty zero wallets if another currency wallet has positive balance
  if (items.some((i) => typeof i.remaining === "number" && i.remaining > 0)) {
    items = items.filter((i) => i.remaining === null || i.remaining > 0);
  }
  return {
    supported: true,
    ok: true,
    source: "deepseek",
    isAvailable: res.json?.is_available !== false,
    items,
  };
}

async function queryOpenRouter(apiKey, baseUrl) {
  const clean = String(baseUrl || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
  const creditsRes = await httpRequestJson({
    url: `${clean}/credits`,
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (creditsRes.ok) {
    const d = creditsRes.json?.data || creditsRes.json || {};
    const total = parseNumber(d.total_credits);
    const used = parseNumber(d.total_usage);
    if (total !== null && used !== null) {
      return {
        supported: true,
        ok: true,
        source: "openrouter",
        items: [
          {
            planName: "OpenRouter 账户余额",
            remaining: Math.max(0, total - used),
            total,
            used,
            unit: "USD",
            isValid: true,
          },
        ],
      };
    }
  }
  // Non-admin keys get 403 on /credits → fallback to /key
  const keyRes = await httpRequestJson({
    url: `${clean}/key`,
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!keyRes.ok) return { supported: true, ok: false, source: "openrouter", error: keyRes.error, items: [] };
  const d = keyRes.json?.data || keyRes.json || {};
  const total = parseNumber(d.limit);
  const remaining = parseNumber(d.limit_remaining);
  const used = parseNumber(d.usage);
  return {
    supported: true,
    ok: true,
    source: "openrouter",
    items: [
      {
        planName: total !== null ? "OpenRouter Key 限额" : "OpenRouter 累计用量",
        remaining,
        total,
        used: used !== null ? used : total !== null && remaining !== null ? total - remaining : null,
        unit: "USD",
        isValid: true,
      },
    ],
  };
}

async function querySiliconFlow(apiKey, host) {
  const isCn = host.endsWith(".cn");
  const url = `https://${isCn ? "api.siliconflow.cn" : "api.siliconflow.com"}/v1/user/info`;
  const res = await httpRequestJson({
    url,
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return { supported: true, ok: false, source: "siliconflow", error: res.error, items: [] };
  const d = res.json?.data || {};
  const totalBalance = parseNumber(d.totalBalance ?? d.balance);
  const chargeBalance = parseNumber(d.chargeBalance);
  const unit = isCn ? "CNY" : "USD";
  return {
    supported: true,
    ok: true,
    source: "siliconflow",
    items: [
      {
        planName: isCn ? "硅基流动" : "SiliconFlow",
        remaining: totalBalance,
        unit,
        isValid: true,
        extra: chargeBalance !== null ? `充值余额 ${chargeBalance.toFixed(2)} ${unit}` : undefined,
      },
    ],
  };
}

async function queryStepFun(apiKey) {
  const res = await httpRequestJson({
    url: "https://api.stepfun.com/v1/accounts",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return { supported: true, ok: false, source: "stepfun", error: res.error, items: [] };
  return {
    supported: true,
    ok: true,
    source: "stepfun",
    items: [
      {
        planName: "阶跃星辰 StepFun",
        remaining: parseNumber(res.json?.balance) ?? 0,
        unit: "CNY",
        isValid: true,
      },
    ],
  };
}

async function queryNovita(apiKey) {
  const res = await httpRequestJson({
    url: "https://api.novita.ai/v3/user/balance",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return { supported: true, ok: false, source: "novita", error: res.error, items: [] };
  const rawBal = parseNumber(res.json?.availableBalance);
  return {
    supported: true,
    ok: true,
    source: "novita",
    items: [
      {
        planName: "Novita AI",
        remaining: rawBal !== null ? rawBal / 10000 : null,
        unit: "USD",
        isValid: true,
      },
    ],
  };
}

async function queryMoonshot(apiKey, baseUrl) {
  const clean = String(baseUrl || "https://api.moonshot.cn/v1").replace(/\/+$/, "");
  const res = await httpRequestJson({
    url: `${clean}/users/me/balance`,
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return { supported: true, ok: false, source: "moonshot", error: res.error, items: [] };
  const d = res.json?.data || res.json || {};
  const isCn = clean.includes(".cn");
  return {
    supported: true,
    ok: true,
    source: "moonshot",
    items: [
      {
        planName: "Moonshot / Kimi",
        remaining: parseNumber(d.available_balance),
        unit: isCn ? "CNY" : "USD",
        isValid: true,
      },
    ],
  };
}

function parseNewApiTokenQuota(json, label, unit = "USD") {
  const d = json?.data || json;
  if (!d || typeof d !== "object") return null;
  // 88API / NewAPI /api/usage/token/ format (500000 quota = 1 unit)
  const uq = d.user_quota;
  if (uq && typeof uq === "object" && parseNumber(uq.total_available) !== null) {
    const rem = parseNumber(uq.total_available) / 500000;
    const used = parseNumber(uq.total_used) !== null ? parseNumber(uq.total_used) / 500000 : null;
    const total = used !== null ? rem + used : null;
    return [{ planName: label, remaining: rem, used, total, unit, isValid: true }];
  }
  if (d.unlimited_quota === true) {
    const used = parseNumber(d.total_used);
    return [
      {
        planName: label,
        remaining: null,
        used: used !== null ? used / 500000 : null,
        unit,
        isValid: true,
        extra: "不限额度",
      },
    ];
  }
  const avail = parseNumber(d.total_available);
  const used = parseNumber(d.total_used);
  const granted = parseNumber(d.total_granted);
  if (avail !== null || granted !== null) {
    return [
      {
        planName: d.name || label,
        remaining: avail !== null ? avail / 500000 : null,
        used: used !== null ? used / 500000 : null,
        total: granted !== null ? granted / 500000 : avail !== null && used !== null ? (avail + used) / 500000 : null,
        unit,
        isValid: true,
      },
    ];
  }
  // NewAPI /api/user/self format
  const quota = parseNumber(d.quota);
  const usedQuota = parseNumber(d.used_quota);
  if (quota !== null) {
    const rem = quota / 500000;
    const u = usedQuota !== null ? usedQuota / 500000 : null;
    return [
      {
        planName: d.group || label,
        remaining: rem,
        used: u,
        total: u !== null ? rem + u : null,
        unit,
        isValid: true,
      },
    ];
  }
  return null;
}

function parseSub2ApiResponse(json, label) {
  if (!json || typeof json !== "object") return null;
  const quota = json.quota || {};
  const hasAny =
    typeof json.remaining === "number" ||
    typeof quota.limit === "number" ||
    typeof quota.used === "number" ||
    typeof json.planName === "string";
  if (!hasAny) return null;
  const unit = json.unit || quota.unit || "USD";
  const remaining = parseNumber(json.remaining);
  const total = parseNumber(quota.limit);
  const used = parseNumber(quota.used);
  return [
    {
      planName: json.planName || label,
      remaining: remaining !== null ? remaining : total !== null && used !== null ? Math.max(0, total - used) : null,
      total: total !== null && total > 0 ? total : null,
      used,
      unit,
      isValid: json.isValid !== false,
      invalidMessage: json.isValid === false ? String(json.status || "不可用") : undefined,
    },
  ];
}

async function queryCodexLocalOAuth() {
  try {
    if (!fs.existsSync(CODEX_AUTH_FILE)) return null;
    const auth = JSON.parse(fs.readFileSync(CODEX_AUTH_FILE, "utf8"));
    const accessToken = auth?.tokens?.access_token || auth?.access_token;
    if (!accessToken) return null;
    const accountId = auth?.tokens?.account_id || auth?.account_id;
    const headers = { Authorization: `Bearer ${accessToken}` };
    if (accountId) headers["chatgpt-account-id"] = accountId;

    const res = await httpRequestJson({
      url: "https://chatgpt.com/backend-api/wham/usage",
      headers,
    });
    if (!res.ok || !res.json) {
      return {
        supported: true,
        ok: false,
        source: "codex-oauth",
        error: res.error || "Codex OAuth 额度查询失败",
        items: [],
      };
    }
    const items = [];
    const rl = res.json.rate_limit || {};
    const addWindow = (win, label) => {
      if (!win || typeof win !== "object") return;
      const usedPct = parseNumber(win.used_percent);
      if (usedPct === null) return;
      const remPct = Math.max(0, Math.min(100, 100 - usedPct));
      let resetHint = "";
      if (win.reset_after_seconds > 0) {
        const hrs = Math.floor(win.reset_after_seconds / 3600);
        const mins = Math.floor((win.reset_after_seconds % 3600) / 60);
        const days = Math.floor(hrs / 24);
        resetHint = days > 0 ? `${days}天${hrs % 24}小时后重置` : hrs > 0 ? `${hrs}小时${mins}分钟后重置` : `${mins}分钟后重置`;
      }
      items.push({
        planName: label,
        windowKey: label === "5 小时限额" ? "5h" : "weekly",
        remaining: remPct,
        used: usedPct,
        total: 100,
        unit: "%",
        isValid: true,
        resetAfterSeconds: win.reset_after_seconds > 0 ? Number(win.reset_after_seconds) : undefined,
        resetHint: resetHint || undefined,
      });
    };
    addWindow(rl.primary_window, "5 小时限额");
    addWindow(rl.secondary_window, "每周限额");
    const creditsBal = parseNumber(res.json?.credits?.balance);
    if (creditsBal !== null && creditsBal > 0) {
      items.push({
        planName: "Codex Credits",
        remaining: creditsBal,
        unit: "USD",
        isValid: true,
      });
    }
    return {
      supported: true,
      ok: true,
      source: "codex-oauth",
      planType: res.json.plan_type || undefined,
      items,
    };
  } catch {
    return null;
  }
}

async function queryRelayAutoProbe(provider, apiKey) {
  const origin = getOrigin(provider.baseUrl);
  const host = getHost(provider.baseUrl);
  const is88Api = hostMatches(host, ["88api.ai", "88api.net"]);
  const unitHint = is88Api ? "CNY" : "USD";
  const authHeaders = { Authorization: `Bearer ${apiKey}` };

  // 1) NewAPI / 88API token quota endpoint
  const r1 = await httpRequestJson({
    url: `${origin}/api/usage/token/`,
    headers: authHeaders,
    timeoutSec: 7,
  });
  if (r1.ok) {
    const parsed = parseNewApiTokenQuota(r1.json, provider.name, unitHint);
    if (parsed) return { supported: true, ok: true, source: is88Api ? "88api" : "newapi-token", items: parsed };
  }
  if (is88Api) {
    return { supported: true, ok: false, source: "88api", error: r1.error || "请在 88API 控制台开启 Key 额度查询权限", items: [] };
  }

  // 2) Sub2API /v1/usage
  const r2 = await httpRequestJson({
    url: `${origin}/v1/usage`,
    headers: authHeaders,
    timeoutSec: 7,
  });
  if (r2.ok) {
    const parsed = parseSub2ApiResponse(r2.json, provider.name);
    if (parsed) return { supported: true, ok: true, source: "sub2api", items: parsed };
  }

  // 3) DeepSeek-compatible /user/balance on custom relay
  const r3 = await httpRequestJson({
    url: `${origin}/user/balance`,
    headers: authHeaders,
    timeoutSec: 7,
  });
  if (r3.ok && Array.isArray(r3.json?.balance_infos)) {
    const items = r3.json.balance_infos.map((info) => ({
      planName: `${provider.name} (${info.currency || "USD"})`,
      remaining: parseNumber(info.total_balance),
      unit: info.currency || "USD",
      isValid: true,
    }));
    return { supported: true, ok: true, source: "deepseek-compat", items };
  }

  // 4) Classic OneAPI / OpenAI-compatible dashboard billing subscription + usage
  const r4 = await httpRequestJson({
    url: `${origin}/v1/dashboard/billing/subscription`,
    headers: authHeaders,
    timeoutSec: 7,
  });
  if (r4.ok && r4.json) {
    const hardLimit = parseNumber(r4.json.hard_limit_usd ?? r4.json.system_hard_limit_usd);
    if (hardLimit !== null) {
      const now = new Date();
      const start = new Date(now.getTime() - 90 * 86400000).toISOString().slice(0, 10);
      const end = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
      const uRes = await httpRequestJson({
        url: `${origin}/v1/dashboard/billing/usage?start_date=${start}&end_date=${end}`,
        headers: authHeaders,
        timeoutSec: 7,
      });
      const usedUsd = uRes.ok && parseNumber(uRes.json?.total_usage) !== null
        ? parseNumber(uRes.json.total_usage) / 100
        : null;
      return {
        supported: true,
        ok: true,
        source: "oneapi-billing",
        items: [
          {
            planName: r4.json.plan?.title || provider.name,
            total: hardLimit,
            used: usedUsd,
            remaining: usedUsd !== null ? Math.max(0, hardLimit - usedUsd) : hardLimit,
            unit: "USD",
            isValid: true,
          },
        ],
      };
    }
  }

  return {
    supported: false,
    ok: false,
    source: "unsupported",
    error: "未自动检测到标准余额接口，可点击右侧「配置查询」填入 New API / Sub2API / 自定义脚本",
    items: [],
  };
}

// ── Custom cc-switch-compatible script / template runner ──

async function executeCustomQuotaConfig(provider, cfg) {
  const apiKey = String(cfg.apiKey || "").trim() || resolveProviderApiKey(provider);
  const baseUrl = String(cfg.baseUrl || "").trim().replace(/\/+$/, "") || String(provider.baseUrl || "").replace(/\/+$/, "");
  const origin = getOrigin(baseUrl);
  const accessToken = String(cfg.accessToken || "").trim();
  const userId = String(cfg.userId || "").trim();
  const tpl = cfg.templateType || "auto";

  if (tpl === "newapi") {
    if (!accessToken) {
      return { supported: true, ok: false, source: "newapi", error: "New API 模式需要填写系统访问令牌 (Access Token)", items: [] };
    }
    const headers = { Authorization: `Bearer ${accessToken}` };
    if (userId) headers["New-Api-User"] = userId;
    const res = await httpRequestJson({ url: `${origin}/api/user/self`, headers });
    if (!res.ok) return { supported: true, ok: false, source: "newapi", error: res.error, items: [] };
    const parsed = parseNewApiTokenQuota(res.json, provider.name, cfg.unit || "USD");
    if (!parsed) {
      return { supported: true, ok: false, source: "newapi", error: res.json?.message || "未找到 quota 字段", items: [] };
    }
    return { supported: true, ok: true, source: "newapi", items: parsed };
  }

  if (tpl === "sub2api") {
    const res = await httpRequestJson({
      url: `${origin}/v1/usage`,
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return { supported: true, ok: false, source: "sub2api", error: res.error, items: [] };
    const parsed = parseSub2ApiResponse(res.json, provider.name);
    if (!parsed) {
      return { supported: true, ok: false, source: "sub2api", error: "返回格式与 Sub2API 不匹配", items: [] };
    }
    return { supported: true, ok: true, source: "sub2api", items: parsed };
  }

  if (tpl === "script" && cfg.scriptCode) {
    try {
      const replaced = String(cfg.scriptCode)
        .replace(/\{\{apiKey\}\}/g, apiKey)
        .replace(/\{\{baseUrl\}\}/g, baseUrl)
        .replace(/\{\{origin\}\}/g, origin)
        .replace(/\{\{accessToken\}\}/g, accessToken)
        .replace(/\{\{userId\}\}/g, userId);

      const sandbox = Object.create(null);
      const evaluated = vm.runInNewContext(`(${replaced})`, sandbox, { timeout: 1500 });
      if (!evaluated || !evaluated.request || !evaluated.request.url) {
        return { supported: true, ok: false, source: "script", error: "脚本缺少 request.url 配置", items: [] };
      }
      const reqRes = await httpRequestJson({
        url: String(evaluated.request.url),
        method: evaluated.request.method || "GET",
        headers: evaluated.request.headers || {},
        body: evaluated.request.body ?? null,
        timeoutSec: Number(cfg.timeoutSec) || 10,
      });
      if (!reqRes.ok) {
        return { supported: true, ok: false, source: "script", error: reqRes.error, items: [] };
      }
      if (typeof evaluated.extractor !== "function") {
        return { supported: true, ok: false, source: "script", error: "脚本缺少 extractor(response) 函数", items: [] };
      }
      const extracted = vm.runInNewContext(
        "extractor(response)",
        { extractor: evaluated.extractor, response: reqRes.json },
        { timeout: 1500 }
      );
      const arr = Array.isArray(extracted) ? extracted : extracted ? [extracted] : [];
      const items = arr.map((item) => ({
        planName: item.planName || provider.name,
        remaining: parseNumber(item.remaining),
        used: parseNumber(item.used),
        total: parseNumber(item.total),
        unit: item.unit || "USD",
        isValid: item.isValid !== false,
        invalidMessage: item.invalidMessage || undefined,
        extra: item.extra || undefined,
      }));
      return { supported: true, ok: true, source: "script", items };
    } catch (e) {
      return { supported: true, ok: false, source: "script", error: `脚本执行失败: ${e.message}`, items: [] };
    }
  }

  return null;
}

async function querySingleProviderQuota(provider, isActive) {
  const queriedAt = Date.now();
  const baseInfo = {
    providerId: provider.id,
    providerName: provider.name,
    kind: provider.kind || "custom",
    baseUrl: provider.baseUrl || "",
    models: Array.isArray(provider.models) ? provider.models : [],
    isActive,
    quotaConfig: provider.quotaConfig || null,
    queriedAt,
  };

  // 1) Respect explicit user cc-switch quota config if configured (newapi / sub2api / script)
  if (provider.quotaConfig && provider.quotaConfig.templateType && provider.quotaConfig.templateType !== "auto") {
    const customRes = await executeCustomQuotaConfig(provider, provider.quotaConfig);
    if (customRes) return { ...baseInfo, ...customRes };
  }

  // 2) Built-in S.T.A.R.K. / xAI provider
  if (provider.id === "builtin-xai") {
    // Also check if user has local Codex OAuth logged in as secondary info only when requested, here strictly report built-in
    const hasGrokAuth =
      fs.existsSync(path.join(GROK_DIR, "auth.json")) ||
      fs.existsSync(path.join(GROK_DIR, "credentials.json")) ||
      Boolean(process.env.XAI_API_KEY);
    return {
      ...baseInfo,
      supported: true,
      ok: true,
      source: "builtin-xai",
      items: [
        {
          planName: "S.T.A.R.K. 内置引擎",
          remaining: null,
          unit: "",
          isValid: true,
          extra: hasGrokAuth ? "本地凭证已就绪 · 按实际调用计入下方用量统计" : "本地内置通道 · 详细消耗见下方用量统计",
        },
      ],
    };
  }

  const host = getHost(provider.baseUrl);
  const apiKey = resolveProviderApiKey(provider);

  // 3) OpenAI / Codex provider (check local Codex OAuth quota if no API key or codex name/host)
  if (
    hostMatches(host, ["api.openai.com", "chatgpt.com"]) ||
    /codex/i.test(provider.name || "")
  ) {
    const codexQuota = await queryCodexLocalOAuth();
    if (codexQuota && codexQuota.ok) {
      return { ...baseInfo, ...codexQuota };
    }
    if (!apiKey) {
      return {
        ...baseInfo,
        supported: true,
        ok: false,
        source: "openai",
        error: "未配置 API Key 或未检测到本机 ~/.codex/auth.json 登录态",
        items: [],
      };
    }
  }

  if (!apiKey) {
    return {
      ...baseInfo,
      supported: true,
      ok: false,
      source: "no-key",
      error: "未配置 API Key（本地模型或无鉴权端点无云端余额）",
      items: [],
    };
  }

  // 4) Auto-detect known providers (exact cc-switch host match list)
  if (hostMatches(host, ["api.deepseek.com"]) || provider.kind === "deepseek") {
    return { ...baseInfo, ...(await queryDeepSeek(apiKey, provider.baseUrl)) };
  }
  if (hostMatches(host, ["openrouter.ai"])) {
    return { ...baseInfo, ...(await queryOpenRouter(apiKey, provider.baseUrl)) };
  }
  if (hostMatches(host, ["api.siliconflow.cn", "api.siliconflow.com"])) {
    return { ...baseInfo, ...(await querySiliconFlow(apiKey, host)) };
  }
  if (hostMatches(host, ["api.stepfun.com", "api.stepfun.ai"])) {
    return { ...baseInfo, ...(await queryStepFun(apiKey)) };
  }
  if (hostMatches(host, ["api.novita.ai"])) {
    return { ...baseInfo, ...(await queryNovita(apiKey)) };
  }
  if (hostMatches(host, ["api.moonshot.cn", "api.moonshot.ai"])) {
    return { ...baseInfo, ...(await queryMoonshot(apiKey, provider.baseUrl)) };
  }

  // 5) Automatic relay / 中转站 multi-protocol probe (88API, NewAPI, Sub2API, OneAPI, DeepSeek-compat)
  return { ...baseInfo, ...(await queryRelayAutoProbe(provider, apiKey)) };
}

async function queryAllProviderQuotas(targetProviderId = null) {
  const store = providerService.readProvidersStore();
  const activeId = store.activeProviderId || "builtin-xai";

  // Strictly show ONLY providers explicitly added in "Model providers & gateways"
  // (include built-in S.T.A.R.K. / xAI ONLY when it is the active provider or no custom providers exist)
  const allProviders = store.providers.map((p) => ({ ...p, _isActive: p.id === activeId }));

  if (activeId === "builtin-xai" || allProviders.length === 0 || targetProviderId === "builtin-xai") {
    allProviders.push({
      id: "builtin-xai",
      name: "S.T.A.R.K. / xAI",
      kind: "builtin",
      baseUrl: "内置提供商",
      models: [],
      _isActive: activeId === "builtin-xai",
    });
  }

  allProviders.sort((a, b) => {
    if (a._isActive !== b._isActive) return a._isActive ? -1 : 1;
    if (a.id === "builtin-xai") return 1;
    if (b.id === "builtin-xai") return -1;
    return 0;
  });

  const filtered = targetProviderId
    ? allProviders.filter((p) => p.id === targetProviderId)
    : allProviders;

  const results = await Promise.all(
    filtered.map((p) => querySingleProviderQuota(p, p._isActive))
  );

  return {
    activeProviderId: activeId,
    quotas: results,
    queriedAt: Date.now(),
  };
}

function saveProviderQuotaConfig(providerId, quotaConfig) {
  const store = providerService.readProvidersStore();
  const idx = store.providers.findIndex((p) => p.id === providerId);
  if (idx < 0) throw new Error("未找到指定模型供应商");
  store.providers[idx] = {
    ...store.providers[idx],
    quotaConfig: quotaConfig || null,
    updatedAt: new Date().toISOString(),
  };
  providerService.writeProvidersStore(store);
  return store.providers[idx];
}

// ── Real Local Session Usage Statistics Engine (adapted from cc-switch session_usage_grokbuild.rs) ──

function formatYmd(tsMs) {
  const d = new Date(tsMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function collectGrokSessionFiles(grokDir) {
  const updateFiles = [];
  const usageJsonFiles = [];

  const scanUpdates = (root) => {
    if (!fs.existsSync(root)) return;
    let cwdDirs;
    try {
      cwdDirs = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      return;
    }
    for (const cw of cwdDirs) {
      if (!cw.isDirectory()) continue;
      const cwPath = path.join(root, cw.name);
      let sessDirs;
      try {
        sessDirs = fs.readdirSync(cwPath, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const sd of sessDirs) {
        if (!sd.isDirectory()) continue;
        const up = path.join(cwPath, sd.name, "updates.jsonl");
        updateFiles.push(up);
      }
    }
  };

  scanUpdates(path.join(grokDir, "sessions"));
  scanUpdates(path.join(grokDir, "archived_sessions"));

  for (const hostSub of ["agent-host", "agent-host-daemon"]) {
    const sessRoot = path.join(grokDir, hostSub, "sessions");
    if (!fs.existsSync(sessRoot)) continue;
    try {
      for (const sd of fs.readdirSync(sessRoot, { withFileTypes: true })) {
        if (!sd.isDirectory()) continue;
        const uj = path.join(sessRoot, sd.name, "usage.json");
        usageJsonFiles.push(uj);
      }
    } catch {
      // ignore
    }
  }

  return { updateFiles, usageJsonFiles };
}

function decodeSessionProjectName(fp) {
  try {
    const parent = path.basename(path.dirname(path.dirname(fp)));
    if (!parent || parent === "sessions") return "workspace";
    let decoded = parent;
    try {
      decoded = decodeURIComponent(parent);
    } catch {
      // keep raw
    }
    if (decoded.includes("/") || decoded.includes("\\")) {
      return path.basename(decoded.replace(/[\\/]+$/, "")) || decoded;
    }
    return decoded;
  } catch {
    return "workspace";
  }
}

// Log files consist mainly of streaming text. Scan for event names in bytes,
// then decode only candidate lines. Byte offsets also identify id-less turns.
function* usageEvents(buffer) {
  const tags = ["turn_completed", "config_option_update", "tool_call_update"].map(s => Buffer.from(s));
  const positions = tags.map(tag => buffer.indexOf(tag));
  for (;;) {
    let first = buffer.length;
    for (const pos of positions) if (pos >= 0 && pos < first) first = pos;
    if (first === buffer.length) return;
    const start = first ? buffer.lastIndexOf(10, first - 1) + 1 : 0;
    const lf = buffer.indexOf(10, first);
    const end = lf < 0 ? buffer.length : lf;
    for (let i = 0; i < positions.length; i++) {
      if (positions[i] >= 0 && positions[i] < end) positions[i] = buffer.indexOf(tags[i], end + 1);
    }
    try {
      const event = JSON.parse(buffer.toString("utf8", start, end).trim());
      if (event && typeof event === "object") yield [start, event];
    } catch { /* Incomplete or malformed JSONL record. */ }
  }
}

function parseUpdates(fp, mtimeMs, pushTurn, errorEvents) {
  const raw = fs.readFileSync(fp);
  let sessionModel = "unknown";
  const projectName = decodeSessionProjectName(fp);
  for (const [li, obj] of usageEvents(raw)) {
    const upd = obj.params?.update || obj.update || obj;
    if (upd.sessionUpdate === "config_option_update" && Array.isArray(upd.configOptions)) {
      const mOpt = upd.configOptions.find((c) => c.id === "model");
      if (mOpt?.currentValue) sessionModel = String(mOpt.currentValue);
      continue;
    }
    const rawTs = obj.timestamp || upd.timestamp || obj.createdAt || upd.endedAt;
    let tsMs = mtimeMs;
    if (typeof rawTs === "number") tsMs = rawTs > 1e12 ? rawTs : rawTs * 1000;
    else if (typeof rawTs === "string") {
      const p = Date.parse(rawTs);
      if (!Number.isNaN(p)) tsMs = p;
    }

    if (upd.sessionUpdate === "tool_call_update" && upd.status === "failed") {
      const msg =
        typeof upd.rawOutput === "string"
          ? upd.rawOutput
          : upd.rawOutput?.stderr || upd.rawOutput?.error || upd.title || "Tool execution failed";
      errorEvents.push({
        tsMs,
        model: sessionModel,
        project: projectName,
        kind: "tool",
        source: upd.title || upd.kind || "tool",
        message: String(msg).slice(0, 260),
      });
    }

    if (upd.sessionUpdate !== "turn_completed") continue;
    const promptId = upd.prompt_id || upd.promptId || upd.turnId || `${fp}:${li}`;
    const turnErr = upd.error ? String(upd.error?.message || upd.error).slice(0, 260) : undefined;
    if (turnErr) {
      errorEvents.push({
        tsMs,
        model: upd.model || sessionModel,
        project: projectName,
        source: "turn",
        message: turnErr,
      });
    }

    // Per-model breakdown if present
    const modelUsage = upd.modelUsage || upd.usage?.modelUsage;
    const modelEntries =
      modelUsage && typeof modelUsage === "object" && !Array.isArray(modelUsage)
        ? Object.entries(modelUsage)
        : [];
    if (modelEntries.length > 0) {
      for (const [mName, u] of modelEntries) {
        if (!u || typeof u !== "object") continue;
        const ticks = parseNumber(u.costUsdTicks);
        pushTurn({
          key: `${promptId}:${mName}`,
          tsMs,
          model: mName,
          project: projectName,
          input: u.inputTokens ?? u.promptTokens ?? 0,
          output: u.outputTokens ?? u.completionTokens ?? 0,
          cached: u.cachedReadTokens ?? u.cachedInputTokens ?? 0,
          reasoning: u.reasoningTokens ?? 0,
          costUsd: ticks && ticks > 0 ? ticks / 1e10 : null,
          calls: u.modelCalls ?? u.numTurns ?? 1,
          status: turnErr ? "error" : "success",
          errorMsg: turnErr,
        });
      }
    } else if (upd.usage && typeof upd.usage === "object") {
      const u = upd.usage;
      const ticks = parseNumber(u.costUsdTicks);
      pushTurn({
        key: `${promptId}:top`,
        tsMs,
        model: upd.model || u.model || sessionModel,
        project: projectName,
        input: u.inputTokens ?? u.promptTokens ?? 0,
        output: u.outputTokens ?? u.completionTokens ?? 0,
        cached: u.cachedReadTokens ?? u.cachedInputTokens ?? 0,
        reasoning: u.reasoningTokens ?? 0,
        costUsd: ticks && ticks > 0 ? ticks / 1e10 : null,
        calls: u.modelCalls ?? u.numTurns ?? 1,
        status: turnErr ? "error" : "success",
        errorMsg: turnErr,
      });
    }
  }
}

function parseHostUsage(fp, mtimeMs, pushTurn) {
  const parsed = JSON.parse(fs.readFileSync(fp, "utf8"));
  const list = Array.isArray(parsed?.turns) ? parsed.turns : [];
  const proj = decodeSessionProjectName(fp);
  for (let i = 0; i < list.length; i++) {
    const tr = list[i];
    if (!tr || typeof tr !== "object") continue;
    let tsMs = mtimeMs;
    if (typeof tr.endedAt === "number") tsMs = tr.endedAt > 1e12 ? tr.endedAt : tr.endedAt * 1000;
    else if (typeof tr.endedAt === "string") {
      const p = Date.parse(tr.endedAt);
      if (!Number.isNaN(p)) tsMs = p;
    }
    const ticks = parseNumber(tr.costUsdTicks);
    pushTurn({
      key: `${fp}:${tr.turnId || i}`,
      tsMs,
      model: tr.model || "unknown",
      project: proj,
      input: tr.inputTokens ?? 0,
      output: tr.outputTokens ?? 0,
      cached: tr.cachedReadTokens ?? tr.cachedInputTokens ?? 0,
      reasoning: tr.reasoningTokens ?? 0,
      costUsd: ticks && ticks > 0 ? ticks / 1e10 : null,
      calls: tr.modelCalls ?? 1,
      status: "success",
    });
  }
}

// Keep only fields used by analytics, never the conversation or stream chunks.
// The cache is per-process and bounded by both record count and file count.
const usageCache = new Map();
const rollups = new Map();
let cachedRecords = 0;
function evictUsageFile(fp) {
  const previous = usageCache.get(fp);
  if (!previous) return;
  cachedRecords -= previous.weight;
  usageCache.delete(fp);
  rollups.clear();
}

function readUsageFile(fp, parse) {
  const st = fs.statSync(fp, {throwIfNoEntry:false});
  if (!st?.isFile()) return null;
  const stamp = [st.ino, st.size, st.mtimeMs, st.ctimeMs].join(":");
  const hit = usageCache.get(fp);
  if (hit?.stamp === stamp) return hit;
  evictUsageFile(fp);
  const entry = { stamp, turns: [], errors: [], weight: 0 };
  parse(fp, st.mtimeMs, turn => entry.turns.push(turn), entry.errors);
  entry.weight = entry.turns.length + entry.errors.length;
  if (entry.weight <= 50000) {
    while (usageCache.size >= 2048 || cachedRecords + entry.weight > 50000)
      evictUsageFile(usageCache.keys().next().value);
    usageCache.set(fp, entry);
    cachedRecords += entry.weight;
  }
  return entry;
}

function collectUsageStatistics(range = "30d", grokDir = GROK_DIR) {
  if (!["1d","7d","30d","all"].includes(range)) range = "30d";
  const nowMs = Date.now();
  let cutoffMs = 0;
  if (range === "1d") {
    const d = new Date(nowMs);
    d.setHours(0, 0, 0, 0);
    cutoffMs = d.getTime();
  } else if (range === "7d") {
    cutoffMs = nowMs - 7 * 86400000;
  } else if (range === "30d") {
    cutoffMs = nowMs - 30 * 86400000;
  }

  const { updateFiles, usageJsonFiles } = collectGrokSessionFiles(grokDir);
  const entries = [];
  const files = new Set([...updateFiles, ...usageJsonFiles]);
  for (const fp of usageCache.keys()) if (!files.has(fp)) evictUsageFile(fp);
  for (const fp of files) {
    try {
      const entry = readUsageFile(fp, fp.endsWith(".jsonl") ? parseUpdates : parseHostUsage);
      if (entry) entries.push(entry);
      else evictUsageFile(fp);
    } catch {
      evictUsageFile(fp);
    }
  }
  // The four ranges share the same parsed events. Reuse a rollup only while
  // every file is unchanged AND no event has slid out of the requested range.
  const zone = new Date(nowMs).getTimezoneOffset();
  const last = rollups.get(range);
  if (last && last.zone === zone && cutoffMs >= last.cutoffMs && cutoffMs <= last.oldest &&
      entries.length === last.entries.length && entries.every((entry, i) => entry === last.entries[i])) {
    return { ...last.result, generatedAt: nowMs };
  }
  let oldest = Infinity;
  const turns = [];
  const errorEvents = [];
  let toolErrors = 0;
  const seenKeys = new Set();

  const pushTurn = ({ key, tsMs, model, project, input, output, cached, reasoning, costUsd, calls, status, errorMsg }) => {
    if (key && seenKeys.has(key)) return;
    if (key) seenKeys.add(key);
    if (!tsMs || tsMs < cutoffMs) return;
    oldest = Math.min(tsMs, oldest);
    const inp = Math.max(0, Number(input) || 0);
    const out = Math.max(0, Number(output) || 0);
    const cache = Math.max(0, Number(cached) || 0);
    const reas = Math.max(0, Number(reasoning) || 0);
    if (inp === 0 && out === 0 && cache === 0 && !errorMsg) return;
    const estCost =
      costUsd !== null && costUsd > 0
        ? costUsd
        : estimateCostUsd(model, inp, out, cache);
    turns.push({
      tsMs,
      date: formatYmd(tsMs),
      model: model || "unknown",
      project: project || "workspace",
      inputTokens: inp,
      outputTokens: out,
      cachedTokens: cache,
      reasoningTokens: reas,
      totalTokens: inp + out,
      costUsd: estCost,
      calls: Math.max(1, Number(calls) || 1),
      status: status || (errorMsg ? "error" : "success"),
      errorMsg: errorMsg || undefined,
    });
  };

  for (const entry of entries) {
    for (const turn of entry.turns) pushTurn(turn);
    for (const event of entry.errors) {
      if (event.tsMs < cutoffMs) continue;
      oldest = Math.min(event.tsMs, oldest);
      if (event.kind === "tool") toolErrors++;
      errorEvents.push(event);
    }
  }

  // Aggregate totals, daily buckets, per-model, per-project, and heatmap cells
  let totalInput = 0;
  let totalOutput = 0;
  let totalCached = 0;
  let totalReasoning = 0;
  let totalCostUsd = 0;
  let totalCalls = 0;
  let successCount = 0;
  let errorCount = 0;
  const dailyMap = new Map();
  const modelMap = new Map();
  const projectMap = new Map();

  for (const tr of turns) {
    totalInput += tr.inputTokens;
    totalOutput += tr.outputTokens;
    totalCached += tr.cachedTokens;
    totalReasoning += tr.reasoningTokens;
    totalCostUsd += tr.costUsd;
    totalCalls += tr.calls;
    if (tr.status === "error") errorCount += 1;
    else successCount += 1;

    const d = dailyMap.get(tr.date) || {
      date: tr.date,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      totalTokens: 0,
      requests: 0,
      costUsd: 0,
    };
    d.inputTokens += tr.inputTokens;
    d.outputTokens += tr.outputTokens;
    d.cachedTokens += tr.cachedTokens;
    d.totalTokens += tr.totalTokens;
    d.requests += 1;
    d.costUsd += tr.costUsd;
    dailyMap.set(tr.date, d);

    const m = modelMap.get(tr.model) || {
      model: tr.model,
      requests: 0,
      successes: 0,
      errors: 0,
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      totalTokens: 0,
      costUsd: 0,
    };
    m.requests += 1;
    if (tr.status === "error") m.errors += 1;
    else m.successes += 1;
    m.calls += tr.calls;
    m.inputTokens += tr.inputTokens;
    m.outputTokens += tr.outputTokens;
    m.cachedTokens += tr.cachedTokens;
    m.totalTokens += tr.totalTokens;
    m.costUsd += tr.costUsd;
    modelMap.set(tr.model, m);

    const pr = projectMap.get(tr.project) || {
      project: tr.project,
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      totalTokens: 0,
      costUsd: 0,
    };
    pr.requests += 1;
    pr.inputTokens += tr.inputTokens;
    pr.outputTokens += tr.outputTokens;
    pr.cachedTokens += tr.cachedTokens;
    pr.totalTokens += tr.totalTokens;
    pr.costUsd += tr.costUsd;
    projectMap.set(tr.project, pr);
  }

  const daily = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const byModel = Array.from(modelMap.values()).sort((a, b) => b.totalTokens - a.totalTokens);
  const byProject = Array.from(projectMap.values()).sort((a, b) => b.totalTokens - a.totalTokens);
  const recentTurns = [...turns].sort((a, b) => b.tsMs - a.tsMs).slice(0, 60);
  const sortedErrors = [...errorEvents].sort((a, b) => b.tsMs - a.tsMs).slice(0, 50);
  const cacheHitRate = totalInput > 0 ? Math.min(100, (totalCached / totalInput) * 100) : 0;

  const result = {
    range,
    scannedFiles: entries.length,
    totals: {
      turns: turns.length,
      calls: totalCalls,
      successes: successCount,
      errors: errorCount,
      toolErrors,
      inputTokens: totalInput,
      outputTokens: totalOutput,
      cachedTokens: totalCached,
      reasoningTokens: totalReasoning,
      totalTokens: totalInput + totalOutput,
      cacheHitRate,
      costUsd: totalCostUsd,
    },
    daily,
    byModel,
    byProject,
    recentTurns,
    errorEvents: sortedErrors,
    pricing: MODEL_PRICING_PER_M.map((r) => ({
      name: r.name,
      input: r.input,
      output: r.output,
      cacheRead: r.cacheRead,
    })),
    generatedAt: nowMs,
  };
  if (entries.length === usageCache.size) {
    rollups.set(range, { entries, oldest, cutoffMs, zone, result });
  }
  return result;
}

module.exports = {
  queryAllProviderQuotas,
  saveProviderQuotaConfig,
  collectUsageStatistics,
};
