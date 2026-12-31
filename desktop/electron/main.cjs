const {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  Notification,
  safeStorage,
  screen,
  shell,
  systemPreferences,
} = require("electron");
const { execFile, spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { createAccountAuth } = require("./account-auth.cjs");
const DESKTOP_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(DESKTOP_ROOT, "..");
const windows = new Set();

// Set up the development profile before importing services that cache os.homedir().
// Keep both plugin sync and Chromium data outside the checkout and the user's Grok home.
if (process.platform === "win32" && !app.isPackaged) {
  const devHome = path.resolve(process.env.STARK_DEV_HOME || REPO_ROOT + "-Data");
  const userData = path.join(devHome, "Electron");
  fs.mkdirSync(userData, { recursive: true });
  // Git for Windows uses HOME for its global settings. Node on Windows reads USERPROFILE.
  process.env.HOME ||= os.homedir();
  process.env.USERPROFILE = devHome;
  process.env.GROK_HOME = path.join(devHome, ".grok");
  if (os.homedir() !== devHome) throw new Error("Cannot isolate the Windows development profile");
  app.setPath("userData", userData);
  app.setPath("sessionData", userData);
  app.setAppUserModelId("StarkDesktop.Windows.Dev");
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    const win = [...windows].find((w) => !w.isDestroyed());
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
}

const { AcpBridge, detectSystemProxyEnv, resolveBackendBinary } = require("./acp-bridge.cjs");
const { createEngineController } = require("./engine-controller.cjs");
const DESKTOP_VERSION = require("../package.json").version;
const { CodexEngine, CODEX_PERMISSION_BASE } = require("./codex-engine.cjs");
const { CodexSessions, codexLaunchOptions, isCodexSession, mergeSessions } = require("./codex-sessions.cjs");
const gitService = require("./git-service.cjs");
const { listWorkspaceFiles, readDirEntries, readTextFileSafe } = require("./file-service.cjs");
const { TerminalService } = require("./terminal-service.cjs");
const providerService = require("./provider-service.cjs");
const workspaceModels = require("./workspace-models.cjs");
const quick = require("./quick-providers.cjs");
const { ProviderHeaderProxy } = require("./provider-header-proxy.cjs");
const usageQuotaService = require("./usage-quota-service.cjs");
const usageWorker = require("./usage-worker.cjs");
const powertoolsService = require("./powertools-service.cjs");
const botService = require("./bot-service.cjs");
const { BotRuntime } = require("./bot-runtime.cjs");
const { ChiefService } = require("./chief-service.cjs");
const { DeepSeekBot, isBotSession } = require("./deepseek-bot.cjs");
const pluginService = require("./plugin-service.cjs");
const companionService = require("./companion-service.cjs");
const settingsExtraService = require("./settings-extra-service.cjs");
const personalizationService = require("./personalization-service.cjs");
const { ConnectionsService } = require("./connections-service.cjs");
const { liveSessionUpdates, createSessionActions } = require("./message-rewind.cjs");
const freefallService = require("./freefall-service.cjs");
const { BrowserBridge } = require("./browser-bridge.cjs");
const { buildStarkSystemPrompt } = require("./stark-system-prompt.cjs");

const GROK_DIR = path.join(os.homedir(), ".grok");
const STATE_DIR = path.join(os.homedir(), ".stark");
const STATE_FILE = path.join(STATE_DIR, "desktop-state.json");
const DOCK_ICONS_DIR = path.join(STATE_DIR, "dock-icons");
const FREEDIVE_DOCK_ICONS_DIR = path.join(STATE_DIR, "freedive-dock-icons");
const WELCOME_LOGOS_DIR = path.join(STATE_DIR, "welcome-logos");
const RECORDINGS_DIR = path.join(STATE_DIR, "recordings");
const RECORDINGS_INDEX_FILE = path.join(STATE_DIR, "voice-recordings.json");
const AUTOMATIONS_FILE = path.join(STATE_DIR, "automations.json");
const SHARES_FILE = path.join(STATE_DIR, "shared-links.json");
const BROWSER_VAULT_FILE = path.join(STATE_DIR, "browser-vault.json");
const COMPANY_NAME =
  "Shenzhen Doraemon's Pocket Artificial Intelligence Basic Technology Research Co., Ltd.";

let miniCompanionWin = null;
let skydiveOverlayWin = null;
let freediveBridgeServer = null;
let freediveBridgePort = null;
let freediveBridgeToken = null;
let freediveLaunching = false;
let freediveLaunchTimer = null;
const freediveSseClients = new Set();
const FREEDIVE_BRIDGE_FILE = path.join(STATE_DIR, "freedive-bridge.json");
const FREEDIVE_APP_PATH = path.join(DESKTOP_ROOT, "node_modules", "electron", "dist", "Freedive.app");
let registeredCompanionShortcut = null;
let registeredSkydiveShortcut = null;
let lastCompanionActivity = { state: "idle", label: "" };
let skydiveAutoUpdateTimer = null;
let bridge = null;
let codex = null;
let botRuntime, chiefService;
const terminalService = new TerminalService();
const browserBridge = new BrowserBridge();
const providerHeaderProxy = new ProviderHeaderProxy();
const deepSeekBot = new DeepSeekBot({
  root: REPO_ROOT,
  home: path.join(STATE_DIR, "deepseek-agent"),
  storage: safeStorage,
  broadcast,
});
const connectionsService = new ConnectionsService();
const engineUpdates = createEngineController({
  repoRoot: REPO_ROOT, stateDir: STATE_DIR, windows, createWindow, desktopVersion: DESKTOP_VERSION,
  silent: () => readDesktopState().notifications?.sound === "none",
});

function isLocalBuiltStarkBackend() {
  const bin = resolveBackendBinary(REPO_ROOT);
  if (engineUpdates.isManaged(bin)) return true;
  return Boolean(
    bin &&
      (bin.includes(`${path.sep}target${path.sep}debug${path.sep}xai-grok-pager`) ||
        bin.includes(`${path.sep}target${path.sep}release${path.sep}xai-grok-pager`))
  );
}

function syncProviderHeaderProxyRoutes(store) {
  deepSeekBot.shutdown();
  const activeStore = store || providerService.readProvidersStore();
  const nativeBackend = isLocalBuiltStarkBackend();
  const sealed = new Set(activeStore.providers.filter(p => p.quickId).map(p => p.id));
  providerHeaderProxy.setRoutes(
    providerService.buildProviderRouteMap(activeStore),
    quick.makeAuthorization(activeStore, safeStorage)
  );
  if (providerHeaderProxy.port) {
    providerService.setBaseUrlRewriter(
      (pKey, realBaseUrl) => nativeBackend && !sealed.has(pKey)
        ? realBaseUrl : providerHeaderProxy.getProxyBaseUrl(pKey) || realBaseUrl
    );
  }
  providerService.syncProvidersToGrokConfig(activeStore);
}
const loadedAcpSessions = new Set();
const pendingSessionConfig = new Map();
const sessionContextCache = new Map(); // sessionId -> { cwd, modelId?, reasoningEffort? }
const suppressedReplaySessions = new Set();

function normalizeConfigOptionValue(val) {
  if (val && typeof val === "object" && "value" in val) {
    return val.value;
  }
  return val;
}

function isUnknownSessionError(err) {
  const msg = String(err?.message || "");
  const data = typeof err?.data === "string" ? err.data : JSON.stringify(err?.data || "");
  return /unknown session id/i.test(msg) || /unknown session id/i.test(data);
}

function findSessionDirOnDisk(sessionId, cwd) {
  if (!sessionId) return null;
  const sessionsRoot = path.join(GROK_DIR, "sessions");
  if (!fs.existsSync(sessionsRoot)) return null;
  const safeId = path.basename(String(sessionId));
  if (cwd) {
    const encoded = encodeURIComponent(String(cwd).replace(/\/+$/, ""));
    const direct = path.join(sessionsRoot, encoded, safeId);
    if (fs.existsSync(direct)) return direct;
  }
  try {
    for (const entry of fs.readdirSync(sessionsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(sessionsRoot, entry.name, safeId);
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {
    // ignore scan errors
  }
  return null;
}

function isSubagentToolMeta(tc) {
  const s = `${tc?.kind || ""} ${tc?.title || ""}`.toLowerCase();
  return s === "task" || s.includes("subagent") || s.startsWith("task ") || s.includes("delegate");
}

function readSessionHistoryFromDisk(sessionId, cwd) {
  const dir = findSessionDirOnDisk(sessionId, cwd);
  if (!dir) return [];
  const updatesFile = path.join(dir, "updates.jsonl");
  if (!fs.existsSync(updatesFile)) return [];

  const messages = [];
  let curAssistant = null;
  let seq = 0;
  const nextId = (prefix) => `${prefix}-${++seq}`;

  const finalizeAssistant = () => {
    if (!curAssistant) return;
    const endTs = curAssistant._lastTs || curAssistant.timestamp || Date.now();
    curAssistant.durationMs = Math.max(0, endTs - (curAssistant.timestamp || endTs));
    delete curAssistant._lastTs;
    curAssistant = null;
  };

  try {
    for (const obj of liveSessionUpdates(fs.readFileSync(updatesFile, "utf8"))) {
      const upd = obj?.params?.update;
      const kind = upd?.sessionUpdate;
      if (!kind) continue;
      const rawTs = Number(obj.timestamp);
      const tsMs = Number.isFinite(rawTs) && rawTs > 0 ? (rawTs > 1e12 ? rawTs : rawTs * 1000) : Date.now();

      if (kind === "user_message_chunk") {
        const text = upd?.content?.text || "";
        if (!text) continue;
        finalizeAssistant();
        const last = messages[messages.length - 1];
        if (!obj.startsPrompt && last && last.role === "user") {
          last.text += text;
        } else {
          messages.push({ id: nextId("hist-u"), role: "user", text, timestamp: tsMs, streaming: false });
        }
      } else if (
        kind === "agent_thought_chunk" ||
        kind === "agent_message_chunk" ||
        kind === "tool_call" ||
        kind === "tool_call_update" ||
        kind === "plan"
      ) {
        if (!curAssistant) {
          curAssistant = {
            id: nextId("hist-a"),
            role: "assistant",
            text: "",
            thought: "",
            toolCalls: [],
            timeline: [],
            plan: [],
            timestamp: tsMs,
            _lastTs: tsMs,
            streaming: false,
          };
          messages.push(curAssistant);
        }
        curAssistant._lastTs = Math.max(curAssistant._lastTs || tsMs, tsMs);
        const tl = curAssistant.timeline;

        if (kind === "agent_thought_chunk" && upd?.content?.text) {
          const chunk = upd.content.text;
          curAssistant.thought += chunk;
          const tail = tl[tl.length - 1];
          if (tail && tail.kind === "thought") tail.text += chunk;
          else tl.push({ id: nextId("tl-t"), kind: "thought", text: chunk });
        } else if (kind === "agent_message_chunk" && upd?.content?.text) {
          const chunk = upd.content.text;
          curAssistant.text += chunk;
          const tail = tl[tl.length - 1];
          if (tail && tail.kind === "narration") tail.text += chunk;
          else tl.push({ id: nextId("tl-n"), kind: "narration", text: chunk });
        } else if (kind === "tool_call") {
          const tc = {
            toolCallId: upd.toolCallId || nextId("tc"),
            title: upd.title || upd.kind || "工具调用",
            kind: upd.kind,
            status: upd.status || "completed",
            rawInput: upd.rawInput,
            rawOutput: upd.rawOutput,
            content: upd.content,
            locations: upd.locations,
            startedAt: tsMs,
          };
          const idx = curAssistant.toolCalls.findIndex((t) => t.toolCallId === tc.toolCallId);
          if (idx >= 0) {
            const prevTc = curAssistant.toolCalls[idx];
            const isTerminal = tc.status === "completed" || tc.status === "failed";
            curAssistant.toolCalls[idx] = {
              ...prevTc,
              ...tc,
              startedAt: prevTc.startedAt || tsMs,
              durationMs:
                prevTc.durationMs ??
                (isTerminal && prevTc.startedAt ? Math.max(0, tsMs - prevTc.startedAt) : undefined),
            };
          } else {
            curAssistant.toolCalls.push(tc);
          }

          if (isSubagentToolMeta(tc)) {
            const subIdx = tl.findIndex((b) => b.kind === "subagent" && b.toolCallId === tc.toolCallId);
            if (subIdx >= 0) {
              const cur = tl[subIdx];
              tl[subIdx] = {
                ...cur,
                title: tc.title || cur.title,
                status: tc.status || cur.status,
                rawInput: tc.rawInput ?? cur.rawInput,
                rawOutput: tc.rawOutput ?? cur.rawOutput,
              };
            } else {
              tl.push({
                id: nextId("tl-sub"),
                kind: "subagent",
                toolCallId: tc.toolCallId,
                title: tc.title,
                status: tc.status,
                rawInput: tc.rawInput,
                rawOutput: tc.rawOutput,
              });
            }
          } else {
            let updated = false;
            for (const b of tl) {
              if (b.kind === "tools") {
                const ti = b.tools.findIndex((x) => x.toolCallId === tc.toolCallId);
                if (ti >= 0) {
                  const prevTc = b.tools[ti];
                  const isTerminal = tc.status === "completed" || tc.status === "failed";
                  b.tools[ti] = {
                    ...prevTc,
                    ...tc,
                    startedAt: prevTc.startedAt || tsMs,
                    durationMs:
                      prevTc.durationMs ??
                      (isTerminal && prevTc.startedAt ? Math.max(0, tsMs - prevTc.startedAt) : undefined),
                  };
                  updated = true;
                  break;
                }
              }
            }
            if (!updated) {
              let lastVisibleIdx = tl.length - 1;
              while (lastVisibleIdx >= 0 && tl[lastVisibleIdx].kind === "thought") {
                lastVisibleIdx -= 1;
              }
              if (lastVisibleIdx >= 0 && tl[lastVisibleIdx].kind === "tools") {
                tl[lastVisibleIdx].tools.push(tc);
              } else {
                tl.push({ id: nextId("tl-tools"), kind: "tools", tools: [tc] });
              }
            }
          }
        } else if (kind === "tool_call_update") {
          const tid = upd.toolCallId;
          const idx = curAssistant.toolCalls.findIndex((t) => t.toolCallId === tid);
          if (idx >= 0) {
            const cur = curAssistant.toolCalls[idx];
            const nextStatus = upd.status || cur.status;
            const isTerminal = nextStatus === "completed" || nextStatus === "failed";
            curAssistant.toolCalls[idx] = {
              ...cur,
              title: upd.title || cur.title,
              status: nextStatus,
              rawInput: upd.rawInput ?? cur.rawInput,
              rawOutput: upd.rawOutput ?? cur.rawOutput,
              content: upd.content ?? cur.content,
              locations: upd.locations ?? cur.locations,
              durationMs:
                cur.durationMs ??
                (isTerminal && cur.startedAt ? Math.max(0, tsMs - cur.startedAt) : undefined),
            };
          }
          for (let i = 0; i < tl.length; i++) {
            const b = tl[i];
            if (b.kind === "subagent" && b.toolCallId === tid) {
              tl[i] = {
                ...b,
                title: upd.title || b.title,
                status: upd.status || b.status,
                rawInput: upd.rawInput ?? b.rawInput,
                rawOutput: upd.rawOutput ?? b.rawOutput,
              };
            } else if (b.kind === "tools") {
              const ti = b.tools.findIndex((x) => x.toolCallId === tid);
              if (ti >= 0) {
                const cur = b.tools[ti];
                const nextStatus = upd.status || cur.status;
                const isTerminal = nextStatus === "completed" || nextStatus === "failed";
                b.tools[ti] = {
                  ...cur,
                  title: upd.title || cur.title,
                  status: nextStatus,
                  rawInput: upd.rawInput ?? cur.rawInput,
                  rawOutput: upd.rawOutput ?? cur.rawOutput,
                  content: upd.content ?? cur.content,
                  locations: upd.locations ?? cur.locations,
                  durationMs:
                    cur.durationMs ??
                    (isTerminal && cur.startedAt ? Math.max(0, tsMs - cur.startedAt) : undefined),
                };
              }
            }
          }
        } else if (kind === "plan" && Array.isArray(upd.entries)) {
          curAssistant.plan = upd.entries;
        }
      }
    }
    finalizeAssistant();
  } catch {
    // ignore parse errors
  }

  return messages.filter((m) =>
    m.role === "user"
      ? Boolean(m.text.trim())
      : Boolean(m.text.trim() || m.thought.trim() || m.toolCalls.length || m.timeline.length || m.plan.length)
  );
}

function readSessionMessageTimestamps(sessionId, cwd) {
  const dir = findSessionDirOnDisk(sessionId, cwd);
  const result = { user: [], assistant: [], fallbackTimestamp: null };
  if (!dir) return result;

  try {
    const usageFile = path.join(dir, "usage.json");
    if (fs.existsSync(usageFile)) {
      const parsed = JSON.parse(fs.readFileSync(usageFile, "utf8"));
      const ts = parsed?.updatedAt ? Date.parse(parsed.updatedAt) : NaN;
      if (Number.isFinite(ts) && ts > 0) result.fallbackTimestamp = ts;
    }
  } catch {
    // ignore
  }

  const updatesFile = path.join(dir, "updates.jsonl");
  if (!fs.existsSync(updatesFile)) {
    try {
      const stat = fs.statSync(dir);
      if (!result.fallbackTimestamp) result.fallbackTimestamp = stat.mtimeMs;
    } catch {}
    return result;
  }

  const ASSISTANT_KINDS = new Set([
    "agent_thought_chunk",
    "agent_message_chunk",
    "tool_call",
    "tool_call_update",
    "plan",
  ]);

  try {
    let currentRole = null;
    let currentUserStartMs = null;
    let currentAssistantEntry = null;

    for (const obj of liveSessionUpdates(fs.readFileSync(updatesFile, "utf8"))) {
      const kind = obj?.params?.update?.sessionUpdate;
      if (!kind) continue;

      const rawTs = Number(obj.timestamp);
      const tsMs = Number.isFinite(rawTs) && rawTs > 0 ? (rawTs > 1e12 ? rawTs : rawTs * 1000) : null;

      if (kind === "user_message_chunk") {
        if (obj.startsPrompt || currentRole !== "user") {
          currentRole = "user";
          currentAssistantEntry = null;
          currentUserStartMs = tsMs;
          result.user.push(tsMs);
        } else if (result.user.length > 0 && result.user[result.user.length - 1] == null && tsMs) {
          result.user[result.user.length - 1] = tsMs;
          currentUserStartMs = tsMs;
        }
      } else if (ASSISTANT_KINDS.has(kind)) {
        if (currentRole !== "assistant") {
          currentRole = "assistant";
          const startMs = currentUserStartMs || tsMs;
          currentAssistantEntry = {
            timestamp: tsMs,
            durationMs: tsMs && startMs && tsMs >= startMs ? tsMs - startMs : undefined,
          };
          result.assistant.push(currentAssistantEntry);
        } else if (currentAssistantEntry && tsMs) {
          currentAssistantEntry.timestamp = tsMs;
          const startMs = currentUserStartMs || tsMs;
          if (tsMs >= startMs) {
            currentAssistantEntry.durationMs = tsMs - startMs;
          }
        }
      }
    }

    if (!result.fallbackTimestamp) {
      const stat = fs.statSync(updatesFile);
      result.fallbackTimestamp = stat.mtimeMs;
    }
  } catch {
    // ignore parse errors
  }

  return result;
}

async function resolveSessionCwd(sessionId) {
  const cached = sessionContextCache.get(sessionId);
  if (cached?.cwd) return cached.cwd;
  try {
    const res = await bridge.request("_x.ai/session/list", { limit: 120 });
    const list = res?.result?.sessions || res?.sessions || [];
    const hit = list.find((s) => s && s.sessionId === sessionId);
    if (hit?.cwd) {
      sessionContextCache.set(sessionId, { ...(cached || {}), cwd: hit.cwd });
      return hit.cwd;
    }
  } catch {
    // ignore lookup failure
  }
  return REPO_ROOT;
}

function isTeamSession(id) {
  return Boolean(id && (isBotSession(id) || botRuntime?.sessions.has(id) || botService.botSessionIds().has(id)));
}

function buildAcpSessionMeta(st, opts = {}) {
  const mode = opts.approvalMode || st?.approvalMode || "ask";
  const rules = opts.rules !== undefined ? opts.rules : st?.customInstructions;
  const persCtx = personalizationService.buildPersonalizationPromptContext(st || {});
  // Per-session rules replace only the general chat instructions.
  if (opts.rules !== undefined) persCtx.config.chatInstructions = opts.rules;
  const meta = {
    systemPromptOverride: buildStarkSystemPrompt(rules, persCtx),
  };
  if (opts.noReplay) meta.noReplay = true;
  if (mode === "full") meta.yoloMode = true;
  else if (mode === "auto") meta.autoMode = true;
  return meta;
}

/**
 * Re-apply S.T.A.R.K.'s systemPromptOverride (and preserve yoloMode/autoMode) after any model switch.
 * xai-grok-shell's handle_set_session_model rewrites conversation[0] with the
 * binary's built-in agent.system_prompt(), wiping out systemPromptOverride, and
 * session/load refreshes yoloMode/autoMode from _meta.
 */
async function reapplyStarkSystemPrompt(sessionId, cwd, customRules, sessionMode) {
  if (!sessionId) return;
  const st = readDesktopState();
  const targetCwd = cwd || (await resolveSessionCwd(sessionId));
  const rules = customRules !== undefined ? customRules : st.customInstructions;
  const approvalMode = sessionMode || sessionContextCache.get(sessionId)?.approvalMode;
  suppressedReplaySessions.add(sessionId);
  try {
    await bridge.request("session/load", {
      sessionId, cwd: targetCwd, mcpServers: [],
      _meta: buildAcpSessionMeta(st, { noReplay: true, rules, approvalMode }),
    });
  } catch (error) {
    // A legacy binary may have installed its own prompt. Require a fresh
    // attach before accepting another message if we failed to restore ours.
    loadedAcpSessions.delete(sessionId);
    throw error;
  } finally {
    suppressedReplaySessions.delete(sessionId);
  }
}

// Publish a provider model only after the backend has accepted it. Otherwise
// the next prompt could run against a different provider than the UI shows.
async function alignSessionModel(sessionId, current, desired, cwd, rules, approvalMode) {
  if (!sessionId || !desired || current === desired) return;
  try {
    await bridge.request("session/set_config_option", { sessionId, configId: "model", value: desired });
    await reapplyStarkSystemPrompt(sessionId, cwd, rules, approvalMode);
  } catch (err) {
    loadedAcpSessions.delete(sessionId);
    throw err;
  }
}

function inactiveConversation(modelId) {
  if (!modelId) return false;
  const store = providerService.readProvidersStore();
  const owner = workspaceModels.ownerOf(store, modelId);
  return Boolean(owner && owner !== store.activeProviderId);
}

async function ensureAcpSessionLoaded(sessionId) {
  if (!sessionId || loadedAcpSessions.has(sessionId)) return;
  const st = readDesktopState();
  const cwd = await resolveSessionCwd(sessionId);
  const cached = sessionContextCache.get(sessionId) || {};
  if (inactiveConversation(cached.modelId)) throw Error("请切回这段对话的原服务商，或新建对话。");

  // Suppress historical replay chunks so silent recovery after backend restart
  // does not duplicate existing messages in an already-open conversation.
  suppressedReplaySessions.add(sessionId);
  let loadedRes = null;
  try {
    loadedRes = await bridge.request("session/load", {
      sessionId,
      cwd,
      mcpServers: [],
      _meta: buildAcpSessionMeta(st, { rules: cached.rules, approvalMode: cached.approvalMode, noReplay: true }),
    });
  } finally {
    suppressedReplaySessions.delete(sessionId);
  }

  const scoped = scopeSessionResponseToActiveProvider(loadedRes);
  if (inactiveConversation(loadedRes?.models?.currentModelId)) {
    throw Error("请切回这段对话的原服务商，或新建对话。");
  }
  const allowedIds = new Set(
    (scoped?.models?.availableModels || []).map((m) => m?.modelId).filter(Boolean)
  );
  const desiredModel =
    cached.modelId && (allowedIds.size === 0 || allowedIds.has(cached.modelId))
      ? cached.modelId
      : scoped?.models?.currentModelId;

  await alignSessionModel(sessionId, loadedRes?.models?.currentModelId, desiredModel, cwd, cached.rules);
  if (cached.reasoningEffort) {
    await bridge
      .request("session/set_config_option", {
        sessionId,
        configId: "reasoning_effort",
        value: cached.reasoningEffort,
      })
      .catch(() => {});
  }
  loadedAcpSessions.add(sessionId);
}

function readDesktopState() {
  const defaults = {
    theme: "light", // "light" | "dark" | "system"
    logoSeries: "si", // "si" | "crest" | "s-star" | "wordmark"
    logoVariant: "auto", // "auto" | "keepstar" | "highlight"
    dockIconId: "builtin:si", // "builtin:si" | "builtin:crest" | "builtin:s-star" | "builtin:wordmark" | "custom-..."
    dockIconTone: "dark", // "dark" | "light" | "highlight"
    customDockIcons: [], // Array<{ id, name, fileName, createdAt }>
    welcomeLogoId: null, // null (official LogoSeries) | "welcome-..." (custom uploaded image)
    welcomeLogoScale: 100, // 35..100 (100 = max / current default size)
    customWelcomeLogos: [], // Array<{ id, name, fileName, createdAt }>
    appearance: {
      highContrast: "system",
      separateLightDark: false,
      profile: {
        themePreset: "stark",
        accentColor: "default",
        bgColor: "",
        fgColor: "",
        uiFont: "system",
        uiFontWeight: 400,
        contentFont: "same",
        contentFontWeight: 400,
        codeFont: "system",
        codeFontWeight: 400,
      },
      uiFontSize: 14,
      contentFontSize: 15,
      codeFontSize: 12,
      reduceMotion: "system",
      translucentSidebar: true,
      smartPunctuation: true,
      fullWidthPages: false,
      fontSmoothing: true,
    },
    voice: {
      microphoneId: "default",
      microphoneLabel: "",
      language: "auto",
      voiceId: "Juniper",
      voiceChatShortcut: "",
      screenContext: true,
      voiceInputShortcut: "Shift+Command+D",
      globalDictationShortcut: "",
      singlePressShortcut: "",
      pauseMediaOnDictation: true,
      dictionary: [],
    },
    projects: [REPO_ROOT],
    pinnedSessionIds: [],
    archivedSessionIds: [],
    unreadSessionIds: [],
    sideChatSessionIds: [],
    fridaySessionIds: [],
    sideChatsByThread: {},
    threadTitles: {},
    threadProjects: {},
    threadSections: {},
    sections: [],
    approvalMode: "ask", // "ask" | "auto" | "full"
    execMode: "local", // "local" | "worktree"
    followUpMode: "queue", // "queue" | "steer"
    customInstructions: "",
    personalization: { ...personalizationService.DEFAULT_PERSONALIZATION },
    notificationsEnabled: true,
    notifications: {
      turnComplete: "unfocused",
      permission: true,
      question: true,
      friday: true,
      sound: "default",
    },
    companion: {
      activeCompanionId: "stark",
      scale: 100,
      showQuickBar: true,
      alwaysOnTop: true,
      shortcutEnabled: true,
      shortcut: "Alt+Space",
      showSpeechBubble: true,
    },
    agentConfig: {
      activeTab: "local",
      scope: "user",
      approvalPolicy: "never",
      sandboxMode: "full",
      webSearch: "live",
      outputVerbosity: "model_default",
      reasoningSummary: "auto",
      workspaceToolsEnabled: true,
      cloudSpeed: "standard",
      cloudContextWindow: "",
      cloudAutoCompactLimit: "",
      cloudMaxSubagents: "",
      cloudApprovalPolicy: "on_request",
      cloudFileAccess: "read_only",
      cloudNetworkAccess: "off",
      cloudWebSearch: "off",
    },
    dataControls: {
      improveModelForEveryone: false,
      workModeNetworkAccess: true,
      marketingEmails: false,
      marketingAnalytics: false,
    },
    browserSettings: {
      enabled: true,
      webLinksTarget: "system",
      prLinksTarget: "system",
      extensionLinksTarget: "stark",
      localUrlTarget: "stark",
      showFullUrl: false,
      annotationScreenshot: "always",
      captchaHandoff: true,
      gpcEnabled: false,
      downloadDir: "",
      askBeforeDownload: false,
      siteSettings: {
        camera: "ask",
        microphone: "ask",
        notifications: "ask",
        geolocation: "ask",
      },
      historyAccess: "always_ask",
      defaultWebTools: true,
      defaultSitePermissions: {
        browse: "ask",
        download: "ask",
        upload: "ask",
      },
      sitePermissions: [],
      cdpEnabled: false,
    },
    importSync: {
      keepSync: false,
      hasImportedOnce: false,
      syncSkills: true,
      syncProjects: true,
      syncRules: false,
      lastImportedAt: null,
      lastAppId: null,
    },
    computerUse: {
      allowedApps: [],
      excelAddin: true,
      wordAddin: true,
      anyAppControl: true,
      lockScreenOps: false,
    },
    codeReview: {
      activeTab: "preferences",
      collapseTestFiles: true,
      provider: "github",
      githubInstance: "github.com",
      reviewInstructions: "",
      autoCodeReview: false,
      reviewTrigger: "on_pr_open",
      thoroughReview: false,
      autoSecurityReview: false,
      securityTrigger: "every_review",
      autoMinSeverity: "high",
      manualMinSeverity: "medium",
      codeNavigationEnabled: true,
      navDisabledProjects: [],
      navLanguages: {
        Java: true,
        JavaScript: true,
        Kotlin: true,
        LaTeX: true,
        Python: true,
        Rust: true,
        Swift: true,
        TypeScript: true,
      },
    },
    gitSettings: {
      branchPrefix: "stark/",
      prMergeMethod: "merge",
      alwaysForcePush: false,
      createDraftPr: true,
      reviewDisplayMode: "inline",
      commitInstructions: "",
      prInstructions: "",
    },
    worktreeSettings: {
      activeTab: "general",
      rootDir: "",
      fetchBeforeCreate: false,
      autoDeleteOld: true,
      keepCount: 15,
      askBeforeDelete: true,
      projectEnvs: {},
    },
    skydive: {
      hotkey: "none",
      modelSpeed: "default",
      mouseSpeed: "default",
      customInstructions: "",
      typeWhileWorking: "automatic",
      autoUpdate: true,
    },
    appLanguage: "auto",
    voiceLang: "zh-CN",
    sidebarOrder: ["automations", "library", "review", "plugins", "sites", "agents", "health"],
    sidebarVisible: ["library", "review", "plugins"],
    sites: [],
    profile: {
      displayName: "S.T.A.R.K.",
      username: "doraemons_pocket",
      avatarDataUrl: null,
      avatarRawDataUrl: null,
      avatarShape: "cloud",
      isPublic: false,
      visibility: {
        showStats: true,
        showActivity: true,
        showPlugins: true,
        showInsights: true,
      },
      featuredWorks: [],
    },
    runTelemetry: {
      totalRuns: 0,
      fastModeRuns: 0,
      effortCounts: {},
      usedSkills: [],
      longestTurnMs: 0,
    },
  };
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
      return {
        ...defaults,
        ...parsed,
        customDockIcons: Array.isArray(parsed.customDockIcons) ? parsed.customDockIcons : [],
        customWelcomeLogos: Array.isArray(parsed.customWelcomeLogos) ? parsed.customWelcomeLogos : [],
        appearance: {
          ...defaults.appearance,
          ...(parsed.appearance || {}),
          profile: {
            ...defaults.appearance.profile,
            ...(parsed.appearance?.profile || {}),
          },
        },
        voice: {
          ...defaults.voice,
          ...(parsed.voice || {}),
          dictionary: Array.isArray(parsed.voice?.dictionary) ? parsed.voice.dictionary : [],
        },
        notifications: {
          ...defaults.notifications,
          ...(parsed.notifications ||
            (parsed.notificationsEnabled === false
              ? { turnComplete: "never", permission: false, question: false, friday: false }
              : {})),
        },
        companion: {
          ...defaults.companion,
          ...(parsed.companion || {}),
        },
        agentConfig: {
          ...defaults.agentConfig,
          ...(parsed.agentConfig || {}),
        },
        dataControls: {
          ...defaults.dataControls,
          ...(parsed.dataControls || {}),
        },
        browserSettings: {
          ...defaults.browserSettings,
          ...(parsed.browserSettings || {}),
          siteSettings: {
            ...defaults.browserSettings.siteSettings,
            ...(parsed.browserSettings?.siteSettings || {}),
          },
          defaultSitePermissions: {
            ...defaults.browserSettings.defaultSitePermissions,
            ...(parsed.browserSettings?.defaultSitePermissions || {}),
          },
          sitePermissions: Array.isArray(parsed.browserSettings?.sitePermissions)
            ? parsed.browserSettings.sitePermissions
            : [],
        },
        importSync: {
          ...defaults.importSync,
          ...(parsed.importSync || {}),
        },
        computerUse: {
          ...defaults.computerUse,
          ...(parsed.computerUse || {}),
          allowedApps: Array.isArray(parsed.computerUse?.allowedApps)
            ? parsed.computerUse.allowedApps
            : [],
        },
        codeReview: {
          ...defaults.codeReview,
          ...(parsed.codeReview || {}),
          navDisabledProjects: Array.isArray(parsed.codeReview?.navDisabledProjects)
            ? parsed.codeReview.navDisabledProjects
            : [],
          navLanguages: {
            ...defaults.codeReview.navLanguages,
            ...(parsed.codeReview?.navLanguages || {}),
          },
        },
        gitSettings: {
          ...defaults.gitSettings,
          ...(parsed.gitSettings || {}),
        },
        worktreeSettings: {
          ...defaults.worktreeSettings,
          ...(parsed.worktreeSettings || {}),
          projectEnvs: {
            ...defaults.worktreeSettings.projectEnvs,
            ...(parsed.worktreeSettings?.projectEnvs || {}),
          },
        },
        skydive: {
          ...defaults.skydive,
          ...(parsed.skydive || {}),
        },
        personalization: personalizationService.normalizePersonalization(
          parsed.personalization,
          parsed.customInstructions
        ),
        profile: {
          ...defaults.profile,
          ...(parsed.profile || {}),
          visibility: {
            ...defaults.profile.visibility,
            ...(parsed.profile?.visibility || {}),
          },
        },
        runTelemetry: {
          ...defaults.runTelemetry,
          ...(parsed.runTelemetry || {}),
        },
      };
    }
  } catch {
    // fallback to defaults
  }
  return defaults;
}

const MOBILE_UI_SYNC_KEYS = [
  "effortSlider",
  "welcomeLogoId",
  "customWelcomeLogos",
  "welcomeLogoScale",
  "logoSeries",
  "logoVariant",
  "theme",
  "appLanguage",
  "voice",
  "projects",
  "pinnedProjects",
  "threadProjects",
];

function writeDesktopState(patch) {
  const next = { ...readDesktopState(), ...patch };
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(next, null, 2), "utf8");
  if (
    patch &&
    typeof connectionsService?.broadcastDesktopUi === "function" &&
    MOBILE_UI_SYNC_KEYS.some((k) => k in patch)
  ) {
    try {
      connectionsService.broadcastDesktopUi(buildMobileDesktopUiState(next));
    } catch {
      // ignore broadcast errors during early startup
    }
  }
  return next;
}

function readAutomations() {
  try {
    if (fs.existsSync(AUTOMATIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUTOMATIONS_FILE, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // ignore
  }
  return [];
}

function writeAutomations(items) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(AUTOMATIONS_FILE, JSON.stringify(items || [], null, 2), "utf8");
  return items || [];
}

function broadcast(channel, payload) {
  if (channel === "acp:notification" && botRuntime?.receive(payload)) return;
  for (const win of windows) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function resolveEffectiveTheme(theme) {
  if (theme === "system") {
    return nativeTheme.shouldUseDarkColors ? "dark" : "light";
  }
  return theme === "dark" ? "dark" : "light";
}

function computeDirSize(dirPath, maxDepth = 4) {
  let total = 0;
  let files = 0;
  function walk(d, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(d, e.name);
      try {
        if (e.isDirectory()) {
          walk(full, depth + 1);
        } else {
          const st = fs.statSync(full);
          total += st.size;
          files += 1;
        }
      } catch {
        // ignore unreadable entries
      }
    }
  }
  if (fs.existsSync(dirPath)) walk(dirPath, 0);
  return { path: dirPath, bytes: total, files };
}

function formatLocalYmd(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseYmdUtcDay(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function collectProfileStats() {
  const state = readDesktopState();
  const telemetry = state.runTelemetry || {};
  const sessionsRoot = path.join(GROK_DIR, "sessions");

  let totalTokens = 0;
  let longestTaskSeconds = Math.round((telemetry.longestTurnMs || 0) / 1000);
  let totalSessions = 0;
  let totalTurns = 0;
  const dailyTokens = {};
  const discoveredSkills = new Set();
  const usedSkills = new Set(Array.isArray(telemetry.usedSkills) ? telemetry.usedSkills : []);
  const pluginCounts = {};

  // Also count bundled skills in ~/.grok/bundled/skills if present
  try {
    const bundledSkillsDir = path.join(GROK_DIR, "bundled", "skills");
    if (fs.existsSync(bundledSkillsDir)) {
      for (const e of fs.readdirSync(bundledSkillsDir, { withFileTypes: true })) {
        if (e.isDirectory() && !e.name.startsWith(".")) discoveredSkills.add(e.name);
      }
    }
  } catch {
    // ignore
  }

  if (fs.existsSync(sessionsRoot)) {
    let projectDirs = [];
    try {
      projectDirs = fs.readdirSync(sessionsRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
    } catch {
      projectDirs = [];
    }

    for (const pDir of projectDirs) {
      const pFull = path.join(sessionsRoot, pDir.name);
      let sessDirs = [];
      try {
        sessDirs = fs.readdirSync(pFull, { withFileTypes: true }).filter((d) => d.isDirectory());
      } catch {
        continue;
      }

      for (const sDir of sessDirs) {
        totalSessions += 1;
        const sFull = path.join(pFull, sDir.name);

        // 1. usage.json — real token totals & per-turn daily distribution
        const usagePath = path.join(sFull, "usage.json");
        if (fs.existsSync(usagePath)) {
          try {
            const u = JSON.parse(fs.readFileSync(usagePath, "utf8"));
            const sTokens = Number(u?.session?.totalTokens || 0);
            totalTokens += sTokens;
            const turns = Array.isArray(u?.turns) ? u.turns : [];
            if (turns.length > 0) {
              totalTurns += turns.length;
              for (const t of turns) {
                const tok = Number(t?.totalTokens || (t?.inputTokens || 0) + (t?.outputTokens || 0));
                const dt = new Date(t?.endedAt || u?.updatedAt || Date.now());
                if (!Number.isNaN(dt.getTime())) {
                  const key = formatLocalYmd(dt);
                  dailyTokens[key] = (dailyTokens[key] || 0) + tok;
                }
              }
            } else if (sTokens > 0) {
              const dt = new Date(u?.updatedAt || Date.now());
              if (!Number.isNaN(dt.getTime())) {
                const key = formatLocalYmd(dt);
                dailyTokens[key] = (dailyTokens[key] || 0) + sTokens;
              }
            }
          } catch {
            // skip corrupt usage.json
          }
        }

        // 2. signals.json — session duration & tools used
        const sigPath = path.join(sFull, "signals.json");
        if (fs.existsSync(sigPath)) {
          try {
            const sig = JSON.parse(fs.readFileSync(sigPath, "utf8"));
            const durSec = Number(sig?.sessionDurationSeconds || 0);
            if (durSec > longestTaskSeconds) longestTaskSeconds = durSec;
            if (Array.isArray(sig?.toolsUsed)) {
              for (const tool of sig.toolsUsed) {
                const name = String(tool || "");
                if (name.startsWith("mcp__") || name.includes("::")) {
                  const pName = name.replace(/^mcp__/, "").split(/__|::/)[0];
                  if (pName) pluginCounts[pName] = (pluginCounts[pName] || 0) + 1;
                }
              }
            }
          } catch {
            // ignore
          }
        }

        // 3. events.jsonl — accurate turn durations if available
        const eventsPath = path.join(sFull, "events.jsonl");
        if (fs.existsSync(eventsPath)) {
          try {
            const raw = fs.readFileSync(eventsPath, "utf8");
            let turnStartTs = null;
            for (const line of raw.split("\n")) {
              if (!line.trim()) continue;
              try {
                const ev = JSON.parse(line);
                if (ev.type === "turn_started" && ev.ts) {
                  turnStartTs = Date.parse(ev.ts);
                } else if (
                  (ev.type === "turn_ended" || ev.type === "turn_completed" || ev.type === "turn_finished") &&
                  ev.ts &&
                  turnStartTs
                ) {
                  const sec = Math.round((Date.parse(ev.ts) - turnStartTs) / 1000);
                  if (sec > longestTaskSeconds && sec < 86400) longestTaskSeconds = sec;
                  turnStartTs = null;
                }
              } catch {
                // skip bad line
              }
            }
          } catch {
            // ignore
          }
        }

        // 4. announcement_state.json — discovered skills & MCP servers
        const annPath = path.join(sFull, "announcement_state.json");
        if (fs.existsSync(annPath)) {
          try {
            const ann = JSON.parse(fs.readFileSync(annPath, "utf8"));
            if (Array.isArray(ann?.announced_skill_names)) {
              for (const sk of ann.announced_skill_names) discoveredSkills.add(sk);
            }
            if (ann?.mcp_server_fingerprints && typeof ann.mcp_server_fingerprints === "object") {
              for (const srv of Object.keys(ann.mcp_server_fingerprints)) {
                pluginCounts[srv] = (pluginCounts[srv] || 0) + 1;
              }
            }
          } catch {
            // ignore
          }
        }
      }
    }
  }

  // Peak daily tokens & streaks
  let peakDailyTokens = 0;
  const activeDates = Object.keys(dailyTokens)
    .filter((k) => dailyTokens[k] > 0)
    .sort();

  for (const k of activeDates) {
    if (dailyTokens[k] > peakDailyTokens) peakDailyTokens = dailyTokens[k];
  }

  let longestStreakDays = 0;
  let run = 0;
  let prevDay = null;
  for (const k of activeDates) {
    const dayNum = parseYmdUtcDay(k);
    if (prevDay !== null && dayNum === prevDay + 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreakDays) longestStreakDays = run;
    prevDay = dayNum;
  }

  let currentStreakDays = 0;
  if (activeDates.length > 0) {
    const todayNum = parseYmdUtcDay(formatLocalYmd(new Date()));
    const activeSet = new Set(activeDates.map(parseYmdUtcDay));
    let cursor = activeSet.has(todayNum) ? todayNum : activeSet.has(todayNum - 1) ? todayNum - 1 : null;
    while (cursor !== null && activeSet.has(cursor)) {
      currentStreakDays += 1;
      cursor -= 1;
    }
  }

  // Insights from desktop run telemetry
  const totalDesktopRuns = Number(telemetry.totalRuns || 0);
  const fastModeRuns = Number(telemetry.fastModeRuns || 0);
  const fastModePercent =
    totalDesktopRuns > 0 ? Math.round((fastModeRuns / totalDesktopRuns) * 100) : null;

  let topReasoningEffort = null;
  let topEffortCount = 0;
  const effCounts = telemetry.effortCounts || {};
  for (const [eff, cnt] of Object.entries(effCounts)) {
    if (Number(cnt) > topEffortCount) {
      topEffortCount = Number(cnt);
      topReasoningEffort = eff;
    }
  }

  const topPlugins = Object.entries(pluginCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    totalTokens,
    peakDailyTokens,
    longestTaskSeconds,
    longestStreakDays,
    currentStreakDays,
    dailyTokens,
    fastModePercent,
    topReasoningEffort,
    discoveredSkillsCount: discoveredSkills.size,
    usedSkillsCount: usedSkills.size,
    topPlugins,
    totalSessions,
    totalTurns: Math.max(totalTurns, totalDesktopRuns),
  };
}

function readLocalAgents() {
  const items = [];
  const bundledRoot = path.join(GROK_DIR, "bundled");
  const agentsDir = path.join(bundledRoot, "agents");
  if (fs.existsSync(agentsDir)) {
    try {
      for (const f of fs.readdirSync(agentsDir)) {
        if (!f.endsWith(".md")) continue;
        const fp = path.join(agentsDir, f);
        const raw = fs.readFileSync(fp, "utf8");
        const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
        const fm = fmMatch ? fmMatch[1] : "";
        const nameMatch = fm.match(/^name:\s*(.+)$/m);
        const permMatch = fm.match(/^permission_mode:\s*(.+)$/m);
        let desc = "";
        const blockDesc = fm.match(/^description:\s*>\s*\r?\n((?:[ \t]+.+\r?\n?)+)/m);
        if (blockDesc) {
          desc = blockDesc[1].replace(/^[ \t]+/gm, "").replace(/\r?\n/g, " ").trim();
        } else {
          const singleDesc = fm.match(/^description:\s*(.+)$/m);
          if (singleDesc) desc = singleDesc[1].replace(/^["']|["']$/g, "").trim();
        }
        const id = path.basename(f, ".md");
        items.push({
          id: `agent:${id}`,
          name: nameMatch ? nameMatch[1].trim() : id,
          kind: "agent",
          description: desc,
          filePath: fp,
          permissionMode: permMatch ? permMatch[1].trim() : undefined,
        });
      }
    } catch {
      // ignore unreadable bundled agents
    }
  }

  for (const kind of ["role", "persona"]) {
    const dir = path.join(bundledRoot, `${kind}s`);
    if (!fs.existsSync(dir)) continue;
    try {
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith(".toml")) continue;
        const fp = path.join(dir, f);
        const raw = fs.readFileSync(fp, "utf8");
        const descMatch = raw.match(/description\s*=\s*"([^"]*)"/);
        const effortMatch = raw.match(/reasoning_effort\s*=\s*"([^"]*)"/);
        const id = path.basename(f, ".toml");
        items.push({
          id: `${kind}:${id}`,
          name: id,
          kind,
          description: descMatch ? descMatch[1].trim() : "",
          filePath: fp,
          reasoningEffort: effortMatch ? effortMatch[1].trim() : undefined,
        });
      }
    } catch {
      // ignore
    }
  }
  return items;
}

function readCachedModels() {
  const store = providerService.readProvidersStore();
  const activeId = store.activeProviderId || "builtin-xai";

  // Strictly scope composer model list to the single currently connected/active provider (Image 2)
  if (activeId !== "builtin-xai") {
    const activeCustomModels = providerService.buildCustomModelOptions(store, true);
    if (activeCustomModels.length > 0) {
      return activeCustomModels;
    }
  }

  let builtInModels = [];
  try {
    const p = path.join(GROK_DIR, "models_cache.json");
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      const modelsMap = parsed?.models || {};
      builtInModels = Object.values(modelsMap)
        .map((entry) => entry?.info || entry)
        .filter((m) => m && m.id && !m.hidden)
        .map((m) => ({
          modelId: m.id,
          name: m.name || m.id,
          description: m.description || "",
          contextWindow: m.context_window || null,
          supportsReasoningEffort: Boolean(m.supports_reasoning_effort),
          defaultReasoningEffort: m.reasoning_effort || (m.supports_reasoning_effort ? "high" : undefined),
          reasoningEfforts: Array.isArray(m.reasoning_efforts) ? m.reasoning_efforts : [],
          baseUrl: m.base_url || "",
          providerId: "builtin-xai",
          providerName: "S.T.A.R.K. 内置提供商",
        }));
    }
  } catch {
    builtInModels = [];
  }

  return builtInModels;
}

function scopeSessionResponseToActiveProvider(res) {
  if (!res || typeof res !== "object") return res;
  const store = providerService.readProvidersStore();
  const activeId = store.activeProviderId || "builtin-xai";
  if (activeId === "builtin-xai") return res;

  const activeModels = providerService.buildCustomModelOptions(store, true);
  if (!activeModels || activeModels.length === 0) return res;

  const allowedIds = new Set(activeModels.map((m) => m.modelId));
  const incomingAvail = Array.isArray(res?.models?.availableModels)
    ? res.models.availableModels
    : [];
  const incomingById = new Map(incomingAvail.map((m) => [m.modelId, m]));

  const scopedAvailable = activeModels.map((m) => {
    const match = incomingById.get(m.modelId);
    return {
      modelId: m.modelId,
      name: m.name || match?.name || m.modelId,
      description: m.description || match?.description || "",
      providerId: m.providerId,
      providerName: m.providerName,
      _meta: {
        ...(match?._meta || {}),
        totalContextTokens: match?._meta?.totalContextTokens || m.contextWindow,
        supportsReasoningEffort: match ? !!match._meta?.supportsReasoningEffort : m.supportsReasoningEffort,
        reasoningEfforts: match ? match._meta?.reasoningEfforts || [] : m.reasoningEfforts,
        reasoningEffort: match ? match._meta?.reasoningEffort : m.defaultReasoningEffort,
      },
    };
  });

  const currentModelId = allowedIds.has(res?.models?.currentModelId)
    ? res.models.currentModelId
    : activeModels[0].modelId;

  return {
    ...res,
    models: {
      ...(res.models || {}),
      availableModels: scopedAvailable,
      currentModelId,
    },
  };
}

function runDoctorJson() {
  return new Promise((resolve) => {
    const env = detectSystemProxyEnv();
    execFile(
      bridge.binaryPath,
      ["doctor", "--json"],
      { cwd: REPO_ROOT, env, timeout: 15000, maxBuffer: 5 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (stdout && stdout.trim().startsWith("{")) {
          try {
            return resolve(JSON.parse(stdout));
          } catch {
            // fall through
          }
        }
        resolve({ error: (stderr || err?.message || "doctor unavailable").trim() });
      }
    );
  });
}

function deleteSessionCli(sessionId) {
  return new Promise((resolve, reject) => {
    const env = detectSystemProxyEnv();
    execFile(
      bridge.binaryPath,
      ["sessions", "delete", sessionId, "--yes"],
      { cwd: REPO_ROOT, env, timeout: 10000 },
      (err) => {
        if (err) {
          // Try without --yes flag if CLI variant doesn't accept it
          execFile(
            bridge.binaryPath,
            ["sessions", "delete", sessionId],
            { cwd: REPO_ROOT, env, timeout: 10000 },
            (err2) => {
              if (err2) return resolve({ ok: false, error: err2.message });
              resolve({ ok: true });
            }
          );
          return;
        }
        resolve({ ok: true });
      }
    );
  });
}

function setupMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac
      ? [
          {
            label: "S.T.A.R.K.",
            submenu: [
              { role: "about", label: "关于 S.T.A.R.K." },
              { label: "关于与更新…", click: engineUpdates.open },
              { type: "separator" },
              {
                label: "新建窗口",
                accelerator: "CmdOrCtrl+Shift+N",
                click: () => createWindow(),
              },
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit", label: "退出 S.T.A.R.K." },
            ],
          },
        ]
      : []),
    {
      label: "编辑",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "视图",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "窗口",
      submenu: [{ role: "minimize" }, { role: "zoom" }, { role: "close" }],
    },
    ...(!isMac ? [{ label: "帮助", submenu: [{ label: "关于与更新…", click: engineUpdates.open }] }] : []),
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const BUILTIN_DOCK_SERIES = ["si", "crest", "s-star", "wordmark"];

function normalizeDockTone(tone) {
  return tone === "light" || tone === "highlight" ? tone : "dark";
}

function resolveBuiltinDockIconPath(series = "si", tone = "dark") {
  const iconSeries = BUILTIN_DOCK_SERIES.includes(series) ? series : "si";
  const safeTone = normalizeDockTone(tone);
  const candidate = path.join(DESKTOP_ROOT, "assets", "logos", `dock-${iconSeries}-${safeTone}.png`);
  if (fs.existsSync(candidate)) return candidate;
  return path.join(DESKTOP_ROOT, "assets", "stark-dock-icon.png");
}

function resolveDockIconPath(series = "si", variant = "auto", effTheme = "light") {
  const tone = variant === "highlight" ? "highlight" : effTheme === "dark" ? "dark" : "dark";
  return resolveBuiltinDockIconPath(series, tone);
}

function resolveActiveDockIconPath(state) {
  const st = state || readDesktopState();
  const activeId = typeof st.dockIconId === "string" && st.dockIconId ? st.dockIconId : "";
  const tone = normalizeDockTone(st.dockIconTone);

  if (activeId.startsWith("custom-")) {
    const list = Array.isArray(st.customDockIcons) ? st.customDockIcons : [];
    const entry = list.find((item) => item && item.id === activeId);
    if (entry && entry.fileName) {
      const customPath = path.join(DOCK_ICONS_DIR, path.basename(entry.fileName));
      if (fs.existsSync(customPath)) return customPath;
    }
  }

  if (activeId.startsWith("builtin:")) {
    const series = activeId.slice("builtin:".length);
    return resolveBuiltinDockIconPath(series, tone);
  }

  // Backward-compatible fallback for older states without dockIconId
  const fallbackSeries = st.logoSeries || "si";
  const fallbackTone = st.logoVariant === "highlight" ? "highlight" : tone;
  return resolveBuiltinDockIconPath(fallbackSeries, fallbackTone);
}

function applyDockIconFromState(state) {
  try {
    const iconPath = resolveActiveDockIconPath(state);
    if (!iconPath || !fs.existsSync(iconPath)) return false;
    const img = nativeImage.createFromPath(iconPath);
    if (img.isEmpty()) return false;
    if (process.platform === "darwin" && app.dock) {
      app.dock.setIcon(img);
    } else {
      for (const w of windows) {
        if (!w.isDestroyed() && typeof w.setIcon === "function") {
          w.setIcon(img);
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

function readDockThumbDataUrl(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const img = nativeImage.createFromPath(filePath);
    if (img.isEmpty()) return null;
    return img.resize({ width: 144, height: 144, quality: "best" }).toDataURL();
  } catch {
    return null;
  }
}

function resolveFreediveDockIconPath(state) {
  const st = state || readDesktopState();
  const sd = st.skydive || {};
  const activeId = typeof sd.dockIconId === "string" && sd.dockIconId ? sd.dockIconId : "builtin:freedive";
  if (activeId.startsWith("custom-")) {
    const list = Array.isArray(sd.customDockIcons) ? sd.customDockIcons : [];
    const entry = list.find((item) => item && item.id === activeId);
    if (entry && entry.fileName) {
      const customPath = path.join(FREEDIVE_DOCK_ICONS_DIR, path.basename(entry.fileName));
      if (fs.existsSync(customPath)) return customPath;
    }
  }
  return path.join(DESKTOP_ROOT, "assets", "freedive-dock-icon.png");
}

function buildFreediveDockIconsPayload(state) {
  const st = state || readDesktopState();
  const sd = st.skydive || {};
  const defaultPath = path.join(DESKTOP_ROOT, "assets", "freedive-dock-icon.png");
  const savedCustoms = Array.isArray(sd.customDockIcons) ? sd.customDockIcons : [];
  const customs = [];
  for (const item of savedCustoms) {
    if (!item || !item.id || !item.fileName) continue;
    const fullPath = path.join(FREEDIVE_DOCK_ICONS_DIR, path.basename(item.fileName));
    if (!fs.existsSync(fullPath)) continue;
    const thumbDataUrl = readDockThumbDataUrl(fullPath);
    if (!thumbDataUrl) continue;
    customs.push({
      id: item.id,
      name: item.name || "Custom Icon",
      fileName: item.fileName,
      createdAt: item.createdAt || Date.now(),
      thumbDataUrl,
    });
  }
  const activeId =
    typeof sd.dockIconId === "string" &&
    (sd.dockIconId === "builtin:freedive" || customs.some((c) => c.id === sd.dockIconId))
      ? sd.dockIconId
      : "builtin:freedive";
  return {
    dockIconId: activeId,
    defaultThumbDataUrl: readDockThumbDataUrl(defaultPath),
    customs,
  };
}

function buildDockIconsListPayload(state, toneOverride) {
  const st = state || readDesktopState();
  const tone = normalizeDockTone(toneOverride || st.dockIconTone);
  const builtins = BUILTIN_DOCK_SERIES.map((series) => {
    const iconPath = resolveBuiltinDockIconPath(series, tone);
    return {
      id: `builtin:${series}`,
      series,
      thumbDataUrl: readDockThumbDataUrl(iconPath),
    };
  });

  const savedCustoms = Array.isArray(st.customDockIcons) ? st.customDockIcons : [];
  const customs = [];
  for (const item of savedCustoms) {
    if (!item || !item.id || !item.fileName) continue;
    const fullPath = path.join(DOCK_ICONS_DIR, path.basename(item.fileName));
    if (!fs.existsSync(fullPath)) continue;
    const thumbDataUrl = readDockThumbDataUrl(fullPath);
    if (!thumbDataUrl) continue;
    customs.push({
      id: item.id,
      name: item.name || "Custom Icon",
      fileName: path.basename(item.fileName),
      createdAt: item.createdAt || 0,
      thumbDataUrl,
    });
  }

  let activeId = typeof st.dockIconId === "string" && st.dockIconId ? st.dockIconId : "builtin:si";
  if (activeId.startsWith("custom-") && !customs.some((c) => c.id === activeId)) {
    activeId = "builtin:si";
  }

  return {
    dockIconId: activeId,
    dockIconTone: normalizeDockTone(st.dockIconTone),
    builtins,
    customs,
  };
}

const WELCOME_LOGO_MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
};

const WELCOME_LOGO_EXT_BY_MIME = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/svg+xml": ".svg",
  "image/avif": ".avif",
  "image/bmp": ".bmp",
  "image/x-icon": ".ico",
  "image/vnd.microsoft.icon": ".ico",
};

function padTightSvgLogoBuffer(buf) {
  try {
    let svg = buf.toString("utf8");
    const vbMatch = svg.match(/viewBox\s*=\s*["']\s*(-?[\d.]+)\s+(-?[\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i);
    const circleMatch = svg.match(/<circle\b[^>]*\bcx\s*=\s*["']([\d.]+)["'][^>]*\bcy\s*=\s*["']([\d.]+)["'][^>]*\br\s*=\s*["']([\d.]+)["']/i);
    if (!vbMatch || !circleMatch) return buf;
    const vx = Number(vbMatch[1]);
    const vy = Number(vbMatch[2]);
    const vw = Number(vbMatch[3]);
    const vh = Number(vbMatch[4]);
    const cx = Number(circleMatch[1]);
    const cy = Number(circleMatch[2]);
    const r = Number(circleMatch[3]);
    if (![vx, vy, vw, vh, cx, cy, r].every(Number.isFinite) || r <= 0) return buf;
    const pad = Math.round(Math.max(vw, vh) * 0.055);
    const needsPad =
      cx - r - vx < pad * 0.6 ||
      cy - r - vy < pad * 0.6 ||
      vx + vw - (cx + r) < pad * 0.6 ||
      vy + vh - (cy + r) < pad * 0.6;
    if (!needsPad) return buf;
    const half = Math.ceil(r + pad);
    const nx = Math.round(cx - half);
    const ny = Math.round(cy - half);
    const side = half * 2;
    svg = svg.replace(
      /<svg\b([^>]*)>/i,
      (full) =>
        full
          .replace(/viewBox\s*=\s*["'][^"']*["']/i, `viewBox="${nx} ${ny} ${side} ${side}"`)
          .replace(/\bwidth\s*=\s*["'][^"']*["']/i, `width="${side}"`)
          .replace(/\bheight\s*=\s*["'][^"']*["']/i, `height="${side}"`)
    );
    svg = svg.replace(/<filter\b((?:(?!\bx=)[^>])*)>/gi, '<filter$1 x="-20%" y="-20%" width="140%" height="140%">');
    return Buffer.from(svg, "utf8");
  } catch {
    return buf;
  }
}

function readWelcomeLogoBuffer(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  const mime = WELCOME_LOGO_MIME_BY_EXT[ext] || "image/png";
  let buf = fs.readFileSync(filePath);
  if (!buf.length || buf.length > 16 * 1024 * 1024) return null;
  if (ext === ".svg") buf = padTightSvgLogoBuffer(buf);
  return { buf, mime };
}

function readWelcomeLogoDataUrl(filePath) {
  try {
    const res = readWelcomeLogoBuffer(filePath);
    if (!res) return null;
    return `data:${res.mime};base64,${res.buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function buildWelcomeLogosPayload(state) {
  const st = state || readDesktopState();
  const saved = Array.isArray(st.customWelcomeLogos) ? st.customWelcomeLogos : [];
  const customs = [];
  for (const item of saved) {
    if (!item || !item.id || !item.fileName) continue;
    const safeFile = path.basename(item.fileName);
    const fullPath = path.join(WELCOME_LOGOS_DIR, safeFile);
    const dataUrl = readWelcomeLogoDataUrl(fullPath);
    if (!dataUrl) continue;
    customs.push({
      id: item.id,
      name: item.name || "Custom Logo",
      fileName: safeFile,
      createdAt: item.createdAt || 0,
      dataUrl,
    });
  }
  const activeId =
    typeof st.welcomeLogoId === "string" &&
    st.welcomeLogoId &&
    customs.some((c) => c.id === st.welcomeLogoId)
      ? st.welcomeLogoId
      : null;

  return {
    welcomeLogoId: activeId,
    customs,
  };
}

function readActiveWelcomeLogoFile(state) {
  const st = state || readDesktopState();
  const activeId = typeof st.welcomeLogoId === "string" && st.welcomeLogoId ? st.welcomeLogoId : null;
  if (!activeId) return null;
  const saved = Array.isArray(st.customWelcomeLogos) ? st.customWelcomeLogos : [];
  const item = saved.find((c) => c && c.id === activeId && c.fileName);
  if (!item) return null;
  const safeFile = path.basename(item.fileName);
  const fullPath = path.join(WELCOME_LOGOS_DIR, safeFile);
  if (!fs.existsSync(fullPath)) return null;
  const loaded = readWelcomeLogoBuffer(fullPath);
  if (!loaded) return null;
  return {
    id: item.id,
    fileName: safeFile,
    fullPath,
    mime: loaded.mime,
    buf: loaded.buf,
    version: `${item.id}-${item.createdAt || 0}-${safeFile}-pad1`,
  };
}

function buildMobileDesktopUiState(state) {
  const st = state || readDesktopState();
  const activeLogo = readActiveWelcomeLogoFile(st);
  let ptEnabled = true;
  let ptCfg = {};
  try {
    const plugins = pluginService.getAllPluginsWithState();
    const ptPlugin = Array.isArray(plugins) ? plugins.find((p) => p && p.id === "stark-powertools") : null;
    ptEnabled = ptPlugin ? Boolean(ptPlugin.enabled) : true;
    ptCfg = powertoolsService.readConfig() || {};
  } catch {
    ptEnabled = true;
    ptCfg = { progressOrb: true, defaultExpandThought: false };
  }
  return {
    theme: resolveEffectiveTheme(st.theme || "light"),
    themeMode: st.theme || "system",
    appLanguage: st.appLanguage || "auto",
    logoSeries: st.logoSeries || "si",
    logoVariant: st.logoVariant || "auto",
    welcomeLogoId: activeLogo ? activeLogo.id : null,
    welcomeLogoScale: st.welcomeLogoScale ?? 100,
    effortSlider: st.effortSlider || null,
    hasCustomWelcomeLogo: Boolean(activeLogo),
    customLogoVersion: activeLogo ? activeLogo.version : "",
    showThinkingOrb: Boolean(ptEnabled && ptCfg.progressOrb !== false),
    defaultExpandThought: Boolean(ptEnabled && ptCfg.defaultExpandThought),
    voiceEnabled: st.voice?.enabled !== false,
    voiceId: st.voice?.voiceId || "Juniper",
    voiceLang: st.voice?.language || "zh-CN",
    projects: Array.isArray(st.projects) && st.projects.length > 0 ? st.projects : [REPO_ROOT],
    pinnedProjects: Array.isArray(st.pinnedProjects) ? st.pinnedProjects : [],
  };
}

const registeredVoiceShortcuts = new Set();
let pausedMediaApps = [];

function syncGlobalVoiceShortcuts(voiceCfg) {
  for (const acc of registeredVoiceShortcuts) {
    try {
      globalShortcut.unregister(acc);
    } catch {
      // ignore
    }
  }
  registeredVoiceShortcuts.clear();
  if (!voiceCfg || typeof voiceCfg !== "object") return { ok: true, registered: [] };

  const entries = [
    { acc: voiceCfg.voiceChatShortcut, action: "voice-chat" },
    { acc: voiceCfg.globalDictationShortcut, action: "global-dictation" },
    { acc: voiceCfg.singlePressShortcut, action: "single-press" },
  ];
  const registered = [];
  const failed = [];
  for (const item of entries) {
    const clean = String(item.acc || "").trim();
    if (!clean) continue;
    try {
      const ok = globalShortcut.register(clean, () => {
        const win = Array.from(windows).find((w) => !w.isDestroyed());
        if (win) {
          if (win.isMinimized()) win.restore();
          win.show();
          win.focus();
        }
        broadcast("voice:shortcut-triggered", { action: item.action, shortcut: clean });
      });
      if (ok) {
        registeredVoiceShortcuts.add(clean);
        registered.push(clean);
      } else {
        failed.push(clean);
      }
    } catch {
      failed.push(clean);
    }
  }
  return { ok: failed.length === 0, registered, failed };
}

function readVoiceRecordings() {
  try {
    if (fs.existsSync(RECORDINGS_INDEX_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(RECORDINGS_INDEX_FILE, "utf8"));
      if (Array.isArray(parsed)) {
        return parsed.filter((item) => {
          if (!item || !item.id || !item.fileName) return false;
          return fs.existsSync(path.join(RECORDINGS_DIR, path.basename(item.fileName)));
        });
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function writeVoiceRecordings(items) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(RECORDINGS_INDEX_FILE, JSON.stringify(items || [], null, 2), "utf8");
  return items || [];
}

function runOsascript(script) {
  return new Promise((resolve) => {
    if (process.platform !== "darwin") return resolve("");
    execFile("osascript", ["-e", script], { timeout: 2500 }, (_err, stdout) => {
      resolve(String(stdout || "").trim());
    });
  });
}

function windowsCaption(theme) {
  return { height: 44, color: "#00000000", symbolColor: theme === "dark" ? "#ececef" : "#202124" };
}

function popupApplicationMenu(win) {
  if (!windows.has(win) || win.isDestroyed()) return;
  const scale = win.webContents.getZoomFactor();
  Menu.getApplicationMenu()?.popup({ window: win, x: Math.round(8 * scale), y: Math.round(42 * scale) });
}

function createWindow(queryParams = {}) {
  const state = readDesktopState();
  const effTheme = resolveEffectiveTheme(state.theme);
  const iconPath = resolveActiveDockIconPath(state);

  applyDockIconFromState(state);

  app.setAboutPanelOptions({
    applicationName: "S.T.A.R.K.",
    applicationVersion: DESKTOP_VERSION,
    copyright: `© ${new Date().getFullYear()} ${COMPANY_NAME}`,
    credits: "Powered by S.T.A.R.K. Agent Runtime",
  });

  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1020,
    minHeight: 660,
    title: "S.T.A.R.K.",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: effTheme === "dark" ? "#141416" : "#ffffff",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : process.platform === "win32" ? "hidden" : "default",
    titleBarOverlay: process.platform === "win32" ? windowsCaption(effTheme) : undefined,
    trafficLightPosition: process.platform === "darwin" ? { x: 16, y: 12 } : undefined,
    vibrancy:
      process.platform === "darwin" && state.appearance?.translucentSidebar !== false
        ? "sidebar"
        : undefined,
    visualEffectState: "active",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });

  windows.add(win);
  if (process.platform === "win32") {
    // Keep application-menu accelerators without reserving a second menu row.
    win.setMenuBarVisibility(false);
    win.webContents.on("before-input-event", (event, key) => {
      if (key.type === "keyDown" && key.key === "F10" && !key.shift && !key.control &&
          !key.alt && !key.meta && !key.isAutoRepeat && !key.isComposing) {
        event.preventDefault();
        popupApplicationMenu(win);
      }
    });
  }

  const search = new URLSearchParams(queryParams).toString();
  if (process.env.ELECTRON_DEV === "1") {
    win.loadURL(`http://localhost:5178${search ? `?${search}` : ""}`);
  } else {
    win.loadFile(path.join(DESKTOP_ROOT, "dist", "index.html"), {
      query: queryParams,
    });
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  win.on("closed", () => {
    windows.delete(win);
  });

  return win;
}

function registerIpc() {
  if (process.platform === "win32") {
    ipcMain.handle("window:application-menu", event => popupApplicationMenu(BrowserWindow.fromWebContents(event.sender)));
  }
  engineUpdates.register();
  ipcMain.handle("app:info", () => ({
    productName: "S.T.A.R.K.",
    version: DESKTOP_VERSION,
    companyName: COMPANY_NAME,
    defaultRepoRoot: REPO_ROOT,
    platform: process.platform,
    grokDir: GROK_DIR,
    starkDir: STATE_DIR,
  }));

  ipcMain.handle("app:doctor", () => runDoctorJson());
  ipcMain.handle("state:get", () => readDesktopState());
  ipcMain.handle("state:save", (_, patch) => {
    const prev = readDesktopState();
    const normalizedPatch = { ...(patch || {}) };
    if (normalizedPatch.personalization) {
      const mergedPers = personalizationService.normalizePersonalization(
        { ...(prev.personalization || {}), ...normalizedPatch.personalization },
        normalizedPatch.customInstructions ?? prev.customInstructions
      );
      normalizedPatch.personalization = mergedPers;
      if ("chatInstructions" in normalizedPatch.personalization) {
        normalizedPatch.customInstructions = mergedPers.chatInstructions;
      }
      if ("webSearch" in normalizedPatch.personalization) {
        normalizedPatch.agentConfig = {
          ...(prev.agentConfig || {}),
          ...(normalizedPatch.agentConfig || {}),
          webSearch: mergedPers.webSearch ? "live" : "disabled",
        };
      }
    } else if (typeof normalizedPatch.customInstructions === "string") {
      normalizedPatch.personalization = personalizationService.normalizePersonalization(
        { ...(prev.personalization || {}), chatInstructions: normalizedPatch.customInstructions },
        normalizedPatch.customInstructions
      );
    }
    if (normalizedPatch.agentConfig && "webSearch" in normalizedPatch.agentConfig && !patch?.personalization) {
      const wsEnabled = normalizedPatch.agentConfig.webSearch !== "disabled";
      normalizedPatch.personalization = personalizationService.normalizePersonalization(
        { ...(prev.personalization || {}), webSearch: wsEnabled },
        prev.customInstructions
      );
    }

    const next = writeDesktopState(normalizedPatch);

    if (
      patch?.personalization &&
      "localMemoryEnabled" in patch.personalization &&
      patch.personalization.localMemoryEnabled !== prev.personalization?.localMemoryEnabled
    ) {
      personalizationService.syncMemoryConfigToGrokToml(next.personalization.localMemoryEnabled);
    }

    if (patch && (patch.personalization || typeof patch.customInstructions === "string")) {
      // Refresh active ACP sessions' systemPromptOverride in the background
      for (const sid of loadedAcpSessions) {
        const cached = sessionContextCache.get(sid);
        reapplyStarkSystemPrompt(sid, cached?.cwd, cached?.rules).catch(() => {});
      }
    }

    if (patch && patch.companion && miniCompanionWin && !miniCompanionWin.isDestroyed()) {
      miniCompanionWin.webContents.send("companion:config-updated", next.companion);
    }
    return next;
  });
  ipcMain.handle("automations:list", () => readAutomations());
  ipcMain.handle("automations:save", (_, items) => writeAutomations(items));

  ipcMain.handle("window:set-theme", (_, theme) => {
    writeDesktopState({ theme });
    const eff = resolveEffectiveTheme(theme);
    const bg = eff === "dark" ? "#141416" : "#ffffff";
    for (const w of windows) {
      if (w.isDestroyed()) continue;
      w.setBackgroundColor(bg);
      if (process.platform === "win32") w.setTitleBarOverlay(windowsCaption(eff));
    }
    return { ok: true, effective: eff };
  });

  ipcMain.handle("window:set-vibrancy", (_, enabled) => {
    if (process.platform === "darwin") {
      for (const w of windows) {
        if (!w.isDestroyed() && typeof w.setVibrancy === "function") {
          w.setVibrancy(enabled ? "sidebar" : null);
        }
      }
    }
    return { ok: true };
  });

  // --- Voice & Dictation (Permissions, Global Shortcuts, Media Pause/Resume, Recordings) ---
  ipcMain.handle("voice:get-permissions", () => {
    if (process.platform !== "darwin") {
      return { microphone: "granted", screen: "granted", accessibility: true, platform: process.platform };
    }
    let microphone = "not-determined";
    let screen = "not-determined";
    let accessibility = false;
    try {
      microphone = systemPreferences.getMediaAccessStatus("microphone");
    } catch {}
    try {
      screen = systemPreferences.getMediaAccessStatus("screen");
    } catch {}
    try {
      accessibility = Boolean(systemPreferences.isTrustedAccessibilityClient(false));
    } catch {}
    return { microphone, screen, accessibility, platform: process.platform };
  });

  ipcMain.handle("voice:request-mic", async () => {
    if (process.platform !== "darwin") return { granted: true };
    try {
      const granted = await systemPreferences.askForMediaAccess("microphone");
      return { granted: Boolean(granted) };
    } catch {
      return { granted: false };
    }
  });

  ipcMain.handle("voice:open-permission-pane", async (_, kind) => {
    if (process.platform !== "darwin") return { ok: false };
    const map = {
      microphone: "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
      screen: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
      accessibility: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
    };
    const url = map[kind] || "x-apple.systempreferences:com.apple.preference.security?Privacy";
    await shell.openExternal(url).catch(() => {});
    return { ok: true };
  });

  ipcMain.handle("voice:sync-shortcuts", (_, voiceCfg) => syncGlobalVoiceShortcuts(voiceCfg));

  ipcMain.handle("voice:pause-media", async () => {
    if (process.platform !== "darwin") return { ok: true, paused: [] };
    const paused = [];
    for (const appName of ["Spotify", "Music"]) {
      const out = await runOsascript(
        `if application "${appName}" is running then\n  tell application "${appName}"\n    if player state is playing then\n      pause\n      return "paused"\n    end if\n  end tell\nend if`
      );
      if (out === "paused") paused.push(appName);
    }
    pausedMediaApps = paused;
    return { ok: true, paused };
  });

  ipcMain.handle("voice:resume-media", async () => {
    if (process.platform !== "darwin" || pausedMediaApps.length === 0) {
      return { ok: true, resumed: [] };
    }
    const toResume = [...pausedMediaApps];
    pausedMediaApps = [];
    for (const appName of toResume) {
      await runOsascript(
        `if application "${appName}" is running then\n  tell application "${appName}" to play\nend if`
      );
    }
    return { ok: true, resumed: toResume };
  });

  ipcMain.handle("voice:list-recordings", () => readVoiceRecordings());

  ipcMain.handle("voice:save-recording", (_, input = {}) => {
    try {
      const raw = String(input.audioDataUrl || "");
      const m = raw.match(/^data:audio\/[a-zA-Z0-9.+_-]+(?:;[^;,]+)*;base64,([A-Za-z0-9+/=\s]+)$/);
      if (!m) return { ok: false, error: "无效音频数据" };
      const buf = Buffer.from(m[1].replace(/\s+/g, ""), "base64");
      if (!buf.length || buf.length > 25 * 1024 * 1024) {
        return { ok: false, error: "音频文件过大或为空" };
      }
      fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
      const id = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const fileName = `${id}.webm`;
      fs.writeFileSync(path.join(RECORDINGS_DIR, fileName), buf);

      const entry = {
        id,
        createdAt: Date.now(),
        durationMs: Math.max(0, Number(input.durationMs) || 0),
        transcript: String(input.transcript || "").trim().slice(0, 4000),
        fileName,
      };
      const prev = readVoiceRecordings();
      const next = [entry, ...prev];
      // Trim older recordings beyond 30 entries and clean up disk
      while (next.length > 30) {
        const dropped = next.pop();
        if (dropped?.fileName) {
          const p = path.join(RECORDINGS_DIR, path.basename(dropped.fileName));
          if (fs.existsSync(p)) try { fs.unlinkSync(p); } catch {}
        }
      }
      writeVoiceRecordings(next);
      return { ok: true, recording: entry, recordings: next };
    } catch (e) {
      return { ok: false, error: e?.message || "保存录音失败" };
    }
  });

  ipcMain.handle("voice:read-recording-audio", (_, id) => {
    try {
      const list = readVoiceRecordings();
      const found = list.find((item) => item.id === id);
      if (!found?.fileName) return null;
      const fullPath = path.join(RECORDINGS_DIR, path.basename(found.fileName));
      if (!fs.existsSync(fullPath)) return null;
      const buf = fs.readFileSync(fullPath);
      return `data:audio/webm;base64,${buf.toString("base64")}`;
    } catch {
      return null;
    }
  });

  ipcMain.handle("voice:delete-recording", (_, id) => {
    try {
      const prev = readVoiceRecordings();
      const target = prev.find((item) => item.id === id);
      if (target?.fileName) {
        const fullPath = path.join(RECORDINGS_DIR, path.basename(target.fileName));
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      }
      const next = prev.filter((item) => item.id !== id);
      writeVoiceRecordings(next);
      return { ok: true, recordings: next };
    } catch (e) {
      return { ok: false, error: e?.message || "删除录音失败" };
    }
  });

  // --- Native Desktop Notifications & macOS Notification Sounds (Codex 1:1) ---
  const activeDesktopNotifications = new Set();
  const PREFERRED_SOUND_ORDER = [
    "Glass",
    "Ping",
    "Pop",
    "Tink",
    "Hero",
    "Purr",
    "Submarine",
    "Blow",
    "Bottle",
    "Frog",
    "Funk",
    "Morse",
    "Sosumi",
    "Basso",
  ];

  function listSystemNotificationSounds() {
    if (process.platform !== "darwin") return [];
    try {
      const dir = "/System/Library/Sounds";
      if (!fs.existsSync(dir)) return PREFERRED_SOUND_ORDER;
      const found = fs
        .readdirSync(dir)
        .filter((f) => /\.(aiff|caf|wav)$/i.test(f))
        .map((f) => f.replace(/\.(aiff|caf|wav)$/i, ""));
      const uniq = Array.from(new Set(found));
      uniq.sort((a, b) => {
        const ia = PREFERRED_SOUND_ORDER.indexOf(a);
        const ib = PREFERRED_SOUND_ORDER.indexOf(b);
        if (ia >= 0 && ib >= 0) return ia - ib;
        if (ia >= 0) return -1;
        if (ib >= 0) return 1;
        return a.localeCompare(b);
      });
      return uniq;
    } catch {
      return PREFERRED_SOUND_ORDER;
    }
  }

  function playNotificationSound(soundId) {
    if (!soundId || soundId === "none") return { ok: true, played: false };
    if (process.platform !== "darwin") {
      try {
        shell.beep();
      } catch {}
      return { ok: true, played: true };
    }
    const targetName = soundId === "default" ? "Glass" : path.basename(String(soundId));
    if (!/^[A-Za-z0-9 _-]+$/.test(targetName)) {
      return { ok: false, played: false };
    }
    const dir = "/System/Library/Sounds";
    const candidates = [`${targetName}.aiff`, `${targetName}.caf`, `${targetName}.wav`];
    let soundPath = null;
    for (const c of candidates) {
      const p = path.join(dir, c);
      if (fs.existsSync(p)) {
        soundPath = p;
        break;
      }
    }
    if (!soundPath) {
      try {
        shell.beep();
      } catch {}
      return { ok: true, played: true, fallback: true };
    }
    execFile("/usr/bin/afplay", [soundPath], { timeout: 6000 }, () => {});
    return { ok: true, played: true, sound: targetName };
  }

  function isAnyWindowFocused() {
    if (process.platform === "darwin" && typeof app.isHidden === "function" && app.isHidden()) {
      return false;
    }
    for (const w of windows) {
      if (w && !w.isDestroyed() && w.isVisible() && !w.isMinimized() && w.isFocused()) {
        return true;
      }
    }
    return false;
  }

  function focusPrimaryWindow() {
    const win = Array.from(windows).find((w) => w && !w.isDestroyed());
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      if (process.platform === "darwin") {
        app.focus({ steal: true });
      }
    } else {
      createWindow();
    }
  }

  ipcMain.handle("notifications:list-sounds", () => listSystemNotificationSounds());

  ipcMain.handle("notifications:preview-sound", (_, soundId) => playNotificationSound(soundId));

  ipcMain.handle("notifications:notify", (_, payload = {}) => {
    try {
      const st = readDesktopState();
      const cfg = {
        turnComplete: "unfocused",
        permission: true,
        question: true,
        friday: true,
        sound: "default",
        ...(st.notifications || {}),
      };

      const category = String(payload.category || "turn_complete");
      const focused = isAnyWindowFocused();
      const backgroundThread = Boolean(payload.backgroundThread);
      const force = Boolean(payload.force);

      let showBanner = false;
      let playAudioOnly = false;

      if (category === "turn_complete") {
        if (force) {
          showBanner = true;
        } else if (cfg.turnComplete === "always") {
          showBanner = true;
        } else if (cfg.turnComplete === "unfocused") {
          showBanner = !focused;
        } else {
          return { ok: true, sent: false, reason: "disabled" };
        }
      } else if (category === "permission") {
        if (!force && !cfg.permission) return { ok: true, sent: false, reason: "disabled" };
        showBanner = force || !focused || backgroundThread;
        playAudioOnly = !showBanner;
      } else if (category === "question") {
        if (!force && !cfg.question) return { ok: true, sent: false, reason: "disabled" };
        showBanner = force || !focused || backgroundThread;
        playAudioOnly = !showBanner;
      } else if (category === "friday") {
        if (!force && !cfg.friday) return { ok: true, sent: false, reason: "disabled" };
        showBanner = force || !focused || backgroundThread;
        playAudioOnly = !showBanner;
      } else {
        showBanner = force || !focused;
      }

      if (!showBanner && !playAudioOnly) {
        return { ok: true, sent: false, reason: "focused" };
      }

      const soundId = typeof cfg.sound === "string" ? cfg.sound : "default";
      const isSilent = soundId === "none";
      const useCustomSound = !isSilent && soundId !== "default";

      if (playAudioOnly) {
        if (!isSilent) playNotificationSound(soundId);
        return { ok: true, sent: false, playedSound: !isSilent, reason: "focused_sound_only" };
      }

      if (!Notification.isSupported()) {
        if (!isSilent) playNotificationSound(soundId);
        return { ok: false, sent: false, error: "notifications_unsupported" };
      }

      const notif = new Notification({
        title: String(payload.title || "S.T.A.R.K."),
        subtitle: payload.subtitle ? String(payload.subtitle) : undefined,
        body: String(payload.body || ""),
        silent: isSilent || useCustomSound,
      });

      activeDesktopNotifications.add(notif);
      notif.on("click", () => {
        activeDesktopNotifications.delete(notif);
        focusPrimaryWindow();
        broadcast("notifications:clicked", {
          category,
          sessionId: payload.sessionId || null,
          appMode: payload.appMode || null,
          botScope: payload.botScope || null,
          botId: payload.botId || null,
        });
      });
      notif.on("close", () => {
        activeDesktopNotifications.delete(notif);
      });
      notif.show();

      if (useCustomSound) {
        playNotificationSound(soundId);
      }

      if (
        !focused &&
        process.platform === "darwin" &&
        app.dock &&
        (category === "permission" || category === "question" || category === "friday")
      ) {
        try {
          app.dock.bounce("informational");
        } catch {}
      }

      return { ok: true, sent: true };
    } catch (e) {
      return { ok: false, sent: false, error: e?.message || "通知发送失败" };
    }
  });

  ipcMain.handle("window:set-dock-logo", (_, series, variant, effTheme) => {
    try {
      const iconPath = resolveDockIconPath(series, variant, effTheme);
      if (process.platform === "darwin" && fs.existsSync(iconPath)) {
        app.dock.setIcon(nativeImage.createFromPath(iconPath));
      }
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle("dock-icons:list", (_, toneOverride) => {
    const st = readDesktopState();
    return buildDockIconsListPayload(st, toneOverride);
  });

  ipcMain.handle("dock-icons:pick-file", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openFile"],
      title: "选择程序坞图标图片",
      filters: [
        {
          name: "图标与图片",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg", "bmp", "ico", "icns", "tif", "tiff"],
        },
      ],
    });
    if (res.canceled || !res.filePaths.length) return null;
    const srcPath = res.filePaths[0];
    try {
      const stat = fs.statSync(srcPath);
      if (stat.size > 16 * 1024 * 1024) {
        return { error: "图片文件超过 16 MB 上限" };
      }
      const ext = path.extname(srcPath).toLowerCase();
      const baseName = path.basename(srcPath, ext) || "Custom Icon";

      if (ext === ".icns" || ext === ".tif" || ext === ".tiff") {
        const img = nativeImage.createFromPath(srcPath);
        if (img.isEmpty()) return { error: "无法解析该图标文件" };
        const pngBuf = img.toPNG();
        return {
          name: baseName,
          filePath: srcPath,
          dataUrl: `data:image/png;base64,${pngBuf.toString("base64")}`,
        };
      }

      const mimeMap = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".svg": "image/svg+xml",
        ".bmp": "image/bmp",
        ".ico": "image/x-icon",
      };
      const mime = mimeMap[ext] || "image/png";
      const buf = fs.readFileSync(srcPath);
      return {
        name: baseName,
        filePath: srcPath,
        dataUrl: `data:${mime};base64,${buf.toString("base64")}`,
      };
    } catch (e) {
      return { error: e?.message || "读取图片失败" };
    }
  });

  ipcMain.handle("dock-icons:save-custom", (_, input = {}) => {
    try {
      const rawDataUrl = String(input.pngDataUrl || "");
      const m = rawDataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return { ok: false, error: "无效的 PNG 图像数据" };
      const buf = Buffer.from(m[1], "base64");
      if (buf.length < 32 || buf.length > 16 * 1024 * 1024) {
        return { ok: false, error: "图像大小无效" };
      }
      if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
        return { ok: false, error: "非标准 PNG 文件头" };
      }
      fs.mkdirSync(DOCK_ICONS_DIR, { recursive: true });
      const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const fileName = `${id}.png`;
      const destPath = path.join(DOCK_ICONS_DIR, fileName);
      fs.writeFileSync(destPath, buf);

      const safeName = String(input.name || "Custom Icon").trim().slice(0, 60) || "Custom Icon";
      const iconEntry = {
        id,
        name: safeName,
        fileName,
        createdAt: Date.now(),
      };
      const prev = readDesktopState();
      const prevCustoms = Array.isArray(prev.customDockIcons) ? prev.customDockIcons : [];
      const nextState = writeDesktopState({
        dockIconId: id,
        customDockIcons: [iconEntry, ...prevCustoms],
      });
      applyDockIconFromState(nextState);
      return {
        ok: true,
        icon: iconEntry,
        state: nextState,
        payload: buildDockIconsListPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "保存程序坞图标失败" };
    }
  });

  ipcMain.handle("dock-icons:apply", (_, input = {}) => {
    try {
      const patch = {};
      if (typeof input.dockIconId === "string" && input.dockIconId) {
        patch.dockIconId = input.dockIconId;
      }
      if (input.dockIconTone === "dark" || input.dockIconTone === "light" || input.dockIconTone === "highlight") {
        patch.dockIconTone = input.dockIconTone;
      }
      const nextState = writeDesktopState(patch);
      applyDockIconFromState(nextState);
      return {
        ok: true,
        state: nextState,
        payload: buildDockIconsListPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "切换程序坞图标失败" };
    }
  });

  ipcMain.handle("dock-icons:delete-custom", (_, id) => {
    try {
      const prev = readDesktopState();
      const prevCustoms = Array.isArray(prev.customDockIcons) ? prev.customDockIcons : [];
      const target = prevCustoms.find((item) => item && item.id === id);
      if (target && target.fileName) {
        const fullPath = path.join(DOCK_ICONS_DIR, path.basename(target.fileName));
        if (fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
        }
      }
      const nextCustoms = prevCustoms.filter((item) => item && item.id !== id);
      const nextDockIconId = prev.dockIconId === id ? "builtin:si" : prev.dockIconId;
      const nextState = writeDesktopState({
        dockIconId: nextDockIconId,
        customDockIcons: nextCustoms,
      });
      applyDockIconFromState(nextState);
      return {
        ok: true,
        state: nextState,
        payload: buildDockIconsListPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "删除自定义图标失败" };
    }
  });

  ipcMain.handle("welcome-logos:list", () => {
    const st = readDesktopState();
    return buildWelcomeLogosPayload(st);
  });

  ipcMain.handle("welcome-logos:pick-file", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openFile"],
      title: "选择新聊天页 Logo 图片",
      filters: [
        {
          name: "图标与图片",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg", "avif", "bmp", "ico", "icns", "tif", "tiff"],
        },
      ],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    const srcPath = res.filePaths[0];
    try {
      const stat = fs.statSync(srcPath);
      if (stat.size > 16 * 1024 * 1024) {
        return { ok: false, error: "图片文件超过 16 MB 上限" };
      }
      const origExt = path.extname(srcPath).toLowerCase();
      const baseName = (path.basename(srcPath, origExt) || "Custom Logo").trim().slice(0, 60) || "Custom Logo";

      let outExt = WELCOME_LOGO_MIME_BY_EXT[origExt] ? origExt : ".png";
      let outBuf;
      if (origExt === ".icns" || origExt === ".tif" || origExt === ".tiff") {
        const img = nativeImage.createFromPath(srcPath);
        if (img.isEmpty()) return { ok: false, error: "无法解析该图片文件" };
        outBuf = img.toPNG();
        outExt = ".png";
      } else {
        outBuf = fs.readFileSync(srcPath);
      }

      if (!outBuf || outBuf.length === 0) {
        return { ok: false, error: "图片文件内容为空" };
      }

      fs.mkdirSync(WELCOME_LOGOS_DIR, { recursive: true });
      const id = `welcome-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const fileName = `${id}${outExt}`;
      fs.writeFileSync(path.join(WELCOME_LOGOS_DIR, fileName), outBuf);

      const entry = { id, name: baseName, fileName, createdAt: Date.now() };
      const prev = readDesktopState();
      const prevList = Array.isArray(prev.customWelcomeLogos) ? prev.customWelcomeLogos : [];
      const nextState = writeDesktopState({
        welcomeLogoId: id,
        customWelcomeLogos: [entry, ...prevList],
      });
      return {
        ok: true,
        icon: entry,
        state: nextState,
        payload: buildWelcomeLogosPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "上传新聊天 Logo 失败" };
    }
  });

  ipcMain.handle("welcome-logos:save-data", (_, input = {}) => {
    try {
      const rawDataUrl = String(input.dataUrl || "");
      const m = rawDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!m) return { ok: false, error: "无效的图片数据格式" };
      const mime = m[1].toLowerCase();
      const outExt = WELCOME_LOGO_EXT_BY_MIME[mime];
      if (!outExt) return { ok: false, error: `不支持的图片类型：${mime}` };

      const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
      if (!buf.length || buf.length > 16 * 1024 * 1024) {
        return { ok: false, error: "图片大小超出限制" };
      }

      fs.mkdirSync(WELCOME_LOGOS_DIR, { recursive: true });
      const id = `welcome-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const fileName = `${id}${outExt}`;
      fs.writeFileSync(path.join(WELCOME_LOGOS_DIR, fileName), buf);

      const safeName = String(input.name || "Custom Logo").trim().slice(0, 60) || "Custom Logo";
      const entry = { id, name: safeName, fileName, createdAt: Date.now() };
      const prev = readDesktopState();
      const prevList = Array.isArray(prev.customWelcomeLogos) ? prev.customWelcomeLogos : [];
      const nextState = writeDesktopState({
        welcomeLogoId: id,
        customWelcomeLogos: [entry, ...prevList],
      });
      return {
        ok: true,
        icon: entry,
        state: nextState,
        payload: buildWelcomeLogosPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "保存新聊天 Logo 失败" };
    }
  });

  ipcMain.handle("welcome-logos:apply", (_, input = {}) => {
    try {
      const patch = {};
      if ("welcomeLogoId" in input) {
        patch.welcomeLogoId = typeof input.welcomeLogoId === "string" && input.welcomeLogoId ? input.welcomeLogoId : null;
      }
      if (typeof input.logoSeries === "string" && input.logoSeries) {
        patch.logoSeries = input.logoSeries;
      }
      const nextState = writeDesktopState(patch);
      return {
        ok: true,
        state: nextState,
        payload: buildWelcomeLogosPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "切换新聊天 Logo 失败" };
    }
  });

  ipcMain.handle("welcome-logos:delete-custom", (_, id) => {
    try {
      const prev = readDesktopState();
      const prevList = Array.isArray(prev.customWelcomeLogos) ? prev.customWelcomeLogos : [];
      const target = prevList.find((item) => item && item.id === id);
      if (target && target.fileName) {
        const fullPath = path.join(WELCOME_LOGOS_DIR, path.basename(target.fileName));
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      }
      const nextList = prevList.filter((item) => item && item.id !== id);
      const nextActiveId = prev.welcomeLogoId === id ? null : prev.welcomeLogoId;
      const nextState = writeDesktopState({
        welcomeLogoId: nextActiveId,
        customWelcomeLogos: nextList,
      });
      return {
        ok: true,
        state: nextState,
        payload: buildWelcomeLogosPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "删除自定义 Logo 失败" };
    }
  });

  ipcMain.handle("window:new", (_, opts = {}) => {
    const query = {};
    if (opts.sessionId) query.sessionId = opts.sessionId;
    if (opts.cwd) query.cwd = opts.cwd;
    createWindow(query);
    return { ok: true };
  });

  ipcMain.handle("clipboard:write-text", (_, text) => {
    clipboard.writeText(String(text || ""));
    return { ok: true };
  });

  ipcMain.handle("dialog:pick-folder", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openDirectory", "createDirectory"],
      title: "选择项目文件夹",
    });
    if (res.canceled || !res.filePaths.length) return null;
    const chosen = res.filePaths[0];
    const st = readDesktopState();
    const projects = Array.from(new Set([chosen, ...(st.projects || [])]));
    writeDesktopState({ projects });
    return chosen;
  });

  ipcMain.handle("dialog:pick-files", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openFile", "openDirectory", "multiSelections"],
      title: "添加文件和文件夹",
    });
    if (res.canceled || !res.filePaths.length) return [];
    return res.filePaths;
  });

  ipcMain.handle("shell:open-in-app", async (_, targetPath, appName) => {
    if (!targetPath) return { ok: false };
    if (appName === "finder") {
      shell.showItemInFolder(targetPath);
      return { ok: true };
    }
    const appMap = {
      terminal: "Terminal",
      vscode: "Visual Studio Code",
      rustrover: "RustRover",
      idea: "IntelliJ IDEA",
    };
    if (process.platform === "darwin" && appMap[appName]) {
      spawn("open", ["-a", appMap[appName], targetPath], { detached: true });
      return { ok: true };
    }
    const error = await shell.openPath(targetPath);
    return error ? { ok: false, error } : { ok: true };
  });

  ipcMain.handle("shell:open-external", (_, url) => shell.openExternal(url));
  ipcMain.handle("fs:list-files", (_, cwd, query) => listWorkspaceFiles(cwd || REPO_ROOT, query));
  ipcMain.handle("fs:read-dir", (_, dirPath) => readDirEntries(dirPath || REPO_ROOT));
  ipcMain.handle("fs:read-file", (_, filePath) => readTextFileSafe(filePath));
  ipcMain.handle("fs:save-sketch", (_, dataUrl) => {
    const dir = path.join(STATE_DIR, "sketches");
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `sketch-${Date.now()}.png`);
    const base64 = String(dataUrl || "").replace(/^data:image\/\w+;base64,/, "");
    fs.writeFileSync(filePath, Buffer.from(base64, "base64"));
    return { path: filePath };
  });
  ipcMain.handle("fs:read-image-data-url", (_, filePath) => {
    try {
      const ext = path.extname(filePath || "").toLowerCase();
      const mimeMap = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".svg": "image/svg+xml",
      };
      const mime = mimeMap[ext];
      if (!mime || !fs.existsSync(filePath)) return null;
      const stat = fs.statSync(filePath);
      if (stat.size > 10 * 1024 * 1024) return null;
      const b64 = fs.readFileSync(filePath).toString("base64");
      return `data:${mime};base64,${b64}`;
    } catch {
      return null;
    }
  });

  ipcMain.handle("dialog:pick-avatar", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openFile"],
      title: "选择个人资料照片",
      filters: [{ name: "图片文件", extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg"] }],
    });
    if (res.canceled || !res.filePaths.length) return null;
    const srcPath = res.filePaths[0];
    try {
      const ext = path.extname(srcPath).toLowerCase() || ".png";
      const mimeMap = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".svg": "image/svg+xml",
      };
      const mime = mimeMap[ext] || "image/png";
      const buf = fs.readFileSync(srcPath);
      if (buf.length > 8 * 1024 * 1024) return null;
      fs.mkdirSync(STATE_DIR, { recursive: true });
      const destPath = path.join(STATE_DIR, `avatar${ext}`);
      fs.writeFileSync(destPath, buf);
      return { path: destPath, dataUrl: `data:${mime};base64,${buf.toString("base64")}` };
    } catch {
      return null;
    }
  });

  ipcMain.handle("profile:stats", () => collectProfileStats());

  // Config & Storage
  ipcMain.handle("config:read-grok-toml", () => {
    const p = path.join(GROK_DIR, "config.toml");
    try {
      return { path: p, content: fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "" };
    } catch (e) {
      return { path: p, content: "", error: e.message };
    }
  });

  ipcMain.handle("config:write-grok-toml", (_, content) => {
    const p = path.join(GROK_DIR, "config.toml");
    fs.mkdirSync(GROK_DIR, { recursive: true });
    fs.writeFileSync(p, String(content || ""), "utf8");
    return { ok: true, path: p };
  });

  ipcMain.handle("storage:stats", () => ({
    grok: computeDirSize(GROK_DIR),
    stark: computeDirSize(STATE_DIR),
  }));

  ipcMain.handle("storage:detailed", () => {
    const st = readDesktopState();
    return settingsExtraService.getDetailedStorageStats(st.worktreeSettings?.rootDir || "", st);
  });

  ipcMain.handle("import:detect", () => settingsExtraService.detectImportableApps());

  ipcMain.handle("import:execute", (_, appId, options) => {
    const cur = readDesktopState();
    const res = settingsExtraService.executeAppImport(appId, options || {}, cur);
    if (res.ok) {
      const nextState = writeDesktopState({
        ...(res.statePatch || {}),
        importSync: {
          ...(cur.importSync || {}),
          hasImportedOnce: true,
          lastImportedAt: Date.now(),
          lastAppId: appId,
        },
      });
      return { ...res, state: nextState };
    }
    return res;
  });

  ipcMain.handle("computer-use:status", () => {
    let trusted = false;
    if (process.platform === "darwin") {
      try {
        trusted = Boolean(systemPreferences.isTrustedAccessibilityClient(false));
      } catch {}
    } else {
      trusted = true;
    }
    return settingsExtraService.getComputerUseStatus(trusted);
  });

  ipcMain.handle("hooks:list", () => settingsExtraService.listAllHooks());
  ipcMain.handle("hooks:save", (_, input) => settingsExtraService.saveUserHook(input || {}));
  ipcMain.handle("hooks:update", (_, id, patch) => settingsExtraService.updateUserHook(id, patch || {}));
  ipcMain.handle("hooks:trust-all", () => settingsExtraService.trustAllHooks());
  ipcMain.handle("hooks:delete", (_, id) => settingsExtraService.deleteUserHook(id));

  ipcMain.handle("review:list-lsp", () => settingsExtraService.listInstalledLspServers());
  ipcMain.handle("review:remove-lsp", (_, id) => settingsExtraService.removeInstalledLspServer(id));

  ipcMain.handle("worktree:pick-root", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openDirectory", "createDirectory"],
      title: "选择工作树根目录",
    });
    if (res.canceled || !res.filePaths.length) return null;
    return res.filePaths[0];
  });

  // --- Model Providers & Gateways (syncs ~/.stark/providers.json + ~/.grok/config.toml) ---
  ipcMain.handle("providers:list", () => quick.publicStore(providerService.readProvidersStore()));

  const quickEndpoint = () => quick.readOpenAIEndpoint(path.join(STATE_DIR, "quick-gateways.json"));
  ipcMain.handle("providers:quick-openai-endpoint", () => quickEndpoint());
  // Plain HTTP is only permitted for explicitly configured LAN addresses.
  const fetchCatalog = (url, options) =>
    url.startsWith("http://") ? globalThis.fetch(url, options) : net.fetch(url, options);
  ipcMain.handle("providers:quick-test", (_, id) =>
    quick.testQuickProvider(providerService.readProvidersStore(), id, safeStorage, fetchCatalog)
  );

  let configuring = false;
  const selectWorkspaceModel = workspaceModels.switcher({
    read: () => providerService.readProvidersStore(true),
    busy: () => configuring || workspaceBusy() || pendingSessionConfig.size > 0 ||
      chiefService.snapshot().length > 0 || freefallService.getStatus().runningTask ||
      [bridge, deepSeekBot.acp].some(b => [...b.pending.values()].some(r =>
        r.method === "authenticate" || /^session\/(new|load|prompt|set_config_option)$/.test(r.method))),
    apply(store) {
      syncProviderHeaderProxyRoutes(store);
      providerService.writeProvidersStore(store);
    },
    restart: () => bridge.restart(),
  });
  ipcMain.handle("providers:other-models", () => workspaceModels.otherModels(providerService.readProvidersStore()));
  ipcMain.handle("providers:switch-model", async (_event, input) => {
    try {
      await selectWorkspaceModel(input);
      const models = readCachedModels();
      broadcast("providers:catalog-changed", models);
      return { ok: true, models };
    } catch (err) {
      return { ok: false, busy: err?.message === "WORKSPACE_BUSY" };
    }
  });
  ipcMain.handle("providers:quick-context", (_, input) => {
    if (configuring || selectWorkspaceModel.pending()) throw new Error("正在验证密钥，请稍候。");
    const previous = providerService.readProvidersStore(true);
    const next = providerService.withQuickContextWindow(previous, input);
    // Leave in-flight prompts and the active proxy alone. The next launch
    // loads the renewed model catalog, including these per-model limits.
    try {
      providerService.syncProvidersToGrokConfig(next);
      providerService.writeProvidersStore(next);
    } catch {
      providerService.syncProvidersToGrokConfig(previous);
      throw new Error("配置写入失败，请检查数据目录权限和磁盘空间。");
    }
    return quick.publicStore(next);
  });
  ipcMain.handle("providers:quick-configure", async (_, input) => {
    if (configuring || selectWorkspaceModel.pending()) throw new Error("正在验证密钥，请稍候。");
    if (!providerHeaderProxy.port) throw new Error("本地模型代理未启动，请重启应用。");
    configuring = true;
    try {
      const prepared = await quick.prepareQuickProviders(
        input || {}, safeStorage, fetchCatalog, input?.keys?.openai ? quickEndpoint() : undefined
      );
      const previous = providerService.readProvidersStore(true);
      const { results, changed, store } = quick.mergeQuickProviders(previous, prepared, input?.preferred);
      let restartError;
      if (changed) {
        try {
          syncProviderHeaderProxyRoutes(store);
          providerService.writeProvidersStore(store);
        } catch {
          syncProviderHeaderProxyRoutes(previous);
          throw new Error("配置写入失败，请检查数据目录权限和磁盘空间。");
        }
        try {
          await bridge.restart();
        } catch {
          restartError = "密钥已保存，引擎重启失败。请重新打开应用后再试。";
        }
      }
      return { results, store: quick.publicStore(store), models: readCachedModels(), restartError };
    } finally {
      configuring = false;
    }
  });

  ipcMain.handle("providers:save", async (_, input) => {
    if (selectWorkspaceModel.pending()) throw Error("请稍后再试。");
    const { store, provider } = providerService.saveProvider(input || {});
    syncProviderHeaderProxyRoutes(store);
    try {
      await bridge.restart();
    } catch {
      // backend status broadcast handles offline state
    }
    return { store: quick.publicStore(store), provider, models: readCachedModels() };
  });

  ipcMain.handle("providers:delete", async (_, id) => {
    if (selectWorkspaceModel.pending()) throw Error("请稍后再试。");
    const store = providerService.deleteProvider(id);
    syncProviderHeaderProxyRoutes(store);
    try {
      await bridge.restart();
    } catch {
      // ignore
    }
    return { store: quick.publicStore(store), models: readCachedModels() };
  });

  ipcMain.handle("providers:set-active", async (_, id) => {
    if (selectWorkspaceModel.pending()) throw Error("请稍后再试。");
    const store = providerService.setActiveProvider(id);
    syncProviderHeaderProxyRoutes(store);
    try {
      await bridge.restart();
    } catch {
      // ignore
    }
    return { store: quick.publicStore(store), models: readCachedModels() };
  });

  ipcMain.handle("providers:test", (_, input) =>
    providerService.testProviderConnection(input || {})
  );

  // --- cc-switch Multi-Provider Auto Quota & Local Session Usage Statistics ---
  ipcMain.handle("usage:query-quotas", (_, providerId) =>
    usageQuotaService.queryAllProviderQuotas(providerId || null)
  );
  ipcMain.handle("usage:save-quota-config", (_, providerId, quotaConfig) => {
    const updated = usageQuotaService.saveProviderQuotaConfig(providerId, quotaConfig);
    return { ok: true, provider: quick.publicProvider(updated) };
  });
  ipcMain.handle("usage:stats", (_, range) =>
    usageWorker.scan(range || "30d")
  );

  // --- S.T.A.R.K. Powertools (adapted 1:1 from WhiteBr1ck/agy-powertools + auto-updater) ---
  ipcMain.handle("powertools:state", () => powertoolsService.getFullState());
  ipcMain.handle("powertools:save-config", (_, patch) => {
    const config = powertoolsService.saveConfig(patch || {});
    try {
      connectionsService.broadcastDesktopUi(buildMobileDesktopUiState());
    } catch {}
    return { config };
  });
  ipcMain.handle("powertools:save-css", (_, css) => powertoolsService.saveCustomCss(css));
  ipcMain.handle("powertools:save-paste", (_, text) => powertoolsService.saveLongPasteAsFile(text));
  ipcMain.handle("powertools:check-update", (_, channel) =>
    powertoolsService.checkUpstreamUpdate(channel)
  );
  ipcMain.handle("powertools:apply-update", (_, channel) =>
    powertoolsService.applyUpstreamUpdate(channel)
  );

  // --- S.T.A.R.K. Bot (DS-Bot Team, Groups, Continuous Ledgers & 3-Scope Markdown Memory) ---
  ipcMain.handle("bot:get-team", () => botService.readTeam(REPO_ROOT));
  ipcMain.handle("bot:run-chief", (_, input) => chiefService.run(input));
  ipcMain.handle("bot:stop-chief", (_, scope, id) => chiefService.stop(scope, id));
  ipcMain.handle("bot:chief-runs", () => chiefService.snapshot());
  ipcMain.handle("bot:save-bot", (_, input) => botService.saveBot(input || {}, REPO_ROOT));
  ipcMain.handle("bot:delete-bot", (_, botId) => botService.deleteBot(botId, REPO_ROOT));
  ipcMain.handle("bot:save-group", (_, input) => botService.saveGroup(input || {}, REPO_ROOT));
  ipcMain.handle("bot:delete-group", (_, groupId) => botService.deleteGroup(groupId, REPO_ROOT));
  ipcMain.handle("bot:get-ledger", (_, scope, id) => botService.readChatLedger(scope, id));
  ipcMain.handle("bot:append-message", (_, scope, id, msg) =>
    botService.appendChatMessage(scope, id, msg || {})
  );
  ipcMain.handle("bot:clear-ledger", (_, scope, id) => botService.clearChatLedger(scope, id));
  ipcMain.handle("bot:read-memory", (_, scope, id) => botService.readMemory(scope, id));
  ipcMain.handle("bot:write-memory", (_, scope, id, content) =>
    botService.writeMemory(scope, id, content)
  );
  ipcMain.handle("bot:append-memory", (_, scope, id, entry) =>
    botService.appendMemoryEntry(scope, id, entry)
  );
  ipcMain.handle("bot:detect-external", () => botService.detectExternalDsBot());
  ipcMain.handle("bot:import-external", () => botService.importExternalDsBot(REPO_ROOT));

  // --- Open-Source Plugins Marketplace, Managed MCP, Skills, Memory, Notify & Balance ---
  ipcMain.handle("plugins:catalog", () => pluginService.getAllPluginsWithState());
  ipcMain.handle("plugins:toggle", async (_, pluginId, enabled) => {
    const res = pluginService.togglePlugin(pluginId, Boolean(enabled));
    if (pluginId === "stark-powertools") {
      try {
        connectionsService.broadcastDesktopUi(buildMobileDesktopUiState());
      } catch {}
    }
    if (res.requiresRestart && bridge) {
      try {
        await bridge.restart();
      } catch {
        // status broadcast handles offline
      }
    }
    return res;
  });
  ipcMain.handle("plugins:update-config", async (_, pluginId, patch) => {
    const res = pluginService.updatePluginConfig(pluginId, patch);
    if (res.requiresRestart && bridge) {
      try {
        await bridge.restart();
      } catch {
        // ignore
      }
    }
    return res;
  });
  ipcMain.handle("plugins:add-mcp", async (_, input) => {
    const res = pluginService.addCustomMcpPlugin(input);
    if (res.requiresRestart && bridge) {
      try {
        await bridge.restart();
      } catch {
        // ignore
      }
    }
    return res;
  });
  ipcMain.handle("plugins:delete-custom", async (_, pluginId) => {
    const res = pluginService.deleteCustomPlugin(pluginId);
    if (res.requiresRestart && bridge) {
      try {
        await bridge.restart();
      } catch {
        // ignore
      }
    }
    return res;
  });
  ipcMain.handle("plugins:import-github", async (_, repoInput) => {
    const res = await pluginService.importFromGithub(repoInput);
    if (res.ok && res.requiresRestart && bridge) {
      try {
        await bridge.restart();
      } catch {
        // ignore
      }
    }
    return res;
  });
  ipcMain.handle("plugins:memory-read", (_, scope, cwd) =>
    pluginService.readPluginMemory(scope, cwd)
  );
  ipcMain.handle("plugins:memory-write", (_, scope, cwd, content) =>
    pluginService.writePluginMemory(scope, cwd, content)
  );
  ipcMain.handle("plugins:memory-append", (_, scope, cwd, entry) =>
    pluginService.appendPluginMemory(scope, cwd, entry)
  );
  ipcMain.handle("plugins:notify", (_, payload) =>
    pluginService.sendPluginNotification(payload || {})
  );
  ipcMain.handle("plugins:balance", () => pluginService.checkApiBalance());

  // The engine is bound at creation. Subsequent calls route by session ID
  // alone, even if the active window has since selected a different engine.
  ipcMain.handle("engine:info", async (_, engine) => {
    if (engine === "grok") {
      await bridge.ensureStarted().catch(() => {});
      return { ...bridge.getStatus(), models: readCachedModels() };
    }
    if (engine !== "codex") throw new Error("未知的聊天引擎。");
    try {
      return await codex.engine.info();
    } catch (err) {
      return { running: false, binaryPath: codex.engine.binaryPath, models: [], error: err.message };
    }
  });

  // --- ACP Agent Backend ---
  ipcMain.handle("acp:status", async () => {
    try {
      await bridge.ensureStarted();
    } catch {
      // report status even if failed
    }
    return bridge.getStatus();
  });

  ipcMain.handle("acp:restart", async () => {
    await bridge.restart();
    return bridge.getStatus();
  });

  ipcMain.handle("acp:cached-models", () => readCachedModels());

  const account = createAccountAuth(bridge);
  ipcMain.handle("acp:auth-info", async () => {
    try {
      return await account.info();
    } catch {
      return { error: "无法读取账号状态，请重试。" };
    }
  });

  ipcMain.handle("acp:auth-set-api-key", (_, key) =>
    bridge.request("_x.ai/setApiKey", { key: key || "" })
  );

  ipcMain.handle("acp:auth-logout", () => account.logout());
  ipcMain.handle("acp:auth-start-oauth", () => account.signIn());
  ipcMain.handle("acp:auth-cancel", () => account.cancel());

  ipcMain.handle("acp:list-sessions", async (_, limit = 60) => {
    const hidden = botService.botSessionIds();
    let codexRows = [];
    try {
      codexRows = codex.list();
    } catch (err) {
      console.warn("Cannot read the Codex thread index:", err.message);
    }
    const visible = rows => mergeSessions(rows.filter(row => !hidden.has(row.sessionId)), codexRows, limit);
    try {
      const res = await bridge.request("_x.ai/session/list", { limit: limit + Math.min(400, hidden.size) });
      return visible(res?.result?.sessions || res?.sessions || []);
    } catch {
      try {
        const res = await bridge.request("session/list", {});
        return visible(res?.sessions || []);
      } catch {
        return visible([]);
      }
    }
  });

  ipcMain.handle("acp:delete-session", (_, sessionId) =>
    isCodexSession(sessionId) ? codex.remove(sessionId) : deleteSessionCli(sessionId)
  );

  ipcMain.handle("acp:session-info", async (_, sessionId) => {
    if (isCodexSession(sessionId)) {
      const tokens = codex.usage.get(sessionId);
      return tokens ? { data: { context: {
        maxTokens: tokens.modelContextWindow, currentTokens: tokens.last?.totalTokens,
      } } } : null;
    }
    try {
      const res = await bridge.request("_x.ai/session/info", { sessionId });
      return res?.result || res || null;
    } catch {
      return null;
    }
  });

  ipcMain.handle("acp:session-usage", async (_, sessionId) => {
    if (isCodexSession(sessionId)) {
      const usage = codex.usage.get(sessionId)?.total;
      return usage ? { usage } : null;
    }
    try {
      return await bridge.request("_x.ai/session/usage", { sessionId });
    } catch {
      return null;
    }
  });

  ipcMain.handle("acp:new-session", async (_, opts = {}) => {
    if (selectWorkspaceModel.pending()) throw Error("正在切换模型，请稍后再试。");
    if (opts.botSession || opts.deepSeekBot) return botRuntime.start(opts);
    if (opts.engine === "codex") return codex.create({ ...opts, cwd: opts.cwd || REPO_ROOT });
    if (opts.engine && opts.engine !== "grok") throw new Error("未知的聊天引擎。");
    const st = readDesktopState();
    const meta = buildAcpSessionMeta(st, {
      approvalMode: opts.approvalMode,
      rules: opts.rules,
    });
    const store = providerService.readProvidersStore();
    const active = store.providers.find((p) => p.quickId && p.id === store.activeProviderId);
    if (active?.models?.length) {
      meta.modelId = providerService.makeCatalogKey(active.id, active.models[0]);
    }
    const sessionCwd = opts.cwd || REPO_ROOT;
    const res = await bridge.request("session/new", {
      cwd: sessionCwd,
      mcpServers: [],
      _meta: meta,
    });
    const scoped = scopeSessionResponseToActiveProvider(res);
    if (scoped?.sessionId) {
      await alignSessionModel(scoped.sessionId, res?.models?.currentModelId,
        scoped.models?.currentModelId, sessionCwd, opts.rules, opts.approvalMode);
      loadedAcpSessions.add(scoped.sessionId);
      sessionContextCache.set(scoped.sessionId, {
        cwd: sessionCwd,
        modelId: scoped?.models?.currentModelId,
        rules: opts.rules,
        approvalMode: opts.approvalMode,
      });
      connectionsService.broadcastSessionCreated({
        sessionId: scoped.sessionId,
        cwd: sessionCwd,
        title: st.threadTitles?.[scoped.sessionId] || "新聊天",
        updatedAt: new Date().toISOString(),
      });
    }
    return scoped;
  });

  ipcMain.handle("acp:load-session", async (_, opts = {}) => {
    await pendingSessionConfig.get(opts.sessionId);
    if (isCodexSession(opts.sessionId)) return codex.engine.loadSession(codex.get(opts.sessionId));
    const st = readDesktopState();
    const cached = sessionContextCache.get(opts.sessionId) || {};
    const sessionCwd = opts.cwd || REPO_ROOT;
    const res = await bridge.request("session/load", {
      sessionId: opts.sessionId,
      cwd: sessionCwd,
      mcpServers: [],
      _meta: buildAcpSessionMeta(st, { rules: cached.rules, approvalMode: cached.approvalMode }),
    });
    const scoped = scopeSessionResponseToActiveProvider(res);
    if (opts.sessionId) {
      // Loading history must not migrate a conversation to a new provider.
      const original = cached.modelId || res?.models?.currentModelId;
      if (inactiveConversation(original)) {
        scoped.models.currentModelId = original;
        loadedAcpSessions.delete(opts.sessionId);
      } else {
        await alignSessionModel(opts.sessionId, res?.models?.currentModelId,
          scoped?.models?.currentModelId, sessionCwd, cached.rules);
        loadedAcpSessions.add(opts.sessionId);
      }
      const prev = sessionContextCache.get(opts.sessionId) || {};
      sessionContextCache.set(opts.sessionId, {
        ...prev,
        cwd: sessionCwd,
        modelId: scoped?.models?.currentModelId || prev.modelId,
        reasoningEffort: scoped?.models?.currentModelId === res?.models?.currentModelId
          ? res?.configOptions?.find((option) => option.id === "reasoning_effort")?.currentValue
          : undefined,
      });
    }
    if (scoped && typeof scoped === "object" && opts.sessionId) {
      scoped._desktopMessageTimestamps = readSessionMessageTimestamps(opts.sessionId, sessionCwd);
    }
    return scoped;
  });

  const { trackPrompt, rewindSession, busy: workspaceBusy } = createSessionActions({
    ensureLoaded: async (sid) => {
      if (isCodexSession(sid)) throw new Error("Codex 会话暂不支持撤回消息。");
      if (isTeamSession(sid)) throw new Error("团队会话不支持撤回消息。");
      await pendingSessionConfig.get(sid);
      await ensureAcpSessionLoaded(sid);
    },
    request: (method, params) => bridge.request(method, params),
    readHistory: sid => readSessionHistoryFromDisk(sid, sessionContextCache.get(sid)?.cwd),
    publish: event => {
      broadcast("connections:remote-chat-event", event);
      connectionsService.broadcastEvent(event);
    },
  });
  ipcMain.handle("acp:rewind-session", (_, opts) => rewindSession(opts));

  const sendDesktopPrompt = trackPrompt(async (opts) => {
    const sid = opts.sessionId;
    await pendingSessionConfig.get(sid);
    if (isCodexSession(sid)) return codex.send(opts);
    await ensureAcpSessionLoaded(sid);
    const cached = sessionContextCache.get(sid);
    connectionsService.broadcastUserMessage(sid, opts.text, Date.now(), cached?.cwd || "");
    try {
      const res = await bridge.request(
        "session/prompt",
        {
          sessionId: sid,
          prompt: [{ type: "text", text: opts.text }],
        },
        30 * 60 * 1000
      );
      connectionsService.broadcastTurnDone(sid);
      return res;
    } catch (err) {
      if (sid && isUnknownSessionError(err)) {
        loadedAcpSessions.delete(sid);
        await ensureAcpSessionLoaded(sid);
        const res = await bridge.request(
          "session/prompt",
          {
            sessionId: sid,
            prompt: [{ type: "text", text: opts.text }],
          },
          30 * 60 * 1000
        );
        connectionsService.broadcastTurnDone(sid);
        return res;
      }
      connectionsService.broadcastTurnDone(sid);
      throw err;
    }
  });

  ipcMain.handle("acp:send-prompt", (_, opts = {}) => {
    if (isCodexSession(opts.sessionId)) return sendDesktopPrompt(opts);
    if (selectWorkspaceModel.pending()) throw Error("正在切换模型，请稍后再试。");
    if (opts.botSession || opts.deepSeekBot || isBotSession(opts.sessionId)) return botRuntime.send(opts);
    return sendDesktopPrompt(opts);
  });
  ipcMain.handle("acp:cancel-session", async (_, sessionId) => {
    if (isCodexSession(sessionId)) {
      await codex.engine.cancel(sessionId);
      return { ok: true };
    }
    if (isBotSession(sessionId)) {
      await deepSeekBot.cancel(sessionId);
      return { ok: true };
    }
    await bridge.notify("session/cancel", { sessionId });
    return { ok: true };
  });

  async function applySessionOption(opts) {
    const sid = opts.sessionId;
    const normalizedVal = normalizeConfigOptionValue(opts.value);
    if (isCodexSession(sid)) return codex.configure({ ...opts, value: normalizedVal });
    await ensureAcpSessionLoaded(sid);
    const applyConfig = async () => {
      const res = await bridge.request("session/set_config_option", {
        sessionId: sid,
        configId: opts.configId,
        value: normalizedVal,
      });
      if (sid && opts.configId === "model") {
        const cached = sessionContextCache.get(sid) || {};
        await reapplyStarkSystemPrompt(sid, cached.cwd, cached.rules);
      }
      if (sid && typeof normalizedVal === "string") {
        const prev = sessionContextCache.get(sid) || {};
        if (opts.configId === "model") {
          const effort = res?.configOptions?.find((option) => option.id === "reasoning_effort");
          sessionContextCache.set(sid, { ...prev, modelId: normalizedVal, reasoningEffort: effort?.currentValue });
        } else if (opts.configId === "reasoning_effort") {
          sessionContextCache.set(sid, { ...prev, reasoningEffort: normalizedVal });
        }
      }
      return res;
    };
    try {
      return await applyConfig();
    } catch (err) {
      if (sid && isUnknownSessionError(err)) {
        loadedAcpSessions.delete(sid);
        await ensureAcpSessionLoaded(sid);
        return await applyConfig();
      }
      throw err;
    }
  }

  async function queueSessionOption(opts) {
    // Renderer changes (model, effort, prompt) may arrive in the same frame.
    // Never send a prompt between a model switch and the no-replay attach.
    const id = opts.sessionId;
    const previous = pendingSessionConfig.get(id) || Promise.resolve();
    const task = previous.then(() => applySessionOption(opts));
    pendingSessionConfig.set(id, task);
    try {
      return await task;
    } finally {
      if (pendingSessionConfig.get(id) === task) pendingSessionConfig.delete(id);
    }
  }
  ipcMain.handle("acp:set-config-option", (_, opts = {}) => queueSessionOption(opts));

  ipcMain.handle("acp:respond-permission", (_, opts = {}) => {
    if (opts.rpcId >= CODEX_PERMISSION_BASE) return codex.engine.respondPermission(opts);
    if (opts.rpcId < 0) {
      const ok = deepSeekBot.respond(opts);
      if (ok) broadcast("acp:permission-resolved", { rpcId: opts.rpcId });
      return { ok };
    }
    bridge.respondPermission(opts.rpcId, opts.optionId, opts.cancelled);
    broadcast("acp:permission-resolved", { rpcId: opts.rpcId });
    connectionsService.notifyPermissionResolved(opts.rpcId);
    return { ok: true };
  });

  ipcMain.handle("acp:list-mcp", async (_, sessionId) => {
    if (isCodexSession(sessionId)) return [];
    try {
      const res = await bridge.request("_x.ai/mcp/list", sessionId ? { sessionId } : {});
      return res?.result?.servers || res?.servers || [];
    } catch {
      return [];
    }
  });

  ipcMain.handle("acp:list-skills", async (_, cwd) => {
    try {
      const res = await bridge.request("_x.ai/skills/list", { cwd: cwd || REPO_ROOT });
      return res?.result?.skills || res?.skills || [];
    } catch {
      return [];
    }
  });

  ipcMain.handle("acp:list-plugins", async (_, cwd) => {
    try {
      const res = await bridge.request("_x.ai/plugins/list", { cwd: cwd || REPO_ROOT });
      return res?.result?.plugins || res?.plugins || [];
    } catch {
      return [];
    }
  });

  ipcMain.handle("agents:list", () => readLocalAgents());

  // --- Git & Worktrees ---
  ipcMain.handle("git:status", (_, cwd) => gitService.getStatusAndDiffs(cwd || REPO_ROOT));
  ipcMain.handle("git:branch-name", (_, cwd) => gitService.getBranchName(cwd || REPO_ROOT));
  ipcMain.handle("git:file-diff", (_, cwd, filePath, opts) =>
    gitService.getFileDiff(cwd || REPO_ROOT, filePath, opts)
  );
  ipcMain.handle("git:stage", (_, cwd, paths) => gitService.stageFiles(cwd || REPO_ROOT, paths));
  ipcMain.handle("git:unstage", (_, cwd, paths) => gitService.unstageFiles(cwd || REPO_ROOT, paths));
  ipcMain.handle("git:discard", (_, cwd, filePath, untracked) =>
    gitService.discardFile(cwd || REPO_ROOT, filePath, untracked)
  );
  ipcMain.handle("git:commit", (_, cwd, message) =>
    gitService.commitChanges(cwd || REPO_ROOT, message)
  );
  ipcMain.handle("git:branches", (_, cwd) => gitService.listBranches(cwd || REPO_ROOT));
  ipcMain.handle("git:checkout", (_, cwd, branch, create) =>
    gitService.checkoutBranch(cwd || REPO_ROOT, branch, create)
  );
  ipcMain.handle("git:worktrees", (_, cwd) => gitService.listWorktrees(cwd || REPO_ROOT));
  ipcMain.handle("git:create-worktree", (_, cwd, name) =>
    gitService.createWorktree(cwd || REPO_ROOT, name)
  );
  ipcMain.handle("git:remove-worktree", (_, cwd, wtPath) =>
    gitService.removeWorktree(cwd || REPO_ROOT, wtPath)
  );

  // --- Integrated Terminal ---
  ipcMain.handle("terminal:create", (_, id, cwd) => terminalService.create(id, cwd || REPO_ROOT));
  ipcMain.handle("terminal:write", (_, id, data) => {
    terminalService.write(id, data);
    return { ok: true };
  });
  ipcMain.handle("terminal:kill", (_, id) => {
    terminalService.kill(id);
    return { ok: true };
  });

  // --- Built-in Chromium Browser & Human-AI Bridge ---
  ipcMain.handle("browser:register-active", (_, wcId) =>
    browserBridge.setActiveWebContentsId(wcId)
  );
  ipcMain.handle("browser:clear-active", () => browserBridge.clearActiveWebContents());
  ipcMain.handle("browser:capture-screenshot", (_, wcId, rect) =>
    browserBridge.screenshot({ webContentsId: wcId, rect })
  );
  ipcMain.handle("browser:get-logs", (_, wcId, opts) =>
    browserBridge.getLogs(wcId, opts || {})
  );
  ipcMain.handle("browser:clear-logs", (_, wcId) => browserBridge.clearLogs(wcId));
  ipcMain.handle("browser:toggle-devtools", (_, wcId) => browserBridge.toggleDevTools(wcId));
  ipcMain.handle("browser:pick-element", (_, wcId) => browserBridge.startElementPicker(wcId));
  ipcMain.handle("browser:cancel-pick", (_, wcId) => browserBridge.cancelElementPicker(wcId));
  ipcMain.handle("browser:bridge-status", () => browserBridge.getStatus());

  // --- Browser Settings (1:1 Codex Browser Preferences & Real Session Controls) ---
  const DEFAULT_VAULT_PASSWORD_SETTINGS = {
    promptSave: true,
    autoPasskey: true,
    autoSignIn: true,
  };
  const DEFAULT_VAULT_CONTACT_SETTINGS = {
    autoFillAddress: true,
    autoVerifyEmail: true,
  };

  function emptyBrowserVault() {
    return {
      passwords: [],
      contacts: [],
      verifiedEmails: [],
      passwordSettings: { ...DEFAULT_VAULT_PASSWORD_SETTINGS },
      contactSettings: { ...DEFAULT_VAULT_CONTACT_SETTINGS },
    };
  }

  function readBrowserVault() {
    try {
      if (!fs.existsSync(BROWSER_VAULT_FILE)) return emptyBrowserVault();
      const raw = fs.readFileSync(BROWSER_VAULT_FILE);
      let jsonStr = raw.toString("utf8");
      if (raw[0] === 0x53 && raw[1] === 0x54 && raw[2] === 0x4b && raw[3] === 0x31) {
        if (safeStorage && safeStorage.isEncryptionAvailable()) {
          jsonStr = safeStorage.decryptString(raw.subarray(4));
        } else {
          return emptyBrowserVault();
        }
      }
      const parsed = JSON.parse(jsonStr);
      return {
        passwords: Array.isArray(parsed?.passwords) ? parsed.passwords : [],
        contacts: Array.isArray(parsed?.contacts) ? parsed.contacts : [],
        verifiedEmails: Array.isArray(parsed?.verifiedEmails) ? parsed.verifiedEmails : [],
        passwordSettings: {
          ...DEFAULT_VAULT_PASSWORD_SETTINGS,
          ...(parsed?.passwordSettings || {}),
        },
        contactSettings: {
          ...DEFAULT_VAULT_CONTACT_SETTINGS,
          ...(parsed?.contactSettings || {}),
        },
      };
    } catch {
      return emptyBrowserVault();
    }
  }

  function writeBrowserVault(vault) {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const serialized = JSON.stringify({
      passwords: Array.isArray(vault?.passwords) ? vault.passwords : [],
      contacts: Array.isArray(vault?.contacts) ? vault.contacts : [],
      verifiedEmails: Array.isArray(vault?.verifiedEmails) ? vault.verifiedEmails : [],
      passwordSettings: {
        ...DEFAULT_VAULT_PASSWORD_SETTINGS,
        ...(vault?.passwordSettings || {}),
      },
      contactSettings: {
        ...DEFAULT_VAULT_CONTACT_SETTINGS,
        ...(vault?.contactSettings || {}),
      },
    });
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      const enc = safeStorage.encryptString(serialized);
      fs.writeFileSync(BROWSER_VAULT_FILE, Buffer.concat([Buffer.from("STK1", "utf8"), enc]), {
        mode: 0o600,
      });
    } else {
      fs.writeFileSync(BROWSER_VAULT_FILE, serialized, { encoding: "utf8", mode: 0o600 });
    }
  }

  function parseCsvRows(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    const src = String(text || "").replace(/^\uFEFF/, "");
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && src[i + 1] === "\n") i++;
        row.push(field);
        if (row.some((c) => c.trim().length > 0)) rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
    }
    return rows;
  }

  function escapeCsvCell(val) {
    const s = String(val ?? "");
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  ipcMain.handle("browser:apply-settings", (_, nextSettings) => {
    const applied = browserBridge.applySettings(nextSettings || {});
    return { ok: true, settings: applied };
  });
  ipcMain.handle("browser:clear-data", () => browserBridge.clearBrowsingData());
  ipcMain.handle("browser:list-history", () => browserBridge.listHistory());
  ipcMain.handle("browser:delete-history", (_, id) => browserBridge.deleteHistoryItem(id));
  ipcMain.handle("browser:clear-history", () => browserBridge.clearHistory());
  ipcMain.handle("browser:list-downloads", () => browserBridge.listDownloads());
  ipcMain.handle("browser:delete-download", (_, id) => browserBridge.deleteDownloadItem(id));
  ipcMain.handle("browser:clear-downloads", () => browserBridge.clearDownloads());
  ipcMain.handle("browser:pick-download-dir", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openDirectory", "createDirectory"],
      title: "选择内置浏览器默认下载位置",
    });
    if (res.canceled || !res.filePaths.length) return null;
    return res.filePaths[0];
  });
  ipcMain.handle("browser:list-extensions", () => browserBridge.listExtensions());
  ipcMain.handle("browser:load-extension", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openDirectory"],
      title: "选择解压后的浏览器扩展程序目录（含 manifest.json）",
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    return await browserBridge.loadExtension(res.filePaths[0]);
  });
  ipcMain.handle("browser:remove-extension", (_, extId) => browserBridge.removeExtension(extId));
  ipcMain.handle("browser:vault-list", () => readBrowserVault());
  ipcMain.handle("browser:vault-save", (_, kind, entry) => {
    const vault = readBrowserVault();
    const bucket =
      kind === "contacts" ? "contacts" : kind === "verifiedEmails" ? "verifiedEmails" : "passwords";
    const prefix = bucket === "contacts" ? "ct" : bucket === "verifiedEmails" ? "em" : "pw";
    const list = [...vault[bucket]];
    const id = entry?.id || `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const nextItem = { ...entry, id, updatedAt: Date.now() };
    const idx = list.findIndex((x) => x.id === id);
    if (idx >= 0) list[idx] = nextItem;
    else list.unshift(nextItem);
    const nextVault = { ...vault, [bucket]: list };
    writeBrowserVault(nextVault);
    return nextVault;
  });
  ipcMain.handle("browser:vault-delete", (_, kind, id) => {
    const vault = readBrowserVault();
    const bucket =
      kind === "contacts" ? "contacts" : kind === "verifiedEmails" ? "verifiedEmails" : "passwords";
    const nextVault = { ...vault, [bucket]: vault[bucket].filter((x) => x.id !== id) };
    writeBrowserVault(nextVault);
    return nextVault;
  });
  ipcMain.handle("browser:vault-update-settings", (_, patch) => {
    const vault = readBrowserVault();
    const nextVault = {
      ...vault,
      passwordSettings: patch?.passwordSettings
        ? { ...vault.passwordSettings, ...patch.passwordSettings }
        : vault.passwordSettings,
      contactSettings: patch?.contactSettings
        ? { ...vault.contactSettings, ...patch.contactSettings }
        : vault.contactSettings,
    };
    writeBrowserVault(nextVault);
    return nextVault;
  });
  ipcMain.handle("browser:vault-clear-passwords", () => {
    const vault = readBrowserVault();
    const nextVault = { ...vault, passwords: [] };
    writeBrowserVault(nextVault);
    return nextVault;
  });
  ipcMain.handle("browser:vault-import-csv", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openFile"],
      title: "从 CSV 文件导入密码",
      filters: [{ name: "CSV Files", extensions: ["csv"] }],
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    try {
      const content = fs.readFileSync(res.filePaths[0], "utf8");
      const rows = parseCsvRows(content);
      if (rows.length < 2) return { ok: false, error: "CSV 文件不包含有效密码记录" };
      const headers = rows[0].map((h) => h.trim().toLowerCase());
      const findCol = (names) => headers.findIndex((h) => names.some((n) => h === n || h.includes(n)));
      const urlIdx = findCol(["url", "site", "origin", "website", "name"]);
      const userIdx = findCol(["username", "user", "login", "email"]);
      const passIdx = findCol(["password", "pass", "secret"]);
      const noteIdx = findCol(["note", "notes", "comment"]);
      if (urlIdx < 0 || passIdx < 0) {
        return { ok: false, error: "无法识别 CSV 列名（需要 url/site 与 password 列）" };
      }
      const vault = readBrowserVault();
      const existingKeys = new Set(
        vault.passwords.map((p) => `${String(p.site || "").toLowerCase()}|${String(p.username || "").toLowerCase()}`)
      );
      const added = [];
      for (let i = 1; i < rows.length; i++) {
        const cols = rows[i];
        const site = String(cols[urlIdx] || "").trim();
        const username = userIdx >= 0 ? String(cols[userIdx] || "").trim() : "";
        const password = String(cols[passIdx] || "").trim();
        const note = noteIdx >= 0 ? String(cols[noteIdx] || "").trim() : "";
        if (!site || !password) continue;
        const key = `${site.toLowerCase()}|${username.toLowerCase()}`;
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);
        added.push({
          id: `pw-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 5)}`,
          site,
          username,
          password,
          note: note || undefined,
          updatedAt: Date.now(),
        });
      }
      const nextVault = { ...vault, passwords: [...added, ...vault.passwords] };
      writeBrowserVault(nextVault);
      return { ok: true, count: added.length, vault: nextVault };
    } catch (e) {
      return { ok: false, error: e?.message || "导入 CSV 失败" };
    }
  });
  ipcMain.handle("browser:vault-export-csv", async (evt) => {
    const vault = readBrowserVault();
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showSaveDialog(owner, {
      title: "导出密码为 CSV 文件",
      defaultPath: path.join(os.homedir(), "Downloads", "stark-passwords.csv"),
      filters: [{ name: "CSV Files", extensions: ["csv"] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    try {
      const lines = ["name,url,username,password,note"];
      for (const p of vault.passwords) {
        lines.push(
          [
            escapeCsvCell(p.site),
            escapeCsvCell(p.site),
            escapeCsvCell(p.username),
            escapeCsvCell(p.password),
            escapeCsvCell(p.note || ""),
          ].join(",")
        );
      }
      fs.writeFileSync(res.filePath, lines.join("\n") + "\n", { encoding: "utf8", mode: 0o600 });
      return { ok: true, count: vault.passwords.length, path: res.filePath };
    } catch (e) {
      return { ok: false, error: e?.message || "导出 CSV 失败" };
    }
  });
  ipcMain.handle("browser:import-bookmarks", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openFile"],
      title: "导入浏览器书签（HTML / JSON）",
      filters: [{ name: "Bookmarks", extensions: ["html", "htm", "json"] }],
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    try {
      const content = fs.readFileSync(res.filePaths[0], "utf8");
      const imported = [];
      if (res.filePaths[0].toLowerCase().endsWith(".json")) {
        const walk = (node) => {
          if (!node || typeof node !== "object") return;
          if (typeof node.url === "string" && /^https?:\/\//i.test(node.url)) {
            imported.push({ name: String(node.name || node.title || node.url).slice(0, 80), url: node.url });
          }
          for (const v of Object.values(node)) {
            if (Array.isArray(v)) v.forEach(walk);
            else if (v && typeof v === "object") walk(v);
          }
        };
        walk(JSON.parse(content));
      } else {
        const re = /<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([^<]*)<\/a>/gi;
        let m;
        while ((m = re.exec(content)) !== null) {
          imported.push({ name: (m[2] || m[1]).trim().slice(0, 80), url: m[1] });
        }
      }
      const st = readDesktopState();
      const existing = Array.isArray(st.sites) ? st.sites : [];
      const seen = new Set(existing.map((s) => s.url));
      const added = [];
      for (const item of imported.slice(0, 100)) {
        if (seen.has(item.url)) continue;
        seen.add(item.url);
        added.push({
          id: `site-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: item.name || item.url,
          url: item.url,
          description: "从浏览器书签导入",
          createdAt: new Date().toISOString(),
        });
      }
      if (added.length > 0) {
        writeDesktopState({ sites: [...added, ...existing] });
      }
      return { ok: true, count: added.length };
    } catch (e) {
      return { ok: false, error: e?.message || "解析书签文件失败" };
    }
  });

  // --- Scoped Configuration & Workspace Tools Diagnostics ---
  ipcMain.handle("config:read-scoped", (_, scope = "user", projectCwd = "") => {
    const filePath =
      scope === "project" && projectCwd
        ? path.join(projectCwd, ".grok", "config.toml")
        : path.join(GROK_DIR, "config.toml");
    try {
      const exists = fs.existsSync(filePath);
      const content = exists ? fs.readFileSync(filePath, "utf8") : "";
      return { ok: true, path: filePath, exists, content };
    } catch (e) {
      return { ok: false, path: filePath, exists: false, content: "", error: e?.message };
    }
  });

  ipcMain.handle("config:write-scoped", (_, scope = "user", projectCwd = "", content = "") => {
    const filePath =
      scope === "project" && projectCwd
        ? path.join(projectCwd, ".grok", "config.toml")
        : path.join(GROK_DIR, "config.toml");
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, String(content || ""), "utf8");
      return { ok: true, path: filePath };
    } catch (e) {
      return { ok: false, path: filePath, error: e?.message };
    }
  });

  ipcMain.handle("config:open-file", async (_, filePath) => {
    if (!filePath) return { ok: false };
    try {
      if (!fs.existsSync(filePath)) {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, "# S.T.A.R.K. Agent Configuration\n", "utf8");
      }
      const err = await shell.openPath(filePath);
      return { ok: !err, error: err || undefined };
    } catch (e) {
      return { ok: false, error: e?.message };
    }
  });

  ipcMain.handle("config:diagnose-tools", async () => {
    const checkBin = (cmd, args = ["--version"]) =>
      new Promise((resolve) => {
        execFile(cmd, args, { timeout: 4000 }, (err, stdout, stderr) => {
          if (err) {
            resolve({ name: cmd, ok: false, version: "", error: err.message });
          } else {
            const firstLine = String(stdout || stderr || "")
              .trim()
              .split(/\r?\n/)[0];
            resolve({ name: cmd, ok: true, version: firstLine });
          }
        });
      });

    const checks = await Promise.all([
      checkBin("node", ["-v"]),
      checkBin("npm", ["-v"]),
      checkBin("python3", ["--version"]),
      checkBin("git", ["--version"]),
      checkBin("rg", ["--version"]),
    ]);
    const agentExists = bridge?.binaryPath ? fs.existsSync(bridge.binaryPath) : false;
    checks.unshift({
      name: "S.T.A.R.K. Agent Runtime",
      ok: agentExists && bridge?.getStatus?.().running,
      version: agentExists ? bridge.binaryPath : "missing",
    });

    const logsDir = path.join(STATE_DIR, "logs");
    const logPath = path.join(logsDir, "tools-diagnostic.log");
    try {
      fs.mkdirSync(logsDir, { recursive: true });
      const lines = [
        `[${new Date().toISOString()}] S.T.A.R.K. Workspace Tools Diagnostic`,
        ...checks.map((c) => `  - ${c.name}: ${c.ok ? "OK" : "FAIL"} (${c.version || c.error || ""})`),
        "",
      ];
      fs.appendFileSync(logPath, lines.join("\n"), "utf8");
    } catch {}
    return { ok: true, checks, logPath, timestamp: Date.now() };
  });

  ipcMain.handle("config:reinstall-tools", async () => {
    try {
      const allPlugins = pluginService.getAllPluginsWithState();
      pluginService.syncManagedSkills(allPlugins);
      pluginService.syncManagedMcpToGrokConfig(allPlugins);
      if (bridge) await bridge.restart();
      return { ok: true, version: app.getVersion() || "2.0.0" };
    } catch (e) {
      return { ok: false, error: e?.message || "重新加载工具失败" };
    }
  });

  // --- Data Controls (Shared Links & Reset S.T.A.R.K. Work) ---
  function readShares() {
    try {
      if (!fs.existsSync(SHARES_FILE)) return [];
      const parsed = JSON.parse(fs.readFileSync(SHARES_FILE, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  ipcMain.handle("data:list-shares", () => readShares());

  ipcMain.handle("data:delete-share", (_, id) => {
    const next = readShares().filter((s) => s.id !== id);
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(SHARES_FILE, JSON.stringify(next, null, 2), "utf8");
    return { ok: true, shares: next };
  });

  ipcMain.handle("data:reset-work", async () => {
    try {
      const safeTargets = [
        path.join(STATE_DIR, "browser-shots"),
        path.join(STATE_DIR, "sketches"),
        path.join(STATE_DIR, "logs"),
        path.join(STATE_DIR, "powertools-paste.txt"),
      ];
      for (const p of safeTargets) {
        if (fs.existsSync(p)) {
          fs.rmSync(p, { recursive: true, force: true });
        }
      }
      await browserBridge.clearBrowsingData().catch(() => {});
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e?.message || "重置工作环境失败" };
    }
  });

  // --- Personalization (Memory Summary, Saved Memories, Reference Photos, Global AGENTS.md) ---
  const refreshActiveSessionPrompts = () => {
    for (const sid of loadedAcpSessions) {
      const cached = sessionContextCache.get(sid);
      reapplyStarkSystemPrompt(sid, cached?.cwd, cached?.rules).catch(() => {});
    }
  };

  ipcMain.handle("personalization:memory-summary", () => {
    const st = readDesktopState();
    return personalizationService.getMemorySummary(st.personalization || {});
  });

  ipcMain.handle("personalization:saved-memories-list", () =>
    personalizationService.listSavedMemories()
  );

  ipcMain.handle("personalization:saved-memories-save", (_, input = {}) => {
    const res = personalizationService.saveMemoryItem(input);
    if (res.ok) refreshActiveSessionPrompts();
    return res;
  });

  ipcMain.handle("personalization:saved-memories-delete", (_, id) => {
    const res = personalizationService.deleteMemoryItem(id);
    if (res.ok) refreshActiveSessionPrompts();
    return res;
  });

  ipcMain.handle("personalization:saved-memories-clear", () => {
    const res = personalizationService.clearSavedMemories();
    if (res.ok) refreshActiveSessionPrompts();
    return res;
  });

  ipcMain.handle("personalization:delete-memory-topic", (_, filePath) => {
    const res = personalizationService.deleteMemoryTopic(filePath);
    const st = readDesktopState();
    return {
      ...res,
      summary: personalizationService.getMemorySummary(st.personalization || {}),
    };
  });

  ipcMain.handle("personalization:delete-local-memories", () => {
    const res = personalizationService.deleteAllLocalMemories();
    const st = readDesktopState();
    return {
      ...res,
      summary: personalizationService.getMemorySummary(st.personalization || {}),
    };
  });

  ipcMain.handle("personalization:sync-local-memory", (_, enabled) => {
    const st = readDesktopState();
    const nextPers = { ...(st.personalization || {}), localMemoryEnabled: Boolean(enabled) };
    const nextState = writeDesktopState({ personalization: nextPers });
    const syncRes = personalizationService.syncMemoryConfigToGrokToml(Boolean(enabled));
    refreshActiveSessionPrompts();
    return { ...syncRes, state: nextState };
  });

  ipcMain.handle("personalization:list-photos", () => {
    const st = readDesktopState();
    return personalizationService.listReferencePhotos(st.personalization || {});
  });

  ipcMain.handle("personalization:pick-photo", async (event, kind = "portrait") => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const picked = await dialog.showOpenDialog(win, {
      title: kind === "fullbody" ? "选择全身参考照片" : "选择参考照片",
      properties: ["openFile"],
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    if (picked.canceled || !picked.filePaths?.[0]) {
      return { ok: false, canceled: true };
    }
    const st = readDesktopState();
    const prevPers = st.personalization || {};
    const fieldKey = kind === "fullbody" ? "fullBodyReferencePhoto" : "referencePhoto";
    const res = personalizationService.saveReferencePhotoFromFile(
      kind,
      picked.filePaths[0],
      prevPers[fieldKey]
    );
    if (!res.ok) return res;
    const nextPers = { ...prevPers, [fieldKey]: res.meta };
    const nextState = writeDesktopState({ personalization: nextPers });
    refreshActiveSessionPrompts();
    return {
      ok: true,
      photo: res.photo,
      photos: personalizationService.listReferencePhotos(nextPers),
      state: nextState,
    };
  });

  ipcMain.handle("personalization:delete-photo", (_, kind = "portrait") => {
    const st = readDesktopState();
    const prevPers = st.personalization || {};
    const fieldKey = kind === "fullbody" ? "fullBodyReferencePhoto" : "referencePhoto";
    personalizationService.deleteReferencePhoto(kind, prevPers[fieldKey]);
    const nextPers = { ...prevPers, [fieldKey]: null };
    const nextState = writeDesktopState({ personalization: nextPers });
    refreshActiveSessionPrompts();
    return {
      ok: true,
      photos: personalizationService.listReferencePhotos(nextPers),
      state: nextState,
    };
  });

  ipcMain.handle("personalization:read-agents-md", (_, projectCwd = "") =>
    personalizationService.readAgentsMd(projectCwd)
  );

  ipcMain.handle("personalization:write-agents-md", (_, content = "") => {
    const res = personalizationService.writeAgentsMd(content);
    if (res.ok) refreshActiveSessionPrompts();
    return res;
  });

  // --- Connections (Control This Mac Mobile PWA + QR, Control Other Devices, Real SSH) ---
  let remotePreferredModelId = "";
  let remotePreferredEffort = "";
  let remoteWebSearchMode = "auto";
  function checkRemoteSession(id) {
    if (isCodexSession(id)) throw new Error("Codex 会话仅在桌面端可用。");
    if (isTeamSession(id)) throw new Error("团队会话不在远程工作区中。");
  }

  connectionsService.setRuntimeHandlers({
    getStatus: async () => (bridge ? bridge.getStatus() : { running: false }),
    getActiveCwd: () => {
      const st = readDesktopState();
      return (Array.isArray(st.projects) && st.projects[0]) || REPO_ROOT;
    },
    getAccountInfo: async () => {
      const st = readDesktopState();
      let email = "";
      try {
        const auth = bridge ? await bridge.request("_x.ai/auth/info", {}) : null;
        email = auth?.email || auth?.result?.email || "";
      } catch {}
      return {
        displayName: st.profile?.displayName || os.userInfo().username || "S.T.A.R.K.",
        email: email || st.profile?.username || os.userInfo().username,
        avatarDataUrl: st.profile?.avatarDataUrl || null,
      };
    },
    getDesktopUiState: () => buildMobileDesktopUiState(),
    getWelcomeLogoFile: () => readActiveWelcomeLogoFile(),
    listModels: async () => {
      const models = readCachedModels();
      const firstId = models[0]?.modelId || "";
      if (!remotePreferredModelId || (models.length > 0 && !models.some((m) => m.modelId === remotePreferredModelId))) {
        remotePreferredModelId = firstId;
        remotePreferredEffort = models[0]?.defaultReasoningEffort || "";
      }
      return {
        models,
        currentModelId: remotePreferredModelId,
        reasoningEffort: remotePreferredEffort,
        webSearchMode: remoteWebSearchMode,
      };
    },
    listPlugins: async () => {
      const list = pluginService.getAllPluginsWithState();
      return (Array.isArray(list) ? list : []).map((p) => ({
        id: p.id,
        name: p.name,
        shortDesc: p.shortDesc || p.description || "",
        enabled: Boolean(p.enabled),
        kind: p.kind || "plugin",
      }));
    },
    togglePlugin: async (pluginId, enabled) => {
      const res = pluginService.togglePlugin(pluginId, Boolean(enabled));
      if (res.requiresRestart && bridge) {
        bridge.restart().catch(() => {});
      }
      return {
        plugins: (res.plugins || []).map((p) => ({
          id: p.id,
          name: p.name,
          shortDesc: p.shortDesc || p.description || "",
          enabled: Boolean(p.enabled),
          kind: p.kind || "plugin",
        })),
      };
    },
    listSkills: async () => {
      if (!bridge) return [];
      const st = readDesktopState();
      const cwd = (Array.isArray(st.projects) && st.projects[0]) || REPO_ROOT;
      const res = await bridge.request("_x.ai/skills/list", { cwd }).catch(() => null);
      const list = res?.result?.skills || res?.skills || [];
      return (Array.isArray(list) ? list : []).map((s) => ({
        name: s.name || s.id || "",
        description: s.description || "",
      })).filter((s) => s.name);
    },
    listSessions: async () => {
      if (!bridge) return [];
      const limit = 80 + Math.min(400, botService.botSessionIds().size);
      const res = await bridge.request("_x.ai/session/list", { limit }).catch(() => null);
      const list = res?.result?.sessions || res?.sessions || [];
      const st = readDesktopState();
      const sideSet = new Set(st.sideChatSessionIds || []);
      const archSet = new Set(st.archivedSessionIds || []);
      return list
        .filter((s) => s && s.sessionId && !isTeamSession(s.sessionId) && !sideSet.has(s.sessionId) && !archSet.has(s.sessionId))
        .slice(0, 80)
        .map((s) => ({
          ...s,
          modelId: sessionContextCache.get(s.sessionId)?.modelId || s.modelId,
          reasoningEffort: sessionContextCache.get(s.sessionId)?.reasoningEffort ?? s.reasoningEffort,
          projectRoot: st.threadProjects?.[s.sessionId] || s.projectRoot || s.cwd || "",
          title: st.threadTitles?.[s.sessionId] || s.title || s.sessionId?.slice(0, 8),
        }));
    },
    getSessionMessages: async (sessionId, cwd) => {
      checkRemoteSession(sessionId);
      return readSessionHistoryFromDisk(sessionId, cwd);
    },
    newSession: async (opts = {}) => {
      const st = readDesktopState();
      const sessionCwd = opts.cwd || (Array.isArray(st.projects) && st.projects[0]) || REPO_ROOT;
      const res = await bridge.request("session/new", {
        cwd: sessionCwd,
        mcpServers: [],
        _meta: buildAcpSessionMeta(st, { approvalMode: st.approvalMode }),
      });
      const scoped = scopeSessionResponseToActiveProvider(res);
      if (scoped?.sessionId) {
        await alignSessionModel(scoped.sessionId, res?.models?.currentModelId,
          scoped.models?.currentModelId, sessionCwd);
        loadedAcpSessions.add(scoped.sessionId);
        sessionContextCache.set(scoped.sessionId, {
          cwd: sessionCwd,
          modelId: scoped?.models?.currentModelId,
        });
        const initialTitle = String(opts.title || "").trim() || "新聊天";
        const nextTitles = { ...(st.threadTitles || {}), [scoped.sessionId]: initialTitle };
        writeDesktopState({ threadTitles: nextTitles });
        broadcast("connections:remote-chat-event", {
          type: "session_created",
          sessionId: scoped.sessionId,
          cwd: sessionCwd,
          title: initialTitle,
          modelId: scoped?.models?.currentModelId,
          updatedAt: new Date().toISOString(),
        });
      }
      return scoped;
    },
    setConfigOption: async (opts = {}) => {
      if (opts.sessionId && opts.configId && opts.configId !== "web_search") {
        checkRemoteSession(opts.sessionId);
        await queueSessionOption(opts);
      }
      if (opts.configId === "model" && typeof opts.value === "string") {
        remotePreferredModelId = opts.value;
        remotePreferredEffort = sessionContextCache.get(opts.sessionId)?.reasoningEffort
          ?? readCachedModels().find((m) => m.modelId === opts.value)?.defaultReasoningEffort ?? "";
      } else if (opts.configId === "reasoning_effort" && typeof opts.value === "string") {
        remotePreferredEffort = opts.value;
      } else if (opts.configId === "web_search" && typeof opts.value === "string") {
        remoteWebSearchMode = opts.value;
        return { ok: true, webSearchMode: remoteWebSearchMode };
      }
      return {
        ok: true,
        currentModelId: remotePreferredModelId,
        reasoningEffort: remotePreferredEffort,
        webSearchMode: remoteWebSearchMode,
      };
    },
    rewindSession,
    sendPrompt: trackPrompt(async (opts) => {
      if (selectWorkspaceModel.pending()) throw Error("正在切换模型，请稍后再试。");
      const sid = opts.sessionId;
      checkRemoteSession(sid);
      await pendingSessionConfig.get(sid);
      await ensureAcpSessionLoaded(sid);
      const cached = sessionContextCache.get(sid) || {};
      const st = readDesktopState();

      // Apply selected model & reasoning effort from mobile if changed
      const targetModel = opts.modelId || remotePreferredModelId;
      if (targetModel && targetModel !== cached.modelId) {
        await queueSessionOption({ sessionId: sid, configId: "model", value: targetModel });
      }
      const targetEffort =
        opts.reasoningEffort ??
        (typeof opts.deepThink === "boolean" ? (opts.deepThink ? "high" : "low") : remotePreferredEffort);
      if (targetEffort) {
        await queueSessionOption({ sessionId: sid, configId: "reasoning_effort", value: targetEffort });
      }

      // Update session title if still generic "新聊天"
      const curTitle = st.threadTitles?.[sid];
      const displayMsg = String(opts.displayText || opts.text || "").trim();
      let updatedTitle = curTitle;
      if (!curTitle || curTitle === "新聊天") {
        updatedTitle = displayMsg.slice(0, 44) || "远程对话";
        writeDesktopState({
          threadTitles: { ...(st.threadTitles || {}), [sid]: updatedTitle },
        });
      }

      // Build final prompt text including uploaded mobile files/photos
      let finalPrompt = String(opts.text || "").trim();
      const attachments = Array.isArray(opts.attachments) ? opts.attachments.filter(Boolean) : [];
      if (attachments.length > 0) {
        finalPrompt += `\n\n[用户从手机端上传了以下附件，请查看并结合回答]\n${attachments.map((p) => `- ${p}`).join("\n")}`;
      }
      const wsMode = opts.webSearchMode || remoteWebSearchMode;
      if (wsMode === "on" && !/联网|搜索/.test(finalPrompt)) {
        finalPrompt = `[联网搜索已强制开启，请优先检索最新网页资料]\n${finalPrompt}`;
      } else if (wsMode === "off") {
        finalPrompt = `[联网搜索已关闭，请勿发起联网检索]\n${finalPrompt}`;
      }

      const tsNow = Date.now();
      // Sync user message to Desktop UI immediately!
      broadcast("connections:remote-chat-event", {
        type: "user_message",
        sessionId: sid,
        cwd: cached.cwd || REPO_ROOT,
        title: updatedTitle,
        text: displayMsg,
        attachments,
        timestamp: tsNow,
      });
      // Also notify any other connected mobile devices
      connectionsService.broadcastUserMessage(sid, displayMsg, tsNow, cached.cwd || REPO_ROOT);

      try {
        const res = await bridge.request(
          "session/prompt",
          { sessionId: sid, prompt: [{ type: "text", text: finalPrompt }] },
          30 * 60 * 1000
        );
        broadcast("connections:remote-chat-event", { type: "turn_done", sessionId: sid });
        connectionsService.broadcastTurnDone(sid);
        return res;
      } catch (err) {
        broadcast("connections:remote-chat-event", { type: "turn_done", sessionId: sid });
        connectionsService.broadcastTurnDone(sid);
        throw err;
      }
    }),
    cancelSession: async (sessionId) => {
      checkRemoteSession(sessionId);
      await bridge.notify("session/cancel", { sessionId });
      broadcast("connections:remote-chat-event", { type: "turn_done", sessionId });
      connectionsService.broadcastTurnDone(sessionId);
      return { ok: true };
    },
    respondPermission: async (opts = {}) => {
      if (opts.rpcId >= CODEX_PERMISSION_BASE) return { ok: false };
      bridge.respondPermission(opts.rpcId, opts.optionId, opts.cancelled);
      broadcast("acp:permission-resolved", { rpcId: opts.rpcId });
      return { ok: true };
    },
    getGitStatus: async (cwd) => gitService.getStatus(cwd || REPO_ROOT),
  });

  ipcMain.handle("acp:read-session-history", (_, sessionId, cwd) => {
    if (isCodexSession(sessionId)) return codex.engine.readHistory(codex.get(sessionId).sessionId);
    return readSessionHistoryFromDisk(sessionId, cwd);
  });

  ipcMain.handle("connections:get-state", () => connectionsService.getState());
  ipcMain.handle("connections:start-server", (_, port) => connectionsService.startServer(port));
  ipcMain.handle("connections:stop-server", () => connectionsService.stopServer());
  ipcMain.handle("connections:create-pairing", (_, accessMode, renewId) =>
    connectionsService.createPairingSession(accessMode, renewId)
  );
  ipcMain.handle("connections:update-server-config", (_, patch) =>
    connectionsService.updateServerConfig(patch)
  );
  ipcMain.handle("connections:start-tunnel", () => connectionsService.startTunnel());
  ipcMain.handle("connections:stop-tunnel", () => connectionsService.stopTunnel());
  ipcMain.handle("connections:update-paired-device", (_, id, patch) =>
    connectionsService.updatePairedDevice(id, patch)
  );
  ipcMain.handle("connections:revoke-paired-device", (_, id) =>
    connectionsService.revokePairedDevice(id)
  );
  ipcMain.handle("connections:add-controlled-device", (_, input) =>
    connectionsService.addControlledDevice(input)
  );
  ipcMain.handle("connections:probe-controlled-device", (_, id) =>
    connectionsService.probeControlledDevice(id)
  );
  ipcMain.handle("connections:exec-controlled-shell", (_, id, command) =>
    connectionsService.execControlledDeviceShell(id, command)
  );
  ipcMain.handle("connections:remove-controlled-device", (_, id) =>
    connectionsService.removeControlledDevice(id)
  );
  ipcMain.handle("connections:ssh-save", (_, input) => connectionsService.saveSshHost(input));
  ipcMain.handle("connections:ssh-delete", (_, id) => connectionsService.deleteSshHost(id));
  ipcMain.handle("connections:ssh-test", (_, id) => connectionsService.testSshHost(id));
  ipcMain.handle("connections:ssh-exec", (_, id, command, remoteCwd) =>
    connectionsService.execSshCommand(id, command, remoteCwd)
  );
  ipcMain.handle("connections:ssh-import-config", () => connectionsService.importFromSshConfig());
  ipcMain.handle("connections:ssh-pick-key", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const picked = await dialog.showOpenDialog(win, {
      title: "选择 SSH 私钥文件",
      defaultPath: path.join(os.homedir(), ".ssh"),
      properties: ["openFile", "showHiddenFiles"],
    });
    if (picked.canceled || !picked.filePaths?.[0]) return null;
    return picked.filePaths[0];
  });

  // --- Mini Interface & Companions (Codex Pet v1/v2 + Floating Transparent Window) ---
  function notifyMiniStatusChanged() {
    const open = Boolean(miniCompanionWin && !miniCompanionWin.isDestroyed() && miniCompanionWin.isVisible());
    broadcast("companion:status", { open });
  }

  function createOrShowMiniCompanionWindow(focusIt = true) {
    const st = readDesktopState();
    const compCfg = st.companion || {};
    if (miniCompanionWin && !miniCompanionWin.isDestroyed()) {
      try {
        if (process.platform === "darwin") {
          miniCompanionWin.setVisibleOnAllWorkspaces(true);
        }
        miniCompanionWin.setAlwaysOnTop(compCfg.alwaysOnTop !== false, "floating");
      } catch {}
      miniCompanionWin.show();
      miniCompanionWin.moveTop();
      if (focusIt) miniCompanionWin.focus();
      miniCompanionWin.webContents.send("companion:config-updated", compCfg);
      notifyMiniStatusChanged();
      return { ok: true, open: true };
    }

    // Place on the exact display where the main S.T.A.R.K. window or cursor currently lives
    const mainWin = Array.from(windows).find((w) => w && !w.isDestroyed());
    const targetDisplay = mainWin
      ? screen.getDisplayMatching(mainWin.getBounds())
      : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const workArea = (targetDisplay || screen.getPrimaryDisplay()).workArea;

    const winW = 360;
    const winH = 260;
    const x = Math.round(workArea.x + workArea.width - winW - 44);
    const y = Math.round(workArea.y + 42);

    const win = new BrowserWindow({
      width: winW,
      height: winH,
      x,
      y,
      transparent: true,
      frame: false,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: compCfg.alwaysOnTop !== false,
      show: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    if (process.platform === "darwin") {
      try {
        win.setVisibleOnAllWorkspaces(true);
        win.setAlwaysOnTop(compCfg.alwaysOnTop !== false, "floating");
      } catch {}
    }

    miniCompanionWin = win;

    if (process.env.ELECTRON_DEV === "1") {
      win.loadURL("http://localhost:5178/?mode=mini-companion");
    } else {
      win.loadFile(path.join(DESKTOP_ROOT, "dist", "index.html"), {
        query: { mode: "mini-companion" },
      });
    }

    const reveal = () => {
      if (win.isDestroyed()) return;
      try {
        win.setAlwaysOnTop(compCfg.alwaysOnTop !== false, "floating");
      } catch {}
      if (!win.isVisible()) win.show();
      win.moveTop();
      if (focusIt) win.focus();
      win.webContents.send("companion:config-updated", compCfg);
      win.webContents.send("companion:activity", lastCompanionActivity);
      notifyMiniStatusChanged();
    };

    win.webContents.once("did-finish-load", reveal);
    win.once("ready-to-show", reveal);
    win.webContents.on("did-fail-load", (_e, code, desc) => {
      console.error("[mini-companion] failed to load:", code, desc);
    });

    win.on("closed", () => {
      if (miniCompanionWin === win) miniCompanionWin = null;
      notifyMiniStatusChanged();
    });

    notifyMiniStatusChanged();
    return { ok: true, open: true };
  }

  function hideMiniCompanionWindow() {
    if (miniCompanionWin && !miniCompanionWin.isDestroyed()) {
      miniCompanionWin.close();
      miniCompanionWin = null;
    }
    notifyMiniStatusChanged();
    return { ok: true, open: false };
  }

  function toggleMiniCompanionWindow() {
    if (miniCompanionWin && !miniCompanionWin.isDestroyed() && miniCompanionWin.isVisible()) {
      if (miniCompanionWin.isFocused()) {
        return hideMiniCompanionWindow();
      }
      miniCompanionWin.show();
      miniCompanionWin.focus();
      return { ok: true, open: true };
    }
    return createOrShowMiniCompanionWindow(true);
  }

  function syncMiniCompanionShortcut(compCfg) {
    if (registeredCompanionShortcut) {
      try {
        globalShortcut.unregister(registeredCompanionShortcut);
      } catch {}
      registeredCompanionShortcut = null;
    }
    if (!compCfg || compCfg.shortcutEnabled === false) return { ok: true };
    const acc = String(compCfg.shortcut || "Alt+Space").trim();
    if (!acc) return { ok: true };
    try {
      const ok = globalShortcut.register(acc, () => {
        toggleMiniCompanionWindow();
      });
      if (ok) registeredCompanionShortcut = acc;
      return { ok, shortcut: acc };
    } catch {
      return { ok: false, shortcut: acc };
    }
  }

  // Expose shortcut sync for app startup
  global.__syncMiniCompanionShortcut = syncMiniCompanionShortcut;

  ipcMain.handle("companion:list", () => companionService.listCompanions());
  ipcMain.handle("companion:import-folder", async (evt) => {
    const owner = BrowserWindow.fromWebContents(evt.sender);
    const res = await dialog.showOpenDialog(owner, {
      properties: ["openDirectory"],
      title: "导入开源 Codex Pet / 智能伙伴文件夹（含 pet.json 与精灵图）",
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    const imported = companionService.importPetFolder(res.filePaths[0]);
    if (imported.ok && miniCompanionWin && !miniCompanionWin.isDestroyed()) {
      miniCompanionWin.webContents.send("companion:list-updated");
    }
    return imported;
  });
  ipcMain.handle("companion:create-custom", (_, input) => {
    const res = companionService.createCustomCompanion(input || {});
    if (res.ok && miniCompanionWin && !miniCompanionWin.isDestroyed()) {
      miniCompanionWin.webContents.send("companion:list-updated");
    }
    return res;
  });
  ipcMain.handle("companion:delete", (_, id) => {
    const res = companionService.deleteCustomCompanion(id);
    if (res.ok && miniCompanionWin && !miniCompanionWin.isDestroyed()) {
      miniCompanionWin.webContents.send("companion:list-updated");
    }
    return res;
  });
  ipcMain.handle("companion:open-dir", () => {
    fs.mkdirSync(companionService.STARK_PETS_DIR, { recursive: true });
    shell.openPath(companionService.STARK_PETS_DIR);
    return { ok: true, path: companionService.STARK_PETS_DIR };
  });
  ipcMain.handle("companion:toggle-mini", (_, forceState) => {
    if (forceState === true) return createOrShowMiniCompanionWindow(true);
    if (forceState === false) return hideMiniCompanionWindow();
    if (miniCompanionWin && !miniCompanionWin.isDestroyed() && miniCompanionWin.isVisible()) {
      return hideMiniCompanionWindow();
    }
    return createOrShowMiniCompanionWindow(true);
  });
  ipcMain.handle("companion:get-mini-status", () => ({
    open: Boolean(miniCompanionWin && !miniCompanionWin.isDestroyed() && miniCompanionWin.isVisible()),
  }));
  ipcMain.handle("companion:get-mini-bounds", () => {
    if (!miniCompanionWin || miniCompanionWin.isDestroyed()) return null;
    return miniCompanionWin.getBounds();
  });
  ipcMain.on("companion:move-mini", (_, x, y) => {
    if (!miniCompanionWin || miniCompanionWin.isDestroyed()) return;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const b = miniCompanionWin.getBounds();
      miniCompanionWin.setBounds({ x: Math.round(x), y: Math.round(y), width: b.width, height: b.height }, false);
    }
  });
  ipcMain.on("companion:resize-mini", (_, height) => {
    if (!miniCompanionWin || miniCompanionWin.isDestroyed()) return;
    const h = Math.max(110, Math.min(540, Math.round(Number(height) || 260)));
    const b = miniCompanionWin.getBounds();
    if (Math.abs(b.height - h) >= 4) {
      miniCompanionWin.setBounds({ x: b.x, y: b.y, width: b.width, height: h }, false);
    }
  });
  ipcMain.handle("companion:sync-config", (_, compCfg) => {
    syncMiniCompanionShortcut(compCfg);
    if (miniCompanionWin && !miniCompanionWin.isDestroyed()) {
      try {
        miniCompanionWin.setAlwaysOnTop(compCfg?.alwaysOnTop !== false, "floating");
      } catch {}
      miniCompanionWin.webContents.send("companion:config-updated", compCfg);
    }
    return { ok: true };
  });
  ipcMain.handle("companion:broadcast-activity", (_, activity) => {
    lastCompanionActivity = activity || { state: "idle", label: "" };
    if (miniCompanionWin && !miniCompanionWin.isDestroyed()) {
      miniCompanionWin.webContents.send("companion:activity", lastCompanionActivity);
    }
    return { ok: true };
  });
  ipcMain.handle("companion:send-prompt", (_, text) => {
    const clean = String(text || "").trim();
    if (!clean) return { ok: false };
    focusPrimaryWindow();
    broadcast("companion:action", { type: "send-prompt", text: clean });
    return { ok: true };
  });
  ipcMain.handle("companion:trigger-voice", () => {
    focusPrimaryWindow();
    broadcast("companion:action", { type: "trigger-voice" });
    return { ok: true };
  });
  ipcMain.handle("companion:focus-main", (_, opts = {}) => {
    focusPrimaryWindow();
    if (opts?.sessionId) {
      broadcast("companion:action", { type: "select-thread", sessionId: opts.sessionId });
    } else if (opts?.openNewChat) {
      broadcast("companion:action", { type: "new-chat" });
    } else if (opts?.openSettings) {
      broadcast("companion:action", { type: "open-settings", section: opts.section || "companion" });
    }
    return { ok: true };
  });

  // --- Freedive (Powered by open-source walidboulanouar/freefall + Auto-Updater + Floating Overlay) ---
  function getFreedivePermissions() {
    if (process.platform === "win32") return undefined;
    if (process.platform !== "darwin") {
      return { screen: true, accessibility: true, microphone: true };
    }
    let screenGranted = false;
    let accessibilityGranted = false;
    let micGranted = false;
    try {
      screenGranted = systemPreferences.getMediaAccessStatus("screen") === "granted";
    } catch {}
    try {
      accessibilityGranted = Boolean(systemPreferences.isTrustedAccessibilityClient(false));
    } catch {}
    try {
      micGranted = systemPreferences.getMediaAccessStatus("microphone") === "granted";
    } catch {}
    return {
      screen: screenGranted,
      accessibility: accessibilityGranted,
      microphone: micGranted,
    };
  }

  function getFreediveEngineStatus() {
    const starkAppPath = process.execPath.includes(".app/Contents/MacOS/")
      ? process.execPath.replace(/\/Contents\/MacOS\/.*$/, "")
      : null;
    return {
      ...freefallService.getStatus(),
      starkAppPath,
      permissions: getFreedivePermissions(),
    };
  }

  function isFreediveActive() {
    return Boolean(
      freediveSseClients.size > 0 ||
        freediveLaunching ||
        (skydiveOverlayWin && !skydiveOverlayWin.isDestroyed() && skydiveOverlayWin.isVisible())
    );
  }

  function pushFreediveSse(type, payload) {
    if (freediveSseClients.size === 0) return;
    const frame = `data: ${JSON.stringify({ type, payload })}\n\n`;
    for (const res of Array.from(freediveSseClients)) {
      try {
        res.write(frame);
      } catch {
        freediveSseClients.delete(res);
      }
    }
  }

  async function requestFreedivePermission(kind) {
    if (process.platform === "darwin") {
      if (kind === "screen") {
        try {
          await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1, height: 1 } });
        } catch {}
        await shell
          .openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")
          .catch(() => {});
      } else if (kind === "accessibility") {
        try {
          systemPreferences.isTrustedAccessibilityClient(true);
        } catch {}
        await shell
          .openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
          .catch(() => {});
      } else if (kind === "microphone") {
        try {
          await systemPreferences.askForMediaAccess("microphone");
        } catch {}
      }
    }
    notifySkydiveStatus();
    return { ok: true, permissions: getFreedivePermissions() };
  }

  function executeFreediveTask(text) {
    const st = readDesktopState();
    const providerStore = providerService.readProvidersStore();
    const res = freefallService.runTask({
      text,
      skydiveCfg: st.skydive || {},
      providerProxy: providerHeaderProxy,
      deepSeekBot,
      computerUse: st.computerUse,
      providerStore,
      onEvent: (ev) => {
        broadcast("skydive:task-event", ev);
        pushFreediveSse("task-event", ev);
        if (skydiveOverlayWin && !skydiveOverlayWin.isDestroyed()) {
          skydiveOverlayWin.webContents.send("skydive:task-event", ev);
        }
        if (ev.type === "exit") notifySkydiveStatus();
      },
    });
    notifySkydiveStatus();
    return res;
  }

  async function executeFreediveInstallUpdate() {
    const res = await freefallService.installOrUpdate((prog) => {
      broadcast("skydive:update-progress", prog);
      pushFreediveSse("update-progress", prog);
      if (skydiveOverlayWin && !skydiveOverlayWin.isDestroyed()) {
        skydiveOverlayWin.webContents.send("skydive:update-progress", prog);
      }
    });
    notifySkydiveStatus();
    return res;
  }

  function ensureFreediveBridgeStarted() {
    if (freediveBridgeServer && freediveBridgePort) {
      return Promise.resolve({ port: freediveBridgePort, token: freediveBridgeToken });
    }
    return new Promise((resolve, reject) => {
      freediveBridgeToken = crypto.randomBytes(32).toString("hex");
      const server = http.createServer((req, res) => {
        const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
        const authHeader = String(req.headers.authorization || "");
        const queryToken = parsedUrl.searchParams.get("token") || "";
        const valid =
          authHeader === `Bearer ${freediveBridgeToken}` || queryToken === freediveBridgeToken;
        if (!valid) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "unauthorized" }));
          return;
        }

        const sendJson = (status, body) => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(body));
        };

        const readBody = () =>
          new Promise((r) => {
            let buf = "";
            req.on("data", (c) => {
              buf += String(c || "");
              if (buf.length > 1024 * 1024) buf = buf.slice(0, 1024 * 1024);
            });
            req.on("end", () => {
              try {
                r(buf ? JSON.parse(buf) : {});
              } catch {
                r({});
              }
            });
          });

        if (req.method === "GET" && parsedUrl.pathname === "/events") {
          res.writeHead(200, {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
          });
          res.write("\n");
          freediveSseClients.add(res);
          freediveLaunching = false;
          if (freediveLaunchTimer) {
            clearTimeout(freediveLaunchTimer);
            freediveLaunchTimer = null;
          }
          notifySkydiveStatus();
          const st = readDesktopState();
          res.write(
            `data: ${JSON.stringify({ type: "config-updated", payload: st.skydive || {} })}\n\n`
          );
          req.on("close", () => {
            freediveSseClients.delete(res);
            if (freediveSseClients.size === 0) {
              freefallService.stopTask();
            }
            notifySkydiveStatus();
          });
          return;
        }

        if (req.method === "GET" && parsedUrl.pathname === "/status") {
          return sendJson(200, {
            active: isFreediveActive(),
            engine: getFreediveEngineStatus(),
          });
        }

        if (req.method === "GET" && parsedUrl.pathname === "/state") {
          const st = readDesktopState();
          return sendJson(200, {
            theme: st.theme || "light",
            skydive: st.skydive || {},
            dockIconPath: resolveFreediveDockIconPath(st),
          });
        }

        if (req.method === "POST" && parsedUrl.pathname === "/run-task") {
          readBody().then((body) => {
            const out = executeFreediveTask(body?.text || "");
            sendJson(200, out);
          });
          return;
        }

        if (req.method === "POST" && parsedUrl.pathname === "/stop-task") {
          const out = freefallService.stopTask();
          notifySkydiveStatus();
          return sendJson(200, out);
        }

        if (req.method === "POST" && parsedUrl.pathname === "/confirm-response") {
          readBody().then((body) => {
            const out = freefallService.respondConfirm(Boolean(body?.allow));
            sendJson(200, out);
          });
          return;
        }

        if (req.method === "POST" && parsedUrl.pathname === "/install-update") {
          executeFreediveInstallUpdate()
            .then((out) => sendJson(200, out))
            .catch((e) => sendJson(500, { ok: false, error: e?.message || "更新失败" }));
          return;
        }

        if (req.method === "POST" && parsedUrl.pathname === "/request-permission") {
          readBody().then((body) => {
            requestFreedivePermission(body?.kind || "screen")
              .then((out) => sendJson(200, out))
              .catch((e) => sendJson(500, { ok: false, error: e?.message || "授权失败" }));
          });
          return;
        }

        if (req.method === "POST" && parsedUrl.pathname === "/closed") {
          freediveLaunching = false;
          freefallService.stopTask();
          notifySkydiveStatus();
          return sendJson(200, { ok: true });
        }

        sendJson(404, { ok: false, error: "not_found" });
      });

      server.on("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        freediveBridgeServer = server;
        freediveBridgePort = addr.port;
        try {
          fs.mkdirSync(STATE_DIR, { recursive: true });
          fs.writeFileSync(
            FREEDIVE_BRIDGE_FILE,
            JSON.stringify({ port: freediveBridgePort, token: freediveBridgeToken, pid: process.pid }),
            { encoding: "utf8", mode: 0o600 }
          );
        } catch {}
        resolve({ port: freediveBridgePort, token: freediveBridgeToken });
      });
    });
  }

  function notifySkydiveStatus() {
    const active = isFreediveActive();
    const engine = getFreediveEngineStatus();
    broadcast("skydive:status", { active, engine });
    pushFreediveSse("status", { active, engine });
    if (skydiveOverlayWin && !skydiveOverlayWin.isDestroyed()) {
      skydiveOverlayWin.webContents.send("skydive:status", { active, engine });
    }
  }

  function openSkydiveOverlay() {
    // Prefer dedicated Freedive.app on macOS so S.T.A.R.K. and Freedive show as two separate Dock icons
    // (1:1 Codex + Skydive experience), while tasks run through S.T.A.R.K.'s granted permissions!
    if (process.platform === "darwin" && fs.existsSync(FREEDIVE_APP_PATH)) {
      ensureFreediveBridgeStarted()
        .then(() => {
          if (freediveSseClients.size > 0) {
            pushFreediveSse("focus", {});
            execFile("/usr/bin/open", ["-a", FREEDIVE_APP_PATH], () => {});
            notifySkydiveStatus();
            return;
          }
          freediveLaunching = true;
          if (freediveLaunchTimer) clearTimeout(freediveLaunchTimer);
          freediveLaunchTimer = setTimeout(() => {
            freediveLaunching = false;
            notifySkydiveStatus();
          }, 7000);
          notifySkydiveStatus();
          execFile("/usr/bin/open", ["-a", FREEDIVE_APP_PATH], (err) => {
            if (err) {
              freediveLaunching = false;
              notifySkydiveStatus();
            }
          });
        })
        .catch(() => {});
      return { ok: true, active: true };
    }

    const st = readDesktopState();
    const skydiveCfg = st.skydive || {};
    if (skydiveOverlayWin && !skydiveOverlayWin.isDestroyed()) {
      try {
        if (process.platform === "darwin") {
          skydiveOverlayWin.setVisibleOnAllWorkspaces(true);
        }
        skydiveOverlayWin.setAlwaysOnTop(true, "floating");
      } catch {}
      skydiveOverlayWin.show();
      skydiveOverlayWin.moveTop();
      skydiveOverlayWin.focus();
      notifySkydiveStatus();
      return { ok: true, active: true };
    }

    const mainWin = Array.from(windows).find((w) => w && !w.isDestroyed());
    const targetDisplay = mainWin
      ? screen.getDisplayMatching(mainWin.getBounds())
      : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const workArea = (targetDisplay || screen.getPrimaryDisplay()).workArea;

    const winW = 360;
    const winH = 240;
    const x = Math.round(workArea.x + workArea.width - winW - 28);
    const y = Math.round(workArea.y + 8);

    const win = new BrowserWindow({
      width: winW,
      height: winH,
      x,
      y,
      transparent: true,
      frame: false,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    if (process.platform === "darwin") {
      try {
        win.setVisibleOnAllWorkspaces(true);
        win.setAlwaysOnTop(true, "floating");
      } catch {}
    }

    skydiveOverlayWin = win;

    if (process.env.ELECTRON_DEV === "1") {
      win.loadURL("http://localhost:5178/?mode=skydive-overlay");
    } else {
      win.loadFile(path.join(DESKTOP_ROOT, "dist", "index.html"), {
        query: { mode: "skydive-overlay" },
      });
    }

    const reveal = () => {
      if (win.isDestroyed()) return;
      try {
        win.setAlwaysOnTop(true, "floating");
      } catch {}
      if (!win.isVisible()) win.show();
      win.moveTop();
      win.focus();
      win.webContents.send("skydive:config-updated", skydiveCfg);
      notifySkydiveStatus();
    };

    win.webContents.once("did-finish-load", reveal);
    win.once("ready-to-show", reveal);
    win.on("closed", () => {
      if (skydiveOverlayWin !== win) return;
      skydiveOverlayWin = null;
      freefallService.stopTask();
      notifySkydiveStatus();
    });

    notifySkydiveStatus();
    return { ok: true, active: true };
  }

  function closeSkydiveOverlay() {
    freefallService.stopTask();
    freediveLaunching = false;
    if (freediveLaunchTimer) {
      clearTimeout(freediveLaunchTimer);
      freediveLaunchTimer = null;
    }
    if (freediveSseClients.size > 0) {
      pushFreediveSse("quit", {});
      for (const res of Array.from(freediveSseClients)) {
        try {
          res.end();
        } catch {}
      }
      freediveSseClients.clear();
    }
    if (process.platform === "darwin") {
      execFile("/usr/bin/pkill", ["-f", "Freedive\\.app/Contents/MacOS/Electron"], () => {});
    }
    if (skydiveOverlayWin && !skydiveOverlayWin.isDestroyed()) {
      skydiveOverlayWin.close();
      skydiveOverlayWin = null;
    }
    notifySkydiveStatus();
    return { ok: true, active: false };
  }

  function syncSkydiveShortcut(skydiveCfg) {
    const raw = String(skydiveCfg?.hotkey || "none").trim();
    const next = raw && raw !== "none" ? raw : null;
    const previous = registeredSkydiveShortcut;
    if (previous === next) return { ok: true };
    const failure = { ok: false, hotkey: raw, error: "快捷键无效或已被占用，请换一个组合。" };
    let added = false;
    try {
      if (next) {
        added = globalShortcut.register(next, () => {
          if (isFreediveActive()) closeSkydiveOverlay();
          else openSkydiveOverlay();
        });
        if (!added) return failure;
      }
      if (previous) globalShortcut.unregister(previous);
      registeredSkydiveShortcut = next;
      return { ok: true, hotkey: raw };
    } catch {
      if (added) {
        try { globalShortcut.unregister(next); } catch {}
      }
      return failure;
    }
  }

  global.__syncSkydiveShortcut = syncSkydiveShortcut;

  async function runSkydiveAutoUpdateCheck() {
    try {
      const st = readDesktopState();
      if (st.skydive?.autoUpdate === false) return;
      const cur = freefallService.getStatus();
      if (!cur.supported) return;
      const checked = await freefallService.checkForUpdate();
      notifySkydiveStatus();
      if (checked.ok && cur.installed && checked.hasUpdate) {
        await executeFreediveInstallUpdate();
      }
    } catch {}
  }

  global.__runSkydiveAutoUpdateCheck = runSkydiveAutoUpdateCheck;

  // Pre-start the Freedive localhost bridge so Freedive.app can connect immediately even if launched from Dock
  if (process.platform === "darwin") ensureFreediveBridgeStarted().catch(() => {});

  ipcMain.handle("skydive:status", () => ({
    active: isFreediveActive(),
    engine: getFreediveEngineStatus(),
  }));
  ipcMain.handle("skydive:request-permission", async (_, kind) => requestFreedivePermission(kind));
  ipcMain.handle("skydive:toggle", (_, forceState) => {
    if (forceState === true) return openSkydiveOverlay();
    if (forceState === false) return closeSkydiveOverlay();
    if (isFreediveActive()) return closeSkydiveOverlay();
    return openSkydiveOverlay();
  });
  ipcMain.handle("skydive:sync-config", (_, skydiveCfg) => {
    const synced = syncSkydiveShortcut(skydiveCfg);
    if (!synced.ok) return synced;
    pushFreediveSse("config-updated", skydiveCfg);
    if (skydiveOverlayWin && !skydiveOverlayWin.isDestroyed()) {
      skydiveOverlayWin.webContents.send("skydive:config-updated", skydiveCfg);
    }
    return { ok: true };
  });
  ipcMain.handle("skydive:get-bounds", () => {
    if (!skydiveOverlayWin || skydiveOverlayWin.isDestroyed()) return null;
    return skydiveOverlayWin.getBounds();
  });
  ipcMain.on("skydive:move-overlay", (_, x, y) => {
    if (!skydiveOverlayWin || skydiveOverlayWin.isDestroyed()) return;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const b = skydiveOverlayWin.getBounds();
      skydiveOverlayWin.setBounds({ x: Math.round(x), y: Math.round(y), width: b.width, height: b.height }, false);
    }
  });
  ipcMain.handle("skydive:check-update", async () => {
    const res = await freefallService.checkForUpdate();
    notifySkydiveStatus();
    return res;
  });
  ipcMain.handle("skydive:install-update", async () => executeFreediveInstallUpdate());
  ipcMain.handle("skydive:run-task", (_, text) => executeFreediveTask(text));
  ipcMain.handle("skydive:confirm-response", (_, allow, confirmationId) => freefallService.respondConfirm(allow === true, confirmationId));
  ipcMain.handle("skydive:stop-task", () => {
    const res = freefallService.stopTask();
    notifySkydiveStatus();
    return res;
  });
  ipcMain.handle("skydive:clear-memory", () => freefallService.clearTaskMemory());
  ipcMain.handle("freedive-dock-icons:list", () => {
    const st = readDesktopState();
    return buildFreediveDockIconsPayload(st);
  });
  ipcMain.handle("freedive-dock-icons:save-custom", (_, input = {}) => {
    try {
      const rawDataUrl = String(input.pngDataUrl || "");
      const m = rawDataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return { ok: false, error: "无效的 PNG 图像数据" };
      const buf = Buffer.from(m[1], "base64");
      if (buf.length < 32 || buf.length > 16 * 1024 * 1024) {
        return { ok: false, error: "图像大小无效" };
      }
      if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
        return { ok: false, error: "非标准 PNG 文件头" };
      }
      fs.mkdirSync(FREEDIVE_DOCK_ICONS_DIR, { recursive: true });
      const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const fileName = `${id}.png`;
      const fullPath = path.join(FREEDIVE_DOCK_ICONS_DIR, fileName);
      fs.writeFileSync(fullPath, buf);
      const prev = readDesktopState();
      const prevSd = prev.skydive || {};
      const prevCustoms = Array.isArray(prevSd.customDockIcons) ? prevSd.customDockIcons : [];
      const iconEntry = {
        id,
        name: String(input.name || "Custom Icon").trim().slice(0, 48) || "Custom Icon",
        fileName,
        createdAt: Date.now(),
      };
      const nextState = writeDesktopState({
        skydive: {
          ...prevSd,
          dockIconId: id,
          customDockIcons: [iconEntry, ...prevCustoms].slice(0, 24),
        },
      });
      pushFreediveSse("dock-icon-updated", { iconPath: fullPath });
      return {
        ok: true,
        state: nextState,
        payload: buildFreediveDockIconsPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "保存 Freedive 程序坞图标失败" };
    }
  });
  ipcMain.handle("freedive-dock-icons:apply", (_, input = {}) => {
    try {
      const dockIconId =
        typeof input.dockIconId === "string" && input.dockIconId
          ? input.dockIconId
          : "builtin:freedive";
      const prev = readDesktopState();
      const nextState = writeDesktopState({
        skydive: {
          ...(prev.skydive || {}),
          dockIconId,
        },
      });
      const iconPath = resolveFreediveDockIconPath(nextState);
      pushFreediveSse("dock-icon-updated", { iconPath });
      return {
        ok: true,
        state: nextState,
        payload: buildFreediveDockIconsPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "切换 Freedive 程序坞图标失败" };
    }
  });
  ipcMain.handle("freedive-dock-icons:delete-custom", (_, id) => {
    try {
      const prev = readDesktopState();
      const prevSd = prev.skydive || {};
      const prevCustoms = Array.isArray(prevSd.customDockIcons) ? prevSd.customDockIcons : [];
      const target = prevCustoms.find((item) => item && item.id === id);
      if (target && target.fileName) {
        const fullPath = path.join(FREEDIVE_DOCK_ICONS_DIR, path.basename(target.fileName));
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      }
      const nextCustoms = prevCustoms.filter((item) => item && item.id !== id);
      const nextDockIconId = prevSd.dockIconId === id ? "builtin:freedive" : prevSd.dockIconId || "builtin:freedive";
      const nextState = writeDesktopState({
        skydive: {
          ...prevSd,
          dockIconId: nextDockIconId,
          customDockIcons: nextCustoms,
        },
      });
      const iconPath = resolveFreediveDockIconPath(nextState);
      pushFreediveSse("dock-icon-updated", { iconPath });
      return {
        ok: true,
        state: nextState,
        payload: buildFreediveDockIconsPayload(nextState),
      };
    } catch (e) {
      return { ok: false, error: e?.message || "删除 Freedive 程序坞图标失败" };
    }
  });
  ipcMain.handle("skydive:open-freefall-app", async () => {
    if (process.platform === "win32") return openSkydiveOverlay();
    const st = freefallService.getStatus();
    if (!st.installed || !st.appPath) return { ok: false, error: "尚未安装 Freefall.app" };
    await shell.openPath(st.appPath);
    return { ok: true };
  });
}

app.setName("S.T.A.R.K.");

app.on("web-contents-created", (_evt, contents) => {
  if (contents && contents.getType() === "webview") {
    browserBridge.attachWebContents(contents);
  }
});

app.whenReady().then(async () => {
  setupMenu();
  applyDockIconFromState(readDesktopState());

  // Ensure built-in MCP servers (including stark-browser) are synced into ~/.grok/config.toml before ACP boots
  try {
    const allPlugins = pluginService.getAllPluginsWithState();
    pluginService.syncManagedSkills(allPlugins);
    pluginService.syncManagedMcpToGrokConfig(allPlugins);
  } catch {
    // ignore startup sync error
  }

  // Quick providers and Freedive also use this route with a locally built agent.
  try {
    await providerHeaderProxy.start();
    syncProviderHeaderProxyRoutes();
  } catch (err) {
    console.error("[provider-header-proxy] failed to start:", err?.message || err);
  }

  // Start authenticated local loopback bridge for S.T.A.R.K. Built-in Browser MCP
  try {
    await browserBridge.start();
  } catch (err) {
    console.error("[browser-bridge] failed to start:", err?.message || err);
  }

  browserBridge.on("open-request", (payload) => broadcast("browser:open-request", payload));
  browserBridge.on("ai-activity", (payload) => broadcast("browser:ai-activity", payload));
  browserBridge.on("logs-updated", (payload) => broadcast("browser:logs-updated", payload));

  bridge = new AcpBridge(REPO_ROOT);
  codex = new CodexSessions({
    stateDir: STATE_DIR, broadcast,
    engine: new CodexEngine(codexLaunchOptions(REPO_ROOT, detectSystemProxyEnv())),
  });
  botRuntime = new BotRuntime({
    bridge, deepSeekBot, proxy: providerHeaderProxy, readStore: providerService.readProvidersStore, root: REPO_ROOT,
  });
  chiefService = new ChiefService({
    root: REPO_ROOT, broadcast,
    plan: opts => botRuntime.plan(opts),
    turn: opts => botRuntime.turn(opts),
  });

  bridge.on("notification", (payload) => {
    if (
      payload?.method === "session/update" &&
      payload?.params?.sessionId &&
      suppressedReplaySessions.has(payload.params.sessionId)
    ) {
      return;
    }
    broadcast("acp:notification", payload);
    const sid = payload?.params?.sessionId;
    if (!isTeamSession(sid)) {
      connectionsService.broadcastAcpNotification(payload);
    }
  });
  bridge.on("permission-request", (payload) => {
    const st = readDesktopState();
    const bot = botRuntime.sessions.get(payload.sessionId);
    if (bot?.planning) {
      bridge.respondPermission(payload.rpcId, null, true);
      return;
    }
    const mode = bot?.approvalMode || sessionContextCache.get(payload.sessionId)?.approvalMode || st.approvalMode;
    if (mode === "full" && payload && typeof payload.rpcId === "number") {
      const opts = Array.isArray(payload.options) ? payload.options : [];
      const allowOpt =
        opts.find((o) => String(o?.kind || "").includes("allow_always")) ||
        opts.find((o) => String(o?.kind || "").includes("allow"));
      if (allowOpt?.optionId) {
        bridge.respondPermission(payload.rpcId, allowOpt.optionId, false);
        return;
      }
    }
    broadcast("acp:permission-request", bot ? { ...payload, botSession: true } : payload);
    if (!bot && !isTeamSession(payload.sessionId)) connectionsService.notifyPermissionRequest(payload);
  });
  bridge.on("agent-request", (payload) => broadcast("acp:agent-request", payload));
  bridge.on("ready", () => {
    loadedAcpSessions.clear();
    broadcast("acp:status-changed", bridge.getStatus());
  });
  bridge.on("exit", () => {
    loadedAcpSessions.clear();
    broadcast("acp:status-changed", bridge.getStatus());
  });

  terminalService.on("data", (payload) => broadcast("terminal:data", payload));
  terminalService.on("exit", (payload) => broadcast("terminal:exit", payload));
  connectionsService.on("changed", (state) => broadcast("connections:updated", state));

  // Complete any pending switch before new sessions, remote requests or bots
  // can access the application. No live conversation is interrupted.
  await Promise.all([
    engineUpdates.activate(bridge, () => syncProviderHeaderProxyRoutes()),
    engineUpdates.activateCodex(codex.engine),
  ]);
  registerIpc();
  const bootConnState = connectionsService.getState();
  if (bootConnState.server.autoStart || bootConnState.pairedDevices.length > 0) {
    connectionsService.startServer(bootConnState.server.port).catch(() => {});
  }
  const bootState = readDesktopState();
  browserBridge.applySettings(bootState.browserSettings || {});
  createWindow(process.argv.includes("--configure-models") ? { settings: "providers" } : {});
  syncGlobalVoiceShortcuts(bootState.voice);
  if (typeof global.__syncMiniCompanionShortcut === "function") {
    global.__syncMiniCompanionShortcut(bootState.companion);
  }
  if (typeof global.__syncSkydiveShortcut === "function") {
    global.__syncSkydiveShortcut(bootState.skydive);
  }
  if (process.platform === "darwin" && typeof global.__runSkydiveAutoUpdateCheck === "function") {
    setTimeout(() => global.__runSkydiveAutoUpdateCheck(), 12000);
    skydiveAutoUpdateTimer = setInterval(() => global.__runSkydiveAutoUpdateCheck(), 6 * 60 * 60 * 1000);
  }

  bridge.ensureStarted().catch(() => {
    broadcast("acp:status-changed", bridge.getStatus());
  });
  engineUpdates.schedule(bridge.binaryPath, codex.engine.binaryPath);

  app.on("activate", () => {
    if (windows.size === 0) createWindow();
  });
});

app.on("before-quit", () => {
  engineUpdates.dispose();
  void usageWorker.shutdown();
  try {
    if (skydiveAutoUpdateTimer) {
      clearInterval(skydiveAutoUpdateTimer);
      skydiveAutoUpdateTimer = null;
    }
    freefallService.stopTask();
    for (const res of Array.from(freediveSseClients)) {
      try {
        res.write(`data: ${JSON.stringify({ type: "quit", payload: {} })}\n\n`);
        res.end();
      } catch {}
    }
    freediveSseClients.clear();
    if (freediveBridgeServer) {
      try {
        freediveBridgeServer.close();
      } catch {}
      freediveBridgeServer = null;
    }
    if (process.platform === "darwin") {
      execFile("/usr/bin/pkill", ["-f", "Freedive\\.app/Contents/MacOS/Electron"], () => {});
    }
    if (skydiveOverlayWin && !skydiveOverlayWin.isDestroyed()) {
      skydiveOverlayWin.destroy();
      skydiveOverlayWin = null;
    }
  } catch {}
  try {
    if (miniCompanionWin && !miniCompanionWin.isDestroyed()) {
      miniCompanionWin.destroy();
      miniCompanionWin = null;
    }
  } catch {}
  try {
    globalShortcut.unregisterAll();
  } catch {
    // ignore
  }
  try {
    providerService.setBaseUrlRewriter(null);
    providerService.syncProvidersToGrokConfig(providerService.readProvidersStore());
  } catch {
    // ignore shutdown restore error
  }
  providerHeaderProxy.stop();
  deepSeekBot.shutdown();
  browserBridge.stop();
  connectionsService.stopServer().catch(() => {});
  terminalService.killAll();
  codex?.engine.shutdown();
  if (bridge) bridge.shutdown();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
