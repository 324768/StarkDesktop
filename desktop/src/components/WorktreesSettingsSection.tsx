import React, { useCallback, useMemo, useState } from "react";
import {
  FileText,
  FolderOpen,
  Info,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type {
  AppInfo,
  DesktopState,
  GitWorktreeItem,
  WorktreeProjectEnv,
  WorktreeSettingsConfig,
} from "../types";
import { useI18n } from "../i18n";
import { revealInFolderLabel } from "../desktopShortcuts";

interface WorktreesSettingsSectionProps {
  desktopState: DesktopState;
  appInfo: AppInfo | null;
  worktrees: GitWorktreeItem[];
  activeCwd: string;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onRemoveWorktree: (wtPath: string) => Promise<void> | void;
  onRefreshWorktrees?: () => Promise<void> | void;
  onAddProject?: () => Promise<void> | void;
  onShowToast?: (msg: string) => void;
}

const DEFAULT_WORKTREE_SETTINGS: WorktreeSettingsConfig = {
  activeTab: "general",
  rootDir: "",
  fetchBeforeCreate: false,
  autoDeleteOld: true,
  keepCount: 15,
  askBeforeDelete: true,
  projectEnvs: {},
};

function baseName(p: string): string {
  const clean = (p || "").replace(/\/+$/, "");
  const idx = clean.lastIndexOf("/");
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

export const WorktreesSettingsSection: React.FC<WorktreesSettingsSectionProps> = ({
  desktopState,
  appInfo,
  worktrees,
  onUpdateState,
  onRemoveWorktree,
  onRefreshWorktrees,
  onAddProject,
  onShowToast,
}) => {
  const { t } = useI18n();
  const cfg = useMemo<WorktreeSettingsConfig>(
    () => ({
      ...DEFAULT_WORKTREE_SETTINGS,
      ...(desktopState.worktreeSettings || {}),
      projectEnvs: {
        ...(desktopState.worktreeSettings?.projectEnvs || {}),
      },
    }),
    [desktopState.worktreeSettings]
  );

  const [refreshing, setRefreshing] = useState(false);
  const [confirmDeleteWt, setConfirmDeleteWt] = useState<GitWorktreeItem | null>(null);
  const [editingProj, setEditingProj] = useState<string | null>(null);
  const [envDraft, setEnvDraft] = useState<WorktreeProjectEnv>({
    setupScript: "",
    copyFiles: "",
    envVars: "",
  });

  const updateWt = useCallback(
    (patch: Partial<WorktreeSettingsConfig>) => {
      onUpdateState({ worktreeSettings: { ...cfg, ...patch } });
    },
    [cfg, onUpdateState]
  );

  const defaultRootPlaceholder = `${appInfo?.starkDir || "~/.stark"}/worktrees`;

  const managedWorktrees = useMemo(() => {
    return (worktrees || []).filter((w) => !w.isMain);
  }, [worktrees]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshWorktrees?.();
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenProjectEnv = (projPath: string) => {
    const cur = cfg.projectEnvs[projPath] || { setupScript: "", copyFiles: "", envVars: "" };
    setEnvDraft(cur);
    setEditingProj(projPath);
  };

  const handleSaveProjectEnv = () => {
    if (!editingProj) return;
    updateWt({
      projectEnvs: {
        ...cfg.projectEnvs,
        [editingProj]: { ...envDraft },
      },
    });
    setEditingProj(null);
    onShowToast?.(t("已保存项目本地工作树环境配置"));
  };

  const handleDeleteWt = async (wt: GitWorktreeItem) => {
    if (cfg.askBeforeDelete && confirmDeleteWt?.path !== wt.path) {
      setConfirmDeleteWt(wt);
      return;
    }
    await onRemoveWorktree(wt.path);
    setConfirmDeleteWt(null);
    onShowToast?.(t("已删除工作树"));
  };

  const projects = desktopState.projects || [];

  return (
    <div className="worktrees-settings-root">
      <h1 className="settings-page-title">Worktrees</h1>
      <p className="settings-page-subtitle">
        {cfg.activeTab === "general" ? (
          t("管理项目的独立工作副本")
        ) : (
          <>
            {t("本地环境用于指导 S.T.A.R.K. 如何为项目设置工作树。")}{" "}
            <span className="data-inline-link" style={{ color: "var(--accent-blue)", textDecoration: "none" }}>
              {t("了解更多")}
            </span>
          </>
        )}
      </p>

      {/* Top 2 Tabs: 常规 | 环境 (Images 11 & 12) */}
      <div className="codex-underline-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={cfg.activeTab === "general"}
          className={`codex-tab-pill soft ${cfg.activeTab === "general" ? "active" : ""}`}
          onClick={() => updateWt({ activeTab: "general" })}
        >
          {t("常规")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={cfg.activeTab === "env"}
          className={`codex-tab-pill soft ${cfg.activeTab === "env" ? "active" : ""}`}
          onClick={() => updateWt({ activeTab: "env" })}
        >
          {t("环境")}
        </button>
      </div>

      {/* TAB 1: 常规 (Image 11) */}
      {cfg.activeTab === "general" && (
        <>
          <div className="settings-subhead notif-subhead">{t("创建与清理")}</div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("工作树根目录")}</div>
              <div className="settings-row-desc">{t("留空以使用默认位置")}</div>
            </div>
            <input
              className="wt-root-input"
              placeholder={defaultRootPlaceholder}
              value={cfg.rootDir}
              onChange={(e) => updateWt({ rootDir: e.target.value })}
            />
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("创建工作树前获取远程更新")}</div>
              <div className="settings-row-desc">{t("创建工作树前，检查远程仓库是否有更新的提交")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.fetchBeforeCreate}
              className={`ios-switch ${cfg.fetchBeforeCreate ? "on" : ""}`}
              onClick={() => updateWt({ fetchBeforeCreate: !cfg.fetchBeforeCreate })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("自动删除旧工作树")}</div>
              <div
                className="settings-row-desc"
                style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <span>{t("先保存一份恢复快照")}</span>
                <span title={t("清理前会自动保存未提交修改的补丁快照")}>
                  <Info size={13} style={{ color: "var(--text-muted)" }} />
                </span>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.autoDeleteOld}
              className={`ios-switch ${cfg.autoDeleteOld ? "on" : ""}`}
              onClick={() => updateWt({ autoDeleteOld: !cfg.autoDeleteOld })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="settings-row-line">
            <div style={{ maxWidth: 490 }}>
              <div className="settings-row-label">{t("保留的工作树数量")}</div>
              <div className="settings-row-desc">
                {t(
                  "超过此上限时，S.T.A.R.K. 会删除最旧的空闲工作树，已置顶聊天的工作树也不例外。正在运行的聊天所使用的工作树会计入总数，但仍会保留在磁盘上。"
                )}
              </div>
            </div>
            <input
              type="number"
              min={1}
              max={100}
              className="wt-count-input"
              value={cfg.keepCount}
              onChange={(e) =>
                updateWt({ keepCount: Math.max(1, Math.min(100, Number(e.target.value) || 15)) })
              }
            />
          </div>

          <div className="settings-row-line notif-last-row">
            <div>
              <div className="settings-row-label">{t("删除工作树前询问")}</div>
              <div className="settings-row-desc">{t("适用于你手动删除的工作树")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.askBeforeDelete}
              className={`ios-switch ${cfg.askBeforeDelete ? "on" : ""}`}
              onClick={() => updateWt({ askBeforeDelete: !cfg.askBeforeDelete })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          {/* 托管的工作树 */}
          <div className="browser-section-head-row" style={{ marginTop: 28 }}>
            <div className="settings-subhead" style={{ margin: 0 }}>
              {t("托管的工作树")}
            </div>
            <button
              type="button"
              className="companion-icon-refresh"
              title={t("刷新")}
              onClick={handleRefresh}
            >
              <RefreshCw size={14.5} className={refreshing ? "spin" : ""} />
            </button>
          </div>

          {managedWorktrees.length === 0 ? (
            <div className="wt-empty-label">{t("尚无工作树")}</div>
          ) : (
            managedWorktrees.map((wt) => (
              <div key={wt.path} className="settings-row-line">
                <div style={{ minWidth: 0 }}>
                  <div className="settings-row-label">{wt.branch || baseName(wt.path)}</div>
                  <div
                    className="settings-row-desc"
                    style={{ fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 12 }}
                  >
                    {wt.path}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    title={t(revealInFolderLabel)}
                    onClick={() => window.stark.openInApp(wt.path, "finder")}
                  >
                    <FolderOpen size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title={t("删除")}
                    onClick={() => handleDeleteWt(wt)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </>
      )}

      {/* TAB 2: 环境 (Image 12) */}
      {cfg.activeTab === "env" && (
        <>
          <div className="browser-section-head-row">
            <div className="settings-subhead" style={{ margin: 0 }}>
              {t("选择项目")}
            </div>
            <button
              type="button"
              className="voice-soft-pill"
              onClick={() => onAddProject?.()}
            >
              {t("添加项目")}
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="wt-empty-label">{t("暂未添加项目")}</div>
          ) : (
            projects.map((proj) => {
              const savedEnv = cfg.projectEnvs[proj];
              const summary = savedEnv?.setupScript
                ? savedEnv.setupScript.split(/\r?\n/)[0].slice(0, 48)
                : "";
              return (
                <div key={proj} className="settings-row-line">
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                    <FileText size={16} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div className="settings-row-label">{baseName(proj)}</div>
                      {summary && <div className="settings-row-desc">{summary}</div>}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="wt-plus-circle-btn"
                    title={t("配置本地工作树环境")}
                    onClick={() => handleOpenProjectEnv(proj)}
                  >
                    <Plus size={15} />
                  </button>
                </div>
              );
            })
          )}
        </>
      )}

      {/* Confirm Delete Worktree Modal */}
      {confirmDeleteWt && (
        <div className="voice-modal-overlay" onClick={() => setConfirmDeleteWt(null)}>
          <div
            className="voice-modal-card"
            style={{ maxWidth: 420 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("删除工作树？")}</div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setConfirmDeleteWt(null)}
              >
                <X size={16} />
              </button>
            </div>
            <p className="settings-row-desc" style={{ marginTop: 0 }}>
              {confirmDeleteWt.path}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmDeleteWt(null)}
              >
                {t("取消")}
              </button>
              <button
                type="button"
                className="config-danger-soft-pill"
                onClick={() => handleDeleteWt(confirmDeleteWt)}
              >
                {t("确认删除")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Project Local Worktree Env Modal */}
      {editingProj && (
        <div className="voice-modal-overlay" onClick={() => setEditingProj(null)}>
          <div
            className="voice-modal-card"
            style={{ maxWidth: 540 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="voice-modal-header">
              <div>
                <div className="voice-modal-title">
                  {baseName(editingProj)} · {t("本地工作树环境")}
                </div>
                <div
                  className="settings-row-desc"
                  style={{ fontFamily: '"SF Mono", monospace', fontSize: 11.5 }}
                >
                  {editingProj}
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setEditingProj(null)}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <div className="settings-row-label" style={{ marginBottom: 4 }}>
                  {t("初始化脚本（创建工作树后执行）")}
                </div>
                <textarea
                  className="codex-settings-textarea"
                  rows={4}
                  placeholder={"npm ci\n# 或其他依赖安装命令"}
                  value={envDraft.setupScript}
                  onChange={(e) => setEnvDraft((d) => ({ ...d, setupScript: e.target.value }))}
                />
              </div>

              <div>
                <div className="settings-row-label" style={{ marginBottom: 4 }}>
                  {t("自动复制的忽略文件（每行一个相对路径）")}
                </div>
                <textarea
                  className="codex-settings-textarea"
                  rows={2}
                  placeholder={".env.local\nconfig/secrets.dev.json"}
                  value={envDraft.copyFiles}
                  onChange={(e) => setEnvDraft((d) => ({ ...d, copyFiles: e.target.value }))}
                />
              </div>

              <div>
                <div className="settings-row-label" style={{ marginBottom: 4 }}>
                  {t("环境变量（KEY=VALUE，每行一项）")}
                </div>
                <textarea
                  className="codex-settings-textarea"
                  rows={2}
                  placeholder={"NODE_ENV=development"}
                  value={envDraft.envVars}
                  onChange={(e) => setEnvDraft((d) => ({ ...d, envVars: e.target.value }))}
                />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setEditingProj(null)}
              >
                {t("取消")}
              </button>
              <button type="button" className="btn-primary" onClick={handleSaveProjectEnv}>
                {t("保存")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
