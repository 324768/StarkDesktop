const fs = require("fs");
const os = require("os");
const path = require("path");

const STARK_DIR = path.join(os.homedir(), ".stark");
const BOTS_DIR = path.join(STARK_DIR, "bots");
const TEAM_FILE = path.join(BOTS_DIR, "team.json");
const CHATS_DIR = path.join(BOTS_DIR, "chats");
const MEMORY_DIR = path.join(BOTS_DIR, "memory");
const SESSION_INDEX = path.join(BOTS_DIR, "session-ids.txt");
let sessionIds;

// Keep only opaque IDs here. A delegated worker has no permanent entry in
// team.json, but its ACP session may still be listed after an app restart.
function botSessionIds() {
  if (sessionIds) return sessionIds;
  const ids = new Set(fs.existsSync(SESSION_INDEX)
    ? fs.readFileSync(SESSION_INDEX, "utf8").split(/\r?\n/).filter(Boolean) : []);
  const inherited = new Set();
  if (fs.existsSync(TEAM_FILE)) {
    try {
      const team = JSON.parse(fs.readFileSync(TEAM_FILE, "utf8").replace(/^\uFEFF/, ""));
      for (const bot of team.bots) inherited.add(bot.acpSessionId);
      for (const group of team.groups) {
        for (const id of Object.values(group.sessionByBot || {})) inherited.add(id);
      }
    } catch { /* readTeam reports malformed team files without resetting them. */ }
  }
  for (const id of inherited) rememberBotSession(id, ids);
  sessionIds = ids;
  return sessionIds;
}

function rememberBotSession(id, ids = botSessionIds()) {
  if (!id || typeof id !== "string" || /[\r\n]/.test(id) || id.startsWith("dsbot:") || ids.has(id)) return;
  fs.mkdirSync(BOTS_DIR, { recursive: true });
  fs.appendFileSync(SESSION_INDEX, id + "\n", { mode: 0o600 });
  ids.add(id);
}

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

function deepSeekBot(defaultCwd) {
  const now = new Date().toISOString();
  return {
    id: "deepseek-bot",
    name: "DeepSeek Bot",
    role: "中文写作、分析与编程",
    isMain: false,
    isPrivate: false,
    color: "deepseek",
    character: "orbit",
    modelId: "deepseek-flash",
    reasoningEffort: "",
    cwd: defaultCwd || os.homedir(),
    approvalMode: "ask",
    instructions: "你是团队成员 DeepSeek Bot，擅长中文写作、数据分析和编程。优先使用用户的语言回答，说明依据和不确定之处。在群聊中接续队友的工作，避免重复。",
    acpSessionId: null,
    partNumber: 1,
    createdAt: now,
    updatedAt: now,
  };
}

function defaultTeam(defaultCwd) {
  return {
    version: 2,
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
      deepSeekBot(defaultCwd),
    ],
    groups: [],
  };
}

function readTeam(defaultCwd) {
  if (!fs.existsSync(TEAM_FILE)) return writeTeam(defaultTeam(defaultCwd));
  let team;
  try {
    team = JSON.parse(fs.readFileSync(TEAM_FILE, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("无法读取机器人团队，请检查 " + TEAM_FILE);
  }
  if (
    ![undefined, 1, 2].includes(team?.version) ||
    !Array.isArray(team?.bots) || !team.bots.length ||
    !team.bots.every((b) => typeof b?.id === "string" && b.id && typeof b.name === "string") ||
    !Array.isArray(team.groups) ||
    !team.groups.every((g) => typeof g?.id === "string" && Array.isArray(g.memberIds))
  ) {
    throw new Error("机器人团队格式异常，已保留原文件，请检查 " + TEAM_FILE);
  }
  // Migrate once. Deleting or renaming a team member must survive the next launch.
  if (team.version !== 2) {
    if (!team.bots.some((b) => b.id === "deepseek-bot")) team.bots.push(deepSeekBot(defaultCwd));
    team.version = 2;
    writeTeam(team);
  }
  return team;
}

function writeTeam(team) {
  ensureBotDirs();
  const tmp = TEAM_FILE + "." + process.pid + ".tmp";
  try {
    fs.writeFileSync(tmp, JSON.stringify(team, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, TEAM_FILE);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
  return team;
}

function groupRoster(team, group) {
  const eligible = new Set(team.bots.filter((b) => !b.isPrivate).map((b) => b.id));
  if (!eligible.size) throw new Error("当前没有可加入群聊的团队成员。");
  const members = Array.isArray(group.memberIds) ? group.memberIds : [];
  const memberIds = [...new Set(members.filter((id) => eligible.has(id)))];
  if (!memberIds.length) memberIds.push(team.bots.find((b) => b.isMain && !b.isPrivate)?.id || [...eligible][0]);
  const adminBotId = memberIds.includes(group.adminBotId) ? group.adminBotId : memberIds[0];
  const sessionByBot = Object.fromEntries(
    Object.entries(group.sessionByBot || {}).filter(([id]) => memberIds.includes(id))
  );
  return { memberIds, adminBotId, sessionByBot };
}

function removeFromGroups(team, botId) {
  team.groups = team.groups.map((group) =>
    group.memberIds.includes(botId) ? { ...group, ...groupRoster(team, group) } : group
  );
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
    // DeepSeek runs in an isolated backend. An ID from the other backend must
    // never be reused, including in groups that contain this member.
    const changedProvider = prev.id !== "deepseek-bot" &&
      (prev.modelId === "deepseek-flash") !== (updated.modelId === "deepseek-flash");
    // A loaded ACP session can retain its previous approval policy even
    // after a mode change. Start fresh for this bot in both DMs and groups.
    const changedApproval = (prev.approvalMode || "ask") !== (updated.approvalMode || "ask");
    if (changedProvider || changedApproval) {
      updated.acpSessionId = null;
      if (changedProvider) updated.partNumber = (prev.partNumber || 1) + 1;
      for (const group of team.groups) {
        if (group.sessionByBot) delete group.sessionByBot[prev.id];
      }
    }
    team.bots[existingIdx] = updated;
    // Private bots cannot stay in groups (DS-Bot privacy contract)
    if (isPrivate) removeFromGroups(team, prev.id);
    writeTeam(team);
    if (changedProvider) {
      appendChatMessage("bot", prev.id, {
        role: "part-divider", partNumber: updated.partNumber,
        text: "已切换模型服务，开启第 " + updated.partNumber + " 段。历史消息保留在本机。",
      });
    }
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
  removeFromGroups(team, botId);
  writeTeam(team);
  return { ok: true, team };
}

function saveGroup(input, defaultCwd) {
  const team = readTeam(defaultCwd);
  const now = new Date().toISOString();
  const existingIdx = input?.id ? team.groups.findIndex((g) => g.id === input.id) : -1;
  if (existingIdx >= 0) {
    const prev = team.groups[existingIdx];
    const updated = {
      ...prev,
      ...input,
      id: prev.id,
      name: String(input.name ?? prev.name).trim() || prev.name,
      ...groupRoster(team, {
        memberIds: input.memberIds ?? prev.memberIds,
        adminBotId: input.adminBotId ?? prev.adminBotId,
        sessionByBot: input.sessionByBot ?? prev.sessionByBot,
      }),
      todos: Array.isArray(input.todos) ? input.todos : prev.todos || [],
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
    ...groupRoster(team, input),
    cwd: input?.cwd || defaultCwd || os.homedir(),
    notice: String(input?.notice || "").trim(),
    todos: [],
    goal: null,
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
  let fd;
  try {
    fd = fs.openSync(file, "r");
    let offset = fs.fstatSync(fd).size;
    const count = Math.trunc(limit);
    const parsed = [];
    const fragments = [];
    // Scan backwards by LF byte. Reassemble a split row before decoding UTF-8,
    // including very long tool results that span several blocks.
    while (offset > 0) {
      const block = Buffer.allocUnsafe(Math.min(offset, 64 * 1024));
      offset -= block.length;
      for (let filled = 0; filled < block.length;) {
        const n = fs.readSync(fd, block, filled, block.length - filled, offset + filled);
        if (!n) return [];
        filled += n;
      }
      let end = block.length;
      while (end > 0) {
        const lf = block.lastIndexOf(10, end - 1);
        let row = block.subarray(lf + 1, end);
        end = lf;
        if (lf < 0 && offset > 0) {
          fragments.push(row);
          break;
        }
        if (fragments.length) {
          fragments.push(row);
          row = Buffer.concat(fragments.reverse());
          fragments.length = 0;
        }
        if (!row.length) continue;
        try {
          parsed.push(JSON.parse(row.toString("utf8")));
        } catch {
          continue; // Partial or malformed rows do not count toward the limit.
        }
        if (parsed.length === count) return parsed.reverse();
      }
    }
    // Preserve slice(-limit) semantics, including zero and negative limits.
    return parsed.reverse().slice(-count);
  } catch {
    return [];
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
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
    delegation: Array.isArray(msg.delegation) && msg.delegation.length ? msg.delegation : undefined,
    staffedBotId: msg.staffedBotId || undefined,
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
  botSessionIds,
  rememberBotSession,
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
