import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy, Download, Search } from "lucide-react";
import type {
  AppearanceConfig,
  AppearanceProfile,
  DesktopState,
  EffectiveTheme,
  ThemeMode,
} from "../types";
import {
  ACCENT_PRESETS,
  CODE_FONT_CATALOG,
  DEFAULT_APPEARANCE_CONFIG,
  DEFAULT_APPEARANCE_PROFILE,
  THEME_PRESETS,
  UI_FONT_CATALOG,
  clampNum,
  findFontMeta,
  getActiveAppearanceProfile,
  normalizeAppearanceConfig,
  normalizeHex,
  resolveEffectiveColors,
} from "../appearance/catalog";
import type { FontOptionMeta } from "../appearance/catalog";
import { ensureWebfontLoaded } from "./AppearanceRuntimeController";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { useI18n } from "../i18n";

interface AppearanceVisualSectionProps {
  desktopState: DesktopState;
  effectiveTheme: EffectiveTheme;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onChangeTheme: (t: ThemeMode) => void;
}

const WEIGHT_OPTIONS: Array<{ value: number; labelKey: string }> = [
  { value: 300, labelKey: "细体" },
  { value: 400, labelKey: "常规体" },
  { value: 500, labelKey: "中等" },
  { value: 600, labelKey: "半粗" },
];

const FONT_CATEGORY_ORDER: Array<{ id: FontOptionMeta["category"]; labelKey: string }> = [
  { id: "system", labelKey: "系统默认" },
  { id: "chinese", labelKey: "中文字体" },
  { id: "sans", labelKey: "现代无衬线" },
  { id: "serif", labelKey: "优雅衬线" },
  { id: "display", labelKey: "手写与个性" },
  { id: "mono", labelKey: "编程等宽" },
];

const MiniWindowPreview: React.FC<{ variant: "system" | "light" | "dark" }> = ({ variant }) => {
  const renderHalf = (isDark: boolean) => (
    <div className={`mini-win-pane ${isDark ? "dark" : "light"}`}>
      <div className="mini-win-sidebar">
        <span className="mini-win-dot" />
        <span className="mini-win-bar short" />
        <span className="mini-win-bar" />
        <span className="mini-win-bar short" />
      </div>
      <div className="mini-win-main">
        <span className="mini-win-line wide" />
        <span className="mini-win-line accent" />
        <span className="mini-win-line mid" />
        <span className="mini-win-line accent short" />
        <span className="mini-win-pill" />
      </div>
    </div>
  );

  if (variant === "system") {
    return (
      <div className="mini-win-split">
        <div className="mini-win-half left">{renderHalf(false)}</div>
        <div className="mini-win-half right">{renderHalf(true)}</div>
      </div>
    );
  }
  return renderHalf(variant === "dark");
};

const FontPickerPill: React.FC<{
  value: string;
  catalog: FontOptionMeta[];
  allowSameAsUi?: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onClose: () => void;
}> = ({ value, catalog, allowSameAsUi = false, isOpen, onToggle, onSelect, onClose }) => {
  const { t } = useI18n();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!isOpen) setQuery("");
  }, [isOpen]);

  const currentLabel = useMemo(() => {
    if (allowSameAsUi && value === "same") return t("与界面字体相同");
    const found = catalog.find((f) => f.id === value);
    return found ? t(found.label) : t("系统");
  }, [allowSameAsUi, value, catalog, t]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? catalog.filter(
          (f) =>
            f.label.toLowerCase().includes(q) ||
            f.id.toLowerCase().includes(q) ||
            (f.sample || "").toLowerCase().includes(q)
        )
      : catalog;
    return FONT_CATEGORY_ORDER.map((cat) => ({
      ...cat,
      items: filtered.filter((f) => f.category === cat.id),
    })).filter((g) => g.items.length > 0);
  }, [catalog, query]);

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        className={`appearance-pill-btn ${isOpen ? "open" : ""}`}
        onClick={onToggle}
      >
        <span className="appearance-pill-text">{currentLabel}</span>
        <ChevronDown size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
      </button>

      {isOpen && (
        <div className="popover-menu appearance-font-popover">
          <div className="appearance-font-search">
            <Search size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            <input
              autoFocus
              className="sidebar-search-input"
              placeholder={t("搜索字体（共 {n} 款免费/开源与系统字体）", { n: catalog.length })}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="appearance-font-list">
            {allowSameAsUi && !query.trim() && (
              <button
                type="button"
                className={`appearance-font-item ${value === "same" ? "active" : ""}`}
                onClick={() => {
                  onSelect("same");
                  onClose();
                }}
              >
                <div className="appearance-font-item-main">
                  <span className="appearance-font-item-name">{t("与界面字体相同")}</span>
                </div>
                {value === "same" && <Check size={14} style={{ color: "var(--accent-blue)", flexShrink: 0 }} />}
              </button>
            )}

            {grouped.map((g) => (
              <div key={g.id} className="appearance-font-group">
                <div className="appearance-font-group-title">{t(g.labelKey)}</div>
                {g.items.map((item) => {
                  const selected = value === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`appearance-font-item ${selected ? "active" : ""}`}
                      onMouseEnter={() => ensureWebfontLoaded(item.cssUrl)}
                      onFocus={() => ensureWebfontLoaded(item.cssUrl)}
                      onClick={() => {
                        ensureWebfontLoaded(item.cssUrl);
                        onSelect(item.id);
                        onClose();
                      }}
                    >
                      <div className="appearance-font-item-main">
                        <div className="appearance-font-item-top">
                          <span className="appearance-font-item-name" style={{ fontFamily: item.family }}>
                            {t(item.label)}
                          </span>
                          <span className={`appearance-font-tag ${item.source}`}>
                            {item.source === "free-oss" ? t("开源免费") : "macOS"}
                          </span>
                        </div>
                        {item.sample && (
                          <span className="appearance-font-item-sample" style={{ fontFamily: item.family }}>
                            {item.sample}
                          </span>
                        )}
                      </div>
                      {selected && <Check size={14} style={{ color: "var(--accent-blue)", flexShrink: 0 }} />}
                    </button>
                  );
                })}
              </div>
            ))}

            {grouped.length === 0 && (
              <div className="appearance-font-empty">{t("未找到匹配的字体")}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const AppearanceVisualSection: React.FC<AppearanceVisualSectionProps> = ({
  desktopState,
  effectiveTheme,
  onUpdateState,
  onChangeTheme,
}) => {
  const { t } = useI18n();
  const cfg = useMemo(
    () => normalizeAppearanceConfig(desktopState.appearance),
    [desktopState.appearance]
  );
  const activeProfile = useMemo(
    () => getActiveAppearanceProfile(cfg, effectiveTheme),
    [cfg, effectiveTheme]
  );
  const resolvedColors = useMemo(
    () => resolveEffectiveColors(activeProfile, effectiveTheme),
    [activeProfile, effectiveTheme]
  );

  const [openMenu, setOpenMenu] = useState<string>("none");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [copiedTheme, setCopiedTheme] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importDraft, setImportDraft] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [bgDraft, setBgDraft] = useState(resolvedColors.bg);
  const [fgDraft, setFgDraft] = useState(resolvedColors.fg);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setBgDraft(resolvedColors.bg);
  }, [resolvedColors.bg]);

  useEffect(() => {
    setFgDraft(resolvedColors.fg);
  }, [resolvedColors.fg]);

  useEffect(() => {
    if (openMenu === "none") return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu("none");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu("none");
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  const updateAppearance = (patch: Partial<AppearanceConfig>) => {
    onUpdateState({
      appearance: {
        ...cfg,
        ...patch,
      },
    });
  };

  const updateProfile = (patch: Partial<AppearanceProfile>) => {
    if (cfg.separateLightDark) {
      if (effectiveTheme === "dark") {
        updateAppearance({
          darkProfile: { ...activeProfile, ...patch },
        });
      } else {
        updateAppearance({
          lightProfile: { ...activeProfile, ...patch },
        });
      }
    } else {
      updateAppearance({
        profile: { ...activeProfile, ...patch },
      });
    }
  };

  const activePresetMeta =
    THEME_PRESETS.find((p) => p.id === activeProfile.themePreset) || THEME_PRESETS[0];

  const activeAccentMeta = ACCENT_PRESETS.find(
    (a) => a.id.toLowerCase() === (activeProfile.accentColor || "default").toLowerCase()
  );
  const accentLabel = activeAccentMeta
    ? t(activeAccentMeta.label)
    : activeProfile.accentColor.toUpperCase();

  const weightLabel = (w: number) => {
    const item = WEIGHT_OPTIONS.find((o) => o.value === w) || WEIGHT_OPTIONS[1];
    return t(item.labelKey);
  };

  const handleCopyTheme = async () => {
    const exportPayload = {
      name: activePresetMeta.name,
      mode: effectiveTheme,
      profile: activeProfile,
      uiFontSize: cfg.uiFontSize,
      contentFontSize: cfg.contentFontSize,
      codeFontSize: cfg.codeFontSize,
      fontSmoothing: cfg.fontSmoothing,
    };
    await window.stark.copyText(JSON.stringify(exportPayload, null, 2)).catch(() => {});
    setCopiedTheme(true);
    window.setTimeout(() => setCopiedTheme(false), 1600);
  };

  const handleApplyImport = () => {
    try {
      const parsed = JSON.parse(importDraft.trim());
      const incomingProfile = parsed?.profile || parsed;
      const patch: Partial<AppearanceProfile> = {};
      if (typeof incomingProfile?.themePreset === "string") patch.themePreset = incomingProfile.themePreset;
      if (typeof incomingProfile?.accentColor === "string") patch.accentColor = incomingProfile.accentColor;
      if (typeof incomingProfile?.bgColor === "string") patch.bgColor = normalizeHex(incomingProfile.bgColor) || "";
      if (typeof incomingProfile?.fgColor === "string") patch.fgColor = normalizeHex(incomingProfile.fgColor) || "";
      if (typeof incomingProfile?.uiFont === "string") patch.uiFont = incomingProfile.uiFont;
      if (typeof incomingProfile?.contentFont === "string") patch.contentFont = incomingProfile.contentFont;
      if (typeof incomingProfile?.codeFont === "string") patch.codeFont = incomingProfile.codeFont;
      if (typeof incomingProfile?.uiFontWeight === "number") patch.uiFontWeight = incomingProfile.uiFontWeight;
      if (typeof incomingProfile?.contentFontWeight === "number") patch.contentFontWeight = incomingProfile.contentFontWeight;
      if (typeof incomingProfile?.codeFontWeight === "number") patch.codeFontWeight = incomingProfile.codeFontWeight;

      const nextCfg: Partial<AppearanceConfig> = {};
      if (typeof parsed?.uiFontSize === "number") nextCfg.uiFontSize = clampNum(parsed.uiFontSize, 11, 20, cfg.uiFontSize);
      if (typeof parsed?.contentFontSize === "number") nextCfg.contentFontSize = clampNum(parsed.contentFontSize, 12, 22, cfg.contentFontSize);
      if (typeof parsed?.codeFontSize === "number") nextCfg.codeFontSize = clampNum(parsed.codeFontSize, 10, 20, cfg.codeFontSize);
      if (typeof parsed?.fontSmoothing === "boolean") nextCfg.fontSmoothing = parsed.fontSmoothing;

      if (cfg.separateLightDark) {
        if (effectiveTheme === "dark") nextCfg.darkProfile = { ...activeProfile, ...patch };
        else nextCfg.lightProfile = { ...activeProfile, ...patch };
      } else {
        nextCfg.profile = { ...activeProfile, ...patch };
      }
      updateAppearance(nextCfg);
      setImportError(null);
      setImportDraft("");
      setImportOpen(false);
    } catch {
      setImportError(t("JSON 格式无效，请粘贴通过复制按钮导出的主题配置"));
    }
  };

  const handleResetDefaults = () => {
    onUpdateState({
      appearance: {
        ...DEFAULT_APPEARANCE_CONFIG,
        profile: { ...DEFAULT_APPEARANCE_PROFILE },
      },
    });
    setOpenMenu("none");
  };

  const renderWeightDropdown = (
    menuKey: string,
    val: number,
    onChangeVal: (w: number) => void
  ) => (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        className={`appearance-pill-btn compact ${openMenu === menuKey ? "open" : ""}`}
        onClick={() => setOpenMenu((m) => (m === menuKey ? "none" : menuKey))}
      >
        <span>{weightLabel(val)}</span>
        <ChevronDown size={13} style={{ color: "var(--text-muted)" }} />
      </button>
      {openMenu === menuKey && (
        <div className="popover-menu" style={{ right: 0, width: 132 }}>
          {WEIGHT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="menu-item"
              onClick={() => {
                onChangeVal(opt.value);
                setOpenMenu("none");
              }}
            >
              <span style={{ fontWeight: opt.value }}>{t(opt.labelKey)}</span>
              {val === opt.value && <Check size={13.5} style={{ color: "var(--accent-blue)" }} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div ref={rootRef} className="appearance-visual-root">
      <div className="settings-subhead" style={{ marginTop: 10 }}>
        {t("视觉风格")}
        {cfg.separateLightDark && (
          <span className="appearance-mode-chip">
            {effectiveTheme === "dark" ? t("当前编辑：深色模式") : t("当前编辑：浅色模式")}
          </span>
        )}
      </div>

      {/* 1. 颜色模式 (3 miniature window preview cards — Image 1) */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("颜色模式")}</div>
          <div className="settings-row-desc">{t("使用浅色或深色模式，或跟随系统设置")}</div>
        </div>
        <div className="codex-color-mode-grid">
          {(
            [
              { id: "system" as const, title: t("跟随系统") },
              { id: "light" as const, title: t("浅色模式") },
              { id: "dark" as const, title: t("深色模式") },
            ]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`codex-color-mode-card ${desktopState.theme === opt.id ? "active" : ""}`}
              onClick={() => onChangeTheme(opt.id)}
              title={opt.title}
              aria-label={opt.title}
            >
              <MiniWindowPreview variant={opt.id} />
            </button>
          ))}
        </div>
      </div>

      {/* 2. 高对比度模式 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("高对比度模式")}</div>
          <div className="settings-row-desc">{t("让颜色较淡的文本、图标和控件更清晰易辨")}</div>
        </div>
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className={`appearance-pill-btn ${openMenu === "contrast" ? "open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "contrast" ? "none" : "contrast"))}
          >
            <span>
              {cfg.highContrast === "on"
                ? t("开启")
                : cfg.highContrast === "off"
                  ? t("关闭")
                  : t("系统")}
            </span>
            <ChevronDown size={13.5} style={{ color: "var(--text-muted)" }} />
          </button>
          {openMenu === "contrast" && (
            <div className="popover-menu" style={{ right: 0, width: 136 }}>
              {(
                [
                  { id: "system" as const, label: t("系统") },
                  { id: "on" as const, label: t("开启") },
                  { id: "off" as const, label: t("关闭") },
                ]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    updateAppearance({ highContrast: opt.id });
                    setOpenMenu("none");
                  }}
                >
                  <span>{opt.label}</span>
                  {cfg.highContrast === opt.id && (
                    <Check size={13.5} style={{ color: "var(--accent-blue)" }} />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 3. 主题 (Import + Copy + Preset Pill — Image 1) */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("主题")}</div>
          <div className="settings-row-desc">{t("先选择一个预设，再调整其颜色和字体")}</div>
        </div>
        <div className="appearance-theme-controls">
          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => {
              setImportError(null);
              setImportOpen((v) => !v);
            }}
            title={t("导入主题 JSON")}
          >
            <Download size={14.5} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            onClick={handleCopyTheme}
            title={t("复制当前主题 JSON")}
          >
            {copiedTheme ? (
              <Check size={14.5} strokeWidth={2} style={{ color: "var(--diff-add-fg)" }} />
            ) : (
              <Copy size={14.5} strokeWidth={1.7} />
            )}
          </button>

          <div style={{ position: "relative" }}>
            <button
              type="button"
              className={`appearance-pill-btn wide ${openMenu === "theme" ? "open" : ""}`}
              onClick={() => setOpenMenu((m) => (m === "theme" ? "none" : "theme"))}
            >
              <span className="appearance-aa-badge" style={{ color: resolvedColors.accent, background: `${resolvedColors.accent}1A` }}>
                Aa
              </span>
              <span className="appearance-pill-text">{activePresetMeta.name}</span>
              <ChevronDown size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            </button>

            {openMenu === "theme" && (
              <div className="popover-menu appearance-theme-popover">
                {THEME_PRESETS.map((preset) => {
                  const pal = effectiveTheme === "dark" ? preset.dark : preset.light;
                  const selected = activeProfile.themePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`appearance-theme-item ${selected ? "active" : ""}`}
                      onClick={() => {
                        updateProfile({
                          themePreset: preset.id,
                          bgColor: "",
                          fgColor: "",
                          accentColor: "default",
                        });
                        setOpenMenu("none");
                      }}
                    >
                      <span
                        className="appearance-theme-swatch"
                        style={{ background: pal.bg, color: pal.fg, borderColor: `${pal.fg}28` }}
                      >
                        <span style={{ color: pal.accent, fontWeight: 700, fontSize: 10 }}>Aa</span>
                      </span>
                      <span className="appearance-theme-name">{preset.name}</span>
                      {selected && (
                        <Check size={14} style={{ color: "var(--accent-blue)", flexShrink: 0 }} />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {importOpen && (
        <div className="appearance-import-box">
          <textarea
            className="appearance-import-textarea"
            rows={4}
            placeholder={t("粘贴导出的主题 JSON 配置...")}
            value={importDraft}
            onChange={(e) => setImportDraft(e.target.value)}
          />
          {importError && <div className="dock-icon-error" style={{ marginTop: 6 }}>{importError}</div>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setImportOpen(false);
                setImportError(null);
              }}
            >
              {t("取消")}
            </button>
            <button type="button" className="btn-primary" onClick={handleApplyImport}>
              {t("应用主题")}
            </button>
          </div>
        </div>
      )}

      {/* 4. 强调色 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("强调色")}</div>
          <div className="settings-row-desc">{t("设置高亮显示和选中控件的颜色")}</div>
        </div>
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className={`appearance-pill-btn ${openMenu === "accent" ? "open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "accent" ? "none" : "accent"))}
          >
            <span className="appearance-color-dot" style={{ background: resolvedColors.accent }} />
            <span>{accentLabel}</span>
            <ChevronDown size={13.5} style={{ color: "var(--text-muted)" }} />
          </button>

          {openMenu === "accent" && (
            <div className="popover-menu" style={{ right: 0, width: 204, padding: 6 }}>
              {ACCENT_PRESETS.map((item) => {
                const selected =
                  (activeProfile.accentColor || "default").toLowerCase() === item.id.toLowerCase();
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      updateProfile({ accentColor: item.id });
                      setOpenMenu("none");
                    }}
                  >
                    <span className="menu-item-left">
                      <span className="appearance-color-dot" style={{ background: item.color }} />
                      <span>{t(item.label)}</span>
                    </span>
                    {selected && <Check size={13.5} style={{ color: "var(--accent-blue)" }} />}
                  </button>
                );
              })}
              <div className="menu-divider" />
              <label className="menu-item" style={{ cursor: "pointer" }}>
                <span className="menu-item-left">
                  <span
                    className="appearance-color-dot"
                    style={{
                      background:
                        "conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)",
                    }}
                  />
                  <span>{t("自定义颜色...")}</span>
                </span>
                <input
                  type="color"
                  className="appearance-hidden-color-input"
                  value={resolvedColors.accent}
                  onChange={(e) => updateProfile({ accentColor: e.target.value.toUpperCase() })}
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* 5. 背景 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("背景")}</div>
          <div className="settings-row-desc">{t("设置应用内容的背景颜色")}</div>
        </div>
        <div className="appearance-hex-pill">
          <label className="appearance-swatch-trigger" title={t("点击选择颜色")}>
            <span className="appearance-color-dot bordered" style={{ background: resolvedColors.bg }} />
            <input
              type="color"
              className="appearance-hidden-color-input"
              value={resolvedColors.bg}
              onChange={(e) => {
                const hex = e.target.value.toUpperCase();
                setBgDraft(hex);
                updateProfile({ bgColor: hex });
              }}
            />
          </label>
          <input
            className="appearance-hex-input"
            value={bgDraft}
            maxLength={7}
            spellCheck={false}
            onChange={(e) => {
              const raw = e.target.value.toUpperCase();
              setBgDraft(raw);
              const valid = normalizeHex(raw);
              if (valid) updateProfile({ bgColor: valid });
            }}
            onBlur={() => {
              const valid = normalizeHex(bgDraft);
              if (valid) {
                setBgDraft(valid);
                updateProfile({ bgColor: valid });
              } else {
                setBgDraft(resolvedColors.bg);
              }
            }}
          />
        </div>
      </div>

      {/* 6. 前景 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("前景")}</div>
          <div className="settings-row-desc">{t("选择主要文本颜色")}</div>
        </div>
        <div className="appearance-hex-pill">
          <label className="appearance-swatch-trigger" title={t("点击选择颜色")}>
            <span className="appearance-color-dot bordered" style={{ background: resolvedColors.fg }} />
            <input
              type="color"
              className="appearance-hidden-color-input"
              value={resolvedColors.fg}
              onChange={(e) => {
                const hex = e.target.value.toUpperCase();
                setFgDraft(hex);
                updateProfile({ fgColor: hex });
              }}
            />
          </label>
          <input
            className="appearance-hex-input"
            value={fgDraft}
            maxLength={7}
            spellCheck={false}
            onChange={(e) => {
              const raw = e.target.value.toUpperCase();
              setFgDraft(raw);
              const valid = normalizeHex(raw);
              if (valid) updateProfile({ fgColor: valid });
            }}
            onBlur={() => {
              const valid = normalizeHex(fgDraft);
              if (valid) {
                setFgDraft(valid);
                updateProfile({ fgColor: valid });
              } else {
                setFgDraft(resolvedColors.fg);
              }
            }}
          />
        </div>
      </div>

      {/* 7. 字体 (UI Font — 30+ diverse open-source & system fonts) */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("字体")}</div>
          <div className="settings-row-desc">{t("设置菜单和控件的字体")}</div>
        </div>
        <FontPickerPill
          value={activeProfile.uiFont}
          catalog={UI_FONT_CATALOG}
          isOpen={openMenu === "ui-font"}
          onToggle={() => setOpenMenu((m) => (m === "ui-font" ? "none" : "ui-font"))}
          onSelect={(fontId) => updateProfile({ uiFont: fontId })}
          onClose={() => setOpenMenu("none")}
        />
      </div>

      {/* 8. 高级 (Collapsible Advanced section — Images 2 & 3) */}
      <div className="appearance-adv-header">
        <button
          type="button"
          className="appearance-adv-toggle"
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          <span>{t("高级")}</span>
          {advancedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>

        {advancedOpen && (
          <button
            type="button"
            className="appearance-reset-btn"
            onClick={handleResetDefaults}
          >
            {t("重置为默认设置")}
          </button>
        )}
      </div>

      {advancedOpen && (
        <div className="appearance-adv-body">
          {/* 界面字号 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("界面字号")}</div>
              <div className="settings-row-desc">{t("调整 S.T.A.R.K. 的基础字号")}</div>
            </div>
            <div className="appearance-num-wrap">
              <input
                type="number"
                className="appearance-num-input"
                min={11}
                max={20}
                value={cfg.uiFontSize}
                onChange={(e) =>
                  updateAppearance({ uiFontSize: clampNum(e.target.value, 11, 20, cfg.uiFontSize) })
                }
              />
              <span className="appearance-num-unit">px</span>
            </div>
          </div>

          {/* 内容字体大小 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("内容字体大小")}</div>
              <div className="settings-row-desc">{t("调整页面和聊天消息使用的基础字号")}</div>
            </div>
            <div className="appearance-num-wrap">
              <input
                type="number"
                className="appearance-num-input"
                min={12}
                max={22}
                value={cfg.contentFontSize}
                onChange={(e) =>
                  updateAppearance({
                    contentFontSize: clampNum(e.target.value, 12, 22, cfg.contentFontSize),
                  })
                }
              />
              <span className="appearance-num-unit">px</span>
            </div>
          </div>

          {/* 代码字体大小 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("代码字体大小")}</div>
              <div className="settings-row-desc">{t("调整聊天和差异视图中代码使用的基础字号")}</div>
            </div>
            <div className="appearance-num-wrap">
              <input
                type="number"
                className="appearance-num-input"
                min={10}
                max={20}
                value={cfg.codeFontSize}
                onChange={(e) =>
                  updateAppearance({
                    codeFontSize: clampNum(e.target.value, 10, 20, cfg.codeFontSize),
                  })
                }
              />
              <span className="appearance-num-unit">px</span>
            </div>
          </div>

          {/* 减少动态效果 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("减少动态效果")}</div>
              <div className="settings-row-desc">{t("减少动画效果或匹配系统设置")}</div>
            </div>
            <PillSegmentedControl<"system" | "on" | "off">
              size="sm"
              value={cfg.reduceMotion}
              onChange={(v) => updateAppearance({ reduceMotion: v })}
              options={[
                { value: "system", label: t("系统") },
                { value: "on", label: t("开启") },
                { value: "off", label: t("关闭") },
              ]}
            />
          </div>

          {/* 分别设置浅色和深色模式 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("分别设置浅色和深色模式")}</div>
              <div className="settings-row-desc">{t("分别选择各自的主题、颜色和字体")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.separateLightDark}
              className={`ios-switch ${cfg.separateLightDark ? "on" : ""}`}
              onClick={() => {
                const next = !cfg.separateLightDark;
                if (next) {
                  updateAppearance({
                    separateLightDark: true,
                    lightProfile: cfg.lightProfile || { ...cfg.profile },
                    darkProfile: cfg.darkProfile || { ...cfg.profile },
                  });
                } else {
                  updateAppearance({
                    separateLightDark: false,
                    profile: { ...activeProfile },
                  });
                }
              }}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          {/* 界面字体样式 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("界面字体样式")}</div>
              <div className="settings-row-desc">{t("调整界面文字的粗细和样式")}</div>
            </div>
            {renderWeightDropdown("ui-weight", activeProfile.uiFontWeight, (w) =>
              updateProfile({ uiFontWeight: w })
            )}
          </div>

          {/* 内容字体 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("内容字体")}</div>
              <div className="settings-row-desc">{t("设置聊天消息和页面的字体")}</div>
            </div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <FontPickerPill
                value={activeProfile.contentFont}
                catalog={UI_FONT_CATALOG}
                allowSameAsUi
                isOpen={openMenu === "content-font"}
                onToggle={() => setOpenMenu((m) => (m === "content-font" ? "none" : "content-font"))}
                onSelect={(fontId) => updateProfile({ contentFont: fontId })}
                onClose={() => setOpenMenu("none")}
              />
              {renderWeightDropdown("content-weight", activeProfile.contentFontWeight, (w) =>
                updateProfile({ contentFontWeight: w })
              )}
            </div>
          </div>

          {/* 代码字体 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("代码字体")}</div>
              <div className="settings-row-desc">{t("设置代码字体")}</div>
            </div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <FontPickerPill
                value={activeProfile.codeFont}
                catalog={CODE_FONT_CATALOG}
                isOpen={openMenu === "code-font"}
                onToggle={() => setOpenMenu((m) => (m === "code-font" ? "none" : "code-font"))}
                onSelect={(fontId) => updateProfile({ codeFont: fontId })}
                onClose={() => setOpenMenu("none")}
              />
              {renderWeightDropdown("code-weight", activeProfile.codeFontWeight, (w) =>
                updateProfile({ codeFontWeight: w })
              )}
            </div>
          </div>

          {/* 半透明侧边栏 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("半透明侧边栏")}</div>
              <div className="settings-row-desc">{t("让背景透过侧边栏显示")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.translucentSidebar}
              className={`ios-switch ${cfg.translucentSidebar ? "on" : ""}`}
              onClick={() => updateAppearance({ translucentSidebar: !cfg.translucentSidebar })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          {/* 智能标点 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("智能标点")}</div>
              <div className="settings-row-desc">{t("在输入时自动设置引号、破折号、省略号、箭头和数学符号的格式")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.smartPunctuation}
              className={`ios-switch ${cfg.smartPunctuation ? "on" : ""}`}
              onClick={() => updateAppearance({ smartPunctuation: !cfg.smartPunctuation })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          {/* 页面全宽显示 */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("页面全宽显示")}</div>
              <div className="settings-row-desc">{t("以全宽显示页面，仅影响你的视图")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.fullWidthPages}
              className={`ios-switch ${cfg.fullWidthPages ? "on" : ""}`}
              onClick={() => updateAppearance({ fullWidthPages: !cfg.fullWidthPages })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          {/* 字体平滑 (Image 2) */}
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("字体平滑")}</div>
              <div className="settings-row-desc">{t("使用 macOS 原生字体抗锯齿")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.fontSmoothing}
              className={`ios-switch ${cfg.fontSmoothing ? "on" : ""}`}
              onClick={() => updateAppearance({ fontSmoothing: !cfg.fontSmoothing })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>
        </div>
      )}

      {/* Subtle live font preview strip so font/color choices feel immediate */}
      <div className="appearance-live-tip" style={{ display: "none" }}>
        {findFontMeta(activeProfile.uiFont).label}
      </div>
    </div>
  );
};
