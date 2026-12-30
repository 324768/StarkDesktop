import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  HelpCircle,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type {
  BrowserContactEntry,
  BrowserDownloadItem,
  BrowserExtensionItem,
  BrowserHistoryItem,
  BrowserPasswordEntry,
  BrowserSettingsConfig,
  BrowserSitePermissionRule,
  BrowserVaultPayload,
  BrowserVerifiedEmailEntry,
  DesktopState,
  SitePermissionPolicy,
} from "../types";
import { useI18n } from "../i18n";

interface BrowserSettingsSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onShowToast?: (msg: string) => void;
}

type BrowserSubPage = "main" | "passwords" | "contacts" | "downloads";
type RuleDraftPolicy = "default" | SitePermissionPolicy;

export const DEFAULT_BROWSER_SETTINGS: BrowserSettingsConfig = {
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
};

const EMPTY_VAULT: BrowserVaultPayload = {
  passwords: [],
  contacts: [],
  verifiedEmails: [],
  passwordSettings: {
    promptSave: true,
    autoPasskey: true,
    autoSignIn: true,
  },
  contactSettings: {
    autoFillAddress: true,
    autoVerifyEmail: true,
  },
};

const BrowserHeroIcon: React.FC = () => (
  <svg
    width="26"
    height="26"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.65"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12.5 18H5.5C4.12 18 3 16.88 3 15.5V7.5C3 6.12 4.12 5 5.5 5H17.5C18.88 5 20 6.12 20 7.5V11" />
    <line x1="6.5" y1="8.5" x2="10.5" y2="8.5" />
    <path d="M14.5 13.5L21 15.8L18.1 16.9L17 19.8L14.5 13.5Z" />
  </svg>
);

function getSiteBadge(site: string): { letter: string; bg: string } {
  const cleaned = String(site || "")
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .trim();
  const ch = (cleaned[0] || "S").toUpperCase();
  const palette = ["#1e3a8a", "#0f766e", "#7c2d12", "#4338ca", "#1d4ed8", "#334155"];
  let hash = 0;
  for (let i = 0; i < cleaned.length; i++) hash = (hash * 31 + cleaned.charCodeAt(i)) >>> 0;
  return { letter: ch, bg: palette[hash % palette.length] };
}

function formatDateGroupHeader(ts: number): string {
  const d = new Date(ts || Date.now());
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function formatTimeHM(ts: number): string {
  const d = new Date(ts || Date.now());
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function getDownloadFileIcon(fileName: string) {
  const lower = String(fileName || "").toLowerCase();
  if (/\.(xlsx|xls|csv|numbers)$/.test(lower)) {
    return { kind: "sheet", icon: <FileSpreadsheet size={15} /> };
  }
  if (/\.(png|jpg|jpeg|webp|gif|svg|heic)$/.test(lower)) {
    return { kind: "image", icon: <FileImage size={15} /> };
  }
  if (/\.(zip|tar|gz|rar|7z|dmg|pkg)$/.test(lower)) {
    return { kind: "archive", icon: <FileArchive size={15} /> };
  }
  return { kind: "doc", icon: <FileText size={15} /> };
}

export const BrowserSettingsSection: React.FC<BrowserSettingsSectionProps> = ({
  desktopState,
  onUpdateState,
  onShowToast,
}) => {
  const { t } = useI18n();
  const cfg = useMemo<BrowserSettingsConfig>(() => {
    const raw = desktopState.browserSettings || ({} as Partial<BrowserSettingsConfig>);
    const normalizedLocalUrl: "stark" | "system" =
      raw.localUrlTarget === "system" ? "system" : "stark";
    const normalizedAnno: "always" | "drag_only" =
      raw.annotationScreenshot === "drag_only" || raw.annotationScreenshot === "never"
        ? "drag_only"
        : "always";
    return {
      ...DEFAULT_BROWSER_SETTINGS,
      ...raw,
      localUrlTarget: normalizedLocalUrl,
      annotationScreenshot: normalizedAnno,
      siteSettings: {
        ...DEFAULT_BROWSER_SETTINGS.siteSettings,
        ...(raw.siteSettings || {}),
      },
      defaultSitePermissions: {
        ...DEFAULT_BROWSER_SETTINGS.defaultSitePermissions,
        ...(raw.defaultSitePermissions || {}),
      },
      sitePermissions: Array.isArray(raw.sitePermissions) ? raw.sitePermissions : [],
    };
  }, [desktopState.browserSettings]);

  // Sub-page navigation stack (Supports real ← / → arrows matching Codex Images 4, 5, 6, 9)
  const [navStack, setNavStack] = useState<BrowserSubPage[]>(["main"]);
  const [navIdx, setNavIdx] = useState(0);
  const subPage = navStack[navIdx] || "main";

  const navigateSubPage = useCallback(
    (target: BrowserSubPage) => {
      setNavStack((prev) => {
        const sliced = prev.slice(0, navIdx + 1);
        if (sliced[sliced.length - 1] === target) return sliced;
        return [...sliced, target];
      });
      setNavIdx((i) => (navStack[i] === target ? i : i + 1));
    },
    [navIdx, navStack]
  );

  const canGoBack = navIdx > 0;
  const canGoForward = navIdx < navStack.length - 1;
  const goBack = () => {
    if (canGoBack) setNavIdx((i) => Math.max(0, i - 1));
  };
  const goForward = () => {
    if (canGoForward) setNavIdx((i) => Math.min(navStack.length - 1, i + 1));
  };

  const [openMenu, setOpenMenu] = useState<string>("none");
  const [modal, setModal] = useState<"none" | "links" | "history" | "extensions" | "siteSettings" | "addRule">("none");

  // Data state
  const [historyList, setHistoryList] = useState<BrowserHistoryItem[]>([]);
  const [downloadsList, setDownloadsList] = useState<BrowserDownloadItem[]>([]);
  const [extensionsList, setExtensionsList] = useState<BrowserExtensionItem[]>([]);
  const [vault, setVault] = useState<BrowserVaultPayload>(EMPTY_VAULT);
  const [clearing, setClearing] = useState(false);

  // Password Manager sub-page state (Images 4 & 5)
  const [pwTab, setPwTab] = useState<"passwords" | "settings">("passwords");
  const [pwSearchOpen, setPwSearchOpen] = useState(false);
  const [pwSearchQuery, setPwSearchQuery] = useState("");
  const [pwAddModalOpen, setPwAddModalOpen] = useState(false);
  const [pwDraft, setPwDraft] = useState({ id: "", site: "", username: "", password: "", note: "" });
  const [selectedPwId, setSelectedPwId] = useState<string | null>(null);
  const [revealPw, setRevealPw] = useState(false);
  const [confirmWipePw, setConfirmWipePw] = useState(false);

  // Contact Info sub-page state (Image 6)
  const [contactHelpOpen, setContactHelpOpen] = useState(false);
  const [contactAddOpen, setContactAddOpen] = useState(false);
  const [ctDraft, setCtDraft] = useState({ id: "", name: "", email: "", phone: "", address: "" });
  const [verifiedEmailExpand, setVerifiedEmailExpand] = useState(false);
  const [verifiedEmailDraft, setVerifiedEmailDraft] = useState("");

  // Downloads History sub-page state (Image 9)
  const [dlSearchQuery, setDlSearchQuery] = useState("");
  const [collapsedDateGroups, setCollapsedDateGroups] = useState<Record<string, boolean>>({});

  // Add Site Permission Modal state (Image 8)
  const [rulePattern, setRulePattern] = useState("");
  const [ruleBrowse, setRuleBrowse] = useState<RuleDraftPolicy>("default");
  const [ruleDownload, setRuleDownload] = useState<RuleDraftPolicy>("default");
  const [ruleUpload, setRuleUpload] = useState<RuleDraftPolicy>("default");
  const [ruleMoreOpen, setRuleMoreOpen] = useState(false);
  const [ruleDropdownOpen, setRuleDropdownOpen] = useState<"none" | "browse" | "download" | "upload">("none");

  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openMenu === "none" && ruleDropdownOpen === "none") return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu("none");
        setRuleDropdownOpen("none");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu("none");
        setRuleDropdownOpen("none");
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenu, ruleDropdownOpen]);

  const loadVault = useCallback(async () => {
    try {
      const res = await window.stark.browserVaultList();
      if (res) setVault({ ...EMPTY_VAULT, ...res });
    } catch {
      // ignore
    }
  }, []);

  const loadDownloads = useCallback(async () => {
    try {
      const list = await window.stark.browserListDownloads();
      setDownloadsList(Array.isArray(list) ? list : []);
    } catch {
      setDownloadsList([]);
    }
  }, []);

  useEffect(() => {
    if (subPage === "passwords" || subPage === "contacts") {
      loadVault();
    } else if (subPage === "downloads") {
      loadDownloads();
    }
  }, [subPage, loadVault, loadDownloads]);

  useEffect(() => {
    if (modal === "history") {
      window.stark.browserListHistory().then(setHistoryList).catch(() => setHistoryList([]));
    } else if (modal === "extensions") {
      window.stark
        .browserListExtensions()
        .then(setExtensionsList)
        .catch(() => setExtensionsList([]));
    }
  }, [modal]);

  const updateBrowserCfg = useCallback(
    (patch: Partial<BrowserSettingsConfig>) => {
      const next: BrowserSettingsConfig = {
        ...cfg,
        ...patch,
        siteSettings: patch.siteSettings ? { ...cfg.siteSettings, ...patch.siteSettings } : cfg.siteSettings,
        defaultSitePermissions: patch.defaultSitePermissions
          ? { ...cfg.defaultSitePermissions, ...patch.defaultSitePermissions }
          : cfg.defaultSitePermissions,
      };
      onUpdateState({ browserSettings: next });
      window.stark.browserApplySettings?.(next).catch(() => {});
    },
    [cfg, onUpdateState]
  );

  const renderSelect = <T extends string>(
    menuId: string,
    value: T,
    options: Array<{ value: T; label: string; subtitle?: string }>,
    onChange: (v: T) => void,
    compact = false,
    rich = false
  ) => {
    const cur = options.find((o) => o.value === value) || options[0];
    const isOpen = openMenu === menuId;
    return (
      <div className="popover-anchor">
        <button
          type="button"
          className={`notif-pill-btn ${compact ? "browser-table-pill" : ""} ${isOpen ? "open" : ""}`}
          onClick={() => setOpenMenu(isOpen ? "none" : menuId)}
        >
          <span>{cur.label}</span>
          <ChevronDown size={13.5} className="notif-pill-chevron" />
        </button>
        {isOpen && (
          <div
            className={`notif-popover ${rich ? "browser-rich-popover" : ""}`}
            role="listbox"
          >
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`notif-popover-item ${rich ? "rich" : ""} ${selected ? "active" : ""}`}
                  onClick={() => {
                    onChange(opt.value);
                    setOpenMenu("none");
                  }}
                >
                  {rich ? (
                    <div className="browser-rich-opt-text">
                      <div className="browser-rich-opt-title">{opt.label}</div>
                      {opt.subtitle && <div className="browser-rich-opt-sub">{opt.subtitle}</div>}
                    </div>
                  ) : (
                    <span>{opt.label}</span>
                  )}
                  {selected && <Check size={14.5} strokeWidth={1.9} className="notif-popover-check" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const permOptions: Array<{ value: SitePermissionPolicy; label: string }> = [
    { value: "ask", label: t("需要批准") },
    { value: "allow", label: t("始终允许") },
    { value: "deny", label: t("拒绝") },
  ];

  const ruleDraftOptions: Array<{ value: RuleDraftPolicy; label: string }> = [
    { value: "default", label: t("使用默认设置") },
    { value: "allow", label: t("始终允许") },
    { value: "ask", label: t("需要批准") },
    { value: "deny", label: t("拒绝") },
  ];

  const handleClearData = async () => {
    setClearing(true);
    try {
      await window.stark.browserClearData();
      setHistoryList([]);
      setDownloadsList([]);
      onShowToast?.(t("已清除内置浏览器缓存、网站数据、历史记录和下载记录"));
    } finally {
      setClearing(false);
    }
  };

  const handleImportBookmarks = async () => {
    const res = await window.stark.browserImportBookmarks();
    if (res?.canceled) return;
    if (res?.ok) {
      onShowToast?.(t("已导入 {count} 条书签到站点列表", { count: res.count || 0 }));
    } else {
      onShowToast?.(res?.error || t("导入失败"));
    }
  };

  const handlePickDownloadDir = async () => {
    const dir = await window.stark.browserPickDownloadDir();
    if (dir) {
      updateBrowserCfg({ downloadDir: dir });
      onShowToast?.(t("已更新默认下载位置"));
    }
  };

  const openAddRuleModal = () => {
    setRulePattern("");
    setRuleBrowse("default");
    setRuleDownload("default");
    setRuleUpload("default");
    setRuleMoreOpen(false);
    setRuleDropdownOpen("none");
    setModal("addRule");
  };

  const handleAddSiteRule = () => {
    const raw = rulePattern.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const resolvePolicy = (
      val: RuleDraftPolicy,
      fallback: SitePermissionPolicy
    ): SitePermissionPolicy => (val === "default" ? fallback : val);
    const rule: BrowserSitePermissionRule = {
      id: `sp-${Date.now().toString(36)}`,
      pattern: normalized,
      browse: resolvePolicy(ruleBrowse, cfg.defaultSitePermissions.browse),
      download: resolvePolicy(ruleDownload, cfg.defaultSitePermissions.download),
      upload: resolvePolicy(ruleUpload, cfg.defaultSitePermissions.upload),
    };
    updateBrowserCfg({ sitePermissions: [...cfg.sitePermissions, rule] });
    setModal("none");
  };

  const updateSiteRule = (id: string, patch: Partial<BrowserSitePermissionRule>) => {
    updateBrowserCfg({
      sitePermissions: cfg.sitePermissions.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const deleteSiteRule = (id: string) => {
    updateBrowserCfg({
      sitePermissions: cfg.sitePermissions.filter((r) => r.id !== id),
    });
  };

  // --- Sub-Page Breadcrumb Header (Exact Images 4, 5, 6, 9) ---
  const renderSubPageBreadcrumb = (crumbs: Array<{ label: string; onClick?: () => void }>) => (
    <div className="browser-subpage-breadcrumb">
      <div className="browser-subpage-arrows">
        <button
          type="button"
          className="browser-nav-arrow-btn"
          disabled={!canGoBack}
          onClick={goBack}
          title={t("后退")}
        >
          <ArrowLeft size={15} />
        </button>
        <button
          type="button"
          className="browser-nav-arrow-btn"
          disabled={!canGoForward}
          onClick={goForward}
          title={t("前进")}
        >
          <ArrowRight size={15} />
        </button>
      </div>
      <div className="browser-crumb-trail">
        <button
          type="button"
          className="browser-crumb-link"
          onClick={() => navigateSubPage("main")}
        >
          {t("浏览器")}
        </button>
        {crumbs.map((c, idx) => {
          const isLast = idx === crumbs.length - 1;
          return (
            <React.Fragment key={`${c.label}-${idx}`}>
              <ChevronRight size={13.5} className="browser-crumb-sep" />
              {isLast || !c.onClick ? (
                <span className={isLast ? "browser-crumb-current" : "browser-crumb-muted"}>
                  {c.label}
                </span>
              ) : (
                <button type="button" className="browser-crumb-link" onClick={c.onClick}>
                  {c.label}
                </button>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );

  // ================= SUB-PAGE 1: 密码管理器 (Images 4 & 5) =================
  if (subPage === "passwords") {
    const q = pwSearchQuery.trim().toLowerCase();
    const filteredPasswords = vault.passwords.filter((p) => {
      if (!q) return true;
      return (
        p.site.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q) ||
        (p.note || "").toLowerCase().includes(q)
      );
    });
    const selectedPw = vault.passwords.find((p) => p.id === selectedPwId) || null;

    const crumbs =
      pwTab === "settings"
        ? [
            { label: t("密码管理器"), onClick: () => setPwTab("passwords") },
            { label: t("管理密码") },
          ]
        : [{ label: t("密码管理器") }];

    const updatePwSetting = async (
      patch: Partial<BrowserVaultPayload["passwordSettings"]>
    ) => {
      const next = await window.stark.browserVaultUpdateSettings({ passwordSettings: patch });
      if (next) setVault({ ...EMPTY_VAULT, ...next });
    };

    return (
      <div ref={rootRef} className="browser-subpage-root">
        {renderSubPageBreadcrumb(crumbs)}

        <div className="browser-subpage-body">
          <h1 className="browser-pm-title">{t("管理密码")}</h1>

          {/* Segmented Pill Tabs: [ 密码 | 设置 ] */}
          <div className="browser-pm-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={pwTab === "passwords"}
              className={`browser-pm-tab ${pwTab === "passwords" ? "active" : ""}`}
              onClick={() => {
                setPwTab("passwords");
                setConfirmWipePw(false);
              }}
            >
              {t("密码")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={pwTab === "settings"}
              className={`browser-pm-tab ${pwTab === "settings" ? "active" : ""}`}
              onClick={() => setPwTab("settings")}
            >
              {t("设置")}
            </button>
          </div>

          {/* Centered Search Magnifier / Expandable Filter */}
          <div className="browser-pm-search-bar">
            {pwSearchOpen ? (
              <div className="browser-pm-search-input-wrap">
                <Search size={14} className="browser-pm-search-icon" />
                <input
                  autoFocus
                  className="browser-pm-search-input"
                  placeholder={t("搜索已保存的网站或用户名...")}
                  value={pwSearchQuery}
                  onChange={(e) => setPwSearchQuery(e.target.value)}
                />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setPwSearchQuery("");
                    setPwSearchOpen(false);
                  }}
                >
                  <X size={13.5} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="browser-pm-search-trigger"
                title={t("搜索")}
                onClick={() => setPwSearchOpen(true)}
              >
                <Search size={15} strokeWidth={1.85} />
              </button>
            )}
          </div>

          {pwTab === "passwords" ? (
            <>
              <div className="browser-pm-add-row">
                <button
                  type="button"
                  className="browser-blue-outline-pill"
                  onClick={() => {
                    setPwDraft({ id: "", site: "", username: "", password: "", note: "" });
                    setPwAddModalOpen(true);
                  }}
                >
                  {t("添加")}
                </button>
              </div>

              <div className="browser-pm-card">
                {filteredPasswords.length === 0 ? (
                  <div className="browser-pm-empty">
                    {q ? t("没有匹配的密码记录") : t("已保存的密码将显示在这里")}
                  </div>
                ) : (
                  filteredPasswords.map((item) => {
                    const badge = getSiteBadge(item.site);
                    const isOpen = selectedPw?.id === item.id;
                    return (
                      <div key={item.id} className="browser-pm-site-wrap">
                        <button
                          type="button"
                          className="browser-pm-site-row"
                          onClick={() => {
                            setSelectedPwId(isOpen ? null : item.id);
                            setRevealPw(false);
                          }}
                        >
                          <div className="browser-pm-site-left">
                            <span
                              className="browser-pm-site-favicon"
                              style={{ background: badge.bg }}
                            >
                              {badge.letter}
                            </span>
                            <span className="browser-pm-site-name">{item.site}</span>
                          </div>
                          <span className={`browser-pm-caret ${isOpen ? "open" : ""}`}>▸</span>
                        </button>

                        {isOpen && (
                          <div className="browser-pm-detail-drawer">
                            <div className="browser-pm-detail-field">
                              <span className="browser-pm-detail-label">{t("用户名")}</span>
                              <div className="browser-pm-detail-val-row">
                                <span>{item.username || "—"}</span>
                                {item.username && (
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    title={t("复制")}
                                    onClick={() => {
                                      navigator.clipboard?.writeText(item.username);
                                      onShowToast?.(t("已复制用户名"));
                                    }}
                                  >
                                    <Copy size={13} />
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="browser-pm-detail-field">
                              <span className="browser-pm-detail-label">{t("密码")}</span>
                              <div className="browser-pm-detail-val-row">
                                <span style={{ fontFamily: '"SF Mono", ui-monospace, monospace' }}>
                                  {revealPw ? item.password : "••••••••••••"}
                                </span>
                                <div style={{ display: "inline-flex", gap: 4 }}>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    title={revealPw ? t("隐藏") : t("显示")}
                                    onClick={() => setRevealPw((v) => !v)}
                                  >
                                    {revealPw ? <EyeOff size={13.5} /> : <Eye size={13.5} />}
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    title={t("复制")}
                                    onClick={() => {
                                      navigator.clipboard?.writeText(item.password);
                                      onShowToast?.(t("已复制密码"));
                                    }}
                                  >
                                    <Copy size={13} />
                                  </button>
                                </div>
                              </div>
                            </div>
                            <div className="browser-pm-detail-actions">
                              <button
                                type="button"
                                className="browser-blue-outline-pill small"
                                onClick={() => {
                                  setPwDraft({
                                    id: item.id,
                                    site: item.site,
                                    username: item.username,
                                    password: item.password,
                                    note: item.note || "",
                                  });
                                  setPwAddModalOpen(true);
                                }}
                              >
                                {t("编辑")}
                              </button>
                              <button
                                type="button"
                                className="config-danger-soft-pill"
                                onClick={async () => {
                                  const next = await window.stark.browserVaultDelete("passwords", item.id);
                                  if (next) setVault({ ...EMPTY_VAULT, ...next });
                                  setSelectedPwId(null);
                                  onShowToast?.(t("已删除密码"));
                                }}
                              >
                                {t("删除")}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            /* Tab 2: 设置 (Exact Image 5) */
            <div className="browser-pm-card">
              <div className="browser-pm-setting-row">
                <div className="browser-pm-setting-text">
                  <div className="browser-pm-setting-title">{t("提示保存密码和通行密钥")}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={vault.passwordSettings.promptSave}
                  className={`ios-switch ${vault.passwordSettings.promptSave ? "on" : ""}`}
                  onClick={() => updatePwSetting({ promptSave: !vault.passwordSettings.promptSave })}
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>

              <div className="browser-pm-setting-row">
                <div className="browser-pm-setting-text">
                  <div className="browser-pm-setting-title">{t("自动创建通行密钥，登录更迅速")}</div>
                  <div className="browser-pm-setting-desc">
                    {t("允许网站和应用将现有账号升级为使用通行密钥")}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={vault.passwordSettings.autoPasskey}
                  className={`ios-switch ${vault.passwordSettings.autoPasskey ? "on" : ""}`}
                  onClick={() => updatePwSetting({ autoPasskey: !vault.passwordSettings.autoPasskey })}
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>

              <div className="browser-pm-setting-row">
                <div className="browser-pm-setting-text">
                  <div className="browser-pm-setting-title">{t("自动登录")}</div>
                  <div className="browser-pm-setting-desc">
                    {t(
                      "密码管理工具会记住您的登录信息，并在情况允许时为您自动登录。若关闭此功能，系统每次都会请您确认是否登录。"
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={vault.passwordSettings.autoSignIn}
                  className={`ios-switch ${vault.passwordSettings.autoSignIn ? "on" : ""}`}
                  onClick={() => updatePwSetting({ autoSignIn: !vault.passwordSettings.autoSignIn })}
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>

              <div className="browser-pm-setting-row">
                <div className="browser-pm-setting-text">
                  <div className="browser-pm-setting-title">{t("导入密码")}</div>
                  <div className="browser-pm-setting-desc">
                    {t("如需将密码导入此设备上的 密码管理工具，请选择一个 CSV 文件。")}
                  </div>
                </div>
                <button
                  type="button"
                  className="browser-blue-outline-pill"
                  onClick={async () => {
                    const res = await window.stark.browserVaultImportCsv();
                    if (res?.canceled) return;
                    if (res?.ok && res.vault) {
                      setVault({ ...EMPTY_VAULT, ...res.vault });
                      onShowToast?.(t("已成功导入 {count} 条密码", { count: res.count || 0 }));
                    } else if (res?.error) {
                      onShowToast?.(res.error);
                    }
                  }}
                >
                  {t("选择文件")}
                </button>
              </div>

              <div className="browser-pm-setting-row">
                <div className="browser-pm-setting-text">
                  <div className="browser-pm-setting-title">{t("导出密码")}</div>
                  <div className="browser-pm-setting-desc">
                    {t("下载的文件使用完毕后，请及时删除，以防其他使用此设备的人看到您的密码。")}
                  </div>
                </div>
                <button
                  type="button"
                  className="browser-blue-outline-pill"
                  onClick={async () => {
                    const res = await window.stark.browserVaultExportCsv();
                    if (res?.canceled) return;
                    if (res?.ok) {
                      onShowToast?.(t("已导出 {count} 条密码到 CSV 文件", { count: res.count || 0 }));
                    } else if (res?.error) {
                      onShowToast?.(res.error);
                    }
                  }}
                >
                  {t("下载文件")}
                </button>
              </div>

              <div className="browser-pm-setting-row">
                <div className="browser-pm-setting-text">
                  <div className="browser-pm-setting-title">{t("删除所有 密码管理工具数据")}</div>
                  <div className="browser-pm-setting-desc">
                    {t("您的密码、通行密钥和其他数据将从 密码管理工具中永久删除")}
                  </div>
                </div>
                {confirmWipePw ? (
                  <div style={{ display: "inline-flex", gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setConfirmWipePw(false)}
                    >
                      {t("取消")}
                    </button>
                    <button
                      type="button"
                      className="config-danger-soft-pill"
                      onClick={async () => {
                        const next = await window.stark.browserVaultClearPasswords();
                        if (next) setVault({ ...EMPTY_VAULT, ...next });
                        setConfirmWipePw(false);
                        setSelectedPwId(null);
                        onShowToast?.(t("已永久删除所有密码管理工具数据"));
                      }}
                    >
                      {t("确认删除")}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="browser-blue-outline-pill"
                    onClick={() => setConfirmWipePw(true)}
                  >
                    {t("删除数据")}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Add / Edit Password Dialog */}
        {pwAddModalOpen && (
          <div className="voice-modal-overlay" onClick={() => setPwAddModalOpen(false)}>
            <div className="voice-modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
              <div className="voice-modal-header">
                <div className="voice-modal-title">
                  {pwDraft.id ? t("编辑密码") : t("添加密码")}
                </div>
                <button type="button" className="icon-btn" onClick={() => setPwAddModalOpen(false)}>
                  <X size={16} />
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div>
                  <div className="browser-rule-field-label">{t("网站")}</div>
                  <input
                    autoFocus
                    className="browser-rule-input"
                    placeholder="https://example.com"
                    value={pwDraft.site}
                    onChange={(e) => setPwDraft((p) => ({ ...p, site: e.target.value }))}
                  />
                </div>
                <div>
                  <div className="browser-rule-field-label">{t("用户名")}</div>
                  <input
                    className="browser-rule-input"
                    placeholder={t("用户名或邮箱")}
                    value={pwDraft.username}
                    onChange={(e) => setPwDraft((p) => ({ ...p, username: e.target.value }))}
                  />
                </div>
                <div>
                  <div className="browser-rule-field-label">{t("密码")}</div>
                  <input
                    type="password"
                    className="browser-rule-input"
                    placeholder="••••••••"
                    value={pwDraft.password}
                    onChange={(e) => setPwDraft((p) => ({ ...p, password: e.target.value }))}
                  />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
                <button type="button" className="btn-secondary" onClick={() => setPwAddModalOpen(false)}>
                  {t("取消")}
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!pwDraft.site.trim() || !pwDraft.password.trim()}
                  onClick={async () => {
                    const next = await window.stark.browserVaultSave("passwords", {
                      id: pwDraft.id || undefined,
                      site: pwDraft.site.trim(),
                      username: pwDraft.username.trim(),
                      password: pwDraft.password,
                      note: pwDraft.note.trim() || undefined,
                    });
                    if (next) setVault({ ...EMPTY_VAULT, ...next });
                    setPwAddModalOpen(false);
                    onShowToast?.(pwDraft.id ? t("已更新密码") : t("已保存密码"));
                  }}
                >
                  {t("保存")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= SUB-PAGE 2: 联系信息 (Exact Image 6) =================
  if (subPage === "contacts") {
    const updateContactSetting = async (
      patch: Partial<BrowserVaultPayload["contactSettings"]>
    ) => {
      const next = await window.stark.browserVaultUpdateSettings({ contactSettings: patch });
      if (next) setVault({ ...EMPTY_VAULT, ...next });
    };

    const handleAddVerifiedEmail = async () => {
      const em = verifiedEmailDraft.trim();
      if (!em || !em.includes("@")) return;
      const next = await window.stark.browserVaultSave("verifiedEmails", { email: em });
      if (next) setVault({ ...EMPTY_VAULT, ...next });
      setVerifiedEmailDraft("");
      onShowToast?.(t("已添加邮箱"));
    };

    return (
      <div ref={rootRef} className="browser-subpage-root">
        {renderSubPageBreadcrumb([{ label: t("联系信息") }])}

        <div className="browser-subpage-body">
          <div className="browser-contact-title-row">
            <h1 className="browser-subpage-heading">{t("联系信息")}</h1>
            <button
              type="button"
              className="browser-help-icon-btn"
              title={t("了解本地联系信息自动填充")}
              onClick={() => setContactHelpOpen((v) => !v)}
            >
              <HelpCircle size={17} strokeWidth={1.7} />
            </button>
          </div>

          {contactHelpOpen && (
            <div className="browser-contact-help-note">
              {t("所有地址、电话与已验证邮箱均使用本机密钥链加密存储于 ~/.stark/browser-vault.json，仅用于内置浏览器表单自动填充。")}
            </div>
          )}

          {/* Card 1: 保存并自动填充地址 */}
          <div className="browser-elevated-card">
            <div className="browser-elevated-row">
              <div>
                <div className="browser-elevated-title">{t("保存并自动填充地址")}</div>
                <div className="browser-elevated-desc">
                  {t("包括电话号码、邮箱和配送地址等信息")}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={vault.contactSettings.autoFillAddress}
                className={`ios-switch ${vault.contactSettings.autoFillAddress ? "on" : ""}`}
                onClick={() =>
                  updateContactSetting({
                    autoFillAddress: !vault.contactSettings.autoFillAddress,
                  })
                }
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>
          </div>

          {/* Card 2: 地址 */}
          <div className="browser-elevated-card">
            <div className="browser-elevated-row">
              <div className="browser-elevated-title">{t("地址")}</div>
              <button
                type="button"
                className="browser-blue-outline-pill"
                onClick={() => {
                  setCtDraft({ id: "", name: "", email: "", phone: "", address: "" });
                  setContactAddOpen(true);
                }}
              >
                {t("添加")}
              </button>
            </div>

            {vault.contacts.length === 0 ? (
              <div className="browser-elevated-empty">{t("已保存的地址将显示在这里")}</div>
            ) : (
              <div className="browser-elevated-list">
                {vault.contacts.map((c: BrowserContactEntry) => (
                  <div key={c.id} className="browser-elevated-item">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="browser-elevated-title">{c.name || c.address || c.email}</div>
                      <div className="browser-elevated-desc">
                        {[c.address, c.phone, c.email].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      title={t("删除")}
                      onClick={async () => {
                        const next = await window.stark.browserVaultDelete("contacts", c.id);
                        if (next) setVault({ ...EMPTY_VAULT, ...next });
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card 3: 已验证的邮箱 */}
          <div className="browser-elevated-card">
            <div className="browser-elevated-section-label">{t("已验证的邮箱")}</div>
            <div className="browser-elevated-row" style={{ marginTop: 14 }}>
              <div className="browser-elevated-title">{t("自动验证您的邮箱")}</div>
              <div className="browser-verified-email-controls">
                <button
                  type="button"
                  className="icon-btn"
                  title={t("展开邮箱管理")}
                  onClick={() => setVerifiedEmailExpand((v) => !v)}
                >
                  {verifiedEmailExpand ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                <span className="browser-vertical-divider" />
                <button
                  type="button"
                  role="switch"
                  aria-checked={vault.contactSettings.autoVerifyEmail}
                  className={`ios-switch ${vault.contactSettings.autoVerifyEmail ? "on" : ""}`}
                  onClick={() =>
                    updateContactSetting({
                      autoVerifyEmail: !vault.contactSettings.autoVerifyEmail,
                    })
                  }
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>
            </div>

            {verifiedEmailExpand && (
              <div className="browser-verified-email-add">
                <input
                  className="browser-rule-input"
                  placeholder="name@example.com"
                  value={verifiedEmailDraft}
                  onChange={(e) => setVerifiedEmailDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAddVerifiedEmail();
                  }}
                />
                <button
                  type="button"
                  className="browser-blue-outline-pill"
                  disabled={!verifiedEmailDraft.trim().includes("@")}
                  onClick={handleAddVerifiedEmail}
                >
                  {t("添加")}
                </button>
              </div>
            )}

            {vault.verifiedEmails.length === 0 ? (
              <div className="browser-elevated-empty">{t("经过验证的邮箱将显示在此处")}</div>
            ) : (
              <div className="browser-elevated-list">
                {vault.verifiedEmails.map((em: BrowserVerifiedEmailEntry) => (
                  <div key={em.id} className="browser-elevated-item">
                    <span className="browser-elevated-title">{em.email}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={async () => {
                        const next = await window.stark.browserVaultDelete("verifiedEmails", em.id);
                        if (next) setVault({ ...EMPTY_VAULT, ...next });
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Add Address Dialog */}
        {contactAddOpen && (
          <div className="voice-modal-overlay" onClick={() => setContactAddOpen(false)}>
            <div className="voice-modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
              <div className="voice-modal-header">
                <div className="voice-modal-title">{t("添加地址与联系信息")}</div>
                <button type="button" className="icon-btn" onClick={() => setContactAddOpen(false)}>
                  <X size={16} />
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <div className="browser-rule-field-label">{t("姓名")}</div>
                  <input
                    autoFocus
                    className="browser-rule-input"
                    value={ctDraft.name}
                    onChange={(e) => setCtDraft((c) => ({ ...c, name: e.target.value }))}
                  />
                </div>
                <div>
                  <div className="browser-rule-field-label">{t("电话号码")}</div>
                  <input
                    className="browser-rule-input"
                    value={ctDraft.phone}
                    onChange={(e) => setCtDraft((c) => ({ ...c, phone: e.target.value }))}
                  />
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <div className="browser-rule-field-label">{t("电子邮箱")}</div>
                  <input
                    className="browser-rule-input"
                    value={ctDraft.email}
                    onChange={(e) => setCtDraft((c) => ({ ...c, email: e.target.value }))}
                  />
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <div className="browser-rule-field-label">{t("地址")}</div>
                  <input
                    className="browser-rule-input"
                    value={ctDraft.address}
                    onChange={(e) => setCtDraft((c) => ({ ...c, address: e.target.value }))}
                  />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
                <button type="button" className="btn-secondary" onClick={() => setContactAddOpen(false)}>
                  {t("取消")}
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!ctDraft.name.trim() && !ctDraft.address.trim() && !ctDraft.email.trim()}
                  onClick={async () => {
                    const next = await window.stark.browserVaultSave("contacts", {
                      id: ctDraft.id || undefined,
                      name: ctDraft.name.trim(),
                      email: ctDraft.email.trim(),
                      phone: ctDraft.phone.trim(),
                      address: ctDraft.address.trim(),
                    });
                    if (next) setVault({ ...EMPTY_VAULT, ...next });
                    setContactAddOpen(false);
                    onShowToast?.(t("已保存联系信息"));
                  }}
                >
                  {t("保存")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= SUB-PAGE 3: 下载历史记录 (Exact Image 9) =================
  if (subPage === "downloads") {
    const q = dlSearchQuery.trim().toLowerCase();
    const filtered = downloadsList.filter((dl) => {
      if (!q) return true;
      return (
        dl.fileName.toLowerCase().includes(q) ||
        (dl.url || "").toLowerCase().includes(q) ||
        (dl.savePath || "").toLowerCase().includes(q)
      );
    });

    const groups: Array<{ dateLabel: string; items: BrowserDownloadItem[] }> = [];
    const map = new Map<string, BrowserDownloadItem[]>();
    for (const dl of filtered) {
      const label = formatDateGroupHeader(dl.finishedAt);
      const arr = map.get(label) || [];
      arr.push(dl);
      map.set(label, arr);
    }
    for (const [dateLabel, items] of map.entries()) {
      groups.push({ dateLabel, items });
    }

    return (
      <div ref={rootRef} className="browser-subpage-root">
        {renderSubPageBreadcrumb([{ label: t("下载历史记录") }])}

        <div className="browser-subpage-body">
          <h1 className="browser-subpage-heading">{t("下载历史记录")}</h1>

          <div className="browser-dl-search-pill">
            <Search size={14.5} className="browser-dl-search-icon" />
            <input
              className="browser-dl-search-input"
              placeholder={t("搜索下载历史记录")}
              value={dlSearchQuery}
              onChange={(e) => setDlSearchQuery(e.target.value)}
            />
            {dlSearchQuery && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDlSearchQuery("")}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="browser-dl-toolbar">
            <span className="browser-dl-all-label">{t("全部历史记录")}</span>
            <button
              type="button"
              className="voice-soft-pill"
              disabled={downloadsList.length === 0}
              onClick={async () => {
                await window.stark.browserClearDownloads();
                setDownloadsList([]);
                onShowToast?.(t("已清除全部下载历史记录"));
              }}
            >
              {t("清除全部")}
            </button>
          </div>

          {groups.length === 0 ? (
            <div className="browser-dl-empty">
              {q ? t("未找到匹配的下载记录") : t("暂无下载历史记录")}
            </div>
          ) : (
            <div className="browser-dl-groups">
              {groups.map((grp, grpIdx) => {
                const isCollapsed =
                  collapsedDateGroups[grp.dateLabel] !== undefined
                    ? collapsedDateGroups[grp.dateLabel]
                    : grpIdx > 0;
                return (
                  <div key={grp.dateLabel} className="browser-dl-group">
                    <button
                      type="button"
                      className="browser-dl-date-header"
                      onClick={() =>
                        setCollapsedDateGroups((prev) => ({
                          ...prev,
                          [grp.dateLabel]: !isCollapsed,
                        }))
                      }
                    >
                      <span>{grp.dateLabel}</span>
                      {isCollapsed ? <ChevronDown size={14.5} /> : <ChevronUp size={14.5} />}
                    </button>

                    {!isCollapsed && (
                      <div className="browser-dl-items">
                        {grp.items.map((dl) => {
                          const fi = getDownloadFileIcon(dl.fileName);
                          return (
                            <div key={dl.id} className="browser-dl-row">
                              <span className={`browser-dl-file-icon ${fi.kind}`}>
                                {fi.icon}
                              </span>
                              <span
                                className="browser-dl-filename"
                                title={dl.savePath || dl.url}
                                onClick={() => {
                                  if (dl.savePath) window.stark.openInApp(dl.savePath, "finder");
                                }}
                              >
                                {dl.fileName}
                              </span>
                              <div className="browser-dl-row-right">
                                <span className="browser-dl-time">
                                  {formatTimeHM(dl.finishedAt)}
                                </span>
                                <button
                                  type="button"
                                  className="browser-dl-action-btn"
                                  title={t("在访达中显示")}
                                  disabled={!dl.savePath}
                                  onClick={() => {
                                    if (dl.savePath) window.stark.openInApp(dl.savePath, "finder");
                                  }}
                                >
                                  <Folder size={14} strokeWidth={1.7} />
                                </button>
                                <button
                                  type="button"
                                  className="browser-dl-action-btn"
                                  title={t("从历史记录中移除")}
                                  onClick={async () => {
                                    const next = await window.stark.browserDeleteDownload(dl.id);
                                    setDownloadsList(Array.isArray(next) ? next : []);
                                  }}
                                >
                                  <X size={14} strokeWidth={1.75} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ================= MAIN BROWSER SETTINGS PAGE =================
  const renderRuleModalDropdown = (
    field: "browse" | "download" | "upload",
    label: string,
    value: RuleDraftPolicy,
    onChange: (v: RuleDraftPolicy) => void
  ) => {
    const isOpen = ruleDropdownOpen === field;
    const cur = ruleDraftOptions.find((o) => o.value === value) || ruleDraftOptions[0];
    return (
      <div className="browser-rule-field">
        <div className="browser-rule-field-label">{label}</div>
        <div className="popover-anchor" style={{ width: "100%" }}>
          <button
            type="button"
            className={`browser-rule-select-btn ${isOpen ? "focused" : ""}`}
            onClick={() => setRuleDropdownOpen(isOpen ? "none" : field)}
          >
            <span>{cur.label}</span>
            <ChevronDown size={15} className="notif-pill-chevron" />
          </button>
          {isOpen && (
            <div className="notif-popover browser-rule-popover" role="listbox">
              {ruleDraftOptions.map((opt) => {
                const selected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`notif-popover-item ${selected ? "active" : ""}`}
                    onClick={() => {
                      onChange(opt.value);
                      setRuleDropdownOpen("none");
                    }}
                  >
                    <span>{opt.label}</span>
                    {selected && <Check size={14.5} strokeWidth={1.9} className="notif-popover-check" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div ref={rootRef} className="browser-settings-root">
      <h1 className="settings-page-title">{t("浏览器")}</h1>
      <p className="settings-page-subtitle">
        {t("管理你的 Browser Use 偏好设置和网站访问权限。")}
      </p>

      {/* Hero Row: 浏览器 */}
      <div className="browser-hero-row">
        <div className="browser-hero-left">
          <div className="browser-hero-icon">
            <BrowserHeroIcon />
          </div>
          <div>
            <div className="settings-row-label">{t("浏览器")}</div>
            <div className="settings-row-desc">{t("允许 S.T.A.R.K. 控制内置浏览器")}</div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.enabled}
          className={`ios-switch ${cfg.enabled ? "on" : ""}`}
          onClick={() => updateBrowserCfg({ enabled: !cfg.enabled })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 常规 + 导入... */}
      <div className="browser-section-head-row">
        <div className="settings-subhead" style={{ margin: 0 }}>
          {t("常规")}
        </div>
        <button type="button" className="voice-soft-pill" onClick={handleImportBookmarks}>
          {t("导入...")}
        </button>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("网页 URL 和链接打开位置")}</div>
          <div className="settings-row-desc">
            {t("选择网页链接、Pull Request 和扩展链接的默认打开方式")}
          </div>
        </div>
        <button type="button" className="voice-soft-pill" onClick={() => setModal("links")}>
          {t("管理")}
        </button>
      </div>

      {/* Image 2: Exact 2 options — S.T.A.R.K. / 默认浏览器 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("本地 URL 打开位置")}</div>
          <div className="settings-row-desc">{t("本地开发站点默认打开位置")}</div>
        </div>
        {renderSelect(
          "localUrlTarget",
          cfg.localUrlTarget as "stark" | "system",
          [
            { value: "stark", label: "S.T.A.R.K." },
            { value: "system", label: t("默认浏览器") },
          ],
          (localUrlTarget) => updateBrowserCfg({ localUrlTarget })
        )}
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("显示完整 URL")}</div>
          <div className="settings-row-desc">{t("在地址栏中显示路径、查询参数和片段")}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.showFullUrl}
          className={`ios-switch ${cfg.showFullUrl ? "on" : ""}`}
          onClick={() => updateBrowserCfg({ showFullUrl: !cfg.showFullUrl })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("浏览数据")}</div>
          <div className="settings-row-desc">
            {t("清除应用内浏览器中的浏览历史记录、网站数据、缓存和下载历史记录")}
          </div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          disabled={clearing}
          onClick={handleClearData}
        >
          {t("清除浏览数据")}
        </button>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("浏览历史记录")}</div>
          <div className="settings-row-desc">{t("查看和管理在内置浏览器中访问过的页面")}</div>
        </div>
        <button type="button" className="voice-soft-pill" onClick={() => setModal("history")}>
          {t("管理")}
        </button>
      </div>

      {/* Image 3: Exact 2 options — 始终包含 / 仅限拖拽选中区域 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("批注截图")}</div>
          <div className="settings-row-desc">
            {t("截图可帮助 S.T.A.R.K. 更好地理解和处理批注，但会增加套餐用量")}
          </div>
        </div>
        {renderSelect(
          "annotationScreenshot",
          cfg.annotationScreenshot as "always" | "drag_only",
          [
            { value: "always", label: t("始终包含") },
            { value: "drag_only", label: t("仅限拖拽选中区域") },
          ],
          (annotationScreenshot) => updateBrowserCfg({ annotationScreenshot })
        )}
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("验证码人工验证提醒")}</div>
          <div className="settings-row-desc">
            {t("当内置浏览器遇到人机验证或验证码时自动暂停任务，并提示你在浏览器面板中手动完成验证")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.captchaHandoff}
          className={`ios-switch ${cfg.captchaHandoff ? "on" : ""}`}
          onClick={() => updateBrowserCfg({ captchaHandoff: !cfg.captchaHandoff })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">Global Privacy Control (GPC)</div>
          <div className="settings-row-desc">
            {t("向网站发送 Sec-GPC: 1 隐私信号，请求不要出售或共享你的个人信息。")}{" "}
            <button
              type="button"
              className="data-inline-link-btn"
              onClick={() => window.stark.openExternal("https://globalprivacycontrol.org")}
            >
              More info
            </button>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.gpcEnabled}
          className={`ios-switch ${cfg.gpcEnabled ? "on" : ""}`}
          onClick={() => updateBrowserCfg({ gpcEnabled: !cfg.gpcEnabled })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 自动填充和密码 (Navigates to Full Sub-Pages: Images 4, 5, 6) */}
      <div className="settings-subhead notif-subhead" style={{ marginTop: 28 }}>
        {t("自动填充和密码")}
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("密码管理器")}</div>
          <div className="settings-row-desc">{t("添加、删除和编辑已保存的密码")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => {
            setPwTab("passwords");
            navigateSubPage("passwords");
          }}
        >
          {t("管理")}
        </button>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("联系信息")}</div>
          <div className="settings-row-desc">{t("添加、删除和编辑已保存的地址、电话号码和电子邮件地址")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => navigateSubPage("contacts")}
        >
          {t("管理")}
        </button>
      </div>

      {/* 扩展程序 */}
      <div className="settings-subhead notif-subhead" style={{ marginTop: 28 }}>
        {t("扩展程序")}
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("扩展程序管理器")}</div>
          <div className="settings-row-desc">{t("安装、移除和配置浏览器扩展程序")}</div>
        </div>
        <button type="button" className="voice-soft-pill" onClick={() => setModal("extensions")}>
          {t("管理")}
        </button>
      </div>

      {/* 下载 (下载历史记录 navigates to Full Sub-Page: Image 9) */}
      <div className="settings-subhead notif-subhead" style={{ marginTop: 28 }}>
        {t("下载")}
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("下载位置")}</div>
          <div className="settings-row-desc">{cfg.downloadDir || t("系统下载文件夹")}</div>
        </div>
        <button type="button" className="voice-soft-pill" onClick={handlePickDownloadDir}>
          {t("更改")}
        </button>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("下载前询问保存位置")}</div>
          <div className="settings-row-desc">{t("对在内置浏览器中发起的下载显示保存对话框")}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.askBeforeDownload}
          className={`ios-switch ${cfg.askBeforeDownload ? "on" : ""}`}
          onClick={() => updateBrowserCfg({ askBeforeDownload: !cfg.askBeforeDownload })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("下载历史记录")}</div>
          <div className="settings-row-desc">{t("查看和管理从内置浏览器下载的文件")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => navigateSubPage("downloads")}
        >
          {t("管理")}
        </button>
      </div>

      {/* 浏览器权限 (Image 7 Rich Two-Line History Dropdown) */}
      <div className="settings-subhead notif-subhead" style={{ marginTop: 28 }}>
        {t("浏览器权限")}
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("网站设置")}</div>
          <div className="settings-row-desc">{t("管理内置浏览器中的摄像头和麦克风权限")}</div>
        </div>
        <button type="button" className="voice-soft-pill" onClick={() => setModal("siteSettings")}>
          {t("管理")}
        </button>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("历史记录")}</div>
          <div className="settings-row-desc">
            {t("选择 S.T.A.R.K. 是否可访问你的内置浏览器历史记录")}
          </div>
        </div>
        {renderSelect(
          "historyAccess",
          cfg.historyAccess,
          [
            {
              value: "always_ask",
              label: t("始终询问"),
              subtitle: t("访问历史记录前先询问"),
            },
            {
              value: "always_allow",
              label: t("始终允许"),
              subtitle: t("无需询问即可访问历史记录"),
            },
            {
              value: "never",
              label: t("禁用"),
              subtitle: t("不允许访问历史记录"),
            },
          ],
          (historyAccess) => updateBrowserCfg({ historyAccess }),
          false,
          true
        )}
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("默认使用网站工具")}</div>
          <div className="settings-row-desc">
            {t("允许 S.T.A.R.K. 发现并调用网站提供的工具（包括 WebMCP），除非你为某网站设置了其他权限")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.defaultWebTools}
          className={`ios-switch ${cfg.defaultWebTools ? "on" : ""}`}
          onClick={() => updateBrowserCfg({ defaultWebTools: !cfg.defaultWebTools })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 网站权限 Table */}
      <div className="browser-site-perms-header">
        <div>
          <div className="settings-row-label">{t("网站权限")}</div>
          <div className="settings-row-desc">{t("设置默认权限，并为特定网站添加例外规则")}</div>
        </div>
        <button
          type="button"
          className="notif-pill-btn"
          onClick={openAddRuleModal}
        >
          <Plus size={14} />
          <span>{t("添加")}</span>
        </button>
      </div>

      <div className="browser-perms-table">
        <div className="browser-perms-row head">
          <span>{t("网站或模式")}</span>
          <span>{t("浏览")}</span>
          <span>{t("下载")}</span>
          <span>{t("上传")}</span>
          <span className="browser-perms-arrows">
            <ChevronLeft size={13} />
            <ChevronRight size={13} />
          </span>
        </div>

        {/* Default row */}
        <div className="browser-perms-row">
          <span className="browser-perms-pattern">{t("默认")}</span>
          <span>
            {renderSelect(
              "def-browse",
              cfg.defaultSitePermissions.browse,
              permOptions,
              (browse) =>
                updateBrowserCfg({
                  defaultSitePermissions: { ...cfg.defaultSitePermissions, browse },
                }),
              true
            )}
          </span>
          <span>
            {renderSelect(
              "def-download",
              cfg.defaultSitePermissions.download,
              permOptions,
              (download) =>
                updateBrowserCfg({
                  defaultSitePermissions: { ...cfg.defaultSitePermissions, download },
                }),
              true
            )}
          </span>
          <span>
            {renderSelect(
              "def-upload",
              cfg.defaultSitePermissions.upload,
              permOptions,
              (upload) =>
                updateBrowserCfg({
                  defaultSitePermissions: { ...cfg.defaultSitePermissions, upload },
                }),
              true
            )}
          </span>
          <span />
        </div>

        {/* User-added exception rows */}
        {cfg.sitePermissions.map((rule) => (
          <div key={rule.id} className="browser-perms-row">
            <span className="browser-perms-pattern" title={rule.pattern}>
              {rule.pattern}
            </span>
            <span>
              {renderSelect(
                `${rule.id}-b`,
                rule.browse,
                permOptions,
                (browse) => updateSiteRule(rule.id, { browse }),
                true
              )}
            </span>
            <span>
              {renderSelect(
                `${rule.id}-d`,
                rule.download,
                permOptions,
                (download) => updateSiteRule(rule.id, { download }),
                true
              )}
            </span>
            <span>
              {renderSelect(
                `${rule.id}-u`,
                rule.upload,
                permOptions,
                (upload) => updateSiteRule(rule.id, { upload }),
                true
              )}
            </span>
            <button
              type="button"
              className="icon-btn"
              title={t("删除规则")}
              onClick={() => deleteSiteRule(rule.id)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
      <div className="browser-perms-footnote">{t("此处仅显示设置了自定义权限的网站")}</div>

      {/* 开发者模式 */}
      <div className="settings-subhead notif-subhead" style={{ marginTop: 32 }}>
        {t("开发者模式")}
      </div>

      <div className="settings-row-line notif-last-row">
        <div style={{ maxWidth: 540 }}>
          <div className="browser-risk-badge">
            <AlertCircle size={13.5} />
            <span>{t("风险升高")}</span>
          </div>
          <div className="settings-row-label">{t("启用完整 CDP 访问权限")}</div>
          <div className="settings-row-desc">
            {t(
              "允许 S.T.A.R.K. 在已连接的 Browser Use 会话中使用完整的 Chrome DevTools Protocol (CDP) 访问权限。完整 CDP 访问权限可让 S.T.A.R.K. 检查并控制敏感的浏览器内部功能，可能使你的数据面临风险。"
            )}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.cdpEnabled}
          className={`ios-switch ${cfg.cdpEnabled ? "on" : ""}`}
          onClick={() => updateBrowserCfg({ cdpEnabled: !cfg.cdpEnabled })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* --- Modals --- */}
      {modal === "links" && (
        <div className="voice-modal-overlay" onClick={() => setModal("none")}>
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("网页 URL 和链接打开位置")}</div>
              <button type="button" className="icon-btn" onClick={() => setModal("none")}>
                <X size={16} />
              </button>
            </div>
            {(
              [
                ["webLinksTarget", t("常规网页链接")],
                ["prLinksTarget", t("Pull Request 与代码审查链接")],
                ["extensionLinksTarget", t("扩展与预览链接")],
              ] as const
            ).map(([field, label]) => (
              <div key={field} className="settings-row-line">
                <div className="settings-row-label">{label}</div>
                <select
                  className="pill-select"
                  value={cfg[field]}
                  onChange={(e) => updateBrowserCfg({ [field]: e.target.value as "stark" | "system" })}
                >
                  <option value="stark">S.T.A.R.K.</option>
                  <option value="system">{t("默认浏览器")}</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {modal === "history" && (
        <div className="voice-modal-overlay" onClick={() => setModal("none")}>
          <div className="voice-modal-card" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("浏览历史记录")}</div>
              <div style={{ display: "flex", gap: 6 }}>
                {historyList.length > 0 && (
                  <button
                    type="button"
                    className="config-danger-soft-pill"
                    onClick={async () => {
                      await window.stark.browserClearHistory();
                      setHistoryList([]);
                    }}
                  >
                    {t("清空")}
                  </button>
                )}
                <button type="button" className="icon-btn" onClick={() => setModal("none")}>
                  <X size={16} />
                </button>
              </div>
            </div>
            {historyList.length === 0 ? (
              <div className="settings-row-desc" style={{ padding: "24px 0", textAlign: "center" }}>
                {t("暂无浏览历史记录")}
              </div>
            ) : (
              <div style={{ maxHeight: 360, overflowY: "auto" }}>
                {historyList.map((item) => (
                  <div key={item.id} className="settings-row-line">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        className="settings-row-label"
                        style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                      >
                        {item.title || item.url}
                      </div>
                      <div
                        className="settings-row-desc"
                        style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                      >
                        {item.url}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => window.stark.openExternal(item.url)}
                      >
                        <ExternalLink size={13.5} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={async () => {
                          const next = await window.stark.browserDeleteHistory(item.id);
                          setHistoryList(next);
                        }}
                      >
                        <Trash2 size={13.5} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {modal === "extensions" && (
        <div className="voice-modal-overlay" onClick={() => setModal("none")}>
          <div className="voice-modal-card" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("扩展程序管理器")}</div>
              <button type="button" className="icon-btn" onClick={() => setModal("none")}>
                <X size={16} />
              </button>
            </div>
            <div style={{ marginBottom: 12 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  const res = await window.stark.browserLoadExtension();
                  if (res?.ok && res.extensions) {
                    setExtensionsList(res.extensions);
                    onShowToast?.(t("已加载浏览器扩展程序"));
                  } else if (res?.error) {
                    onShowToast?.(res.error);
                  }
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Plus size={14} />
                  {t("加载已解压的扩展程序")}
                </span>
              </button>
            </div>
            {extensionsList.length === 0 ? (
              <div className="settings-row-desc" style={{ padding: "18px 0", textAlign: "center" }}>
                {t("暂未安装扩展程序")}
              </div>
            ) : (
              extensionsList.map((ext) => (
                <div key={ext.id} className="settings-row-line">
                  <div>
                    <div className="settings-row-label">
                      {ext.name} {ext.version ? `v${ext.version}` : ""}
                    </div>
                    <div className="settings-row-desc">{ext.description || ext.path}</div>
                  </div>
                  <button
                    type="button"
                    className="config-danger-soft-pill"
                    onClick={async () => {
                      const res = await window.stark.browserRemoveExtension(ext.id);
                      if (res?.ok && res.extensions) setExtensionsList(res.extensions);
                    }}
                  >
                    {t("移除")}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {modal === "siteSettings" && (
        <div className="voice-modal-overlay" onClick={() => setModal("none")}>
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("网站设置")}</div>
              <button type="button" className="icon-btn" onClick={() => setModal("none")}>
                <X size={16} />
              </button>
            </div>
            {(
              [
                ["camera", t("摄像头")],
                ["microphone", t("麦克风")],
                ["notifications", t("网站通知")],
                ["geolocation", t("地理位置")],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="settings-row-line">
                <div className="settings-row-label">{label}</div>
                <select
                  className="pill-select"
                  value={cfg.siteSettings[k]}
                  onChange={(e) =>
                    updateBrowserCfg({
                      siteSettings: {
                        ...cfg.siteSettings,
                        [k]: e.target.value as "ask" | "allow" | "block",
                      },
                    })
                  }
                >
                  <option value="ask">{t("询问")}</option>
                  <option value="allow">{t("允许")}</option>
                  <option value="block">{t("禁止")}</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Image 8: Exact 添加网站权限 Modal */}
      {modal === "addRule" && (
        <div className="voice-modal-overlay" onClick={() => setModal("none")}>
          <div
            className="browser-add-rule-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="browser-add-rule-head">
              <div>
                <div className="browser-add-rule-title">{t("添加网站权限")}</div>
                <div className="browser-add-rule-sub">
                  {t("选择 S.T.A.R.K. 在网站上的访问权限")}
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setModal("none")}>
                <X size={17} />
              </button>
            </div>

            <div className="browser-rule-field">
              <div className="browser-rule-field-label">{t("网站")}</div>
              <input
                autoFocus
                className="browser-rule-input"
                placeholder="https://example.com"
                value={rulePattern}
                onChange={(e) => setRulePattern(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && rulePattern.trim()) handleAddSiteRule();
                }}
              />
            </div>

            {renderRuleModalDropdown("browse", t("浏览"), ruleBrowse, setRuleBrowse)}

            {ruleMoreOpen && (
              <>
                {renderRuleModalDropdown("download", t("下载"), ruleDownload, setRuleDownload)}
                {renderRuleModalDropdown("upload", t("上传"), ruleUpload, setRuleUpload)}
              </>
            )}

            <div className="browser-add-rule-footer">
              <button
                type="button"
                className="browser-more-opts-btn"
                onClick={() => setRuleMoreOpen((v) => !v)}
              >
                {ruleMoreOpen ? t("收起选项") : t("更多选项")}
              </button>
              <div className="browser-add-rule-btns">
                <button
                  type="button"
                  className="browser-rule-cancel-btn"
                  onClick={() => setModal("none")}
                >
                  {t("取消")}
                </button>
                <button
                  type="button"
                  className="browser-rule-submit-btn"
                  disabled={!rulePattern.trim()}
                  onClick={handleAddSiteRule}
                >
                  {t("添加")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
