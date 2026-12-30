const { execFile } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { detectSystemProxyEnv } = require("./acp-bridge.cjs");
const powertoolsService = require("./powertools-service.cjs");

const GROK_DIR = path.join(os.homedir(), ".grok");
const GROK_CONFIG_FILE = path.join(GROK_DIR, "config.toml");
const GROK_SKILLS_DIR = path.join(GROK_DIR, "skills");
const STARK_DIR = path.join(os.homedir(), ".stark");
const PLUGINS_STATE_FILE = path.join(STARK_DIR, "plugins-state.json");
const MEMORY_DIR = path.join(STARK_DIR, "memory");
const IMPORTED_DIR = path.join(STARK_DIR, "imported-plugins");
const PROVIDERS_FILE = path.join(STARK_DIR, "providers.json");

const MCP_MANAGED_START = "# >>> S.T.A.R.K. MANAGED MCP START >>>";
const MCP_MANAGED_END = "# <<< S.T.A.R.K. MANAGED MCP END <<<";

function resolveStarkBrowserMcpConfig() {
  const scriptPath = path.join(__dirname, "stark-browser-mcp.cjs");
  if (process.versions && process.versions.electron) {
    return {
      command: process.execPath,
      args: [scriptPath],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    };
  }
  return {
    command: "node",
    args: [scriptPath],
  };
}

const BUILTIN_MARKETPLACE_PLUGINS = [
  // Built-in Human-AI Shared Browser MCP (Scheme A)
  {
    id: "stark-browser",
    name: "S.T.A.R.K. Built-in Browser",
    titleZh: "S.T.A.R.K. 内置浏览器人机协同 MCP",
    repo: "stark-desktop/built-in-browser",
    repoUrl: "",
    ecosystem: "mcp",
    kind: "mcp",
    accent: "#1d64c8",
    iconKey: "globe",
    shortDesc: "让 S.T.A.R.K. 直接操作右侧内置 Chromium 浏览器（打开网页、读取 DOM、点击输入、截图与抓报错）",
    longDesc:
      "内置零依赖 MCP 服务（stark-browser）。开启后自动注册至 ~/.grok/config.toml，让 Agent 与你共享同一个右侧内置浏览器视图：AI 可实时打开网址、读取页面元素、点击填表、滚动截图并抓取 Console/HTTP 报错，你也可随时接管登录或人机验证。",
    mcpServerName: "stark-browser",
    defaultConfig: resolveStarkBrowserMcpConfig(),
  },
  // Featured Native Powertools (adapted 1:1 from WhiteBr1ck/agy-powertools with live upstream updater)
  {
    id: "stark-powertools",
    name: "S.T.A.R.K. Powertools",
    titleZh: "全能增强插件（agy-powertools 原生版 · 支持自动更新）",
    repo: "WhiteBr1ck/agy-powertools",
    repoUrl: "https://github.com/WhiteBr1ck/agy-powertools",
    ecosystem: "dsh",
    kind: "ui",
    accent: "#7c3aed",
    iconKey: "sparkles",
    shortDesc: "暖纸/莫兰迪/像素三玩偶主题、流光边框、3D 粒子球、长粘贴转附件与上游自动更新",
    longDesc:
      "基于开源项目 WhiteBr1ck/agy-powertools（MIT 协议）为 S.T.A.R.K. Desktop 深度原生移植。内置 4 套皮肤主题（含输入框像素三玩偶与 60fps 思考律动）、自定义 CSS 编辑器、工作时流光边框、3D 粒子进度球、实时速率浮标、Git 分支快捷切换、长文本粘贴转 .txt 附件，并支持直接拉取上游 GitHub Releases（稳定版 / 测试版）自动更新。",
    defaultConfig: {},
  },
  // A. DeepSeek Harness (dsh) 生态
  {
    id: "dsh-context",
    name: "DSH Context Inspector",
    titleZh: "上下文结构透视器",
    repo: "bowenliang123/dsh-context",
    repoUrl: "https://github.com/bowenliang123/dsh-context",
    ecosystem: "dsh",
    kind: "ui",
    accent: "#2563eb",
    iconKey: "layers",
    shortDesc: "可视化拆解系统提示、对话与工具输出的 Token 占比",
    longDesc:
      "开启后，在顶部栏与右侧分屏增加「Context 透视」面板，实时分析当前会话中系统提示、用户输入、模型回复与工具输出的 Token 分布和窗口使用率。",
    defaultConfig: {},
  },
  {
    id: "dsh-livo-mind-mem",
    name: "MindMem Long-Term Memory",
    titleZh: "MindMem 中文长程记忆",
    repo: "zhiruiai/dsh-livo-mind-mem-plugin",
    repoUrl: "https://github.com/zhiruiai/dsh-livo-mind-mem-plugin",
    ecosystem: "dsh",
    kind: "memory",
    accent: "#7c3aed",
    iconKey: "brain",
    shortDesc: "跨会话自动提取并注入中文长期记忆与用户偏好",
    longDesc:
      "开启后，持久化维护 ~/.stark/memory/mind-mem.md，自动为新会话注入核心长期记忆，并支持在插件面板内直接查看、编辑与归档记忆条目。",
    defaultConfig: { autoInject: true },
  },
  {
    id: "archify-dsh",
    name: "Archify Canvas",
    titleZh: "实时架构图画布",
    repo: "archify-dsh",
    repoUrl: "https://github.com/topics/dsh-plugin",
    ecosystem: "dsh",
    kind: "ui",
    accent: "#0891b2",
    iconKey: "network",
    shortDesc: "将 Agent 计划与代码架构实时渲染为交互式流程图画布",
    longDesc:
      "开启后，在右侧分屏工作区新增「架构图画布」标签页，自动解析对话中的执行计划与代码块结构，生成可缩放的架构拓扑图与节点流程图。",
    defaultConfig: {},
  },
  {
    id: "dsh-themes",
    name: "DSH Theme Studio",
    titleZh: "开源主题配色包",
    repo: "guillaumemeyer/dsh-themes",
    repoUrl: "https://github.com/guillaumemeyer/dsh-themes",
    ecosystem: "dsh",
    kind: "ui",
    accent: "#ec4899",
    iconKey: "palette",
    shortDesc: "Tokyo Night、Catppuccin、Dracula、Nord、水墨青瓷与羊皮纸",
    longDesc:
      "开启后解锁 7 套开源社区配色方案（默认 Codex / Tokyo Night / Catppuccin Mocha / Dracula / Nord / 水墨青瓷 / 羊皮纸），即时切换全局视觉风格。",
    defaultConfig: { palette: "default" },
  },
  {
    id: "dsh-telegram-notify",
    name: "Telegram & 飞书通知",
    titleZh: "Telegram / 飞书任务推送",
    repo: "emiliagarfield6-bot/dsh-telegram-notify",
    repoUrl: "https://github.com/emiliagarfield6-bot/dsh-telegram-notify",
    ecosystem: "dsh",
    kind: "notify",
    accent: "#0ea5e9",
    iconKey: "bell",
    shortDesc: "长任务完成、报错或等待授权审批时实时推送到 Telegram / 飞书",
    longDesc:
      "配置真实的 Telegram Bot Token + Chat ID 或飞书机器人 Webhook 后，每当 Agent 完成任务、发生异常或请求权限审批时自动通过 HTTPS 发送通知。",
    defaultConfig: {
      telegramToken: "",
      telegramChatId: "",
      feishuWebhook: "",
      notifyOnComplete: true,
      notifyOnPermission: true,
    },
  },
  {
    id: "deepseek-balance-whale",
    name: "Balance Whale Widget",
    titleZh: "API 余额与用量悬浮挂件",
    repo: "MeteorNOX/DeepSeek-Balance-Whale-Widget",
    repoUrl: "https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget",
    ecosystem: "dsh",
    kind: "ui",
    accent: "#4d6bfe",
    iconKey: "wallet",
    shortDesc: "右下角轻量悬浮胶囊，实时查询 DeepSeek 余额与会话 Token 消耗",
    longDesc:
      "开启后在工作区右下角展示轻量悬浮小挂件，点击即可刷新当前模型提供商的真实 API 余额（支持 DeepSeek /user/balance）及本会话实时 Token 统计。",
    defaultConfig: {},
  },

  // B. Claude Code 生态
  {
    id: "obra-superpowers",
    name: "Superpowers",
    titleZh: "Superpowers 工程方法论技能包",
    repo: "obra/superpowers",
    repoUrl: "https://github.com/obra/superpowers",
    ecosystem: "claude",
    kind: "skill",
    accent: "#f59e0b",
    iconKey: "zap",
    shortDesc: "强制 Spec 设计确认 → 拆解计划 → TDD 测试驱动 → 代码审查",
    longDesc:
      "开启后在 ~/.grok/skills/ 下自动写入 superpowers-brainstorm、superpowers-plan、superpowers-tdd 与 superpowers-review 四个标准 SKILL.md 技能，关闭后自动清理。",
    defaultConfig: {},
  },
  {
    id: "claude-mem",
    name: "Claude-Mem",
    titleZh: "跨会话自动压缩记忆",
    repo: "thedotmack/claude-mem",
    repoUrl: "https://github.com/thedotmack/claude-mem",
    ecosystem: "claude",
    kind: "memory",
    accent: "#8b5cf6",
    iconKey: "history",
    shortDesc: "自动记录每个项目的关键改动与踩坑，下次新会话自动注入",
    longDesc:
      "开启后按工作区项目隔离保存 ~/.stark/memory/projects/*.md，每轮任务完成后自动提炼摘要并在新聊天开启时注入项目上下文，防止上下文失忆。",
    defaultConfig: { autoCapture: true },
  },
  {
    id: "claude-hud",
    name: "Claude HUD",
    titleZh: "实时状态 HUD 指示条",
    repo: "jarrodwatts/claude-hud",
    repoUrl: "https://github.com/jarrodwatts/claude-hud",
    ecosystem: "claude",
    kind: "ui",
    accent: "#10b981",
    iconKey: "activity",
    shortDesc: "输入框上方常驻 HUD：上下文进度条、当前工具、分支与 Todo 进度",
    longDesc:
      "开启后在输入框上方展示极简 HUD 状态栏，实时呈现 Context 窗口占用百分比、活跃模型与推理强度、正在运行的工具名称以及执行计划完成进度。",
    defaultConfig: {},
  },
  {
    id: "oh-my-claudecode",
    name: "GSD & Oh-My-ClaudeCode",
    titleZh: "Spec 驱动与多角色编排框架",
    repo: "gsd-build/get-shit-done",
    repoUrl: "https://github.com/gsd-build/get-shit-done",
    ecosystem: "claude",
    kind: "skill",
    accent: "#ef4444",
    iconKey: "workflow",
    shortDesc: "大型项目 Spec → Plan → Implement → Verify 分阶段工作流",
    longDesc:
      "开启后写入 gsd-spec-workflow SKILL.md，并自动增强「计划模式」与「目标模式」的指令模板，执行规划、实现、自检分离的高可靠交付流程。",
    defaultConfig: {},
  },

  // C. OpenAI Codex 生态
  {
    id: "codex-github-marketplace",
    name: "Codex Open Marketplace",
    titleZh: "Codex / GitHub 插件市场导入器",
    repo: "openai/plugins",
    repoUrl: "https://github.com/openai/plugins",
    ecosystem: "codex",
    kind: "marketplace",
    accent: "#18181b",
    iconKey: "store",
    shortDesc: "一键拉取 GitHub 上的 .codex-plugin / SKILL.md / .mcp.json 仓库",
    longDesc:
      "开启后解锁右上角「添加 → 从 GitHub 导入插件或技能」，支持输入任意 owner/repo 或 GitHub 链接，自动拉取并注册标准 SKILL.md 与 MCP 配置。",
    defaultConfig: { defaultRegistry: "openai/plugins" },
  },

  // D. 通用 MCP 服务器
  {
    id: "mcp-serena",
    name: "Serena LSP",
    titleZh: "Serena 语义级代码检索与重构",
    repo: "oraios/serena",
    repoUrl: "https://github.com/oraios/serena",
    ecosystem: "mcp",
    kind: "mcp",
    accent: "#0d9488",
    iconKey: "code",
    shortDesc: "基于 LSP 的符号级定义查询、引用追踪与精准代码重构 MCP",
    longDesc:
      "开启后自动将 [mcp_servers.serena] 写入 ~/.grok/config.toml 并热重载 Agent 引擎，赋予 S.T.A.R.K. IDE 级别的语义检索和符号重构能力。",
    mcpServerName: "serena",
    defaultConfig: {
      command: "uvx",
      args: ["--from", "git+https://github.com/oraios/serena", "serena", "start-mcp-server", "--context", "ide-assistant"],
    },
  },
  {
    id: "mcp-context7",
    name: "Context7 Docs",
    titleZh: "Context7 最新官方文档查询",
    repo: "upstash/context7",
    repoUrl: "https://github.com/upstash/context7",
    ecosystem: "mcp",
    kind: "mcp",
    accent: "#059669",
    iconKey: "book",
    shortDesc: "实时拉取开源库最新版官方文档与代码示例注入上下文",
    longDesc:
      "开启后自动配置 [mcp_servers.context7]（npx -y @upstash/context7-mcp@latest），彻底避免模型使用过时 API 写法。",
    mcpServerName: "context7",
    defaultConfig: {
      command: "npx",
      args: ["-y", "@upstash/context7-mcp@latest"],
    },
  },
  {
    id: "mcp-playwright",
    name: "Playwright MCP",
    titleZh: "Playwright 浏览器自动化测试",
    repo: "microsoft/playwright-mcp",
    repoUrl: "https://github.com/microsoft/playwright-mcp",
    ecosystem: "mcp",
    kind: "mcp",
    accent: "#16a34a",
    iconKey: "globe",
    shortDesc: "通过无障碍树驱动真实浏览器点击、填表与端到端自测",
    longDesc:
      "开启后自动配置 [mcp_servers.playwright]（npx -y @playwright/mcp@latest），让 S.T.A.R.K. 可以直接操作真实浏览器验证前端页面。",
    mcpServerName: "playwright",
    defaultConfig: {
      command: "npx",
      args: ["-y", "@playwright/mcp@latest"],
    },
  },
  {
    id: "mcp-chrome-devtools",
    name: "Chrome DevTools MCP",
    titleZh: "Chrome DevTools 调试与性能分析",
    repo: "ChromeDevTools/chrome-devtools-mcp",
    repoUrl: "https://github.com/ChromeDevTools/chrome-devtools-mcp",
    ecosystem: "mcp",
    kind: "mcp",
    accent: "#2563eb",
    iconKey: "terminal",
    shortDesc: "直连 Chrome DevTools 抓取网络请求、Console 报错与性能 Trace",
    longDesc:
      "开启后自动配置 [mcp_servers.chrome-devtools]（npx -y chrome-devtools-mcp@latest），专为前端网络排查、DOM 检查与 LCP 性能优化打造。",
    mcpServerName: "chrome-devtools",
    defaultConfig: {
      command: "npx",
      args: ["-y", "chrome-devtools-mcp@latest"],
    },
  },
];

const SUPERPOWERS_SKILLS = {
  "superpowers-brainstorm": `---
name: superpowers-brainstorm
description: Structured design & specification alignment before writing code (inspired by obra/superpowers).
---

# Superpowers: Brainstorm & Spec First
Before editing code for any non-trivial feature:
1. Clarify goals, constraints, edge cases, and acceptance criteria.
2. Propose the cleanest architecture with explicit file boundaries.
3. Confirm trade-offs concisely, then proceed cleanly into implementation.
`,
  "superpowers-plan": `---
name: superpowers-plan
description: Break work into atomic, verifiable implementation milestones (inspired by obra/superpowers).
---

# Superpowers: Implementation Plan
Decompose the approved design into ordered, minimal, independently verifiable tasks:
- Specify exact target files and verification commands per step.
- Avoid speculative abstractions; prefer small, composable changes.
`,
  "superpowers-tdd": `---
name: superpowers-tdd
description: Enforce Red-Green-Refactor test-driven development discipline (inspired by obra/superpowers).
---

# Superpowers: Test-Driven Development
1. Write or update a failing targeted test proving the desired behavior or bug fix.
2. Implement the minimal code change to make the test pass.
3. Refactor for clarity while keeping all tests green.
`,
  "superpowers-review": `---
name: superpowers-review
description: Systematic self-review for correctness, edge cases, security, and regressions (inspired by obra/superpowers).
---

# Superpowers: Systematic Review
Before finishing any task:
- Inspect the full git diff line by line.
- Check error paths, null/empty states, concurrency, and type safety.
- Run build/typecheck/tests and report concrete verification results.
`,
};

const GSD_SKILLS = {
  "gsd-workflow": `---
name: gsd-workflow
description: Spec-driven multi-phase execution & verification framework (inspired by gsd-build/get-shit-done & oh-my-claudecode).
---

# GSD Spec-Driven Workflow
Execute complex engineering tasks in four strict phases:
1. **Spec**: Define exact scope, non-goals, inputs/outputs, and acceptance tests.
2. **Plan**: Partition independent modules so reads/searches/edits run in parallel.
3. **Implement**: Make surgical edits adhering to existing project conventions.
4. **Verify**: Run compiler, linter, and end-to-end checks; fix every failure before concluding.
`,
};

function tomlString(v) {
  return JSON.stringify(String(v ?? ""));
}

function slugify(str) {
  return (
    String(str || "plugin")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || `plugin-${Date.now().toString(36)}`
  );
}

function readPluginsState() {
  const defaults = {
    enabledIds: ["codex-github-marketplace", "stark-powertools", "stark-browser"],
    configs: {},
    customPlugins: [],
    migrations: { powertoolsSeeded: true, browserMcpSeeded: true },
  };
  try {
    if (fs.existsSync(PLUGINS_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PLUGINS_STATE_FILE, "utf8"));
      const enabledIds = Array.isArray(parsed?.enabledIds) ? [...parsed.enabledIds] : [...defaults.enabledIds];
      const migrations =
        parsed?.migrations && typeof parsed.migrations === "object" ? { ...parsed.migrations } : {};
      let dirty = false;
      if (!migrations.powertoolsSeeded) {
        if (!enabledIds.includes("stark-powertools")) enabledIds.push("stark-powertools");
        migrations.powertoolsSeeded = true;
        dirty = true;
      }
      if (!migrations.browserMcpSeeded) {
        if (!enabledIds.includes("stark-browser")) enabledIds.push("stark-browser");
        migrations.browserMcpSeeded = true;
        dirty = true;
      }
      const next = {
        enabledIds,
        configs: parsed?.configs && typeof parsed.configs === "object" ? parsed.configs : {},
        customPlugins: Array.isArray(parsed?.customPlugins) ? parsed.customPlugins : [],
        migrations,
      };
      if (dirty) {
        try {
          fs.writeFileSync(PLUGINS_STATE_FILE, JSON.stringify(next, null, 2), "utf8");
        } catch {
          // ignore
        }
      }
      return next;
    }
  } catch {
    // fallback
  }
  return defaults;
}

function writePluginsState(state) {
  fs.mkdirSync(STARK_DIR, { recursive: true });
  fs.writeFileSync(PLUGINS_STATE_FILE, JSON.stringify(state, null, 2), "utf8");
  return state;
}

function getAllPluginsWithState() {
  const st = readPluginsState();
  const enabledSet = new Set(st.enabledIds || []);
  const combined = [...BUILTIN_MARKETPLACE_PLUGINS, ...(st.customPlugins || [])];
  return combined.map((p) => ({
    ...p,
    enabled: enabledSet.has(p.id),
    config: { ...(p.defaultConfig || {}), ...(st.configs?.[p.id] || {}) },
  }));
}

function syncManagedSkills(allPlugins) {
  fs.mkdirSync(GROK_SKILLS_DIR, { recursive: true });

  const superOn = allPlugins.some((p) => p.id === "obra-superpowers" && p.enabled);
  for (const [folder, content] of Object.entries(SUPERPOWERS_SKILLS)) {
    const dir = path.join(GROK_SKILLS_DIR, folder);
    if (superOn) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "SKILL.md"), content, "utf8");
    } else if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  const gsdOn = allPlugins.some((p) => p.id === "oh-my-claudecode" && p.enabled);
  for (const [folder, content] of Object.entries(GSD_SKILLS)) {
    const dir = path.join(GROK_SKILLS_DIR, folder);
    if (gsdOn) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "SKILL.md"), content, "utf8");
    } else if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

function syncManagedMcpToGrokConfig(allPlugins) {
  fs.mkdirSync(GROK_DIR, { recursive: true });
  const existing = fs.existsSync(GROK_CONFIG_FILE)
    ? fs.readFileSync(GROK_CONFIG_FILE, "utf8")
    : "";

  let cleaned = existing;
  const startIdx = cleaned.indexOf(MCP_MANAGED_START);
  const endIdx = cleaned.indexOf(MCP_MANAGED_END);
  if (startIdx >= 0 && endIdx > startIdx) {
    const before = cleaned.slice(0, startIdx).replace(/\s+$/, "");
    const after = cleaned.slice(endIdx + MCP_MANAGED_END.length).replace(/^\s+/, "");
    cleaned = [before, after].filter(Boolean).join("\n\n");
  } else {
    cleaned = cleaned.trimEnd();
  }

  const activeMcps = allPlugins.filter((p) => p.kind === "mcp" && p.enabled);
  if (activeMcps.length === 0) {
    const next = cleaned ? `${cleaned}\n` : "";
    if (next !== existing) fs.writeFileSync(GROK_CONFIG_FILE, next, "utf8");
    return false;
  }

  const lines = [MCP_MANAGED_START];
  for (const p of activeMcps) {
    const srvName = slugify(p.mcpServerName || p.id.replace(/^mcp-/, ""));
    const cfg = p.config || p.defaultConfig || {};
    lines.push(`[mcp_servers.${tomlString(srvName)}]`);
    if (cfg.url) {
      lines.push(`url = ${tomlString(cfg.url)}`);
    } else {
      lines.push(`command = ${tomlString(cfg.command || "npx")}`);
      const argsArr = Array.isArray(cfg.args)
        ? cfg.args
        : typeof cfg.args === "string" && cfg.args.trim()
          ? cfg.args.trim().split(/\s+/)
          : [];
      lines.push(`args = [${argsArr.map(tomlString).join(", ")}]`);
    }
    if (cfg.env && typeof cfg.env === "object" && Object.keys(cfg.env).length > 0) {
      const pairs = Object.entries(cfg.env)
        .filter(([k, v]) => k && v !== undefined && v !== "")
        .map(([k, v]) => `${tomlString(k)} = ${tomlString(v)}`);
      if (pairs.length > 0) lines.push(`env = { ${pairs.join(", ")} }`);
    }
    lines.push("");
  }
  lines.push(MCP_MANAGED_END);

  const block = lines.join("\n");
  const next = cleaned ? `${cleaned}\n\n${block}\n` : `${block}\n`;
  if (next !== existing) {
    fs.writeFileSync(GROK_CONFIG_FILE, next, "utf8");
    return true;
  }
  return false;
}

function togglePlugin(pluginId, enabled) {
  const st = readPluginsState();
  const set = new Set(st.enabledIds || []);
  if (enabled) set.add(pluginId);
  else set.delete(pluginId);
  st.enabledIds = Array.from(set);
  writePluginsState(st);

  const all = getAllPluginsWithState();
  const target = all.find((p) => p.id === pluginId);
  syncManagedSkills(all);
  const mcpChanged = syncManagedMcpToGrokConfig(all);
  return {
    plugins: all,
    requiresRestart: Boolean(target?.kind === "mcp" || mcpChanged),
  };
}

function updatePluginConfig(pluginId, configPatch) {
  const st = readPluginsState();
  st.configs = {
    ...(st.configs || {}),
    [pluginId]: {
      ...(st.configs?.[pluginId] || {}),
      ...(configPatch || {}),
    },
  };
  writePluginsState(st);

  const all = getAllPluginsWithState();
  const target = all.find((p) => p.id === pluginId);
  const mcpChanged = syncManagedMcpToGrokConfig(all);
  return {
    plugins: all,
    requiresRestart: Boolean(target?.kind === "mcp" && target?.enabled && mcpChanged),
  };
}

function addCustomMcpPlugin(input) {
  const name = String(input?.name || "").trim();
  if (!name) throw new Error("请输入 MCP 插件名称");
  const srvSlug = slugify(name);
  const id = `custom-mcp-${srvSlug}`;
  const st = readPluginsState();
  const args = Array.isArray(input.args)
    ? input.args
    : String(input.args || "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);

  const entry = {
    id,
    name,
    titleZh: name,
    repo: input.repo || "local/custom-mcp",
    repoUrl: input.repoUrl || "",
    ecosystem: "mcp",
    kind: "mcp",
    accent: "#0ea5e9",
    iconKey: "plug",
    shortDesc: input.description || (input.url ? `Remote MCP · ${input.url}` : `${input.command || "npx"} ${args.join(" ")}`),
    longDesc: input.description || "用户自定义添加的 MCP 服务器插件。",
    mcpServerName: srvSlug,
    custom: true,
    defaultConfig: input.url
      ? { url: String(input.url).trim() }
      : { command: String(input.command || "npx").trim(), args },
  };

  st.customPlugins = [...(st.customPlugins || []).filter((p) => p.id !== id), entry];
  if (!st.enabledIds.includes(id)) st.enabledIds.push(id);
  writePluginsState(st);

  const all = getAllPluginsWithState();
  syncManagedMcpToGrokConfig(all);
  return { plugins: all, plugin: all.find((p) => p.id === id), requiresRestart: true };
}

function deleteCustomPlugin(pluginId) {
  const st = readPluginsState();
  st.customPlugins = (st.customPlugins || []).filter((p) => p.id !== pluginId);
  st.enabledIds = (st.enabledIds || []).filter((id) => id !== pluginId);
  if (st.configs) delete st.configs[pluginId];
  writePluginsState(st);

  const all = getAllPluginsWithState();
  syncManagedMcpToGrokConfig(all);
  return { plugins: all, requiresRestart: true };
}

// --- Real GitHub Plugin / Skill Importer ---
function normalizeGithubRepo(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const fullMatch = raw.match(/github\.com\/([^/\s]+)\/([^/\s#.]+)/i);
  if (fullMatch) return `${fullMatch[1]}/${fullMatch[2].replace(/\.git$/i, "")}`;
  const slugMatch = raw.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/);
  if (slugMatch) return `${slugMatch[1]}/${slugMatch[2]}`;
  return null;
}

function cloneRepoFallback(repoUrl, destDir, env) {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["clone", "--depth", "1", "--single-branch", repoUrl, destDir],
      { env, timeout: 120000, maxBuffer: 8 * 1024 * 1024 },
      (err, _stdout, stderr) => {
        if (err) {
          return resolve({
            ok: false,
            error: (stderr || err.message || "git clone 失败").trim().slice(0, 240),
          });
        }
        resolve({ ok: true });
      }
    );
  });
}

function readImportedManifest(destDir) {
  const candidates = [
    path.join(destDir, "plugin.json"),
    path.join(destDir, ".codex-plugin", "plugin.json"),
    path.join(destDir, ".claude-plugin", "plugin.json"),
    path.join(destDir, "package.json"),
  ];
  for (const fp of candidates) {
    if (!fs.existsSync(fp)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(fp, "utf8"));
      if (parsed && typeof parsed === "object") {
        return {
          name: typeof parsed.name === "string" ? parsed.name : "",
          version: typeof parsed.version === "string" ? parsed.version : "",
          description: typeof parsed.description === "string" ? parsed.description : "",
        };
      }
    } catch {
      // ignore malformed manifest
    }
  }
  return null;
}

async function importFromGithub(repoInput) {
  const slug = normalizeGithubRepo(repoInput);
  if (!slug) {
    return { ok: false, error: "请输入有效的 GitHub 仓库（如 owner/repo 或完整链接）" };
  }

  // Dedicated native routing for WhiteBr1ck/agy-powertools → S.T.A.R.K. Powertools
  if (slug.toLowerCase() === "whitebr1ck/agy-powertools") {
    const st = readPluginsState();
    if (!st.enabledIds.includes("stark-powertools")) {
      st.enabledIds.push("stark-powertools");
      writePluginsState(st);
    }
    const upd = await powertoolsService.applyUpstreamUpdate().catch(() => null);
    const meta = upd?.meta || powertoolsService.getFullState().meta;
    const all = getAllPluginsWithState();
    return {
      ok: true,
      repo: slug,
      nativePluginId: "stark-powertools",
      importedSkills: (meta?.syncedSkills || []).length,
      importedMcps: 0,
      plugins: all,
      requiresRestart: false,
      message: `已启用原生适配插件 S.T.A.R.K. Powertools（v${meta?.installedVersion || "2.20.27"}）`,
    };
  }

  const safeDir = slug.replace("/", "__");
  const destDir = path.join(IMPORTED_DIR, safeDir);
  fs.mkdirSync(IMPORTED_DIR, { recursive: true });
  if (fs.existsSync(destDir)) {
    fs.rmSync(destDir, { recursive: true, force: true });
  }

  const env = detectSystemProxyEnv();
  const tarballUrl = `https://codeload.github.com/${slug}/tar.gz/HEAD`;
  const repoUrl = `https://github.com/${slug}.git`;

  // Fast path: download GitHub tarball (skips .git history, 5x faster & proxy-friendly)
  let fetchRes = await powertoolsService.downloadAndExtractTarball(tarballUrl, destDir);
  if (!fetchRes.ok) {
    try {
      if (fs.existsSync(destDir)) fs.rmSync(destDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    fetchRes = await cloneRepoFallback(repoUrl, destDir, env);
  }
  if (!fetchRes.ok) {
    return {
      ok: false,
      error: `拉取仓库失败：${fetchRes.error || "网络连接超时，请检查代理后重试"}`,
    };
  }

  let importedSkills = 0;
  let importedMcps = 0;
  const skillNames = [];

  // Walk imported repo to find SKILL.md files (up to depth 4)
  function walkSkills(dir, depth) {
    if (depth > 4) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === ".git" || e.name === "node_modules") continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walkSkills(full, depth + 1);
      } else if (e.name === "SKILL.md") {
        const skillFolderName = slugify(`${safeDir}-${path.basename(dir)}`);
        const targetSkillDir = path.join(GROK_SKILLS_DIR, skillFolderName);
        fs.mkdirSync(targetSkillDir, { recursive: true });
        fs.copyFileSync(full, path.join(targetSkillDir, "SKILL.md"));
        importedSkills += 1;
        skillNames.push(path.basename(dir));
      }
    }
  }
  walkSkills(destDir, 0);

  // Parse .mcp.json if present
  const st = readPluginsState();
  const manifest = readImportedManifest(destDir);
  const mcpJsonPath = path.join(destDir, ".mcp.json");
  if (fs.existsSync(mcpJsonPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(mcpJsonPath, "utf8"));
      const servers = parsed?.mcpServers || parsed || {};
      for (const [srvKey, srvDef] of Object.entries(servers)) {
        if (!srvDef || typeof srvDef !== "object") continue;
        const pId = `gh-mcp-${slugify(`${safeDir}-${srvKey}`)}`;
        const item = {
          id: pId,
          name: `${srvKey} (${slug.split("/")[1]})`,
          titleZh: srvKey,
          repo: slug,
          repoUrl: `https://github.com/${slug}`,
          ecosystem: "codex",
          kind: "mcp",
          accent: "#0ea5e9",
          iconKey: "plug",
          shortDesc: `导入自 GitHub · ${slug}`,
          longDesc: `通过 GitHub 开源市场导入的 MCP 服务（来源：${slug}）。`,
          mcpServerName: slugify(srvKey),
          custom: true,
          defaultConfig: srvDef.url
            ? { url: srvDef.url }
            : { command: srvDef.command || "npx", args: Array.isArray(srvDef.args) ? srvDef.args : [] },
        };
        st.customPlugins = [...(st.customPlugins || []).filter((p) => p.id !== pId), item];
        if (!st.enabledIds.includes(pId)) st.enabledIds.push(pId);
        importedMcps += 1;
      }
    } catch {
      // ignore malformed .mcp.json
    }
  }

  // Also register the imported repo itself if no MCP was found
  if (importedMcps === 0) {
    const repoId = `gh-pkg-${slugify(safeDir)}`;
    const verSuffix = manifest?.version ? ` v${manifest.version}` : "";
    const pkgEntry = {
      id: repoId,
      name: (manifest?.name || slug.split("/")[1]) + verSuffix,
      titleZh: manifest?.name || slug.split("/")[1],
      repo: slug,
      repoUrl: `https://github.com/${slug}`,
      ecosystem: "codex",
      kind: importedSkills > 0 ? "skill" : "ui",
      accent: "#18181b",
      iconKey: "store",
      shortDesc:
        manifest?.description ||
        (importedSkills > 0
          ? `已导入 ${importedSkills} 个 SKILL.md（${skillNames.slice(0, 3).join(", ")}）`
          : `已下载至 ~/.stark/imported-plugins/${safeDir}`),
      longDesc: `${manifest?.description ? `${manifest.description}\n\n` : ""}来自 GitHub 仓库 ${slug} 的开源插件包（${importedSkills} 个技能），本地目录：${destDir}`,
      custom: true,
      defaultConfig: { localPath: destDir, version: manifest?.version || "" },
    };
    st.customPlugins = [...(st.customPlugins || []).filter((p) => p.id !== repoId), pkgEntry];
    if (!st.enabledIds.includes(repoId)) st.enabledIds.push(repoId);
  }

  writePluginsState(st);
  const all = getAllPluginsWithState();
  const mcpChanged = syncManagedMcpToGrokConfig(all);
  return {
    ok: true,
    repo: slug,
    importedSkills,
    importedMcps,
    plugins: all,
    requiresRestart: mcpChanged,
  };
}

// --- Real Plugin Memory (MindMem & Claude-Mem) ---
function projectHash(cwd) {
  return crypto
    .createHash("sha1")
    .update(String(cwd || "default").replace(/\/+$/, ""))
    .digest("hex")
    .slice(0, 12);
}

function resolveMemoryFile(scope, projectCwd) {
  fs.mkdirSync(MEMORY_DIR, { recursive: true });
  if (scope === "project") {
    const dir = path.join(MEMORY_DIR, "projects");
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, `${projectHash(projectCwd)}.md`);
  }
  return path.join(MEMORY_DIR, "mind-mem.md");
}

function readPluginMemory(scope = "mind", projectCwd = "") {
  const fp = resolveMemoryFile(scope, projectCwd);
  if (!fs.existsSync(fp)) {
    const header =
      scope === "project"
        ? `# Project Memory (${path.basename(projectCwd || "workspace")})\n\n`
        : `# S.T.A.R.K. MindMem Long-Term Memory\n\n`;
    return { path: fp, content: header };
  }
  return { path: fp, content: fs.readFileSync(fp, "utf8") };
}

function writePluginMemory(scope = "mind", projectCwd = "", content = "") {
  const fp = resolveMemoryFile(scope, projectCwd);
  fs.writeFileSync(fp, String(content || ""), "utf8");
  return { ok: true, path: fp };
}

function appendPluginMemory(scope = "mind", projectCwd = "", entry = "") {
  const text = String(entry || "").trim();
  if (!text) return readPluginMemory(scope, projectCwd);
  const cur = readPluginMemory(scope, projectCwd);
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const next = `${cur.content.trimEnd()}\n- [${stamp}] ${text}\n`;
  // Keep file bounded (~24KB) so memory injection stays crisp
  const bounded = next.length > 24000 ? `${next.slice(0, 400)}\n...\n${next.slice(-22000)}` : next;
  fs.writeFileSync(cur.path, bounded, "utf8");
  return { path: cur.path, content: bounded };
}

// --- Real Telegram / Feishu Webhook Notification ---
function postJsonCurl(url, bodyObj) {
  return new Promise((resolve) => {
    const env = detectSystemProxyEnv();
    execFile(
      "curl",
      [
        "-sS",
        "-m",
        "10",
        "-X",
        "POST",
        "-H",
        "Content-Type: application/json",
        "-d",
        JSON.stringify(bodyObj),
        "-w",
        "\n%{http_code}",
        url,
      ],
      { env, timeout: 12000, maxBuffer: 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) return resolve({ ok: false, error: (stderr || err.message || "curl failed").trim() });
        const lines = String(stdout || "").trim().split("\n");
        const code = Number(lines[lines.length - 1]) || 0;
        const ok = code >= 200 && code < 300;
        resolve({ ok, status: code, body: lines.slice(0, -1).join("\n").slice(0, 200) });
      }
    );
  });
}

async function sendPluginNotification({ title, message, overrideConfig }) {
  const all = getAllPluginsWithState();
  const p = all.find((x) => x.id === "dsh-telegram-notify");
  const cfg = overrideConfig || p?.config || {};
  const results = [];

  if (cfg.telegramToken && cfg.telegramChatId) {
    const url = `https://api.telegram.org/bot${String(cfg.telegramToken).trim()}/sendMessage`;
    const r = await postJsonCurl(url, {
      chat_id: String(cfg.telegramChatId).trim(),
      text: `🤖 S.T.A.R.K. · ${title}\n${message}`,
    });
    results.push({ channel: "telegram", ...r });
  }

  if (cfg.feishuWebhook) {
    const r = await postJsonCurl(String(cfg.feishuWebhook).trim(), {
      msg_type: "text",
      content: { text: `🤖 S.T.A.R.K. · ${title}\n${message}` },
    });
    results.push({ channel: "feishu", ...r });
  }

  if (results.length === 0) {
    return { ok: false, error: "请先填写 Telegram Bot Token/Chat ID 或飞书 Webhook 地址" };
  }
  return { ok: results.some((r) => r.ok), results };
}

// --- Real API Balance Query (Balance Whale Widget) ---
function checkApiBalance() {
  return new Promise((resolve) => {
    let store = { activeProviderId: "builtin-xai", providers: [] };
    try {
      if (fs.existsSync(PROVIDERS_FILE)) {
        store = JSON.parse(fs.readFileSync(PROVIDERS_FILE, "utf8"));
      }
    } catch {
      // ignore
    }

    const active = (store.providers || []).find((p) => p.id === store.activeProviderId) || store.providers?.[0];
    if (!active || !active.baseUrl) {
      return resolve({
        supported: false,
        providerName: "S.T.A.R.K. 内置引擎",
        note: "当前未配置第三方余额接口，展示实时会话 Token 统计",
      });
    }

    const baseClean = String(active.baseUrl).replace(/\/+$/, "").replace(/\/v1$/, "");
    const balanceUrl = `${baseClean}/user/balance`;
    const apiKey =
      active.authMode === "env_key" && active.envKey
        ? process.env[active.envKey] || ""
        : active.apiKey || "";

    const args = ["-sS", "-m", "8", "-H", "Accept: application/json"];
    if (apiKey) args.push("-H", `Authorization: Bearer ${apiKey}`);
    args.push("-w", "\n%{http_code}", balanceUrl);

    execFile(
      "curl",
      args,
      { env: detectSystemProxyEnv(), timeout: 10000, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          return resolve({
            supported: false,
            providerName: active.name,
            note: "该网关未开放 /user/balance，已自动显示本地实时用量",
          });
        }
        const lines = String(stdout || "").trim().split("\n");
        const code = Number(lines[lines.length - 1]) || 0;
        const body = lines.slice(0, -1).join("\n");
        if (code >= 200 && code < 300) {
          try {
            const json = JSON.parse(body);
            const info = Array.isArray(json?.balance_infos) ? json.balance_infos[0] : null;
            if (info) {
              return resolve({
                supported: true,
                providerName: active.name,
                currency: info.currency || "CNY",
                totalBalance: info.total_balance,
                grantedBalance: info.granted_balance,
                toppedUpBalance: info.topped_up_balance,
                isAvailable: json.is_available !== false,
              });
            }
          } catch {
            // fall through
          }
        }
        resolve({
          supported: false,
          providerName: active.name,
          note: `网关 (${code || "offline"}) 不支持标准余额接口，显示本地 Token 用量`,
        });
      }
    );
  });
}

module.exports = {
  getAllPluginsWithState,
  togglePlugin,
  updatePluginConfig,
  addCustomMcpPlugin,
  deleteCustomPlugin,
  importFromGithub,
  readPluginMemory,
  writePluginMemory,
  appendPluginMemory,
  sendPluginNotification,
  checkApiBalance,
  syncManagedSkills,
  syncManagedMcpToGrokConfig,
};
