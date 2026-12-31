import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AppInfo,
  AppMode,
  ApprovalMode,
  AssistantTimelineBlock,
  AuthInfo,
  AutomationTask,
  BackendStatus,
  BotTeamState,
  ChatMessage,
  CustomizableNavTab,
  DesktopState,
  EffectiveTheme,
  ExecMode,
  GitRepoStatus,
  GitWorktreeItem,
  LocalAgentItem,
  MainNavTab,
  ManagedPlugin,
  McpServerItem,
  ModelOption,
  PermissionRequest,
  PlanEntry,
  PluginItem,
  PowertoolsConfig,
  PowertoolsFullState,
  PowertoolsUpdateCheckResult,
  QuoteComment,
  RightPaneMode,
  SideChatRecord,
  SideTab,
  SkillItem,
  ThemeMode,
  ThreadSummary,
  ToolCallItem,
  UserProfile,
} from "./types";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { WelcomeView } from "./components/WelcomeView";
import { MessageStream } from "./components/MessageStream";
import { applyRemoteRewind, beforeMessage, rewindRequest } from "./utils/messageRevision";
import { readContextWindow } from "./utils/contextWindow";
import { FridayCursorStage } from "./components/FridayCursorStage";
import { PermissionBar } from "./components/PermissionBar";
import { Composer } from "./components/Composer";
import { SummaryDrawer, type SummarySubagentItem } from "./components/SummaryDrawer";
import { SideWorkspace } from "./components/SideWorkspace";
import { SettingsPage } from "./components/SettingsPage";
import { EngineUpdateNotice, useEngineUpdates } from "./components/EngineUpdates";
import { SketchModal } from "./components/SketchModal";
import { ProfilePage } from "./components/ProfilePage";
import { StarkBotView, type ChatDraft } from "./components/StarkBotView";
import { effortAfterSwitch, effortCatalog } from "./components/effort/levels";
import { SliderPreferences } from "./components/effort/SliderPreferences";
import { applySelection, pendingSelection, rememberSelection, selectionFor } from "./components/effort/session";
import { I18nProvider, resolveLanguageCode, translateRaw } from "./i18n";
import { baseName, normPath } from "./projectPath";
import { desktopModifier, nativeNewWindowShortcut } from "./desktopShortcuts";
import { QuickSwitch } from "./components/QuickSwitch";
import { useWorkspaceDraft } from "./useWorkspaceDraft";
import { sessionEngine, useChatEngine } from "./useChatEngine";
import {
  AgentsView,
  AutomationsView,
  FullReviewView,
  HealthView,
  LibraryView,
  SitesView,
} from "./components/SecondaryViews";
import { PluginsMarketplaceView } from "./components/PluginsMarketplaceView";
import { BalanceWhaleWidget, ClaudeHudBar } from "./components/PluginRuntimeWidgets";
import { PowertoolsPage, type PowertoolsPageTab } from "./components/PowertoolsPage";
import { PowertoolsStyleController } from "./components/PowertoolsRuntime";
import { AppearanceRuntimeController } from "./components/AppearanceRuntimeController";
import { DEFAULT_APPEARANCE_CONFIG } from "./appearance/catalog";
import { DEFAULT_VOICE_CONFIG, matchesAccelerator, normalizeVoiceConfig } from "./voice/voiceUtils";
import {
  DEFAULT_NOTIFICATION_CONFIG,
  isConversationalQuestion,
  normalizeNotificationConfig,
  stripMarkdownForNotification,
} from "./notifications/notificationUtils";

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const BOOST_SUFFIX_ON =
  "（补充偏好：这次如果适合拆分任务，优先考虑用子智能体并行推进；拆分没有收益时不必勉强使用。）";
const BOOST_SUFFIX_OFF =
  "（恢复默认：不必特意优先使用子智能体，按任务需要正常判断即可。）";

const DEFAULT_STATE: DesktopState = {
  theme: "light",
  logoSeries: "si",
  logoVariant: "auto",
  dockIconId: "builtin:si",
  dockIconTone: "dark",
  customDockIcons: [],
  welcomeLogoId: null,
  welcomeLogoScale: 100,
  customWelcomeLogos: [],
  appearance: DEFAULT_APPEARANCE_CONFIG,
  voice: DEFAULT_VOICE_CONFIG,
  projects: [],
  pinnedProjects: [],
  pinnedSessionIds: [],
  archivedSessionIds: [],
  unreadSessionIds: [],
  threadTitles: {},
  threadProjects: {},
  threadSections: {},
  sections: [],
  approvalMode: "ask",
  execMode: "local",
  customInstructions: "",
  notificationsEnabled: true,
  notifications: DEFAULT_NOTIFICATION_CONFIG,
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

export const App: React.FC = () => {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [desktopState, setDesktopState] = useState<DesktopState>(DEFAULT_STATE);
  const [effectiveTheme, setEffectiveTheme] = useState<EffectiveTheme>("light");

  const [appMode, setAppMode] = useState<AppMode>("stark");
  const [quickSwitchOpen, setQuickSwitchOpen] = useState(false);
  const appModeRef = useRef<AppMode>("stark");
  appModeRef.current = appMode;
  const lastSessionByModeRef = useRef<{ stark: string | null; friday: string | null }>({
    stark: null,
    friday: null,
  });
  const [botTeam, setBotTeam] = useState<BotTeamState>({ version: 1, bots: [], groups: [] });
  const botDraftCache = useRef<Record<string, ChatDraft>>({});
  const [selectedBotTarget, setSelectedBotTarget] = useState<{ scope: "bot" | "group"; id: string }>({
    scope: "bot",
    id: "chief",
  });
  const [botRunningMap, setBotRunningMap] = useState<Record<string, boolean>>({});
  const [externalDsBot, setExternalDsBot] = useState<{ found: boolean; count: number; path: string | null }>({
    found: false,
    count: 0,
    path: null,
  });
  const [botModalRequest, setBotModalRequest] = useState<"none" | "new-bot" | "new-group" | "team-memory">("none");

  const [initialSettings] = useState(() => {
    const section = new URLSearchParams(location.search).get("settings");
    return section === "providers" || section === "about" ? section : null;
  });
  const [settingsOpen, setSettingsOpen] = useState(Boolean(initialSettings));
  const [settingsSection, setSettingsSection] = useState<string>(initialSettings || "account");
  const engineUpdates = useEngineUpdates();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeNav, setActiveNav] = useState<MainNavTab>("chat");
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryPinned, setSummaryPinned] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("stark.summaryPinned") === "1";
    } catch {
      return false;
    }
  });
  const chatSurfaceRef = useRef<HTMLDivElement>(null);
  const prevSurfaceNarrowRef = useRef<boolean>(false);
  const [sketchOpen, setSketchOpen] = useState(false);
  const [companionOpen, setCompanionOpen] = useState(false);
  const [miniCompanionOpen, setMiniCompanionOpen] = useState(false);
  const [skydiveActive, setSkydiveActive] = useState(false);
  const [companionPrompt, setCompanionPrompt] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const [activeProject, setActiveProject] = useState("");
  const [selectedProjectForNewChat, setSelectedProjectForNewChat] = useState<string | null>(null);
  const [activeCwd, setActiveCwd] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeWelcomeLogoDataUrl, setActiveWelcomeLogoDataUrl] = useState<string | null>(null);

  useEffect(() => {
    const wid = desktopState.welcomeLogoId;
    if (!wid) {
      setActiveWelcomeLogoDataUrl(null);
      return;
    }
    let alive = true;
    window.stark
      .listWelcomeLogos()
      .then((res) => {
        if (!alive) return;
        const found = (res?.customs || []).find((c) => c.id === wid);
        setActiveWelcomeLogoDataUrl(found?.dataUrl || null);
      })
      .catch(() => {
        if (alive) setActiveWelcomeLogoDataUrl(null);
      });
    return () => {
      alive = false;
    };
  }, [desktopState.welcomeLogoId, desktopState.customWelcomeLogos]);

  const [navHistory, setNavHistory] = useState<Array<string | null>>([null]);
  const [navIndex, setNavIndex] = useState(0);

  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [messagesBySession, setMessagesBySession] = useState<Record<string, ChatMessage[]>>({});
  const [runningSessions, setRunningSessions] = useState<Record<string, boolean>>({});
  const [queuedBySession, setQueuedBySession] = useState<
    Record<string, Array<{ id: string; text: string; attachments?: string[] }>>
  >({});
  const queuedBySessionRef = useRef<
    Record<string, Array<{ id: string; text: string; attachments?: string[] }>>
  >({});
  queuedBySessionRef.current = queuedBySession;
  const steerPendingRef = useRef<Record<string, { text: string; attachments?: string[] } | null>>({});
  const [sourcesBySession, setSourcesBySession] = useState<Record<string, string[]>>({});
  const { composerText, setComposerText, pendingAttachments, setPendingAttachments,
    pendingQuotes, setPendingQuotes, attachDraft, consumeDraft, prepareFork } =
    useWorkspaceDraft(activeSessionId, selectedProjectForNewChat, appMode === "friday");
  const pendingAttachmentsRef = useRef<string[]>([]);
  pendingAttachmentsRef.current = pendingAttachments;
  const [attachmentThumbs, setAttachmentThumbs] = useState<Record<string, string>>({});
  const pendingQuotesRef = useRef<QuoteComment[]>([]);
  pendingQuotesRef.current = pendingQuotes;
  const [fridayTyping, setFridayTyping] = useState(false);
  const fridayTypingRef = useRef(false);
  fridayTypingRef.current = fridayTyping;
  const [fridayStopNonce, setFridayStopNonce] = useState(0);
  const [voiceToggleNonce, setVoiceToggleNonce] = useState(0);
  const [permissionQueue, setPermissionQueue] = useState<PermissionRequest[]>([]);
  const pendingPermission = permissionQueue.find((req) => appMode === "bot"
    ? req.botSession : req.sessionId && req.sessionId === activeSessionId) || permissionQueue[0];
  const permissionSource = pendingPermission?.sessionId && (
    desktopState.threadTitles[pendingPermission.sessionId] ||
    threads.find((t) => t.sessionId === pendingPermission.sessionId)?.title || pendingPermission.sessionId
  );
  const removePermission = useCallback(({ rpcId }: { rpcId: number }) => {
    setPermissionQueue((prev) => prev.filter((req) => req.rpcId !== rpcId));
  }, []);

  const [sessionStart, setSessionStart] = useState<"idle" | "starting" | "auth">("idle");
  const openAuthSettings = (section: "providers" | "account") => {
    setSettingsSection(section);
    setSettingsOpen(true);
    setSessionStart("idle");
  };
  const composerTextRef = useRef(composerText);
  composerTextRef.current = composerText;
  const revising = useRef(new Set<string>());
  const sendingDrafts = useRef(new Set<string>());
  const [providerModels, setProviderModels] = useState<ModelOption[]>([]);
  const switchingModel = useRef(false);
  const [switchingProvider, setSwitchingProvider] = useState(false);
  const { engine, choose, grok, codex, info: codexInfo, statusError, retry } = useChatEngine(activeSessionId);
  const isCodex = engine === "codex";
  const picker = isCodex ? codex : grok;
  const { models, selectedModel, setSelectedModel, reasoningEffort, setReasoningEffort } = picker;
  const pickerRef = useRef(picker);
  pickerRef.current = picker;
  // Keep history loading scoped to each Codex thread, including retries after a failed resume.
  const [historyRequests, setHistoryRequests] = useState<Record<string, string>>({});
  const historyStatus = activeSessionId ? historyRequests[activeSessionId] : undefined;
  const codexReady = !!codexInfo?.running && !statusError && historyStatus === undefined;
  const [subagentBoost, setSubagentBoost] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("stark.subagentBoost") === "1";
    } catch {
      return false;
    }
  });
  const pendingBoostSentenceRef = useRef<string | null>(null);
  const boostSentInSessionRef = useRef<Record<string, boolean>>({});

  const [telemetry, setTelemetry] = useState<{ sid: string; modelId: string; info: any; usage: any } | null>(null);
  const [telemetryVersion, setTelemetryVersion] = useState(0);
  const loadingSessions = useRef(new Set<string>());
  const contextModel = models.find(m => m.modelId === selectedModel);
  const snapshot = telemetry?.sid === activeSessionId && telemetry.modelId === selectedModel ? telemetry : null;
  const sessionUsage = snapshot?.usage ?? null;
  const context = readContextWindow(snapshot?.info, activeSessionId, contextModel ?? { modelId: selectedModel });
  const contextUsedTokens = context.used ?? 0;
  const contextTotalTokens = context.total;

  const [authInfo, setAuthInfo] = useState<AuthInfo | null>(null);
  const [authBusy, setAuthBusy] = useState<"login" | "logout" | null>(null);
  const [authError, setAuthError] = useState("");
  const [backendStatus, setBackendStatus] = useState<BackendStatus | null>(null);
  const [gitStatus, setGitStatus] = useState<GitRepoStatus | null>(null);
  const [projectBranches, setProjectBranches] = useState<Record<string, string>>({});
  const [worktrees, setWorktrees] = useState<GitWorktreeItem[]>([]);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServerItem[]>([]);
  const [plugins, setPlugins] = useState<PluginItem[]>([]);
  const [managedPlugins, setManagedPlugins] = useState<ManagedPlugin[]>([]);
  const [powertoolsState, setPowertoolsState] = useState<PowertoolsFullState | null>(null);
  const [powertoolsInitialTab, setPowertoolsInitialTab] = useState<PowertoolsPageTab>("overview");
  const [powertoolsUpdateCheck, setPowertoolsUpdateCheck] =
    useState<PowertoolsUpdateCheckResult | null>(null);
  const [localAgents, setLocalAgents] = useState<LocalAgentItem[]>([]);
  const [automations, setAutomations] = useState<AutomationTask[]>([]);

  const currentParentThreadKey = useMemo(() => {
    if (activeSessionId) return activeSessionId;
    const prefix = appMode === "friday" ? "friday:" : "";
    return activeProject ? `${prefix}project:${normPath(activeProject)}` : `${prefix}default`;
  }, [activeSessionId, activeProject, appMode]);
  const currentThreadKeyRef = useRef<string>(currentParentThreadKey);
  currentThreadKeyRef.current = currentParentThreadKey;

  type ThreadWorkspaceState = {
    rightPane: RightPaneMode;
    tabs: SideTab[];
    activeTabId: string;
  };

  const makeDefaultWorkspace = (key: string): ThreadWorkspaceState => {
    const id = `tab-new-${key.replace(/[^a-zA-Z0-9_-]/g, "_").slice(-20)}`;
    return {
      rightPane: "none",
      tabs: [{ id, kind: "new", title: "新标签页" }],
      activeTabId: id,
    };
  };

  const [workspacesByThread, setWorkspacesByThread] = useState<
    Record<string, ThreadWorkspaceState>
  >(() => {
    try {
      const raw = window.localStorage.getItem("stark.workspacesByThread");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // ignore
    }
    return {};
  });

  useEffect(() => {
    try {
      // Persist up to 60 most recent thread workspaces so browser tabs follow each chat across restarts
      const entries = Object.entries(workspacesByThread).slice(-60);
      window.localStorage.setItem("stark.workspacesByThread", JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // ignore
    }
  }, [workspacesByThread]);

  const currentWorkspace: ThreadWorkspaceState =
    workspacesByThread[currentParentThreadKey] || makeDefaultWorkspace(currentParentThreadKey);
  const rightPane = currentWorkspace.rightPane;
  const sideTabs = currentWorkspace.tabs;
  const activeSideTabId = currentWorkspace.activeTabId;

  const updateCurrentWorkspace = useCallback(
    (updater: (prev: ThreadWorkspaceState) => ThreadWorkspaceState, explicitKey?: string) => {
      const key = explicitKey || currentThreadKeyRef.current;
      setWorkspacesByThread((map) => {
        const cur = map[key] || makeDefaultWorkspace(key);
        const next = updater(cur);
        return { ...map, [key]: next };
      });
    },
    []
  );

  const setRightPane = useCallback(
    (value: RightPaneMode | ((prev: RightPaneMode) => RightPaneMode)) => {
      updateCurrentWorkspace((cur) => ({
        ...cur,
        rightPane: typeof value === "function" ? value(cur.rightPane) : value,
      }));
    },
    [updateCurrentWorkspace]
  );

  const setSideTabs = useCallback(
    (value: SideTab[] | ((prev: SideTab[]) => SideTab[])) => {
      updateCurrentWorkspace((cur) => {
        const nextTabs = typeof value === "function" ? value(cur.tabs) : value;
        const stillHasActive = nextTabs.some((t) => t.id === cur.activeTabId);
        return {
          ...cur,
          tabs: nextTabs,
          activeTabId: stillHasActive ? cur.activeTabId : nextTabs[nextTabs.length - 1]?.id || cur.activeTabId,
        };
      });
    },
    [updateCurrentWorkspace]
  );

  const setActiveSideTabId = useCallback(
    (id: string) => {
      updateCurrentWorkspace((cur) => ({ ...cur, activeTabId: id }));
    },
    [updateCurrentWorkspace]
  );

  const reorderSideTabs = useCallback(
    (fromId: string, toId: string) => {
      updateCurrentWorkspace((cur) => {
        const fromIdx = cur.tabs.findIndex((t) => t.id === fromId);
        const toIdx = cur.tabs.findIndex((t) => t.id === toId);
        if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return cur;
        const nextTabs = [...cur.tabs];
        const [moved] = nextTabs.splice(fromIdx, 1);
        nextTabs.splice(toIdx, 0, moved);
        return { ...cur, tabs: nextTabs };
      });
    },
    [updateCurrentWorkspace]
  );

  // When switching chats, clear active MCP webview target if the newly active chat has no open browser tab
  useEffect(() => {
    const activeTab = currentWorkspace.tabs.find((t) => t.id === currentWorkspace.activeTabId);
    const hasVisibleBrowser =
      currentWorkspace.rightPane === "workspace" &&
      Boolean(activeTab && (activeTab.kind === "browser" || activeTab.kind === "url"));
    if (!hasVisibleBrowser) {
      window.stark.browserClearActive?.().catch(() => {});
    }
  }, [currentParentThreadKey, currentWorkspace.rightPane, currentWorkspace.activeTabId, currentWorkspace.tabs]);

  const workspaceSplitRef = useRef<HTMLDivElement>(null);
  const [rightPaneWidth, setRightPaneWidth] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem("stark.rightPaneWidth") || "0");
      return saved >= 280 && saved <= 1200 ? saved : 480;
    } catch {
      return 480;
    }
  });
  const [isResizingSplit, setIsResizingSplit] = useState(false);

  const startSplitResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingSplit(true);
    const onMove = (ev: MouseEvent) => {
      const container = workspaceSplitRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const rawWidth = rect.right - ev.clientX;
      const minW = 280;
      const maxW = Math.max(360, Math.floor(rect.width * 0.75));
      const clamped = Math.max(minW, Math.min(maxW, Math.round(rawWidth)));
      setRightPaneWidth(clamped);
    };
    const onUp = () => {
      setIsResizingSplit(false);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      setRightPaneWidth((cur) => {
        try {
          window.localStorage.setItem("stark.rightPaneWidth", String(cur));
        } catch {
          // ignore
        }
        return cur;
      });
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, []);

  const activeSessionRef = useRef<string | null>(null);
  activeSessionRef.current = activeSessionId;
  const sideChatSessionIdsRef = useRef<Set<string>>(new Set());
  const fridaySessionIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const set = new Set<string>(desktopState.sideChatSessionIds || []);
    const byThread = desktopState.sideChatsByThread || {};
    for (const list of Object.values(byThread)) {
      for (const rec of list || []) {
        if (rec.sessionId) set.add(rec.sessionId);
      }
    }
    sideChatSessionIdsRef.current = set;
  }, [desktopState.sideChatSessionIds, desktopState.sideChatsByThread]);

  useEffect(() => {
    fridaySessionIdsRef.current = new Set<string>(desktopState.fridaySessionIds || []);
  }, [desktopState.fridaySessionIds]);
  const managedPluginsRef = useRef<ManagedPlugin[]>([]);
  managedPluginsRef.current = managedPlugins;
  const turnStartRef = useRef<Record<string, number>>({});
  const desktopStateRef = useRef<DesktopState>(desktopState);
  desktopStateRef.current = desktopState;
  const threadsRef = useRef<ThreadSummary[]>(threads);
  threadsRef.current = threads;
  const messagesBySessionRef = useRef<Record<string, ChatMessage[]>>(messagesBySession);
  messagesBySessionRef.current = messagesBySession;
  const turnQuestionNotifiedRef = useRef<Set<string>>(new Set());
  const handleSelectThreadRef = useRef<(t: ThreadSummary, recordHistory?: boolean) => void>(() => {});
  const handleSendRef = useRef<(text: string) => void>(() => {});
  const handleNewThreadRef = useRef<() => void>(() => {});

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  }, []);

  const respondToPermission = async (rpcId: number, optionId?: string, cancelled?: boolean, answers?: Record<string, string[]>) => {
    try {
      const reply = await window.stark.respondPermission({ rpcId, optionId, cancelled, answers });
      removePermission({ rpcId });
      if (!reply.ok) showToast("这项请求已失效");
    } catch {
      showToast("操作未送达，请重试");
    }
  };

  const resolveTheme = (mode: ThemeMode): EffectiveTheme => {
    if (mode === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return mode === "dark" ? "dark" : "light";
  };

  useEffect(() => {
    const eff = resolveTheme(desktopState.theme);
    setEffectiveTheme(eff);
    document.documentElement.setAttribute("data-theme", eff);
  }, [desktopState.theme]);

  // Keep selectedModel strictly aligned when the active provider switches
  useEffect(() => window.stark.onModelCatalogChanged(grok.setModels), []);
  useEffect(() => {
    if (!backendStatus?.running) return;
    let cancelled = false;
    window.stark.otherProviderModels().then(list => {
      if (!cancelled) setProviderModels(list);
    }).catch(() => { if (!cancelled) setProviderModels([]); });
    return () => { cancelled = true; };
  }, [grok.models, backendStatus?.running]);

  // Each engine owns its model menu. A Grok provider refresh must not select a Codex model.
  useEffect(() => {
    if (!models.length) return;
    if (!models.some((m) => m.modelId === selectedModel)) {
      const model = (isCodex && models.find((m) => m.modelId === codexInfo?.currentModelId)) || models[0];
      picker.select(model);
    }
  }, [models, selectedModel, codexInfo, isCodex]);

  const restoreSelection = useCallback((sid: string) => {
    if (sid !== activeSessionRef.current || pendingSelection(sid)) return;
    const saved = selectionFor(sid);
    if (!saved) return;
    const target = pickerRef.current;
    const model = target.models.find((m) => m.modelId === saved.modelId);
    if (!model) return;
    target.select(model, saved.effort);
  }, []);

  useEffect(() => {
    if (!activeSessionId) return;
    const task = pendingSelection(activeSessionId);
    if (task) task.then(() => restoreSelection(activeSessionId), () => restoreSelection(activeSessionId));
    else restoreSelection(activeSessionId);
  }, [activeSessionId, models, restoreSelection]);

  const updateState = useCallback(async (patch: Partial<DesktopState>) => {
    setDesktopState((prev) => ({ ...prev, ...patch }));
    await window.stark.saveState(patch);
  }, []);

  const loadThumbnailsForPaths = useCallback(async (paths: string[]) => {
    const map: Record<string, string> = {};
    for (const p of paths) {
      const dataUrl = await window.stark.readImageDataUrl(p);
      if (dataUrl) map[p] = dataUrl;
    }
    if (Object.keys(map).length > 0) {
      setAttachmentThumbs((prev) => ({ ...prev, ...map }));
    }
    return map;
  }, []);

  const gitRequest = useRef(0);
  const refreshGit = useCallback(async (cwd: string) => {
    const request = ++gitRequest.current;
    if (!cwd) return;
    try {
      const [st, wts] = await Promise.all([
        window.stark.gitStatus(cwd),
        window.stark.gitWorktrees(cwd),
      ]);
      if (request !== gitRequest.current) return;
      setGitStatus(st);
      setWorktrees(wts || []);
      if (st?.branch) {
        setProjectBranches((prev) => ({ ...prev, [cwd]: st.branch }));
      }
    } catch {
      // non-git folder
    }
  }, []);

  const branchRequest = useRef(0);
  const refreshAllProjectBranches = useCallback(async (projList: string[], active: string) => {
    const request = ++branchRequest.current;
    // The active project already gets a full refresh. Other sidebar rows only need a name.
    const paths = [...new Set(projList)].filter(p => p && p !== active);
    for (let i = 0; i < paths.length; i += 4) {
      const entries = await Promise.all(paths.slice(i, i + 4).map(async p =>
        [p, await window.stark.gitBranchName(p).catch(() => "")] as const
      ));
      if (request !== branchRequest.current) return;
      setProjectBranches(prev => ({ ...prev, ...Object.fromEntries(entries) }));
    }
  }, []);

  const isPluginOn = useCallback(
    (id: string) => managedPlugins.some((p) => p.id === id && p.enabled),
    [managedPlugins]
  );

  // Sync DSH Theme Studio color palette when dsh-themes plugin is enabled
  useEffect(() => {
    const themePlg = managedPlugins.find((p) => p.id === "dsh-themes");
    const pal = themePlg?.enabled ? themePlg.config?.palette || "default" : "default";
    if (pal && pal !== "default") {
      document.documentElement.setAttribute("data-palette", pal);
    } else {
      document.documentElement.removeAttribute("data-palette");
    }
  }, [managedPlugins]);

  const catalogRequest = useRef(0);
  const refreshCatalogs = useCallback(async (cwd: string, sessionId?: string | null) => {
    const request = ++catalogRequest.current;
    if (!cwd) return;
    const [sk, mcp, plg, ags, catalog] = await Promise.all([
      window.stark.listSkills(cwd),
      window.stark.listMcp(sessionEngine(sessionId) === "grok" ? sessionId || undefined : undefined),
      window.stark.listPlugins(cwd),
      window.stark.listLocalAgents(),
      window.stark.getPluginCatalog(),
    ]);
    if (request !== catalogRequest.current) return;
    setSkills(sk || []);
    setMcpServers(mcp || []);
    setPlugins(plg || []);
    setLocalAgents(ags || []);
    setManagedPlugins(catalog || []);
  }, []);

  const refreshSessions = useCallback(
    async (stOverride?: DesktopState) => {
      const st = stOverride || desktopState;
      const hiddenSideIds = new Set<string>([
        ...Array.from(sideChatSessionIdsRef.current),
        ...(st.sideChatSessionIds || []),
      ]);
      for (const list of Object.values(st.sideChatsByThread || {})) {
        for (const rec of list || []) {
          if (rec.sessionId) hiddenSideIds.add(rec.sessionId);
        }
      }
      const raw = await window.stark.listSessions(60);
      const mapped: ThreadSummary[] = (raw || [])
        .filter((s: any) => {
          if (!s?.sessionId) return false;
          if (hiddenSideIds.has(s.sessionId)) return false;
          const rawTitle = String(s.title || s.summary || "").trim();
          if (rawTitle.startsWith("引用自当前主聊天的片段")) return false;
          return true;
        })
        .map((s: any) => {
          const cwd = normPath(s.cwd || s._meta?.["x.ai/session"]?.facets?.cwd || activeProject);
          const gitRoot = normPath(
            st.threadProjects?.[s.sessionId] ||
              s.gitRootDir ||
              s._meta?.["x.ai/session"]?.facets?.gitRoot ||
              cwd
          );
          return {
            sessionId: s.sessionId,
            title:
              st.threadTitles?.[s.sessionId] ||
              s.title ||
              s.summary ||
              `聊天 ${s.sessionId.slice(0, 8)}`,
            cwd,
            projectRoot: gitRoot,
            branch: s.branch || s._meta?.["x.ai/session"]?.facets?.branch,
            isWorktree: Boolean(cwd && gitRoot && cwd !== gitRoot),
            modelId: s.modelId,
            updatedAt: s.lastActiveAt || s.updatedAt || s.createdAt || new Date().toISOString(),
            numMessages: s.numMessages,
            pinned: (st.pinnedSessionIds || []).includes(s.sessionId),
            archived: (st.archivedSessionIds || []).includes(s.sessionId),
            unread: (st.unreadSessionIds || []).includes(s.sessionId),
            section: st.threadSections?.[s.sessionId],
          };
        });
      setThreads(mapped);
      return mapped;
    },
    [desktopState, activeProject]
  );

  // Initial load (ZERO mock data)
  useEffect(() => {
    let alive = true;
    (async () => {
      const [info, st, bStatus, cachedModels, autos, bTeam, extBot, ptState] = await Promise.all([
        window.stark.getAppInfo(),
        window.stark.getState(),
        window.stark.backendStatus(),
        window.stark.getCachedModels(),
        window.stark.listAutomations(),
        window.stark.botGetTeam().catch((err) => { showToast(err.message); return null; }),
        window.stark.botDetectExternal(),
        window.stark.powertoolsGetState().catch(() => null),
      ]);
      if (!alive) return;
      setAppInfo(info);
      setDesktopState(st);
      setBackendStatus(bStatus);
      setAutomations(autos || []);
      if (ptState) {
        setPowertoolsState(ptState);
        if (ptState.config?.autoCheckUpdates) {
          window.stark
            .powertoolsCheckUpdate(ptState.config.updateChannel || "stable")
            .then((chk) => {
              if (!alive) return;
              setPowertoolsUpdateCheck(chk);
              if (chk?.meta) {
                setPowertoolsState((prev) => (prev ? { ...prev, meta: chk.meta! } : prev));
              }
            })
            .catch(() => {});
        }
      }
      if (bTeam) {
        setBotTeam(bTeam);
        if (bTeam.bots?.length) setSelectedBotTarget({ scope: "bot", id: bTeam.bots[0].id });
      }
      if (extBot) setExternalDsBot(extBot);

      if (cachedModels && cachedModels.length > 0) {
        grok.setModels(cachedModels);
        grok.select(cachedModels[0]);
      }

      const params = new URLSearchParams(window.location.search);
      const queryCwd = params.get("cwd");
      const querySessionId = params.get("sessionId");

      const projList =
        st.projects && st.projects.length > 0 ? st.projects : [info.defaultRepoRoot];
      const startProject = queryCwd || projList[0];
      const initialProject = info.platform === "win32" ? startProject : queryCwd || null;
      setActiveProject(startProject);
      setSelectedProjectForNewChat(initialProject);
      setActiveCwd(initialProject || info.starkDir || "");

      void window.stark.authInfo().then(auth => { if (alive) setAuthInfo(auth); }).catch(() => {});
      void refreshGit(startProject);
      void refreshAllProjectBranches(projList, startProject);
      void refreshCatalogs(startProject, null).catch(() => {
        if (alive) showToast("部分工具列表加载失败，可在设置中刷新");
      });
      const loadedThreads = await refreshSessions(st);
      if (alive && querySessionId && !activeSessionRef.current) {
        const target = loadedThreads.find((t) => t.sessionId === querySessionId);
        if (target) handleSelectThread(target, false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const refreshSessionTelemetry = useCallback((sid: string) => {
    if (sid === activeSessionRef.current) setTelemetryVersion(v => v + 1);
  }, []);

  useEffect(() => {
    const sid = activeSessionId;
    if (!sid || !(isCodex ? codexReady : backendStatus?.running) || loadingSessions.current.has(sid)) {
      setTelemetry(null);
      return;
    }
    // Session and model may both change before either IPC call returns.
    let cancelled = false;
    void (async () => {
      const pending = pendingSelection(sid);
      if (pending) await pending.catch(() => {});
      if (cancelled || sid !== activeSessionRef.current) return;
      const [info, usage] = await Promise.all([
        window.stark.getSessionInfo(sid).catch(() => null),
        window.stark.getSessionUsage(sid).catch(() => null),
      ]);
      if (!cancelled && sid === activeSessionRef.current) {
        setTelemetry({ sid, modelId: selectedModel, info, usage });
      }
    })();
    return () => { cancelled = true; };
  }, [activeSessionId, selectedModel, contextModel?.contextWindow, telemetryVersion, isCodex, codexReady, backendStatus?.running]);

  // ACP streaming updates
  useEffect(() => {
    const unsubNotif = window.stark.onAcpNotification(({ method, params }) => {
      // Handle real backend auto-compaction notifications (Codex "上下文已自动压缩")
      if (
        (method === "x.ai/session_notification" || method === "_x.ai/session_notification") &&
        params
      ) {
        const rawKind = JSON.stringify(params).toLowerCase();
        if (rawKind.includes("compact")) {
          const sid: string = params.sessionId || activeSessionRef.current || "";
          if (sid) {
            refreshSessionTelemetry(sid);
            setMessagesBySession((prev) => {
              const list = [...(prev[sid] || [])];
              const last = list[list.length - 1];
              if (last && last.role === "assistant") {
                const tl = [...(last.timeline || [])];
                const tail = tl[tl.length - 1];
                if (!tail || tail.kind !== "compaction") {
                  tl.push({ id: uid(), kind: "compaction", label: "上下文已自动压缩" });
                  list[list.length - 1] = { ...last, timeline: tl };
                }
              }
              return { ...prev, [sid]: list };
            });
          }
        }
        return;
      }

      if (method !== "session/update" || !params) return;
      const sessionId: string = params.sessionId || activeSessionRef.current || "";
      const update = params.update;
      if (!sessionId || !update) return;
      // Ignore notifications belonging to isolated Side Chat sessions
      if (params.botSession || sessionId.startsWith("dsbot:") || sideChatSessionIdsRef.current.has(sessionId)) return;

      const kind = update.sessionUpdate;
      if (kind === "config_option_update" && Array.isArray(update.configOptions)) {
        rememberSelection(sessionId, update.configOptions);
        restoreSelection(sessionId);
        return;
      }

      if (kind === "tool_call") {
        const tcSignature = `${update.kind || ""} ${update.title || ""} ${update.toolCallId || ""}`;
        if (/\b(ask_user|ask_question|ask_user_question|request_user_input|clarify_with_user)\b/i.test(tcSignature)) {
          if (!turnQuestionNotifiedRef.current.has(sessionId)) {
            turnQuestionNotifiedRef.current.add(sessionId);
            const rawQ =
              update.rawInput?.question ||
              update.rawInput?.prompt ||
              (Array.isArray(update.rawInput?.questions) ? update.rawInput.questions[0]?.question : "") ||
              update.title ||
              "对话串中有问题等待你的回复";
            const isFriday = fridaySessionIdsRef.current.has(sessionId);
            const threadTitle =
              desktopStateRef.current.threadTitles?.[sessionId] ||
              (isFriday ? "J.A.R.V.I.S." : "S.T.A.R.K.");
            window.stark
              .notificationsNotify?.({
                category: "question",
                title: threadTitle,
                body: stripMarkdownForNotification(String(rawQ), 120),
                sessionId,
                appMode: isFriday ? "friday" : "stark",
                backgroundThread: activeSessionRef.current !== sessionId,
              })
              .catch(() => {});
          }
        }
      }

      if (kind === "user_message_chunk") {
        const chunk = update.content?.text || "";
        if (!chunk) return;
        setMessagesBySession((prev) => {
          const list = [...(prev[sessionId] || [])];
          const last = list[list.length - 1];
          if (last && last.role === "user" && last.streaming) {
            list[list.length - 1] = { ...last, text: last.text + chunk };
          } else {
            list.push({ id: uid(), role: "user", text: chunk, timestamp: Date.now(), streaming: true });
          }
          return { ...prev, [sessionId]: list };
        });
        return;
      }

      // Session metadata can arrive before the user bubble. Only content starts a reply.
      if (!["agent_message_chunk", "agent_thought_chunk", "tool_call", "tool_call_update", "plan"].includes(kind)) return;

      setMessagesBySession((prev) => {
        const list = [...(prev[sessionId] || [])];
        let last = list[list.length - 1];
        if (!last || last.role !== "assistant") {
          last = {
            id: uid(),
            role: "assistant",
            text: "",
            thought: "",
            toolCalls: [],
            timeline: [],
            plan: [],
            timestamp: Date.now(),
            streaming: true,
          };
          list.push(last);
        } else {
          last = {
            ...last,
            toolCalls: [...(last.toolCalls || [])],
            timeline: (last.timeline || []).map((b) =>
              b.kind === "tools" ? { ...b, tools: [...b.tools] } : { ...b }
            ),
            plan: [...(last.plan || [])],
          };
          list[list.length - 1] = last;
        }

        const tl: AssistantTimelineBlock[] = last.timeline!;
        const isSubagentTool = (tc: { kind?: string; title?: string }) => {
          const s = `${tc.kind || ""} ${tc.title || ""}`.toLowerCase();
          return s === "task" || s.includes("subagent") || s.startsWith("task ") || s.includes("delegate");
        };

        if (kind === "agent_message_chunk") {
          const chunk = update.content?.text || "";
          if (chunk) {
            last.text += chunk;
            const tail = tl[tl.length - 1];
            if (tail && tail.kind === "narration") {
              tail.text += chunk;
            } else {
              tl.push({ id: uid(), kind: "narration", text: chunk });
            }
          }
        } else if (kind === "agent_thought_chunk") {
          const chunk = update.content?.text || "";
          if (chunk) {
            last.thought = (last.thought || "") + chunk;
            const tail = tl[tl.length - 1];
            if (tail && tail.kind === "thought") {
              tail.text += chunk;
            } else {
              tl.push({ id: uid(), kind: "thought", text: chunk });
            }
          }
        } else if (kind === "tool_call") {
          const now = Date.now();
          const tc: ToolCallItem = {
            toolCallId: update.toolCallId || uid(),
            title: update.title || update.kind || "工具调用",
            kind: update.kind,
            status: update.status || "in_progress",
            rawInput: update.rawInput,
            rawOutput: update.rawOutput,
            content: update.content,
            locations: update.locations,
            startedAt: now,
          };
          const idx = last.toolCalls!.findIndex((t) => t.toolCallId === tc.toolCallId);
          if (idx >= 0) {
            const prevTc = last.toolCalls![idx];
            const isTerminal = tc.status === "completed" || tc.status === "failed";
            last.toolCalls![idx] = {
              ...prevTc,
              ...tc,
              startedAt: prevTc.startedAt || now,
              durationMs:
                prevTc.durationMs ??
                (isTerminal && prevTc.startedAt ? Math.max(0, now - prevTc.startedAt) : undefined),
            };
          } else {
            last.toolCalls!.push(tc);
          }

          if (isSubagentTool(tc)) {
            const subIdx = tl.findIndex(
              (b) => b.kind === "subagent" && b.toolCallId === tc.toolCallId
            );
            if (subIdx >= 0) {
              const cur = tl[subIdx] as Extract<AssistantTimelineBlock, { kind: "subagent" }>;
              tl[subIdx] = {
                ...cur,
                title: tc.title || cur.title,
                status: tc.status || cur.status,
                rawInput: tc.rawInput ?? cur.rawInput,
                rawOutput: tc.rawOutput ?? cur.rawOutput,
              };
            } else {
              tl.push({
                id: uid(),
                kind: "subagent",
                toolCallId: tc.toolCallId,
                title: tc.title,
                status: tc.status,
                rawInput: tc.rawInput,
                rawOutput: tc.rawOutput,
              });
            }
          } else {
            // Update existing tool inside any timeline tools block, or append to latest tools block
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
                    startedAt: prevTc.startedAt || now,
                    durationMs:
                      prevTc.durationMs ??
                      (isTerminal && prevTc.startedAt ? Math.max(0, now - prevTc.startedAt) : undefined),
                  };
                  updated = true;
                  break;
                }
              }
            }
            if (!updated) {
              // Find last non-thought block so silent thought chunks between tools don't split a tool batch
              let lastVisibleIdx = tl.length - 1;
              while (lastVisibleIdx >= 0 && tl[lastVisibleIdx].kind === "thought") {
                lastVisibleIdx -= 1;
              }
              if (lastVisibleIdx >= 0 && tl[lastVisibleIdx].kind === "tools") {
                (tl[lastVisibleIdx] as Extract<AssistantTimelineBlock, { kind: "tools" }>).tools.push(tc);
              } else {
                tl.push({ id: uid(), kind: "tools", tools: [tc] });
              }
            }
          }
        } else if (kind === "tool_call_update") {
          const now = Date.now();
          const idx = last.toolCalls!.findIndex((t) => t.toolCallId === update.toolCallId);
          if (idx >= 0) {
            const cur = last.toolCalls![idx];
            const nextStatus = update.status || cur.status;
            const isTerminal = nextStatus === "completed" || nextStatus === "failed";
            last.toolCalls![idx] = {
              ...cur,
              title: update.title || cur.title,
              status: nextStatus,
              rawInput: update.rawInput ?? cur.rawInput,
              rawOutput: update.rawOutput ?? cur.rawOutput,
              content: update.content ?? cur.content,
              locations: update.locations ?? cur.locations,
              durationMs:
                cur.durationMs ??
                (isTerminal && cur.startedAt ? Math.max(0, now - cur.startedAt) : undefined),
            };
          }
          for (let i = 0; i < tl.length; i++) {
            const b = tl[i];
            if (b.kind === "subagent" && b.toolCallId === update.toolCallId) {
              tl[i] = {
                ...b,
                title: update.title || b.title,
                status: update.status || b.status,
                rawInput: update.rawInput ?? b.rawInput,
                rawOutput: update.rawOutput ?? b.rawOutput,
              };
            } else if (b.kind === "tools") {
              const ti = b.tools.findIndex((x) => x.toolCallId === update.toolCallId);
              if (ti >= 0) {
                const cur = b.tools[ti];
                const nextStatus = update.status || cur.status;
                const isTerminal = nextStatus === "completed" || nextStatus === "failed";
                b.tools[ti] = {
                  ...cur,
                  title: update.title || cur.title,
                  status: nextStatus,
                  rawInput: update.rawInput ?? cur.rawInput,
                  rawOutput: update.rawOutput ?? cur.rawOutput,
                  content: update.content ?? cur.content,
                  locations: update.locations ?? cur.locations,
                  durationMs:
                    cur.durationMs ??
                    (isTerminal && cur.startedAt ? Math.max(0, now - cur.startedAt) : undefined),
                };
              }
            }
          }
        } else if (kind === "plan" && Array.isArray(update.entries)) {
          last.plan = update.entries as PlanEntry[];
        }
        return { ...prev, [sessionId]: list };
      });
    });

    const unsubResolved = window.stark.onPermissionResolved(removePermission);
    const unsubPerm = window.stark.onPermissionRequest((req) => {
      // Main has applied the originating session's mode. A bot may require
      // approval even when the workspace is in full-access mode.
      setPermissionQueue(prev => prev.some(item => item.rpcId === req.rpcId) ? prev : [...prev, req]);
      const reqSid = req?.sessionId || activeSessionRef.current || undefined;
      const isFriday = Boolean(reqSid && fridaySessionIdsRef.current.has(reqSid));
      const permTitle =
        (reqSid && desktopStateRef.current.threadTitles?.[reqSid]) ||
        (isFriday ? "J.A.R.V.I.S." : "S.T.A.R.K.");
      window.stark
        .notificationsNotify?.({
          category: req.questions?.length ? "question" : "permission",
          title: permTitle,
          subtitle: req.questions?.length ? "等待你的回复" : "需要批准权限",
          body: req.questions?.length ? "Codex CLI 有问题等待回复" : req?.toolCall?.title || "对话串需要你批准操作权限",
          sessionId: reqSid,
          appMode: isFriday ? "friday" : "stark",
          backgroundThread: Boolean(reqSid && reqSid !== activeSessionRef.current),
        })
        .catch(() => {});

      const notifyPlg = managedPluginsRef.current.find((p) => p.id === "dsh-telegram-notify");
      if (!req.questions?.length && notifyPlg?.enabled && notifyPlg.config?.notifyOnPermission !== false) {
        window.stark
          .sendPluginNotification({
            title: "等待权限批准",
            message: req?.toolCall?.title || "S.T.A.R.K. 正在等待你确认操作权限",
          })
          .catch(() => {});
      }
    });
    const unsubAgentReq = window.stark.onAgentRequest?.((req) => {
      const m = String(req?.method || "").toLowerCase();
      if (
        m.includes("question") ||
        m.includes("ask_user") ||
        m.includes("user_input") ||
        m.includes("elicit")
      ) {
        const reqSid = req?.params?.sessionId || activeSessionRef.current || undefined;
        if (reqSid) turnQuestionNotifiedRef.current.add(reqSid);
        const isFriday = Boolean(reqSid && fridaySessionIdsRef.current.has(reqSid));
        const qTitle =
          (reqSid && desktopStateRef.current.threadTitles?.[reqSid]) ||
          (isFriday ? "J.A.R.V.I.S." : "S.T.A.R.K.");
        const qBody =
          req?.params?.question ||
          req?.params?.message ||
          req?.params?.prompt ||
          "对话串中有问题等待你的回复";
        window.stark
          .notificationsNotify?.({
            category: "question",
            title: qTitle,
            body: stripMarkdownForNotification(String(qBody), 120),
            sessionId: reqSid,
            appMode: isFriday ? "friday" : "stark",
            backgroundThread: Boolean(reqSid && reqSid !== activeSessionRef.current),
          })
          .catch(() => {});
      }
    });
    const unsubNotifClick = window.stark.onNotificationClicked?.((payload) => {
      setSettingsOpen(false);
      setActiveNav("chat");
      if (payload?.appMode === "bot" && payload.botScope && payload.botId) {
        setAppMode("bot");
        setSelectedBotTarget({ scope: payload.botScope, id: payload.botId });
        return;
      }
      if (payload?.appMode === "friday" || payload?.appMode === "stark") {
        setAppMode(payload.appMode);
      }
      if (payload?.sessionId) {
        const target = threadsRef.current.find((th) => th.sessionId === payload.sessionId);
        if (target) {
          handleSelectThreadRef.current(target, true);
        } else {
          setActiveSessionId(payload.sessionId);
        }
      }
    });
    const unsubStatus = window.stark.onBackendStatus((st) => {
      setBackendStatus(st);
      if (!st.running) {
        setPermissionQueue(prev => prev.filter(req => req.rpcId < 0 || sessionEngine(req.sessionId) === "codex"));
      }
    });
    const unsubBrowserOpen = window.stark.onBrowserOpenRequest(({ url }) => {
      if (!url) return;
      setRightPane("workspace");
      setSideTabs((prev) => {
        const existing = prev.find((t) => t.kind === "browser" || t.kind === "url");
        if (existing) {
          setActiveSideTabId(existing.id);
          return prev.map((t) =>
            t.id === existing.id
              ? {
                  ...t,
                  kind: "browser" as const,
                  url,
                  title: url.replace(/^https?:\/\//i, "").slice(0, 26) || "内置浏览器",
                }
              : t
          );
        }
        const id = `tab-${uid()}`;
        setActiveSideTabId(id);
        return [
          ...prev.filter((t) => !(prev.length === 1 && t.kind === "new")),
          {
            id,
            kind: "browser" as const,
            title: url.replace(/^https?:\/\//i, "").slice(0, 26) || "内置浏览器",
            url,
          },
        ];
      });
    });
    const unsubVoiceShortcut = window.stark.onVoiceShortcut(() => {
      setSettingsOpen(false);
      setActiveNav("chat");
      setVoiceToggleNonce((n) => n + 1);
    });
    window.stark
      .companionGetMiniStatus?.()
      .then((res) => setMiniCompanionOpen(Boolean(res?.open)))
      .catch(() => {});
    const unsubCompanionStatus = window.stark.onCompanionStatus?.((st) => {
      setMiniCompanionOpen(Boolean(st?.open));
    });
    window.stark
      .skydiveStatus?.()
      .then((res) => setSkydiveActive(Boolean(res?.active)))
      .catch(() => {});
    const unsubSkydiveStatus = window.stark.onSkydiveStatus?.((st) => {
      setSkydiveActive(Boolean(st?.active));
    });
    const unsubCompanionAction = window.stark.onCompanionAction?.((payload) => {
      if (!payload) return;
      if (payload.type === "send-prompt" && payload.text) {
        setSettingsOpen(false);
        setActiveNav("chat");
        handleSendRef.current(payload.text);
      } else if (payload.type === "trigger-voice") {
        setSettingsOpen(false);
        setActiveNav("chat");
        setVoiceToggleNonce((n) => n + 1);
      } else if (payload.type === "new-chat") {
        setSettingsOpen(false);
        setActiveNav("chat");
        handleNewThreadRef.current();
      } else if (payload.type === "open-settings") {
        setSettingsSection(payload.section || "companion");
        setSettingsOpen(true);
      } else if (payload.type === "select-thread" && payload.sessionId) {
        setSettingsOpen(false);
        setActiveNav("chat");
        const found = threadsRef.current.find((th) => th.sessionId === payload.sessionId);
        if (found) handleSelectThreadRef.current(found, true);
      }
    });
    const unsubRemoteChat = window.stark.onRemoteChatEvent?.(async (ev) => {
      if (!ev || !ev.sessionId) return;
      const sid = ev.sessionId;
      if (ev.type === "session_rewound") {
        setMessagesBySession((prev) => applyRemoteRewind(prev, ev));
        return;
      }
      const cwd = normPath(ev.cwd || desktopStateRef.current.projects?.[0] || "");

      if (ev.type === "session_created") {
        const title = ev.title || "新聊天";
        setDesktopState((prev) => ({
          ...prev,
          threadTitles: { ...prev.threadTitles, [sid]: title },
        }));
        setThreads((prev) => {
          if (prev.some((t) => t.sessionId === sid)) return prev;
          const summary: ThreadSummary = {
            sessionId: sid,
            title,
            cwd,
            projectRoot: cwd,
            modelId: ev.modelId,
            updatedAt: ev.updatedAt || new Date().toISOString(),
            running: false,
          };
          return [summary, ...prev];
        });
        setMessagesBySession((prev) => (prev[sid] ? prev : { ...prev, [sid]: [] }));
        return;
      }

      if (ev.type === "user_message") {
        const title = ev.title || (ev.text || "远程对话").slice(0, 44);
        const nowIso = new Date(ev.timestamp || Date.now()).toISOString();
        setDesktopState((prev) => ({
          ...prev,
          threadTitles: { ...prev.threadTitles, [sid]: prev.threadTitles[sid] && prev.threadTitles[sid] !== "新聊天" ? prev.threadTitles[sid] : title },
        }));
        setThreads((prev) => {
          const existing = prev.find((t) => t.sessionId === sid);
          const nextSummary: ThreadSummary = existing
            ? {
                ...existing,
                title: existing.title && existing.title !== "新聊天" ? existing.title : title,
                updatedAt: nowIso,
                running: true,
              }
            : {
                sessionId: sid,
                title,
                cwd,
                projectRoot: cwd,
                updatedAt: nowIso,
                running: true,
              };
          return [nextSummary, ...prev.filter((t) => t.sessionId !== sid)];
        });

        setRunningSessions((prev) => ({ ...prev, [sid]: true }));

        // If Desktop hasn't hydrated this existing thread yet, load disk history first so prior messages aren't masked
        const existingMsgs = messagesBySessionRef.current[sid];
        if (!existingMsgs) {
          const hist = await window.stark.readSessionHistory(sid, cwd).catch(() => []);
          const hydrated: ChatMessage[] = (Array.isArray(hist) ? hist : []).map((m) => ({
            id: m.id || uid(),
            role: m.role,
            text: m.text || "",
            thought: m.thought || undefined,
            toolCalls: Array.isArray(m.toolCalls) ? m.toolCalls : undefined,
            timeline: Array.isArray(m.timeline) ? m.timeline : undefined,
            plan: Array.isArray(m.plan) ? m.plan : undefined,
            durationMs: typeof m.durationMs === "number" ? m.durationMs : undefined,
            timestamp: m.timestamp || Date.now(),
            streaming: false,
          }));
          const alreadyHasLatest =
            hydrated.length > 0 &&
            hydrated[hydrated.length - 1].role === "user" &&
            hydrated[hydrated.length - 1].text === (ev.text || "");
          const userMsg: ChatMessage = {
            id: uid(),
            role: "user",
            text: ev.text || "",
            attachments: ev.attachments && ev.attachments.length > 0 ? ev.attachments : undefined,
            timestamp: ev.timestamp || Date.now(),
          };
          setMessagesBySession((prev) => ({
            ...prev,
            [sid]: [...hydrated, ...(alreadyHasLatest ? [] : [userMsg]), ...(prev[sid] || [])],
          }));
        } else {
          const userMsg: ChatMessage = {
            id: uid(),
            role: "user",
            text: ev.text || "",
            attachments: ev.attachments && ev.attachments.length > 0 ? ev.attachments : undefined,
            timestamp: ev.timestamp || Date.now(),
          };
          setMessagesBySession((prev) => ({
            ...prev,
            [sid]: [...(prev[sid] || []), userMsg],
          }));
        }
        return;
      }

      if (ev.type === "turn_done") {
        refreshSessionTelemetry(sid);
        setRunningSessions((prev) => ({ ...prev, [sid]: false }));
        setThreads((prev) =>
          prev.map((t) =>
            t.sessionId === sid ? { ...t, running: false, updatedAt: new Date().toISOString() } : t
          )
        );
        setMessagesBySession((prev) => {
          const list = prev[sid];
          if (!list || list.length === 0) return prev;
          const next = [...list];
          const last = next[next.length - 1];
          if (last && last.role === "assistant" && last.streaming) {
            next[next.length - 1] = { ...last, streaming: false };
          }
          return { ...prev, [sid]: next };
        });
      }
    });
    return () => {
      unsubNotif();
      unsubPerm();
      unsubResolved();
      unsubAgentReq?.();
      unsubNotifClick?.();
      unsubStatus();
      unsubBrowserOpen();
      unsubVoiceShortcut();
      unsubCompanionStatus?.();
      unsubSkydiveStatus?.();
      unsubCompanionAction?.();
      unsubRemoteChat?.();
    };
  }, []);

  const voiceShortcutRef = useRef<string>("Shift+Command+D");
  voiceShortcutRef.current = normalizeVoiceConfig(desktopState.voice).voiceInputShortcut;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (voiceShortcutRef.current && matchesAccelerator(e, voiceShortcutRef.current)) {
        e.preventDefault();
        setSettingsOpen(false);
        setActiveNav("chat");
        setVoiceToggleNonce((n) => n + 1);
        return;
      }
      if (e.altKey && e.code === "Space") {
        e.preventDefault();
        window.stark.companionToggleMini?.().catch(() => {
          setCompanionOpen((v) => !v);
        });
        return;
      }
      if (quickSwitchOpen) {
        if (desktopModifier(e) && e.key.toLowerCase() === "k") {
          e.preventDefault();
          setQuickSwitchOpen(false);
        }
        return;
      }
      if (!desktopModifier(e)) return;
      const k = e.key.toLowerCase();
      if (e.shiftKey) {
        if (k === "n" && !nativeNewWindowShortcut) {
          e.preventDefault();
          void window.stark.openNewWindow();
        }
        return;
      }
      if (k === "k" && !settingsOpen) {
        e.preventDefault();
        setQuickSwitchOpen(true);
      } else if (k === "b") {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
      } else if (k === "n" && appModeRef.current !== "bot") {
        e.preventDefault();
        handleNewThreadRef.current();
      } else if (k === ",") {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      } else if (k === "d" && appModeRef.current !== "bot") {
        e.preventDefault();
        setSummaryOpen((v) => !v);
      } else if (k === "j" && appModeRef.current !== "bot") {
        e.preventDefault();
        setRightPane((r) => (r === "workspace" ? "none" : "workspace"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeProject, quickSwitchOpen, settingsOpen]);

  const ingestSessionMetadata = (sid: string, res: any, creating = false) => {
    const target = sessionEngine(sid) === "codex" ? codex : grok;
    const incoming: ModelOption[] = (res?.models?.availableModels || []).map((m: any) => ({
      modelId: m.modelId,
      name: m.name || m.modelId,
      description: m.description,
      contextWindow: m._meta?.totalContextTokens,
      supportsReasoningEffort: !!m._meta?.supportsReasoningEffort,
      reasoningEfforts: m._meta?.reasoningEfforts,
      defaultReasoningEffort: m._meta?.reasoningEffort,
      providerId: m.providerId,
      providerName: m.providerName,
    }));
    const current = res?.models?.currentModelId;
    const actual = res?.configOptions?.find((o: any) => o.id === "model")?.currentValue;
    // When the main process switches a loaded thread to a different provider,
    // the original config options still refer to the previous model.
    const options = current && actual && actual !== current ? [] : res?.configOptions;
    const saved = rememberSelection(sid, options, { modelId: current });
    if (!creating && activeSessionRef.current !== sid) return incoming;
    if (incoming.length) {
      target.setModels((prev) => {
        if (target === codex || !prev.length || !prev.every((m) => m.providerId && m.providerId !== "builtin-xai")) return incoming;
        const byId = new Map(incoming.map((m) => [m.modelId, m]));
        return prev.map((m) => {
          const match = byId.get(m.modelId);
          if (!match) return m;
          return {
            ...m,
            contextWindow: match.contextWindow || m.contextWindow,
            supportsReasoningEffort: match.supportsReasoningEffort,
            reasoningEfforts: match.reasoningEfforts,
            defaultReasoningEffort: match.defaultReasoningEffort,
          };
        });
      });
    }
    if (!creating && !pendingSelection(sid)) {
      const model = incoming.find((m) => m.modelId === saved.modelId) || target.models.find((m) => m.modelId === saved.modelId);
      if (model) {
        target.select(model, saved.effort);
      }
    }
    return incoming;
  };

  const pushHistory = (sid: string | null) => {
    setNavHistory((prev) => {
      const sliced = prev.slice(0, navIndex + 1);
      if (sliced[sliced.length - 1] === sid) return sliced;
      const next = [...sliced, sid];
      setNavIndex(next.length - 1);
      return next;
    });
  };

  const handleNewThread = (proj?: string | null) => {
    const target = typeof proj === "string" && proj.trim() ? proj : null;
    setSessionStart("idle");
    setSettingsOpen(false);
    setActiveNav("chat");
    if (target) {
      setActiveProject(target);
      setSelectedProjectForNewChat(target);
      setActiveCwd(target);
      refreshGit(target);
    } else {
      setSelectedProjectForNewChat(null);
      setActiveCwd(appInfo?.starkDir || "");
      setGitStatus(null);
    }
    setActiveSessionId(null);
    pushHistory(null);
  };

  const handleSelectThread = async (t: ThreadSummary, recordHistory = true) => {
    setSettingsOpen(false);
    setActiveNav("chat");
    setSessionStart("idle");
    activeSessionRef.current = t.sessionId;
    setActiveSessionId(t.sessionId);
    setActiveCwd(t.cwd);
    setActiveProject(t.projectRoot || t.cwd);
    if (recordHistory) pushHistory(t.sessionId);

    if (desktopState.unreadSessionIds.includes(t.sessionId)) {
      updateState({
        unreadSessionIds: desktopState.unreadSessionIds.filter((id) => id !== t.sessionId),
      });
    }

    refreshGit(t.cwd);
    const codexThread = sessionEngine(t.sessionId) === "codex";
    if (!codexThread) refreshCatalogs(t.cwd, t.sessionId);

    if (!messagesBySession[t.sessionId]) {
      loadingSessions.current.add(t.sessionId);
      setMessagesBySession((prev) => ({ ...prev, [t.sessionId]: [] }));
      if (codexThread) setHistoryRequests((prev) => ({ ...prev, [t.sessionId]: "" }));
      try {
        const loaded = await window.stark.loadSession({ sessionId: t.sessionId, cwd: t.cwd });
        ingestSessionMetadata(t.sessionId, loaded);
        if (codexThread) {
          const history = await window.stark.readSessionHistory(t.sessionId, t.cwd);
          setMessagesBySession((prev) => ({ ...prev, [t.sessionId]: history }));
          setHistoryRequests((prev) => {
            const next = { ...prev };
            delete next[t.sessionId];
            return next;
          });
          if (activeSessionRef.current === t.sessionId) refreshSessionTelemetry(t.sessionId);
          return;
        }
        const tsMeta = loaded?._desktopMessageTimestamps as
          | {
              user?: Array<number | null>;
              assistant?: Array<{ timestamp?: number | null; durationMs?: number }>;
              fallbackTimestamp?: number | null;
            }
          | undefined;
        const threadFallbackTs =
          (typeof tsMeta?.fallbackTimestamp === "number" && tsMeta.fallbackTimestamp > 0
            ? tsMeta.fallbackTimestamp
            : null) ||
          (t.updatedAt && Number.isFinite(Date.parse(t.updatedAt)) ? Date.parse(t.updatedAt) : null);

        setMessagesBySession((prev) => {
          let userIdx = 0;
          let assistantIdx = 0;
          return {
            ...prev,
            [t.sessionId]: (prev[t.sessionId] || []).map((m) => {
              let realTs = m.timestamp;
              let realDuration = m.durationMs;
              if (m.role === "user") {
                const candidate = tsMeta?.user?.[userIdx++];
                if (typeof candidate === "number" && candidate > 0) realTs = candidate;
                else if (threadFallbackTs) realTs = threadFallbackTs;
              } else if (m.role === "assistant") {
                const candidate = tsMeta?.assistant?.[assistantIdx++];
                if (typeof candidate?.timestamp === "number" && candidate.timestamp > 0) {
                  realTs = candidate.timestamp;
                } else if (threadFallbackTs) {
                  realTs = threadFallbackTs;
                }
                if (
                  !realDuration &&
                  typeof candidate?.durationMs === "number" &&
                  candidate.durationMs > 0
                ) {
                  realDuration = candidate.durationMs;
                }
              } else if (threadFallbackTs) {
                realTs = threadFallbackTs;
              }
              return { ...m, streaming: false, timestamp: realTs, durationMs: realDuration };
            }),
          };
        });
      } catch (error) {
        // Release an empty placeholder so reselecting this session retries the load.
        setMessagesBySession(prev => {
          if (prev[t.sessionId]?.length) return prev;
          const next = { ...prev };
          delete next[t.sessionId];
          return next;
        });
        if (codexThread) {
          const detail = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "") : "";
          setHistoryRequests((prev) => ({ ...prev, [t.sessionId]: detail || "Codex 会话加载失败" }));
        } else if (activeSessionRef.current === t.sessionId) showToast("会话加载失败，请重新选择该会话重试");
      } finally {
        loadingSessions.current.delete(t.sessionId);
      }
    }
    if (activeSessionRef.current === t.sessionId) refreshSessionTelemetry(t.sessionId);
  };
  handleSelectThreadRef.current = handleSelectThread;

  const appendSessionEvent = (sid: string, text: string, eventKind: "effort" | "model") => {
    setMessagesBySession((prev) => ({
      ...prev,
      [sid]: [
        ...(prev[sid] || []),
        {
          id: uid(),
          role: "event",
          text,
          eventKind,
          timestamp: Date.now(),
        },
      ],
    }));
  };

  const handleSend = async (
    opts?: { attachments?: string[]; planMode?: boolean; goalMode?: boolean; revision?: ChatMessage; followUpId?: string },
    directText?: string
  ) => {
    if (!activeSessionId && sessionStart === "starting") return;
    if (isCodex && !codexReady) return;
    if (switchingModel.current) return;
    const prior = activeSessionId && selectionFor(activeSessionId)?.modelId;
    if (!isCodex && prior && providerModels.some(m => m.modelId === prior) && !models.some(m => m.modelId === prior)) {
      showToast(tr("请切回这段对话的原服务商，或新建对话。"));
      return;
    }
    const revision = opts?.revision;
    if (activeSessionId && revising.current.has(activeSessionId) && !revision) return;
    if (activeSessionId && directText === undefined && sendingDrafts.current.has(activeSessionId)) return;
    const rawText = (directText ?? composerText).trim();
    const atts = revision ? revision.attachments || [] : opts?.attachments || pendingAttachments;
    const quotesToSend = revision ? revision.quotes || [] : directText ? [] : pendingQuotes;
    if (!rawText && atts.length === 0 && quotesToSend.length === 0) return;

    const prefixes: string[] = [];
    const gsdOn = isPluginOn("oh-my-claudecode");
    if (opts?.planMode) {
      prefixes.push(
        gsdOn
          ? "[GSD Spec & Plan Mode] 请严格按照 Spec → Plan → Implement → Verify 四阶段给出清晰方案并先确认边界再修改。"
          : "[Plan Mode] 请先给出清晰的分步执行计划，再进行修改。"
      );
    }
    if (opts?.goalMode) {
      prefixes.push(
        gsdOn
          ? "[GSD Goal Mode] 请围绕目标分阶段推进，每步执行编译/验证闭环直至完整达成。"
          : "[Goal Mode] 请围绕以下目标持续推进直至完成验证。"
      );
    }
    if (quotesToSend.length > 0) {
      const formattedQuotes = quotesToSend
        .map(
          (q, idx) =>
            `[引用片段 ${idx + 1}]${q.comment ? ` 评论：${q.comment}` : ""}\n> ${q.quoteText.replace(
              /\n/g,
              "\n> "
            )}`
        )
        .join("\n\n");
      prefixes.push(formattedQuotes);
    }
    if (atts.length > 0) {
      prefixes.push(`附加文件参考：\n${atts.map((p) => `- ${p}`).join("\n")}`);
    }
    let finalPrompt = [...prefixes, rawText].filter(Boolean).join("\n\n");
    if (!revision && pendingBoostSentenceRef.current && rawText) {
      const sidKey = activeSessionId || "__new__";
      const isOffNote = pendingBoostSentenceRef.current === BOOST_SUFFIX_OFF;
      if (!isOffNote || boostSentInSessionRef.current[sidKey]) {
        finalPrompt = `${finalPrompt}\n\n${pendingBoostSentenceRef.current}`;
        if (!isOffNote) boostSentInSessionRef.current[sidKey] = true;
        else boostSentInSessionRef.current[sidKey] = false;
      }
      pendingBoostSentenceRef.current = null;
    }

    const msgThumbs: Record<string, string> = { ...revision?.imageThumbs };
    for (const p of atts) {
      if (attachmentThumbs[p]) msgThumbs[p] = attachmentThumbs[p];
    }

    let sessionId = opts?.followUpId || activeSessionId;
    let startingSession = !sessionId;
    let sessionCwd = sessionId
      ? activeCwd || activeProject || appInfo?.defaultRepoRoot || ""
      : selectedProjectForNewChat || appInfo?.starkDir || appInfo?.defaultRepoRoot || "";

    try {
      if (!sessionId) {
        setSessionStart("starting");
        if (desktopState.execMode === "worktree" && gitStatus?.isGitRepo && selectedProjectForNewChat) {
          const slug = rawText.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20);
          const wt = await window.stark.gitCreateWorktree(sessionCwd, slug || undefined);
          sessionCwd = wt.path;
          setActiveCwd(wt.path);
        } else {
          setActiveCwd(sessionCwd);
        }

        const memoryChunks: string[] = [];
        if (desktopState.customInstructions) memoryChunks.push(desktopState.customInstructions);
        if (isPluginOn("dsh-livo-mind-mem")) {
          const mindMem = await window.stark.readPluginMemory("mind", sessionCwd).catch(() => null);
          if (mindMem?.content && mindMem.content.trim().length > 42) {
            memoryChunks.push(`[MindMem 长期记忆]\n${mindMem.content.slice(-3000)}`);
          }
        }
        if (isPluginOn("claude-mem")) {
          const projMem = await window.stark.readPluginMemory("project", sessionCwd).catch(() => null);
          if (projMem?.content && projMem.content.trim().length > 42) {
            memoryChunks.push(`[Claude-Mem 项目记忆]\n${projMem.content.slice(-3000)}`);
          }
        }

        const created = await window.stark.newSession({
          cwd: sessionCwd,
          engine,
          ...(isCodex && { modelId: selectedModel || undefined, reasoningEffort: reasoningEffort || undefined }),
          rules: memoryChunks.length > 0 ? memoryChunks.join("\n\n") : undefined,
        });
        if (!created?.sessionId) throw new Error("引擎未返回会话 ID");
        sessionId = created.sessionId;
        const available = ingestSessionMetadata(sessionId!, created, true);

        const title = (rawText || baseName(atts[0] || "新聊天")).slice(0, 44);
        const nextTitles = { ...desktopState.threadTitles, [sessionId!]: title };
        const isFridayMode = appModeRef.current === "friday";
        if (isFridayMode) {
          fridaySessionIdsRef.current.add(sessionId!);
          const nextFridayIds = Array.from(
            new Set([...(desktopState.fridaySessionIds || []), sessionId!])
          );
          await updateState({ threadTitles: nextTitles, fridaySessionIds: nextFridayIds });
        } else {
          await updateState({ threadTitles: nextTitles });
        }
        lastSessionByModeRef.current[isFridayMode ? "friday" : "stark"] = sessionId!;

        const summary: ThreadSummary = {
          sessionId: sessionId!,
          title,
          cwd: normPath(sessionCwd),
          projectRoot: normPath(selectedProjectForNewChat || sessionCwd),
          branch: gitStatus?.branch,
          isWorktree: desktopState.execMode === "worktree",
          modelId: selectedModel,
          updatedAt: new Date().toISOString(),
          running: true,
        };
        const prevDraftKey = currentThreadKeyRef.current;
        setThreads((prev) => [summary, ...prev.filter((x) => x.sessionId !== sessionId)]);
        setWorkspacesByThread((map) => {
          const draftWs = map[prevDraftKey];
          if (!draftWs || prevDraftKey === sessionId) return map;
          const nextMap = { ...map, [sessionId!]: draftWs };
          delete nextMap[prevDraftKey];
          return nextMap;
        });
        attachDraft(sessionId!);
        setActiveSessionId(sessionId);
        activeSessionRef.current = sessionId;
        currentThreadKeyRef.current = sessionId!;
        pushHistory(sessionId);
        startingSession = false;
        setSessionStart("idle");

        // Resolve the draft against the live ACP menu before the very first turn.
        const modelId = selectedModel || created.models?.currentModelId || "";
        const model = available.find((m) => m.modelId === modelId) || models.find((m) => m.modelId === modelId);
        const desired = selectedModel ? reasoningEffort : selectionFor(sessionId!)?.effort;
        const effort = effortCatalog(model, desired || "", true).selected?.id ?? "";
        setSelectedModel(modelId);
        setReasoningEffort(effort);
        if (!isCodex) applySelection(sessionId!, selectedModel, effort);
      }

      const sid = sessionId!;
      // Reserve this draft before waiting for the model. Queued follow-ups supply their own text.
      if (directText === undefined) sendingDrafts.current.add(sid);
      try {
        const selection = pendingSelection(sid);
        if (selection) await selection;
      } catch {
        restoreSelection(sid);
        if (sid === activeSessionRef.current) {
          // Queued text has already left the composer. Regular drafts are still intact.
          if (directText !== undefined && !revision) {
            setComposerText((draft) => draft || rawText);
            setPendingAttachments((current) => [...new Set([...atts, ...current])]);
          }
          showToast(tr("模型或推理强度设置失败，请重新选择。"));
        }
        return;
      }
      // Only consume the submitted draft after session setup succeeds. An edit
      // resends an earlier turn, even if it shares attachments with the draft.
      if (!revision) consumeDraft(sid, directText !== undefined ? undefined : composerText, quotesToSend, atts);
      if (atts.length > 0) {
        setSourcesBySession((prev) => ({
          ...prev,
          [sid]: Array.from(new Set([...(prev[sid] || []), ...atts])),
        }));
      }

      turnStartRef.current[sid] = Date.now();
      const userMsg: ChatMessage = {
        id: uid(),
        role: "user",
        text: rawText || (quotesToSend.length > 0 ? "" : atts.map(baseName).join(", ")),
        attachments: atts,
        imageThumbs: msgThumbs,
        quotes: quotesToSend.length > 0 ? quotesToSend : undefined,
        timestamp: Date.now(),
      };
      const assistantMsg: ChatMessage = {
        id: uid(),
        role: "assistant",
        text: "",
        thought: "",
        toolCalls: [],
        timeline: [],
        plan: [],
        timestamp: Date.now(),
        streaming: true,
      };

      setMessagesBySession((prev) => ({
        ...prev,
        [sid]: [...(prev[sid] || []), userMsg, assistantMsg],
      }));
      setRunningSessions((prev) => ({ ...prev, [sid]: true }));
      turnQuestionNotifiedRef.current.delete(sid);

      const promptRes = await window.stark.sendPrompt({ sessionId: sid, text: finalPrompt });
      const elapsed = Date.now() - (turnStartRef.current[sid] || Date.now());

      // Persist real run telemetry for Profile Insights
      const prevTel = desktopState.runTelemetry || {
        totalRuns: 0,
        fastModeRuns: 0,
        effortCounts: {},
        usedSkills: [],
        longestTurnMs: 0,
      };
      const matchedSkills = Array.from(rawText.matchAll(/(?:^|\s)\/([a-zA-Z0-9_-]+)/g)).map(
        (m) => m[1]
      );
      const nextEffortCounts = { ...(prevTel.effortCounts || {}) };
      if (reasoningEffort) {
        nextEffortCounts[reasoningEffort] = (nextEffortCounts[reasoningEffort] || 0) + 1;
      }
      updateState({
        runTelemetry: {
          totalRuns: (prevTel.totalRuns || 0) + 1,
          fastModeRuns: (prevTel.fastModeRuns || 0) + (subagentBoost ? 1 : 0),
          effortCounts: nextEffortCounts,
          usedSkills: Array.from(new Set([...(prevTel.usedSkills || []), ...matchedSkills])),
          longestTurnMs: Math.max(prevTel.longestTurnMs || 0, elapsed),
        },
      });

      setMessagesBySession((prev) => {
        const list = [...(prev[sid] || [])];
        const last = list[list.length - 1];
        if (last && last.role === "assistant") {
          list[list.length - 1] = {
            ...last,
            streaming: false,
            durationMs: elapsed,
            stopReason: promptRes?.stopReason,
          };
        }
        return { ...prev, [sid]: list };
      });

      // Mark unread if user switched away to another thread while this one finished
      if (activeSessionRef.current !== sid) {
        updateState({
          unreadSessionIds: Array.from(new Set([...desktopState.unreadSessionIds, sid])),
        });
      }

      // Native Codex-style desktop notification (Turn completion / Question)
      if (promptRes?.stopReason !== "cancelled") {
        const alreadyQuestioned = turnQuestionNotifiedRef.current.has(sid);
        turnQuestionNotifiedRef.current.delete(sid);
        if (!alreadyQuestioned) {
          const curList = messagesBySessionRef.current[sid] || [];
          const lastMsg = [...curList].reverse().find((m) => m.role === "assistant");
          const replyText = lastMsg?.text || "";
          const replyPreview = stripMarkdownForNotification(replyText, 120);
          const isFriday = fridaySessionIdsRef.current.has(sid);
          const notifCfg = normalizeNotificationConfig(
            desktopStateRef.current.notifications,
            desktopStateRef.current.notificationsEnabled
          );
          const threadTitle =
            desktopStateRef.current.threadTitles?.[sid] ||
            threadsRef.current.find((th) => th.sessionId === sid)?.title ||
            (rawText ? rawText.slice(0, 42) : isFriday ? "J.A.R.V.I.S." : "S.T.A.R.K.");
          const elapsedSec = Math.max(1, Math.round(elapsed / 1000));
          const treatAsQuestion = notifCfg.question && isConversationalQuestion(replyText);

          window.stark
            .notificationsNotify?.({
              category: treatAsQuestion ? "question" : "turn_complete",
              title: threadTitle,
              body: replyPreview || `已完成回复 · 用时 ${elapsedSec}s`,
              sessionId: sid,
              appMode: isFriday ? "friday" : "stark",
              backgroundThread: activeSessionRef.current !== sid,
            })
            .catch(() => {});
        }
      } else {
        turnQuestionNotifiedRef.current.delete(sid);
      }

      // Claude-Mem auto-capture compact episodic memory
      if (isPluginOn("claude-mem") && rawText) {
        window.stark
          .appendPluginMemory(
            "project",
            sessionCwd,
            `${rawText.slice(0, 120)} (${Math.max(1, Math.round(elapsed / 1000))}s)`
          )
          .catch(() => {});
      }

      // Telegram / Feishu completion notification
      const notifyPlg = managedPluginsRef.current.find((p) => p.id === "dsh-telegram-notify");
      if (notifyPlg?.enabled && notifyPlg.config?.notifyOnComplete !== false) {
        window.stark
          .sendPluginNotification({
            title: "任务已完成",
            message: `${rawText.slice(0, 80)} · 用时 ${Math.max(1, Math.round(elapsed / 1000))}s`,
          })
          .catch(() => {});
      }
    } catch (err: any) {
      const sid = sessionId;
      const rawErr = String(err?.message || err || "");
      const cleaned = rawErr.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "").trim();
      const friendlyError = /rate\s*limit|429|too many requests/i.test(cleaned)
        ? "请求频率受限（Rate limited）：当前大模型服务触发了限流，请稍等几秒后重试。"
        : cleaned || rawErr;
      if (startingSession) {
        const needsAuth = !isCodex && /authentication required/i.test(friendlyError);
        if (isCodex) retry();
        setSessionStart(needsAuth ? "auth" : "idle");
        if (!needsAuth) showToast(`无法创建会话：${friendlyError}`);
      } else if (sid) {
        setMessagesBySession((prev) => {
          const list = [...(prev[sid] || [])];
          const last = list[list.length - 1];
          if (last && last.role === "assistant") {
            list[list.length - 1] = { ...last, streaming: false, error: friendlyError };
          }
          return { ...prev, [sid]: list };
        });
      }
    } finally {
      const sid = startingSession ? null : sessionId;
      if (sid) {
        if (directText === undefined) sendingDrafts.current.delete(sid);
        setRunningSessions((prev) => ({ ...prev, [sid]: false }));
        refreshSessionTelemetry(sid);

        // Drain steer or next queued follow-up message automatically
        const steerItem = steerPendingRef.current[sid];
        if (steerItem) {
          steerPendingRef.current[sid] = null;
          setTimeout(() => {
            handleSend({ followUpId: sid, attachments: steerItem.attachments || [] }, steerItem.text);
          }, 90);
        } else {
          const pendingList = queuedBySessionRef.current[sid] || [];
          if (pendingList.length > 0) {
            const [nextItem, ...rest] = pendingList;
            setQueuedBySession((prev) => ({ ...prev, [sid]: rest }));
            setTimeout(() => {
              handleSend({ followUpId: sid, attachments: nextItem.attachments || [] }, nextItem.text);
            }, 90);
          }
        }
      }
      if (sid) setPermissionQueue(prev => prev.filter(req => req.sessionId !== sid));
      if (activeSessionRef.current === sid) refreshGit(sessionCwd);
      refreshSessions();
    }
  };

  const reviseUserMessage = async (message: ChatMessage, editedText?: string) => {
    const sid = activeSessionId;
    if (!sid || runningSessions[sid] || sendingDrafts.current.has(sid) || revising.current.has(sid)) {
      throw new Error(tr("请等待本轮回复结束，或先停止生成。"));
    }
    revising.current.add(sid);
    try {
      await pendingSelection(sid);
      const request = rewindRequest(sid, messagesBySessionRef.current[sid] || [], message);
      const res = await window.stark.rewindSession(request);
      if (!res.ok) throw new Error(res.error || tr("无法撤回这条消息，请重新打开对话后重试。"));
      setMessagesBySession((prev) => ({ ...prev, [sid]: beforeMessage(prev[sid] || [], message.id) }));
      if (editedText !== undefined) {
        await handleSend({ revision: message }, editedText);
      } else {
        refreshSessionTelemetry(sid);
        if (sid === activeSessionRef.current && !composerTextRef.current &&
            !pendingAttachmentsRef.current.length && !pendingQuotesRef.current.length) {
          setComposerText(message.text);
          setPendingAttachments(message.attachments || []);
          setPendingQuotes(message.quotes || []);
          if (message.imageThumbs) setAttachmentThumbs((prev) => ({ ...prev, ...message.imageThumbs }));
          requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".composer-textarea")?.focus());
        }
      }
    } finally {
      revising.current.delete(sid);
    }
  };

  const composeFollowUpText = (rawInput: string): string => {
    const clean = rawInput.trim();
    const quotes = pendingQuotesRef.current || [];
    if (quotes.length === 0) return clean;
    const quoteBlocks = quotes.map((q, idx) =>
      q.comment
        ? `[引用片段 ${idx + 1}] 评论: ${q.comment}\n> ${q.quoteText}`
        : `[引用片段 ${idx + 1}]\n> ${q.quoteText}`
    );
    return [quoteBlocks.join("\n\n"), clean].filter(Boolean).join("\n\n");
  };

  const handleQueueFollowUp = (text: string, explicitAtts?: string[]) => {
    const combined = composeFollowUpText(text);
    const atts = explicitAtts !== undefined ? explicitAtts : [...(pendingAttachmentsRef.current || [])];
    const sid = activeSessionId || activeSessionRef.current;
    if ((!combined && atts.length === 0) || !sid) return;
    setComposerText("");
    setPendingQuotes([]);
    if (explicitAtts === undefined) setPendingAttachments([]);
    setQueuedBySession((prev) => ({
      ...prev,
      [sid]: [...(prev[sid] || []), { id: uid(), text: combined, attachments: atts.length ? atts : undefined }],
    }));
  };

  const handleSteerFollowUp = async (text: string, explicitAtts?: string[]) => {
    const combined = composeFollowUpText(text);
    const atts = explicitAtts !== undefined ? explicitAtts : [...(pendingAttachmentsRef.current || [])];
    const sid = activeSessionId || activeSessionRef.current;
    if ((!combined && atts.length === 0) || !sid) return;
    setComposerText("");
    setPendingQuotes([]);
    if (explicitAtts === undefined) setPendingAttachments([]);
    if (!runningSessions[sid]) {
      // Backend already finished while F.R.I.D.A.Y typewriter was still draining: stop typewriter and send immediately
      if (appModeRef.current === "friday" && fridayTypingRef.current) {
        setFridayStopNonce((n) => n + 1);
      }
      setTimeout(() => {
        handleSend({ attachments: atts }, combined);
      }, 40);
      return;
    }
    steerPendingRef.current[sid] = { text: combined, attachments: atts };
    try {
      await window.stark.cancelSession(sid);
    } catch {
      const pending = steerPendingRef.current[sid];
      if (pending) {
        steerPendingRef.current[sid] = null;
        handleSend({ attachments: pending.attachments || [] }, pending.text);
      }
    }
  };

  const handleChangeAppMode = (mode: AppMode) => {
    if (appMode === "stark" || appMode === "friday") {
      lastSessionByModeRef.current[appMode] = activeSessionId;
    }
    setAppMode(mode);
    setSettingsOpen(false);
    setSummaryOpen(false);
    setFridayTyping(false);
    if (activeNav === "profile" || mode === "friday") setActiveNav("chat");

    if (mode === "friday" || mode === "stark") {
      const fridaySet = new Set<string>([
        ...Array.from(fridaySessionIdsRef.current),
        ...(desktopState.fridaySessionIds || []),
      ]);
      const candidate = lastSessionByModeRef.current[mode];
      const validCandidate =
        candidate &&
        threads.some((x) => x.sessionId === candidate) &&
        (mode === "friday" ? fridaySet.has(candidate) : !fridaySet.has(candidate))
          ? candidate
          : null;
      setActiveSessionId(validCandidate);
      activeSessionRef.current = validCandidate;
    }
  };

  // Drain any follow-up message queued while F.R.I.D.A.Y's trailing typewriter animation was finishing
  const prevFridayTypingRef = useRef(false);
  useEffect(() => {
    if (prevFridayTypingRef.current && !fridayTyping && appMode === "friday") {
      const sid = activeSessionRef.current;
      if (sid && !runningSessions[sid]) {
        const pendingList = queuedBySessionRef.current[sid] || [];
        if (pendingList.length > 0) {
          const [nextItem, ...rest] = pendingList;
          setQueuedBySession((prev) => ({ ...prev, [sid]: rest }));
          setTimeout(() => {
            handleSend({ attachments: nextItem.attachments || [] }, nextItem.text);
          }, 90);
        }
      }
    }
    prevFridayTypingRef.current = fridayTyping;
  }, [fridayTyping, appMode, runningSessions]);

  const openSideTab = (tab: Partial<SideTab>) => {
    setRightPane("workspace");
    const id = `tab-${uid()}`;
    const newTab: SideTab = {
      id,
      kind: tab.kind || "new",
      title: tab.title || "新标签页",
      filePath: tab.filePath,
      url: tab.url,
      initialCommand: tab.initialCommand,
      initialQuote: tab.initialQuote,
      quoteNonce: tab.quoteNonce,
    };
    setSideTabs((prev) => [...prev, newTab]);
    setActiveSideTabId(id);
  };

  const openBrowserTab = (url?: string, title?: string) => {
    updateCurrentWorkspace((cur) => {
      const existing = cur.tabs.find((t) => t.kind === "browser" || t.kind === "url");
      if (existing) {
        return {
          ...cur,
          rightPane: "workspace",
          activeTabId: existing.id,
          tabs: url
            ? cur.tabs.map((t) =>
                t.id === existing.id
                  ? {
                      ...t,
                      kind: "browser" as const,
                      url,
                      title: title || url.replace(/^https?:\/\//i, "").slice(0, 26) || "内置浏览器",
                    }
                  : t
              )
            : cur.tabs,
        };
      }
      const id = `tab-${uid()}`;
      return {
        rightPane: "workspace",
        activeTabId: id,
        tabs: [
          ...cur.tabs.filter((t) => !(cur.tabs.length === 1 && t.kind === "new")),
          {
            id,
            kind: "browser" as const,
            title:
              title ||
              (url ? url.replace(/^https?:\/\//i, "").slice(0, 26) : tr("内置浏览器")),
            url,
          },
        ],
      };
    });
  };

  const allSideChatsMap = useMemo(() => {
    const map: Record<string, SideChatRecord> = {};
    for (const list of Object.values(desktopState.sideChatsByThread || {})) {
      for (const rec of list || []) {
        map[rec.id] = rec;
      }
    }
    return map;
  }, [desktopState.sideChatsByThread]);

  const currentThreadSideChats = useMemo(
    () => (desktopState.sideChatsByThread?.[currentParentThreadKey] || []),
    [desktopState.sideChatsByThread, currentParentThreadKey]
  );

  // Auto-hide Overview panel when chat surface narrows (<760px) unless pinned (Image 2 behavior)
  useEffect(() => {
    const el = chatSurfaceRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width || 0;
      const isNarrow = w > 0 && w < 760;
      if (isNarrow && !prevSurfaceNarrowRef.current && summaryOpen && !summaryPinned) {
        setSummaryOpen(false);
      }
      prevSurfaceNarrowRef.current = isNarrow;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [summaryOpen, summaryPinned]);

  const toggleSummaryPinned = useCallback(() => {
    setSummaryPinned((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("stark.summaryPinned", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleRegisterSideChatSession = useCallback(
    (sid: string) => {
      if (!sid) return;
      sideChatSessionIdsRef.current.add(sid);
      setThreads((prev) => prev.filter((t) => t.sessionId !== sid));
      setDesktopState((prev) => {
        const cur = prev.sideChatSessionIds || [];
        if (cur.includes(sid)) return prev;
        const nextIds = Array.from(new Set([...cur, sid]));
        window.stark.saveState({ sideChatSessionIds: nextIds }).catch(() => {});
        return { ...prev, sideChatSessionIds: nextIds };
      });
    },
    []
  );

  const handleSyncSideChat = useCallback((record: SideChatRecord) => {
    if (record.sessionId) {
      sideChatSessionIdsRef.current.add(record.sessionId);
      setThreads((prev) => prev.filter((t) => t.sessionId !== record.sessionId));
    }
    setDesktopState((prev) => {
      const byThread = { ...(prev.sideChatsByThread || {}) };
      const existingList = [...(byThread[record.parentThreadKey] || [])];
      const idx = existingList.findIndex((r) => r.id === record.id);
      if (idx >= 0) existingList[idx] = record;
      else existingList.unshift(record);
      byThread[record.parentThreadKey] = existingList.slice(0, 12);

      const nextIds = record.sessionId
        ? Array.from(new Set([...(prev.sideChatSessionIds || []), record.sessionId]))
        : prev.sideChatSessionIds || [];

      window.stark
        .saveState({ sideChatsByThread: byThread, sideChatSessionIds: nextIds })
        .catch(() => {});
      return {
        ...prev,
        sideChatsByThread: byThread,
        sideChatSessionIds: nextIds,
      };
    });
  }, []);

  const openSideChatTabForRecord = (
    targetRecord?: SideChatRecord,
    opts?: { initialQuote?: string; forceNew?: boolean }
  ) => {
    setRightPane("workspace");
    const nonce = Date.now();
    const recordToUse = opts?.forceNew
      ? undefined
      : targetRecord || currentThreadSideChats[0];
    const sideChatId = recordToUse?.id || `sc-${uid()}`;
    const parentKey = recordToUse?.parentThreadKey || currentParentThreadKey;
    const tabTitle =
      recordToUse && recordToUse.title && recordToUse.title !== "侧边聊天"
        ? recordToUse.title.slice(0, 14)
        : tr("侧边聊天");

    setSideTabs((prev) => {
      const existingTab = prev.find(
        (t) =>
          t.kind === "side-chat" &&
          (t.sideChatId === sideChatId ||
            (!opts?.forceNew && t.parentThreadKey === parentKey))
      );
      if (existingTab) {
        setActiveSideTabId(existingTab.id);
        return prev.map((t) =>
          t.id === existingTab.id
            ? {
                ...t,
                sideChatId,
                parentThreadKey: parentKey,
                title: tabTitle,
                ...(opts?.initialQuote
                  ? { initialQuote: opts.initialQuote, quoteNonce: nonce }
                  : {}),
              }
            : t
        );
      }
      const id = `tab-${uid()}`;
      setActiveSideTabId(id);
      return [
        ...prev.filter((t) => !(prev.length === 1 && t.kind === "new")),
        {
          id,
          kind: "side-chat" as const,
          title: tabTitle,
          sideChatId,
          parentThreadKey: parentKey,
          initialQuote: opts?.initialQuote,
          quoteNonce: opts?.initialQuote ? nonce : undefined,
        },
      ];
    });
  };

  const openAskInSideChat = (quoteText: string) => {
    openSideChatTabForRecord(currentThreadSideChats[0], { initialQuote: quoteText });
  };

  const decoratedThreads = useMemo(() => {
    const hiddenSideIds = new Set<string>([
      ...Array.from(sideChatSessionIdsRef.current),
      ...(desktopState.sideChatSessionIds || []),
    ]);
    for (const list of Object.values(desktopState.sideChatsByThread || {})) {
      for (const rec of list || []) {
        if (rec.sessionId) hiddenSideIds.add(rec.sessionId);
      }
    }
    const fridaySet = new Set<string>([
      ...Array.from(fridaySessionIdsRef.current),
      ...(desktopState.fridaySessionIds || []),
    ]);
    return threads
      .filter((t) => {
        if (hiddenSideIds.has(t.sessionId)) return false;
        if (appMode === "friday") return fridaySet.has(t.sessionId);
        return !fridaySet.has(t.sessionId);
      })
      .map((t) => ({
        ...t,
        running: Boolean(runningSessions[t.sessionId]),
        pinned: desktopState.pinnedSessionIds.includes(t.sessionId),
        archived: desktopState.archivedSessionIds.includes(t.sessionId),
        unread: desktopState.unreadSessionIds.includes(t.sessionId),
        title: desktopState.threadTitles[t.sessionId] || t.title,
        projectRoot: desktopState.threadProjects[t.sessionId] || t.projectRoot,
        section: desktopState.threadSections[t.sessionId],
      }));
  }, [threads, runningSessions, desktopState, appMode]);

  const activeThread = decoratedThreads.find((t) => t.sessionId === activeSessionId) || null;
  // Codex archives its native thread. Remove the local row only after the engine confirms.
  const removeThreads = async (ids: string[]) => {
    const removed = new Set<string>();
    let failure = "";
    for (const id of ids) {
      const result = await window.stark.deleteSession(id).catch((error) => ({ ok: false, error: error.message }));
      if (result.ok) removed.add(id);
      else failure ||= result.error || "移除聊天失败";
    }
    if (removed.size) {
      setThreads((prev) => prev.filter((t) => !removed.has(t.sessionId)));
      setMessagesBySession((prev) => {
        const next = { ...prev };
        for (const id of removed) delete next[id];
        return next;
      });
      setActiveSessionId((prev) => prev && removed.has(prev) ? null : prev);
      const state = desktopStateRef.current;
      const keep = (id: string) => !removed.has(id);
      await updateState({
        pinnedSessionIds: state.pinnedSessionIds.filter(keep),
        archivedSessionIds: state.archivedSessionIds.filter(keep),
        unreadSessionIds: state.unreadSessionIds.filter(keep),
      });
    }
    if (failure) showToast(failure);
    else if (ids.some((id) => sessionEngine(id) === "codex")) showToast("已从列表移除，Codex 会话已在 CLI 中归档");
    else showToast(ids.length === 1 ? "已删除聊天" : `已删除 ${removed.size} 条聊天记录`);
  };
  const switchEngine = (next: typeof engine) => {
    if (switchingModel.current || sessionStart === "starting" || next === engine) return;
    choose(next);
    if (activeSessionId) {
      handleNewThread(activeThread?.projectRoot || activeCwd);
    } else {
      setSessionStart("idle");
    }
  };
  const archivedThreads = decoratedThreads.filter((t) => t.archived);
  const activeMessages = activeSessionId ? messagesBySession[activeSessionId] || [] : [];

  const threadPreviews = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [sid, list] of Object.entries(messagesBySession)) {
      if (!list || list.length === 0) continue;
      for (let i = list.length - 1; i >= 0; i--) {
        const txt = (list[i].text || "").replace(/[#*`>\n]+/g, " ").replace(/\s+/g, " ").trim();
        if (txt) {
          map[sid] = txt.slice(0, 140);
          break;
        }
      }
    }
    return map;
  }, [messagesBySession]);
  const activeSources = useMemo(() => {
    const base = activeSessionId ? sourcesBySession[activeSessionId] || [] : pendingAttachments;
    const set = new Set<string>(base);
    for (const m of activeMessages) {
      for (const att of m.attachments || []) {
        if (att) set.add(att);
      }
    }
    return Array.from(set);
  }, [activeSessionId, sourcesBySession, pendingAttachments, activeMessages]);

  const activeSourceThumbs = useMemo(() => {
    const out: Record<string, string> = { ...attachmentThumbs };
    for (const m of activeMessages) {
      if (m.imageThumbs) {
        Object.assign(out, m.imageThumbs);
      }
    }
    return out;
  }, [attachmentThumbs, activeMessages]);

  const activeSubagents = useMemo<SummarySubagentItem[]>(() => {
    const map = new Map<string, SummarySubagentItem>();
    for (const m of activeMessages) {
      for (const blk of m.timeline || []) {
        if (blk.kind === "subagent") {
          map.set(blk.toolCallId, {
            id: blk.toolCallId,
            title: blk.title,
            status: blk.status,
          });
        }
      }
      for (const tc of m.toolCalls || []) {
        const s = `${tc.kind || ""} ${tc.title || ""}`.toLowerCase();
        if (
          s === "task" ||
          s.includes("subagent") ||
          s.startsWith("task ") ||
          s.includes("delegate")
        ) {
          if (!map.has(tc.toolCallId)) {
            map.set(tc.toolCallId, {
              id: tc.toolCallId,
              title: tc.title,
              status: tc.status,
            });
          }
        }
      }
    }
    return Array.from(map.values());
  }, [activeMessages]);
  const isCurrentRunning = Boolean(activeSessionId && runningSessions[activeSessionId]);
  const projects =
    desktopState.projects.length > 0
      ? desktopState.projects
      : appInfo?.defaultRepoRoot
        ? [appInfo.defaultRepoRoot]
        : [];
  const companyName =
    appInfo?.companyName ||
    "Shenzhen Doraemon's Pocket Artificial Intelligence Basic Technology Research Co., Ltd.";

  const currentProfile: UserProfile = useMemo(
    () => ({
      displayName: desktopState.profile?.displayName || "S.T.A.R.K.",
      username: desktopState.profile?.username || "doraemons_pocket",
      avatarDataUrl: desktopState.profile?.avatarDataUrl ?? null,
      avatarRawDataUrl: desktopState.profile?.avatarRawDataUrl ?? null,
      avatarShape: desktopState.profile?.avatarShape || "cloud",
      isPublic: Boolean(desktopState.profile?.isPublic),
      visibility: {
        showStats: desktopState.profile?.visibility?.showStats ?? true,
        showActivity: desktopState.profile?.visibility?.showActivity ?? true,
        showPlugins: desktopState.profile?.visibility?.showPlugins ?? true,
        showInsights: desktopState.profile?.visibility?.showInsights ?? true,
      },
      featuredWorks: desktopState.profile?.featuredWorks || [],
    }),
    [desktopState.profile]
  );

  const buildTranscriptMarkdown = () =>
    activeMessages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => `### ${m.role === "user" ? "User" : "S.T.A.R.K."}\n\n${m.text}`)
      .join("\n\n---\n\n");

  const handleAddProject = async () => {
    const picked = await window.stark.pickFolder();
    if (!picked) return;
    const next = Array.from(new Set([picked, ...projects]));
    await updateState({ projects: next });
    setActiveProject(picked);
    setSelectedProjectForNewChat(picked);
    setActiveCwd(picked);
    setActiveSessionId(null);
    refreshGit(picked);
    refreshAllProjectBranches(next, picked);
    refreshCatalogs(picked, null);
  };

  const handleToggleSubagentBoost = (next: boolean) => {
    setSubagentBoost(next);
    try {
      window.localStorage.setItem("stark.subagentBoost", next ? "1" : "0");
    } catch {
      // ignore
    }
    const sidKey = activeSessionId || "__new__";
    if (next) {
      pendingBoostSentenceRef.current = BOOST_SUFFIX_ON;
    } else if (boostSentInSessionRef.current[sidKey]) {
      pendingBoostSentenceRef.current = BOOST_SUFFIX_OFF;
    } else {
      pendingBoostSentenceRef.current = null;
    }
    showToast(next ? "已开启子智能体加速偏好（将在下一条消息生效）" : "已关闭子智能体加速偏好");
  };

  const resolvedLang = useMemo(
    () => resolveLanguageCode(desktopState.appLanguage),
    [desktopState.appLanguage]
  );
  const tr = useCallback(
    (k: string, vars?: Record<string, string | number>) => translateRaw(resolvedLang, k, vars),
    [resolvedLang]
  );

  async function handleAccount(action: "login" | "logout") {
    if (authBusy) return;
    if (action === "login") openAuthSettings("account");
    setAuthBusy(action);
    setAuthError("");
    try {
      const result = action === "login" ? await window.stark.authStartOAuth() : await window.stark.authLogout();
      if ("cancelled" in result && result.cancelled) return;
      setAuthInfo(result);
      showToast(tr(action === "login" ? "已登录 xAI 账号" : "已退出登录"));
    } catch (error) {
      const details = error instanceof Error ? error.message : "";
      const reason = [
        "当前引擎不支持浏览器登录，请检查账号配置或使用模型提供商。",
        "登录超时，请重新登录。",
        "尚未确认登录，请完成浏览器授权后刷新。",
      ].find(msg => details.endsWith(msg));
      const message = reason || (action === "login" ? "登录未完成，请检查网络和默认浏览器后重试。" : "未能退出登录，请刷新后重试。");
      setAuthError(message);
      showToast(tr(message));
    } finally {
      setAuthBusy(null);
    }
  }

  const switchProvider = async (model: ModelOption) => {
    if (isCodex || !model.providerId || switchingModel.current) return false;
    if (sessionStart === "starting" || sendingDrafts.current.size || Object.values(runningSessions).some(Boolean)) {
      showToast(tr("有任务正在运行，请等完成后再切换服务商。"));
      return false;
    }
    switchingModel.current = true;
    setSwitchingProvider(true);
    try {
      const result = await window.stark.switchWorkspaceModel({ providerId: model.providerId, modelId: model.modelId });
      if (!result.ok) {
        if (result.busy) showToast(tr("有任务正在运行，请等完成后再切换服务商。"));
        else showToast(tr("切换模型失败，请重试。"));
        return false;
      }
      const target = result.models.find(m => m.providerId === model.providerId && m.modelId === model.modelId);
      if (!target) throw new Error("Model unavailable after provider switch");
      grok.setModels(result.models);
      grok.select(target);
      // Keep drafts keyed to their original thread. An unsent new-chat draft stays visible.
      if (activeSessionId && activeSessionRef.current === activeSessionId) {
        choose("grok");
        handleNewThread(activeCwd);
      }
      return true;
    } catch {
      showToast(tr("切换模型失败，请重试。"));
      return false;
    } finally {
      switchingModel.current = false;
      setSwitchingProvider(false);
    }
  };

  const changeSelection = async (modelId: string | null, effort: string) => {
    if (modelId) setSelectedModel(modelId);
    setReasoningEffort(effort);
    if (!activeSessionId) return true;
    if (!selectionFor(activeSessionId)) {
      rememberSelection(activeSessionId, [], { modelId: selectedModel, effort: reasoningEffort });
    }
    try {
      await applySelection(activeSessionId, modelId, effort);
      return true;
    } catch {
      if (activeSessionRef.current === activeSessionId && !pendingSelection(activeSessionId)) {
        restoreSelection(activeSessionId);
        showToast(tr("模型或推理强度设置失败，请重新选择。"));
      }
      return false;
    }
  };

  const handleToggleManagedPlugin = useCallback(
    async (pluginId: string, enabled: boolean) => {
      const res = await window.stark.togglePlugin(pluginId, enabled);
      setManagedPlugins(res.plugins || []);
      const target = (res.plugins || []).find((p) => p.id === pluginId);
      await refreshCatalogs(activeCwd || activeProject || appInfo?.defaultRepoRoot || "", activeSessionId);
      showToast(
        `${enabled ? "已开启" : "已关闭"} ${target?.name || pluginId}${
          res.requiresRestart ? "（已热同步 MCP 配置）" : ""
        }`
      );
    },
    [activeCwd, activeProject, activeSessionId, appInfo?.defaultRepoRoot, refreshCatalogs, showToast]
  );

  const handleUpdateManagedPluginConfig = useCallback(
    async (pluginId: string, patch: Record<string, any>) => {
      const res = await window.stark.updatePluginConfig(pluginId, patch);
      setManagedPlugins(res.plugins || []);
      if (res.requiresRestart) {
        await refreshCatalogs(activeCwd || activeProject || appInfo?.defaultRepoRoot || "", activeSessionId);
      }
    },
    [activeCwd, activeProject, activeSessionId, appInfo?.defaultRepoRoot, refreshCatalogs]
  );

  const handleAddCustomMcp = useCallback(
    async (input: { name: string; command?: string; args?: string; url?: string; description?: string }) => {
      const res = await window.stark.addCustomMcp(input);
      setManagedPlugins(res.plugins || []);
      await refreshCatalogs(activeCwd || activeProject || appInfo?.defaultRepoRoot || "", activeSessionId);
      showToast(`已添加并启用 MCP：${input.name}`);
    },
    [activeCwd, activeProject, activeSessionId, appInfo?.defaultRepoRoot, refreshCatalogs, showToast]
  );

  const handleDeleteCustomPlugin = useCallback(
    async (pluginId: string) => {
      const res = await window.stark.deleteCustomPlugin(pluginId);
      setManagedPlugins(res.plugins || []);
      await refreshCatalogs(activeCwd || activeProject || appInfo?.defaultRepoRoot || "", activeSessionId);
      showToast("已删除自定义插件");
    },
    [activeCwd, activeProject, activeSessionId, appInfo?.defaultRepoRoot, refreshCatalogs, showToast]
  );

  const handleImportGithubPlugin = useCallback(
    async (repoInput: string) => {
      const res = await window.stark.importGithubPlugin(repoInput);
      if (res.ok) {
        if (res.plugins) setManagedPlugins(res.plugins);
        if (res.nativePluginId === "stark-powertools") {
          const freshPt = await window.stark.powertoolsGetState().catch(() => null);
          if (freshPt) setPowertoolsState(freshPt);
        }
        await refreshCatalogs(activeCwd || activeProject || appInfo?.defaultRepoRoot || "", activeSessionId);
        showToast(
          res.message ||
            `已导入 ${res.repo}（${res.importedSkills || 0} 技能 / ${res.importedMcps || 0} MCP）`
        );
      } else {
        showToast(res.error || "GitHub 导入失败");
      }
      return {
        ok: Boolean(res.ok),
        error: res.error,
        nativePluginId: res.nativePluginId,
      };
    },
    [activeCwd, activeProject, activeSessionId, appInfo?.defaultRepoRoot, refreshCatalogs, showToast]
  );

  const powertoolsEnabled = isPluginOn("stark-powertools");
  const powertoolsConfig = powertoolsState?.config || null;
  const powertoolsHasUpdate = Boolean(powertoolsUpdateCheck?.hasUpdate);

  useEffect(() => {
    if (!powertoolsEnabled || !powertoolsConfig?.unreadTitleBadge) {
      document.title = "S.T.A.R.K.";
      return;
    }
    const unreadCount = decoratedThreads.filter((t) => t.unread && !t.archived).length;
    document.title = unreadCount > 0 ? `(${unreadCount}) S.T.A.R.K.` : "S.T.A.R.K.";
  }, [powertoolsEnabled, powertoolsConfig?.unreadTitleBadge, decoratedThreads]);

  const handleSavePowertoolsConfig = useCallback(async (patch: Partial<PowertoolsConfig>) => {
    const res = await window.stark.powertoolsSaveConfig(patch);
    setPowertoolsState((prev) => (prev ? { ...prev, config: res.config } : prev));
  }, []);

  const handleSavePowertoolsCss = useCallback(async (css: string) => {
    const res = await window.stark.powertoolsSaveCss(css);
    setPowertoolsState((prev) => (prev ? { ...prev, customCss: res.css } : prev));
  }, []);

  const handleCheckPowertoolsUpdate = useCallback(async (channel?: "stable" | "beta") => {
    const res = await window.stark.powertoolsCheckUpdate(channel);
    setPowertoolsUpdateCheck(res);
    if (res?.meta) {
      setPowertoolsState((prev) => (prev ? { ...prev, meta: res.meta! } : prev));
    }
    return res;
  }, []);

  const handleApplyPowertoolsUpdate = useCallback(
    async (channel?: "stable" | "beta") => {
      const res = await window.stark.powertoolsApplyUpdate(channel);
      if (res.ok) {
        if (res.meta) {
          setPowertoolsState((prev) => (prev ? { ...prev, meta: res.meta! } : prev));
        }
        setPowertoolsUpdateCheck((prev) =>
          prev
            ? {
                ...prev,
                currentVersion: res.installedVersion || prev.latestVersion || prev.currentVersion,
                hasUpdate: false,
                meta: res.meta || prev.meta,
              }
            : prev
        );
        await refreshCatalogs(activeCwd || activeProject || appInfo?.defaultRepoRoot || "", activeSessionId);
        showToast(
          `S.T.A.R.K. Powertools 已更新至 v${res.installedVersion}（同步 ${(res.syncedSkills || []).length} 项技能）`
        );
        return true;
      }
      showToast(res.error || "更新 Powertools 失败");
      return false;
    },
    [activeCwd, activeProject, activeSessionId, appInfo?.defaultRepoRoot, refreshCatalogs, showToast]
  );

  const powertoolsProgressEnabled = Boolean(powertoolsEnabled && powertoolsConfig?.progressOrb);
  const anySessionRunning = Object.values(runningSessions).some(Boolean);
  handleSendRef.current = (txt: string) => {
    handleSend(undefined, txt);
  };
  handleNewThreadRef.current = () => {
    handleNewThread(null);
  };

  useEffect(() => {
    const state = pendingPermission ? "waiting" : anySessionRunning ? "running" : "idle";
    const runningSid = pendingPermission?.sessionId || Object.entries(runningSessions).find(([, v]) => Boolean(v))?.[0] || activeSessionId;
    const targetThread = runningSid ? threads.find((th) => th.sessionId === runningSid) : null;
    const threadTitle =
      (runningSid && desktopState.threadTitles?.[runningSid]) ||
      targetThread?.title ||
      "";
    const curMsgs = runningSid ? messagesBySession[runningSid] || [] : [];
    const lastAssistant = [...curMsgs].reverse().find((m) => m.role === "assistant");
    const activeTool = [...(lastAssistant?.toolCalls || [])]
      .reverse()
      .find((tc) => tc.status !== "completed" && tc.status !== "failed");
    const editedCount = new Set(
      (lastAssistant?.toolCalls || [])
        .filter((tc) => {
          const k = (tc.kind || "").toLowerCase();
          const tl = (tc.title || "").toLowerCase();
          return k === "edit" || k === "write" || /^(edit|write|create|patch|apply)\b/.test(tl);
        })
        .flatMap((tc) => (tc.locations || []).map((l) => l.path).filter(Boolean))
    ).size;

    let statusText = "";
    if (pendingPermission) {
      statusText = pendingPermission.questions?.length ? "等待你的回复" : "等待你的批准";
    } else if (anySessionRunning) {
      statusText = activeTool?.title
        ? activeTool.title.slice(0, 38)
        : "正在思考...";
    } else if (lastAssistant && !lastAssistant.streaming && threadTitle) {
      if (editedCount > 0) {
        statusText = `已编辑 ${editedCount} 个文件`;
      } else if (lastAssistant.durationMs) {
        statusText = `已完成 · 用时 ${Math.max(1, Math.round(lastAssistant.durationMs / 1000))}s`;
      }
    }

    window.stark
      .companionBroadcastActivity?.({
        state,
        label: statusText,
        threadId: runningSid || null,
        threadTitle,
        statusText,
      })
      .catch(() => {});
  }, [anySessionRunning, pendingPermission, runningSessions, activeSessionId, threads, desktopState.threadTitles, messagesBySession]);

  if (settingsOpen) {
    return (
      <I18nProvider appLanguage={desktopState.appLanguage || "auto"}>
      <AppearanceRuntimeController
        appearance={desktopState.appearance}
        effectiveTheme={effectiveTheme}
      />
      {powertoolsState && (
        <PowertoolsStyleController
          enabled={powertoolsEnabled}
          config={powertoolsState.config}
          customCss={powertoolsState.customCss}
        />
      )}
      <SettingsPage
        initialSection={settingsSection}
        engineUpdates={engineUpdates}
        onBack={() => {
          setSettingsOpen(false);
          if (appMode === "friday") setActiveNav("chat");
        }}
        appInfo={appInfo}
        profile={currentProfile}
        onOpenProfile={() => {
          setSettingsOpen(false);
          setActiveNav("profile");
        }}
        desktopState={desktopState}
        effectiveTheme={effectiveTheme}
        onUpdateState={updateState}
        onChangeTheme={async (t) => {
          await window.stark.setTheme(t);
          updateState({ theme: t });
        }}
        authInfo={authInfo}
        backendStatus={backendStatus}
        models={grok.models}
        onModelsUpdated={(nextModels, preferredModelId) => {
          grok.setModels(nextModels);
          if (preferredModelId || !nextModels.some((m) => m.modelId === grok.selectedModel)) {
            const found = nextModels.find((m) => m.modelId === preferredModelId) || nextModels[0];
            grok.select(found);
          }
        }}
        onSelectModelAndBack={async (found) => {
          if (isCodex) {
            grok.select(found);
            switchEngine("grok");
            setSettingsOpen(false);
            setActiveNav("chat");
            return;
          }
          const modelId = found.modelId;
          const prefs = desktopState.effortSlider;
          const previous = effortCatalog(models.find((m) => m.modelId === selectedModel), reasoningEffort, !!prefs?.showOff);
          const next = modelId !== selectedModel
            ? effortAfterSwitch(previous, found, prefs?.carryEffort !== false, !!prefs?.showOff)
            : reasoningEffort;
          if (!await changeSelection(modelId, next)) return;
          setSettingsOpen(false);
          setActiveNav("chat");
          showToast(`已切换模型为 ${found?.name || modelId}`);
        }}
        plugins={plugins}
        managedPlugins={managedPlugins}
        skills={skills}
        mcpServers={mcpServers}
        onTogglePlugin={handleToggleManagedPlugin}
        onOpenPluginsCatalog={() => {
          setSettingsOpen(false);
          setAppMode("stark");
          setActiveNav("plugins");
        }}
        onOpenSshTerminal={(host) => {
          setSettingsOpen(false);
          setAppMode("stark");
          setActiveNav("chat");
          openSideTab({
            kind: "terminal",
            title: `SSH · ${host.name}`,
            initialCommand: host.sshCommand || `ssh ${host.user}@${host.host}`,
          });
          showToast(`正在连接 SSH：${host.name}`);
        }}
        onOpenRemoteUrl={(url, title) => {
          setSettingsOpen(false);
          setAppMode("stark");
          setActiveNav("chat");
          openBrowserTab(url, title);
        }}
        archivedThreads={archivedThreads}
        worktrees={worktrees}
        activeCwd={activeCwd}
        sessionUsage={sessionUsage}
        authBusy={authBusy}
        authError={authError}
        onLogin={() => handleAccount("login")}
        onLogout={() => handleAccount("logout")}
        onRefreshAuth={async () => {
          setAuthError("");
          setAuthInfo(await window.stark.authInfo());
        }}
        onRestartBackend={async () => {
          setBackendStatus(await window.stark.backendRestart());
          setAuthInfo(await window.stark.authInfo());
        }}
        onUnarchiveThread={(sid) =>
          updateState({
            archivedSessionIds: desktopState.archivedSessionIds.filter((id) => id !== sid),
          })
        }
        onDeleteThread={(sid) => removeThreads([sid])}
        onArchiveAllChats={async () => {
          const allIds = Array.from(
            new Set([
              ...desktopState.archivedSessionIds,
              ...threads.map((t) => t.sessionId),
            ])
          );
          await updateState({ archivedSessionIds: allIds });
          setActiveSessionId(null);
          showToast("已归档所有聊天");
        }}
        onDeleteAllChats={() => removeThreads(threads.map((t) => t.sessionId))}
        onCreateWorktree={async (name) => {
          const wt = await window.stark.gitCreateWorktree(activeCwd, name);
          setActiveCwd(wt.path);
          refreshGit(wt.path);
        }}
        onRemoveWorktree={async (wtPath) => {
          await window.stark.gitRemoveWorktree(activeCwd, wtPath);
          refreshGit(activeProject);
        }}
        onRefreshWorktrees={async () => {
          await refreshGit(activeCwd || activeProject);
        }}
        onAddProject={async () => {
          const picked = await window.stark.pickFolder();
          if (picked) {
            const st = await window.stark.getState();
            setDesktopState(st);
            showToast(`已添加项目：${baseName(picked)}`);
          }
        }}
        onShowToast={showToast}
      />
      </I18nProvider>
    );
  }

  const topbarTitle =
    activeNav === "automations"
      ? tr("定时任务")
      : activeNav === "library"
        ? tr("资料空间")
        : activeNav === "review"
          ? tr("代码审查")
          : activeNav === "plugins"
            ? tr("插件与 MCP")
            : activeNav === "powertools"
              ? "Powertools"
              : activeNav === "sites"
              ? tr("站点")
              : activeNav === "agents"
                ? tr("智能体")
                : activeNav === "health"
                  ? tr("系统健康")
                  : activeThread?.title || tr("新聊天");

  return (
    <I18nProvider appLanguage={desktopState.appLanguage || "auto"}>
    <EngineUpdateNotice
      updates={engineUpdates}
      onOpen={() => {
        setSettingsSection("about");
        setSettingsOpen(true);
      }}
    />
    <AppearanceRuntimeController
      appearance={desktopState.appearance}
      effectiveTheme={effectiveTheme}
    />
    {powertoolsState && (
      <PowertoolsStyleController
        enabled={powertoolsEnabled}
        config={powertoolsState.config}
        customCss={powertoolsState.customCss}
      />
    )}
    <SliderPreferences.Provider value={{
      settings: desktopState.effortSlider,
      onChange: (effortSlider) => updateState({ effortSlider }),
    }}>
    <div className={`app-shell ${appMode === "friday" && activeNav === "chat" ? "friday-mode" : ""}`}>
      {(appMode !== "friday" || activeNav !== "chat") && (
      <Sidebar
        appMode={appMode}
        onChangeAppMode={handleChangeAppMode}
        collapsed={sidebarCollapsed}
        onCollapse={() => setSidebarCollapsed(true)}
        canGoBack={navIndex > 0}
        canGoForward={navIndex < navHistory.length - 1}
        onGoBack={() => {
          if (navIndex <= 0) return;
          const nextIdx = navIndex - 1;
          setNavIndex(nextIdx);
          const sid = navHistory[nextIdx];
          if (!sid) setActiveSessionId(null);
          else {
            const t = decoratedThreads.find((x) => x.sessionId === sid);
            if (t) handleSelectThread(t, false);
          }
        }}
        onGoForward={() => {
          if (navIndex >= navHistory.length - 1) return;
          const nextIdx = navIndex + 1;
          setNavIndex(nextIdx);
          const sid = navHistory[nextIdx];
          if (!sid) setActiveSessionId(null);
          else {
            const t = decoratedThreads.find((x) => x.sessionId === sid);
            if (t) handleSelectThread(t, false);
          }
        }}
        activeNav={activeNav}
        onSelectNav={(tab) => {
          if (tab === "powertools") setPowertoolsInitialTab("overview");
          setActiveNav(tab);
        }}
        sidebarOrder={
          (desktopState.sidebarOrder as CustomizableNavTab[] | undefined) || [
            "automations",
            "library",
            "review",
            "plugins",
            "sites",
            "agents",
            "health",
          ]
        }
        sidebarVisible={
          (desktopState.sidebarVisible as CustomizableNavTab[] | undefined) || [
            "library",
            "review",
            "plugins",
          ]
        }
        onSaveSidebarConfig={(order, visible) => {
          updateState({ sidebarOrder: order, sidebarVisible: visible });
        }}
        projects={projects}
        pinnedProjects={desktopState.pinnedProjects || []}
        activeProject={activeProject}
        onSelectProject={(p) => {
          setActiveProject(p);
          setSelectedProjectForNewChat(p);
          setActiveCwd(p);
          refreshGit(p);
          refreshCatalogs(p, activeSessionId);
        }}
        onTogglePinProject={(p) => {
          const cur = desktopState.pinnedProjects || [];
          const exists = cur.includes(p);
          updateState({
            pinnedProjects: exists ? cur.filter((x) => x !== p) : [p, ...cur],
          });
        }}
        onAddProject={handleAddProject}
        onRemoveProject={async (p) => {
          const next = projects.filter((x) => x !== p);
          await updateState({ projects: next });
          if (activeProject === p && next[0]) {
            setActiveProject(next[0]);
            setSelectedProjectForNewChat(next[0]);
            setActiveCwd(next[0]);
          }
        }}
        onArchiveProjectThreads={async (p) => {
          const clean = normPath(p);
          const targets = decoratedThreads.filter(
            (th) => !th.archived && (normPath(th.projectRoot) === clean || normPath(th.cwd) === clean)
          );
          if (targets.length === 0) return;
          const ids = targets.map((th) => th.sessionId);
          await updateState({
            archivedSessionIds: Array.from(new Set([...desktopState.archivedSessionIds, ...ids])),
          });
          if (activeSessionId && ids.includes(activeSessionId)) setActiveSessionId(null);
          showToast(`已归档 ${ids.length} 条聊天记录`);
        }}
        onDeleteProjectThreads={async (p) => {
          const clean = normPath(p);
          const targets = decoratedThreads.filter(
            (th) => !th.archived && (normPath(th.projectRoot) === clean || normPath(th.cwd) === clean)
          );
          if (targets.length === 0) return;
          await removeThreads(targets.map((th) => th.sessionId));
        }}
        threads={decoratedThreads}
        sections={desktopState.sections}
        threadPreviews={threadPreviews}
        activeSessionId={activeSessionId}
        onSelectThread={(t) => handleSelectThread(t, true)}
        onNewThread={handleNewThread}
        onTogglePinThread={(th) => {
          const exists = desktopState.pinnedSessionIds.includes(th.sessionId);
          updateState({
            pinnedSessionIds: exists
              ? desktopState.pinnedSessionIds.filter((id) => id !== th.sessionId)
              : [th.sessionId, ...desktopState.pinnedSessionIds],
          });
        }}
        onRenameThread={(th, newTitle) => {
          updateState({
            threadTitles: { ...desktopState.threadTitles, [th.sessionId]: newTitle },
          });
        }}
        onShareThread={async (th) => {
          const msgs = messagesBySession[th.sessionId] || [];
          const md = msgs
            .map((m) => `### ${m.role === "user" ? "User" : "S.T.A.R.K."}\n\n${m.text || ""}`)
            .join("\n\n---\n\n");
          await window.stark.copyText(md || th.title);
          showToast("已复制对话内容到剪贴板");
        }}
        onCopyThread={async (th, kind) => {
          if (kind === "id") await window.stark.copyText(th.sessionId);
          else if (kind === "cwd") await window.stark.copyText(th.cwd);
          else {
            const msgs = messagesBySession[th.sessionId] || [];
            const md = msgs
              .map((m) => `### ${m.role === "user" ? "User" : "S.T.A.R.K."}\n\n${m.text || ""}`)
              .join("\n\n---\n\n");
            await window.stark.copyText(md || th.title);
          }
          showToast("已复制到剪贴板");
        }}
        onToggleUnreadThread={(th) => {
          const exists = desktopState.unreadSessionIds.includes(th.sessionId);
          updateState({
            unreadSessionIds: exists
              ? desktopState.unreadSessionIds.filter((id) => id !== th.sessionId)
              : [...desktopState.unreadSessionIds, th.sessionId],
          });
        }}
        onMoveThreadToProject={(th, proj) => {
          updateState({
            threadProjects: { ...desktopState.threadProjects, [th.sessionId]: proj },
          });
          showToast(`已移至项目 ${baseName(proj)}`);
        }}
        onMoveThreadToSection={(th, sec) => {
          const nextSections = Array.from(new Set([...desktopState.sections, sec]));
          updateState({
            sections: nextSections,
            threadSections: { ...desktopState.threadSections, [th.sessionId]: sec },
          });
          showToast(`已移至分区 ${sec}`);
        }}
        onForkThread={(th) => {
          const msgs = messagesBySession[th.sessionId] || [];
          const lastText = msgs.filter((m) => m.role === "user").pop()?.text || "";
          if (!prepareFork(th.cwd || activeCwd, lastText)) return showToast("项目中有未发送的草稿，请先处理再分叉");
          handleNewThread(th.cwd || activeCwd);
          showToast("已分叉到新聊天");
        }}
        onOpenThreadNewWindow={(th) => {
          window.stark.openNewWindow({
            sessionId: th.sessionId,
            cwd: th.cwd || th.projectRoot || activeProject,
          });
        }}
        onArchiveThread={(th) => {
          updateState({
            archivedSessionIds: Array.from(
              new Set([...desktopState.archivedSessionIds, th.sessionId])
            ),
          });
          if (activeSessionId === th.sessionId) setActiveSessionId(null);
          showToast("已归档聊天（可在设置 → 已归档的聊天中恢复）");
        }}
        onDeleteThread={(th) => removeThreads([th.sessionId])}
        botTeam={botTeam}
        selectedBotTarget={selectedBotTarget}
        onSelectBotTarget={(target) => {
          setAppMode("bot");
          setSelectedBotTarget(target);
        }}
        onCreateBot={() => {
          setAppMode("bot");
          if (activeNav === "profile") setActiveNav("chat");
          setBotModalRequest("new-bot");
        }}
        onCreateGroup={() => {
          setAppMode("bot");
          if (activeNav === "profile") setActiveNav("chat");
          setBotModalRequest("new-group");
        }}
        onOpenTeamMemory={() => {
          setAppMode("bot");
          if (activeNav === "profile") setActiveNav("chat");
          setBotModalRequest("team-memory");
        }}
        botRunningMap={botRunningMap}
        externalDsBot={externalDsBot}
        onImportExternalDsBot={async () => {
          const res = await window.stark.botImportExternal();
          if (res.ok && res.team) {
            setBotTeam(res.team);
            showToast(`已导入 ${res.imported} 个 F.R.I.D.A.Y 成员`);
          } else {
            showToast(res.error || "没有可导入的新 F.R.I.D.A.Y 成员");
          }
        }}
        authInfo={authInfo}
        backendStatus={backendStatus}
        codexStatus={isCodex && appMode !== "bot" ? codexInfo : undefined}
        companyName={companyName}
        logoSeries={desktopState.logoSeries || "si"}
        profile={currentProfile}
        onOpenProfile={() => {
          setSettingsOpen(false);
          setActiveNav("profile");
        }}
        onOpenSettings={(sec) => {
          setSettingsSection(sec || "account");
          setSettingsOpen(true);
        }}
        miniCompanionOpen={miniCompanionOpen}
        onOpenCompanion={() => {
          window.stark
            .companionToggleMini?.()
            .then((res) => setMiniCompanionOpen(Boolean(res?.open)))
            .catch(() => setCompanionOpen(true));
        }}
        skydiveActive={skydiveActive}
        onToggleSkydive={() => {
          window.stark
            .skydiveToggle?.()
            .then((res) => setSkydiveActive(Boolean(res?.active)))
            .catch(() => {});
        }}
        onLogin={() => handleAccount("login")}
        onLogout={() => handleAccount("logout")}
        authBusy={authBusy}
        sidebarBeamEnabled={Boolean(powertoolsEnabled && powertoolsConfig?.sidebarBeam)}
        sidebarDatePrefix={Boolean(powertoolsEnabled && powertoolsConfig?.sidebarDatePrefix)}
        powertoolsEnabled={powertoolsEnabled}
        powertoolsHasUpdate={powertoolsHasUpdate}
      />
      )}

      <main className="main-area">
        {activeNav === "profile" ? (
          <ProfilePage
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            backLabel={appMode === "friday" ? "J.A.R.V.I.S." : undefined}
            onBackToMode={appMode === "friday" ? () => setActiveNav("chat") : undefined}
            profile={currentProfile}
            logoSeries={desktopState.logoSeries || "si"}
            authInfo={authInfo}
            companyName={companyName}
            projects={projects}
            plugins={plugins}
            mcpServers={mcpServers}
            onSaveProfile={async (nextProfile) => {
              await updateState({ profile: nextProfile });
            }}
            onNavigatePlugins={() => {
              setAppMode("stark");
              setActiveNav("plugins");
            }}
            onShowToast={showToast}
          />
        ) : appMode === "bot" ? (
          <>
          <StarkBotView
            draftCache={botDraftCache}
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            team={botTeam}
            onTeamChange={setBotTeam}
            selected={selectedBotTarget}
            onSelectTarget={setSelectedBotTarget}
            runningByKey={botRunningMap}
            onRunningChange={setBotRunningMap}
            modalRequest={botModalRequest}
            onClearModalRequest={() => setBotModalRequest("none")}
            models={grok.models}
            defaultModelId={grok.selectedModel}
            activeProject={activeProject}
            backendStatus={backendStatus}
            onShowToast={showToast}
          />
          {pendingPermission && (
            <div style={{ position: "absolute", left: "20%", right: "5%", bottom: 18, zIndex: 110 }}>
              <PermissionBar
                key={pendingPermission.rpcId}
                source={permissionSource}
                request={pendingPermission}
                onRespond={respondToPermission}
              />
            </div>
          )}
          </>
        ) : (
        <div
          ref={workspaceSplitRef}
          className={`workspace-split ${isResizingSplit ? "is-resizing" : ""} ${
            rightPane === "workspace" && appMode !== "friday" ? "has-right-pane" : ""
          } ${sidebarCollapsed || appMode === "friday" ? "sidebar-collapsed" : ""} ${
            appMode === "friday" ? "friday-mode" : ""
          }`}
        >
          <div className="chat-column">
            <TopBar
          appMode={appMode}
          onChangeAppMode={handleChangeAppMode}
          historyThreads={decoratedThreads.filter((t) => !t.archived)}
          activeSessionId={activeSessionId}
          onSelectThread={(t) => handleSelectThread(t, true)}
          onNewThread={() => handleNewThread(null)}
          onDeleteThreadById={(th) => removeThreads([th.sessionId])}
          onOpenSettings={(sec) => {
            setSettingsSection(sec || "general");
            setSettingsOpen(true);
          }}
          sidebarCollapsed={sidebarCollapsed}
          onExpandSidebar={() => setSidebarCollapsed(false)}
          title={topbarTitle}
          activeThread={activeNav === "chat" ? activeThread : null}
          projects={projects}
          sections={desktopState.sections}
          rightPane={rightPane}
          summaryActive={summaryOpen}
          hideWorkspaceToggle={rightPane === "workspace"}
          onToggleSummary={() => {
            setSummaryOpen((v) => !v);
          }}
          onToggleWorkspace={() => {
            setRightPane((r) => (r === "workspace" ? "none" : "workspace"));
          }}
          contextInspectorEnabled={isPluginOn("dsh-context")}
          archifyEnabled={isPluginOn("archify-dsh")}
          onOpenContextInspector={() => openSideTab({ kind: "context", title: "Context 透视" })}
          onOpenArchifyCanvas={() => openSideTab({ kind: "canvas", title: "架构图画布" })}
          onShareThread={async () => {
            await window.stark.copyText(buildTranscriptMarkdown() || topbarTitle);
            showToast("已复制对话内容到剪贴板");
          }}
          onTogglePin={() => {
            if (!activeSessionId) return;
            const exists = desktopState.pinnedSessionIds.includes(activeSessionId);
            updateState({
              pinnedSessionIds: exists
                ? desktopState.pinnedSessionIds.filter((id) => id !== activeSessionId)
                : [activeSessionId, ...desktopState.pinnedSessionIds],
            });
          }}
          onRenameThread={(newTitle) => {
            if (!activeSessionId) return;
            updateState({
              threadTitles: { ...desktopState.threadTitles, [activeSessionId]: newTitle },
            });
          }}
          onCopyAction={async (kind) => {
            if (!activeThread) return;
            if (kind === "id") await window.stark.copyText(activeThread.sessionId);
            else if (kind === "cwd") await window.stark.copyText(activeThread.cwd);
            else await window.stark.copyText(buildTranscriptMarkdown());
            showToast("已复制到剪贴板");
          }}
          onToggleUnread={() => {
            if (!activeSessionId) return;
            const exists = desktopState.unreadSessionIds.includes(activeSessionId);
            updateState({
              unreadSessionIds: exists
                ? desktopState.unreadSessionIds.filter((id) => id !== activeSessionId)
                : [...desktopState.unreadSessionIds, activeSessionId],
            });
          }}
          onMoveToProject={(proj) => {
            if (!activeSessionId) return;
            updateState({
              threadProjects: { ...desktopState.threadProjects, [activeSessionId]: proj },
            });
            showToast(`已移至项目 ${baseName(proj)}`);
          }}
          onMoveToSection={(sec) => {
            if (!activeSessionId) return;
            const nextSections = Array.from(new Set([...desktopState.sections, sec]));
            updateState({
              sections: nextSections,
              threadSections: { ...desktopState.threadSections, [activeSessionId]: sec },
            });
            showToast(`已移至分区 ${sec}`);
          }}
          onForkThread={() => {
            const lastText = activeMessages.filter((m) => m.role === "user").pop()?.text || "";
            if (!prepareFork(activeCwd, lastText)) return showToast("项目中有未发送的草稿，请先处理再分叉");
            handleNewThread(activeCwd);
            showToast("已分叉到新聊天");
          }}
          onOpenNewWindow={() => {
            window.stark.openNewWindow({
              sessionId: activeSessionId || undefined,
              cwd: activeCwd || activeProject,
            });
          }}
          onArchiveThread={() => {
            if (!activeSessionId) return;
            updateState({
              archivedSessionIds: Array.from(
                new Set([...desktopState.archivedSessionIds, activeSessionId])
              ),
            });
            setActiveSessionId(null);
            showToast("已归档聊天（可在设置 → 已归档的聊天中恢复）");
          }}
          onDeleteThread={() => activeSessionId && removeThreads([activeSessionId])}
        />
          <div ref={chatSurfaceRef} className="chat-surface-card">
            <div className="chat-main-pane">
            {activeNav === "automations" ? (
              <AutomationsView
                activeCwd={activeCwd}
                tasks={automations}
                onSaveTasks={async (next) => {
                  setAutomations(next);
                  await window.stark.saveAutomations(next);
                }}
                onRunTaskNow={async (task) => {
                  setActiveNav("chat");
                  handleNewThread(task.cwd);
                  setTimeout(() => handleSend(undefined, task.prompt), 40);
                }}
              />
            ) : activeNav === "library" ? (
              <LibraryView
                activeCwd={activeCwd}
                skills={skills}
                onUseSkill={(skName) => {
                  setActiveNav("chat");
                  setComposerText((prev) => (prev ? `${prev} /${skName} ` : `/${skName} `));
                }}
              />
            ) : activeNav === "review" ? (
              <FullReviewView
                activeCwd={activeCwd}
                gitStatus={gitStatus}
                worktrees={worktrees}
                onRefresh={() => refreshGit(activeCwd)}
                onSelectWorktree={(wt) => {
                  setActiveCwd(wt);
                  refreshGit(wt);
                }}
                onCreateWorktree={async (name) => {
                  const wt = await window.stark.gitCreateWorktree(activeCwd, name);
                  setActiveCwd(wt.path);
                  refreshGit(wt.path);
                }}
                onRemoveWorktree={async (wt) => {
                  await window.stark.gitRemoveWorktree(activeCwd, wt);
                  refreshGit(activeProject);
                }}
              />
            ) : activeNav === "plugins" ? (
              <PluginsMarketplaceView
                plugins={managedPlugins}
                skills={skills}
                mcpServers={mcpServers}
                activeCwd={activeCwd || activeProject || appInfo?.defaultRepoRoot || ""}
                onTogglePlugin={handleToggleManagedPlugin}
                onUpdateConfig={handleUpdateManagedPluginConfig}
                onAddCustomMcp={handleAddCustomMcp}
                onDeleteCustomPlugin={handleDeleteCustomPlugin}
                onImportGithub={handleImportGithubPlugin}
                onRefresh={() =>
                  refreshCatalogs(activeCwd || activeProject || appInfo?.defaultRepoRoot || "", activeSessionId)
                }
                onOpenManageSettings={() => {
                  setSettingsSection("plugins");
                  setSettingsOpen(true);
                }}
                onOpenConfigToml={() => {
                  setSettingsSection("config");
                  setSettingsOpen(true);
                }}
                onUseSkill={(skName) => {
                  setActiveNav("chat");
                  setComposerText((prev) => (prev ? `${prev} /${skName} ` : `/${skName} `));
                }}
                onOpenContextTab={() => {
                  setActiveNav("chat");
                  openSideTab({ kind: "context", title: "Context 透视" });
                }}
                onOpenCanvasTab={() => {
                  setActiveNav("chat");
                  openSideTab({ kind: "canvas", title: "架构图画布" });
                }}
                powertoolsVersion={powertoolsState?.meta?.installedVersion}
                powertoolsHasUpdate={powertoolsHasUpdate}
                onOpenPowertoolsModal={() => {
                  setPowertoolsInitialTab("settings");
                  setActiveNav("powertools");
                }}
                onShowToast={showToast}
              />
            ) : activeNav === "powertools" && powertoolsState ? (
              <PowertoolsPage
                initialTab={powertoolsInitialTab}
                pluginEnabled={powertoolsEnabled}
                onTogglePlugin={(next) => handleToggleManagedPlugin("stark-powertools", next)}
                state={powertoolsState}
                updateCheck={powertoolsUpdateCheck}
                onSaveConfig={handleSavePowertoolsConfig}
                onSaveCss={handleSavePowertoolsCss}
                onCheckUpdate={handleCheckPowertoolsUpdate}
                onApplyUpdate={handleApplyPowertoolsUpdate}
                onShowToast={showToast}
              />
            ) : activeNav === "sites" ? (
              <SitesView
                sites={desktopState.sites || []}
                featuredWorks={currentProfile.featuredWorks || []}
                onSaveSites={(next) => updateState({ sites: next })}
                onPreviewInSide={(title, url) => openBrowserTab(url, title)}
                onShowToast={showToast}
              />
            ) : activeNav === "agents" ? (
              <AgentsView
                localAgents={localAgents}
                omnitrixBots={botTeam.bots || []}
                onOpenOmnitrixBot={(botId) => {
                  setSelectedBotTarget({ scope: "bot", id: botId });
                  setAppMode("bot");
                  setActiveNav("chat");
                }}
                onUseAgentInChat={(ag) => {
                  setActiveNav("chat");
                  setComposerText((prev) =>
                    prev
                      ? `${prev}\n请以 ${ag.name}（${ag.kind}）模式协助处理：`
                      : `请以 ${ag.name}（${ag.kind}）模式协助处理：`
                  );
                }}
                onInspectFile={(fp) =>
                  openSideTab({ kind: "file-view", title: baseName(fp), filePath: fp })
                }
                onRefresh={async () => {
                  setLocalAgents((await window.stark.listLocalAgents()) || []);
                  showToast("已刷新智能体列表");
                }}
              />
            ) : activeNav === "health" ? (
              <HealthView
                backendStatus={backendStatus}
                onRestartBackend={async () => {
                  setBackendStatus(await window.stark.backendRestart());
                  showToast("引擎已重启");
                }}
              />
            ) : (
              <>
                {appMode === "friday" ? (
                  <FridayCursorStage
                    sessionKey={activeSessionId || "friday-new"}
                    messages={activeMessages}
                    isRunning={isCurrentRunning}
                    voiceLang={desktopState.voiceLang}
                    stopNonce={fridayStopNonce}
                    onAddQuote={(q) =>
                      setPendingQuotes((prev) => [
                        ...prev,
                        { id: uid(), createdAt: Date.now(), ...q },
                      ])
                    }
                    onTypingChange={setFridayTyping}
                  />
                ) : activeMessages.length === 0 ? (
                  <WelcomeView
                    theme={effectiveTheme}
                    logoSeries={desktopState.logoSeries || "si"}
                    logoVariant={desktopState.logoVariant}
                    customLogoDataUrl={activeWelcomeLogoDataUrl}
                    logoScale={desktopState.welcomeLogoScale ?? 100}
                    companyName={companyName}
                  />
                ) : (
                  <MessageStream
                    key={activeSessionId}
                    messages={activeMessages}
                    onReviseUserMessage={isCodex ? undefined : reviseUserMessage}
                    activeCwd={activeCwd}
                    gitStatus={gitStatus}
                    isRunning={isCurrentRunning}
                    defaultExpandThought={Boolean(
                      powertoolsEnabled && powertoolsConfig?.defaultExpandThought
                    )}
                    showThinkingOrb={powertoolsProgressEnabled}
                    quotes={pendingQuotes}
                    onAddQuote={(q) =>
                      setPendingQuotes((prev) => [
                        ...prev,
                        { id: uid(), createdAt: Date.now(), ...q },
                      ])
                    }
                    onUpdateQuote={(id, comment) =>
                      setPendingQuotes((prev) =>
                        prev.map((q) => (q.id === id ? { ...q, comment } : q))
                      )
                    }
                    onDeleteQuote={(id) =>
                      setPendingQuotes((prev) => prev.filter((q) => q.id !== id))
                    }
                    onAskInSideChat={openAskInSideChat}
                    onRegenerateMessage={(assistantMsgId) => {
                      const idx = activeMessages.findIndex((m) => m.id === assistantMsgId);
                      if (idx <= 0) return;
                      for (let i = idx - 1; i >= 0; i--) {
                        if (activeMessages[i].role === "user" && activeMessages[i].text.trim()) {
                          handleSend(undefined, activeMessages[i].text.trim());
                          break;
                        }
                      }
                    }}
                    onViewAllChanges={() => openSideTab({ kind: "diff", title: "全部更改" })}
                    onInspectFileDiff={() => openSideTab({ kind: "diff", title: "代码更改" })}
                    onUndoEditedFiles={async (paths) => {
                      if (!paths.length) return;
                      const gitFiles = gitStatus?.files || [];
                      let undone = 0;
                      for (const p of paths) {
                        const hit = gitFiles.find(
                          (gf) => gf.path === p || gf.path.endsWith(`/${p}`) || p.endsWith(`/${gf.path}`)
                        );
                        if (!hit) continue;
                        try {
                          await window.stark.gitDiscard(activeCwd, hit.path, Boolean(hit.untracked));
                          undone++;
                        } catch {
                          // ignore per-file failure
                        }
                      }
                      await refreshGit(activeCwd);
                      showToast(undone > 0 ? `已撤销 ${undone} 个文件的更改` : "这些文件当前没有可撤销的未提交更改");
                    }}
                    onShowToast={showToast}
                    voiceLang={desktopState.voiceLang}
                    voiceId={desktopState.voice?.voiceId || "Juniper"}
                    voiceEnabled={desktopState.personalization?.starkVoiceEnabled !== false}
                  />
                )}

                {pendingPermission && (
                  <PermissionBar
                    key={pendingPermission.rpcId}
                    source={permissionSource}
                    request={pendingPermission}
                    onRespond={respondToPermission}
                  />
                )}

                {isPluginOn("claude-hud") && (
                  <ClaudeHudBar
                    modelName={models.find((m) => m.modelId === selectedModel)?.name || selectedModel}
                    effort={reasoningEffort}
                    branch={gitStatus?.branch}
                    contextUsed={contextUsedTokens}
                    contextTotal={contextTotalTokens}
                    messages={activeMessages}
                    isRunning={isCurrentRunning}
                    showContextInspectorBtn={isPluginOn("dsh-context")}
                    onOpenContextInspector={() => openSideTab({ kind: "context", title: "Context 透视" })}
                  />
                )}

                {!isCodex && !activeSessionId && sessionStart === "auth" && (
                  <div role="alert" className="permission-banner">
                    <div className="permission-header">{tr("请在设置中配置模型提供商或登录账号，然后重新发送。")}</div>
                    <div className="permission-actions">
                      <button className="btn-primary" onClick={() => openAuthSettings("providers")}>
                        {tr("模型提供商与网关")}
                      </button>
                      <button className="btn-secondary" onClick={() => openAuthSettings("account")}>
                        {tr("登录账号")}
                      </button>
                    </div>
                  </div>
                )}
                <Composer
                  sessionKey={engine + ":" + currentParentThreadKey}
                  engine={engine}
                  onSelectEngine={switchEngine}
                  engineLocked={switchingProvider || sessionStart === "starting"}
                  codexInfo={codexInfo}
                  engineError={isCodex ? statusError || historyStatus : null}
                  onRefreshEngine={() => {
                    retry();
                    if (activeThread && !messagesBySession[activeThread.sessionId]) handleSelectThread(activeThread, false);
                  }}
                  isNewChat={!activeSessionId}
                  appMode={appMode}
                  value={composerText}
                  onChange={setComposerText}
                  onSend={(opts) => handleSend(opts)}
                  onCancel={() => {
                    if (appMode === "friday" && fridayTyping) {
                      setFridayStopNonce((n) => n + 1);
                    }
                    if (activeSessionId && isCurrentRunning) {
                      steerPendingRef.current[activeSessionId] = null;
                      window.stark.cancelSession(activeSessionId);
                    }
                  }}
                  isRunning={isCurrentRunning || (appMode === "friday" && fridayTyping)}
                  followUpMode={desktopState.followUpMode || "queue"}
                  queuedMessages={activeSessionId ? queuedBySession[activeSessionId] || [] : []}
                  onQueueMessage={handleQueueFollowUp}
                  onSteerMessage={handleSteerFollowUp}
                  onRemoveQueuedMessage={(qid) => {
                    if (!activeSessionId) return;
                    setQueuedBySession((prev) => ({
                      ...prev,
                      [activeSessionId]: (prev[activeSessionId] || []).filter((q) => q.id !== qid),
                    }));
                  }}
                  onSteerQueuedNow={(qid) => {
                    if (!activeSessionId) return;
                    const list = queuedBySession[activeSessionId] || [];
                    const found = list.find((q) => q.id === qid);
                    if (!found) return;
                    setQueuedBySession((prev) => ({
                      ...prev,
                      [activeSessionId]: (prev[activeSessionId] || []).filter((q) => q.id !== qid),
                    }));
                    handleSteerFollowUp(found.text, found.attachments || []);
                  }}
                  onEditQueuedMessage={(qid) => {
                    if (!activeSessionId) return;
                    const list = queuedBySession[activeSessionId] || [];
                    const found = list.find((q) => q.id === qid);
                    if (!found) return;
                    setQueuedBySession((prev) => ({
                      ...prev,
                      [activeSessionId]: (prev[activeSessionId] || []).filter((q) => q.id !== qid),
                    }));
                    setComposerText((prev) => (prev ? `${found.text}\n${prev}` : found.text));
                    if (found.attachments && found.attachments.length > 0) {
                      setPendingAttachments((prev) => Array.from(new Set([...prev, ...found.attachments!])));
                    }
                  }}
                  onOpenQueuedInSideChat={
                    appMode === "friday"
                      ? undefined
                      : (qid) => {
                          if (!activeSessionId) return;
                          const list = queuedBySession[activeSessionId] || [];
                          const found = list.find((q) => q.id === qid);
                          if (!found) return;
                          setQueuedBySession((prev) => ({
                            ...prev,
                            [activeSessionId]: (prev[activeSessionId] || []).filter(
                              (q) => q.id !== qid
                            ),
                          }));
                          openAskInSideChat(found.text);
                        }
                  }
                  onDisableQueueMode={() => {
                    updateState({ followUpMode: "steer" });
                    showToast(tr("已关闭排队，后续消息将直接引导当前运行"));
                  }}
                  disabled={switchingProvider || (isCodex ? !codexReady : !backendStatus?.running)
                    || (!activeSessionId && sessionStart === "starting")}
                  onConfigureModels={isCodex ? undefined : () => {
                    setSettingsSection("providers");
                    setSettingsOpen(true);
                  }}
                  models={models}
                  providerModels={isCodex ? undefined : providerModels}
                  onSwitchProvider={isCodex ? undefined : switchProvider}
                  selectedModel={selectedModel}
                  onSelectModel={async (mId, effort) => {
                    const prevModel = models.find((m) => m.modelId === selectedModel)?.name || selectedModel;
                    const nextModel = models.find((m) => m.modelId === mId)?.name || mId;
                    if (!await changeSelection(mId, effort)) return;
                    if (activeSessionId && prevModel !== nextModel && activeMessages.length > 0) {
                      appendSessionEvent(activeSessionId, `模型已从 ${prevModel} 切换为 ${nextModel}`, "model");
                    }
                  }}
                  reasoningEffort={reasoningEffort}
                  onSelectReasoning={async (effValue, nextLabel) => {
                    const activeM = models.find((m) => m.modelId === selectedModel) || models[0];
                    const prevLabel = effortCatalog(activeM, reasoningEffort, true).selected?.name || reasoningEffort;
                    if (!await changeSelection(null, effValue)) return;
                    if (activeSessionId && prevLabel !== nextLabel && activeMessages.length > 0) {
                      appendSessionEvent(activeSessionId, `推理强度已从 ${prevLabel} 调整为 ${nextLabel}`, "effort");
                    }
                  }}
                  subagentBoost={subagentBoost}
                  onToggleSubagentBoost={handleToggleSubagentBoost}
                  execMode={desktopState.execMode}
                  onSelectExecMode={(m: ExecMode) => updateState({ execMode: m })}
                  approvalMode={isCodex ? "ask" : desktopState.approvalMode}
                  onSelectApprovalMode={(m: ApprovalMode) => {
                    if (isCodex) return;
                    updateState({ approvalMode: m });
                    if (m === "full" && pendingPermission && !pendingPermission.botSession &&
                        pendingPermission.sessionId === activeSessionId && sessionEngine(pendingPermission.sessionId) === "grok") {
                      const opts = Array.isArray(pendingPermission.options) ? pendingPermission.options : [];
                      const allowOpt =
                        opts.find((o) => String(o?.kind || "").includes("allow_always")) ||
                        opts.find((o) => String(o?.kind || "").includes("allow")) ||
                        opts[0];
                      void respondToPermission(pendingPermission.rpcId, allowOpt?.optionId || "allow_once", false);
                    }
                  }}
                  activeCwd={activeCwd}
                  projects={projects}
                  projectBranches={projectBranches}
                  selectedProject={selectedProjectForNewChat}
                  onSelectProjectForNewChat={(proj) => {
                    setSelectedProjectForNewChat(proj);
                    if (proj) {
                      setActiveProject(proj);
                      setActiveCwd(proj);
                      refreshGit(proj);
                    } else {
                      setActiveCwd(appInfo?.starkDir || "");
                      setGitStatus(null);
                    }
                  }}
                  onAddNewProject={handleAddProject}
                  contextUsedTokens={contextUsedTokens}
                  contextMeasured={context.used !== null}
                  contextTotalTokens={contextTotalTokens}
                  attachments={pendingAttachments}
                  attachmentThumbs={attachmentThumbs}
                  onAddAttachments={async (paths) => {
                    setPendingAttachments((prev) => Array.from(new Set([...prev, ...paths])));
                    await loadThumbnailsForPaths(paths);
                  }}
                  onRemoveAttachment={(p) =>
                    setPendingAttachments((prev) => prev.filter((x) => x !== p))
                  }
                  quotes={pendingQuotes}
                  onRemoveQuote={(id) =>
                    setPendingQuotes((prev) => prev.filter((q) => q.id !== id))
                  }
                  onOpenSketch={() => setSketchOpen(true)}
                  plugins={isCodex ? [] : plugins}
                  skills={isCodex ? [] : skills}
                  voiceLang={desktopState.voiceLang}
                  voiceConfig={desktopState.voice}
                  voiceEnabled={desktopState.personalization?.starkVoiceEnabled !== false}
                  voiceToggleNonce={voiceToggleNonce}
                  smartPunctuation={desktopState.appearance?.smartPunctuation !== false}
                  powertoolsEnabled={powertoolsEnabled}
                  powertoolsConfig={powertoolsConfig}
                  messages={activeMessages}
                  sessionUsage={sessionUsage}
                  onBranchSwitched={() => {
                    refreshGit(activeCwd);
                    refreshAllProjectBranches(projects, activeCwd);
                    showToast("已切换 Git 分支");
                  }}
                  onShowToast={showToast}
                />
              </>
            )}
            </div>

            {/* Same-Layer Inline Overview Card (Image 1 & Image 2: pushes chat pane left inside the same rounded surface) */}
            {summaryOpen && appMode !== "friday" && (
              <SummaryDrawer
                variant="inline"
                pinned={summaryPinned}
                onTogglePin={toggleSummaryPinned}
                activeCwd={activeCwd}
                gitStatus={gitStatus}
                sideChats={currentThreadSideChats}
                subagents={activeSubagents}
                sources={activeSources}
                sourceThumbs={activeSourceThumbs}
                messages={activeMessages}
                isRunning={isCurrentRunning}
                hasPendingPermission={Boolean(pendingPermission)}
                powertoolsProgressEnabled={powertoolsProgressEnabled}
                onAddSources={async () => {
                  const picked = await window.stark.pickFiles();
                  if (!picked.length) return;
                  setPendingAttachments((prev) => Array.from(new Set([...prev, ...picked])));
                  await loadThumbnailsForPaths(picked);
                  if (activeSessionId) {
                    setSourcesBySession((prev) => ({
                      ...prev,
                      [activeSessionId]: Array.from(
                        new Set([...(prev[activeSessionId] || []), ...picked])
                      ),
                    }));
                  }
                }}
                onOpenSideChat={(rec) => openSideChatTabForRecord(rec)}
                onNewSideChat={() => openSideChatTabForRecord(undefined, { forceNew: true })}
                onOpenFiles={() => openSideTab({ kind: "files", title: "文件" })}
                onOpenTerminal={() => openSideTab({ kind: "terminal", title: "终端" })}
                onOpenBrowser={() => openBrowserTab()}
                onOpenPlugins={() => setActiveNav("plugins")}
                onInspectFileDiff={() => openSideTab({ kind: "diff", title: "代码更改" })}
                onInspectSourceFile={(fp) =>
                  openSideTab({ kind: "file-view", title: baseName(fp), filePath: fp })
                }
                onViewAllChanges={() => openSideTab({ kind: "diff", title: "全部更改" })}
                onRefreshGit={() => refreshGit(activeCwd)}
              />
            )}
          </div>
          </div>

          {rightPane === "workspace" && appMode !== "friday" && (
            <div
              className={`workspace-resize-handle ${isResizingSplit ? "active" : ""}`}
              onMouseDown={startSplitResize}
              onDoubleClick={() => {
                const defW = 480;
                setRightPaneWidth(defW);
                try {
                  window.localStorage.setItem("stark.rightPaneWidth", String(defW));
                } catch {
                  // ignore
                }
              }}
              title="拖动调整宽度（双击还原）"
              role="separator"
              aria-orientation="vertical"
            />
          )}

          {rightPane === "workspace" && appMode !== "friday" && (
            <SideWorkspace
              width={rightPaneWidth}
              activeCwd={activeCwd}
              tabs={sideTabs}
              activeTabId={activeSideTabId}
              onSelectTab={setActiveSideTabId}
              onAddTab={(t) => openSideTab(t || { kind: "new", title: "新标签页" })}
              onUpdateTab={(id, patch) =>
                setSideTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)))
              }
              onReorderTabs={reorderSideTabs}
              onCloseTab={(id) => {
                setSideTabs((prev) => {
                  const next = prev.filter((t) => t.id !== id);
                  if (next.length === 0) {
                    const fresh: SideTab = { id: `tab-${uid()}`, kind: "new", title: "新标签页" };
                    setActiveSideTabId(fresh.id);
                    return [fresh];
                  }
                  if (activeSideTabId === id) setActiveSideTabId(next[next.length - 1].id);
                  return next;
                });
              }}
              onClosePane={() => {
                setRightPane("none");
              }}
              gitStatus={gitStatus}
              worktrees={worktrees}
              onRefreshGit={() => refreshGit(activeCwd)}
              onSelectWorktree={(wt) => {
                setActiveCwd(wt);
                refreshGit(wt);
              }}
              onCreateWorktree={async (name) => {
                const wt = await window.stark.gitCreateWorktree(activeCwd, name);
                setActiveCwd(wt.path);
                refreshGit(wt.path);
              }}
              onRemoveWorktree={async (wt) => {
                await window.stark.gitRemoveWorktree(activeCwd, wt);
                refreshGit(activeProject);
              }}
              onOpenSideChat={() => openSideChatTabForRecord(currentThreadSideChats[0])}
              parentThreadKey={currentParentThreadKey}
              sideChatsMap={allSideChatsMap}
              onRegisterSideChatSession={handleRegisterSideChatSession}
              onSyncSideChat={handleSyncSideChat}
              onOpenExistingOrNewSideChat={() => openSideChatTabForRecord(currentThreadSideChats[0])}
              messages={activeMessages}
              customInstructions={desktopState.customInstructions || ""}
              contextUsed={contextUsedTokens}
              contextTotal={contextTotalTokens}
              sessionUsage={sessionUsage}
              contextInspectorEnabled={isPluginOn("dsh-context")}
              archifyEnabled={isPluginOn("archify-dsh")}
              approvalMode={desktopState.approvalMode}
              models={grok.models}
              selectedModel={grok.selectedModel}
              reasoningEffort={grok.reasoningEffort}
              voiceLang={desktopState.voiceLang}
              browserSettings={desktopState.browserSettings}
              onAttachBrowserScreenshot={async (filePath) => {
                setActiveNav("chat");
                setPendingAttachments((prev) => Array.from(new Set([...prev, filePath])));
                await loadThumbnailsForPaths([filePath]);
              }}
              onSendBrowserContext={({ quoteText, comment }) => {
                setActiveNav("chat");
                setPendingQuotes((prev) => [
                  ...prev,
                  {
                    id: `bq-${uid()}`,
                    messageId: "browser",
                    quoteText,
                    comment: comment || "",
                    createdAt: Date.now(),
                  },
                ]);
              }}
              onShowToast={showToast}
            />
          )}
        </div>
        )}
      </main>

      <SketchModal
        open={sketchOpen}
        onClose={() => setSketchOpen(false)}
        onSave={async (savedPath) => {
          setPendingAttachments((prev) => Array.from(new Set([...prev, savedPath])));
          await loadThumbnailsForPaths([savedPath]);
          showToast("草图已保存并附加到输入框");
        }}
      />

      {isPluginOn("deepseek-balance-whale") && (
        <BalanceWhaleWidget sessionUsage={sessionUsage} contextUsed={contextUsedTokens} />
      )}

      {quickSwitchOpen && (
        <QuickSwitch
          team={botTeam}
          threads={decoratedThreads}
          onClose={() => setQuickSwitchOpen(false)}
          onThread={thread => {
            if (appMode === "bot") handleChangeAppMode("stark");
            void handleSelectThread(thread);
          }}
          onTarget={target => {
            if (appMode !== "bot") handleChangeAppMode("bot");
            setActiveNav("chat");
            setSelectedBotTarget(target);
          }}
        />
      )}

      {companionOpen && (
        <div className="modal-backdrop" onClick={() => setCompanionOpen(false)}>
          <div className="modal-card" style={{ padding: 16 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 10 }}>
              {tr("S.T.A.R.K. 智能伙伴快速提问")}
            </div>
            <input
              autoFocus
              className="text-input"
              style={{ width: "100%", padding: "10px 12px" }}
              placeholder={tr("输入指令并按回车立即发送到当前工作区...")}
              value={companionPrompt}
              onChange={(e) => setCompanionPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && companionPrompt.trim()) {
                  const q = companionPrompt.trim();
                  setCompanionPrompt("");
                  setCompanionOpen(false);
                  setActiveNav("chat");
                  handleSend(undefined, q);
                }
                if (e.key === "Escape") setCompanionOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            padding: "8px 16px",
            borderRadius: 999,
            background: "#141414",
            color: "#ffffff",
            fontSize: 12.5,
            boxShadow: "0 8px 24px rgba(0,0,0,0.22)",
            zIndex: 200,
          }}
        >
          {toast}
        </div>
      )}
    </div>
    </SliderPreferences.Provider>
    </I18nProvider>
  );
};
