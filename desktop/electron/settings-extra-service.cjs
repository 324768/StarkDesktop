const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const HOME = os.homedir();
const STARK_DIR = path.join(HOME, ".stark");
const GROK_DIR = path.join(HOME, ".grok");
const HOOKS_FILE = path.join(STARK_DIR, "hooks.json");
const LSP_DIR = path.join(STARK_DIR, "lsp");

function dirSizeSafe(dirPath, depth = 0) {
  if (!dirPath || depth > 8 || !fs.existsSync(dirPath)) return { bytes: 0, files: 0 };
  let bytes = 0;
  let files = 0;
  try {
    const stat = fs.lstatSync(dirPath);
    if (stat.isSymbolicLink()) return { bytes: 0, files: 0 };
    if (stat.isFile()) return { bytes: stat.size, files: 1 };
    if (!stat.isDirectory()) return { bytes: 0, files: 0 };
    for (const ent of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, ent.name);
      if (ent.isSymbolicLink()) continue;
      if (ent.isFile()) {
        try {
          bytes += fs.statSync(full).size;
          files += 1;
        } catch {}
      } else if (ent.isDirectory()) {
        const sub = dirSizeSafe(full, depth + 1);
        bytes += sub.bytes;
        files += sub.files;
      }
    }
  } catch {
    // ignore permission errors
  }
  return { bytes, files };
}

function getDetailedStorageStats(worktreeRoot, desktopState = {}) {
  const sessionsRoot = path.join(GROK_DIR, "sessions");
  const wtRoot = worktreeRoot && worktreeRoot.trim()
    ? worktreeRoot.trim()
    : path.join(STARK_DIR, "worktrees");

  const visualDirs = [
    path.join(STARK_DIR, "browser-shots"),
    path.join(STARK_DIR, "sketches"),
    path.join(STARK_DIR, "dock-icons"),
    path.join(STARK_DIR, "welcome-logos"),
    path.join(STARK_DIR, "pets"),
    path.join(STARK_DIR, "recordings"),
  ];

  const grokTotal = dirSizeSafe(GROK_DIR);
  const starkTotal = dirSizeSafe(STARK_DIR);
  const chatTotal = dirSizeSafe(sessionsRoot);
  const wtTotal = dirSizeSafe(wtRoot);
  let visualBytes = 0;
  for (const d of visualDirs) {
    visualBytes += dirSizeSafe(d).bytes;
  }

  const archivedSet = new Set(
    Array.isArray(desktopState?.archivedSessionIds) ? desktopState.archivedSessionIds : []
  );

  // Per-session breakdown + 5-bucket Codex categorization
  const chatBreakdown = [];
  let activeChatBytes = 0;
  let subagentBytes = 0;
  let archivedChatBytes = 0;
  let unclassifiedChatBytes = 0;

  try {
    if (fs.existsSync(sessionsRoot)) {
      for (const projDir of fs.readdirSync(sessionsRoot, { withFileTypes: true })) {
        const pFull = path.join(sessionsRoot, projDir.name);
        if (projDir.isSymbolicLink()) continue;
        if (projDir.isFile()) {
          try {
            unclassifiedChatBytes += fs.statSync(pFull).size;
          } catch {}
          continue;
        }
        if (!projDir.isDirectory()) continue;

        if (/subagent/i.test(projDir.name)) {
          subagentBytes += dirSizeSafe(pFull).bytes;
          continue;
        }

        for (const sessDir of fs.readdirSync(pFull, { withFileTypes: true })) {
          const sFull = path.join(pFull, sessDir.name);
          if (sessDir.isSymbolicLink()) continue;
          if (sessDir.isFile()) {
            try {
              unclassifiedChatBytes += fs.statSync(sFull).size;
            } catch {}
            continue;
          }
          if (!sessDir.isDirectory()) continue;

          const sz = dirSizeSafe(sFull);
          let updatedAt = 0;
          try {
            updatedAt = fs.statSync(sFull).mtimeMs;
          } catch {}

          // Split out any nested subagents directory inside a session if present
          let sessSubBytes = 0;
          const nestedSubDir = path.join(sFull, "subagents");
          if (fs.existsSync(nestedSubDir)) {
            sessSubBytes = dirSizeSafe(nestedSubDir).bytes;
            subagentBytes += sessSubBytes;
          }
          const coreBytes = Math.max(0, sz.bytes - sessSubBytes);

          if (/subagent/i.test(sessDir.name)) {
            subagentBytes += coreBytes;
          } else if (archivedSet.has(sessDir.name)) {
            archivedChatBytes += coreBytes;
          } else {
            activeChatBytes += coreBytes;
          }

          chatBreakdown.push({
            sessionId: sessDir.name,
            projectKey: projDir.name,
            folderPath: sFull,
            bytes: sz.bytes,
            files: sz.files,
            updatedAt,
          });
        }
      }
    }
  } catch {}
  chatBreakdown.sort((a, b) => b.bytes - a.bytes);

  // Include bot/subagent runtime logs in subagentBytes if present under ~/.stark/bots
  const botsDir = path.join(STARK_DIR, "bots");
  if (fs.existsSync(botsDir)) {
    subagentBytes += dirSizeSafe(botsDir).bytes;
  }

  // Shared history DB & state/usage index files in ~/.grok and ~/.stark
  let sharedHistoryDbBytes = 0;
  try {
    if (fs.existsSync(GROK_DIR)) {
      for (const ent of fs.readdirSync(GROK_DIR, { withFileTypes: true })) {
        if (!ent.isFile()) continue;
        if (/\.(db|sqlite|sqlite3|jsonl|wal|shm)$/i.test(ent.name) || /history|state|usage/i.test(ent.name)) {
          try {
            sharedHistoryDbBytes += fs.statSync(path.join(GROK_DIR, ent.name)).size;
          } catch {}
        }
      }
    }
  } catch {}
  for (const fName of ["desktop-state.json", "usage-ledger.json", "browser-history.json"]) {
    const fp = path.join(STARK_DIR, fName);
    try {
      if (fs.existsSync(fp)) sharedHistoryDbBytes += fs.statSync(fp).size;
    } catch {}
  }

  const chatTotalBytes = Math.max(
    chatTotal.bytes,
    activeChatBytes + subagentBytes + archivedChatBytes + unclassifiedChatBytes + sharedHistoryDbBytes
  );
  const combinedTotal = grokTotal.bytes + starkTotal.bytes + (wtRoot.startsWith(STARK_DIR) ? 0 : wtTotal.bytes);
  const accounted = chatTotalBytes + wtTotal.bytes + visualBytes;
  const otherBytes = Math.max(0, combinedTotal - accounted);

  const folders = [
    {
      id: "stark",
      name: "S.T.A.R.K. 应用数据文件夹",
      path: STARK_DIR,
      bytes: starkTotal.bytes,
      files: starkTotal.files,
    },
    {
      id: "grok",
      name: "Agent 会话与运行数据",
      path: GROK_DIR,
      bytes: grokTotal.bytes,
      files: grokTotal.files,
    },
  ];
  if (!wtRoot.startsWith(STARK_DIR) && fs.existsSync(wtRoot)) {
    folders.push({
      id: "worktrees",
      name: "工作树根目录",
      path: wtRoot,
      bytes: wtTotal.bytes,
      files: wtTotal.files,
    });
  }

  return {
    totalBytes: combinedTotal,
    chatBytes: chatTotalBytes,
    worktreeBytes: wtTotal.bytes,
    visualBytes,
    otherBytes,
    chatCategories: {
      chats: activeChatBytes,
      subagents: subagentBytes,
      archivedChats: archivedChatBytes,
      unclassifiedFiles: unclassifiedChatBytes,
      sharedHistoryDb: sharedHistoryDbBytes,
    },
    chatBreakdown: chatBreakdown.slice(0, 80),
    folders,
    refreshedAt: Date.now(),
  };
}

// --- Real Import Detection from Other Local AI Apps ---
function countSubdirsWithFile(dir, marker) {
  if (!fs.existsSync(dir)) return [];
  const names = [];
  try {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.name.startsWith(".")) continue;
      if (!marker || fs.existsSync(path.join(dir, ent.name, marker))) {
        names.push(ent.name);
      }
    }
  } catch {}
  return names;
}

function detectImportableApps() {
  const apps = [];

  // 1. Claude Code (~/.claude)
  const claudeDir = path.join(HOME, ".claude");
  const claudeJson = path.join(HOME, ".claude.json");
  if (fs.existsSync(claudeDir) || fs.existsSync(claudeJson)) {
    const skills = countSubdirsWithFile(path.join(claudeDir, "skills"), "SKILL.md");
    const hasRules = fs.existsSync(path.join(claudeDir, "CLAUDE.md"));
    const projects = [];
    try {
      if (fs.existsSync(claudeJson)) {
        const parsed = JSON.parse(fs.readFileSync(claudeJson, "utf8"));
        if (parsed?.projects && typeof parsed.projects === "object") {
          for (const p of Object.keys(parsed.projects)) {
            if (p && fs.existsSync(p)) projects.push(p);
          }
        }
      }
    } catch {}
    apps.push({
      id: "claude-code",
      name: "Claude Code",
      badgeText: "</>",
      accent: "#d97757",
      rootPath: claudeDir,
      detected: true,
      items: {
        skills,
        projects: projects.slice(0, 30),
        hasRules,
        hasSettings: fs.existsSync(path.join(claudeDir, "settings.json")),
      },
    });
  }

  // 2. Codex (~/.codex)
  const codexDir = path.join(HOME, ".codex");
  if (fs.existsSync(codexDir)) {
    const skills = countSubdirsWithFile(path.join(codexDir, "skills"), "SKILL.md");
    const pets = countSubdirsWithFile(path.join(codexDir, "pets"), "pet.json");
    const hasRules = fs.existsSync(path.join(codexDir, "AGENTS.md"));
    apps.push({
      id: "codex",
      name: "Codex",
      badgeText: "CX",
      accent: "#111827",
      rootPath: codexDir,
      detected: true,
      items: {
        skills,
        pets,
        projects: [],
        hasRules,
        hasSettings: fs.existsSync(path.join(codexDir, "config.toml")),
      },
    });
  }

  // 3. Cursor (~/.cursor)
  const cursorDir = path.join(HOME, ".cursor");
  if (fs.existsSync(cursorDir)) {
    const skills = countSubdirsWithFile(path.join(cursorDir, "skills"), "SKILL.md");
    apps.push({
      id: "cursor",
      name: "Cursor",
      badgeText: "CR",
      accent: "#2563eb",
      rootPath: cursorDir,
      detected: true,
      items: {
        skills,
        projects: [],
        hasRules: false,
        hasSettings: fs.existsSync(path.join(cursorDir, "mcp.json")),
      },
    });
  }

  // 4. Gemini CLI / Antigravity (~/.gemini)
  const geminiDir = path.join(HOME, ".gemini");
  if (fs.existsSync(geminiDir)) {
    const skills = [
      ...countSubdirsWithFile(path.join(geminiDir, "skills"), "SKILL.md"),
      ...countSubdirsWithFile(path.join(geminiDir, "config", "skills"), "SKILL.md"),
    ];
    apps.push({
      id: "gemini",
      name: "Gemini / Antigravity",
      badgeText: "GM",
      accent: "#4f46e5",
      rootPath: geminiDir,
      detected: true,
      items: {
        skills: Array.from(new Set(skills)),
        projects: [],
        hasRules: fs.existsSync(path.join(geminiDir, "GEMINI.md")),
        hasSettings: fs.existsSync(path.join(geminiDir, "settings.json")),
      },
    });
  }

  return apps;
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDirRecursive(s, d);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}

function executeAppImport(appId, options = {}, currentDesktopState = {}) {
  const apps = detectImportableApps();
  const target = apps.find((a) => a.id === appId);
  if (!target) return { ok: false, error: "未检测到该应用配置目录" };

  const imported = { skills: 0, projects: 0, rulesImported: false };
  const statePatch = {};

  // 1. Skills -> ~/.grok/skills/<name>
  if (options.importSkills !== false && target.items.skills.length > 0) {
    const destRoot = path.join(GROK_DIR, "skills");
    fs.mkdirSync(destRoot, { recursive: true });
    const srcDirs = [
      path.join(target.rootPath, "skills"),
      path.join(target.rootPath, "config", "skills"),
    ];
    for (const skillName of target.items.skills) {
      for (const sd of srcDirs) {
        const full = path.join(sd, skillName);
        if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
          const dst = path.join(destRoot, skillName);
          if (!fs.existsSync(dst)) {
            copyDirRecursive(full, dst);
            imported.skills += 1;
          }
          break;
        }
      }
    }
  }

  // 2. Projects -> desktopState.projects
  if (options.importProjects !== false && target.items.projects.length > 0) {
    const prev = Array.isArray(currentDesktopState.projects) ? currentDesktopState.projects : [];
    const seen = new Set(prev);
    const added = [];
    for (const p of target.items.projects) {
      if (!seen.has(p) && fs.existsSync(p)) {
        seen.add(p);
        added.push(p);
      }
    }
    if (added.length > 0) {
      statePatch.projects = [...prev, ...added];
      imported.projects = added.length;
    }
  }

  // 3. Rules (CLAUDE.md / AGENTS.md / GEMINI.md) -> append cleanly to customInstructions
  if (options.importRules && target.items.hasRules) {
    const candidates = ["CLAUDE.md", "AGENTS.md", "GEMINI.md"];
    for (const f of candidates) {
      const full = path.join(target.rootPath, f);
      if (fs.existsSync(full)) {
        const raw = fs.readFileSync(full, "utf8").trim().slice(0, 6000);
        if (raw) {
          const cur = String(currentDesktopState.customInstructions || "").trim();
          const marker = `# Imported from ${target.name}`;
          if (!cur.includes(marker)) {
            statePatch.customInstructions = cur ? `${cur}\n\n${marker}\n${raw}` : `${marker}\n${raw}`;
            imported.rulesImported = true;
          }
        }
        break;
      }
    }
  }

  return { ok: true, appName: target.name, imported, statePatch };
}

// --- Real Computer Use Status ---
function getComputerUseStatus(accessibilityTrusted = false) {
  const hasApp = (appName) =>
    fs.existsSync(path.join("/Applications", appName)) ||
    fs.existsSync(path.join(HOME, "Applications", appName));

  const chromeInstalled = hasApp("Google Chrome.app");
  const excelInstalled = hasApp("Microsoft Excel.app");
  const wordInstalled = hasApp("Microsoft Word.app");

  return {
    platform: process.platform,
    accessibilityTrusted: Boolean(accessibilityTrusted),
    chromeInstalled,
    chromeExtensionStatus: chromeInstalled ? "unverified" : "not_installed",
    excelInstalled,
    wordInstalled,
  };
}

// --- Real Lifecycle Hooks Manager (~/.stark/hooks.json + ~/.grok/config.toml) ---
function readHooksFile() {
  try {
    if (!fs.existsSync(HOOKS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(HOOKS_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeHooksFile(hooks) {
  fs.mkdirSync(STARK_DIR, { recursive: true });
  fs.writeFileSync(HOOKS_FILE, JSON.stringify(hooks, null, 2), "utf8");
  return hooks;
}

function parseHooksFromGrokToml() {
  const tomlPath = path.join(GROK_DIR, "config.toml");
  const out = [];
  if (!fs.existsSync(tomlPath)) return out;
  try {
    const content = fs.readFileSync(tomlPath, "utf8");
    const lines = content.split(/\r?\n/);
    let inHookBlock = false;
    let cur = null;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      if (/^\[\[hooks(?:\.[^\]]+)?\]\]$/.test(line) || /^\[hooks(?:\.[^\]]+)?\]$/.test(line)) {
        if (cur && cur.command) out.push(cur);
        inHookBlock = true;
        const eventMatch = line.match(/hooks\.([^\]]+)/);
        cur = {
          id: `toml-hook-${out.length + 1}`,
          source: "config.toml",
          event: eventMatch ? eventMatch[1] : "PreToolUse",
          matcher: "*",
          command: "",
          enabled: true,
          approved: true,
          readOnly: true,
        };
        continue;
      }
      if (line.startsWith("[")) {
        if (cur && cur.command) out.push(cur);
        cur = null;
        inHookBlock = false;
        continue;
      }
      if (inHookBlock && cur) {
        const kv = line.match(/^([a-zA-Z0-9_-]+)\s*=\s*"([^"]*)"/);
        if (kv) {
          if (kv[1] === "event") cur.event = kv[2];
          if (kv[1] === "matcher") cur.matcher = kv[2];
          if (kv[1] === "command" || kv[1] === "cmd") cur.command = kv[2];
        }
      }
    }
    if (cur && cur.command) out.push(cur);
  } catch {}
  return out;
}

function listAllHooks() {
  const userHooks = readHooksFile();
  const tomlHooks = parseHooksFromGrokToml();
  const all = [...userHooks, ...tomlHooks];
  const pendingReviewCount = all.filter((h) => h.approved === false).length;
  return {
    hooksFile: HOOKS_FILE,
    tomlPath: path.join(GROK_DIR, "config.toml"),
    totalCount: all.length,
    pendingReviewCount,
    hooks: all,
  };
}

function saveUserHook(input = {}) {
  const event = String(input.event || "PreToolUse").trim();
  const matcher = String(input.matcher || "*").trim() || "*";
  const command = String(input.command || "").trim();
  const name = String(input.name || "").trim();
  if (!command) return { ok: false, error: "请填写钩子执行命令" };
  const list = readHooksFile();
  const id = input.id || `hk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const item = {
    id,
    name: name || undefined,
    source: "user",
    event,
    matcher,
    command,
    enabled: input.enabled !== false,
    approved: input.approved !== false,
    createdAt: input.createdAt || Date.now(),
  };
  const idx = list.findIndex((h) => h.id === id);
  if (idx >= 0) list[idx] = item;
  else list.unshift(item);
  writeHooksFile(list);
  return { ok: true, ...listAllHooks() };
}

function updateUserHook(id, patch = {}) {
  const list = readHooksFile();
  const next = list.map((h) => (h.id === id ? { ...h, ...patch } : h));
  writeHooksFile(next);
  return { ok: true, ...listAllHooks() };
}

function trustAllHooks() {
  const list = readHooksFile();
  const next = list.map((h) => (h.approved === false ? { ...h, approved: true } : h));
  writeHooksFile(next);
  return { ok: true, ...listAllHooks() };
}

function deleteUserHook(id) {
  const list = readHooksFile().filter((h) => h.id !== id);
  writeHooksFile(list);
  return { ok: true, ...listAllHooks() };
}

// --- Real Installed Language Servers Scanner ---
function listInstalledLspServers() {
  const found = [];

  // 1. User-managed LSP folders in ~/.stark/lsp/
  if (fs.existsSync(LSP_DIR)) {
    try {
      for (const ent of fs.readdirSync(LSP_DIR, { withFileTypes: true })) {
        if (ent.name.startsWith(".")) continue;
        const full = path.join(LSP_DIR, ent.name);
        const sz = dirSizeSafe(full);
        found.push({
          id: `local:${ent.name}`,
          name: ent.name,
          path: full,
          bytes: sz.bytes,
          removable: true,
        });
      }
    } catch {}
  }

  // 2. Real installed system LSP binaries
  const probes = [
    "rust-analyzer",
    "typescript-language-server",
    "pyright-langserver",
    "ty",
    "jdtls",
    "sourcekit-lsp",
    "kotlin-language-server",
    "texlab",
  ];
  for (const bin of probes) {
    try {
      const binPath = execFileSync("/usr/bin/which", [bin], {
        encoding: "utf8",
        timeout: 1200,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      if (binPath && fs.existsSync(binPath)) {
        let bytes = 0;
        try {
          bytes = fs.statSync(fs.realpathSync(binPath)).size;
        } catch {}
        found.push({
          id: `sys:${bin}`,
          name: bin,
          path: binPath,
          bytes,
          removable: false,
        });
      }
    } catch {}
  }

  return found;
}

function removeInstalledLspServer(id) {
  const str = String(id || "");
  if (!str.startsWith("local:")) {
    return { ok: false, error: "系统路径中的语言服务器请通过 Homebrew / 包管理器移除" };
  }
  const name = path.basename(str.slice("local:".length));
  const full = path.join(LSP_DIR, name);
  if (fs.existsSync(full)) {
    fs.rmSync(full, { recursive: true, force: true });
  }
  return { ok: true, servers: listInstalledLspServers() };
}

module.exports = {
  getDetailedStorageStats,
  detectImportableApps,
  executeAppImport,
  getComputerUseStatus,
  listAllHooks,
  saveUserHook,
  updateUserHook,
  trustAllHooks,
  deleteUserHook,
  listInstalledLspServers,
  removeInstalledLspServer,
};
