import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Box,
  Camera,
  Check,
  ChevronRight,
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
  Terminal,
} from "lucide-react";
import type { ChatMessage, EffectiveTheme, GitRepoStatus, LogoSeries, LogoVariant } from "../types";
import { I18nProvider } from "../i18n";
import { MessageStream } from "../components/MessageStream";
import { WelcomeView } from "../components/WelcomeView";
import { StarkIcon } from "../components/StarkLogo";
import { applyAcpSessionUpdate, createMsgId, finalizeStreamingTurn } from "../utils/acpMessageReducer";
import ottyFaceUrl from "../assets/otty-face.svg";

const TOKEN_KEY = "stark_remote_token_v1";

interface RemoteSessionItem {
  sessionId: string;
  title?: string;
  cwd?: string;
  updatedAt?: string;
}

interface RemoteModelItem {
  modelId: string;
  name?: string;
  description?: string;
  providerName?: string;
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
  hasCustomWelcomeLogo: boolean;
  customLogoVersion: string;
  showThinkingOrb: boolean;
  defaultExpandThought: boolean;
  voiceEnabled: boolean;
  voiceId: string;
  voiceLang: string;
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
};

const EFFORT_OPTIONS = [
  { value: "low", label: "快速", desc: "轻量思考，即时响应" },
  { value: "medium", label: "均衡", desc: "平衡速度与推理质量" },
  { value: "high", label: "深度", desc: "深度推理，适合复杂任务" },
  { value: "xhigh", label: "极致", desc: "最高推理预算，攻克难题" },
];

const QUICK_PHRASES = [
  "帮我检查当前项目的 git 变更并总结修改内容",
  "运行项目编译与单元测试，如有报错请直接修复",
  "帮我梳理当前目录的核心架构和关键文件",
  "继续上次未完成的任务并汇报进度",
];

function shortModelName(id?: string, name?: string): string {
  const raw = String(name || id || "S.T.A.R.K.");
  const cleaned = raw.replace(/\s*\([^)]*\)\s*$/, "").split("/").pop() || raw;
  return cleaned.length > 18 ? `${cleaned.slice(0, 17)}…` : cleaned;
}

function effortLabel(val: string): string {
  return EFFORT_OPTIONS.find((o) => o.value === val)?.label || "深度";
}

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

function groupSessionsByTime(list: RemoteSessionItem[]): Array<[string, RemoteSessionItem[]]> {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  const start7d = startToday - 7 * 86400000;
  const groups: Record<string, RemoteSessionItem[]> = {
    今天: [],
    昨天: [],
    "7 天内": [],
    更早: [],
  };
  for (const s of list) {
    const ts = s.updatedAt ? Date.parse(s.updatedAt) : 0;
    if (!ts || ts >= startToday) groups["今天"].push(s);
    else if (ts >= startYesterday) groups["昨天"].push(s);
    else if (ts >= start7d) groups["7 天内"].push(s);
    else groups["更早"].push(s);
  }
  return Object.entries(groups).filter(([, items]) => items.length > 0);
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
  const [messagesBySession, setMessagesBySession] = useState<Record<string, ChatMessage[]>>({});
  const [runningSessions, setRunningSessions] = useState<Record<string, boolean>>({});
  const [pendingPerms, setPendingPerms] = useState<any[]>([]);
  const [gitStatus, setGitStatus] = useState<GitRepoStatus | null>(null);

  const [models, setModels] = useState<RemoteModelItem[]>([]);
  const [currentModelId, setCurrentModelId] = useState<string>("");
  const [reasoningEffort, setReasoningEffort] = useState<string>("high");
  const [webSearchMode, setWebSearchMode] = useState<string>("auto");

  const [modelPopoverOpen, setModelPopoverOpen] = useState(false);
  const [modelPopoverView, setModelPopoverView] = useState<"main" | "more" | "effort">("main");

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
      if (Array.isArray(st.sessions)) setSessions(st.sessions);
      if (Array.isArray(st.models)) {
        setModels(st.models);
        if (st.currentModelId) setCurrentModelId(st.currentModelId);
        else if (st.models[0]?.modelId) {
          setCurrentModelId((cur) => cur || st.models[0].modelId);
        }
      }
      if (st.reasoningEffort) setReasoningEffort(st.reasoningEffort);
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
          setSessions((prev) =>
            prev.some((s) => s.sessionId === msg.session.sessionId)
              ? prev
              : [msg.session, ...prev]
          );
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
            // Immediately show Desktop's 3D thinking orb placeholder on mobile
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
            const mOpt = upd.configOptions.find((c: any) => c.id === "model");
            if (mOpt?.currentValue) setCurrentModelId(mOpt.currentValue);
            const eOpt = upd.configOptions.find((c: any) => c.id === "reasoning_effort");
            if (eOpt?.currentValue) setReasoningEffort(eOpt.currentValue);
            return;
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
      const sess = sessions.find((s) => s.sessionId === sid);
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
    [api, sessions]
  );

  const startFreshChat = useCallback(() => {
    setActiveSessionId("");
    setDrawerOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 60);
  }, []);

  const sendPrompt = useCallback(
    async (overrideText?: string) => {
      const rawText = (overrideText !== undefined ? overrideText : draft).trim();
      const atts = overrideText !== undefined ? [] : pendingAttachments.slice();
      if (!rawText && !atts.length) return;

      if (overrideText === undefined) {
        setDraft("");
        setPendingAttachments([]);
        if (textareaRef.current) textareaRef.current.style.height = "auto";
      }

      const displayText = rawText || `发送了 ${atts.length} 个附件`;
      let sid = activeSessionRef.current;

      try {
        if (!sid) {
          const created = await api("/api/sessions/new", {
            method: "POST",
            body: JSON.stringify({ title: displayText.slice(0, 44) }),
          });
          sid = created?.sessionId || "";
          if (!sid) return;
          setActiveSessionId(sid);
          setSessions((prev) =>
            prev.some((s) => s.sessionId === sid)
              ? prev
              : [{ sessionId: sid, title: displayText.slice(0, 44), updatedAt: new Date().toISOString() }, ...prev]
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
    [api, draft, pendingAttachments, currentModelId, reasoningEffort, webSearchMode, refreshGitStatus]
  );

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

  const handleSelectModel = useCallback(
    async (modelId: string) => {
      setCurrentModelId(modelId);
      setModelPopoverOpen(false);
      await api("/api/config", {
        method: "POST",
        body: JSON.stringify({ sessionId: activeSessionRef.current, configId: "model", value: modelId }),
      }).catch(() => {});
    },
    [api]
  );

  const handleSelectEffort = useCallback(
    async (effort: string) => {
      setReasoningEffort(effort);
      setModelPopoverOpen(false);
      await api("/api/config", {
        method: "POST",
        body: JSON.stringify({ sessionId: activeSessionRef.current, configId: "reasoning_effort", value: effort }),
      }).catch(() => {});
    },
    [api]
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
      setModelPopoverOpen(false);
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
  const activeModel = models.find((m) => m.modelId === currentModelId) || models[0];

  const filteredSessions = useMemo(() => {
    const q = drawerSearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) => (s.title || "").toLowerCase().includes(q) || (s.cwd || "").toLowerCase().includes(q)
    );
  }, [sessions, drawerSearch]);

  const groupedSessions = useMemo(() => groupSessionsByTime(filteredSessions), [filteredSessions]);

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

        {/* Left Slide-Over Drawer (Image 2 exact) */}
        <aside className="m-drawer">
          <button type="button" className="m-drawer-new-btn" onClick={startFreshChat}>
            <MessageCirclePlus size={18} strokeWidth={1.9} />
            <span>开启新对话</span>
          </button>

          <div className="m-drawer-search">
            <Search size={15} color="var(--text-muted)" />
            <input
              type="search"
              placeholder="搜索对话内容..."
              value={drawerSearch}
              onChange={(e) => setDrawerSearch(e.target.value)}
            />
          </div>

          <div className="m-drawer-scroll">
            {groupedSessions.length === 0 ? (
              <div style={{ textAlign: "center", color: "var(--text-muted)", padding: "36px 12px", fontSize: 13.5 }}>
                暂无对话记录
              </div>
            ) : (
              groupedSessions.map(([label, items], gIdx) => (
                <React.Fragment key={label}>
                  <div className="m-drawer-group-head">
                    <span>{label}</span>
                    {gIdx === 0 && (
                      <button
                        type="button"
                        className="m-drawer-more-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={() => openPlusSheet("term")}
                        title="远程工具"
                      >
                        <SlidersHorizontal size={14} />
                      </button>
                    )}
                  </div>
                  {items.map((s) => {
                    const isAct = s.sessionId === activeSessionId;
                    return (
                      <button
                        key={s.sessionId}
                        type="button"
                        className={`m-drawer-item ${isAct ? "active" : ""}`}
                        onClick={() => selectSession(s.sessionId)}
                      >
                        <span className="m-drawer-item-title">{s.title || "新聊天"}</span>
                        {isAct && <span className="m-drawer-item-dots">···</span>}
                      </button>
                    );
                  })}
                </React.Fragment>
              ))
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

          {/* Minimal Top Bar: Drawer Toggle + Model Pill ONLY (Images 1 & 8) */}
          <header className="m-topbar">
            <button
              type="button"
              className="m-circle-btn"
              onClick={() => {
                setModelPopoverOpen(false);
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
              <span className={`m-online-dot ${connected ? "on" : ""}`} />
            </button>

            <button
              type="button"
              className="m-model-pill"
              onClick={() => {
                setModelPopoverView("main");
                setModelPopoverOpen((v) => !v);
              }}
            >
              <span className="m-model-pill-name">
                {activeModel ? shortModelName(activeModel.modelId, activeModel.name) : "S.T.A.R.K."}
              </span>
              <span className="m-model-pill-effort">{effortLabel(reasoningEffort)}</span>
            </button>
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
                messages={activeMessages}
                activeCwd={activeCwd}
                gitStatus={gitStatus}
                isRunning={isCurrentRunning}
                defaultExpandThought={desktopUi.defaultExpandThought}
                showThinkingOrb={desktopUi.showThinkingOrb}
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

        {/* Image 9 Exact Floating Model & Thinking Card Popover */}
        {modelPopoverOpen && (
          <>
            <div className="m-popover-mask" onClick={() => setModelPopoverOpen(false)} />
            <div className="m-model-popover">
              {modelPopoverView === "effort" ? (
                <>
                  <button
                    type="button"
                    className="m-mp-row"
                    onClick={() => setModelPopoverView("main")}
                  >
                    <span>← 思考等级</span>
                  </button>
                  <div className="m-mp-divider" />
                  {EFFORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className="m-mp-item"
                      onClick={() => handleSelectEffort(opt.value)}
                    >
                      <div className="m-mp-item-text">
                        <div className="m-mp-item-title">{opt.label}</div>
                        <div className="m-mp-item-sub">{opt.desc}</div>
                      </div>
                      {opt.value === reasoningEffort && (
                        <Check size={17} strokeWidth={1.85} className="m-mp-check" />
                      )}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {modelPopoverView === "more" && (
                    <>
                      <button
                        type="button"
                        className="m-mp-row"
                        onClick={() => setModelPopoverView("main")}
                      >
                        <span>← 返回常用模型</span>
                      </button>
                      <div className="m-mp-divider" />
                    </>
                  )}
                  {(modelPopoverView === "more" ? models : models.slice(0, 3)).length === 0 ? (
                    <div style={{ padding: "16px 18px", color: "var(--text-muted)", fontSize: 13.5 }}>
                      正在加载模型列表...
                    </div>
                  ) : (
                    (modelPopoverView === "more" ? models : models.slice(0, 3)).map((m) => (
                      <button
                        key={m.modelId}
                        type="button"
                        className="m-mp-item"
                        onClick={() => handleSelectModel(m.modelId)}
                      >
                        <div className="m-mp-item-text">
                          <div className="m-mp-item-title">{shortModelName(m.modelId, m.name)}</div>
                          <div className="m-mp-item-sub">
                            {m.description || m.providerName || "S.T.A.R.K. 智能模型"}
                          </div>
                        </div>
                        {m.modelId === currentModelId && (
                          <Check size={17} strokeWidth={1.85} className="m-mp-check" />
                        )}
                      </button>
                    ))
                  )}
                  {modelPopoverView === "main" && models.length > 3 && (
                    <>
                      <div className="m-mp-divider" />
                      <button
                        type="button"
                        className="m-mp-row"
                        onClick={() => setModelPopoverView("more")}
                      >
                        <span>更多模型</span>
                        <span className="m-mp-row-right">
                          {models.length} <ChevronRight size={15} />
                        </span>
                      </button>
                    </>
                  )}
                  <div className="m-mp-divider" />
                  <button
                    type="button"
                    className="m-mp-row"
                    onClick={() => setModelPopoverView("effort")}
                  >
                    <span>思考等级</span>
                    <span className="m-mp-row-right">
                      {effortLabel(reasoningEffort)} <ChevronRight size={15} />
                    </span>
                  </button>
                </>
              )}
            </div>
          </>
        )}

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
