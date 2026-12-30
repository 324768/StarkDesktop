import React, { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  FileCode2,
  FileDiff,
  FileText,
  GitMerge,
  Globe,
  MessageCircle,
  Paperclip,
  Pin,
  Plus,
  Puzzle,
  RefreshCw,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { ChatMessage, GitFileStatus, GitRepoStatus, SideChatRecord } from "../types";
import { PowertoolsTaskProgressCard } from "./PowertoolsRuntime";
import { useI18n } from "../i18n";

function baseName(p: string): string {
  const clean = (p || "").replace(/\/+$/, "");
  const idx = clean.lastIndexOf("/");
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

export interface SummarySubagentItem {
  id: string;
  title: string;
  status: string;
}

interface SummaryDrawerProps {
  variant?: "drawer" | "popover" | "inline";
  width?: number;
  pinned?: boolean;
  onTogglePin?: () => void;
  activeCwd: string;
  gitStatus: GitRepoStatus | null;
  sideChats: SideChatRecord[];
  subagents: SummarySubagentItem[];
  sources: string[];
  sourceThumbs?: Record<string, string>;
  messages?: ChatMessage[];
  isRunning?: boolean;
  hasPendingPermission?: boolean;
  powertoolsProgressEnabled?: boolean;
  onAddSources: () => void;
  onOpenSideChat: (record?: SideChatRecord) => void;
  onNewSideChat: () => void;
  onOpenFiles?: () => void;
  onOpenTerminal?: () => void;
  onOpenBrowser?: () => void;
  onOpenPlugins?: () => void;
  onInspectFileDiff: (f: GitFileStatus) => void;
  onInspectSourceFile: (path: string) => void;
  onViewAllChanges: () => void;
  onRefreshGit: () => void;
  onClosePopover?: () => void;
}

export const SummaryDrawer: React.FC<SummaryDrawerProps> = ({
  variant = "drawer",
  width,
  pinned = false,
  onTogglePin,
  activeCwd,
  gitStatus,
  sideChats,
  subagents,
  sources,
  sourceThumbs = {},
  messages = [],
  isRunning = false,
  hasPendingPermission = false,
  powertoolsProgressEnabled = false,
  onAddSources,
  onOpenSideChat,
  onNewSideChat,
  onOpenFiles,
  onOpenTerminal,
  onOpenBrowser,
  onOpenPlugins,
  onInspectFileDiff,
  onInspectSourceFile,
  onViewAllChanges,
  onRefreshGit,
  onClosePopover,
}) => {
  const { t } = useI18n();
  const [subagentsExpanded, setSubagentsExpanded] = useState(false);
  const [showAllSources, setShowAllSources] = useState(false);
  const containerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (variant !== "popover" || !onClosePopover) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        const targetEl = e.target as HTMLElement | null;
        if (targetEl?.closest?.('[data-summary-toggle="true"]')) return;
        onClosePopover();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClosePopover();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [variant, onClosePopover]);

  const repoName = baseName(gitStatus?.root || activeCwd);
  const files = gitStatus?.files || [];
  const completedSubagents = subagents.filter((s) => s.status === "completed").length;
  const runningSubagents = subagents.filter(
    (s) => s.status !== "completed" && s.status !== "failed"
  ).length;
  const displayedSources = showAllSources ? sources : sources.slice(0, 4);

  return (
    <aside
      ref={containerRef}
      className={
        variant === "inline"
          ? "summary-inline-card"
          : variant === "popover"
            ? "summary-popover-card"
            : "summary-drawer"
      }
      style={variant === "drawer" && width ? { width, minWidth: 272 } : undefined}
    >
      {/* Top Overview Header + Quick Launch Navigation (Exact Image 1 & 2 Card UI) */}
      <div className="summary-overview-head">
        <span className="summary-overview-title">{t("概览")}</span>
        <div className="summary-overview-head-actions">
          {onTogglePin && (
            <div className="summary-pin-wrap">
              <button
                type="button"
                className={`icon-btn summary-head-btn ${pinned ? "pinned" : ""}`}
                onClick={onTogglePin}
                aria-label={t("固定概览面板（窄窗口不自动隐藏）")}
              >
                <Pin size={14} strokeWidth={1.75} />
              </button>
              <span className="summary-pin-tooltip" role="tooltip">
                {pinned
                  ? t("已固定概览面板（点击取消固定）")
                  : t("固定概览面板（窄窗口不自动隐藏）")}
              </span>
            </div>
          )}
          <button
            type="button"
            className="icon-btn summary-head-btn"
            onClick={onRefreshGit}
            title={t("刷新更改")}
          >
            <RefreshCw size={13.5} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="summary-quick-nav">
        <button
          type="button"
          className="summary-quick-row"
          onClick={() => {
            onViewAllChanges();
            onClosePopover?.();
          }}
        >
          <FileDiff size={15} strokeWidth={1.7} />
          <span className="summary-quick-label">{t("审查")}</span>
          {files.length > 0 && <span className="summary-count-pill">{files.length}</span>}
        </button>

        {onOpenFiles && (
          <button
            type="button"
            className="summary-quick-row"
            onClick={() => {
              onOpenFiles();
              onClosePopover?.();
            }}
          >
            <FileText size={15} strokeWidth={1.7} />
            <span className="summary-quick-label">{t("文件")}</span>
          </button>
        )}

        {onOpenTerminal && (
          <button
            type="button"
            className="summary-quick-row"
            onClick={() => {
              onOpenTerminal();
              onClosePopover?.();
            }}
          >
            <Terminal size={15} strokeWidth={1.7} />
            <span className="summary-quick-label">{t("终端")}</span>
          </button>
        )}

        {onOpenBrowser && (
          <button
            type="button"
            className="summary-quick-row"
            onClick={() => {
              onOpenBrowser();
              onClosePopover?.();
            }}
          >
            <Globe size={15} strokeWidth={1.7} />
            <span className="summary-quick-label">{t("浏览器")}</span>
          </button>
        )}

        <button
          type="button"
          className="summary-quick-row"
          onClick={() => {
            onOpenSideChat(sideChats[0]);
            onClosePopover?.();
          }}
        >
          <MessageCircle size={15} strokeWidth={1.7} />
          <span className="summary-quick-label">{t("侧边聊天")}</span>
          {sideChats.length > 0 && <span className="summary-count-pill">{sideChats.length}</span>}
        </button>

        {onOpenPlugins && (
          <button
            type="button"
            className="summary-quick-row"
            onClick={() => {
              onOpenPlugins();
              onClosePopover?.();
            }}
          >
            <Puzzle size={15} strokeWidth={1.7} />
            <span className="summary-quick-label">{t("插件")}</span>
            <ChevronRight size={13.5} style={{ color: "var(--text-muted)", marginLeft: "auto" }} />
          </button>
        )}
      </div>

      {/* 1. 已修改的文件 */}
      <div className="summary-section summary-card-divider">
        <div className="summary-section-head">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span>{t("已修改的文件")}</span>
            <span className="summary-count-pill">{files.length}</span>
          </span>
          {files.length > 0 && (
            <span style={{ display: "inline-flex", gap: 5 }}>
              <span className="diff-stat-add">+{gitStatus?.totalAdditions || 0}</span>
              <span className="diff-stat-del">-{gitStatus?.totalDeletions || 0}</span>
            </span>
          )}
        </div>

        {files.length === 0 ? (
          <div style={{ padding: "2px 6px", fontSize: 12, color: "var(--text-muted)" }}>
            {repoName}
            {gitStatus?.branch ? ` · ${gitStatus.branch}` : ""} · {t("工作区暂无更改")}
          </div>
        ) : (
          <div style={{ marginTop: 2, display: "flex", flexDirection: "column", gap: 2 }}>
            {files.slice(0, 5).map((f) => {
              const name = baseName(f.path);
              const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
              return (
                <button
                  key={f.path}
                  className="summary-item-row compact"
                  onClick={() => {
                    onInspectFileDiff(f);
                    onClosePopover?.();
                  }}
                  title={f.path}
                >
                  <FileCode2 size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                  <span className="summary-file-inline">
                    <span className="summary-file-name">{name}</span>
                    {dir && <span className="summary-file-dir">{dir}</span>}
                  </span>
                </button>
              );
            })}
            {files.length > 5 && (
              <button
                className="summary-item-row muted"
                onClick={() => {
                  onViewAllChanges();
                  onClosePopover?.();
                }}
              >
                <span>{t("查看全部")}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2. 侧边聊天记录（多条时展开历史列表） */}
      {sideChats.length > 1 && (
        <div className="summary-section summary-card-divider">
          <div className="summary-section-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span>{t("侧边聊天")}</span>
              <span className="summary-count-pill">{sideChats.length}</span>
            </span>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={() => {
                onNewSideChat();
                onClosePopover?.();
              }}
              title={t("新建侧边聊天")}
            >
              <Plus size={13.5} />
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {sideChats.slice(0, 4).map((rec) => {
              const msgCount = rec.messages?.length || 0;
              return (
                <button
                  key={rec.id}
                  className="summary-item-row"
                  onClick={() => {
                    onOpenSideChat(rec);
                    onClosePopover?.();
                  }}
                  title={rec.title || t("侧边聊天")}
                >
                  <MessageCircle
                    size={14}
                    strokeWidth={1.7}
                    style={{ color: "var(--text-secondary)", flexShrink: 0 }}
                  />
                  <span className="summary-item-label">{rec.title || t("侧边聊天")}</span>
                  {msgCount > 0 && (
                    <span className="summary-count-pill">{Math.ceil(msgCount / 2)}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. 子智能体 */}
      {subagents.length > 0 && (
        <div className="summary-section summary-card-divider">
          <div className="summary-section-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span>{t("子智能体")}</span>
              <span className="summary-count-pill">{subagents.length}</span>
            </span>
          </div>
          <button
            className="summary-item-row"
            onClick={() => setSubagentsExpanded((v) => !v)}
          >
            <span className="summary-subagent-icons" aria-hidden="true">
              <Sparkles size={13.5} style={{ color: "#f87171" }} />
              <Sparkles size={13.5} style={{ color: "#8b5cf6" }} />
            </span>
            <span className="summary-item-label" style={{ color: "var(--text-secondary)" }}>
              {runningSubagents > 0
                ? `${runningSubagents} ${t("运行中...")} · ${completedSubagents} ${t("已完成")}`
                : `${completedSubagents || subagents.length} ${t("已完成")}`}
            </span>
          </button>
          {subagentsExpanded && (
            <div className="summary-subagent-list">
              {subagents.map((sa) => (
                <div key={sa.id} className="summary-subagent-item">
                  <span className="summary-item-label">{sa.title}</span>
                  <span className="summary-subagent-status">
                    {sa.status === "completed"
                      ? t("已完成")
                      : sa.status === "failed"
                        ? t("已失败")
                        : t("运行中...")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. 已上传的文件 / 来源 */}
      <div className="summary-section summary-card-divider">
        <div className="summary-section-head">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span>{t("已上传的文件")}</span>
            <span className="summary-count-pill">{sources.length}</span>
          </span>
          <button
            className="icon-btn"
            style={{ width: 22, height: 22 }}
            onClick={() => {
              onAddSources();
              onClosePopover?.();
            }}
            title={t("添加文件或文件夹到来源")}
          >
            <Plus size={14} />
          </button>
        </div>

        {sources.length === 0 ? (
          <div style={{ padding: "2px 6px", fontSize: 12, color: "var(--text-muted)" }}>
            {t("暂无附加来源，点击右上角 + 添加文件")}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {displayedSources.map((src) => {
              const thumb = sourceThumbs[src];
              return (
                <button
                  key={src}
                  className="summary-item-row"
                  onClick={() => {
                    onInspectSourceFile(src);
                    onClosePopover?.();
                  }}
                  title={src}
                >
                  {thumb ? (
                    <img src={thumb} alt="" className="summary-source-thumb" />
                  ) : (
                    <Paperclip size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                  )}
                  <span className="summary-item-label" style={{ color: "var(--text-secondary)" }}>
                    {baseName(src)}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {sources.length > 4 && !showAllSources && (
          <button
            className="summary-item-row muted"
            style={{ marginTop: 2 }}
            onClick={() => setShowAllSources(true)}
          >
            <GitMerge size={13.5} style={{ flexShrink: 0 }} />
            <span>{t("查看全部")}</span>
          </button>
        )}
      </div>

      {/* 5. 任务进度（3D 粒子球与步骤列表，与图 2 对齐） */}
      {powertoolsProgressEnabled && (
        <div className="summary-section summary-card-divider" style={{ paddingBottom: 2 }}>
          <PowertoolsTaskProgressCard
            messages={messages}
            isRunning={isRunning}
            hasPendingPermission={hasPendingPermission}
          />
        </div>
      )}
    </aside>
  );
};
