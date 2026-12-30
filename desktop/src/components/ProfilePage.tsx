import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Crop,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Lock,
  Pencil,
  Plus,
  Puzzle,
  Search,
  Share,
  Trash2,
  X,
} from "lucide-react";
import type {
  AuthInfo,
  AvatarShape,
  FeaturedWorkItem,
  LogoSeries,
  McpServerItem,
  PluginItem,
  ProfileStats,
  UserProfile,
} from "../types";
import { ProfileAvatar } from "./ProfileAvatar";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { AvatarCropModal } from "./AvatarCropModal";
import { CodexSidebarToggleIcon } from "./BotCharacter";
import { useI18n } from "../i18n";

interface ProfilePageProps {
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  backLabel?: string;
  onBackToMode?: () => void;
  profile: UserProfile;
  logoSeries?: LogoSeries;
  authInfo: AuthInfo | null;
  companyName: string;
  projects: string[];
  plugins: PluginItem[];
  mcpServers: McpServerItem[];
  onSaveProfile: (next: UserProfile) => Promise<void> | void;
  onNavigatePlugins: () => void;
  onShowToast: (msg: string) => void;
}

const AVATAR_SHAPES: Array<{ id: AvatarShape; label: string }> = [
  { id: "circle", label: "圆形" },
  { id: "cloud", label: "云朵" },
  { id: "squircle", label: "圆角矩形" },
  { id: "oval", label: "椭圆" },
  { id: "scallop", label: "花边徽章" },
];

const MONTHS_ZH = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];

const EFFORT_ZH: Record<string, string> = {
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "超高",
  max: "最高",
};

const USERNAME_RE = /^[a-z0-9._-]{3,20}$/;

function formatCompactTokens(n: number): string {
  if (!n || n <= 0) return "0";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return n.toLocaleString("en-US");
}

function formatDurationZh(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds <= 0) return "0 秒";
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  if (hrs > 0) return `${hrs}小时 ${mins}分`;
  if (mins > 0) return `${mins}分 ${secs} 秒`;
  return `${secs} 秒`;
}

function formatLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function baseName(p: string): string {
  const clean = (p || "").replace(/\/+$/, "");
  const idx = clean.lastIndexOf("/");
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  sidebarCollapsed,
  onExpandSidebar,
  backLabel,
  onBackToMode,
  profile,
  logoSeries = "si",
  authInfo,
  companyName,
  projects,
  plugins,
  mcpServers,
  onSaveProfile,
  onNavigatePlugins,
  onShowToast,
}) => {
  const { t, resolvedLang } = useI18n();
  const [stats, setStats] = useState<ProfileStats>({
    totalTokens: 0,
    peakDailyTokens: 0,
    longestTaskSeconds: 0,
    longestStreakDays: 0,
    currentStreakDays: 0,
    dailyTokens: {},
    fastModePercent: null,
    topReasoningEffort: null,
    discoveredSkillsCount: 0,
    usedSkillsCount: 0,
    topPlugins: [],
    totalSessions: 0,
    totalTurns: 0,
  });

  const [activityTab, setActivityTab] = useState<"daily" | "weekly" | "cumulative">("daily");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  // Edit Drawer & inline editing states (Screenshots 4, 8, 9)
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [editingNameInline, setEditingNameInline] = useState(false);

  // Share Modal (Screenshot 5)
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Edit Username Modal (Screenshot 7)
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [usernameInput, setUsernameInput] = useState(profile.username);

  // Featured Works Editor Modal
  const [worksModalOpen, setWorksModalOpen] = useState(false);
  const [newWorkTitle, setNewWorkTitle] = useState("");
  const [newWorkUrl, setNewWorkUrl] = useState("");
  const [newWorkDesc, setNewWorkDesc] = useState("");

  // Floating tooltip for activity heatmap
  const [hoverTip, setHoverTip] = useState<{ x: number; y: number; text: string } | null>(null);

  // Avatar crop/zoom modal
  const [cropSrc, setCropSrc] = useState<string | null>(null);

  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraft(profile);
    setUsernameInput(profile.username);
  }, [profile]);

  useEffect(() => {
    let alive = true;
    window.stark
      .getProfileStats()
      .then((res) => {
        if (alive && res) setStats(res);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const activeProfile = editDrawerOpen ? draft : profile;

  const openEditMode = () => {
    setDraft(profile);
    setEditDrawerOpen(true);
    setEditingNameInline(false);
  };

  const cancelEditMode = () => {
    setDraft(profile);
    setEditDrawerOpen(false);
    setEditingNameInline(false);
  };

  const commitEditMode = async () => {
    const cleanedName = draft.displayName.trim() || "S.T.A.R.K.";
    const next: UserProfile = { ...draft, displayName: cleanedName };
    await onSaveProfile(next);
    setEditDrawerOpen(false);
    setEditingNameInline(false);
    onShowToast(t("已保存个人资料"));
  };

  const handlePickAvatar = async () => {
    const picked = await window.stark.pickAvatar();
    if (!picked?.dataUrl) return;
    setCropSrc(picked.dataUrl);
  };

  const handleAdjustCurrentAvatar = () => {
    const src = activeProfile.avatarRawDataUrl || activeProfile.avatarDataUrl;
    if (src) setCropSrc(src);
  };

  const handleSaveCroppedAvatar = async (croppedDataUrl: string) => {
    const rawSource = cropSrc || activeProfile.avatarRawDataUrl || croppedDataUrl;
    setCropSrc(null);
    if (editDrawerOpen) {
      setDraft((prev) => ({
        ...prev,
        avatarDataUrl: croppedDataUrl,
        avatarRawDataUrl: rawSource,
      }));
    } else {
      await onSaveProfile({
        ...profile,
        avatarDataUrl: croppedDataUrl,
        avatarRawDataUrl: rawSource,
      });
      onShowToast(t("已更新个人资料照片"));
    }
  };

  const handleResetAvatar = async () => {
    if (editDrawerOpen) {
      setDraft((prev) => ({ ...prev, avatarDataUrl: null, avatarRawDataUrl: null }));
    } else {
      await onSaveProfile({ ...profile, avatarDataUrl: null, avatarRawDataUrl: null });
    }
  };

  const handleSaveUsername = async () => {
    const cleaned = usernameInput.trim().toLowerCase();
    if (!USERNAME_RE.test(cleaned) || cleaned === profile.username) return;
    const next: UserProfile = { ...(editDrawerOpen ? draft : profile), username: cleaned };
    setDraft(next);
    await onSaveProfile(next);
    setUsernameModalOpen(false);
    onShowToast(`用户名已更改为 @${cleaned}`);
  };

  const handleTogglePublic = async () => {
    const nextPublic = !profile.isPublic;
    const next: UserProfile = { ...profile, isPublic: nextPublic };
    setDraft((prev) => ({ ...prev, isPublic: nextPublic }));
    await onSaveProfile(next);
    onShowToast(nextPublic ? "已切换为公开个人资料" : "已切换为私密个人资料");
  };

  const profileShareUrl = `stark.doraemonspocket.ai/u/${activeProfile.username}`;

  const handleCopyProfileUrl = async () => {
    await window.stark.copyText(`https://${profileShareUrl}`);
    setCopiedUrl(true);
    onShowToast(t("已复制个人资料链接"));
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleSocialShare = async (platform: "x" | "linkedin" | "reddit") => {
    const shareText = `${activeProfile.displayName} (@${activeProfile.username}) — S.T.A.R.K. AI 个人资料`;
    const fullUrl = `https://${profileShareUrl}`;
    if (!profile.isPublic) {
      await window.stark.copyText(`${shareText} ${fullUrl}`);
      onShowToast("当前为私密资料，已复制分享文案到剪贴板");
      return;
    }
    const urlMap = {
      x: `https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(fullUrl)}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(fullUrl)}`,
      reddit: `https://www.reddit.com/submit?url=${encodeURIComponent(fullUrl)}&title=${encodeURIComponent(shareText)}`,
    };
    window.stark.openExternal(urlMap[platform]);
  };

  // Build current year 53x7 calendar grid for Token Activity
  const calendarData = useMemo(() => {
    const year = new Date().getFullYear();
    const jan1 = new Date(year, 0, 1);
    const dec31 = new Date(year, 11, 31);
    const startPad = jan1.getDay(); // 0 = Sun ... 6 = Sat
    const dailyMap = stats.dailyTokens || {};

    let maxDay = 0;
    for (const v of Object.values(dailyMap)) {
      if (v > maxDay) maxDay = v;
    }

    const weeks: Array<
      Array<{ date: string | null; label: string; tokens: number; level: number }>
    > = [];
    const weeklyTotals: Array<{ weekIdx: number; label: string; tokens: number }> = [];
    const cumulativePoints: Array<{ date: string; total: number }> = [];

    let cursor = new Date(year, 0, 1 - startPad);
    let runningCum = 0;
    let weekIdx = 0;

    while (cursor <= dec31 || weeks.length < 53) {
      if (weeks.length >= 53) break;
      const col: Array<{ date: string | null; label: string; tokens: number; level: number }> = [];
      let wSum = 0;
      const weekStartLabel = `${cursor.getMonth() + 1}月${cursor.getDate()}日`;

      for (let d = 0; d < 7; d++) {
        const cur = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + d);
        if (cur.getFullYear() !== year) {
          col.push({ date: null, label: "", tokens: 0, level: 0 });
        } else {
          const ymd = formatLocalYmd(cur);
          const tok = Number(dailyMap[ymd] || 0);
          wSum += tok;
          runningCum += tok;
          cumulativePoints.push({ date: ymd, total: runningCum });

          let level = 0;
          if (tok > 0 && maxDay > 0) {
            const ratio = tok / maxDay;
            if (ratio >= 0.75) level = 4;
            else if (ratio >= 0.45) level = 3;
            else if (ratio >= 0.18) level = 2;
            else level = 1;
          }
          col.push({
            date: ymd,
            label: `${cur.getFullYear()}年${cur.getMonth() + 1}月${cur.getDate()}日`,
            tokens: tok,
            level,
          });
        }
      }
      weeks.push(col);
      weeklyTotals.push({ weekIdx, label: `第 ${weekIdx + 1} 周（${weekStartLabel}起）`, tokens: wSum });
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7);
      weekIdx += 1;
    }

    const maxWeek = Math.max(1, ...weeklyTotals.map((w) => w.tokens));
    const maxCum = Math.max(1, runningCum);
    return { weeks, weeklyTotals, cumulativePoints, maxWeek, maxCum };
  }, [stats.dailyTokens]);

  // Combined real plugins / MCP list (zero mock data)
  const realTopPlugins = useMemo(() => {
    const map = new Map<string, { name: string; subtitle: string; count?: number }>();
    for (const p of stats.topPlugins || []) {
      map.set(p.name, { name: p.name, subtitle: `已调用 ${p.count} 次`, count: p.count });
    }
    for (const srv of mcpServers || []) {
      const n = srv.displayName || srv.name;
      if (!map.has(n)) {
        map.set(n, { name: n, subtitle: srv.session?.status || srv.type || "MCP 服务" });
      }
    }
    for (const pl of plugins || []) {
      if (pl.enabled && !map.has(pl.name)) {
        map.set(pl.name, { name: pl.name, subtitle: pl.version ? `v${pl.version}` : "已启用插件" });
      }
    }
    return Array.from(map.values()).slice(0, 6);
  }, [stats.topPlugins, mcpServers, plugins]);

  const usernameValid = USERNAME_RE.test(usernameInput.trim().toLowerCase());
  const usernameChanged = usernameInput.trim().toLowerCase() !== profile.username;

  // Local real search candidates (zero mock users)
  const localUserMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const selfHaystack = `${activeProfile.displayName} ${activeProfile.username} ${authInfo?.email || ""} ${authInfo?.firstName || ""}`.toLowerCase();
    if (selfHaystack.includes(q)) {
      return [
        {
          name: activeProfile.displayName,
          handle: `@${activeProfile.username}`,
          email: authInfo?.email || companyName,
        },
      ];
    }
    return [];
  }, [searchQuery, activeProfile, authInfo, companyName]);

  const handleAddFeaturedWork = async (item?: FeaturedWorkItem) => {
    const work: FeaturedWorkItem = item || {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: newWorkTitle.trim(),
      url: newWorkUrl.trim(),
      description: newWorkDesc.trim() || undefined,
    };
    if (!work.title || !work.url) return;
    const nextWorks = [...(activeProfile.featuredWorks || []), work];
    const next = { ...activeProfile, featuredWorks: nextWorks };
    setDraft(next);
    await onSaveProfile(next);
    setNewWorkTitle("");
    setNewWorkUrl("");
    setNewWorkDesc("");
  };

  const handleRemoveFeaturedWork = async (id: string) => {
    const nextWorks = (activeProfile.featuredWorks || []).filter((w) => w.id !== id);
    const next = { ...activeProfile, featuredWorks: nextWorks };
    setDraft(next);
    await onSaveProfile(next);
  };

  return (
    <div className="profile-shell">
      {/* Top Bar (Screenshots 1, 2, 3, 6) */}
      <header className={`profile-topbar drag-region ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <div className="profile-topbar-left no-drag" ref={searchRef}>
          {sidebarCollapsed && (
            <button
              className="icon-btn sidebar-toggle-btn"
              onClick={onExpandSidebar}
              title="显示侧边栏 (⌘B)"
            >
              <CodexSidebarToggleIcon size={19} />
            </button>
          )}
          {onBackToMode && (
            <button
              type="button"
              className="profile-action-btn"
              onClick={onBackToMode}
              title={t("返回工作模式")}
            >
              <ArrowLeft size={14} />
              <span>{backLabel ? `${t("返回")} ${backLabel}` : t("返回应用")}</span>
            </button>
          )}
          <div className="profile-search-pill">
            <Search size={14} style={{ flexShrink: 0 }} />
            <input
              className="profile-search-input"
              placeholder={t("搜索用户")}
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
            />
            {searchQuery && (
              <button
                className="icon-btn"
                style={{ width: 18, height: 18 }}
                onClick={() => setSearchQuery("")}
                title="清空"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {searchOpen && searchQuery.trim() && (
            <div className="profile-search-pop">
              {localUserMatches.length === 0 ? (
                <div style={{ padding: "12px 10px", fontSize: 12.5, color: "var(--text-muted)", textAlign: "center" }}>
                  {t("未找到匹配的本地用户")}
                </div>
              ) : (
                localUserMatches.map((u) => (
                  <button
                    key={u.handle}
                    className="menu-item"
                    onClick={() => {
                      setSearchOpen(false);
                      setSearchQuery("");
                    }}
                  >
                    <div className="menu-item-left" style={{ gap: 10 }}>
                      <ProfileAvatar
                        shape={activeProfile.avatarShape}
                        avatarDataUrl={activeProfile.avatarDataUrl}
                        logoSeries={logoSeries}
                        size={28}
                      />
                      <div style={{ textAlign: "left", minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{u.name}</div>
                        <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{u.handle}</div>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="profile-topbar-right no-drag">
          <button
            className={`profile-action-btn ${editDrawerOpen ? "active" : ""}`}
            onClick={() => (editDrawerOpen ? cancelEditMode() : openEditMode())}
          >
            <Pencil size={14} />
            <span>{t("编辑")}</span>
          </button>

          <button
            className="profile-action-btn muted"
            onClick={() => setShareOpen(true)}
            title={t("公开个人资料")}
          >
            {activeProfile.isPublic ? <Globe size={14} /> : <Lock size={14} />}
            <span>{activeProfile.isPublic ? t("公开") : t("私有")}</span>
          </button>

          <button
            className={`profile-action-btn ${shareOpen ? "ring-focus" : ""}`}
            onClick={() => setShareOpen(true)}
          >
            <Share size={14} />
            <span>{t("分享")}</span>
          </button>
        </div>
      </header>

      {/* Main Content + Right Slide-In Drawer */}
      <div className="profile-workspace">
        <div className="profile-scroll">
          <div className="profile-inner">
            {/* Hero (Screenshots 1, 3, 8, 9) */}
            <section className="profile-hero">
              <button
                type="button"
                className={`profile-avatar-stage ${editDrawerOpen ? "editable always-hint" : ""}`}
                onClick={() => {
                  if (editDrawerOpen) handlePickAvatar();
                }}
                title={editDrawerOpen ? "点击更换头像照片" : activeProfile.displayName}
              >
                <ProfileAvatar
                  shape={activeProfile.avatarShape}
                  avatarDataUrl={activeProfile.avatarDataUrl}
                  logoSeries={logoSeries}
                  size={96}
                />
                {editDrawerOpen && (
                  <span className="profile-avatar-edit-badge" aria-hidden="true">
                    <Pencil size={13} />
                  </span>
                )}
              </button>

              {editDrawerOpen && editingNameInline ? (
                <input
                  autoFocus
                  className="profile-name-inline-input"
                  value={draft.displayName}
                  maxLength={40}
                  onChange={(e) => setDraft((prev) => ({ ...prev, displayName: e.target.value }))}
                  onBlur={() => setEditingNameInline(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setEditingNameInline(false);
                    if (e.key === "Escape") {
                      setDraft((prev) => ({ ...prev, displayName: profile.displayName }));
                      setEditingNameInline(false);
                    }
                  }}
                />
              ) : (
                <h1
                  className={`profile-display-name ${editDrawerOpen ? "editable" : ""}`}
                  onClick={() => {
                    if (editDrawerOpen) setEditingNameInline(true);
                  }}
                  title={editDrawerOpen ? "点击编辑显示名称" : undefined}
                >
                  {activeProfile.displayName || "S.T.A.R.K."}
                </h1>
              )}

              <button
                type="button"
                className="profile-handle-btn"
                onClick={() => {
                  setUsernameInput(activeProfile.username);
                  setUsernameModalOpen(true);
                }}
                title="点击编辑用户名"
              >
                @{activeProfile.username}
              </button>
            </section>

            {/* 5-Column Stats Strip (Screenshots 1 & 3) */}
            <section
              className="profile-stats-strip"
              style={{ opacity: editDrawerOpen && !activeProfile.visibility.showStats ? 0.52 : 1 }}
            >
              <div className="profile-stat-cell">
                <div className="profile-stat-value">{formatCompactTokens(stats.totalTokens)}</div>
                <div className="profile-stat-label">{t("累计 Token 数")}</div>
              </div>
              <div className="profile-stat-cell">
                <div className="profile-stat-value">{formatCompactTokens(stats.peakDailyTokens)}</div>
                <div className="profile-stat-label">{t("Token 用量峰值")}</div>
              </div>
              <div className="profile-stat-cell">
                <div className="profile-stat-value">{formatDurationZh(stats.longestTaskSeconds)}</div>
                <div className="profile-stat-label">{t("最长任务用时")}</div>
              </div>
              <div className="profile-stat-cell">
                <div className="profile-stat-value">{t("{n} 天", { n: stats.longestStreakDays })}</div>
                <div className="profile-stat-label">{t("最长连续天数")}</div>
              </div>
              <div className="profile-stat-cell">
                <div className="profile-stat-value">{t("{n} 天", { n: stats.currentStreakDays })}</div>
                <div className="profile-stat-label">{t("当前连续天数")}</div>
              </div>
            </section>

            {/* Featured Works / 精选作品 */}
            <section className="profile-section">
              <div className="profile-section-head">
                <div className="profile-section-title">{t("精选作品")}</div>
                {(activeProfile.featuredWorks?.length || 0) > 0 && (
                  <button
                    className="profile-inline-link"
                    style={{ fontSize: 12.5 }}
                    onClick={() => setWorksModalOpen(true)}
                  >
                    {t("编辑展示区")}
                  </button>
                )}
              </div>

              {(activeProfile.featuredWorks?.length || 0) === 0 ? (
                <div className="profile-showcase-empty">
                  <div className="showcase-fan" aria-hidden="true">
                    <div className="showcase-card-ghost left" />
                    <div className="showcase-card-ghost right" />
                    <div className="showcase-card-front">
                      <span className="showcase-card-bar" />
                      <Globe size={21} color="#0ea5e9" strokeWidth={1.8} style={{ marginTop: 6 }} />
                      <span className="showcase-card-www">www</span>
                    </div>
                  </div>
                  <div style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
                    {t("在你的个人资料中展示站点")}
                  </div>
                  <button
                    className="profile-showcase-pill-btn"
                    onClick={() => setWorksModalOpen(true)}
                  >
                    {t("编辑展示区")}
                  </button>
                </div>
              ) : (
                <div className="profile-showcase-grid">
                  {activeProfile.featuredWorks.map((w) => (
                    <button
                      key={w.id}
                      className="profile-work-card"
                      onClick={() => {
                        if (/^https?:\/\//i.test(w.url)) window.stark.openExternal(w.url);
                        else window.stark.openInApp(w.url, "finder");
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <span style={{ fontWeight: 600, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {w.title}
                        </span>
                        <ExternalLink size={13} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {w.url}
                      </div>
                      {w.description && (
                        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                          {w.description}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Token Activity / Token 活动 (Screenshots 1, 2, 3) */}
            <section
              className="profile-section"
              style={{ opacity: editDrawerOpen && !activeProfile.visibility.showActivity ? 0.52 : 1 }}
            >
              <div className="profile-section-head">
                <div className="profile-section-title">
                  <span>{t("Token 活动")}</span>
                  {editDrawerOpen && !activeProfile.visibility.showActivity && (
                    <span className="profile-hidden-pill">{t("分享时隐藏")}</span>
                  )}
                </div>
                <PillSegmentedControl
                  size="sm"
                  value={activityTab}
                  onChange={setActivityTab}
                  options={[
                    { value: "daily", label: t("每天") },
                    { value: "weekly", label: t("每周") },
                    { value: "cumulative", label: t("累计总量") },
                  ]}
                />
              </div>

              <div className="activity-matrix-wrap">
                {activityTab === "daily" && (
                  <div className="activity-dot-grid" onMouseLeave={() => setHoverTip(null)}>
                    {calendarData.weeks.map((week, wIdx) => (
                      <div key={wIdx} className="activity-week-col">
                        {week.map((day, dIdx) => (
                          <div
                            key={`${wIdx}-${dIdx}`}
                            className={`activity-dot ${day.date ? `lvl-${day.level}` : "empty-pad"}`}
                            onMouseEnter={(e) => {
                              if (!day.date) return;
                              const rect = e.currentTarget.getBoundingClientRect();
                              setHoverTip({
                                x: rect.left + rect.width / 2,
                                y: rect.top,
                                text: `${day.label} · ${
                                  day.tokens > 0
                                    ? `${day.tokens.toLocaleString("en-US")} tokens`
                                    : "0 tokens"
                                }`,
                              });
                            }}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                {activityTab === "weekly" && (
                  <div className="activity-weekly-bars" onMouseLeave={() => setHoverTip(null)}>
                    {calendarData.weeklyTotals.map((w) => {
                      const pct = w.tokens > 0 ? Math.max(10, Math.round((w.tokens / calendarData.maxWeek) * 100)) : 5;
                      return (
                        <div
                          key={w.weekIdx}
                          className={`activity-weekly-bar ${w.tokens > 0 ? "has-data" : ""}`}
                          style={{ height: `${pct}%` }}
                          onMouseEnter={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoverTip({
                              x: rect.left + rect.width / 2,
                              y: rect.top,
                              text: `${w.label} · ${w.tokens.toLocaleString("en-US")} tokens`,
                            });
                          }}
                        />
                      );
                    })}
                  </div>
                )}

                {activityTab === "cumulative" && (() => {
                  const pts = calendarData.cumulativePoints;
                  const maxC = calendarData.maxCum;
                  const w = 680;
                  const h = 92;
                  const pathD = pts
                    .map((p, idx) => {
                      const x = (idx / Math.max(1, pts.length - 1)) * w;
                      const y = h - 6 - (p.total / maxC) * (h - 14);
                      return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ");
                  const areaD = `${pathD} L${w},${h} L0,${h} Z`;
                  return (
                    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: 92, display: "block" }}>
                      <defs>
                        <linearGradient id="starkCumGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#2563eb" stopOpacity="0.24" />
                          <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      {stats.totalTokens > 0 ? (
                        <>
                          <path d={areaD} fill="url(#starkCumGrad)" />
                          <path d={pathD} fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" />
                        </>
                      ) : (
                        <line x1="0" y1={h - 6} x2={w} y2={h - 6} stroke="var(--border-subtle)" strokeWidth="2" />
                      )}
                    </svg>
                  );
                })()}

                <div className="activity-months-row">
                  {MONTHS_ZH.map((m, i) => (
                    <span key={m}>
                      {resolvedLang.startsWith("zh")
                        ? m
                        : new Intl.DateTimeFormat(resolvedLang, { month: "short" }).format(
                            new Date(2026, i, 1)
                          )}
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* Top Plugins / 热门插件 (Screenshot 2) */}
            <section
              className="profile-section"
              style={{ opacity: editDrawerOpen && !activeProfile.visibility.showPlugins ? 0.52 : 1 }}
            >
              <div className="profile-section-head">
                <div className="profile-section-title">
                  <span>{t("热门插件")}</span>
                  {editDrawerOpen && !activeProfile.visibility.showPlugins && (
                    <span className="profile-hidden-pill">{t("分享时隐藏")}</span>
                  )}
                </div>
                {realTopPlugins.length > 0 && (
                  <button
                    className="profile-inline-link"
                    style={{ fontSize: 12.5 }}
                    onClick={onNavigatePlugins}
                  >
                    {t("浏览全部")}
                  </button>
                )}
              </div>

              <div className="profile-plugins-card">
                {realTopPlugins.length === 0 ? (
                  <div className="profile-plugins-empty">
                    <Puzzle size={16} strokeWidth={1.7} />
                    <div>
                      {t("尚未使用任何插件 · ")}
                      <button className="profile-inline-link" onClick={onNavigatePlugins}>
                        {t("浏览")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {realTopPlugins.map((pl) => (
                      <div
                        key={pl.name}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          fontSize: 13.5,
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 500 }}>
                          <Puzzle size={14} style={{ color: "var(--text-secondary)" }} />
                          {pl.name}
                        </span>
                        <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{pl.subtitle}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Insights / 洞察 (Screenshot 2) */}
            <section
              className="profile-section"
              style={{ opacity: editDrawerOpen && !activeProfile.visibility.showInsights ? 0.52 : 1 }}
            >
              <div className="profile-section-head">
                <div className="profile-section-title">
                  <span>{t("洞察")}</span>
                  {editDrawerOpen && !activeProfile.visibility.showInsights && (
                    <span className="profile-hidden-pill">{t("分享时隐藏")}</span>
                  )}
                </div>
              </div>

              <div className="profile-insights-list">
                <div className="profile-insight-row">
                  <span className="profile-insight-label">{t("快速模式")}</span>
                  <span className={`profile-insight-val ${stats.fastModePercent === null ? "muted" : ""}`}>
                    {stats.fastModePercent !== null
                      ? t("占运行次数的 {pct}%", { pct: stats.fastModePercent })
                      : t("未使用")}
                  </span>
                </div>
                <div className="profile-insight-row">
                  <span className="profile-insight-label">{t("最常用的推理强度")}</span>
                  <span className={`profile-insight-val ${!stats.topReasoningEffort ? "muted" : ""}`}>
                    {stats.topReasoningEffort
                      ? t(EFFORT_ZH[stats.topReasoningEffort] || stats.topReasoningEffort)
                      : t("未使用")}
                  </span>
                </div>
                <div className="profile-insight-row">
                  <span className="profile-insight-label">{t("已探索技能数")}</span>
                  <span className="profile-insight-val">{stats.discoveredSkillsCount}</span>
                </div>
                <div className="profile-insight-row">
                  <span className="profile-insight-label">{t("使用的技能总数")}</span>
                  <span className="profile-insight-val">{stats.usedSkillsCount}</span>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* Right Edit Profile Drawer */}
        {editDrawerOpen && (
          <aside className="profile-edit-drawer">
            <div className="profile-edit-header">
              <span className="profile-edit-title">{t("编辑个人资料")}</span>
              <div className="profile-edit-actions">
                <button className="profile-cancel-text-btn" onClick={cancelEditMode}>
                  {t("取消")}
                </button>
                <button className="profile-save-pill-btn" onClick={commitEditMode}>
                  {t("保存")}
                </button>
              </div>
            </div>

            <div className="profile-drawer-group">
              <div className="profile-drawer-group-title">
                <span>{t("照片")}</span>
                {draft.avatarDataUrl && (
                  <button
                    className="profile-inline-link"
                    style={{ fontSize: 12, fontWeight: 450, color: "var(--text-muted)" }}
                    onClick={handleResetAvatar}
                  >
                    {t("恢复默认")}
                  </button>
                )}
              </div>

              <div className="profile-drawer-card">
                <button className="profile-upload-row" onClick={handlePickAvatar}>
                  <span>{t("上传照片")}</span>
                  <ImageIcon size={17} strokeWidth={1.7} />
                </button>
                {draft.avatarDataUrl && (
                  <button className="profile-upload-row" onClick={handleAdjustCurrentAvatar}>
                    <span>{t("调整图片")}</span>
                    <Crop size={16.5} strokeWidth={1.7} />
                  </button>
                )}
                <div className="profile-shape-strip">
                  {AVATAR_SHAPES.map((s) => {
                    const selected = draft.avatarShape === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className="profile-shape-btn"
                        onClick={() => setDraft((prev) => ({ ...prev, avatarShape: s.id }))}
                        title={s.label}
                      >
                        <ProfileAvatar
                          shape={s.id}
                          avatarDataUrl={draft.avatarDataUrl}
                          logoSeries={logoSeries}
                          size={48}
                        />
                        {selected && (
                          <span className="profile-shape-check">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="profile-drawer-group">
              <div className="profile-drawer-group-title">{t("对他人可见的内容")}</div>
              <div className="profile-drawer-group-desc">
                {t("选择分享个人资料时他人可以看到哪些部分")}
              </div>
              <div className="profile-drawer-card">
                {(
                  [
                    { key: "showStats", label: t("显示使用情况统计信息") },
                    { key: "showActivity", label: t("显示活动图表") },
                    { key: "showPlugins", label: t("显示最常用的插件") },
                    { key: "showInsights", label: t("显示使用情况分析") },
                  ] as const
                ).map((item) => {
                  const isOn = draft.visibility[item.key];
                  return (
                    <div key={item.key} className="profile-toggle-row">
                      <span>{item.label}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isOn}
                        className={`ios-switch ${isOn ? "on" : ""}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            visibility: { ...prev.visibility, [item.key]: !isOn },
                          }))
                        }
                      >
                        <span className="ios-switch-thumb" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Hover Tooltip for Activity Charts */}
      {hoverTip && (
        <div className="activity-tooltip" style={{ left: hoverTip.x, top: hoverTip.y }}>
          {hoverTip.text}
        </div>
      )}

      {/* Share Your Profile Modal (Screenshot 5) */}
      {shareOpen && (
        <div className="modal-backdrop" onClick={() => setShareOpen(false)}>
          <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-head">
              <span className="profile-modal-title">{t("分享你的个人资料")}</span>
              <button
                className="profile-modal-close"
                onClick={() => setShareOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="share-preview-card">
              <div className="share-preview-left">
                <div className="share-avatar-tile">
                  <ProfileAvatar
                    shape={activeProfile.avatarShape}
                    avatarDataUrl={activeProfile.avatarDataUrl}
                    logoSeries={logoSeries}
                    size={38}
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.3 }}>
                    {activeProfile.displayName}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                    @{activeProfile.username}
                  </div>
                </div>
              </div>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: "var(--text-muted)", flexShrink: 0 }}>
                {activeProfile.isPublic ? <Globe size={13.5} /> : <Lock size={13.5} />}
                <span>{activeProfile.isPublic ? t("公开") : t("私密")}</span>
              </div>
            </div>

            <div className="menu-divider" style={{ margin: "2px 0" }} />

            <div className="share-public-card">
              <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                <Globe size={19} strokeWidth={1.7} style={{ color: "var(--text-primary)", flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t("公开个人资料")}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                    {t("任何人都可以发现你的个人资料。")}{" "}
                    <button
                      type="button"
                      className="profile-inline-link"
                      onClick={() =>
                        onShowToast("公开状态仅保存在本地 S.T.A.R.K. 配置文件中，不会自动上传数据")
                      }
                    >
                      {t("了解详情")}
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.isPublic}
                className={`ios-switch ${profile.isPublic ? "on" : ""}`}
                onClick={handleTogglePublic}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div className="share-url-bar">
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {profileShareUrl}
              </span>
              <button
                className="icon-btn"
                style={{ width: 26, height: 26 }}
                onClick={handleCopyProfileUrl}
                title="复制链接"
              >
                {copiedUrl ? <Check size={14} style={{ color: "#16a34a" }} /> : <Copy size={14} />}
              </button>
            </div>

            <div className="share-social-row">
              <button
                className="share-social-btn"
                onClick={() => handleSocialShare("x")}
                title="分享到 X"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </button>
              <button
                className="share-social-btn"
                onClick={() => handleSocialShare("linkedin")}
                title="分享到 LinkedIn"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                </svg>
              </button>
              <button
                className="share-social-btn"
                onClick={() => handleSocialShare("reddit")}
                title="分享到 Reddit"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M14.5 15.41c.08.08.08.22 0 .3-.65.65-1.89.7-2.5.7s-1.85-.05-2.5-.7a.21.21 0 0 1 0-.3.21.21 0 0 1 .3 0c.39.39 1.22.53 2.2.53s1.81-.14 2.2-.53a.21.21 0 0 1 .3 0M9.74 13c0-.55.45-1 1-1s1 .45 1 1-.45 1-1 1-1-.45-1-1m4.52 0c0-.55.45-1 1-1s1 .45 1 1-.45 1-1 1-1-.45-1-1M22 12c0 5.52-4.48 10-10 10S2 17.52 2 12 6.48 2 12 2s10 4.48 10 10m-3.87-1.14c-.55 0-1.05.24-1.41.6-.98-.54-2.24-.87-3.62-.93l.87-2.79 2.04.47c0 .55.45 1 1 1s1-.45 1-1-.45-1-1-1c-.38 0-.71.22-.87.54l-2.33-.54a.24.24 0 0 0-.28.16l-.98 3.16c-1.44.05-2.75.38-3.76.93a1.97 1.97 0 0 0-1.4-.59 2 2 0 0 0-2 2c0 .77.44 1.44 1.09 1.77-.03.22-.05.44-.05.67 0 2.65 2.87 4.8 6.4 4.8s6.4-2.15 6.4-4.8c0-.23-.02-.45-.06-.67.65-.33 1.09-1 1.09-1.77a2 2 0 0 0-1.13-1.81z" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Username Modal (Screenshot 7) */}
      {usernameModalOpen && (
        <div className="modal-backdrop" onClick={() => setUsernameModalOpen(false)}>
          <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-head">
              <span className="profile-modal-title">{t("编辑用户名")}</span>
              <button
                className="profile-modal-close"
                onClick={() => setUsernameModalOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="username-warn-banner">
              {t(
                "你原来的个人资料链接不会跳转到新的个人资料页。你的网站网址也会改为使用新用户名。这些更新可能需要一些时间。"
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ fontSize: 13.5, fontWeight: 600 }}>{t("用户名")}</label>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {t("请使用 3-20 个小写字母、数字、句点、下划线或连字符")}
              </div>
              <div className="username-input-box" style={{ marginTop: 4 }}>
                <span style={{ color: "var(--text-muted)", fontSize: 14 }}>@</span>
                <input
                  autoFocus
                  value={usernameInput}
                  maxLength={20}
                  onChange={(e) => setUsernameInput(e.target.value.toLowerCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && usernameValid && usernameChanged) {
                      handleSaveUsername();
                    }
                    if (e.key === "Escape") setUsernameModalOpen(false);
                  }}
                />
              </div>
              {usernameInput.trim().length > 0 && !usernameValid && (
                <div style={{ fontSize: 12, color: "var(--danger-fg)" }}>
                  用户名需为 3-20 位小写字母、数字、句点(.)、下划线(_)或连字符(-)
                </div>
              )}
            </div>

            <div className="profile-modal-footer">
              <button
                className="btn-secondary"
                style={{ borderRadius: 999, padding: "7px 16px" }}
                onClick={() => setUsernameModalOpen(false)}
              >
                {t("取消")}
              </button>
              <button
                className="btn-primary"
                style={{ borderRadius: 999, padding: "7px 18px" }}
                disabled={!usernameValid || !usernameChanged}
                onClick={handleSaveUsername}
              >
                {t("更改用户名")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Featured Works / 展示区管理 Modal */}
      {worksModalOpen && (
        <div className="modal-backdrop" onClick={() => setWorksModalOpen(false)}>
          <div className="profile-modal-card" style={{ width: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-head">
              <span className="profile-modal-title">编辑精选作品展示区</span>
              <button
                className="profile-modal-close"
                onClick={() => setWorksModalOpen(false)}
                aria-label="关闭"
              >
                <X size={16} />
              </button>
            </div>

            {(activeProfile.featuredWorks?.length || 0) > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {activeProfile.featuredWorks.map((w) => (
                  <div
                    key={w.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "8px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{w.title}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {w.url}
                      </div>
                    </div>
                    <button
                      className="icon-btn"
                      style={{ width: 26, height: 26, color: "var(--danger-fg)" }}
                      onClick={() => handleRemoveFeaturedWork(w.id)}
                      title="移除"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input
                className="text-input"
                placeholder="作品或站点名称"
                value={newWorkTitle}
                onChange={(e) => setNewWorkTitle(e.target.value)}
              />
              <input
                className="text-input"
                placeholder="网址（https://...）或本地项目路径"
                value={newWorkUrl}
                onChange={(e) => setNewWorkUrl(e.target.value)}
              />
              <input
                className="text-input"
                placeholder="一句话简介（可选）"
                value={newWorkDesc}
                onChange={(e) => setNewWorkDesc(e.target.value)}
              />
              <button
                className="btn-primary"
                style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 5 }}
                disabled={!newWorkTitle.trim() || !newWorkUrl.trim()}
                onClick={() => handleAddFeaturedWork()}
              >
                <Plus size={14} />
                <span>添加到展示区</span>
              </button>
            </div>

            {projects.length > 0 && (
              <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 12 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
                  从本地项目快速添加
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {projects.map((p) => {
                    const already = (activeProfile.featuredWorks || []).some((w) => w.url === p);
                    return (
                      <button
                        key={p}
                        className="btn-secondary"
                        disabled={already}
                        onClick={() =>
                          handleAddFeaturedWork({
                            id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                            title: baseName(p),
                            url: p,
                          })
                        }
                      >
                        + {baseName(p)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <AvatarCropModal
        open={Boolean(cropSrc)}
        imageSrc={cropSrc}
        onCancel={() => setCropSrc(null)}
        onSave={handleSaveCroppedAvatar}
      />
    </div>
  );
};
