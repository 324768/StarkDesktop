import React, { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import type { DesktopState, ImportSyncConfig, ImportableAppInfo } from "../types";
import { useI18n } from "../i18n";

interface ImportSettingsSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onShowToast?: (msg: string) => void;
}

const DEFAULT_IMPORT_SYNC: ImportSyncConfig = {
  keepSync: false,
  hasImportedOnce: false,
  syncSkills: true,
  syncProjects: true,
  syncRules: false,
  lastImportedAt: null,
  lastAppId: null,
};

export const ImportSettingsSection: React.FC<ImportSettingsSectionProps> = ({
  desktopState,
  onUpdateState,
  onShowToast,
}) => {
  const { t } = useI18n();
  const cfg = useMemo<ImportSyncConfig>(
    () => ({ ...DEFAULT_IMPORT_SYNC, ...(desktopState.importSync || {}) }),
    [desktopState.importSync]
  );

  const [apps, setApps] = useState<ImportableAppInfo[]>([]);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [activeApp, setActiveApp] = useState<ImportableAppInfo | null>(null);
  const [pickSkills, setPickSkills] = useState(true);
  const [pickProjects, setPickProjects] = useState(true);
  const [pickRules, setPickRules] = useState(false);
  const [importing, setImporting] = useState(false);

  const loadDetected = useCallback(async () => {
    const list = await window.stark.importDetectApps().catch(() => []);
    setApps(Array.isArray(list) ? list : []);
  }, []);

  useEffect(() => {
    loadDetected();
  }, [loadDetected]);

  const updateSync = useCallback(
    (patch: Partial<ImportSyncConfig>) => {
      onUpdateState({ importSync: { ...cfg, ...patch } });
    },
    [cfg, onUpdateState]
  );

  const handleOpenImportModal = (app: ImportableAppInfo) => {
    setActiveApp(app);
    setPickSkills(app.items.skills.length > 0);
    setPickProjects(app.items.projects.length > 0);
    setPickRules(app.items.hasRules);
  };

  const handleExecuteImport = async () => {
    if (!activeApp) return;
    setImporting(true);
    try {
      const res = await window.stark.importExecuteApp(activeApp.id, {
        importSkills: pickSkills,
        importProjects: pickProjects,
        importRules: pickRules,
      });
      if (res?.ok) {
        if (res.state) {
          onUpdateState({
            projects: res.state.projects,
            customInstructions: res.state.customInstructions,
            importSync: res.state.importSync,
          });
        }
        const parts: string[] = [];
        if (res.imported?.skills) parts.push(`${res.imported.skills} 项技能`);
        if (res.imported?.projects) parts.push(`${res.imported.projects} 个项目`);
        if (res.imported?.rulesImported) parts.push("系统指令规则");
        onShowToast?.(
          parts.length > 0
            ? `已从 ${activeApp.name} 导入：${parts.join("、")}`
            : `${activeApp.name} 配置均已存在，无需重复导入`
        );
        setActiveApp(null);
      } else {
        onShowToast?.(res?.error || t("导入失败"));
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="import-settings-root">
      <h1 className="settings-page-title">{t("导入")}</h1>
      <p className="settings-page-subtitle">
        {t("将其他 AI 应用的设置、项目和聊天导入 S.T.A.R.K.")}
      </p>

      {/* 自动同步 */}
      <div className="settings-subhead notif-subhead">{t("自动同步")}</div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("保持导入同步")}</div>
          <div className="settings-row-desc">
            {cfg.keepSync
              ? t("已开启自动同步，启动时检查已选来源更新")
              : t("同步已暂停。你选择的内容已保存")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.keepSync}
          className={`ios-switch ${cfg.keepSync ? "on" : ""}`}
          onClick={() => updateSync({ keepSync: !cfg.keepSync })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line notif-last-row">
        <div>
          <div className="settings-row-label">{t("要同步的内容")}</div>
          <div className="settings-row-desc">
            {cfg.hasImportedOnce
              ? [
                  cfg.syncProjects ? t("项目") : "",
                  cfg.syncSkills ? t("技能") : "",
                  cfg.syncRules ? t("规则指令") : "",
                ]
                  .filter(Boolean)
                  .join(" · ") || t("未选择同步项")
              : t("首次导入后可用")}
          </div>
        </div>
        <button
          type="button"
          className={`voice-soft-pill ${!cfg.hasImportedOnce ? "muted-disabled" : ""}`}
          disabled={!cfg.hasImportedOnce}
          onClick={() => setCustomizeOpen(true)}
        >
          {t("自定义")}
        </button>
      </div>

      {/* 从其他 AI 应用导入 */}
      <div className="settings-subhead" style={{ marginTop: 28, marginBottom: 4 }}>
        {t("从其他 AI 应用导入")}
      </div>
      <div className="settings-row-desc config-section-note">
        {t("检测到可添加到 S.T.A.R.K. 的配置")}
      </div>

      {apps.length === 0 ? (
        <div className="settings-row-desc" style={{ padding: "22px 0" }}>
          {t("当前电脑未检测到其他 AI 应用的本地配置目录。")}
        </div>
      ) : (
        apps.map((app) => (
          <div key={app.id} className="settings-row-line">
            <div style={{ display: "flex", alignItems: "center", gap: 13 }}>
              <div
                className="import-app-badge"
                style={{ background: app.accent }}
              >
                {app.badgeText}
              </div>
              <div>
                <div className="settings-row-label">{app.name}</div>
                <div className="settings-row-desc">{t("导入前查看可用项目")}</div>
              </div>
            </div>
            <button
              type="button"
              className="voice-soft-pill"
              onClick={() => handleOpenImportModal(app)}
            >
              {t("导入")}
            </button>
          </div>
        ))
      )}

      {/* Import Preview Modal */}
      {activeApp && (
        <div className="voice-modal-overlay" onClick={() => !importing && setActiveApp(null)}>
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div>
                <div className="voice-modal-title">
                  {t("从 {name} 导入", { name: activeApp.name })}
                </div>
                <div
                  className="settings-row-desc"
                  style={{ fontFamily: '"SF Mono", monospace', fontSize: 11.5 }}
                >
                  {activeApp.rootPath}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={importing}
                onClick={() => setActiveApp(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <label className="companion-check-line">
                <input
                  type="checkbox"
                  checked={pickSkills}
                  disabled={activeApp.items.skills.length === 0}
                  onChange={(e) => setPickSkills(e.target.checked)}
                />
                <span>
                  {t("技能文件")}（{activeApp.items.skills.length}）
                </span>
              </label>

              <label className="companion-check-line">
                <input
                  type="checkbox"
                  checked={pickProjects}
                  disabled={activeApp.items.projects.length === 0}
                  onChange={(e) => setPickProjects(e.target.checked)}
                />
                <span>
                  {t("历史项目目录")}（{activeApp.items.projects.length}）
                </span>
              </label>

              <label className="companion-check-line">
                <input
                  type="checkbox"
                  checked={pickRules}
                  disabled={!activeApp.items.hasRules}
                  onChange={(e) => setPickRules(e.target.checked)}
                />
                <span>
                  {t("全局指令规则")}（{activeApp.items.hasRules ? t("已检测到") : t("未发现")}）
                </span>
              </label>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={importing}
                onClick={() => setActiveApp(null)}
              >
                {t("取消")}
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={importing || (!pickSkills && !pickProjects && !pickRules)}
                onClick={handleExecuteImport}
              >
                {importing ? t("正在导入...") : t("确认导入")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customize Sync Modal */}
      {customizeOpen && (
        <div className="voice-modal-overlay" onClick={() => setCustomizeOpen(false)}>
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("要同步的内容")}</div>
              <button type="button" className="icon-btn" onClick={() => setCustomizeOpen(false)}>
                <X size={16} />
              </button>
            </div>
            {(
              [
                ["syncSkills", t("同步自定义技能")],
                ["syncProjects", t("同步项目文件夹列表")],
                ["syncRules", t("同步全局指令规则")],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="settings-row-line">
                <div className="settings-row-label">{label}</div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={cfg[k]}
                  className={`ios-switch ${cfg[k] ? "on" : ""}`}
                  onClick={() => updateSync({ [k]: !cfg[k] })}
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
