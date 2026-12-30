import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  CompanionAnimState,
  CompanionConfig,
  CompanionItem,
  DesktopState,
} from "../types";
import { CompanionPillBar, CompanionSprite } from "./CompanionSprite";
import { useI18n } from "../i18n";

interface CompanionSettingsSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onShowToast?: (msg: string) => void;
}

const DEFAULT_COMPANION_CFG: CompanionConfig = {
  activeCompanionId: "stark",
  scale: 100,
  showQuickBar: true,
  alwaysOnTop: true,
  shortcutEnabled: true,
  shortcut: "Alt+Space",
  showSpeechBubble: true,
};

const ANIM_PREVIEW_STATES: Array<{ id: CompanionAnimState; label: string }> = [
  { id: "idle", label: "待机" },
  { id: "waving", label: "招手" },
  { id: "jumping", label: "跳跃" },
  { id: "running", label: "工作中" },
  { id: "waiting", label: "等待" },
];

export const CompanionSettingsSection: React.FC<CompanionSettingsSectionProps> = ({
  desktopState,
  onUpdateState,
  onShowToast,
}) => {
  const { t } = useI18n();
  const cfg = useMemo<CompanionConfig>(
    () => ({ ...DEFAULT_COMPANION_CFG, ...(desktopState.companion || {}) }),
    [desktopState.companion]
  );

  const [companions, setCompanions] = useState<CompanionItem[]>([]);
  const [petsDir, setPetsDir] = useState("");
  const [codexCount, setCodexCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [miniOpen, setMiniOpen] = useState(false);
  const [previewAnim, setPreviewAnim] = useState<CompanionAnimState>("idle");
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createTab, setCreateTab] = useState<"import" | "upload">("import");
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newImageDataUrl, setNewImageDataUrl] = useState("");
  const [newIsSpritesheet, setNewIsSpritesheet] = useState(false);
  const [newSpriteVersion, setNewSpriteVersion] = useState<1 | 2>(2);
  const [createError, setCreateError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const animTimerRef = useRef<number | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, statusRes] = await Promise.all([
        window.stark.companionList(),
        window.stark.companionGetMiniStatus(),
      ]);
      setCompanions(listRes.companions || []);
      setPetsDir(listRes.petsDir || "");
      setCodexCount(listRes.codexDetectedCount || 0);
      setMiniOpen(Boolean(statusRes?.open));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
    const unsub = window.stark.onCompanionStatus?.((st) => {
      setMiniOpen(Boolean(st?.open));
    });
    return () => {
      unsub?.();
      if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
    };
  }, [loadList]);

  const updateCompanionCfg = useCallback(
    (patch: Partial<CompanionConfig>) => {
      const next = { ...cfg, ...patch };
      onUpdateState({ companion: next });
      window.stark.companionSyncConfig?.(next).catch(() => {});
    },
    [cfg, onUpdateState]
  );

  const activeCompanion = useMemo(
    () =>
      companions.find((c) => c.id === cfg.activeCompanionId) ||
      companions.find((c) => c.id === "stark") ||
      companions[0] ||
      null,
    [companions, cfg.activeCompanionId]
  );

  const handleToggleMini = async () => {
    const res = await window.stark.companionToggleMini();
    setMiniOpen(Boolean(res?.open));
  };

  const handleStagePetClick = () => {
    setPreviewAnim((prev) => (prev === "waving" ? "jumping" : "waving"));
    if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
    animTimerRef.current = window.setTimeout(() => setPreviewAnim("idle"), 1700);
  };

  const handleImportFolder = async () => {
    setCreateError(null);
    const res = await window.stark.companionImportFolder();
    if (res?.canceled) return;
    if (!res?.ok) {
      setCreateError(res?.error || t("导入失败"));
      return;
    }
    if (Array.isArray(res.companions)) setCompanions(res.companions);
    if (res.companionId) updateCompanionCfg({ activeCompanionId: res.companionId });
    setCreateOpen(false);
    onShowToast?.(t("已成功导入智能伙伴"));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      setNewImageDataUrl(result);
      if (!newName.trim()) {
        setNewName(file.name.replace(/\.[^.]+$/, ""));
      }
      if (/spritesheet/i.test(file.name)) {
        setNewIsSpritesheet(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateCustom = async () => {
    setCreateError(null);
    const res = await window.stark.companionCreateCustom({
      displayName: newName.trim(),
      description: newDesc.trim() || t("自定义桌面动态伙伴"),
      dataUrl: newImageDataUrl,
      isSpritesheet: newIsSpritesheet,
      spriteVersionNumber: newSpriteVersion,
    });
    if (!res?.ok) {
      setCreateError(res?.error || t("创建失败"));
      return;
    }
    if (Array.isArray(res.companions)) setCompanions(res.companions);
    if (res.companionId) updateCompanionCfg({ activeCompanionId: res.companionId });
    setNewName("");
    setNewDesc("");
    setNewImageDataUrl("");
    setNewIsSpritesheet(false);
    setCreateOpen(false);
    onShowToast?.(t("已创建自定义智能伙伴"));
  };

  const handleDeletePet = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const res = await window.stark.companionDelete(id);
    if (res?.ok && Array.isArray(res.companions)) {
      setCompanions(res.companions);
      if (cfg.activeCompanionId === id) {
        updateCompanionCfg({ activeCompanionId: "stark" });
      }
      onShowToast?.(t("已移除智能伙伴"));
    }
  };

  const stageSize = Math.round((112 * Math.max(65, Math.min(135, cfg.scale || 100))) / 100);

  return (
    <div className="companion-settings-root">
      {/* Header matching Codex Image 1 */}
      <div className="companion-settings-header">
        <div>
          <h1 className="settings-page-title">{t("迷你界面和智能伙伴")}</h1>
          <p className="settings-page-subtitle companion-hotkey-line">
            <span>{t("按下")}</span>
            <kbd className="companion-kbd-pill">⌥Space</kbd>
            <span>{t("，即可显示并聚焦智能伙伴")}</span>
          </p>
        </div>
        <button type="button" className="companion-top-btn" onClick={handleToggleMini}>
          {miniOpen ? t("隐藏迷你界面") : t("显示迷你界面")}
        </button>
      </div>

      {/* Center Interactive Preview Stage */}
      <div className="companion-stage">
        <div className="companion-stage-center">
          {activeCompanion && activeCompanion.kind !== "none" && (
            <div className="companion-stage-pet" onClick={handleStagePetClick} title={t("点击互动")}>
              <CompanionSprite
                companion={activeCompanion}
                state={previewAnim}
                size={stageSize}
                animated
              />
            </div>
          )}
          <CompanionPillBar
            onCompose={handleToggleMini}
            onVoice={() => window.stark.companionTriggerVoice()}
            onMenu={() => setCustomizeOpen(true)}
          />
        </div>

        <button
          type="button"
          className="companion-customize-btn"
          onClick={() => setCustomizeOpen(true)}
        >
          {t("自定义")}
        </button>
      </div>

      {/* Section Header: 我的智能伙伴 */}
      <div className="companion-list-bar">
        <div className="companion-list-title">
          <span>{t("我的智能伙伴")}</span>
          {codexCount > 0 && (
            <span className="companion-sync-tag">
              {t("已自动兼容 {count} 个 Codex 宠物", { count: codexCount })}
            </span>
          )}
        </div>
        <div className="companion-list-actions">
          <button
            type="button"
            className="companion-icon-refresh"
            onClick={loadList}
            title={t("刷新智能伙伴列表")}
          >
            <RefreshCw size={14.5} className={loading ? "spin" : ""} />
          </button>
          <button
            type="button"
            className="companion-top-btn"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
          >
            {t("创建智能伙伴")}
          </button>
        </div>
      </div>

      {/* 3-Column Companion Card Grid (exact Image 1 layout) */}
      <div className="companion-grid">
        {companions.map((item) => {
          const selected = activeCompanion?.id === item.id;
          return (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              className={`companion-card ${selected ? "active" : ""}`}
              onClick={() => updateCompanionCfg({ activeCompanionId: item.id })}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  updateCompanionCfg({ activeCompanionId: item.id });
                }
              }}
            >
              {item.removable && (
                <button
                  type="button"
                  className="companion-card-del"
                  title={t("删除")}
                  onClick={(e) => handleDeletePet(e, item.id)}
                >
                  <Trash2 size={13} />
                </button>
              )}
              <div className="companion-card-art">
                {item.kind === "none" ? (
                  <CompanionPillBar compact />
                ) : (
                  <CompanionSprite companion={item} state="idle" size={76} animated={selected} />
                )}
              </div>
              <div className="companion-card-name">{item.displayName}</div>
              <div className="companion-card-desc">{item.description}</div>
            </div>
          );
        })}
      </div>

      {/* Customize Modal */}
      {customizeOpen && (
        <div className="voice-modal-overlay" onClick={() => setCustomizeOpen(false)}>
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("自定义智能伙伴")}</div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setCustomizeOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">{t("伙伴大小")}</div>
                <div className="settings-row-desc">{cfg.scale || 100}%</div>
              </div>
              <input
                type="range"
                min={65}
                max={135}
                step={5}
                value={cfg.scale || 100}
                onChange={(e) => updateCompanionCfg({ scale: Number(e.target.value) })}
                style={{ width: 150 }}
              />
            </div>

            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">{t("动作预览")}</div>
                <div className="settings-row-desc">{t("预览当前智能伙伴的精灵图状态")}</div>
              </div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>
                {ANIM_PREVIEW_STATES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`companion-mini-chip ${previewAnim === st.id ? "active" : ""}`}
                    onClick={() => setPreviewAnim(st.id)}
                  >
                    {t(st.label)}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">{t("始终置顶显示")}</div>
                <div className="settings-row-desc">{t("迷你界面悬浮在其他桌面窗口之上")}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cfg.alwaysOnTop !== false}
                className={`ios-switch ${cfg.alwaysOnTop !== false ? "on" : ""}`}
                onClick={() => updateCompanionCfg({ alwaysOnTop: cfg.alwaysOnTop === false })}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">{t("全局快捷键 ⌥Space")}</div>
                <div className="settings-row-desc">{t("在 macOS 任意应用中快速呼出迷你界面")}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cfg.shortcutEnabled !== false}
                className={`ios-switch ${cfg.shortcutEnabled !== false ? "on" : ""}`}
                onClick={() =>
                  updateCompanionCfg({ shortcutEnabled: cfg.shortcutEnabled === false })
                }
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">{t("显示快捷操作条")}</div>
                <div className="settings-row-desc">{t("在智能伙伴下方显示快速提问与语音工具栏")}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cfg.showQuickBar !== false}
                className={`ios-switch ${cfg.showQuickBar !== false ? "on" : ""}`}
                onClick={() => updateCompanionCfg({ showQuickBar: cfg.showQuickBar === false })}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div className="settings-row-line" style={{ borderBottom: "none" }}>
              <div>
                <div className="settings-row-label">{t("本地宠物包目录")}</div>
                <div className="settings-row-desc" style={{ fontFamily: '"SF Mono", monospace', fontSize: 11.5 }}>
                  {petsDir || "~/.stark/pets"}
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => window.stark.companionOpenDir()}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <FolderOpen size={13.5} />
                  {t("打开目录")}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Import Companion Modal */}
      {createOpen && (
        <div className="voice-modal-overlay" onClick={() => setCreateOpen(false)}>
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("创建智能伙伴")}</div>
              <button type="button" className="icon-btn" onClick={() => setCreateOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="companion-modal-tabs">
              <button
                type="button"
                className={`companion-modal-tab ${createTab === "import" ? "active" : ""}`}
                onClick={() => setCreateTab("import")}
              >
                {t("导入开源 Codex Pet")}
              </button>
              <button
                type="button"
                className={`companion-modal-tab ${createTab === "upload" ? "active" : ""}`}
                onClick={() => setCreateTab("upload")}
              >
                {t("上传图片 / 精灵图")}
              </button>
            </div>

            {createTab === "import" ? (
              <div className="companion-import-box">
                <p className="settings-row-desc" style={{ marginTop: 0, lineHeight: 1.6 }}>
                  {t(
                    "完全兼容开源 Codex Pet v1 / v2 规范（pet.json + 192×208 8列精灵图 spritesheet.webp / png），可直接导入社区开源宠物包，且会自动扫描本机 ~/.stark/pets 与 ~/.codex/pets 目录。"
                  )}
                </p>

                <button
                  type="button"
                  className="btn-primary"
                  style={{ width: "100%", justifyContent: "center", padding: "10px 14px" }}
                  onClick={handleImportFolder}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <FolderOpen size={15} />
                    {t("选择开源宠物文件夹并导入")}
                  </span>
                </button>

                <div className="companion-oss-links">
                  <div className="companion-oss-title">{t("推荐开源宠物合集")}</div>
                  {[
                    {
                      name: "awesome-codex-pet",
                      desc: "社区精选 Codex 开源桌宠合集",
                      url: "https://github.com/legeling/awesome-codex-pet",
                    },
                    {
                      name: "codex-pet-collection",
                      desc: "符合 Codex Pet v2 规范的开源多状态动画宠物",
                      url: "https://github.com/shuoyang129/codex-pet-collection",
                    },
                    {
                      name: "deepseek-girl-plugin",
                      desc: "DeepSeek 酱蓝发鲸尾女仆桌宠开源项目",
                      url: "https://github.com/tommy0103/deepseek-girl-plugin",
                    },
                  ].map((repo) => (
                    <button
                      key={repo.name}
                      type="button"
                      className="companion-oss-row"
                      onClick={() => window.stark.openExternal(repo.url)}
                    >
                      <div>
                        <div style={{ fontWeight: 550, fontSize: 13 }}>{repo.name}</div>
                        <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                          {repo.desc}
                        </div>
                      </div>
                      <ExternalLink size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="companion-upload-form">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/webp,image/gif,image/svg+xml,image/jpeg"
                  style={{ display: "none" }}
                  onChange={handleFileChange}
                />

                <button
                  type="button"
                  className="companion-upload-drop"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {newImageDataUrl ? (
                    <img
                      src={newImageDataUrl}
                      alt="preview"
                      style={{ maxHeight: 88, maxWidth: "100%", objectFit: "contain" }}
                    />
                  ) : (
                    <>
                      <Upload size={20} style={{ color: "var(--text-muted)" }} />
                      <span>{t("点击选择透明 PNG / GIF / WebP 精灵图")}</span>
                    </>
                  )}
                </button>

                <input
                  className="text-input"
                  placeholder={t("智能伙伴名称（例如：DeepSeek酱）")}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <input
                  className="text-input"
                  placeholder={t("一句话简介")}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />

                <label className="companion-check-line">
                  <input
                    type="checkbox"
                    checked={newIsSpritesheet}
                    onChange={(e) => setNewIsSpritesheet(e.target.checked)}
                  />
                  <span>{t("这是 Codex Pet 标准 8 列精灵图（spritesheet.webp / png）")}</span>
                </label>

                {newIsSpritesheet && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className={`companion-mini-chip ${newSpriteVersion === 2 ? "active" : ""}`}
                      onClick={() => setNewSpriteVersion(2)}
                    >
                      v2 (8×11)
                    </button>
                    <button
                      type="button"
                      className={`companion-mini-chip ${newSpriteVersion === 1 ? "active" : ""}`}
                      onClick={() => setNewSpriteVersion(1)}
                    >
                      v1 (8×9)
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className="btn-primary"
                  disabled={!newName.trim() || !newImageDataUrl}
                  onClick={handleCreateCustom}
                  style={{ width: "100%", justifyContent: "center" }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <ImageIcon size={14} />
                    {t("保存并启用")}
                  </span>
                </button>
              </div>
            )}

            {createError && <div className="voice-inline-warn">{createError}</div>}
          </div>
        </div>
      )}
    </div>
  );
};
