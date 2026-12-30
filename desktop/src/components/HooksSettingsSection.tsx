import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Anchor,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type { HooksListPayload, LifecycleHookItem } from "../types";
import { useI18n } from "../i18n";

interface HooksSettingsSectionProps {
  onShowToast?: (msg: string) => void;
}

const HOOK_EVENT_META: Array<{ event: string; descKey: string }> = [
  { event: "PreToolUse", descKey: "工具执行前" },
  { event: "PermissionRequest", descKey: "当请求权限时" },
  { event: "PostToolUse", descKey: "工具执行后" },
  { event: "SessionStart", descKey: "当新会话开始时" },
  { event: "UserPromptSubmit", descKey: "当提交提示词时" },
  { event: "Stop", descKey: "当任务结束时" },
  { event: "Notification", descKey: "当收到通知时" },
];

export const HooksSettingsSection: React.FC<HooksSettingsSectionProps> = ({ onShowToast }) => {
  const { t } = useI18n();
  const [data, setData] = useState<HooksListPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [expandedHookIds, setExpandedHookIds] = useState<Record<string, boolean>>({});
  const [addFormOpen, setAddFormOpen] = useState(false);

  const [nameDraft, setNameDraft] = useState("");
  const [eventDraft, setEventDraft] = useState("PreToolUse");
  const [matcherDraft, setMatcherDraft] = useState("*");
  const [cmdDraft, setCmdDraft] = useState("");

  const loadHooks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.stark.hooksList();
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHooks();
  }, [loadHooks]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const applyHookPayload = (
    res: ({ ok: boolean; error?: string } & Partial<HooksListPayload>) | null | undefined
  ) => {
    if (!res?.ok || !res.hooks) return false;
    setData((prev) => ({
      hooksFile: res.hooksFile || prev?.hooksFile || "",
      tomlPath: res.tomlPath || prev?.tomlPath || "",
      totalCount: res.totalCount ?? res.hooks!.length,
      pendingReviewCount: res.pendingReviewCount ?? 0,
      hooks: res.hooks!,
    }));
    return true;
  };

  const handleAddHook = async () => {
    if (!cmdDraft.trim()) return;
    const res = await window.stark.hooksSave({
      name: nameDraft.trim() || undefined,
      event: eventDraft,
      matcher: matcherDraft.trim() || "*",
      command: cmdDraft.trim(),
      enabled: true,
      approved: true,
    });
    if (applyHookPayload(res)) {
      setNameDraft("");
      setCmdDraft("");
      setAddFormOpen(false);
      onShowToast?.(t("已添加生命周期钩子"));
    }
  };

  const handleUpdateHook = async (id: string, patch: Partial<LifecycleHookItem>) => {
    const res = await window.stark.hooksUpdate(id, patch);
    applyHookPayload(res);
  };

  const handleTrustAll = async () => {
    const res = await window.stark.hooksTrustAll();
    if (applyHookPayload(res)) {
      onShowToast?.(t("已信任全部待审核钩子"));
    }
  };

  const handleDeleteHook = async (id: string) => {
    const res = await window.stark.hooksDelete(id);
    if (applyHookPayload(res)) {
      onShowToast?.(t("已删除钩子"));
    }
  };

  const handleOpenSource = (hk: LifecycleHookItem) => {
    const targetPath = hk.source === "config.toml" ? data?.tomlPath : data?.hooksFile;
    if (targetPath) {
      window.stark.configOpenFile(targetPath).catch(() => {
        window.stark.openInApp(targetPath, "finder");
      });
    }
  };

  const toggleExpandHook = (id: string) => {
    setExpandedHookIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const groupedHooks = useMemo(() => {
    const list = data?.hooks || [];
    const byEvent = new Map<string, LifecycleHookItem[]>();
    for (const hk of list) {
      const key = hk.event || "PreToolUse";
      const arr = byEvent.get(key) || [];
      arr.push(hk);
      byEvent.set(key, arr);
    }

    const ordered: Array<{ event: string; desc: string; items: LifecycleHookItem[]; hasUntrusted: boolean }> = [];
    const seen = new Set<string>();

    for (const meta of HOOK_EVENT_META) {
      const items = byEvent.get(meta.event);
      if (items && items.length > 0) {
        seen.add(meta.event);
        ordered.push({
          event: meta.event,
          desc: t(meta.descKey),
          items,
          hasUntrusted: items.some((x) => x.approved === false),
        });
      }
    }

    for (const [ev, items] of byEvent.entries()) {
      if (seen.has(ev) || items.length === 0) continue;
      ordered.push({
        event: ev,
        desc: t("自定义生命周期事件"),
        items,
        hasUntrusted: items.some((x) => x.approved === false),
      });
    }

    return ordered;
  }, [data?.hooks, t]);

  const totalCount = data?.totalCount || 0;
  const pendingCount = data?.pendingReviewCount || 0;

  return (
    <div className="hooks-settings-root">
      <div className="config-settings-header">
        <div>
          <h1 className="settings-page-title">{t("钩子")}</h1>
          <p className="settings-page-subtitle">
            {t("通过配置和已启用的插件管理生命周期钩子。")}{" "}
            <button
              type="button"
              className="data-inline-link-btn"
              style={{ color: "var(--accent-blue)", textDecoration: "none" }}
              onClick={() => setModalOpen(true)}
            >
              {t("了解更多")}
            </button>
          </p>
        </div>
        <button
          type="button"
          className="companion-icon-refresh"
          title={t("刷新")}
          onClick={loadHooks}
        >
          <RefreshCw size={15} className={loading ? "spin" : ""} />
        </button>
      </div>

      {/* 来自配置 */}
      <div className="settings-subhead notif-subhead">{t("来自配置")}</div>

      <button
        type="button"
        className="settings-row-line data-chevron-row notif-last-row"
        onClick={() => setModalOpen(true)}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Settings size={16} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
          <div>
            <div className="settings-row-label">{t("用户配置")}</div>
            <div className="settings-row-desc">
              {totalCount} {t("个钩子")}
            </div>
          </div>
        </div>

        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          {pendingCount > 0 && (
            <span className="hooks-pending-inline">
              <AlertCircle size={13.5} />
              <span>
                {pendingCount} {t("项待审核")}
              </span>
            </span>
          )}
          <ChevronRight size={15} style={{ color: "var(--text-muted)" }} />
        </div>
      </button>

      {/* 用户配置 Modal Overlay (Exact Image 10) */}
      {modalOpen && (
        <div className="hooks-modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="hooks-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="hooks-modal-header">
              <div>
                <div className="hooks-modal-title-row">
                  <Settings size={17} strokeWidth={1.8} className="hooks-modal-gear" />
                  <span>{t("用户配置")}</span>
                </div>
                <div className="hooks-modal-subtitle">{t("所有项目")}</div>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={t("关闭")}
                onClick={() => setModalOpen(false)}
              >
                <X size={17} />
              </button>
            </div>

            {/* Sandbox Safety Warning Banner */}
            <div className="hooks-warning-banner">
              <div className="hooks-warning-left">
                <AlertCircle size={16} className="hooks-warning-icon" />
                <span>{t("Hook 在沙盒外运行，可能存在安全风险")}</span>
              </div>
              <button
                type="button"
                className="hooks-trust-all-btn"
                disabled={pendingCount === 0}
                onClick={handleTrustAll}
              >
                {t("全部信任")}
              </button>
            </div>

            {/* Grouped Lifecycle Hooks List */}
            <div className="hooks-grouped-scroll">
              {groupedHooks.length === 0 ? (
                <div className="hooks-empty-card">
                  <div className="hooks-empty-title">{t("暂未配置任何生命周期钩子")}</div>
                  <div className="hooks-empty-desc">
                    {t("可点击下方“添加钩子”创建，或在 config.toml 中声明 [[hooks]]。")}
                  </div>
                </div>
              ) : (
                <div className="hooks-grouped-card">
                  {groupedHooks.map((group) => (
                    <div key={group.event} className="hooks-group-block">
                      <div className="hooks-group-header">
                        <div className="hooks-group-header-left">
                          <Anchor size={15} strokeWidth={1.8} className="hooks-anchor-icon" />
                          <div>
                            <div className="hooks-group-event">{group.event}</div>
                            <div className="hooks-group-desc">{group.desc}</div>
                          </div>
                        </div>
                        {group.hasUntrusted && (
                          <span title={t("包含待审核钩子")} style={{ display: "inline-flex" }}>
                            <AlertCircle size={15} className="hooks-warning-icon" />
                          </span>
                        )}
                      </div>

                      {group.items.map((hk, idx) => {
                        const expanded = Boolean(expandedHookIds[hk.id]);
                        const displayName = hk.name?.trim() || `${t("钩子")} ${idx + 1}`;
                        const isTrusted = hk.approved !== false;

                        return (
                          <div key={hk.id} className="hooks-item-wrap">
                            <div className="hooks-item-row">
                              <button
                                type="button"
                                className="hooks-item-name-btn"
                                onClick={() => toggleExpandHook(hk.id)}
                                title={hk.command}
                              >
                                {displayName}
                              </button>

                              <div className="hooks-item-actions">
                                <button
                                  type="button"
                                  className="hooks-icon-ghost"
                                  title={t("打开配置文件")}
                                  onClick={() => handleOpenSource(hk)}
                                >
                                  <ExternalLink size={13.5} />
                                </button>
                                <button
                                  type="button"
                                  className={`hooks-icon-ghost ${expanded ? "rotated" : ""}`}
                                  title={t("查看详情")}
                                  onClick={() => toggleExpandHook(hk.id)}
                                >
                                  <ChevronDown size={14} />
                                </button>

                                {!isTrusted && !hk.readOnly && (
                                  <button
                                    type="button"
                                    className="hooks-trust-pill"
                                    onClick={() => handleUpdateHook(hk.id, { approved: true })}
                                  >
                                    <ShieldCheck size={13.5} />
                                    <span>{t("信任")}</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isTrusted && hk.enabled}
                                  disabled={!isTrusted || Boolean(hk.readOnly)}
                                  className={`ios-switch ${isTrusted && hk.enabled ? "on" : ""} ${
                                    !isTrusted || hk.readOnly ? "disabled-muted" : ""
                                  }`}
                                  onClick={() => {
                                    if (!isTrusted || hk.readOnly) return;
                                    handleUpdateHook(hk.id, { enabled: !hk.enabled });
                                  }}
                                >
                                  <span className="ios-switch-thumb" />
                                </button>
                              </div>
                            </div>

                            {expanded && (
                              <div className="hooks-item-detail">
                                <div className="hooks-item-cmd">{hk.command}</div>
                                <div className="hooks-item-meta-row">
                                  <span className="hooks-meta-tag">
                                    {t("匹配器")}: {hk.matcher || "*"}
                                  </span>
                                  <span className="hooks-meta-tag">
                                    {hk.source === "config.toml" ? "config.toml" : "hooks.json"}
                                  </span>
                                  {!hk.readOnly && (
                                    <button
                                      type="button"
                                      className="hooks-delete-inline"
                                      onClick={() => handleDeleteHook(hk.id)}
                                    >
                                      <Trash2 size={12.5} />
                                      <span>{t("删除")}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Collapsible Add Hook Footer */}
            {addFormOpen ? (
              <div className="hooks-add-drawer">
                <div className="hooks-add-grid">
                  <select
                    className="pill-select"
                    value={eventDraft}
                    onChange={(e) => setEventDraft(e.target.value)}
                  >
                    {HOOK_EVENT_META.map((m) => (
                      <option key={m.event} value={m.event}>
                        {m.event} ({t(m.descKey)})
                      </option>
                    ))}
                  </select>
                  <input
                    className="text-input"
                    placeholder={t("名称（可选，如 钩子 1）")}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                  />
                  <input
                    className="text-input"
                    placeholder={t("匹配器（如 *）")}
                    value={matcherDraft}
                    onChange={(e) => setMatcherDraft(e.target.value)}
                  />
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <input
                    autoFocus
                    className="text-input"
                    style={{ flex: 1 }}
                    placeholder={t("输入 Shell 命令（如 npm run lint）")}
                    value={cmdDraft}
                    onChange={(e) => setCmdDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleAddHook();
                    }}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setAddFormOpen(false)}
                  >
                    {t("取消")}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!cmdDraft.trim()}
                    onClick={handleAddHook}
                  >
                    {t("添加")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="hooks-modal-footer">
                <button
                  type="button"
                  className="voice-soft-pill"
                  onClick={() => setAddFormOpen(true)}
                >
                  <Plus size={13.5} />
                  <span>{t("添加钩子")}</span>
                </button>
                <button
                  type="button"
                  className="hooks-open-file-link"
                  onClick={() => {
                    if (data?.hooksFile) {
                      window.stark.openInApp(data.hooksFile, "finder");
                    }
                  }}
                >
                  {data?.hooksFile || "~/.stark/hooks.json"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
