import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderUp,
  GitBranch,
  Globe,
  Image as ImageIcon,
  MessageCirclePlus,
  Mic,
  MoreHorizontal,
  Phone,
  Plug,
  Plus,
  ScrollText,
  Search,
  SlidersHorizontal,
  Square,
  SquarePen,
  Terminal,
} from "lucide-react";
import type { ChatMessage, EffectiveTheme, GitRepoStatus, LogoSeries, LogoVariant, ModelOption } from "../types";
import { I18nProvider } from "../i18n";
import { MessageStream } from "../components/MessageStream";
import { WelcomeView } from "../components/WelcomeView";
import { StarkIcon } from "../components/StarkLogo";
import { effortCatalog } from "../components/effort/levels";
import { applySelection, pendingSelection, rememberSelection, selectionFor } from "../components/effort/session";
import { MobileSliderPreferences } from "../components/effort/SliderPreferences";
import type { EffortSliderSettings } from "../components/effort/settings";
import { PowerSlider } from "../components/PowerSlider";
import { applyAcpSessionUpdate, createMsgId, finalizeStreamingTurn } from "../utils/acpMessageReducer";
import { applyRemoteRewind, beforeMessage, rewindRequest } from "../utils/messageRevision";
import ottyFaceUrl from "../assets/otty-face.svg";

const TOKEN_KEY = "stark_remote_token_v1";

interface RemoteSessionItem {
  sessionId: string;
  modelId?: string;
  reasoningEffort?: string;
  title?: string;
  cwd?: string;
  projectRoot?: string;
  updatedAt?: string;
}

interface RemotePluginItem {
  id: string;
  name: string;
  shortDesc: string;
  enabled: boolean;
}

interface RemoteSkillItem {
  name: string;
  description?: string;
}

interface DesktopUiSyncState {
  theme: EffectiveTheme;
  themeMode: "light" | "dark" | "system";
  appLanguage: string;
  logoSeries: LogoSeries;
  logoVariant: LogoVariant;
  welcomeLogoId: string | null;
  welcomeLogoScale: number;
  effortSlider?: EffortSliderSettings | null;
  hasCustomWelcomeLogo: boolean;
  customLogoVersion: string;
  showThinkingOrb: boolean;
  defaultExpandThought: boolean;
  voiceEnabled: boolean;
  voiceId: string;
  voiceLang: string;
  projects?: string[];
  pinnedProjects?: string[];
}

const DEFAULT_DESKTOP_UI: DesktopUiSyncState = {
  theme: "light",
  themeMode: "system",
  appLanguage: "auto",
  logoSeries: "si",
  logoVariant: "auto",
  welcomeLogoId: null,
  welcomeLogoScale: 100,
  hasCustomWelcomeLogo: false,
  customLogoVersion: "",
  showThinkingOrb: true,
  defaultExpandThought: false,
  voiceEnabled: true,
  voiceId: "Juniper",
  voiceLang: "zh-CN",
  projects: [],
  pinnedProjects: [],
};

const QUICK_PHRASES = [
  "帮我检查当前项目的 git 变更并总结修改内容",
  "运行项目编译与单元测试，如有报错请直接修复",
  "帮我梳理当前目录的核心架构和关键文件",
  "继续上次未完成的任务并汇报进度",
];

function webSearchLabel(mode: string): string {
  if (mode === "on") return "开启";
  if (mode === "off") return "关闭";
  return "自动";
}

function maskAccountLabel(str?: string, fallback?: string): string {
  const s = String(str || "").trim();
  if (!s.includes("@")) return s || fallback || "Mac";
  const [name, dom] = s.split("@");
  if (name.length <= 4) return s;
  return `${name.slice(0, 3)}******${name.slice(-2)}@${dom}`;
}

function detectDeviceLabel(): string {
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android 手机";
  if (/Macintosh/i.test(ua)) return "Mac 浏览器";
  return "移动设备";
}

function normalizePath(p?: string): string {
  return String(p || "").trim().replace(/\/+$/, "");
}

function baseName(p?: string): string {
  const clean = normalizePath(p);
  if (!clean) return "默认项目";
  const parts = clean.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || clean;
}

export const MobileApp: React.FC = () => {
  const bootHost = (window as any).__STARK_HOST_NAME__ || "Mac";

  const [token, setToken] = useState<string>(() => localStorage.getItem(TOKEN_KEY) || "");
  const [pairErr, setPairErr] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [pairingBusy, setPairingBusy] = useState(false);

  const [connected, setConnected] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState("");
  const [hostName, setHostName] = useState<string>(bootHost);
  const [platform, setPlatform] = useState("");
  const [activeCwd, setActiveCwd] = useState("");
  const [backendRunning, setBackendRunning] = useState(true);
  const [account, setAccount] = useState<{ displayName?: string; email?: string; avatarDataUrl?: string | null }>({});
  const [desktopUi, setDesktopUi] = useState<DesktopUiSyncState>(DEFAULT_DESKTOP_UI);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  const [sessions, setSessions] = useState<RemoteSessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [selectedProjectCwd, setSelectedProjectCwd] = useState<string>("");
  const [projectsSectionOpen, setProjectsSectionOpen] = useState(true);
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const [showAllByProject, setShowAllByProject] = useState<Record<string, boolean>>({});
  const [messagesBySession, setMessagesBySession] = useState<Record<string, ChatMessage[]>>({});
  const [runningSessions, setRunningSessions] = useState<Record<string, boolean>>({});
  const [unreadSessionIds, setUnreadSessionIds] = useState<Record<string, boolean>>({});
  const [pendingPerms, setPendingPerms] = useState<any[]>([]);
  const [gitStatus, setGitStatus] = useState<GitRepoStatus | null>(null);

  const [models, setModels] = useState<ModelOption[]>([]);
  const [currentModelId, setCurrentModelId] = useState<string>("");
  const [reasoningEffort, setReasoningEffort] = useState<string>("high");
  const [subagentBoost, setSubagentBoost] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("stark.subagentBoost") === "1";
    } catch {
      return false;
    }
  });
  const [webSearchMode, setWebSearchMode] = useState<string>("auto");

  const [plusSheetView, setPlusSheetView] = useState<
    null | "main" | "plugins" | "skills" | "phrases" | "term" | "git" | "status"
  >(null);
  const [pluginsList, setPluginsList] = useState<RemotePluginItem[]>([]);
  const [skillsList, setSkillsList] = useState<RemoteSkillItem[]>([]);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [cmdInput, setCmdInput] = useState("");
  const [termOut, setTermOut] = useState(`就绪：输入命令即可在 ${bootHost} 上执行。`);

  const [draft, setDraft] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<Array<{ name: string; path: string }>>([]);
  const draftOccupied = useRef(false);
  draftOccupied.current = !!draft || pendingAttachments.length > 0;
  const revising = useRef(new Set<string>());
  const [listening, setListening] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const tokenRef = useRef(token);
  tokenRef.current = token;
  const activeSessionRef = useRef(activeSessionId);
  activeSessionRef.current = activeSessionId;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const albumInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2000);
  }, []);

  // Sync system dark mode preference when Desktop themeMode is "system"
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const effectiveTheme: EffectiveTheme = useMemo(() => {
    if (desktopUi.themeMode === "system") return systemDark ? "dark" : "light";
    return desktopUi.theme === "dark" ? "dark" : "light";
  }, [desktopUi.theme, desktopUi.themeMode, systemDark]);

  // Apply data-theme & Safari theme-color
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", effectiveTheme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", effectiveTheme === "dark" ? "#0e1015" : "#ffffff");
  }, [effectiveTheme]);

  const api = useCallback(async (path: string, opts: RequestInit = {}) => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...((opts.headers as Record<string, string>) || {}),
    };
    if (tokenRef.current) headers["Authorization"] = `Bearer ${tokenRef.current}`;
    const res = await fetch(path, { ...opts, headers });
    if (res.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      setToken("");
      setConnected(false);
      setPairErr("设备授权已失效或被 Mac 断开，请重新扫码配对。");
      throw new Error("unauthorized");
    }
    return res.json();
  }, []);

  const refreshGitStatus = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const res = await api("/api/git");
      if (res?.ok && res.status) setGitStatus(res.status as GitRepoStatus);
      else setGitStatus(null);
    } catch {
      // ignore
    }
  }, [api]);

  const refreshStatus = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const st = await api("/api/status");
      if (!st?.ok) return;
      if (st.hostName) setHostName(st.hostName);
      if (st.platform) setPlatform(st.platform);
      if (st.activeCwd) setActiveCwd(st.activeCwd);
      setBackendRunning(Boolean(st.backendRunning));
      if (st.account) setAccount(st.account);
      if (st.desktopUi) {
        setDesktopUi((prev) => ({ ...prev, ...st.desktopUi }));
      }
      if (Array.isArray(st.sessions)) {
        setSessions(st.sessions);
        for (const thread of st.sessions as RemoteSessionItem[]) {
          if (thread.modelId && !pendingSelection(thread.sessionId)) {
            rememberSelection(thread.sessionId, [], { modelId: thread.modelId, effort: thread.reasoningEffort });
          }
        }
      }
      if (Array.isArray(st.models)) {
        setModels(st.models);
        if (!pendingSelection(activeSessionRef.current)) {
          const saved = selectionFor(activeSessionRef.current);
          const scoped = st.models.find((m: ModelOption) => m.modelId === saved?.modelId);
          const model = scoped || st.models.find((m: ModelOption) => m.modelId === st.currentModelId) || st.models[0];
          setCurrentModelId(model?.modelId || "");
          setReasoningEffort(effortCatalog(model, scoped ? saved?.effort : st.reasoningEffort, true).selected?.id ?? "");
        }
      }
      if (st.webSearchMode) setWebSearchMode(st.webSearchMode);
      setPendingPerms(Array.isArray(st.pendingPermissions) ? st.pendingPermissions : []);
    } catch {
      // handled in api()
    }
  }, [api]);

  const submitPair = useCallback(
    async (codeOverride?: string) => {
      const code = (codeOverride ?? pinInput).trim();
      const devName = nameInput.trim() || detectDeviceLabel();
      if (!code) {
        setPairErr("请输入配对码");
        return;
      }
      setPairingBusy(true);
      setPairErr("");
      try {
        const res = await fetch("/api/pair", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, deviceName: devName, userAgent: navigator.userAgent }),
        }).then((r) => r.json());
        if (!res?.ok || !res.token) {
          setPairErr(res?.error || "配对失败或配对码已过期");
          return;
        }
        localStorage.setItem(TOKEN_KEY, res.token);
        setToken(res.token);
        if (window.location.search || window.location.hash) {
          window.history.replaceState({}, "", "/");
        }
      } catch (e: any) {
        setPairErr(`连接失败：${e?.message || e}`);
      } finally {
        setPairingBusy(false);
      }
    },
    [pinInput, nameInput]
  );

  // Handle URL #token=... or ?code=... on initial mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams((window.location.hash || "").replace(/^#/, ""));
    const hashToken = hashParams.get("token");
    if (hashToken) {
      localStorage.setItem(TOKEN_KEY, hashToken);
      setToken(hashToken);
      window.history.replaceState({}, "", "/");
      return;
    }
    const pairCode = params.get("code");
    if (pairCode) {
      setPinInput(pairCode);
      submitPair(pairCode);
    }
  }, []);

  // Connect live SSE stream & hydrate initial state when authenticated
  useEffect(() => {
    if (!token) return;
    refreshStatus();
    refreshGitStatus();

    const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "revoked") {
          localStorage.removeItem(TOKEN_KEY);
          setToken("");
          setConnected(false);
          setPairErr("Mac 已断开此设备授权");
          return;
        }
        if (msg.type === "desktop_ui" && msg.desktopUi) {
          setDesktopUi((prev) => ({ ...prev, ...msg.desktopUi }));
          return;
        }
        if (msg.type === "permission" && msg.payload) {
          setPendingPerms((prev) => [
            ...prev.filter((p) => p.rpcId !== msg.payload.rpcId),
            msg.payload,
          ]);
          return;
        }
        if (msg.type === "permission-resolved") {
          setPendingPerms((prev) => prev.filter((p) => p.rpcId !== msg.rpcId));
          return;
        }
        if (msg.type === "session_created" && msg.session?.sessionId) {
          const newSid = msg.session.sessionId as string;
          setSessions((prev) =>
            prev.some((s) => s.sessionId === newSid)
              ? prev
              : [msg.session, ...prev]
          );
          if (newSid !== activeSessionRef.current) {
            setUnreadSessionIds((prev) => ({ ...prev, [newSid]: true }));
          }
          return;
        }
        if (msg.type === "session_rewound" && msg.sessionId) {
          setMessagesBySession((prev) => applyRemoteRewind(prev, msg));
          return;
        }
        if (msg.type === "user_message" && msg.sessionId) {
          const sid = msg.sessionId as string;
          const ts = msg.timestamp || Date.now();
          setMessagesBySession((prev) => {
            const list = [...(prev[sid] || [])];
            // Check latest user message (ignoring trailing empty streaming assistant placeholder)
            let lastUserIdx = list.length - 1;
            if (
              lastUserIdx >= 0 &&
              list[lastUserIdx].role === "assistant" &&
              list[lastUserIdx].streaming &&
              !list[lastUserIdx].text &&
              !list[lastUserIdx].thought
            ) {
              lastUserIdx -= 1;
            }
            const lastUser = lastUserIdx >= 0 ? list[lastUserIdx] : null;
            const isDup =
              lastUser &&
              lastUser.role === "user" &&
              lastUser.text === msg.text &&
              Math.abs(ts - (lastUser.timestamp || 0)) < 5000;
            if (isDup) return prev;
            list.push({
              id: createMsgId("u"),
              role: "user",
              text: msg.text || "",
              timestamp: ts,
            });
            // Start the same waiting state as the desktop while the first chunk is pending.
            list.push({
              id: createMsgId("a"),
              role: "assistant",
              text: "",
              thought: "",
              toolCalls: [],
              timeline: [],
              plan: [],
              timestamp: Date.now(),
              streaming: true,
            });
            return { ...prev, [sid]: list };
          });
          setRunningSessions((prev) => ({ ...prev, [sid]: true }));
          if (sid !== activeSessionRef.current) {
            setUnreadSessionIds((prev) => ({ ...prev, [sid]: true }));
          }
          setSessions((prev) => {
            const hit = prev.find((s) => s.sessionId === sid);
            if (!hit) {
              refreshStatus();
              return prev;
            }
            const updated: RemoteSessionItem = {
              ...hit,
              updatedAt: new Date().toISOString(),
              title: !hit.title || hit.title === "新聊天" ? String(msg.text || "").slice(0, 44) : hit.title,
            };
            return [updated, ...prev.filter((s) => s.sessionId !== sid)];
          });
          return;
        }
        if (msg.type === "turn_done" && msg.sessionId) {
          const sid = msg.sessionId as string;
          setRunningSessions((prev) => ({ ...prev, [sid]: false }));
          if (sid !== activeSessionRef.current) {
            setUnreadSessionIds((prev) => ({ ...prev, [sid]: true }));
          }
          setMessagesBySession((prev) => ({
            ...prev,
            [sid]: finalizeStreamingTurn(prev[sid] || []),
          }));
          refreshGitStatus();
          return;
        }
        if (msg.type === "acp" && msg.payload?.method === "session/update") {
          const params = msg.payload.params;
          const sid = params?.sessionId;
          const upd = params?.update;
          if (!sid || !upd) return;
          if (upd.sessionUpdate === "config_option_update" && Array.isArray(upd.configOptions)) {
            const saved = rememberSelection(sid, upd.configOptions);
            if (sid !== activeSessionRef.current || pendingSelection(sid)) return;
            if (saved.modelId) setCurrentModelId(saved.modelId);
            setReasoningEffort(saved.effort);
            return;
          }
          if (upd.sessionUpdate === "agent_message_chunk" && sid !== activeSessionRef.current) {
            setUnreadSessionIds((prev) => (prev[sid] ? prev : { ...prev, [sid]: true }));
          }
          setMessagesBySession((prev) => ({
            ...prev,
            [sid]: applyAcpSessionUpdate(prev[sid] || [], upd),
          }));
        }
      } catch {
        // ignore malformed SSE packet
      }
    };

    return () => {
      es.close();
    };
  }, [token, refreshStatus, refreshGitStatus]);

  const selectSession = useCallback(
    async (sid: string) => {
      setActiveSessionId(sid);
      setDrawerOpen(false);
      setUnreadSessionIds((prev) => {
        if (!prev[sid]) return prev;
        const next = { ...prev };
        delete next[sid];
        return next;
      });
      const sess = sessions.find((s) => s.sessionId === sid);
      const saved = selectionFor(sid);
      const model = models.find((m) => m.modelId === saved?.modelId);
      if (model) {
        setCurrentModelId(model.modelId);
        setReasoningEffort(effortCatalog(model, saved?.effort || "", true).selected?.id ?? "");
      }
      try {
        const res = await api(
          `/api/sessions/${encodeURIComponent(sid)}/messages?cwd=${encodeURIComponent(sess?.cwd || "")}`
        );
        if (res?.ok && Array.isArray(res.messages)) {
          setMessagesBySession((prev) => ({ ...prev, [sid]: res.messages as ChatMessage[] }));
        }
      } catch {
        // ignore
      }
    },
    [api, sessions, models]
  );

  const startFreshChat = useCallback(
    (projectPath?: string) => {
      if (projectPath) {
        setSelectedProjectCwd(projectPath);
        showToast(`将在 ${baseName(projectPath)} 中开启新对话`);
      }
      setActiveSessionId("");
      setDrawerOpen(false);
      setTimeout(() => textareaRef.current?.focus(), 60);
    },
    [showToast]
  );

  const sendPrompt = useCallback(
    async (overrideText?: string, revision?: { sessionId: string; message: ChatMessage }) => {
      let sid = revision?.sessionId ?? activeSessionRef.current;
      if (!revision && revising.current.has(sid)) return;
      const rawText = (overrideText !== undefined ? overrideText : draft).trim();
      const atts = revision
        ? (revision.message.attachments || []).map((path) => ({ path, name: baseName(path) }))
        : overrideText !== undefined ? [] : pendingAttachments.slice();
      if (!rawText && !atts.length) return;

      if (overrideText === undefined) {
        setDraft("");
        setPendingAttachments([]);
        if (textareaRef.current) textareaRef.current.style.height = "auto";
      }

      const displayText = rawText || `发送了 ${atts.length} 个附件`;
      try {
        // The prompt includes the full choice and retries it if an earlier write failed.
        await pendingSelection(sid)?.catch(() => {});
        if (!sid) {
          const targetCwd = selectedProjectCwd || desktopUi.projects?.[0] || activeCwd || undefined;
          const created = await api("/api/sessions/new", {
            method: "POST",
            body: JSON.stringify({ title: displayText.slice(0, 44), cwd: targetCwd }),
          });
          sid = created?.sessionId || "";
          if (!sid) return;
          rememberSelection(sid, [], { modelId: currentModelId, effort: reasoningEffort });
          setActiveSessionId(sid);
          setSessions((prev) =>
            prev.some((s) => s.sessionId === sid)
              ? prev
              : [
                  {
                    sessionId: sid,
                    title: displayText.slice(0, 44),
                    cwd: targetCwd,
                    projectRoot: targetCwd,
                    updatedAt: new Date().toISOString(),
                  },
                  ...prev,
                ]
          );
        }

        const now = Date.now();
        setRunningSessions((prev) => ({ ...prev, [sid]: true }));
        setMessagesBySession((prev) => ({
          ...prev,
          [sid]: [
            ...(prev[sid] || []),
            {
              id: createMsgId("u"),
              role: "user",
              text: displayText,
              attachments: atts.length ? atts.map((a) => a.path) : undefined,
              imageThumbs: revision?.message.imageThumbs,
              timestamp: now,
            },
            {
              id: createMsgId("a"),
              role: "assistant",
              text: "",
              thought: "",
              toolCalls: [],
              timeline: [],
              plan: [],
              timestamp: now,
              streaming: true,
            },
          ],
        }));

        const res = await api("/api/prompt", {
          method: "POST",
          body: JSON.stringify({
            sessionId: sid,
            text: rawText || "请查看我上传的附件并帮我处理。",
            displayText,
            attachments: atts.map((a) => a.path),
            modelId: currentModelId,
            reasoningEffort,
            webSearchMode,
          }),
        });
        if (res?.error) {
          setMessagesBySession((prev) => ({
            ...prev,
            [sid]: finalizeStreamingTurn(prev[sid] || [], `错误: ${res.error}`),
          }));
        }
      } catch (e: any) {
        if (sid) {
          setMessagesBySession((prev) => ({
            ...prev,
            [sid]: finalizeStreamingTurn(prev[sid] || [], e?.message || "发送失败"),
          }));
        }
      } finally {
        if (sid) {
          setRunningSessions((prev) => ({ ...prev, [sid]: false }));
          setMessagesBySession((prev) => ({
            ...prev,
            [sid]: finalizeStreamingTurn(prev[sid] || []),
          }));
          refreshGitStatus();
        }
      }
    },
    [api, draft, pendingAttachments, currentModelId, reasoningEffort, webSearchMode, refreshGitStatus, selectedProjectCwd, desktopUi.projects, activeCwd]
  );

  const reviseUserMessage = async (message: ChatMessage, editedText?: string) => {
    const sid = activeSessionId;
    if (!sid || runningSessions[sid] || revising.current.has(sid)) {
      throw new Error("请等待本轮回复结束，或先停止生成。");
    }
    revising.current.add(sid);
    try {
      await pendingSelection(sid);
      const request = rewindRequest(sid, messagesBySession[sid] || [], message);
      const result = await api("/api/rewind", { method: "POST", body: JSON.stringify(request) });
      if (!result?.ok) throw new Error(result?.error || "无法撤回这条消息，请重新打开对话后重试。");
      setMessagesBySession((prev) => ({ ...prev, [sid]: beforeMessage(prev[sid] || [], message.id) }));
      if (editedText !== undefined) {
        await sendPrompt(editedText, { sessionId: sid, message });
      } else if (activeSessionRef.current === sid && !draftOccupied.current) {
        setDraft(message.text);
        setPendingAttachments((message.attachments || []).map((path) => ({ path, name: baseName(path) })));
        textareaRef.current?.focus();
      }
    } finally {
      revising.current.delete(sid);
    }
  };

  const cancelTurn = useCallback(async () => {
    const sid = activeSessionRef.current;
    if (!sid) return;
    await api("/api/cancel", { method: "POST", body: JSON.stringify({ sessionId: sid }) }).catch(() => {});
    setRunningSessions((prev) => ({ ...prev, [sid]: false }));
    setMessagesBySession((prev) => ({
      ...prev,
      [sid]: finalizeStreamingTurn(prev[sid] || []),
    }));
  }, [api]);

  const writeSelection = useCallback(
    async (sessionId: string, configId: string, value: string) => {
      const result = await api("/api/config", {
        method: "POST",
        body: JSON.stringify({ sessionId, configId, value }),
      });
      if (!result?.ok) throw new Error(result?.error || "设置失败");
      rememberSelection(sessionId, [], { modelId: result.currentModelId, effort: result.reasoningEffort });
    },
    [api]
  );

  const handleSelection = (modelId: string | null, effort: string) => {
    const sid = activeSessionRef.current;
    if (modelId) setCurrentModelId(modelId);
    setReasoningEffort(effort);
    applySelection(sid, modelId, effort, writeSelection).catch(() => {
      if (sid !== activeSessionRef.current || pendingSelection(sid)) return;
      setCurrentModelId(currentModelId);
      setReasoningEffort(reasoningEffort);
      showToast("模型或推理强度设置失败，请重试");
      refreshStatus();
    });
  };

  const handleToggleSubagentBoost = useCallback(
    (next: boolean) => {
      setSubagentBoost(next);
      try {
        window.localStorage.setItem("stark.subagentBoost", next ? "1" : "0");
      } catch {
        // ignore
      }
      showToast(next ? "已开启子智能体加速" : "已关闭子智能体加速");
    },
    [showToast]
  );

  const handleCycleWebSearch = useCallback(async () => {
    const order = ["auto", "on", "off"];
    const next = order[(order.indexOf(webSearchMode) + 1) % order.length];
    setWebSearchMode(next);
    await api("/api/config", {
      method: "POST",
      body: JSON.stringify({ configId: "web_search", value: next }),
    }).catch(() => {});
  }, [api, webSearchMode]);

  const openPlusSheet = useCallback(
    async (view: "main" | "plugins" | "skills" | "phrases" | "term" | "git" | "status") => {
      setDrawerOpen(false);
      setPlusSheetView(view);
      if (view === "plugins") {
        setSheetLoading(true);
        const res = await api("/api/plugins").catch(() => ({ plugins: [] }));
        setPluginsList(Array.isArray(res?.plugins) ? res.plugins : []);
        setSheetLoading(false);
      } else if (view === "skills") {
        setSheetLoading(true);
        const res = await api("/api/skills").catch(() => ({ skills: [] }));
        setSkillsList(Array.isArray(res?.skills) ? res.skills : []);
        setSheetLoading(false);
      } else if (view === "git") {
        setSheetLoading(true);
        await refreshGitStatus();
        setSheetLoading(false);
      } else if (view === "status") {
        refreshStatus();
      }
    },
    [api, refreshGitStatus, refreshStatus]
  );

  const handleTogglePlugin = useCallback(
    async (pluginId: string, enabled: boolean) => {
      setPluginsList((prev) => prev.map((p) => (p.id === pluginId ? { ...p, enabled } : p)));
      const res = await api("/api/plugins/toggle", {
        method: "POST",
        body: JSON.stringify({ pluginId, enabled }),
      }).catch(() => null);
      if (Array.isArray(res?.plugins)) setPluginsList(res.plugins);
    },
    [api]
  );

  const handleFileUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      e.target.value = "";
      if (!files.length) return;
      for (const file of files) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || ""));
          r.onerror = reject;
          r.readAsDataURL(file);
        });
        const res = await api("/api/upload", {
          method: "POST",
          body: JSON.stringify({ name: file.name, mimeType: file.type, dataBase64: dataUrl }),
        }).catch(() => null);
        if (res?.ok && res.path) {
          setPendingAttachments((prev) => [...prev, { name: res.name, path: res.path }]);
        }
      }
    },
    [api]
  );

  const toggleVoiceInput = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      showToast("当前浏览器不支持语音识别");
      return;
    }
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.lang = desktopUi.voiceLang || "zh-CN";
    rec.interimResults = true;
    const base = draft;
    rec.onresult = (ev: any) => {
      let txt = "";
      for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
      setDraft(base ? `${base} ${txt}` : txt);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }, [desktopUi.voiceLang, draft, listening, showToast]);

  const runShellCmd = useCallback(
    async (cmdOverride?: string) => {
      const cmd = (cmdOverride ?? cmdInput).trim();
      if (!cmd) return;
      if (cmdOverride !== undefined) setCmdInput(cmd);
      setTermOut((prev) => `${prev}\n$ ${cmd}\n`);
      const res = await api("/api/shell", { method: "POST", body: JSON.stringify({ command: cmd }) }).catch(
        (e: any) => ({ error: e?.message || "执行失败" })
      );
      setTermOut(
        (prev) =>
          `${prev}${res.stdout || ""}${res.stderr ? `\n[stderr]\n${res.stderr}` : ""}${
            res.error && !res.stderr ? `\n[error] ${res.error}` : ""
          }\n`
      );
    },
    [api, cmdInput]
  );

  const respondPerm = useCallback(
    async (rpcId: number, optionId: string) => {
      await api("/api/permission", {
        method: "POST",
        body: JSON.stringify({ rpcId, optionId }),
      }).catch(() => {});
      setPendingPerms((prev) => prev.filter((p) => p.rpcId !== rpcId));
    },
    [api]
  );

  const activeMessages = activeSessionId ? messagesBySession[activeSessionId] || [] : [];
  const isCurrentRunning = Boolean(activeSessionId && runningSessions[activeSessionId]);
  const hasInput = Boolean(draft.trim()) || pendingAttachments.length > 0;

  const filteredSessions = useMemo(() => {
    const q = drawerSearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        (s.title || "").toLowerCase().includes(q) ||
        (s.cwd || "").toLowerCase().includes(q) ||
        (s.projectRoot || "").toLowerCase().includes(q)
    );
  }, [sessions, drawerSearch]);

  const projectGroups = useMemo(() => {
    const pinnedSet = new Set((desktopUi.pinnedProjects || []).map(normalizePath).filter(Boolean));
    const orderedPaths: string[] = [];
    const seen = new Set<string>();
    const addProj = (raw?: string) => {
      const clean = normalizePath(raw);
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      orderedPaths.push(clean);
    };

    const desktopProjects = Array.isArray(desktopUi.projects) ? desktopUi.projects : [];
    const sortedDesktop = [...desktopProjects].sort((a, b) => {
      const ap = pinnedSet.has(normalizePath(a)) ? 0 : 1;
      const bp = pinnedSet.has(normalizePath(b)) ? 0 : 1;
      return ap - bp;
    });
    sortedDesktop.forEach(addProj);
    for (const s of sessions) {
      addProj(s.projectRoot || s.cwd);
    }

    const searching = Boolean(drawerSearch.trim());
    return orderedPaths
      .map((projPath) => {
        const items = filteredSessions
          .filter((s) => {
            const sp = normalizePath(s.projectRoot || s.cwd);
            return sp === projPath || normalizePath(s.cwd) === projPath;
          })
          .sort((a, b) => Date.parse(b.updatedAt || "0") - Date.parse(a.updatedAt || "0"));
        return { path: projPath, name: baseName(projPath), items };
      })
      .filter((g) => !searching || g.items.length > 0 || g.name.toLowerCase().includes(drawerSearch.trim().toLowerCase()));
  }, [desktopUi.projects, desktopUi.pinnedProjects, sessions, filteredSessions, drawerSearch]);

  const recentSessions = useMemo(
    () =>
      [...filteredSessions]
        .sort((a, b) => Date.parse(b.updatedAt || "0") - Date.parse(a.updatedAt || "0"))
        .slice(0, 20),
    [filteredSessions]
  );

  // Exact live Desktop Welcome Center Logo URL (auto-updates immediately when Desktop changes logo!)
  const syncedWelcomeLogoUrl = useMemo(() => {
    if (!token || !desktopUi.hasCustomWelcomeLogo) return null;
    return `/api/welcome-logo?token=${encodeURIComponent(token)}&v=${encodeURIComponent(
      desktopUi.customLogoVersion || "1"
    )}`;
  }, [token, desktopUi.hasCustomWelcomeLogo, desktopUi.customLogoVersion]);

  const handleRegenerateMessage = useCallback(
    (assistantMessageId: string) => {
      const idx = activeMessages.findIndex((m) => m.id === assistantMessageId);
      if (idx <= 0) return;
      for (let i = idx - 1; i >= 0; i--) {
        if (activeMessages[i].role === "user" && activeMessages[i].text.trim()) {
          sendPrompt(activeMessages[i].text.trim());
          break;
        }
      }
    },
    [activeMessages, sendPrompt]
  );

  return (
    <I18nProvider appLanguage={desktopUi.appLanguage || "auto"}>
      <div className={`mobile-viewport ${drawerOpen ? "drawer-open" : ""}`}>
        {/* Pairing Overlay */}
        {!token && (
          <div className="m-pair-overlay">
            <div className="m-pair-box">
              <StarkIcon size={54} theme={effectiveTheme} series={desktopUi.logoSeries} variant={desktopUi.logoVariant} />
              <h1 className="m-pair-title">连接到 {hostName}</h1>
              <p className="m-pair-sub">
                输入 S.T.A.R.K. 桌面端「设置 → 连接」显示的 6 位配对码，或扫码自动连接。
              </p>
              <input
                className="m-pair-input"
                inputMode="numeric"
                maxLength={24}
                placeholder="6 位配对码"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitPair();
                }}
              />
              <input
                className="m-pair-input"
                placeholder="设备名称（可选，如 我的 iPhone）"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
              />
              <button
                type="button"
                className="m-pair-submit"
                disabled={pairingBusy}
                onClick={() => submitPair()}
              >
                {pairingBusy ? "连接中..." : "配对并同步对话"}
              </button>
              {pairErr && <div className="m-pair-err">{pairErr}</div>}
            </div>
          </div>
        )}

        {/* Left Slide-Over Drawer: 开启新对话 + 项目分组(含展开显示) + 最近 */}
        <aside className="m-drawer">
          <button type="button" className="m-drawer-new-btn" onClick={() => startFreshChat()}>
            <MessageCirclePlus size={18} strokeWidth={1.9} />
            <span>开启新对话</span>
          </button>

          <div className="m-drawer-search">
            <Search size={15} color="var(--text-muted)" />
            <input
              type="search"
              placeholder="搜索对话或项目..."
              value={drawerSearch}
              onChange={(e) => setDrawerSearch(e.target.value)}
            />
          </div>

          <div className="m-drawer-scroll">
            {/* Section 1: 项目 (Matches Desktop Sidebar + Screenshot 1:1) */}
            <div className="m-drawer-group-head">
              <button
                type="button"
                className="m-drawer-section-toggle"
                onClick={() => setProjectsSectionOpen((v) => !v)}
              >
                <span>项目</span>
                {projectsSectionOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
              <button
                type="button"
                className="m-drawer-more-btn"
                style={{ width: 26, height: 26 }}
                onClick={() => openPlusSheet("term")}
                title="远程工具"
              >
                <SlidersHorizontal size={14} />
              </button>
            </div>

            {projectsSectionOpen &&
              (projectGroups.length === 0 ? (
                <div style={{ textAlign: "center", color: "var(--text-muted)", padding: "20px 12px", fontSize: 13.5 }}>
                  暂无项目记录
                </div>
              ) : (
                projectGroups.map((group) => {
                  const isCollapsed = Boolean(collapsedProjects[group.path]);
                  const showAll = Boolean(showAllByProject[group.path]) || Boolean(drawerSearch.trim());
                  const visibleItems = showAll ? group.items : group.items.slice(0, 5);
                  const hiddenCount = group.items.length - visibleItems.length;
                  const hasProjUnread = group.items.some(
                    (s) => Boolean(unreadSessionIds[s.sessionId]) && s.sessionId !== activeSessionId
                  );

                  return (
                    <div key={group.path} className="m-proj-group">
                      <div
                        className="m-proj-row"
                        onClick={() =>
                          setCollapsedProjects((prev) => ({
                            ...prev,
                            [group.path]: !prev[group.path],
                          }))
                        }
                      >
                        <div className="m-proj-row-left">
                          <Folder size={16.5} strokeWidth={1.65} className="m-proj-icon" />
                          <span className="m-proj-name">{group.name}</span>
                        </div>
                        <div className="m-proj-row-right">
                          {isCollapsed && hasProjUnread && <span className="m-drawer-unread-dot" />}
                          <button
                            type="button"
                            className="m-proj-new-btn"
                            title={`在 ${group.name} 中开启新对话`}
                            onClick={(e) => {
                              e.stopPropagation();
                              startFreshChat(group.path);
                            }}
                          >
                            <SquarePen size={14.5} strokeWidth={1.7} />
                          </button>
                        </div>
                      </div>

                      {!isCollapsed && group.items.length > 0 && (
                        <div className="m-proj-threads">
                          {visibleItems.map((s) => {
                            const isAct = s.sessionId === activeSessionId;
                            const isUnread = Boolean(unreadSessionIds[s.sessionId]) && !isAct;
                            return (
                              <button
                                key={`proj-${group.path}-${s.sessionId}`}
                                type="button"
                                className={`m-drawer-item m-proj-thread-item ${isAct ? "active" : ""}`}
                                onClick={() => selectSession(s.sessionId)}
                              >
                                <span className="m-drawer-item-title">{s.title || "新聊天"}</span>
                                {isUnread ? (
                                  <span className="m-drawer-unread-dot" aria-label="未读" />
                                ) : (
                                  isAct && <span className="m-drawer-item-dots">···</span>
                                )}
                              </button>
                            );
                          })}

                          {hiddenCount > 0 && (
                            <button
                              type="button"
                              className="m-proj-expand-btn"
                              onClick={() =>
                                setShowAllByProject((prev) => ({ ...prev, [group.path]: true }))
                              }
                            >
                              展开显示
                            </button>
                          )}
                          {showAll && group.items.length > 5 && !drawerSearch.trim() && (
                            <button
                              type="button"
                              className="m-proj-expand-btn"
                              onClick={() =>
                                setShowAllByProject((prev) => ({ ...prev, [group.path]: false }))
                              }
                            >
                              收起
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              ))}

            {/* Section 2: 最近 (Exact same below 项目 as Desktop Sidebar) */}
            {recentSessions.length > 0 && (
              <div className="m-recent-section">
                <div className="m-drawer-group-head" style={{ paddingTop: 16 }}>
                  <span>最近</span>
                </div>
                {recentSessions.map((s) => {
                  const isAct = s.sessionId === activeSessionId;
                  const isUnread = Boolean(unreadSessionIds[s.sessionId]) && !isAct;
                  return (
                    <button
                      key={`recent-${s.sessionId}`}
                      type="button"
                      className={`m-drawer-item ${isAct ? "active" : ""}`}
                      onClick={() => selectSession(s.sessionId)}
                    >
                      <span className="m-drawer-item-title">{s.title || "新聊天"}</span>
                      {isUnread ? (
                        <span className="m-drawer-unread-dot" aria-label="未读" />
                      ) : (
                        isAct && <span className="m-drawer-item-dots">···</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="m-drawer-footer">
            <div className="m-drawer-account" onClick={() => openPlusSheet("status")}>
              <div className="m-drawer-avatar">
                {account.avatarDataUrl ? (
                  <img src={account.avatarDataUrl} alt="" />
                ) : (
                  (account.displayName || "S").slice(0, 1).toUpperCase()
                )}
              </div>
              <div className="m-drawer-account-text">
                {maskAccountLabel(account.email || account.displayName, hostName)}
              </div>
            </div>
            <button
              type="button"
              className="m-drawer-more-btn"
              onClick={() => openPlusSheet("term")}
              aria-label="Mac 工具"
            >
              <MoreHorizontal size={18} />
            </button>
          </div>
        </aside>

        {/* Main Chat Stage */}
        <div className="m-stage">
          {drawerOpen && <div className="m-stage-scrim" onClick={() => setDrawerOpen(false)} />}

          {/* Minimal Top Bar: Drawer Toggle + Exact Desktop PowerSlider Model Switcher */}
          <header className="m-topbar">
            <button
              type="button"
              className="m-circle-btn"
              onClick={() => {
                setDrawerOpen((v) => {
                  const next = !v;
                  if (next) refreshStatus();
                  return next;
                });
              }}
              aria-label="侧边栏"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="5" y1="7.5" x2="19" y2="7.5" />
                <line x1="5" y1="12" x2="19" y2="12" />
                <line x1="5" y1="16.5" x2="14" y2="16.5" />
              </svg>
              {Object.keys(unreadSessionIds).length > 0 && <span className="m-unread-dot" aria-label="有未读对话" />}
            </button>

            <MobileSliderPreferences host={desktopUi.effortSlider}>
              <PowerSlider
                sessionKey={activeSessionId}
                models={models}
                selectedModel={currentModelId}
                onSelectModel={handleSelection}
                reasoningEffort={reasoningEffort}
                onSelectReasoning={(effort) => handleSelection(null, effort)}
                subagentBoost={subagentBoost}
                onToggleSubagentBoost={handleToggleSubagentBoost}
              />
            </MobileSliderPreferences>
          </header>

          {/* Pending Mac Permission Request */}
          {pendingPerms.length > 0 && (
            <div className="m-perm-banner">
              <div className="m-perm-title">
                🔐 权限请求：{pendingPerms[0].toolCall?.title || pendingPerms[0].title || "Mac 正在请求操作批准"}
              </div>
              <div className="m-perm-actions">
                {(Array.isArray(pendingPerms[0].options) && pendingPerms[0].options.length
                  ? pendingPerms[0].options
                  : [
                      { optionId: "allow_once", name: "允许一次", kind: "allow" },
                      { optionId: "reject_once", name: "拒绝", kind: "reject" },
                    ]
                ).map((o: any) => (
                  <button
                    key={o.optionId}
                    type="button"
                    className={`m-mini-pill ${String(o.kind || o.optionId).includes("reject") ? "danger" : "primary"}`}
                    onClick={() => respondPerm(pendingPerms[0].rpcId, o.optionId)}
                  >
                    {o.name || o.optionId}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* EXACT Desktop WelcomeView & MessageStream (100% identical logic, 3D Orb, Pin-to-Top, Thought Chain, Synced Center Logo) */}
          <div className="m-content-area">
            {activeMessages.length === 0 ? (
              <WelcomeView
                theme={effectiveTheme}
                logoSeries={desktopUi.logoSeries || "si"}
                logoVariant={desktopUi.logoVariant || "auto"}
                customLogoDataUrl={syncedWelcomeLogoUrl}
                logoScale={desktopUi.welcomeLogoScale ?? 100}
              />
            ) : (
              <MessageStream
                key={activeSessionId}
                messages={activeMessages}
                onReviseUserMessage={reviseUserMessage}
                activeCwd={activeCwd}
                gitStatus={gitStatus}
                isRunning={isCurrentRunning}
                showThinkingOrb={desktopUi.showThinkingOrb}
                defaultExpandThought={desktopUi.defaultExpandThought}
                voiceLang={desktopUi.voiceLang}
                voiceId={desktopUi.voiceId}
                voiceEnabled={desktopUi.voiceEnabled}
                onRegenerateMessage={handleRegenerateMessage}
                onViewAllChanges={() => openPlusSheet("git")}
                onInspectFileDiff={() => openPlusSheet("git")}
                onShowToast={showToast}
              />
            )}
          </div>

          {/* S.T.A.R.K. Desktop-Style Bottom Composer (Images 4 & 5 exact) */}
          <div className="m-composer-dock">
            <div className="m-composer-card">
              {pendingAttachments.length > 0 && (
                <div className="m-att-row">
                  {pendingAttachments.map((a, idx) => (
                    <span key={`${a.path}-${idx}`} className="m-att-chip">
                      <span>📎 {a.name}</span>
                      <button
                        type="button"
                        onClick={() => setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <textarea
                ref={textareaRef}
                className="m-composer-ta"
                rows={1}
                placeholder="和 S.T.A.R.K. 一起工作"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    sendPrompt();
                  }
                }}
              />

              <div className="m-composer-footer">
                <button
                  type="button"
                  className="m-plus-btn"
                  onClick={() => openPlusSheet("main")}
                  aria-label="更多操作"
                >
                  <Plus size={20} strokeWidth={2} />
                </button>

                <div className="m-composer-right">
                  <button
                    type="button"
                    className={`m-mic-btn ${listening ? "listening" : ""}`}
                    onClick={toggleVoiceInput}
                    aria-label="语音输入"
                  >
                    <Mic size={17} strokeWidth={1.9} />
                  </button>

                  {isCurrentRunning && hasInput && (
                    <button
                      type="button"
                      className="om-action-btn has-input"
                      onClick={() => sendPrompt()}
                      aria-label="发送"
                    >
                      <ArrowUp size={16} strokeWidth={2.5} />
                    </button>
                  )}

                  <button
                    type="button"
                    className={`om-action-btn ${
                      isCurrentRunning ? "responding" : hasInput ? "has-input" : "idle"
                    }`}
                    onClick={() => {
                      if (isCurrentRunning) cancelTurn();
                      else if (hasInput) sendPrompt();
                      else textareaRef.current?.focus();
                    }}
                    aria-label={isCurrentRunning ? "停止" : "发送"}
                  >
                    {isCurrentRunning ? (
                      <Square size={12.5} fill="currentColor" stroke="currentColor" strokeWidth={1.5} />
                    ) : hasInput ? (
                      <ArrowUp size={16} strokeWidth={2.5} />
                    ) : (
                      <img src={ottyFaceUrl} alt="" className="om-action-idle-icon" draggable={false} />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: "none" }}
              onChange={handleFileUpload}
            />
            <input
              ref={albumInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: "none" }}
              onChange={handleFileUpload}
            />
            <input
              ref={fileInputRef}
              type="file"
              multiple
              style={{ display: "none" }}
              onChange={handleFileUpload}
            />
          </div>
        </div>

        {/* Images 6 & 7 Exact "+" Bottom Action Sheet */}
        {plusSheetView && (
          <div className="m-sheet-mask" onClick={() => setPlusSheetView(null)}>
            <div className="m-plus-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="m-sheet-grabber" />

              {plusSheetView === "main" && (
                <>
                  <div className="m-tiles-scroll">
                    <button
                      type="button"
                      className="m-tile"
                      onClick={() => {
                        setPlusSheetView(null);
                        cameraInputRef.current?.click();
                      }}
                    >
                      <Camera size={23} strokeWidth={1.8} />
                      <span>拍照</span>
                    </button>
                    <button
                      type="button"
                      className="m-tile"
                      onClick={() => {
                        setPlusSheetView(null);
                        albumInputRef.current?.click();
                      }}
                    >
                      <ImageIcon size={23} strokeWidth={1.8} />
                      <span>照片</span>
                    </button>
                    <button
                      type="button"
                      className="m-tile"
                      onClick={() => {
                        setPlusSheetView(null);
                        fileInputRef.current?.click();
                      }}
                    >
                      <FolderUp size={23} strokeWidth={1.8} />
                      <span>本地文件</span>
                    </button>
                    <button
                      type="button"
                      className="m-tile"
                      onClick={() => {
                        setPlusSheetView(null);
                        toggleVoiceInput();
                      }}
                    >
                      <Phone size={23} strokeWidth={1.8} />
                      <span>语音</span>
                    </button>
                    <button
                      type="button"
                      className="m-tile"
                      onClick={() => openPlusSheet("phrases")}
                    >
                      <Box size={23} strokeWidth={1.8} />
                      <span>常用语</span>
                    </button>
                    <button
                      type="button"
                      className="m-tile"
                      onClick={() => openPlusSheet("term")}
                    >
                      <Terminal size={23} strokeWidth={1.8} />
                      <span>终端</span>
                    </button>
                    <button
                      type="button"
                      className="m-tile"
                      onClick={() => openPlusSheet("git")}
                    >
                      <GitBranch size={23} strokeWidth={1.8} />
                      <span>Git 变更</span>
                    </button>
                  </div>

                  <div className="m-menu-list">
                    <button type="button" className="m-menu-row" onClick={() => openPlusSheet("plugins")}>
                      <div className="m-menu-left">
                        <span className="m-menu-icon">
                          <Plug size={21} strokeWidth={1.8} />
                        </span>
                        <div>
                          <div className="m-menu-title">插件</div>
                          <div className="m-menu-desc">接入 App 和数据库，帮你自动操作</div>
                        </div>
                      </div>
                      <span className="m-menu-right">
                        <ChevronRight size={17} />
                      </span>
                    </button>

                    <button type="button" className="m-menu-row" onClick={() => openPlusSheet("skills")}>
                      <div className="m-menu-left">
                        <span className="m-menu-icon">
                          <ScrollText size={21} strokeWidth={1.8} />
                        </span>
                        <div>
                          <div className="m-menu-title">技能</div>
                          <div className="m-menu-desc">复用专业能力，稳定处理特定任务</div>
                        </div>
                      </div>
                      <span className="m-menu-right">
                        <ChevronRight size={17} />
                      </span>
                    </button>

                    <button type="button" className="m-menu-row" onClick={handleCycleWebSearch}>
                      <div className="m-menu-left">
                        <span className="m-menu-icon">
                          <Globe size={21} strokeWidth={1.8} />
                        </span>
                        <div>
                          <div className="m-menu-title">联网搜索</div>
                        </div>
                      </div>
                      <span className="m-menu-right">
                        {webSearchLabel(webSearchMode)} <ChevronRight size={17} />
                      </span>
                    </button>
                  </div>
                </>
              )}

              {plusSheetView === "plugins" && (
                <>
                  <div className="m-subsheet-head">
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView("main")}>
                      ← 返回
                    </button>
                    <span className="m-subsheet-title">插件</span>
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView(null)}>
                      关闭
                    </button>
                  </div>
                  <div className="m-subsheet-body">
                    {sheetLoading ? (
                      <div style={{ color: "var(--text-muted)", padding: "16px 0" }}>加载插件中...</div>
                    ) : pluginsList.length === 0 ? (
                      <div style={{ color: "var(--text-muted)", padding: "16px 0" }}>暂无已安装插件</div>
                    ) : (
                      pluginsList.map((p) => (
                        <div key={p.id} className="m-kv-row">
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 560 }}>{p.name}</div>
                            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{p.shortDesc}</div>
                          </div>
                          <button
                            type="button"
                            className={`m-ios-toggle ${p.enabled ? "on" : ""}`}
                            onClick={() => handleTogglePlugin(p.id, !p.enabled)}
                          >
                            <span />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {plusSheetView === "skills" && (
                <>
                  <div className="m-subsheet-head">
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView("main")}>
                      ← 返回
                    </button>
                    <span className="m-subsheet-title">技能</span>
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView(null)}>
                      关闭
                    </button>
                  </div>
                  <div className="m-subsheet-body">
                    {sheetLoading ? (
                      <div style={{ color: "var(--text-muted)", padding: "16px 0" }}>加载技能中...</div>
                    ) : skillsList.length === 0 ? (
                      <div style={{ color: "var(--text-muted)", padding: "16px 0" }}>当前工作区暂无可用技能</div>
                    ) : (
                      skillsList.map((s) => (
                        <button
                          key={s.name}
                          type="button"
                          className="m-menu-row"
                          onClick={() => {
                            setPlusSheetView(null);
                            setDraft((prev) => (prev ? `${prev} /${s.name} ` : `/${s.name} `));
                            textareaRef.current?.focus();
                          }}
                        >
                          <div className="m-menu-left">
                            <div>
                              <div className="m-menu-title">/{s.name}</div>
                              <div className="m-menu-desc">{s.description || "点击插入技能指令"}</div>
                            </div>
                          </div>
                          <span className="m-menu-right">插入</span>
                        </button>
                      ))
                    )}
                  </div>
                </>
              )}

              {plusSheetView === "phrases" && (
                <>
                  <div className="m-subsheet-head">
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView("main")}>
                      ← 返回
                    </button>
                    <span className="m-subsheet-title">常用语</span>
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView(null)}>
                      关闭
                    </button>
                  </div>
                  <div className="m-subsheet-body">
                    {QUICK_PHRASES.map((ph) => (
                      <button
                        key={ph}
                        type="button"
                        className="m-menu-row"
                        onClick={() => {
                          setPlusSheetView(null);
                          setDraft((prev) => (prev ? `${prev} ${ph}` : ph));
                          textareaRef.current?.focus();
                        }}
                      >
                        <div className="m-menu-title" style={{ fontWeight: 450, fontSize: 14.5 }}>
                          {ph}
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {plusSheetView === "term" && (
                <>
                  <div className="m-subsheet-head">
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView("main")}>
                      ← 返回
                    </button>
                    <span className="m-subsheet-title">Mac 远程终端</span>
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView(null)}>
                      关闭
                    </button>
                  </div>
                  <div className="m-subsheet-body">
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button type="button" className="m-mini-pill" onClick={() => runShellCmd("git status -sb")}>
                        git status
                      </button>
                      <button type="button" className="m-mini-pill" onClick={() => runShellCmd("ls -la")}>
                        ls -la
                      </button>
                      <button type="button" className="m-mini-pill" onClick={() => runShellCmd("uptime")}>
                        uptime
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        className="m-pair-input"
                        style={{ margin: 0, height: 38, fontFamily: "ui-monospace, monospace", fontSize: 13 }}
                        placeholder="输入要在 Mac 上运行的命令..."
                        value={cmdInput}
                        onChange={(e) => setCmdInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") runShellCmd();
                        }}
                      />
                      <button
                        type="button"
                        className="m-mini-pill primary"
                        style={{ height: 38, flexShrink: 0 }}
                        onClick={() => runShellCmd()}
                      >
                        运行
                      </button>
                    </div>
                    <pre className="m-term-pre">{termOut}</pre>
                  </div>
                </>
              )}

              {plusSheetView === "git" && (
                <>
                  <div className="m-subsheet-head">
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView("main")}>
                      ← 返回
                    </button>
                    <span className="m-subsheet-title">Git 变更</span>
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView(null)}>
                      关闭
                    </button>
                  </div>
                  <div className="m-subsheet-body">
                    {sheetLoading ? (
                      <div style={{ color: "var(--text-muted)", padding: "16px 0" }}>正在读取 Git 状态...</div>
                    ) : !gitStatus?.isGitRepo ? (
                      <div style={{ color: "var(--text-muted)", padding: "16px 0" }}>当前目录不是 Git 仓库</div>
                    ) : (
                      <>
                        <div className="m-kv-row">
                          <strong>分支</strong>
                          <span>{gitStatus.branch || "—"}</span>
                        </div>
                        <div className="m-kv-row">
                          <strong>目录</strong>
                          <span style={{ color: "var(--text-muted)", fontSize: 12 }}>{activeCwd}</span>
                        </div>
                        {gitStatus.files?.length ? (
                          gitStatus.files.map((f) => (
                            <div key={f.path} className="m-kv-row">
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{f.path}</span>
                              <span style={{ color: "var(--text-muted)", flexShrink: 0 }}>
                                {f.additions > 0 || f.deletions > 0 ? `+${f.additions} -${f.deletions}` : f.status}
                              </span>
                            </div>
                          ))
                        ) : (
                          <div style={{ color: "var(--text-muted)", padding: "12px 0" }}>工作区干净，暂无更改。</div>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}

              {plusSheetView === "status" && (
                <>
                  <div className="m-subsheet-head">
                    <span className="m-subsheet-title">Mac 连接状态</span>
                    <button type="button" className="m-mini-pill" onClick={() => setPlusSheetView(null)}>
                      关闭
                    </button>
                  </div>
                  <div className="m-subsheet-body">
                    <div className="m-kv-row">
                      <span>Mac 主机</span>
                      <strong>{hostName}</strong>
                    </div>
                    <div className="m-kv-row">
                      <span>系统</span>
                      <span>{platform}</span>
                    </div>
                    <div className="m-kv-row">
                      <span>工作区</span>
                      <span style={{ color: "var(--text-muted)", fontSize: 12 }}>{activeCwd}</span>
                    </div>
                    <div className="m-kv-row">
                      <span>实时连接</span>
                      <span>{connected ? "已连接" : "重连中..."}</span>
                    </div>
                    <div className="m-kv-row">
                      <span>Agent 引擎</span>
                      <span>{backendRunning ? "运行中" : "已停止"}</span>
                    </div>
                    <div className="m-kv-row">
                      <span>已同步会话</span>
                      <span>{sessions.length}</span>
                    </div>
                    <button
                      type="button"
                      className="m-mini-pill danger"
                      style={{ height: 40, marginTop: 8 }}
                      onClick={() => {
                        localStorage.removeItem(TOKEN_KEY);
                        setToken("");
                        setPlusSheetView(null);
                        setPairErr("已断开连接");
                      }}
                    >
                      断开此设备连接
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {toastMsg && <div className="m-toast">{toastMsg}</div>}
      </div>
    </I18nProvider>
  );
};
