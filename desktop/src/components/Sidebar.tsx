import { revealInFolderLabel, shortcut } from "../desktopShortcuts";
import React, { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import {
  AppWindow,
  Archive,
  Bell,
  BookMarked,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  Folder,
  FolderInput,
  FolderPlus,
  Gauge,
  GitBranch,
  GitFork,
  GitPullRequestDraft,
  HelpCircle,
  Laptop,
  List,
  ListFilter,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Share,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import type {
  AppMode,
  AuthInfo,
  BackendStatus,
  BotTeamState,
  CustomizableNavTab,
  EngineInfo,
  LogoSeries,
  MainNavTab,
  ThreadSummary,
  UserProfile,
} from "../types";
import { ProfileAvatar } from "./ProfileAvatar";
import {
  BotAvatar,
  CodexAgentsIcon,
  CodexAutomationsIcon,
  CodexCustomizeIcon,
  CodexGripIcon,
  CodexHealthIcon,
  CodexLibraryIcon,
  CodexMoreIcon,
  CodexPluginsIcon,
  CodexReviewIcon,
  CodexSidebarToggleIcon,
  CodexSitesIcon,
  DotCloudNavIcon,
  GroupAvatarCollage,
} from "./BotCharacter";
import { CompanionEggIcon } from "./CompanionSprite";
import { SkydiveLaunchIcon } from "./SkydiveIcon";
import { useI18n } from "../i18n";
import { baseName, normPath } from "../projectPath";
import { engineNames, sessionEngine } from "../useChatEngine";
import { EngineLogo } from "./EngineLogo";

const ALL_CUSTOMIZABLE_TABS: CustomizableNavTab[] = [
  "automations",
  "library",
  "review",
  "plugins",
  "sites",
  "agents",
  "health",
];

const DEFAULT_SIDEBAR_VISIBLE: CustomizableNavTab[] = ["library", "review", "plugins"];

function shortenHome(p: string): string {
  return (p || "").replace(/^\/Users\/[^/]+/, "~");
}

function formatRelativeTimeAgo(iso: string | undefined, t: (k: string, vars?: Record<string, string | number>) => string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return t("刚刚");
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t("{n} 分钟前", { n: diffMin });
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t("{n} 小时前", { n: diffHr });
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return t("{n} 天前", { n: diffDay });
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

interface SidebarProps {
  appMode: AppMode;
  onChangeAppMode: (mode: AppMode) => void;
  collapsed: boolean;
  onCollapse: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  activeNav: MainNavTab;
  onSelectNav: (tab: MainNavTab) => void;
  sidebarOrder: CustomizableNavTab[];
  sidebarVisible: CustomizableNavTab[];
  onSaveSidebarConfig: (order: CustomizableNavTab[], visible: CustomizableNavTab[]) => void;
  projects: string[];
  pinnedProjects: string[];
  activeProject: string;
  onSelectProject: (p: string) => void;
  onTogglePinProject: (p: string) => void;
  onAddProject: () => void;
  onRemoveProject: (p: string) => void;
  onArchiveProjectThreads?: (p: string) => void;
  onDeleteProjectThreads?: (p: string) => void;
  threads: ThreadSummary[];
  sections?: string[];
  threadPreviews?: Record<string, string>;
  activeSessionId: string | null;
  onSelectThread: (t: ThreadSummary) => void;
  onNewThread: (projectPath?: string | null) => void;
  onTogglePinThread?: (t: ThreadSummary) => void;
  onRenameThread?: (t: ThreadSummary, newTitle: string) => void;
  onShareThread?: (t: ThreadSummary) => void;
  onCopyThread?: (t: ThreadSummary, kind: "id" | "cwd" | "markdown") => void;
  onToggleUnreadThread?: (t: ThreadSummary) => void;
  onMoveThreadToProject?: (t: ThreadSummary, projectPath: string) => void;
  onMoveThreadToSection?: (t: ThreadSummary, section: string) => void;
  onForkThread?: (t: ThreadSummary) => void;
  onOpenThreadNewWindow?: (t: ThreadSummary) => void;
  onArchiveThread?: (t: ThreadSummary) => void;
  onDeleteThread?: (t: ThreadSummary) => void;
  botTeam: BotTeamState;
  selectedBotTarget: { scope: "bot" | "group"; id: string };
  onSelectBotTarget: (target: { scope: "bot" | "group"; id: string }) => void;
  onCreateBot: () => void;
  onCreateGroup: () => void;
  onOpenTeamMemory: () => void;
  botRunningMap: Record<string, boolean>;
  externalDsBot?: { found: boolean; count: number };
  onImportExternalDsBot?: () => void;
  authInfo: AuthInfo | null;
  backendStatus: BackendStatus | null;
  codexStatus?: EngineInfo | null;
  companyName: string;
  logoSeries?: LogoSeries;
  profile: UserProfile;
  onOpenProfile: () => void;
  onOpenSettings: (section?: string) => void;
  miniCompanionOpen?: boolean;
  onOpenCompanion: () => void;
  skydiveActive?: boolean;
  onToggleSkydive?: () => void;
  onLogout: () => void;
  onLogin: () => void;
  authBusy: "login" | "logout" | null;
  sidebarBeamEnabled?: boolean;
  sidebarDatePrefix?: boolean;
  powertoolsEnabled?: boolean;
  powertoolsHasUpdate?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  appMode,
  onChangeAppMode,
  collapsed,
  onCollapse,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  activeNav,
  onSelectNav,
  sidebarOrder,
  sidebarVisible,
  onSaveSidebarConfig,
  projects,
  pinnedProjects,
  activeProject,
  onSelectProject,
  onTogglePinProject,
  onAddProject,
  onRemoveProject,
  onArchiveProjectThreads,
  onDeleteProjectThreads,
  threads,
  sections = [],
  threadPreviews = {},
  activeSessionId,
  onSelectThread,
  onNewThread,
  onTogglePinThread,
  onRenameThread,
  onShareThread,
  onCopyThread,
  onToggleUnreadThread,
  onMoveThreadToProject,
  onMoveThreadToSection,
  onForkThread,
  onOpenThreadNewWindow,
  onArchiveThread,
  onDeleteThread,
  botTeam,
  selectedBotTarget,
  onSelectBotTarget,
  onCreateBot,
  onCreateGroup,
  onOpenTeamMemory,
  botRunningMap,
  externalDsBot,
  onImportExternalDsBot,
  authInfo,
  backendStatus,
  codexStatus,
  companyName,
  logoSeries = "si",
  profile,
  onOpenProfile,
  onOpenSettings,
  miniCompanionOpen = false,
  onOpenCompanion,
  skydiveActive = false,
  onToggleSkydive,
  onLogout,
  onLogin,
  authBusy,
  sidebarBeamEnabled = false,
  sidebarDatePrefix = false,
  powertoolsEnabled = false,
  powertoolsHasUpdate = false,
}) => {
  const { t } = useI18n();
  const [projectsSectionOpen, setProjectsSectionOpen] = useState(true);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [focusedProject, setFocusedProject] = useState<string | null>(null);
  const [projectMenu, setProjectMenu] = useState<{
    proj: string;
    top: number;
    left: number;
    subMenu?: "none" | "section";
  } | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreMenuPos, setMoreMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [draggedTab, setDraggedTab] = useState<CustomizableNavTab | null>(null);
  const [dragOverTab, setDragOverTab] = useState<CustomizableNavTab | null>(null);

  // Thread right-click context menu (Image 7) + hover preview card (Image 6) + inline rename
  const [threadCtxMenu, setThreadCtxMenu] = useState<{
    thread: ThreadSummary;
    key: string;
    left: number;
    top: number;
    subMenu: "none" | "copy" | "project" | "section";
  } | null>(null);
  const [newSectionDraft, setNewSectionDraft] = useState("");
  const [renamingThread, setRenamingThread] = useState<{ sessionId: string; draft: string } | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{
    thread: ThreadSummary;
    left: number;
    top: number;
  } | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const threadCtxRef = useRef<HTMLDivElement>(null);

  const footerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const projectPopRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const morePopRef = useRef<HTMLDivElement>(null);
  const customizeCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (footerRef.current && !footerRef.current.contains(target)) {
        setAccountOpen(false);
      }
      if (headerRef.current && !headerRef.current.contains(target)) {
        setBrandMenuOpen(false);
        setNotifOpen(false);
      }
      if (projectPopRef.current && !projectPopRef.current.contains(target)) {
        setProjectMenu(null);
      }
      if (
        morePopRef.current &&
        !morePopRef.current.contains(target) &&
        !(moreBtnRef.current && moreBtnRef.current.contains(target))
      ) {
        setMoreMenuPos(null);
      }
      if (customizeCardRef.current && !customizeCardRef.current.contains(target)) {
        setCustomizeOpen(false);
      }
      if (threadCtxRef.current && !threadCtxRef.current.contains(target)) {
        setThreadCtxMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreMenuPos(null);
        setCustomizeOpen(false);
        setThreadCtxMenu(null);
        setProjectMenu(null);
        setHoverPreview(null);
        return;
      }
      if (projectMenu && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
        if (activeTag === "INPUT" || activeTag === "TEXTAREA") return;
        const k = e.key.toLowerCase();
        if (k === "p") {
          e.preventDefault();
          onTogglePinProject(projectMenu.proj);
          setProjectMenu(null);
          return;
        } else if (k === "e") {
          e.preventDefault();
          onSelectProject(projectMenu.proj);
          setProjectMenu(null);
          onOpenSettings("git");
          return;
        } else if (k === "o") {
          e.preventDefault();
          window.stark.openInApp(projectMenu.proj, "finder");
          setProjectMenu(null);
          return;
        } else if (k === "a") {
          e.preventDefault();
          onArchiveProjectThreads?.(projectMenu.proj);
          setProjectMenu(null);
          return;
        }
      }
      if (threadCtxMenu && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
        if (activeTag === "INPUT" || activeTag === "TEXTAREA") return;
        const k = e.key.toLowerCase();
        const th = threadCtxMenu.thread;
        if (k === "p") {
          e.preventDefault();
          onTogglePinThread?.(th);
          setThreadCtxMenu(null);
        } else if (k === "r") {
          e.preventDefault();
          setRenamingThread({ sessionId: th.sessionId, draft: th.title });
          setThreadCtxMenu(null);
        } else if (k === "u") {
          e.preventDefault();
          onToggleUnreadThread?.(th);
          setThreadCtxMenu(null);
        } else if (k === "w") {
          e.preventDefault();
          onOpenThreadNewWindow?.(th);
          setThreadCtxMenu(null);
        } else if (k === "a") {
          e.preventDefault();
          onArchiveThread?.(th);
          setThreadCtxMenu(null);
        }
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [threadCtxMenu, projectMenu, onTogglePinThread, onToggleUnreadThread, onOpenThreadNewWindow, onArchiveThread, onTogglePinProject, onSelectProject, onOpenSettings, onArchiveProjectThreads]);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const visibleThreads = threads.filter((t) => {
    if (t.archived) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return t.title.toLowerCase().includes(q) || t.cwd.toLowerCase().includes(q);
  });

  const pinnedThreads = visibleThreads.filter((t) => t.pinned);
  const runningThreads = visibleThreads.filter((t) => t.running);
  const recentThreads = [...visibleThreads]
    .sort((a, b) => Date.parse(b.updatedAt || "0") - Date.parse(a.updatedAt || "0"))
    .slice(0, 20);

  const sortedProjects = [...projects].sort((a, b) => {
    const ap = pinnedProjects.includes(a) ? 0 : 1;
    const bp = pinnedProjects.includes(b) ? 0 : 1;
    return ap - bp;
  });

  const isExpanded = (p: string) => expandedProjects[p] === true;
  const toggleProject = (p: string) =>
    setExpandedProjects((prev) => ({ ...prev, [p]: !prev[p] }));

  const navCatalog: Record<CustomizableNavTab, { id: CustomizableNavTab; label: string; icon: React.ReactNode }> = {
    automations: { id: "automations", label: t("定时任务"), icon: <CodexAutomationsIcon size={16} /> },
    library: { id: "library", label: t("资料空间"), icon: <CodexLibraryIcon size={16} /> },
    review: { id: "review", label: t("代码审查"), icon: <CodexReviewIcon size={16} /> },
    plugins: { id: "plugins", label: t("插件"), icon: <CodexPluginsIcon size={16} /> },
    sites: { id: "sites", label: t("站点"), icon: <CodexSitesIcon size={16} /> },
    agents: { id: "agents", label: t("智能体"), icon: <CodexAgentsIcon size={16} /> },
    health: { id: "health", label: t("健康"), icon: <CodexHealthIcon size={16} /> },
  };

  const normalizedOrder: CustomizableNavTab[] = (() => {
    const seen = new Set<CustomizableNavTab>();
    const out: CustomizableNavTab[] = [];
    for (const id of sidebarOrder && sidebarOrder.length > 0 ? sidebarOrder : ALL_CUSTOMIZABLE_TABS) {
      if (ALL_CUSTOMIZABLE_TABS.includes(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    for (const id of ALL_CUSTOMIZABLE_TABS) {
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  })();

  const normalizedVisible: CustomizableNavTab[] =
    sidebarVisible && sidebarVisible.length > 0
      ? sidebarVisible.filter((id) => ALL_CUSTOMIZABLE_TABS.includes(id))
      : sidebarVisible && sidebarVisible.length === 0
        ? []
        : DEFAULT_SIDEBAR_VISIBLE;

  const visibleSet = new Set<CustomizableNavTab>(normalizedVisible);
  const pinnedNavItems = normalizedOrder
    .filter((id) => visibleSet.has(id))
    .map((id) => navCatalog[id]);
  const overflowNavItems = normalizedOrder
    .filter((id) => !visibleSet.has(id))
    .map((id) => navCatalog[id]);
  const isOverflowActive = overflowNavItems.some((item) => item.id === activeNav);

  const toggleCustomizeItem = (id: CustomizableNavTab) => {
    const nextVisible = visibleSet.has(id)
      ? normalizedVisible.filter((x) => x !== id)
      : normalizedOrder.filter((x) => x === id || visibleSet.has(x));
    onSaveSidebarConfig(normalizedOrder, nextVisible);
  };

  const reorderCustomizeItem = (sourceId: CustomizableNavTab, targetId: CustomizableNavTab) => {
    if (sourceId === targetId) return;
    const nextOrder = [...normalizedOrder];
    const fromIdx = nextOrder.indexOf(sourceId);
    const toIdx = nextOrder.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    nextOrder.splice(fromIdx, 1);
    nextOrder.splice(toIdx, 0, sourceId);
    const nextVisible = nextOrder.filter((x) => visibleSet.has(x));
    onSaveSidebarConfig(nextOrder, nextVisible);
  };

  const visibleBots = (botTeam?.bots || []).filter(
    (b) =>
      !searchQuery.trim() ||
      b.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.role.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const visibleGroups = (botTeam?.groups || []).filter(
    (g) => !searchQuery.trim() || g.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const renderThreadRow = (threadItem: ThreadSummary, keyPrefix: string) => {
    const engine = sessionEngine(threadItem.sessionId);
    const rowKey = `${keyPrefix}-${threadItem.sessionId}`;
    const selected = threadItem.sessionId === activeSessionId && activeNav === "chat";
    const isCtxOpen = threadCtxMenu?.key === rowKey;
    const isRenaming = renamingThread?.sessionId === threadItem.sessionId;
    let datePrefix = "";
    if (sidebarDatePrefix && threadItem.updatedAt) {
      const dt = new Date(threadItem.updatedAt);
      if (!Number.isNaN(dt.getTime())) {
        datePrefix = `${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      }
    }

    const commitRename = () => {
      if (!renamingThread) return;
      const next = renamingThread.draft.trim();
      if (next && next !== threadItem.title) {
        onRenameThread?.(threadItem, next);
      }
      setRenamingThread(null);
    };

    return (
      <div
        key={rowKey}
        className={`thread-item ${selected ? "selected" : ""} ${
          isCtxOpen ? "context-active" : ""
        } ${threadItem.running && sidebarBeamEnabled ? "pt-running-beam" : ""}`}
        onClick={() => {
          if (isRenaming) return;
          setHoverPreview(null);
          setFocusedProject(null);
          onSelectNav("chat");
          onSelectThread(threadItem);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
          setHoverPreview(null);
          setProjectMenu(null);
          setNewSectionDraft("");
          const rect = e.currentTarget.getBoundingClientRect();
          const menuWidth = 236;
          const menuHeight = 380;
          const left = Math.min(window.innerWidth - menuWidth - 10, Math.max(12, e.clientX));
          const top = Math.min(window.innerHeight - menuHeight - 10, Math.max(12, rect.bottom - 2));
          setThreadCtxMenu({
            thread: threadItem,
            key: rowKey,
            left,
            top,
            subMenu: "none",
          });
        }}
        onMouseEnter={(e) => {
          if (threadCtxMenu || isRenaming) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = window.setTimeout(() => {
            setHoverPreview({
              thread: threadItem,
              left: Math.min(window.innerWidth - 330, rect.right + 10),
              top: Math.min(window.innerHeight - 160, Math.max(48, rect.top - 10)),
            });
          }, 260);
        }}
        onMouseLeave={() => {
          if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
          setHoverPreview(null);
        }}
      >
        {threadItem.running && (
          <Loader2 size={12.5} className="spin" style={{ color: "var(--accent-blue)", flexShrink: 0 }} />
        )}
        {datePrefix && <span className="pt-thread-date-prefix">{datePrefix}</span>}
        {!isRenaming && (
          <span className="thread-engine" data-engine-id={engine}>
            <EngineLogo engine={engine} standalone />
          </span>
        )}
        {isRenaming ? (
          <input
            autoFocus
            className="thread-inline-rename-input"
            value={renamingThread.draft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) =>
              setRenamingThread((prev) => (prev ? { ...prev, draft: e.target.value } : null))
            }
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitRename();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setRenamingThread(null);
              }
            }}
          />
        ) : (
          <span className="thread-item-title">{threadItem.title}</span>
        )}
        {!isRenaming && (
          <div className="thread-item-hover-actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`thread-hover-icon-btn ${threadItem.pinned ? "pinned" : ""}`}
              onClick={() => onTogglePinThread?.(threadItem)}
              title={threadItem.pinned ? t("取消置顶") : t("置顶")}
            >
              <Pin size={13} strokeWidth={1.7} />
            </button>
            <button
              type="button"
              className="thread-hover-icon-btn"
              onClick={() => onArchiveThread?.(threadItem)}
              title={t("归档")}
            >
              <Archive size={13} strokeWidth={1.7} />
            </button>
            <button
              type="button"
              className="thread-hover-icon-btn danger"
              onClick={() => onDeleteThread?.(threadItem)}
              title={t("删除聊天")}
            >
              <Trash2 size={13} strokeWidth={1.7} />
            </button>
          </div>
        )}
        {threadItem.unread && !threadItem.running && !isRenaming && <span className="unread-dot" />}
      </div>
    );
  };

  const activeProjectMenuThreads = projectMenu
    ? visibleThreads.filter(
        (t) =>
          normPath(t.projectRoot) === normPath(projectMenu.proj) ||
          normPath(t.cwd) === normPath(projectMenu.proj)
      )
    : [];

  return (
    <aside className={`sidebar ${collapsed ? "collapsed" : ""}`}>
      <div ref={headerRef} className="sidebar-header" style={{ position: "relative" }}>
        <div className="sidebar-row1 drag-region">
          <button
            className="icon-btn no-drag sidebar-toggle-btn"
            onClick={onCollapse}
            title={shortcut(t("隐藏侧边栏 (⌘B)"))}
          >
            <CodexSidebarToggleIcon size={19} />
          </button>
          <div className="sidebar-history no-drag">
            <button
              className="icon-btn"
              aria-label={t("后退")}
              disabled={!canGoBack}
              onClick={onGoBack}
              title={t("后退")}
            >
              <ChevronLeft size={16} strokeWidth={1.65} />
            </button>
            <button
              className="icon-btn"
              aria-label={t("前进")}
              disabled={!canGoForward}
              onClick={onGoForward}
              title={t("前进")}
            >
              <ChevronRight size={16} strokeWidth={1.65} />
            </button>
          </div>
        </div>

        <div className="sidebar-row2">
          <button
            className={`brand-switcher ${brandMenuOpen ? "open" : ""}`}
            onClick={() => {
              setNotifOpen(false);
              setBrandMenuOpen((v) => !v);
            }}
          >
            <span>
              {appMode === "bot" ? "F.R.I.D.A.Y" : appMode === "friday" ? "J.A.R.V.I.S." : "S.T.A.R.K."}
            </span>
            <ChevronDown size={13.5} strokeWidth={1.8} style={{ color: "var(--text-muted)" }} />
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
            <button
              className={`icon-btn sidebar-activity-btn ${notifOpen ? "active" : ""}`}
              onClick={() => {
                setBrandMenuOpen(false);
                setNotifOpen((v) => !v);
              }}
              title={t("活动与通知")}
            >
              <Bell size={15} strokeWidth={1.65} />
            </button>
            <button
              className={`icon-btn sidebar-activity-btn ${searchOpen ? "active" : ""}`}
              onClick={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) setSearchQuery("");
              }}
              title={t("搜索聊天") + " · 快速切换 " + shortcut("⌘K")}
            >
              <Search size={15} strokeWidth={1.65} />
            </button>
          </div>
        </div>

        {/* Codex-style Dual Mode Switcher: S.T.A.R.K. on top, Omnitrix below */}
        {brandMenuOpen && (
          <div className="mode-switch-card">
            <button
              className="mode-switch-option"
              onClick={() => {
                setBrandMenuOpen(false);
                onChangeAppMode("stark");
              }}
            >
              <div>
                <div className="mode-switch-title">S.T.A.R.K.</div>
                <div className="mode-switch-desc">{t("构建、调试和发布")}</div>
              </div>
              {appMode === "stark" && <Check size={16} strokeWidth={1.8} style={{ flexShrink: 0 }} />}
            </button>

            <button
              type="button"
              className="mode-switch-option"
              onClick={() => {
                setBrandMenuOpen(false);
                onChangeAppMode("friday");
              }}
            >
              <div>
                <div className="mode-switch-title">J.A.R.V.I.S.</div>
                <div className="mode-switch-desc">{t("极简光标对话")}</div>
              </div>
              {appMode === "friday" && <Check size={15} strokeWidth={1.8} style={{ flexShrink: 0 }} />}
            </button>

            <button
              type="button"
              className="mode-switch-option"
              onClick={() => {
                setBrandMenuOpen(false);
                onChangeAppMode("bot");
              }}
            >
              <div>
                <div className="mode-switch-title">F.R.I.D.A.Y</div>
                <div className="mode-switch-desc">{t("团队、记忆和协作")}</div>
              </div>
              {appMode === "bot" && <Check size={15} strokeWidth={1.8} style={{ flexShrink: 0 }} />}
            </button>
          </div>
        )}

        {notifOpen && (
          <div className="popover-menu" style={{ left: 10, top: "100%", width: 228 }}>
            <div style={{ padding: "6px 10px", fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
              {t("运行状态")}
            </div>
            <div className="menu-divider" />
            <div style={{ padding: "8px 10px", fontSize: 12.5, color: "var(--text-secondary)" }}>
              <div className="engine-status">
                <span className={`status-dot ${backendStatus?.running ? "online" : "offline"}`} />
                <EngineLogo engine="grok" />
                <span>{engineNames.grok} · {backendStatus?.running ? t("Agent 引擎在线") : t("Agent 引擎未连接")}</span>
              </div>
              {codexStatus !== undefined && (
                <div className="engine-status">
                  <span className={`status-dot ${codexStatus?.running && !codexStatus.error ? "online" : "offline"}`} />
                  <EngineLogo engine="codex" />
                  <span>{engineNames.codex} · {codexStatus === null ? "…" : codexStatus.running && !codexStatus.error
                    ? t("Agent 引擎在线") : t("Agent 引擎未连接")}</span>
                </div>
              )}
              {runningThreads.length === 0 ? (
                <div style={{ color: "var(--text-muted)", fontSize: 12 }}>{t("当前无进行中的后台任务")}</div>
              ) : (
                runningThreads.map((tItem) => (
                  <div key={tItem.sessionId} className="engine-status">
                    <EngineLogo engine={sessionEngine(tItem.sessionId)} standalone />
                    {t("运行中：{title}", { title: tItem.title })}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {searchOpen && (
        <div className="sidebar-search-box">
          <Search size={13} style={{ color: "var(--text-muted)" }} />
          <input
            autoFocus
            className="sidebar-search-input"
            placeholder={t("搜索聊天标题或路径...")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      )}

      {appMode === "bot" ? (
        <>
          <nav className="sidebar-nav">
            <button className="sidebar-nav-item" onClick={onCreateBot}>
              <span className="sidebar-nav-left">
                <span className="sidebar-nav-icon">
                  <DotCloudNavIcon size={16} />
                </span>
                <span>{t("新建 F.R.I.D.A.Y")}</span>
              </span>
              <Plus size={14} style={{ color: "var(--text-muted)" }} />
            </button>
            <button className="sidebar-nav-item" onClick={onCreateGroup}>
              <span className="sidebar-nav-left">
                <span className="sidebar-nav-icon">
                  <Users size={15.5} strokeWidth={1.65} />
                </span>
                <span>{t("新建群聊")}</span>
              </span>
              <Plus size={14} style={{ color: "var(--text-muted)" }} />
            </button>
            <button className="sidebar-nav-item" onClick={onOpenTeamMemory}>
              <span className="sidebar-nav-left">
                <span className="sidebar-nav-icon">
                  <BookMarked size={15.5} strokeWidth={1.65} />
                </span>
                <span>{t("团队记忆")}</span>
              </span>
            </button>
            {externalDsBot?.found && onImportExternalDsBot && (
              <button
                className="sidebar-nav-item"
                style={{ color: "var(--accent-blue)" }}
                onClick={onImportExternalDsBot}
              >
                <span className="sidebar-nav-left">
                  <span className="sidebar-nav-icon">
                    <Download size={15} strokeWidth={1.65} />
                  </span>
                  <span>导入 DS-Bot ({externalDsBot.count})</span>
                </span>
              </button>
            )}
          </nav>

          <div className="sidebar-scroll">
            <div className="sidebar-section-header">
              <span>F.R.I.D.A.Y ({visibleBots.length})</span>
            </div>
            {visibleBots.map((bot) => {
              const isSel =
                activeNav !== "profile" &&
                selectedBotTarget.scope === "bot" &&
                selectedBotTarget.id === bot.id;
              const isRun = Boolean(botRunningMap[`bot:${bot.id}`]);
              return (
                <button
                  key={bot.id}
                  className={`sbot-roster-item ${isSel ? "active" : ""}`}
                  style={{ padding: "6px 8px" }}
                  onClick={() => {
                    if (activeNav === "profile") onSelectNav("chat");
                    onSelectBotTarget({ scope: "bot", id: bot.id });
                  }}
                >
                  <BotAvatar character={bot.character} color={bot.color} size={28} running={isRun} />
                  <div className="sbot-roster-meta">
                    <div className="sbot-roster-name" style={{ fontSize: 13 }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{bot.name}</span>
                      {bot.isMain && <span className="sbot-badge">Main</span>}
                      {bot.isPrivate && (
                        <span className="sbot-badge private">
                          <Lock size={9} style={{ display: "inline", verticalAlign: "-1px" }} />
                        </span>
                      )}
                    </div>
                    <div className="sbot-roster-sub">
                      {isRun ? t("思考与执行中...") : bot.role}
                    </div>
                  </div>
                </button>
              );
            })}

            <div className="sidebar-section-header" style={{ paddingTop: 14 }}>
              <span>{t("群聊")} ({visibleGroups.length})</span>
              <button
                className="icon-btn"
                style={{ width: 22, height: 22 }}
                onClick={onCreateGroup}
                title={t("新建群聊")}
              >
                <Plus size={13.5} />
              </button>
            </div>
            {visibleGroups.length === 0 ? (
              <div className="thread-empty-hint" style={{ paddingLeft: 10 }}>
                {t("暂无聊天")}
              </div>
            ) : (
              visibleGroups.map((g) => {
                const isSel =
                  activeNav !== "profile" &&
                  selectedBotTarget.scope === "group" &&
                  selectedBotTarget.id === g.id;
                const members = (botTeam?.bots || []).filter((b) => g.memberIds.includes(b.id));
                const isRun = Boolean(botRunningMap[`group:${g.id}`]);
                return (
                  <button
                    key={g.id}
                    className={`sbot-roster-item ${isSel ? "active" : ""}`}
                    style={{ padding: "6px 8px" }}
                    onClick={() => {
                      if (activeNav === "profile") onSelectNav("chat");
                      onSelectBotTarget({ scope: "group", id: g.id });
                    }}
                  >
                    <GroupAvatarCollage members={members} size={28} />
                    <div className="sbot-roster-meta">
                      <div className="sbot-roster-name" style={{ fontSize: 13 }}>{g.name}</div>
                      <div className="sbot-roster-sub">
                        {isRun ? t("思考与执行中...") : `${members.length} F.R.I.D.A.Y`}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </>
      ) : (
        <>
      <nav className="sidebar-nav" style={{ position: "relative" }}>
        <button
          className={`sidebar-nav-item ${activeNav === "chat" && !activeSessionId ? "active" : ""}`}
          onClick={() => onNewThread(null)}
        >
          <span className="sidebar-nav-left">
            <span className="sidebar-nav-icon">
              <SquarePen size={15.5} strokeWidth={1.65} />
            </span>
            <span>{t("新聊天")}</span>
          </span>
        </button>

        {pinnedNavItems.map((item) => {
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              className={`sidebar-nav-item ${active ? "active" : ""}`}
              onClick={() => onSelectNav(item.id)}
            >
              <span className="sidebar-nav-left">
                <span className="sidebar-nav-icon">{item.icon}</span>
                <span>{item.label}</span>
              </span>
            </button>
          );
        })}

        {powertoolsEnabled && (
          <button
            className={`sidebar-nav-item pt-sidebar-entry ${activeNav === "powertools" ? "active" : ""}`}
            onClick={() => onSelectNav("powertools")}
          >
            <span className="sidebar-nav-left">
              <span className="sidebar-nav-icon">
                <SlidersHorizontal size={15.5} strokeWidth={1.7} />
              </span>
              <span>Powertools</span>
            </span>
            {powertoolsHasUpdate && (
              <span className="pt-mini-update-dot" title="Powertools update available" />
            )}
          </button>
        )}

        <button
          ref={moreBtnRef}
          className={`sidebar-nav-item ${moreMenuPos || isOverflowActive ? "active" : ""}`}
          onClick={() => {
            if (moreMenuPos) {
              setMoreMenuPos(null);
              return;
            }
            const rect = moreBtnRef.current?.getBoundingClientRect();
            if (rect) {
              setMoreMenuPos({
                left: rect.right + 10,
                top: Math.min(window.innerHeight - 260, Math.max(52, rect.top - 6)),
              });
            }
          }}
        >
          <span className="sidebar-nav-left">
            <span className="sidebar-nav-icon">
              <CodexMoreIcon size={16} />
            </span>
            <span>{t("更多")}</span>
          </span>
        </button>

        {/* Codex-style Customize Sidebar floating card (Screenshot 2) */}
        {customizeOpen && (
          <div ref={customizeCardRef} className="customize-sidebar-card">
            <div className="customize-sidebar-header">
              <span className="customize-sidebar-title">{t("自定义侧边栏")}</span>
              <button
                className="customize-sidebar-done"
                onClick={() => setCustomizeOpen(false)}
              >
                {t("完成")}
              </button>
            </div>
            <div className="customize-sidebar-list">
              {normalizedOrder.map((id) => {
                const item = navCatalog[id];
                const checked = visibleSet.has(id);
                const isDragging = draggedTab === id;
                const isOver = dragOverTab === id && draggedTab !== id;
                return (
                  <div
                    key={id}
                    draggable
                    className={`customize-sidebar-row ${isDragging ? "dragging" : ""} ${isOver ? "drag-over" : ""}`}
                    onDragStart={(e) => {
                      setDraggedTab(id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverTab !== id) setDragOverTab(id);
                    }}
                    onDragLeave={() => {
                      if (dragOverTab === id) setDragOverTab(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const src = (e.dataTransfer.getData("text/plain") as CustomizableNavTab) || draggedTab;
                      if (src) reorderCustomizeItem(src, id);
                      setDraggedTab(null);
                      setDragOverTab(null);
                    }}
                    onDragEnd={() => {
                      setDraggedTab(null);
                      setDragOverTab(null);
                    }}
                  >
                    <button
                      type="button"
                      className="customize-sidebar-toggle"
                      onClick={() => toggleCustomizeItem(id)}
                    >
                      <span className={`customize-circle-check ${checked ? "checked" : ""}`}>
                        {checked && <Check size={11} strokeWidth={2.7} color="#ffffff" />}
                      </span>
                      <span className="customize-item-icon">{item.icon}</span>
                      <span className="customize-item-label">{item.label}</span>
                    </button>
                    <span className="customize-drag-handle" title="拖动排序">
                      <CodexGripIcon size={14} />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Codex-style "More" floating popover card anchored right of sidebar (Screenshot 1) */}
      {moreMenuPos &&
        ReactDOM.createPortal(
          <div
            ref={morePopRef}
            className="more-nav-popover"
            style={{ left: `${moreMenuPos.left}px`, top: `${moreMenuPos.top}px` }}
          >
            {overflowNavItems.map((item) => (
              <button
                key={item.id}
                className={`more-nav-item ${activeNav === item.id ? "active" : ""}`}
                onClick={() => {
                  setMoreMenuPos(null);
                  onSelectNav(item.id);
                }}
              >
                <span className="more-nav-item-icon">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
            {overflowNavItems.length > 0 && <div className="more-nav-divider" />}
            <button
              className="more-nav-item"
              onClick={() => {
                setMoreMenuPos(null);
                setCustomizeOpen(true);
              }}
            >
              <span className="more-nav-item-icon">
                <CodexCustomizeIcon size={16} />
              </span>
              <span>{t("自定义边栏")}</span>
            </button>
          </div>,
          document.body
        )}

      {/* Scrollable Projects + Recent (Screenshots 5, 6, 7) */}
      <div className="sidebar-scroll">
        {pinnedThreads.length > 0 && (
          <div>
            <div className="sidebar-section-header">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Pin size={11} />
                {t("置顶")}
              </span>
            </div>
            <div className="thread-list" style={{ paddingLeft: 0 }}>
              {pinnedThreads.map((t) => renderThreadRow(t, "pin"))}
            </div>
          </div>
        )}

        <div className="sidebar-section-header">
          <button
            style={{
              border: "none",
              background: "transparent",
              padding: 0,
              color: "inherit",
              font: "inherit",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              cursor: "pointer",
            }}
            onClick={() => setProjectsSectionOpen((v) => !v)}
          >
            <span>{t("项目")}</span>
            {projectsSectionOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
          <button
            className="icon-btn"
            style={{ width: 26, height: 26 }}
            onClick={onAddProject}
            title={t("添加项目目录")}
          >
            <FolderPlus size={16} strokeWidth={1.65} />
          </button>
        </div>

        {projectsSectionOpen &&
          sortedProjects.map((proj) => {
            const cleanProj = normPath(proj);
            const projThreads = visibleThreads.filter(
              (t) => normPath(t.projectRoot) === cleanProj || normPath(t.cwd) === cleanProj
            );
            const expanded = isExpanded(proj);
            const hasUnread = projThreads.some((t) => t.unread);
            const isFocused = focusedProject === proj;

            return (
              <div key={proj} className="project-group">
                <div
                  className={`project-row ${isFocused ? "focused" : ""}`}
                  onClick={() => {
                    setFocusedProject(proj);
                    onSelectProject(proj);
                    toggleProject(proj);
                  }}
                  title={proj}
                >
                  <div className="project-row-left">
                    <Folder size={16.5} strokeWidth={1.65} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        color: projThreads.length === 0 && !isFocused ? "var(--text-secondary)" : "var(--text-primary)",
                      }}
                    >
                      {baseName(proj)}
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <div className="project-row-actions">
                      <button
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          setProjectMenu({
                            proj,
                            left: Math.min(window.innerWidth - 280, rect.right + 8),
                            top: Math.min(window.innerHeight - 200, Math.max(48, rect.top - 12)),
                          });
                        }}
                        title="项目详情与操作"
                      >
                        <MoreHorizontal size={16.5} strokeWidth={1.75} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onNewThread(proj);
                        }}
                        title={`在 ${baseName(proj)} 中新建聊天`}
                      >
                        <SquarePen size={16} strokeWidth={1.65} />
                      </button>
                    </div>
                    {hasUnread && <span className="unread-dot" />}
                  </div>
                </div>

                {expanded && (
                  <div className="thread-list">
                    {projThreads.length === 0 ? (
                      <div className="thread-empty-hint">{t("暂无聊天")}</div>
                    ) : (
                      projThreads.map((tItem) => renderThreadRow(tItem, `proj-${cleanProj}`))
                    )}
                  </div>
                )}
              </div>
            );
          })}

        {/* Screenshot 5: 最近 section below 项目 */}
        {recentThreads.length > 0 && (
          <div>
            <div className="sidebar-section-header" style={{ paddingTop: 16 }}>
              <span>{t("最近")}</span>
            </div>
            <div className="thread-list" style={{ paddingLeft: 0 }}>
              {recentThreads.map((tItem) => renderThreadRow(tItem, "recent"))}
            </div>
          </div>
        )}
      </div>
        </>
      )}

      {/* Image 6: Floating Thread Hover Preview Card */}
      {hoverPreview &&
        !threadCtxMenu &&
        ReactDOM.createPortal(
          <div
            className="thread-hover-preview-card"
            style={{ left: `${hoverPreview.left}px`, top: `${hoverPreview.top}px` }}
          >
            <div className="thread-hover-preview-head">
              <span className="thread-hover-preview-title">{hoverPreview.thread.title}</span>
              <span className="thread-hover-preview-time">
                {formatRelativeTimeAgo(hoverPreview.thread.updatedAt, t)}
              </span>
            </div>
            <div className="thread-hover-preview-body">
              {threadPreviews[hoverPreview.thread.sessionId] ||
                (hoverPreview.thread.numMessages
                  ? t("{n} 条消息 · {path}", {
                      n: hoverPreview.thread.numMessages,
                      path: shortenHome(hoverPreview.thread.cwd),
                    })
                  : shortenHome(hoverPreview.thread.cwd))}
            </div>
            <div className="thread-hover-preview-meta">
              <div className="thread-hover-preview-meta-row">
                <Folder size={13.5} strokeWidth={1.65} />
                <span>{baseName(hoverPreview.thread.projectRoot || hoverPreview.thread.cwd)}</span>
              </div>
              <div className="thread-hover-preview-meta-row">
                {hoverPreview.thread.isWorktree ? (
                  <>
                    <GitBranch size={13.5} strokeWidth={1.65} />
                    <span>{hoverPreview.thread.branch || "Worktree"}</span>
                  </>
                ) : (
                  <>
                    <Laptop size={13.5} strokeWidth={1.65} />
                    <span>{t("本地")}</span>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Image 7: Sidebar Thread Right-Click Context Menu */}
      {threadCtxMenu &&
        ReactDOM.createPortal(
          <div
            ref={threadCtxRef}
            className="thread-context-menu"
            style={{ left: `${threadCtxMenu.left}px`, top: `${threadCtxMenu.top}px` }}
          >
            <button
              className="menu-item"
              onClick={() => {
                onTogglePinThread?.(threadCtxMenu.thread);
                setThreadCtxMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Pin size={15} strokeWidth={1.65} />
                <span>{threadCtxMenu.thread.pinned ? t("取消置顶") : t("置顶")}</span>
              </span>
              <span className="shortcut-hint">P</span>
            </button>

            <button
              className="menu-item"
              onClick={() => {
                setRenamingThread({
                  sessionId: threadCtxMenu.thread.sessionId,
                  draft: threadCtxMenu.thread.title,
                });
                setThreadCtxMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Pencil size={15} strokeWidth={1.65} />
                <span>{t("重命名")}</span>
              </span>
              <span className="shortcut-hint">R</span>
            </button>

            <button
              className="menu-item"
              onClick={() => {
                onShareThread?.(threadCtxMenu.thread);
                setThreadCtxMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Share size={15} strokeWidth={1.65} />
                <span>{t("分享")}</span>
              </span>
            </button>

            <div
              className="thread-ctx-subwrap"
              onMouseEnter={() =>
                setThreadCtxMenu((prev) => (prev ? { ...prev, subMenu: "copy" } : null))
              }
            >
              <button
                className="menu-item"
                onClick={() =>
                  setThreadCtxMenu((prev) =>
                    prev ? { ...prev, subMenu: prev.subMenu === "copy" ? "none" : "copy" } : null
                  )
                }
              >
                <span className="menu-item-left">
                  <Copy size={15} strokeWidth={1.65} />
                  <span>{t("复制")}</span>
                </span>
                <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
              </button>
              {threadCtxMenu.subMenu === "copy" && (
                <div className="thread-ctx-submenu">
                  <button
                    className="menu-item"
                    onClick={() => {
                      onCopyThread?.(threadCtxMenu.thread, "id");
                      setThreadCtxMenu(null);
                    }}
                  >
                    <span>{t("复制线程 ID")}</span>
                  </button>
                  <button
                    className="menu-item"
                    onClick={() => {
                      onCopyThread?.(threadCtxMenu.thread, "cwd");
                      setThreadCtxMenu(null);
                    }}
                  >
                    <span>{t("复制项目路径")}</span>
                  </button>
                  <button
                    className="menu-item"
                    onClick={() => {
                      onCopyThread?.(threadCtxMenu.thread, "markdown");
                      setThreadCtxMenu(null);
                    }}
                  >
                    <span>{t("复制为 Markdown")}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="menu-divider" />

            <button
              className="menu-item"
              onClick={() => {
                onToggleUnreadThread?.(threadCtxMenu.thread);
                setThreadCtxMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Eye size={15} strokeWidth={1.65} />
                <span>{threadCtxMenu.thread.unread ? t("标记为已读") : t("标记为未读")}</span>
              </span>
              <span className="shortcut-hint">U</span>
            </button>

            <div
              className="thread-ctx-subwrap"
              onMouseEnter={() =>
                setThreadCtxMenu((prev) => (prev ? { ...prev, subMenu: "project" } : null))
              }
            >
              <button
                className="menu-item"
                onClick={() =>
                  setThreadCtxMenu((prev) =>
                    prev ? { ...prev, subMenu: prev.subMenu === "project" ? "none" : "project" } : null
                  )
                }
              >
                <span className="menu-item-left">
                  <FolderInput size={15} strokeWidth={1.65} />
                  <span>{t("移至项目")}</span>
                </span>
                <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
              </button>
              {threadCtxMenu.subMenu === "project" && (
                <div className="thread-ctx-submenu">
                  {projects.map((p) => {
                    const isCur = normPath(threadCtxMenu.thread.projectRoot) === normPath(p);
                    return (
                      <button
                        key={p}
                        className="menu-item"
                        onClick={() => {
                          onMoveThreadToProject?.(threadCtxMenu.thread, p);
                          setThreadCtxMenu(null);
                        }}
                      >
                        <span className="menu-item-left" style={{ overflow: "hidden" }}>
                          <Folder size={13.5} style={{ flexShrink: 0 }} />
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                            {baseName(p)}
                          </span>
                        </span>
                        {isCur && <Check size={13.5} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div
              className="thread-ctx-subwrap"
              onMouseEnter={() =>
                setThreadCtxMenu((prev) => (prev ? { ...prev, subMenu: "section" } : null))
              }
            >
              <button
                className="menu-item"
                onClick={() =>
                  setThreadCtxMenu((prev) =>
                    prev ? { ...prev, subMenu: prev.subMenu === "section" ? "none" : "section" } : null
                  )
                }
              >
                <span className="menu-item-left">
                  <ListFilter size={15} strokeWidth={1.65} />
                  <span>{t("移至分区")}</span>
                </span>
                <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
              </button>
              {threadCtxMenu.subMenu === "section" && (
                <div className="thread-ctx-submenu" style={{ width: 204 }}>
                  {sections.map((sec) => (
                    <button
                      key={sec}
                      className="menu-item"
                      onClick={() => {
                        onMoveThreadToSection?.(threadCtxMenu.thread, sec);
                        setThreadCtxMenu(null);
                      }}
                    >
                      <span className="menu-item-left">
                        <List size={13.5} />
                        <span>{sec}</span>
                      </span>
                      {threadCtxMenu.thread.section === sec && <Check size={13.5} />}
                    </button>
                  ))}
                  {sections.length > 0 && <div className="menu-divider" />}
                  <div style={{ padding: "4px 6px", display: "flex", gap: 4 }}>
                    <input
                      className="text-input"
                      style={{ flex: 1, padding: "4px 8px", fontSize: 12 }}
                      placeholder={t("新建分区名称...")}
                      value={newSectionDraft}
                      onChange={(e) => setNewSectionDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && newSectionDraft.trim()) {
                          onMoveThreadToSection?.(threadCtxMenu.thread, newSectionDraft.trim());
                          setNewSectionDraft("");
                          setThreadCtxMenu(null);
                        }
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="menu-divider" />

            <button
              className="menu-item"
              onClick={() => {
                onForkThread?.(threadCtxMenu.thread);
                setThreadCtxMenu(null);
              }}
            >
              <span className="menu-item-left">
                <GitFork size={15} strokeWidth={1.65} />
                <span>{t("分叉")}</span>
              </span>
            </button>

            <button
              className="menu-item"
              onClick={() => {
                onOpenThreadNewWindow?.(threadCtxMenu.thread);
                setThreadCtxMenu(null);
              }}
            >
              <span className="menu-item-left">
                <AppWindow size={15} strokeWidth={1.65} />
                <span>{t("在新窗口中打开")}</span>
              </span>
              <span className="shortcut-hint">W</span>
            </button>

            <div className="menu-divider" />

            <button
              className="menu-item"
              onClick={() => {
                onArchiveThread?.(threadCtxMenu.thread);
                setThreadCtxMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Archive size={15} strokeWidth={1.65} />
                <span>{t("归档")}</span>
              </span>
              <span className="shortcut-hint">A</span>
            </button>

            <button
              className="menu-item danger"
              onClick={() => {
                onDeleteThread?.(threadCtxMenu.thread);
                setThreadCtxMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Trash2 size={15} strokeWidth={1.65} />
                <span>{t("删除")}</span>
              </span>
            </button>
          </div>,
          document.body
        )}

      {/* Image 4: Codex-Exact Project Action Menu (置顶项目 / 本地项目设置 / 移至分区 / 在 Finder 中显示 / 归档聊天 / 删除聊天 / 移除项目) */}
      {projectMenu &&
        ReactDOM.createPortal(
          <div
            ref={projectPopRef}
            className="project-action-menu"
            style={{ left: `${projectMenu.left}px`, top: `${projectMenu.top}px` }}
          >
            <button
              className="menu-item"
              onClick={() => {
                onTogglePinProject(projectMenu.proj);
                setProjectMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Pin size={15} strokeWidth={1.65} />
                <span>
                  {pinnedProjects.includes(projectMenu.proj) ? t("取消置顶项目") : t("置顶项目")}
                </span>
              </span>
              <span className="shortcut-hint">P</span>
            </button>

            <button
              className="menu-item"
              onClick={() => {
                onSelectProject(projectMenu.proj);
                setProjectMenu(null);
                onOpenSettings("git");
              }}
            >
              <span className="menu-item-left">
                <Settings size={15} strokeWidth={1.65} />
                <span>{t("本地项目设置")}</span>
              </span>
              <span className="shortcut-hint">E</span>
            </button>

            <div className="menu-divider" />

            <div
              className="thread-ctx-subwrap"
              onMouseEnter={() =>
                setProjectMenu((prev) => (prev ? { ...prev, subMenu: "section" } : null))
              }
            >
              <button
                className="menu-item"
                onClick={() =>
                  setProjectMenu((prev) =>
                    prev
                      ? { ...prev, subMenu: prev.subMenu === "section" ? "none" : "section" }
                      : null
                  )
                }
              >
                <span className="menu-item-left">
                  <ListFilter size={15} strokeWidth={1.65} />
                  <span>{t("移至分区")}</span>
                </span>
                <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
              </button>
              {projectMenu.subMenu === "section" && (
                <div className="thread-ctx-submenu" style={{ width: 196 }}>
                  {sections.length === 0 ? (
                    <div style={{ padding: "6px 10px", fontSize: 12, color: "var(--text-muted)" }}>
                      {t("暂无分区")}
                    </div>
                  ) : (
                    sections.map((sec) => (
                      <button
                        key={sec}
                        className="menu-item"
                        onClick={() => {
                          for (const th of activeProjectMenuThreads) {
                            onMoveThreadToSection?.(th, sec);
                          }
                          setProjectMenu(null);
                        }}
                      >
                        <span className="menu-item-left">
                          <List size={13.5} />
                          <span>{sec}</span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              className="menu-item"
              onClick={() => {
                window.stark.openInApp(projectMenu.proj, "finder");
                setProjectMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Folder size={15} strokeWidth={1.65} />
                <span>{t(revealInFolderLabel)}</span>
              </span>
              <span className="shortcut-hint">O</span>
            </button>

            <div className="menu-divider" />

            <button
              className="menu-item"
              disabled={activeProjectMenuThreads.length === 0}
              onClick={() => {
                onArchiveProjectThreads?.(projectMenu.proj);
                setProjectMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Archive size={15} strokeWidth={1.65} />
                <span>{t("归档聊天")}</span>
              </span>
              <span className="shortcut-hint">A</span>
            </button>

            <button
              className="menu-item danger"
              disabled={activeProjectMenuThreads.length === 0}
              onClick={() => {
                onDeleteProjectThreads?.(projectMenu.proj);
                setProjectMenu(null);
              }}
            >
              <span className="menu-item-left">
                <Trash2 size={15} strokeWidth={1.65} />
                <span>
                  {t("删除聊天")}
                  {activeProjectMenuThreads.length > 0
                    ? ` (${activeProjectMenuThreads.length})`
                    : ""}
                </span>
              </span>
            </button>

            <div className="menu-divider" />

            <button
              className="menu-item"
              disabled={projects.length <= 1}
              onClick={() => {
                onRemoveProject(projectMenu.proj);
                setProjectMenu(null);
              }}
              title={projects.length <= 1 ? t("至少保留一个项目") : undefined}
            >
              <span className="menu-item-left">
                <X size={15} strokeWidth={1.7} />
                <span>{t("移除项目")}</span>
              </span>
            </button>
          </div>,
          document.body
        )}

      {/* Bottom Account Trigger & Popup (Screenshot 12) */}
      <div className="sidebar-footer" ref={footerRef}>
        {accountOpen && (
          <div className="account-popover">
            <button
              className="menu-item"
              style={{ alignItems: "center", padding: "8px 10px" }}
              onClick={() => {
                setAccountOpen(false);
                onOpenProfile();
              }}
            >
              <div className="menu-item-left">
                <ProfileAvatar
                  shape={profile.avatarShape}
                  avatarDataUrl={profile.avatarDataUrl}
                  logoSeries={logoSeries}
                  size={28}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5, lineHeight: 1.25 }}>
                    {profile.displayName || "S.T.A.R.K."}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    @{profile.username || "doraemons_pocket"}
                  </div>
                </div>
              </div>
              <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
            </button>

            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setAccountOpen(false);
                if (authInfo?.hasAccount || authBusy || !backendStatus?.running || authInfo?.error) onOpenSettings("account");
                else onLogin();
              }}
              style={{
                padding: "2px 10px 8px",
                fontSize: 12.5,
                color: "var(--text-muted)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              Grok Build · {authBusy === "login" ? t("等待浏览器授权") : !backendStatus?.running ? t("引擎离线")
                : authInfo?.error ? t("查看账号状态")
                : authInfo?.hasAccount ? (authInfo.email || authInfo.firstName || t("已登录 xAI 账号"))
                : t("登录 xAI 账号")}
            </button>

            <div className="menu-divider" />

            <button
              className="menu-item"
              onClick={() => {
                setAccountOpen(false);
                onOpenSettings("billing");
              }}
            >
              <span className="menu-item-left">
                <Gauge size={15} />
                <span>{t("剩余用量")}</span>
              </span>
              <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
            </button>

            <button
              className="menu-item"
              onClick={() => {
                setAccountOpen(false);
                onOpenCompanion();
              }}
            >
              <span className="menu-item-left">
                <CompanionEggIcon hatched={miniCompanionOpen} size={16} />
                <span>{miniCompanionOpen ? t("隐藏智能伙伴") : t("显示智能伙伴")}</span>
              </span>
              <span className="shortcut-hint">⌥Space</span>
            </button>

            <button
              className="menu-item"
              onClick={() => {
                setAccountOpen(false);
                onOpenSettings("personalization");
              }}
            >
              <span className="menu-item-left">
                <Sparkles size={15} />
                <span>{t("个性化")}</span>
              </span>
            </button>

            <button
              className="menu-item"
              onClick={() => {
                setAccountOpen(false);
                onOpenProfile();
              }}
            >
              <span className="menu-item-left">
                <User size={15} />
                <span>{t("个人资料")}</span>
              </span>
            </button>

            <button
              className="menu-item"
              onClick={() => {
                setAccountOpen(false);
                onOpenSettings("general");
              }}
            >
              <span className="menu-item-left">
                <Settings size={15} />
                <span>{t("设置")}</span>
              </span>
              <span className="shortcut-hint">{shortcut("⌘,")}</span>
            </button>

            <div className="menu-divider" />

            <button
              className="menu-item"
              onClick={() => {
                setAccountOpen(false);
                onSelectNav("health");
              }}
            >
              <span className="menu-item-left">
                <HelpCircle size={15} />
                <span>{t("帮助")}</span>
              </span>
              <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
            </button>

            {authInfo?.hasAccount && (
              <button
                className="menu-item"
                disabled={Boolean(authBusy)}
                onClick={() => {
                  setAccountOpen(false);
                  onLogout();
                }}
              >
                <span className="menu-item-left">
                  <LogOut size={15} />
                  <span>{t("退出登录")} · Grok Build</span>
                </span>
              </button>
            )}
          </div>
        )}

        <div className="sidebar-footer-row">
          <button
            className={`account-trigger ${accountOpen || activeNav === "profile" ? "open" : ""}`}
            onClick={() => setAccountOpen((v) => !v)}
            title={companyName}
          >
            <ProfileAvatar
              shape={profile.avatarShape}
              avatarDataUrl={profile.avatarDataUrl}
              logoSeries={logoSeries}
              size={21}
            />
            <span
              style={{
                fontSize: 13.5,
                fontWeight: 500,
                color: "var(--text-secondary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {profile.displayName || "S.T.A.R.K."}
            </span>
          </button>

          {onToggleSkydive && (
            <div className="sidebar-skydive-wrap">
              <button
                type="button"
                className={`sidebar-skydive-btn ${skydiveActive ? "active" : ""}`}
                onClick={onToggleSkydive}
                aria-label={skydiveActive ? t("停止 Freedive") : t("打开 Freedive")}
              >
                {skydiveActive ? (
                  <span className="sidebar-skydive-stop-sq" />
                ) : (
                  <SkydiveLaunchIcon size={24} />
                )}
              </button>
              <span className="sidebar-skydive-tooltip">
                {skydiveActive ? t("停止 Freedive") : t("打开 Freedive")}
              </span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
