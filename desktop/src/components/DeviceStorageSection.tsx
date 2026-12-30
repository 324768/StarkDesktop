import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import type { DesktopState, DetailedStorageStats } from "../types";
import { useI18n } from "../i18n";

interface DeviceStorageSectionProps {
  desktopState: DesktopState;
  onJumpSection: (sec: string) => void;
  onDeleteThread: (sessionId: string) => Promise<void> | void;
  onShowToast?: (msg: string) => void;
}

function fmtBytesZh(bytes: number): string {
  if (!bytes || bytes <= 0) return "0字节";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  const rounded = i === 0 ? String(Math.round(val)) : val >= 100 ? val.toFixed(0) : val.toFixed(1).replace(/\.0$/, "");
  return `${rounded} ${units[i]}`;
}

export const DeviceStorageSection: React.FC<DeviceStorageSectionProps> = ({
  desktopState,
  onJumpSection,
  onDeleteThread,
  onShowToast,
}) => {
  const { t } = useI18n();
  const [stats, setStats] = useState<DetailedStorageStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.stark.getDetailedStorageStats();
      setStats(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const total = Math.max(1, stats?.totalBytes || 0);
  const chatPct = stats ? (stats.chatBytes / total) * 100 : 0;
  const wtPct = stats ? (stats.worktreeBytes / total) * 100 : 0;
  const visPct = stats ? (stats.visualBytes / total) * 100 : 0;
  const otherPct = stats ? Math.max(0, 100 - chatPct - wtPct - visPct) : 0;

  const handleDeleteSession = async (sessionId: string) => {
    setDeletingId(sessionId);
    try {
      await onDeleteThread(sessionId);
      await loadStats();
      onShowToast?.(t("已永久删除会话"));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="storage-settings-root">
      <h1 className="settings-page-title">{t("设备存储")}</h1>
      <p className="settings-page-subtitle">{t("查看此电脑的存储空间占用情况并管理本地文件")}</p>

      {/* 此设备 */}
      <div className="settings-subhead" style={{ marginBottom: 4 }}>
        {t("此设备")}
      </div>
      <div className="settings-row-desc config-section-note">
        {t("管理存储在此电脑上的聊天和工作树")}
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("管理工作树")}</div>
          <div className="settings-row-desc">{t("查看工作副本，并选择要保留的旧工作树数量")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => onJumpSection("worktrees")}
        >
          {t("管理")}
        </button>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("已归档的聊天")}</div>
          <div className="settings-row-desc">{t("恢复或删除单个已归档的聊天")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => onJumpSection("archived")}
        >
          {t("管理")}
        </button>
      </div>

      <div className="settings-row-line notif-last-row">
        <div>
          <div className="settings-row-label">{t("清理旧聊天")}</div>
          <div className="settings-row-desc">{t("永久删除前，请先查看聊天及其子智能体")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => setCleanupOpen(true)}
        >
          {t("查看")}
        </button>
      </div>

      {/* Stacked Storage Bar (Exact Image 1) */}
      <div className="storage-meter-block">
        <div className="storage-meter-head">
          <div className="storage-meter-title">
            S.T.A.R.K. {t("占用")} {stats ? fmtBytesZh(stats.totalBytes) : "..."}
          </div>
          <button
            type="button"
            className="voice-soft-pill"
            style={{ minWidth: 82 }}
            disabled={loading}
            onClick={loadStats}
          >
            {loading && <RefreshCw size={12.5} className="spin" />}
            <span>{t("刷新")}</span>
          </button>
        </div>

        <div className="storage-stacked-bar" aria-label={t("存储占用分布")}>
          {chatPct > 0 && (
            <div className="storage-seg chat" style={{ width: `${Math.max(chatPct, 1)}%` }} />
          )}
          {wtPct > 0 && (
            <div className="storage-seg worktree" style={{ width: `${Math.max(wtPct, 1)}%` }} />
          )}
          {visPct > 0 && (
            <div className="storage-seg visual" style={{ width: `${Math.max(visPct, 0.8)}%` }} />
          )}
          {otherPct > 0 && (
            <div className="storage-seg other" style={{ width: `${otherPct}%` }} />
          )}
        </div>

        <div className="storage-legend-row">
          <div className="storage-legend-item">
            <div className="storage-legend-label">
              <span className="storage-dot chat" />
              <span>{t("聊天存储空间")}</span>
            </div>
            <div className="storage-legend-val">{stats ? fmtBytesZh(stats.chatBytes) : "—"}</div>
          </div>

          <div className="storage-legend-item">
            <div className="storage-legend-label">
              <span className="storage-dot worktree" />
              <span>{t("工作树")}</span>
            </div>
            <div className="storage-legend-val">{stats ? fmtBytesZh(stats.worktreeBytes) : "—"}</div>
          </div>

          <div className="storage-legend-item">
            <div className="storage-legend-label">
              <span className="storage-dot visual" />
              <span>{t("可视化内容")}</span>
            </div>
            <div className="storage-legend-val">{stats ? fmtBytesZh(stats.visualBytes) : "—"}</div>
          </div>

          <div className="storage-legend-item">
            <div className="storage-legend-label">
              <span className="storage-dot other" />
              <span>{t("其他")}</span>
            </div>
            <div className="storage-legend-val">{stats ? fmtBytesZh(stats.otherBytes) : "—"}</div>
          </div>
        </div>

        <button
          type="button"
          className="storage-breakdown-toggle"
          onClick={() => setBreakdownOpen((v) => !v)}
          aria-expanded={breakdownOpen}
        >
          <span className={`storage-breakdown-caret ${breakdownOpen ? "open" : ""}`} aria-hidden="true">
            {breakdownOpen ? "▼" : "▶"}
          </span>
          <span>{t("聊天存储空间占用明细")}</span>
        </button>

        {breakdownOpen && (
          <div className="storage-category-breakdown">
            {(
              [
                [t("聊天"), stats?.chatCategories?.chats ?? stats?.chatBytes ?? 0],
                [t("子智能体"), stats?.chatCategories?.subagents ?? 0],
                [t("已归档的聊天"), stats?.chatCategories?.archivedChats ?? 0],
                [t("未分类的聊天记录文件"), stats?.chatCategories?.unclassifiedFiles ?? 0],
                [t("共享历史记录数据库"), stats?.chatCategories?.sharedHistoryDb ?? 0],
              ] as Array<[string, number]>
            ).map(([label, bytes]) => (
              <div key={label} className="storage-category-row">
                <span className="storage-category-label">{label}</span>
                <span className="storage-category-size">{stats ? fmtBytesZh(bytes) : "—"}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 各文件夹的存储用量 */}
      <div className="settings-subhead" style={{ marginTop: 26, marginBottom: 4 }}>
        {t("各文件夹的存储用量")}
      </div>

      {(stats?.folders || []).map((folder) => (
        <div key={folder.id} className="settings-row-line">
          <div style={{ minWidth: 0 }}>
            <div className="settings-row-label">{folder.name}</div>
            <div className="settings-row-desc" style={{ fontFamily: '"SF Mono", ui-monospace, monospace' }}>
              {folder.path}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
            <span className="storage-folder-size">{fmtBytesZh(folder.bytes)}</span>
            <button
              type="button"
              className="voice-soft-pill"
              onClick={() => window.stark.openInApp(folder.path, "finder")}
            >
              {t("浏览")}
            </button>
          </div>
        </div>
      ))}

      {/* 清理旧聊天 Modal */}
      {cleanupOpen && (
        <div className="voice-modal-overlay" onClick={() => setCleanupOpen(false)}>
          <div
            className="voice-modal-card"
            style={{ maxWidth: 580 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="voice-modal-header">
              <div>
                <div className="voice-modal-title">{t("清理旧聊天")}</div>
                <div className="settings-row-desc">{t("按本机磁盘空间从大到小列出真实会话")}</div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setCleanupOpen(false)}>
                <X size={16} />
              </button>
            </div>

            {!stats || stats.chatBreakdown.length === 0 ? (
              <div className="settings-row-desc" style={{ padding: "24px 0", textAlign: "center" }}>
                {t("暂无可清理的本地聊天记录")}
              </div>
            ) : (
              <div style={{ maxHeight: 380, overflowY: "auto" }}>
                {stats.chatBreakdown.map((item) => {
                  const title = desktopState.threadTitles?.[item.sessionId] || item.sessionId;
                  return (
                    <div key={item.sessionId} className="settings-row-line">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          className="settings-row-label"
                          style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                        >
                          {title}
                        </div>
                        <div className="settings-row-desc">
                          {fmtBytesZh(item.bytes)} · {item.files} {t("个文件")}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="config-danger-soft-pill"
                        disabled={deletingId === item.sessionId}
                        onClick={() => handleDeleteSession(item.sessionId)}
                      >
                        {t("永久删除")}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
