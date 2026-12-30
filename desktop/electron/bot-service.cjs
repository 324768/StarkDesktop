const fs = require("fs");
const os = require("os");
const path = require("path");

const STARK_DIR = path.join(os.homedir(), ".stark");
const BOTS_DIR = path.join(STARK_DIR, "bots");
const TEAM_FILE = path.join(BOTS_DIR, "team.json");
const CHATS_DIR = path.join(BOTS_DIR, "chats");
const MEMORY_DIR = path.join(BOTS_DIR, "memory");

function uid(prefix = "id") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function ensureBotDirs() {
  fs.mkdirSync(BOTS_DIR, { recursive: true });
  fs.mkdirSync(CHATS_DIR, { recursive: true });
  fs.mkdirSync(path.join(MEMORY_DIR, "team"), { recursive: true });
  fs.mkdirSync(path.join(MEMORY_DIR, "bots"), { recursive: true });
  fs.mkdirSync(path.join(MEMORY_DIR, "groups"), { recursive: true });
}

function defaultTeam(defaultCwd) {
  return {
    version: 1,
    bots: [
      {
        id: "chief",
        name: "Chief",
        role: "Omnitrix 主控 · 团队总管",
        isMain: true,
        isPrivate: false,
        color: "deepseek",
        character: "cloud",
        modelId: "",
        reasoningEffort: "high",
        cwd: defaultCwd || os.homedir(),
        approvalMode: "ask",
        instructions:
          "你是 Omnitrix 团队的 Chief（主控 / 团队总管）。你拥有长期持续对话与记忆，负责协助用户处理工程与日常任务、规划拆解复杂目标、协调团队成员分工，并保持清晰务实的沟通风格。",
        acpSessionId: null,
        partNumber: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    groups: [],
  };
}

function readTeam(defaultCwd) {
  ensureBotDirs();
  try {
    if (fs.existsSync(TEAM_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TEAM_FILE, "utf8"));
      const bots = (
        Array.isArray(parsed?.bots) && parsed.bots.length > 0
          ? parsed.bots
          : defaultTeam(defaultCwd).bots
      ).map((b) =>
        b?.id === "chief" && b.role === "Main Bot · 团队总管"
          ? {
              ...b,
              role: "Omnitrix 主控 · 团队总管",
              instructions: String(b.instructions || "").replace(/S\.T\.A\.R\.K\. Bot/g, "Omnitrix"),
            }
          : b
      );
      const groups = Array.isArray(parsed?.groups) ? parsed.groups : [];
      return { version: 1, bots, groups };
    }
  } catch {
    // fallback to default
  }
  const initial = defaultTeam(defaultCwd);
  writeTeam(initial);
  return initial;
}

function writeTeam(team) {
  ensureBotDirs();
  const payload = {
    version: 1,
    bots: Array.isArray(team?.bots) ? team.bots : [],
    groups: Array.isArray(team?.groups) ? team.groups : [],
  };
  fs.writeFileSync(TEAM_FILE, JSON.stringify(payload, null, 2), "utf8");
  return payload;
}

function saveBot(input, defaultCwd) {
  const team = readTeam(defaultCwd);
  const now = new Date().toISOString();
  const existingIdx = input?.id ? team.bots.findIndex((b) => b.id === input.id) : -1;

  if (existingIdx >= 0) {
    const prev = team.bots[existingIdx];
    const isPrivate = prev.isMain ? false : Boolean(input.isPrivate ?? prev.isPrivate);
    const updated = {
      ...prev,
      ...input,
      id: prev.id,
      isMain: prev.isMain,
      isPrivate,
      name: String(input.name ?? prev.name).trim() || prev.name,
      updatedAt: now,
    };
    team.bots[existingIdx] = updated;
    // Private bots cannot stay in groups (DS-Bot privacy contract)
    if (isPrivate) {
      team.groups = team.groups.map((g) => ({
        ...g,
        memberIds: (g.memberIds || []).filter((mid) => mid !== prev.id),
      }));
    }
    writeTeam(team);
    return { team, bot: updated };
  }

  const name = String(input?.name || "").trim() || "Assistant";
  const isPrivate = Boolean(input?.isPrivate);
  const bot = {
    id: uid("bot"),
    name,
    role: String(input?.role || "").trim() || (isPrivate ? "隐私 Omnitrix" : "团队成员"),
    isMain: false,
    isPrivate,
    color: input?.color || "sky",
    character: input?.character || "star",
    modelId: input?.modelId || "",
    reasoningEffort: input?.reasoningEffort || "high",
    cwd: input?.cwd || defaultCwd || os.homedir(),
    approvalMode: input?.approvalMode || "ask",
    instructions: String(input?.instructions || "").trim(),
    acpSessionId: null,
    partNumber: 1,
    createdAt: now,
    updatedAt: now,
  };
  team.bots.push(bot);
  writeTeam(team);
  return { team, bot };
}

function deleteBot(botId, defaultCwd) {
  const team = readTeam(defaultCwd);
  const target = team.bots.find((b) => b.id === botId);
  if (!target || target.isMain) {
    return { ok: false, error: "Main Omnitrix 不可删除", team };
  }
  team.bots = team.bots.filter((b) => b.id !== botId);
  team.groups = team.groups.map((g) => ({
    ...g,
    memberIds: (g.memberIds || []).filter((id) => id !== botId),
    adminBotId: g.adminBotId === botId ? team.bots[0]?.id || "chief" : g.adminBotId,
  }));
  writeTeam(team);
  return { ok: true, team };
}

function saveGroup(input, defaultCwd) {
  const team = readTeam(defaultCwd);
  const now = new Date().toISOString();
  const nonPrivateIds = new Set(team.bots.filter((b) => !b.isPrivate).map((b) => b.id));
  const cleanMembers = Array.from(
    new Set((Array.isArray(input?.memberIds) ? input.memberIds : []).filter((id) => nonPrivateIds.has(id)))
  );
  const fallbackAdmin = cleanMembers[0] || team.bots.find((b) => b.isMain)?.id || team.bots[0]?.id || "chief";
  const adminBotId = cleanMembers.includes(input?.adminBotId) ? input.adminBotId : fallbackAdmin;
  if (!cleanMembers.includes(adminBotId) && nonPrivateIds.has(adminBotId)) {
    cleanMembers.unshift(adminBotId);
  }

  const existingIdx = input?.id ? team.groups.findIndex((g) => g.id === input.id) : -1;
  if (existingIdx >= 0) {
    const prev = team.groups[existingIdx];
    const updated = {
      ...prev,
      ...input,
      id: prev.id,
      name: String(input.name ?? prev.name).trim() || prev.name,
      adminBotId,
      memberIds: cleanMembers,
      todos: Array.isArray(input.todos) ? input.todos : prev.todos || [],
      sessionByBot: input.sessionByBot || prev.sessionByBot || {},
      updatedAt: now,
    };
    team.groups[existingIdx] = updated;
    writeTeam(team);
    return { team, group: updated };
  }

  const group = {
    id: uid("grp"),
    name: String(input?.name || "").trim() || "新群聊",
    description: String(input?.description || "").trim(),
    adminBotId,
    memberIds: cleanMembers,
    cwd: input?.cwd || defaultCwd || os.homedir(),
    notice: String(input?.notice || "").trim(),
    todos: [],
    goal: null,
    sessionByBot: {},
    partNumber: 1,
    createdAt: now,
    updatedAt: now,
  };
  team.groups.push(group);
  writeTeam(team);
  return { team, group };
}

function deleteGroup(groupId, defaultCwd) {
  const team = readTeam(defaultCwd);
  team.groups = team.groups.filter((g) => g.id !== groupId);
  writeTeam(team);
  return { ok: true, team };
}

// --- Chat Ledgers (append-only JSONL, continuous history across parts) ---
function ledgerPath(scope, id) {
  ensureBotDirs();
  const safeId = String(id || "").replace(/[^a-zA-Z0-9._-]/g, "_");
  return path.join(CHATS_DIR, `${scope}-${safeId}.jsonl`);
}

function readChatLedger(scope, id, limit = 250) {
  const file = ledgerPath(scope, id);
  if (!fs.existsSync(file)) return [];
  try {
    const lines = fs.readFileSync(file, "utf8").split("\n").filter((l) => l.trim());
    const parsed = [];
    for (const l of lines) {
      try {
        parsed.push(JSON.parse(l));
      } catch {
        // skip bad line
      }
    }
    return parsed.slice(-limit);
  } catch {
    return [];
  }
}

function appendChatMessage(scope, id, msg) {
  const file = ledgerPath(scope, id);
  const record = {
    id: msg.id || uid("m"),
    role: msg.role || "user",
    botId: msg.botId || undefined,
    botName: msg.botName || undefined,
    botColor: msg.botColor || undefined,
    botCharacter: msg.botCharacter || undefined,
    text: String(msg.text ?? ""),
    thought: msg.thought || undefined,
    toolCalls: Array.isArray(msg.toolCalls) && msg.toolCalls.length ? msg.toolCalls : undefined,
    durationMs: msg.durationMs || undefined,
    partNumber: msg.partNumber || undefined,
    error: msg.error || undefined,
    timestamp: msg.timestamp || Date.now(),
  };
  fs.appendFileSync(file, JSON.stringify(record) + "\n", "utf8");
  return record;
}

function clearChatLedger(scope, id) {
  const file = ledgerPath(scope, id);
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    // ignore
  }
  return { ok: true };
}

// --- Three-Scope Markdown Memory (AgentMemoryRepo / DS-Bot format) ---
function memoryPath(scope, id) {
  ensureBotDirs();
  const safeId = String(id || "team").replace(/[^a-zA-Z0-9._-]/g, "_");
  if (scope === "team") return path.join(MEMORY_DIR, "team", "MEMORY.md");
  if (scope === "group") {
    const dir = path.join(MEMORY_DIR, "groups", safeId);
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, "MEMORY.md");
  }
  const dir = path.join(MEMORY_DIR, "bots", safeId);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "MEMORY.md");
}

function readMemory(scope, id) {
  const file = memoryPath(scope, id);
  try {
    return {
      path: file,
      content: fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "",
    };
  } catch (e) {
    return { path: file, content: "", error: e.message };
  }
}

function writeMemory(scope, id, content) {
  const file = memoryPath(scope, id);
  fs.writeFileSync(file, String(content ?? ""), "utf8");
  return { ok: true, path: file };
}

function appendMemoryEntry(scope, id, entry) {
  const cur = readMemory(scope, id).content.trimEnd();
  const dateStr = new Date().toISOString().slice(0, 10);
  const line = `- [${dateStr}] ${String(entry || "").trim()}`;
  const header =
    cur ||
    `# ${scope === "team" ? "Team Memory" : scope === "group" ? "Group Memory" : "Omnitrix Memory"}\n`;
  const next = `${header}\n${line}\n`;
  writeMemory(scope, id, next);
  return { ok: true, content: next };
}

// --- Optional real import from existing local ~/.ds-bot installation (zero mock data) ---
function detectExternalDsBot() {
  const candidates = [
    path.join(os.homedir(), ".ds-bot", "bot", "state.json"),
    path.join(os.homedir(), ".dsh", "bot", "state.json"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(c, "utf8"));
        const rawBots = Array.isArray(parsed?.bots)
          ? parsed.bots
          : parsed?.bots && typeof parsed.bots === "object"
            ? Object.values(parsed.bots)
            : [];
        return { found: true, path: c, count: rawBots.length };
      } catch {
        return { found: true, path: c, count: 0 };
      }
    }
  }
  return { found: false, path: null, count: 0 };
}

function importExternalDsBot(defaultCwd) {
  const info = detectExternalDsBot();
  if (!info.found || !info.path) {
    return { ok: false, imported: 0, error: "未在本机发现 ~/.ds-bot 或 ~/.dsh 的团队配置" };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(info.path, "utf8"));
    const rawBots = Array.isArray(parsed?.bots)
      ? parsed.bots
      : parsed?.bots && typeof parsed.bots === "object"
        ? Object.values(parsed.bots)
        : [];
    let imported = 0;
    let team = readTeam(defaultCwd);
    for (const rb of rawBots) {
      const name = String(rb?.name || "").trim();
      if (!name) continue;
      if (team.bots.some((b) => b.name.toLowerCase() === name.toLowerCase())) continue;
      const saved = saveBot(
        {
          name,
          role: rb.role || rb.title || "导入自 DS-Bot",
          isPrivate: Boolean(rb.private || rb.isPrivate),
          color: rb.color || rb.ink || "deepseek",
          character: "star",
          modelId: rb.model || rb.modelId || "",
          cwd: rb.workspace || rb.cwd || defaultCwd,
          instructions: rb.instructions || rb.systemPrompt || "",
        },
        defaultCwd
      );
      team = saved.team;
      imported += 1;
    }
    return { ok: true, imported, team };
  } catch (e) {
    return { ok: false, imported: 0, error: e.message };
  }
}

module.exports = {
  BOTS_DIR,
  readTeam,
  writeTeam,
  saveBot,
  deleteBot,
  saveGroup,
  deleteGroup,
  readChatLedger,
  appendChatMessage,
  clearChatLedger,
  readMemory,
  writeMemory,
  appendMemoryEntry,
  detectExternalDsBot,
  importExternalDsBot,
};
