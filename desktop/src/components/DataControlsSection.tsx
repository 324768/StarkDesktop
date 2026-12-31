import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Copy, Trash2, X } from "lucide-react";
import type { DataControlsConfig, DesktopState, ShareLinkItem } from "../types";
import { useI18n } from "../i18n";

interface DataControlsSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onOpenArchived: () => void;
  onArchiveAllChats: () => Promise<void>;
  onDeleteAllChats: () => Promise<void>;
  onShowToast?: (msg: string) => void;
}

const DEFAULT_DATA_CONTROLS: DataControlsConfig = {
  improveModelForEveryone: false,
  workModeNetworkAccess: true,
  marketingEmails: false,
  marketingAnalytics: false,
};

export const DataControlsSection: React.FC<DataControlsSectionProps> = ({
  desktopState,
  onUpdateState,
  onOpenArchived,
  onArchiveAllChats,
  onDeleteAllChats,
  onShowToast,
}) => {
  const { t, resolvedLang } = useI18n();
  const removeNotice = resolvedLang.startsWith("zh")
    ? "列表中的 Grok Build 聊天将永久删除，无法撤销。Codex CLI 聊天会从列表移除，并在 Codex 中归档。"
    : "Listed Grok Build chats will be permanently deleted. Codex CLI chats will be removed from the list and archived in Codex.";
  const cfg = useMemo<DataControlsConfig>(
    () => ({ ...DEFAULT_DATA_CONTROLS, ...(desktopState.dataControls || {}) }),
    [desktopState.dataControls]
  );

  const [sharesOpen, setSharesOpen] = useState(false);
  const [shares, setShares] = useState<ShareLinkItem[]>([]);
  const [marketingOpen, setMarketingOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<null | "reset" | "archive_all" | "delete_all">(
    null
  );
  const [busy, setBusy] = useState(false);

  const updateDataCfg = useCallback(
    (patch: Partial<DataControlsConfig>) => {
      onUpdateState({ dataControls: { ...cfg, ...patch } });
    },
    [cfg, onUpdateState]
  );

  useEffect(() => {
    if (!sharesOpen) return;
    window.stark
      .dataListShares()
      .then((list) => setShares(Array.isArray(list) ? list : []))
      .catch(() => setShares([]));
  }, [sharesOpen]);

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction === "reset") {
        const res = await window.stark.dataResetWork();
        onShowToast?.(res?.ok ? t("S.T.A.R.K. Work 环境已重置") : res?.error || t("重置失败"));
      } else if (confirmAction === "archive_all") {
        await onArchiveAllChats();
      } else if (confirmAction === "delete_all") {
        await onDeleteAllChats();
      }
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="data-controls-root">
      <h1 className="settings-page-title">{t("数据管理")}</h1>
      <p className="settings-page-subtitle">
        {t("管理你的聊天历史记录，并选择 S.T.A.R.K. 如何使用你的数据")}
      </p>

      {/* 1. 共享链接 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("共享链接")}</div>
          <div className="settings-row-desc">{t("查看你创建的聊天分享链接")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => setSharesOpen(true)}
        >
          {t("管理")}
        </button>
      </div>

      {/* 2. 为所有用户改进模型 (Disabled off switch matching Image 5) */}
      <div className="settings-row-line">
        <div style={{ maxWidth: 520 }}>
          <div className="settings-row-label">{t("为所有用户改进模型")}</div>
          <div className="settings-row-desc">
            {t(
              "默认情况下，S.T.A.R.K. 不会使用此工作空间的数据来训练或改进其模型。此套餐不提供允许将数据用于模型训练的选项。"
            )}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={false}
          disabled
          className="ios-switch disabled-locked"
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 3. 工作模式网络访问 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("工作模式网络访问")}</div>
          <div className="settings-row-desc">
            {t("允许 S.T.A.R.K. 工作模式在执行任务时访问互联网")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.workModeNetworkAccess}
          className={`ios-switch ${cfg.workModeNetworkAccess ? "on" : ""}`}
          onClick={() =>
            updateDataCfg({ workModeNetworkAccess: !cfg.workModeNetworkAccess })
          }
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 4. 重置 S.T.A.R.K. Work */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("重置 S.T.A.R.K. Work")}</div>
          <div className="settings-row-desc">{t("删除工作环境中的文件和其他数据，重新开始")}</div>
        </div>
        <button
          type="button"
          className="config-danger-soft-pill"
          onClick={() => setConfirmAction("reset")}
        >
          {t("重置")}
        </button>
      </div>

      {/* 5. 已归档的聊天 (Clickable chevron row) */}
      <button
        type="button"
        className="settings-row-line data-chevron-row"
        onClick={onOpenArchived}
      >
        <div>
          <div className="settings-row-label">{t("已归档的聊天")}</div>
          <div className="settings-row-desc">{t("查看或恢复你已归档的聊天")}</div>
        </div>
        <ChevronRight size={16} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
      </button>

      {/* 6. 归档所有聊天 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("归档所有聊天")}</div>
          <div className="settings-row-desc">{t("将你的聊天移至“已归档的聊天”，以便日后恢复")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => setConfirmAction("archive_all")}
        >
          {t("全部归档")}
        </button>
      </div>

      {/* 7. 删除所有聊天 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("删除所有聊天")}</div>
          <div className="settings-row-desc">{removeNotice}</div>
        </div>
        <button
          type="button"
          className="config-danger-soft-pill"
          onClick={() => setConfirmAction("delete_all")}
        >
          {t("全部删除")}
        </button>
      </div>

      {/* 8. 营销隐私 */}
      <button
        type="button"
        className="settings-row-line data-chevron-row notif-last-row"
        onClick={() => setMarketingOpen(true)}
      >
        <div>
          <div className="settings-row-label">{t("营销隐私")}</div>
          <div className="settings-row-desc">{t("选择如何将你的数据用于营销")}</div>
        </div>
        <ChevronRight size={16} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
      </button>

      {/* 共享链接 Modal (Exact Image 6) */}
      {sharesOpen && (
        <div className="voice-modal-overlay" onClick={() => setSharesOpen(false)}>
          <div className="data-shares-modal" onClick={(e) => e.stopPropagation()}>
            <div className="data-shares-head">
              <div style={{ paddingRight: 16 }}>
                <div className="data-shares-title">{t("共享链接")}</div>
                <div className="data-shares-desc">
                  {t(
                    "任何知道共享链接的人都可以查看共享的图像、消息、聊天或定时任务。删除共享链接后，其他人将无法再查看相应的共享内容。此操作不会删除你的原始内容。"
                  )}{" "}
                  <span className="data-inline-link">{t("了解更多")}</span>
                </div>
              </div>
              <button
                type="button"
                className="data-modal-close-btn"
                onClick={() => setSharesOpen(false)}
                aria-label={t("关闭")}
              >
                <X size={16} />
              </button>
            </div>

            <div className="data-shares-body">
              {shares.length === 0 ? (
                <div className="data-shares-empty">{t("你没有共享链接")}</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {shares.map((s) => (
                    <div key={s.id} className="settings-row-line">
                      <div style={{ minWidth: 0 }}>
                        <div className="settings-row-label">{s.title}</div>
                        <div className="settings-row-desc">{s.url}</div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => {
                            window.stark.copyText(s.url);
                            onShowToast?.(t("已复制链接"));
                          }}
                        >
                          <Copy size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={async () => {
                            const res = await window.stark.dataDeleteShare(s.id);
                            if (res?.ok) setShares(res.shares || []);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 营销隐私 Modal */}
      {marketingOpen && (
        <div className="voice-modal-overlay" onClick={() => setMarketingOpen(false)}>
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("营销隐私")}</div>
              <button type="button" className="icon-btn" onClick={() => setMarketingOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">{t("产品更新与活动通知")}</div>
                <div className="settings-row-desc">{t("接收 S.T.A.R.K. 新功能发布邮件")}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cfg.marketingEmails}
                className={`ios-switch ${cfg.marketingEmails ? "on" : ""}`}
                onClick={() => updateDataCfg({ marketingEmails: !cfg.marketingEmails })}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>
            <div className="settings-row-line notif-last-row">
              <div>
                <div className="settings-row-label">{t("匿名使用统计")}</div>
                <div className="settings-row-desc">{t("默认关闭，本地运行数据不上传外部服务器")}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cfg.marketingAnalytics}
                className={`ios-switch ${cfg.marketingAnalytics ? "on" : ""}`}
                onClick={() => updateDataCfg({ marketingAnalytics: !cfg.marketingAnalytics })}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Action Modal */}
      {confirmAction && (
        <div className="voice-modal-overlay" onClick={() => !busy && setConfirmAction(null)}>
          <div
            className="voice-modal-card"
            style={{ maxWidth: 420 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="voice-modal-header">
              <div className="voice-modal-title">
                {confirmAction === "reset"
                  ? t("重置 S.T.A.R.K. Work？")
                  : confirmAction === "archive_all"
                    ? t("归档所有聊天？")
                    : t("删除所有聊天")}
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={busy}
                onClick={() => setConfirmAction(null)}
              >
                <X size={16} />
              </button>
            </div>
            <p className="settings-row-desc" style={{ marginTop: 0, lineHeight: 1.6 }}>
              {confirmAction === "reset"
                ? t("将清理本地截图缓存、草图、诊断日志及内置浏览器临时数据，不会删除你的项目源代码。")
                : confirmAction === "archive_all"
                  ? t("所有当前会话将移至「已归档的聊天」，你随时可以恢复它们。")
                  : removeNotice}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => setConfirmAction(null)}
              >
                {t("取消")}
              </button>
              <button
                type="button"
                className={
                  confirmAction === "archive_all" ? "btn-primary" : "config-danger-soft-pill"
                }
                disabled={busy}
                onClick={executeConfirmedAction}
              >
                {confirmAction === "reset"
                  ? t("确认重置")
                  : confirmAction === "archive_all"
                    ? t("确认全部归档")
                    : t("确认全部删除")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
