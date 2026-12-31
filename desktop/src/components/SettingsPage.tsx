import { revealInFolderLabel, shortcut } from "../desktopShortcuts";
import React, { useEffect, useState } from "react";
import {
  Archive,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  Download,
  FolderGit2,
  Gauge,
  GitBranch,
  GitFork,
  GitPullRequestDraft,
  Globe,
  HardDrive,
  KeyRound,
  Keyboard,
  LogIn,
  LogOut,
  Mic,
  Monitor,
  Moon,
  MousePointer2,
  Plug,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  User,
  Webhook,
} from "lucide-react";
import type {
  AppInfo,
  AuthInfo,
  BackendStatus,
  DesktopState,
  EffectiveTheme,
  GitWorktreeItem,
  LogoSeries,
  LogoVariant,
  ManagedPlugin,
  McpServerItem,
  ModelOption,
  PluginItem,
  SkillItem,
  StorageStats,
  ThemeMode,
  ThreadSummary,
  UserProfile,
} from "../types";
import { EngineUpdateNotice, EngineUpdateSection, type EngineUpdates } from "./EngineUpdates";
import { AppearanceVisualSection } from "./AppearanceVisualSection";
import { SliderSettings } from "./effort/SliderSettings";
import { normalizeSliderSettings } from "./effort/settings";
import { DockIconSection } from "./DockIconSection";
import { WelcomeLogoSection } from "./WelcomeLogoSection";
import { VoiceSettingsSection } from "./VoiceSettingsSection";
import { NotificationSettingsSection } from "./NotificationSettingsSection";
import { CompanionSettingsSection } from "./CompanionSettingsSection";
import { CompanionEggIcon } from "./CompanionSprite";
import { ConfigSettingsSection } from "./ConfigSettingsSection";
import { PersonalizationSettingsSection } from "./PersonalizationSettingsSection";
import { DataControlsSection } from "./DataControlsSection";
import { BrowserSettingsSection } from "./BrowserSettingsSection";
import { DeviceStorageSection } from "./DeviceStorageSection";
import { ImportSettingsSection } from "./ImportSettingsSection";
import { ComputerUseSection } from "./ComputerUseSection";
import { SkydiveSettingsSection } from "./SkydiveSettingsSection";
import { SkydiveNavIcon } from "./SkydiveIcon";
import { HooksSettingsSection } from "./HooksSettingsSection";
import { CodeReviewSettingsSection } from "./CodeReviewSettingsSection";
import { GitSettingsSection } from "./GitSettingsSection";
import { WorktreesSettingsSection } from "./WorktreesSettingsSection";
import { ProfileAvatar } from "./ProfileAvatar";
import { ProvidersSection } from "./ProvidersSection";
import { ConnectionsSettingsSection } from "./ConnectionsSettingsSection";
import { UsageBillingSection } from "./UsageBillingSection";
import { renderPluginGlyph } from "./PluginsMarketplaceView";
import { LanguagePicker } from "./LanguagePicker";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { getLanguageMeta, useI18n } from "../i18n";
import { engineNames, sessionEngine } from "../useChatEngine";
import { EngineLogo } from "./EngineLogo";

function formatBytes(b: number): string {
  if (!b) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = b;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

interface SettingsPageProps {
  initialSection?: string;
  engineUpdates: EngineUpdates;
  onBack: () => void;
  appInfo: AppInfo | null;
  profile: UserProfile;
  onOpenProfile: () => void;
  desktopState: DesktopState;
  effectiveTheme: EffectiveTheme;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onChangeTheme: (t: ThemeMode) => void;
  authInfo: AuthInfo | null;
  backendStatus: BackendStatus | null;
  models: ModelOption[];
  onModelsUpdated: (nextModels: ModelOption[], preferredModelId?: string) => void;
  onSelectModelAndBack: (model: ModelOption) => void;
  plugins: PluginItem[];
  managedPlugins: ManagedPlugin[];
  skills: SkillItem[];
  mcpServers: McpServerItem[];
  onTogglePlugin: (pluginId: string, enabled: boolean) => Promise<void>;
  onOpenPluginsCatalog: () => void;
  archivedThreads: ThreadSummary[];
  worktrees: GitWorktreeItem[];
  activeCwd: string;
  sessionUsage: any;
  onRefreshAuth: () => void;
  authBusy: "login" | "logout" | null;
  authError: string;
  onLogin: () => void;
  onLogout: () => void;
  onRestartBackend: () => void;
  onUnarchiveThread: (sessionId: string) => void;
  onDeleteThread: (sessionId: string) => void;
  onArchiveAllChats: () => Promise<void>;
  onDeleteAllChats: () => Promise<void>;
  onCreateWorktree: (name?: string) => void;
  onRemoveWorktree: (wtPath: string) => void;
  onRefreshWorktrees?: () => Promise<void> | void;
  onAddProject?: () => Promise<void> | void;
  onOpenSshTerminal?: (host: import("../types").SshHostItem) => void;
  onOpenRemoteUrl?: (url: string, title: string) => void;
  onShowToast?: (msg: string) => void;
}

type NavGroup = {
  group: string;
  items: Array<{ id: string; label: string; icon: React.ReactNode }>;
};

export const SettingsPage: React.FC<SettingsPageProps> = ({
  initialSection,
  engineUpdates,
  onBack,
  appInfo,
  profile,
  onOpenProfile,
  desktopState,
  effectiveTheme,
  onUpdateState,
  onChangeTheme,
  authInfo,
  backendStatus,
  models,
  onModelsUpdated,
  onSelectModelAndBack,
  plugins,
  managedPlugins,
  skills,
  mcpServers,
  onTogglePlugin,
  onOpenPluginsCatalog,
  archivedThreads,
  worktrees,
  activeCwd,
  sessionUsage,
  onRefreshAuth,
  authBusy,
  authError,
  onLogin,
  onLogout,
  onRestartBackend,
  onUnarchiveThread,
  onDeleteThread,
  onArchiveAllChats,
  onDeleteAllChats,
  onCreateWorktree,
  onRemoveWorktree,
  onRefreshWorktrees,
  onAddProject,
  onOpenSshTerminal,
  onOpenRemoteUrl,
  onShowToast,
}) => {
  const { t } = useI18n();
  const [section, setSection] = useState(initialSection || "account");
  const [search, setSearch] = useState("");
  const sliderHeading = React.useRef<HTMLDivElement>(null);
  const [sliderOpen, setSliderOpen] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [configPath, setConfigPath] = useState("");
  const [configContent, setConfigContent] = useState("");
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [pluginMgrTab, setPluginMgrTab] = useState<"plugins" | "apps" | "mcp" | "skills">("plugins");
  const [pluginMgrQuery, setPluginMgrQuery] = useState("");
  const activeLogoSeries: LogoSeries = desktopState.logoSeries || "si";
  const [newWtName, setNewWtName] = useState("");
  const [persSubViewActive, setPersSubViewActive] = useState(false);

  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    if (section !== "personalization") setPersSubViewActive(false);
    if (section !== "appearance") setSliderOpen(false);
  }, [section]);

  useEffect(() => {
    if (section === "config" || section === "hooks") {
      window.stark.readGrokConfig().then((r) => {
        setConfigPath(r.path);
        setConfigContent(r.content);
      });
    }
    if (section === "storage" || section === "data") {
      window.stark.getStorageStats().then(setStorageStats);
    }
  }, [section]);

  const companyName =
    appInfo?.companyName ||
    "Shenzhen Doraemon's Pocket Artificial Intelligence Basic Technology Research Co., Ltd.";

  const groups: NavGroup[] = [
    {
      group: t("账户"),
      items: [
        { id: "account", label: t("账户"), icon: <User size={15} /> },
        { id: "safety", label: t("安全与健康"), icon: <ShieldCheck size={15} /> },
        { id: "billing", label: t("使用情况和计费"), icon: <Gauge size={15} /> },
      ],
    },
    {
      group: t("应用"),
      items: [
        { id: "general", label: t("常规"), icon: <Settings size={15} /> },
        { id: "about", label: t("关于与更新"), icon: <RefreshCw size={15} /> },
        { id: "appearance", label: t("外观"), icon: <Sun size={15} /> },
        { id: "notifications", label: t("通知"), icon: <Bell size={15} /> },
        { id: "voice", label: t("语音"), icon: <Mic size={15} /> },
        { id: "config", label: t("配置"), icon: <Sliders size={15} /> },
        { id: "personalization", label: t("个性化"), icon: <Sparkles size={15} /> },
        {
          id: "companion",
          label: t("迷你界面和智能伙伴"),
          icon: <CompanionEggIcon hatched={section === "companion"} size={16} />,
        },
        { id: "shortcuts", label: t("键盘快捷键"), icon: <Keyboard size={15} /> },
      ],
    },
    {
      group: t("数据与隐私"),
      items: [
        { id: "import", label: t("导入"), icon: <Download size={15} /> },
        { id: "archived", label: t("已归档的聊天"), icon: <Archive size={15} /> },
        { id: "storage", label: t("设备存储"), icon: <HardDrive size={15} /> },
        { id: "data", label: t("数据管理"), icon: <Database size={15} /> },
      ],
    },
    {
      group: t("集成"),
      items: [
        { id: "plugins", label: t("插件"), icon: <Puzzle size={15} /> },
        { id: "credentials", label: t("密码与密钥"), icon: <KeyRound size={15} /> },
        { id: "computer-use", label: t("电脑操控"), icon: <MousePointer2 size={15} /> },
        { id: "skydive", label: "Freedive", icon: <SkydiveNavIcon size={15} /> },
        { id: "browser", label: t("浏览器"), icon: <Globe size={15} /> },
        { id: "mcp", label: t("MCP 连接"), icon: <Plug size={15} /> },
      ],
    },
    {
      group: t("编码"),
      items: [
        { id: "hooks", label: t("钩子"), icon: <Webhook size={15} /> },
        { id: "providers", label: t("模型提供商"), icon: <Cpu size={15} /> },
        { id: "connections", label: t("连接"), icon: <Globe size={15} /> },
        { id: "review", label: t("代码审查"), icon: <GitPullRequestDraft size={15} /> },
        { id: "git", label: "Git", icon: <GitBranch size={15} /> },
        { id: "worktrees", label: "Worktrees", icon: <GitFork size={15} /> },
      ],
    },
  ];

  const q = search.trim().toLowerCase();
  const updateMatch = [t("引擎"), "grok-build", "Grok Build", "Codex CLI", "Stark", t("版本")].some(label => label.toLowerCase().includes(q));
  const sliderMatch = !t("外观").toLowerCase().includes(q)
    && [t("滑条设置"), t("推理强度")].some((label) => label.toLowerCase().includes(q));
  const filteredGroups = groups
    .map((g) => ({
      ...g,
      items: q
        ? g.items.filter((i) =>
            i.label.toLowerCase().includes(q) ||
            (i.id === "appearance" && sliderMatch) ||
            (i.id === "about" && updateMatch)
          )
        : g.items,
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="settings-shell">
      {section !== "about" && (
        <EngineUpdateNotice
          updates={engineUpdates}
          onOpen={() => {
            setSearch("");
            setSection("about");
          }}
        />
      )}
      {/* Left Settings Sidebar (Fixed header & search, scrollable categories — Image 3) */}
      <aside className="settings-sidebar">
        <div className="settings-sidebar-top">
          <button className="settings-back-btn" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>{t("返回应用")}</span>
          </button>

          <div className="sidebar-search-box" style={{ margin: 0 }}>
            <Search size={13.5} style={{ color: "var(--text-muted)" }} />
            <input
              className="sidebar-search-input"
              placeholder={t("搜索")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="settings-sidebar-scroll">
          <div className="settings-group-label">{t("个人资料")}</div>
          <button
            className="settings-nav-item"
            onClick={onOpenProfile}
            title="打开个人资料页"
          >
            <span className="menu-item-left">
              <ProfileAvatar
                shape={profile.avatarShape}
                avatarDataUrl={profile.avatarDataUrl}
                logoSeries={activeLogoSeries}
                size={22}
              />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {profile.displayName || "S.T.A.R.K."}
              </span>
            </span>
            <ArrowUpRight size={13.5} style={{ color: "var(--text-muted)" }} />
          </button>

          {filteredGroups.map((g) => (
            <div key={g.group}>
              <div className="settings-group-label">{g.group}</div>
              {g.items.map((item) => (
                <button
                  key={item.id}
                  className={`settings-nav-item ${section === item.id ? "active" : ""}`}
                  onClick={() => {
                    setSection(item.id);
                    if (item.id === "appearance" && sliderMatch) {
                      setSliderOpen(true);
                      requestAnimationFrame(() => sliderHeading.current?.scrollIntoView({ block: "start" }));
                    }
                  }}
                >
                  <span className="menu-item-left">
                    <span style={{ color: "var(--text-secondary)", display: "inline-flex" }}>{item.icon}</span>
                    <span>{item.id === "appearance" && sliderMatch ? t("滑条设置") : item.label}</span>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </aside>

      {/* Right Full-Height Content Canvas */}
      <main
        className={`settings-content ${
          section === "personalization" && persSubViewActive ? "is-subview" : ""
        }`}
      >
        <div className="settings-content-dragbar" aria-hidden="true" />
        <div
          className={`settings-inner ${
            section === "personalization" && persSubViewActive ? "is-subview" : ""
          }`}
        >
          {/* 账户 (Screenshot 13 exact clean row layout, 100% REAL auth data) */}
          {section === "account" && (
            <>
              <h1 className="settings-page-title">{t("账户")}</h1>
              <p className="settings-page-subtitle">
                {t("这里登录 xAI 账号。DeepSeek 等第三方模型可独立使用。")}{" "}
                <button className="btn-secondary" onClick={() => setSection("providers")}>{t("模型提供商")}</button>
              </p>

              <div className="settings-subhead">{t("详细信息")}</div>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("姓名")}</div>
                  <div className="settings-row-desc">{t("当前登录凭证关联的名称")}</div>
                </div>
                <div style={{ color: "var(--text-secondary)" }}>
                  {authInfo?.firstName
                    ? `${authInfo.firstName}${authInfo.lastName ? ` ${authInfo.lastName}` : ""}`
                    : "—"}
                </div>
              </div>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("电子邮箱")}</div>
                  <div className="settings-row-desc">{t("当前后端会话凭证对应的邮箱地址")}</div>
                </div>
                <div style={{ color: "var(--text-secondary)" }}>{authInfo?.email || "—"}</div>
              </div>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("认证方式")}</div>
                  <div className="settings-row-desc">{t("由本地 Agent 引擎实时返回")}</div>
                </div>
                <div style={{ color: "var(--text-secondary)" }}>{authInfo?.methodId || t("未认证")}</div>
              </div>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("产品与开发商")}</div>
                  <div className="settings-row-desc">{companyName}</div>
                </div>
                <div style={{ fontWeight: 600 }}>S.T.A.R.K.</div>
              </div>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("登录与退出")}</div>
                  <div className="settings-row-desc" role="status">
                    {authBusy === "login" ? t("请在默认浏览器完成授权，成功后自动刷新。")
                      : authInfo?.hasAccount ? t("已登录 xAI 账号") : t("登录 xAI 账号")}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn-secondary" disabled={Boolean(authBusy)} onClick={onRefreshAuth}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <RefreshCw size={13} />
                      {t("刷新")}
                    </span>
                  </button>
                  {authBusy === "login" ? (
                    <button className="btn-secondary" onClick={() => void window.stark.authCancel()}>{t("取消登录")}</button>
                  ) : !authInfo?.hasAccount ? (
                    <button className="btn-primary" onClick={onLogin}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <LogIn size={13} />
                        {t("浏览器登录")}
                      </span>
                    </button>
                  ) : (
                    <button
                      className="btn-danger-soft"
                      disabled={Boolean(authBusy)}
                      onClick={onLogout}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <LogOut size={13} />
                        {t("退出登录")}
                      </span>
                    </button>
                  )}
                </div>
              </div>
              {(authError || authInfo?.error) && (
                <div role="alert" className="settings-row-desc">{t(authError || "无法读取账号状态，请重试。")}</div>
              )}
            </>
          )}

          {section === "about" && (
            <EngineUpdateSection
              updates={engineUpdates}
              desktopVersion={appInfo?.version}
              companyName={companyName}
              theme={effectiveTheme}
              logoSeries={activeLogoSeries}
              logoVariant={desktopState.logoVariant}
            />
          )}

          {/* 外观 */}
          {section === "appearance" && (
            <>
              <h1 className="settings-page-title">{t("外观")}</h1>
              <p className="settings-page-subtitle">{t("选择应用中显示的颜色、字体与图标")}</p>

              <AppearanceVisualSection
                desktopState={desktopState}
                effectiveTheme={effectiveTheme}
                onUpdateState={onUpdateState}
                onChangeTheme={onChangeTheme}
              />

              <div className="appearance-adv-header slider-settings-header" ref={sliderHeading}>
                <button
                  type="button"
                  className="appearance-adv-toggle"
                  aria-expanded={sliderOpen}
                  onClick={() => setSliderOpen((open) => !open)}
                >
                  <span>{t("滑条设置")}</span>
                  {sliderOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
              </div>
              {sliderOpen && (
                <SliderSettings
                  settings={normalizeSliderSettings(desktopState.effortSlider)}
                  onChange={(effortSlider) => onUpdateState({ effortSlider })}
                />
              )}

              <DockIconSection desktopState={desktopState} onUpdateState={onUpdateState} />

              <WelcomeLogoSection
                desktopState={desktopState}
                effectiveTheme={effectiveTheme}
                onUpdateState={onUpdateState}
              />
            </>
          )}

          {/* 使用情况和计费 (cc-switch 多供应商自动额度 + 用量统计, Image 6 1:1) */}
          {section === "billing" && (
            <UsageBillingSection
              sessionUsage={sessionUsage}
              onJumpToProviders={() => setSection("providers")}
            />
          )}

          {/* 语音 (Codex 1:1 语音聊天、听写、权限、录音与词典) */}
          {section === "voice" && (
            <VoiceSettingsSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
            />
          )}

          {/* 通知 (Codex 1:1 桌面通知、轮次完成/权限/问题/F.R.I.D.A.Y 与提示音) */}
          {section === "notifications" && (
            <NotificationSettingsSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
            />
          )}

          {/* 迷你界面和智能伙伴 (Codex 1:1 + 开源 Codex Pet v1/v2) */}
          {section === "companion" && (
            <CompanionSettingsSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
              onShowToast={onShowToast}
            />
          )}

          {/* 浏览器 (Codex 1:1 Browser Use 偏好与权限设置) */}
          {section === "browser" && (
            <BrowserSettingsSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
              onShowToast={onShowToast}
            />
          )}

          {/* 配置 (Codex 1:1 本地 + 云端配置) */}
          {section === "config" && (
            <ConfigSettingsSection
              desktopState={desktopState}
              activeCwd={activeCwd}
              appInfo={appInfo}
              onUpdateState={onUpdateState}
              onShowToast={onShowToast}
            />
          )}

          {/* 常规 */}
          {section === "general" && (
            <>
              <h1 className="settings-page-title">{t("常规")}</h1>
              <p className="settings-page-subtitle">{t("应用行为、语言与默认审批策略")}</p>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("应用语言")}</div>
                  <div className="settings-row-desc">{t("选择菜单和控件的显示语言")}</div>
                </div>
                <LanguagePicker
                  value={desktopState.appLanguage || "auto"}
                  includeAuto
                  onChange={(code) => {
                    const meta = getLanguageMeta(code === "auto" ? "zh-CN" : code);
                    onUpdateState({
                      appLanguage: code,
                      voiceLang: code === "auto" ? desktopState.voiceLang : meta.speechLang,
                    });
                  }}
                />
              </div>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("后续消息处理方式")}</div>
                  <div className="settings-row-desc">
                    {shortcut(t("在 S.T.A.R.K. / J.A.R.V.I.S. 运行时将后续消息加入队列，或引导当前运行。按 ⌘↵ 可对单条消息执行相反操作"))}
                  </div>
                </div>
                <PillSegmentedControl
                  value={desktopState.followUpMode || "queue"}
                  onChange={(mode) => onUpdateState({ followUpMode: mode })}
                  options={[
                    { value: "queue", label: t("排队") },
                    { value: "steer", label: t("引导") },
                  ]}
                />
              </div>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("默认操作审批策略")}</div>
                  <div className="settings-row-desc">{t("新聊天默认使用的文件与网络访问权限")}</div>
                </div>
                <select
                  className="pill-select"
                  value={desktopState.approvalMode}
                  onChange={(e) => onUpdateState({ approvalMode: e.target.value as any })}
                >
                  <option value="ask">{t("请求批准")}</option>
                  <option value="auto">{t("帮我批准")}</option>
                  <option value="full">{t("完全访问权限")}</option>
                </select>
              </div>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("默认工作区模式")}</div>
                  <div className="settings-row-desc">{t("选择直接在本地目录还是隔离 Git Worktree 中运行新任务")}</div>
                </div>
                <select
                  className="pill-select"
                  value={desktopState.execMode}
                  onChange={(e) => onUpdateState({ execMode: e.target.value as any })}
                >
                  <option value="local">{t("本地项目目录")}</option>
                  <option value="worktree">{t("独立 Git Worktree")}</option>
                </select>
              </div>

              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("语音识别语言")}</div>
                  <div className="settings-row-desc">{t("用于输入框麦克风语音转写")}</div>
                </div>
                <LanguagePicker
                  value={
                    (desktopState.voiceLang || "zh-CN").startsWith("zh-TW")
                      ? "zh-TW"
                      : (desktopState.voiceLang || "zh-CN").startsWith("zh-HK")
                        ? "zh-HK"
                        : (desktopState.voiceLang || "zh-CN").startsWith("zh")
                          ? "zh-CN"
                          : (desktopState.voiceLang || "en-US").split("-")[0]
                  }
                  includeAuto={false}
                  onChange={(code) => {
                    const meta = getLanguageMeta(code);
                    onUpdateState({ voiceLang: meta.speechLang });
                  }}
                />
              </div>
            </>
          )}

          {/* 个性化 (Codex 1:1 完整 UI 与功能) */}
          {section === "personalization" && (
            <PersonalizationSettingsSection
              desktopState={desktopState}
              activeCwd={activeCwd}
              onUpdateState={onUpdateState}
              onSubViewChange={setPersSubViewActive}
              onShowToast={onShowToast}
            />
          )}

          {/* 钩子 (Codex 1:1 生命周期钩子管理) */}
          {section === "hooks" && <HooksSettingsSection onShowToast={onShowToast} />}

          {/* 导入 (Codex 1:1 从其他 AI 应用导入) */}
          {section === "import" && (
            <ImportSettingsSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
              onShowToast={onShowToast}
            />
          )}

          {/* 电脑操控 (Codex 1:1 应用程序控制权限) */}
          {section === "computer-use" && (
            <ComputerUseSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
              onShowToast={onShowToast}
            />
          )}

          {/* Skydive (Codex 1:1 + walidboulanouar/freefall 自动更新引擎) */}
          {section === "skydive" && (
            <SkydiveSettingsSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
              onShowToast={onShowToast}
            />
          )}

          {/* 键盘快捷键 */}
          {section === "shortcuts" && (
            <>
              <h1 className="settings-page-title">{t("键盘快捷键")}</h1>
              <p className="settings-page-subtitle">{t("S.T.A.R.K. Desktop 全局快捷键")}</p>
              {[
                [t("新聊天"), "⌘N"],
                [t("快速切换聊天、团队成员和群聊"), "⌘K"],
                [t("新建窗口"), "⇧⌘N"],
                [t("隐藏侧边栏 (⌘B)").replace(/\s*\(⌘B\)/, ""), "⌘B"],
                [t("设置"), "⌘,"],
                [t("文件和文件夹"), "⌘U"],
                [t("显示智能伙伴"), "⌥Space"],
                [t("侧边工作区（终端 / 文件 / 预览）"), "⌘J"],
                [t("摘要（更改与来源）"), "⌘D"],
              ].map(([label, key]) => (
                <div key={label} className="settings-row-line">
                  <div className="settings-row-label">{label}</div>
                  <span className="soft-pill" style={{ fontFamily: '"SF Mono", ui-monospace, monospace' }}>
                    {shortcut(key)}
                  </span>
                </div>
              ))}
            </>
          )}

          {/* 已归档的聊天 */}
          {section === "archived" && (
            <>
              <h1 className="settings-page-title">{t("已归档的聊天")}</h1>
              <p className="settings-page-subtitle">{t("管理从侧边栏隐藏的真实历史会话")}</p>
              {archivedThreads.length === 0 ? (
                <div className="card-box" style={{ color: "var(--text-muted)", fontSize: 13 }}>
                  {t("暂无已归档的聊天。")}
                </div>
              ) : (
                archivedThreads.map((tItem) => (
                  <div key={tItem.sessionId} className="settings-row-line">
                    <div>
                      <div className="settings-row-label">{tItem.title}</div>
                      <div className="settings-row-desc">
                        <EngineLogo engine={sessionEngine(tItem.sessionId)} /> {engineNames[sessionEngine(tItem.sessionId)]} · {tItem.cwd}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button className="btn-secondary" onClick={() => onUnarchiveThread(tItem.sessionId)}>
                        {t("恢复")}
                      </button>
                      <button className="btn-danger-soft" onClick={() => onDeleteThread(tItem.sessionId)}>
                        {sessionEngine(tItem.sessionId) === "codex" ? t("移除") : t("永久删除")}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {/* 数据管理 (Codex 1:1) */}
          {section === "data" && (
            <DataControlsSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
              onOpenArchived={() => setSection("archived")}
              onArchiveAllChats={onArchiveAllChats}
              onDeleteAllChats={onDeleteAllChats}
              onShowToast={onShowToast}
            />
          )}

          {/* 设备存储 (Codex 1:1 彩色占比条与明细) */}
          {section === "storage" && (
            <DeviceStorageSection
              desktopState={desktopState}
              onJumpSection={(sec) => setSection(sec)}
              onDeleteThread={onDeleteThread}
              onShowToast={onShowToast}
            />
          )}

          {/* 密码与密钥 */}
          {section === "credentials" && (
            <>
              <h1 className="settings-page-title">{t("密码与密钥")}</h1>
              <p className="settings-page-subtitle">{t("设置或清除本地 API Key（写入底层 Agent 认证管理）")}</p>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="password"
                  className="text-input"
                  style={{ flex: 1 }}
                  placeholder="API Key..."
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                />
                <button
                  className="btn-primary"
                  disabled={!apiKeyDraft.trim()}
                  onClick={async () => {
                    await window.stark.authSetApiKey(apiKeyDraft.trim());
                    setApiKeyDraft("");
                    onRefreshAuth();
                  }}
                >
                  {t("保存密钥")}
                </button>
              </div>
            </>
          )}

          {/* 插件 / MCP — Codex-style Management View (Screenshot 3) */}
          {(section === "plugins" || section === "mcp") && (() => {
            const activeTab = section === "mcp" ? "mcp" : pluginMgrTab;
            const q = pluginMgrQuery.trim().toLowerCase();
            const nonMcpPlugins = managedPlugins.filter((p) => p.kind !== "mcp");
            const mcpManaged = managedPlugins.filter((p) => p.kind === "mcp");
            const enabledNonMcp = nonMcpPlugins.filter((p) => p.enabled);

            const filteredMgrList =
              activeTab === "mcp"
                ? mcpManaged.filter(
                    (p) =>
                      !q ||
                      p.name.toLowerCase().includes(q) ||
                      p.shortDesc.toLowerCase().includes(q)
                  )
                : activeTab === "apps"
                  ? nonMcpPlugins.filter(
                      (p) =>
                        !q ||
                        p.name.toLowerCase().includes(q) ||
                        p.shortDesc.toLowerCase().includes(q)
                    )
                  : (enabledNonMcp.length > 0 ? enabledNonMcp : nonMcpPlugins).filter(
                      (p) =>
                        !q ||
                        p.name.toLowerCase().includes(q) ||
                        p.shortDesc.toLowerCase().includes(q)
                    );

            const filteredMgrSkills = skills.filter(
              (s) =>
                !q ||
                s.name.toLowerCase().includes(q) ||
                (s.description || "").toLowerCase().includes(q)
            );

            return (
              <>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
                  <div>
                    <h1 className="settings-page-title">{section === "mcp" ? t("MCP 连接") : t("插件")}</h1>
                    <p className="settings-page-subtitle">{t("管理插件、技能和 MCP")}</p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button className="btn-secondary" onClick={onOpenPluginsCatalog}>
                      {t("浏览目录")}
                    </button>
                  </div>
                </div>

                {section === "plugins" && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 18, flexWrap: "wrap" }}>
                    <PillSegmentedControl
                      size="sm"
                      value={activeTab}
                      onChange={setPluginMgrTab}
                      options={[
                        {
                          value: "plugins",
                          label: (
                            <span>
                              {t("插件")} <span style={{ color: "var(--text-muted)", marginLeft: 3 }}>{enabledNonMcp.length}</span>
                            </span>
                          ),
                        },
                        {
                          value: "apps",
                          label: (
                            <span>
                              {t("应用")} <span style={{ color: "var(--text-muted)", marginLeft: 3 }}>{nonMcpPlugins.length}</span>
                            </span>
                          ),
                        },
                        {
                          value: "mcp",
                          label: (
                            <span>
                              MCP <span style={{ color: "var(--text-muted)", marginLeft: 3 }}>{mcpManaged.length}</span>
                            </span>
                          ),
                        },
                        {
                          value: "skills",
                          label: (
                            <span>
                              {t("技能")} <span style={{ color: "var(--text-muted)", marginLeft: 3 }}>{skills.length}</span>
                            </span>
                          ),
                        },
                      ]}
                    />

                    <div className="plugins-search-pill" style={{ width: 200 }}>
                      <Search size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                      <input
                        className="plugins-search-input"
                        placeholder={t("搜索插件")}
                        value={pluginMgrQuery}
                        onChange={(e) => setPluginMgrQuery(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {activeTab === "skills" ? (
                  filteredMgrSkills.length === 0 ? (
                    <div className="card-box" style={{ color: "var(--text-muted)", fontSize: 13 }}>
                      未发现技能文件。
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      {filteredMgrSkills.map((sk) => (
                        <div key={sk.name} className="settings-row-line">
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <div
                              className="plugin-icon-tile"
                              style={{ background: "rgba(37, 99, 235, 0.1)", color: "#2563eb", width: 34, height: 34 }}
                            >
                              <Sparkles size={15} />
                            </div>
                            <div>
                              <div className="settings-row-label">{sk.name}</div>
                              <div className="settings-row-desc">{sk.description || sk.path}</div>
                            </div>
                          </div>
                          <span className="soft-pill">已就绪</span>
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {filteredMgrList.map((p) => (
                      <div key={p.id} className="settings-row-line">
                        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                          <div
                            className="plugin-icon-tile"
                            style={{ background: `${p.accent}15`, color: p.accent, width: 36, height: 36 }}
                          >
                            {renderPluginGlyph(p.iconKey, 17)}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div className="settings-row-label">{p.name}</div>
                            <div className="settings-row-desc">{p.shortDesc}</div>
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={p.enabled}
                            className={`ios-switch ${p.enabled ? "on" : ""}`}
                            onClick={() => onTogglePlugin(p.id, !p.enabled)}
                          >
                            <span className="ios-switch-thumb" />
                          </button>
                          <button
                            className="icon-btn"
                            style={{ width: 24, height: 24 }}
                            onClick={onOpenPluginsCatalog}
                            title="前往插件目录配置"
                          >
                            <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {section === "mcp" && mcpServers.length > 0 && (
                  <>
                    <div className="settings-subhead" style={{ marginTop: 22 }}>
                      当前引擎已加载的 MCP 实例 ({mcpServers.length})
                    </div>
                    {mcpServers.map((m) => (
                      <div key={m.name} className="settings-row-line">
                        <div>
                          <div className="settings-row-label">{m.displayName || m.name}</div>
                          <div className="settings-row-desc">{m.url || m.command || m.type}</div>
                        </div>
                        <span className="soft-pill">{m.session?.status || "configured"}</span>
                      </div>
                    ))}
                  </>
                )}
              </>
            );
          })()}

          {/* 模型提供商与网关 (Screenshots 3, 4, 5, 6) */}
          {section === "providers" && (
            <ProvidersSection
              models={models}
              backendStatus={backendStatus}
              onModelsUpdated={onModelsUpdated}
              onSelectModelAndBack={onSelectModelAndBack}
            />
          )}

          {/* 连接 (Codex 1:1 控制这台 Mac / 控制其他设备 / SSH) */}
          {section === "connections" && (
            <ConnectionsSettingsSection
              onOpenSshTerminal={(host) => onOpenSshTerminal?.(host)}
              onOpenRemoteUrl={(url, title) => onOpenRemoteUrl?.(url, title)}
              onShowToast={onShowToast}
            />
          )}

          {/* 代码审查 (Codex 1:1 偏好设置 / 审查智能体 / 代码导航) */}
          {section === "review" && (
            <CodeReviewSettingsSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
              onShowToast={onShowToast}
            />
          )}

          {/* Git (Codex 1:1 Git 交互配置) */}
          {section === "git" && (
            <GitSettingsSection
              desktopState={desktopState}
              onUpdateState={onUpdateState}
            />
          )}

          {/* 安全与健康 */}
          {section === "safety" && (
            <>
              <h1 className="settings-page-title">{t("安全与健康")}</h1>
              <p className="settings-page-subtitle">{t("S.T.A.R.K. 底层 Rust Agent 引擎状态")}</p>
              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("Agent 引擎状态")}</div>
                  <div className="settings-row-desc" style={{ fontFamily: '"SF Mono", ui-monospace, monospace' }}>
                    {backendStatus?.binaryPath}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span className={`status-dot ${backendStatus?.running ? "online" : "offline"}`} />
                  <span>{backendStatus?.running ? t("运行中") : t("已停止")}</span>
                  <button className="btn-secondary" onClick={onRestartBackend}>
                    {t("重启引擎")}
                  </button>
                </div>
              </div>
              <div className="settings-row-line">
                <div className="settings-row-label">{t("引擎版本与更新")}</div>
                <button type="button" className="btn-secondary" onClick={() => setSection("about")}>
                  {t("关于与更新")} <ChevronRight size={14} />
                </button>
              </div>
              <div className="settings-row-line">
                <div>
                  <div className="settings-row-label">{t("当前活动工作目录")}</div>
                  <div className="settings-row-desc" style={{ fontFamily: '"SF Mono", ui-monospace, monospace' }}>
                    {activeCwd}
                  </div>
                </div>
                <button
                  className="btn-secondary"
                  onClick={() => window.stark.openInApp(activeCwd, "finder")}
                >
                  {t(revealInFolderLabel)}
                </button>
              </div>
            </>
          )}

          {/* Worktrees (Codex 1:1 常规 + 环境) */}
          {(section === "worktrees" || section === "env") && (
            <WorktreesSettingsSection
              desktopState={desktopState}
              appInfo={appInfo}
              worktrees={worktrees}
              activeCwd={activeCwd}
              onUpdateState={onUpdateState}
              onRemoveWorktree={onRemoveWorktree}
              onRefreshWorktrees={onRefreshWorktrees}
              onAddProject={onAddProject}
              onShowToast={onShowToast}
            />
          )}
        </div>
      </main>
    </div>
  );
};
