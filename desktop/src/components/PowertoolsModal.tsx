import React, { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Gauge,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import type {
  PowertoolsBeamTheme,
  PowertoolsBubbleTint,
  PowertoolsConfig,
  PowertoolsFullState,
  PowertoolsUpdateCheckResult,
} from "../types";
import {
  BEAM_THEME_PRESETS,
  POWERTOOLS_THEME_PRESETS,
  PowertoolsOrbCanvas,
  type PowertoolsOrbMode,
} from "./PowertoolsRuntime";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { useI18n } from "../i18n";

interface PowertoolsModalProps {
  open: boolean;
  onClose: () => void;
  pluginEnabled: boolean;
  onTogglePlugin: (enabled: boolean) => Promise<void>;
  state: PowertoolsFullState;
  updateCheck: PowertoolsUpdateCheckResult | null;
  onSaveConfig: (patch: Partial<PowertoolsConfig>) => Promise<void>;
  onSaveCss: (css: string) => Promise<void>;
  onCheckUpdate: (channel?: "stable" | "beta") => Promise<PowertoolsUpdateCheckResult | null>;
  onApplyUpdate: (channel?: "stable" | "beta") => Promise<boolean>;
  onShowToast: (msg: string) => void;
}

const BUBBLE_TINT_OPTIONS: Array<{ id: PowertoolsBubbleTint; label: string; dot: string }> = [
  { id: "default", label: "默认蓝", dot: "#eaf1fb" },
  { id: "terracotta", label: "赤陶暖橘", dot: "#f4cbb8" },
  { id: "emerald", label: "翡翠青绿", dot: "#bcecd9" },
  { id: "violet", label: "极光浅紫", dot: "#d9cbfc" },
  { id: "amber", label: "琥珀暖黄", dot: "#fce1a6" },
];

const ORB_DEMO_MODES: PowertoolsOrbMode[] = [
  "solving",
  "searching",
  "working",
  "composing",
  "connecting",
];

export const PowertoolsModal: React.FC<PowertoolsModalProps> = ({
  open,
  onClose,
  pluginEnabled,
  onTogglePlugin,
  state,
  updateCheck,
  onSaveConfig,
  onSaveCss,
  onCheckUpdate,
  onApplyUpdate,
  onShowToast,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<"appearance" | "motion" | "telemetry" | "updates">("appearance");
  const [cssDraft, setCssDraft] = useState(state.customCss || "");
  const [uiFontDraft, setUiFontDraft] = useState(state.config.customFontFamily || "");
  const [codeFontDraft, setCodeFontDraft] = useState(state.config.codeFontFamily || "");
  const [savingCss, setSavingCss] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [demoOrbIdx, setDemoOrbIdx] = useState(1);

  useEffect(() => {
    if (open) {
      setCssDraft(state.customCss || "");
      setUiFontDraft(state.config.customFontFamily || "");
      setCodeFontDraft(state.config.codeFontFamily || "");
    }
  }, [open, state.customCss, state.config.customFontFamily, state.config.codeFontFamily]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const cfg = state.config;
  const meta = state.meta;
  const latest = updateCheck?.release || meta.latestRelease;
  const hasUpdate = Boolean(updateCheck?.hasUpdate);

  const renderSwitchRow = (
    title: string,
    desc: string,
    checked: boolean,
    onChange: (next: boolean) => void
  ) => (
    <div className="pt-setting-row">
      <div className="pt-setting-info">
        <div className="pt-setting-title">{title}</div>
        <div className="pt-setting-desc">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={`ios-switch ${checked ? "on" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className="ios-switch-thumb" />
      </button>
    </div>
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="pt-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="pt-modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <div className="pt-brand-badge">
              <Sparkles size={18} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 15.5, fontWeight: 650 }}>S.T.A.R.K. Powertools</span>
                <span className="pt-ver-pill">v{meta.installedVersion || "2.20.27"}</span>
                {hasUpdate && updateCheck?.latestVersion && (
                  <span className="pt-update-badge">新版本 v{updateCheck.latestVersion}</span>
                )}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 1 }}>
                {t("基于 WhiteBr1ck/agy-powertools 原生适配 · 支持上游 GitHub Releases 自动更新")}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              role="switch"
              aria-checked={pluginEnabled}
              className={`ios-switch ${pluginEnabled ? "on" : ""}`}
              onClick={() => onTogglePlugin(!pluginEnabled)}
              title={pluginEnabled ? "已启用 Powertools" : "已关闭 Powertools"}
            >
              <span className="ios-switch-thumb" />
            </button>
            <button className="profile-modal-close" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="pt-modal-tabs">
          <PillSegmentedControl
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              {
                value: "appearance",
                label: (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Palette size={13.5} />
                    <span>{t("外观与主题")}</span>
                  </span>
                ),
              },
              {
                value: "motion",
                label: (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Wand2 size={13.5} />
                    <span>{t("动效与侧栏")}</span>
                  </span>
                ),
              },
              {
                value: "telemetry",
                label: (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Gauge size={13.5} />
                    <span>{t("统计与输入")}</span>
                  </span>
                ),
              },
              {
                value: "updates",
                label: (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <RefreshCw size={13.5} />
                    <span>{t(hasUpdate ? "关于与更新 ●" : "关于与更新")}</span>
                  </span>
                ),
              },
            ]}
          />
        </div>

        {/* Content Body */}
        <div className="pt-modal-body">
          {!pluginEnabled && (
            <div className="pt-disabled-banner">
              {t("当前 Powertools 插件处于关闭状态，开启右上角开关后所有外观主题、流光动效和辅助功能立即生效。")}
            </div>
          )}

          {/* TAB 1: 外观与主题 */}
          {tab === "appearance" && (
            <div className="pt-section-stack">
              <div>
                <div className="pt-group-label">{t("主题皮肤预设（同步自 agy-powertools）")}</div>
                <div className="pt-theme-grid">
                  {POWERTOOLS_THEME_PRESETS.map((preset) => {
                    const active = cfg.cssTheme === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`pt-theme-card ${active ? "active" : ""}`}
                        onClick={() => onSaveConfig({ cssTheme: preset.id })}
                      >
                        <div className="pt-theme-card-top">
                          <span className="pt-swatch-row">
                            {preset.swatches.map((hex, i) => (
                              <span key={i} className="pt-swatch-dot" style={{ background: hex }} />
                            ))}
                          </span>
                          {active && <Check size={14} style={{ color: "var(--accent-blue)" }} />}
                        </div>
                        <div className="pt-theme-name">{t(preset.name)}</div>
                        <div className="pt-theme-sub">{t(preset.subtitle)}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {cfg.cssTheme === "custom" && (
                <div className="pt-card-block">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>自定义样式表</span>
                    <span style={{ fontSize: 11, color: "var(--text-muted)", fontFamily: "monospace" }}>
                      {state.customCssPath}
                    </span>
                  </div>
                  <textarea
                    className="text-input"
                    rows={6}
                    style={{
                      width: "100%",
                      fontFamily: '"SF Mono", ui-monospace, monospace',
                      fontSize: 12,
                      resize: "vertical",
                    }}
                    placeholder={"/* 在此编写 S.T.A.R.K. Desktop 自定义 CSS */\n:root { --accent-blue: #7c3aed; }"}
                    value={cssDraft}
                    onChange={(e) => setCssDraft(e.target.value)}
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setCssDraft("")}
                    >
                      清空
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={savingCss}
                      onClick={async () => {
                        setSavingCss(true);
                        try {
                          await onSaveCss(cssDraft);
                          onShowToast("自定义 CSS 已保存并立即生效");
                        } finally {
                          setSavingCss(false);
                        }
                      }}
                    >
                      {savingCss ? "保存中..." : "保存并生效"}
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-card-block">
                <div className="pt-setting-row" style={{ paddingTop: 2 }}>
                  <div className="pt-setting-info">
                    <div className="pt-setting-title">{t("用户消息气泡着色")}</div>
                    <div className="pt-setting-desc">{t("按个人审美调整你发出的消息气泡底色")}</div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {BUBBLE_TINT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`pt-mini-pill ${cfg.userBubbleTint === opt.id ? "active" : ""}`}
                        onClick={() => onSaveConfig({ userBubbleTint: opt.id })}
                      >
                        <span className="pt-swatch-dot" style={{ background: opt.dot, width: 9, height: 9 }} />
                        <span>{t(opt.label)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {renderSwitchRow(
                  t("紧凑对话排版"),
                  t("缩小聊天气泡、工具链与侧边栏行间距，一屏展示更多代码和对话"),
                  cfg.compactLayout,
                  (v) => onSaveConfig({ compactLayout: v })
                )}
              </div>

              <div className="pt-card-block">
                <div className="pt-group-label" style={{ marginBottom: 8 }}>{t("自定义字体覆盖（留空使用系统默认）")}</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label className="provider-field-label">{t("界面字体 (UI Font)")}</label>
                    <input
                      className="text-input"
                      style={{ width: "100%" }}
                      placeholder='如 "Inter", "PingFang SC"'
                      value={uiFontDraft}
                      onChange={(e) => setUiFontDraft(e.target.value)}
                      onBlur={() => onSaveConfig({ customFontFamily: uiFontDraft.trim() })}
                    />
                  </div>
                  <div>
                    <label className="provider-field-label">代码字体 (Code Font)</label>
                    <input
                      className="text-input"
                      style={{ width: "100%", fontFamily: "monospace" }}
                      placeholder='如 "JetBrains Mono", "Fira Code"'
                      value={codeFontDraft}
                      onChange={(e) => setCodeFontDraft(e.target.value)}
                      onBlur={() => onSaveConfig({ codeFontFamily: codeFontDraft.trim() })}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: 动效与侧栏 */}
          {tab === "motion" && (
            <div className="pt-section-stack">
              {/* Live 3D Particle Orb Interactive Preview */}
              <div className="pt-card-block" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <PowertoolsOrbCanvas mode={ORB_DEMO_MODES[demoOrbIdx]} size={58} forceAnimate />
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t("3D 粒子状态进度球预览")}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                      {t("根据 Agent 实际阶段在「待机 / 深度思考 / 工具执行 / 生成回复 / 子智能体」之间平滑变形")}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flexShrink: 0 }}
                  onClick={() => setDemoOrbIdx((i) => (i + 1) % ORB_DEMO_MODES.length)}
                >
                  {t("切换演示状态")}
                </button>
              </div>

              <div className="pt-card-block">
                {renderSwitchRow(
                  t("工作时输入框流光边框"),
                  t("当 S.T.A.R.K. 正在思考或执行工具时，输入框外缘渲染丝滑旋转流光边框"),
                  cfg.composerBeam,
                  (v) => onSaveConfig({ composerBeam: v })
                )}

                {cfg.composerBeam && (
                  <div style={{ padding: "8px 0 10px", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{t("流光配色")}</span>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {BEAM_THEME_PRESETS.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            className={`pt-mini-pill ${cfg.composerBeamTheme === b.id ? "active" : ""}`}
                            onClick={() => onSaveConfig({ composerBeamTheme: b.id as PowertoolsBeamTheme })}
                          >
                            {t(b.label)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                      <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                        {Number(cfg.composerBeamSpeed || 1).toFixed(1)}x
                      </span>
                      <input
                        type="range"
                        min={0.4}
                        max={2.4}
                        step={0.1}
                        value={cfg.composerBeamSpeed || 1}
                        onChange={(e) => onSaveConfig({ composerBeamSpeed: Number(e.target.value) })}
                        style={{ width: 180 }}
                      />
                    </div>
                  </div>
                )}

                {renderSwitchRow(
                  t("侧边栏运行中任务流光"),
                  t("为正在后台运行的聊天会话条目增加柔和的流光边框高亮"),
                  cfg.sidebarBeam,
                  (v) => onSaveConfig({ sidebarBeam: v })
                )}

                {renderSwitchRow(
                  t("摘要栏 3D 粒子进度球"),
                  t("在右侧摘要面板顶部展示实时 3D 粒子进度球（后台切走自动暂停零耗电）"),
                  cfg.progressOrb,
                  (v) => onSaveConfig({ progressOrb: v })
                )}

                {renderSwitchRow(
                  t("输入框上方 Git 分支快捷切换栏"),
                  t("在输入框左上方展示当前工作区真实 Git 分支胶囊，点击即可切换本地分支"),
                  cfg.composerGitBar,
                  (v) => onSaveConfig({ composerGitBar: v })
                )}

                {renderSwitchRow(
                  t("侧边栏聊天显示日期前缀 (MM-DD)"),
                  t("在左侧最近会话与项目聊天标题前展示创建/更新日期，方便按时间回溯"),
                  cfg.sidebarDatePrefix,
                  (v) => onSaveConfig({ sidebarDatePrefix: v })
                )}

                {renderSwitchRow(
                  t("窗口标题栏显示未读会话计数"),
                  t("有未读回复时在窗口标题前自动显示 (N) 标记"),
                  cfg.unreadTitleBadge,
                  (v) => onSaveConfig({ unreadTitleBadge: v })
                )}

                {renderSwitchRow(
                  t("默认展开思考过程与工具链"),
                  t("任务完成后默认保持「用时 Xs」工具链与思维链展开，无需手动点击"),
                  cfg.defaultExpandThought,
                  (v) => onSaveConfig({ defaultExpandThought: v })
                )}
              </div>
            </div>
          )}

          {/* TAB 3: 统计与输入 */}
          {tab === "telemetry" && (
            <div className="pt-section-stack">
              <div className="pt-card-block">
                {renderSwitchRow(
                  t("实时会话速率与缓存命中浮标"),
                  t("在输入框上方展示真实会话吞吐速度 (tok/s)、上轮耗时、Prompt 缓存命中率与上下文占用"),
                  cfg.composerTelemetry,
                  (v) => onSaveConfig({ composerTelemetry: v })
                )}

                {renderSwitchRow(
                  t("粘贴超长文本自动转为 .txt 附件"),
                  t("粘贴大段日志或源码超过阈值字符时，自动保存为 ~/.stark/powertools/pastes/*.txt 并作为附件挂载，保持输入框清爽"),
                  cfg.longPasteToFile,
                  (v) => onSaveConfig({ longPasteToFile: v })
                )}

                {cfg.longPasteToFile && (
                  <div className="pt-setting-row" style={{ borderBottom: "none" }}>
                    <div className="pt-setting-info">
                      <div className="pt-setting-title">{t("触发转换字符阈值")}</div>
                      <div className="pt-setting-desc">{t("单次粘贴字符数超过此值时触发自动转 .txt（默认 4000）")}</div>
                    </div>
                    <input
                      type="number"
                      min={500}
                      max={100000}
                      step={500}
                      className="text-input"
                      style={{ width: 110, textAlign: "right" }}
                      value={cfg.longPasteThreshold || 4000}
                      onChange={(e) =>
                        onSaveConfig({
                          longPasteThreshold: Math.max(500, Number(e.target.value) || 4000),
                        })
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: 关于与上游自动更新 */}
          {tab === "updates" && (
            <div className="pt-section-stack">
              <div className="pt-card-block">
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 650, display: "flex", alignItems: "center", gap: 8 }}>
                      <span>上游仓库：{meta.repo}</span>
                      <span className="pt-ver-pill">已安装 v{meta.installedVersion || "2.20.27"}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                      {meta.lastCheckedAt
                        ? `上次检查时间：${new Date(meta.lastCheckedAt).toLocaleString()}`
                        : "尚未联网检查过上游发布"}
                    </div>
                    {meta.syncedSkills && meta.syncedSkills.length > 0 && (
                      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6 }}>
                        已自动同步上游技能（~/.grok/skills/）：
                        <span style={{ fontFamily: "monospace", marginLeft: 4 }}>
                          {meta.syncedSkills.join(", ")}
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => window.stark.openExternal(`https://github.com/${meta.repo}/releases`)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <ExternalLink size={13} />
                      Releases
                    </span>
                  </button>
                </div>

                <div className="pt-setting-row" style={{ marginTop: 12 }}>
                  <div className="pt-setting-info">
                    <div className="pt-setting-title">{t("上游更新渠道")}</div>
                    <div className="pt-setting-desc">{t("稳定版仅推送正式 Release；测试版包含 Beta / Pre-release 尝鲜版")}</div>
                  </div>
                  <PillSegmentedControl
                    size="sm"
                    value={cfg.updateChannel}
                    onChange={(ch) => onSaveConfig({ updateChannel: ch })}
                    options={[
                      { value: "stable", label: t("稳定版") },
                      { value: "beta", label: t("测试版") },
                    ]}
                  />
                </div>

                {renderSwitchRow(
                  t("启动时自动检查上游更新"),
                  t("打开 S.T.A.R.K. Desktop 时静默比对 WhiteBr1ck/agy-powertools 最新 Release，发现新版在顶栏红点提醒"),
                  cfg.autoCheckUpdates,
                  (v) => onSaveConfig({ autoCheckUpdates: v })
                )}

                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={checkingUpdate || applyingUpdate}
                    onClick={async () => {
                      setCheckingUpdate(true);
                      try {
                        const res = await onCheckUpdate(cfg.updateChannel);
                        if (!res?.ok) {
                          onShowToast(res?.error || "检查更新失败");
                        } else if (res.hasUpdate) {
                          onShowToast(`发现上游新版本 v${res.latestVersion}！`);
                        } else {
                          onShowToast(`当前 v${res.currentVersion} 已是最新（${cfg.updateChannel}）`);
                        }
                      } finally {
                        setCheckingUpdate(false);
                      }
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {checkingUpdate ? <Loader2 size={13.5} className="spin" /> : <RefreshCw size={13.5} />}
                      {t("检查上游更新")}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="btn-primary"
                    disabled={applyingUpdate || checkingUpdate}
                    onClick={async () => {
                      setApplyingUpdate(true);
                      try {
                        await onApplyUpdate(cfg.updateChannel);
                      } finally {
                        setApplyingUpdate(false);
                      }
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {applyingUpdate ? <Loader2 size={13.5} className="spin" /> : <Download size={13.5} />}
                      {hasUpdate && latest
                        ? `Update → v${latest.version}`
                        : t("拉取并同步上游最新版本")}
                    </span>
                  </button>

                  {updateCheck?.ok && !updateCheck.hasUpdate && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--diff-add-fg)" }}>
                      <CheckCircle2 size={14} />
                      {t("已是最新")}
                    </span>
                  )}
                </div>

                {updateCheck?.error && (
                  <div className="pt-error-inline" style={{ marginTop: 10 }}>
                    {updateCheck.error}
                  </div>
                )}
              </div>

              {latest && (
                <div className="pt-card-block">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                      上游最新动态：{latest.name || latest.tagName}
                      {latest.prerelease ? " (Beta)" : ""}
                    </span>
                    {latest.publishedAt && (
                      <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {new Date(latest.publishedAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <pre className="pt-release-notes">
                    {latest.body?.trim() || "（该版本暂无更新日志）"}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-modal-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              onSaveConfig({
                cssTheme: "default",
                compactLayout: false,
                userBubbleTint: "default",
                customFontFamily: "",
                codeFontFamily: "",
                composerBeam: true,
                composerBeamTheme: "aurora",
                composerBeamSpeed: 1.0,
                sidebarBeam: true,
                progressOrb: true,
                composerGitBar: false,
                sidebarDatePrefix: false,
                unreadTitleBadge: true,
                defaultExpandThought: false,
                composerTelemetry: true,
                longPasteToFile: false,
                longPasteThreshold: 4000,
              });
              onShowToast("已恢复 Powertools 默认配置");
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <RotateCcw size={13} />
              {t("恢复默认")}
            </span>
          </button>
          <button type="button" className="btn-primary" onClick={onClose}>
            {t("完成")}
          </button>
        </div>
      </div>
    </div>
  );
};
