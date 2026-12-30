import React, { useEffect, useRef, useState } from "react";
import {
  Archive,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  Folder,
  FolderInput,
  GitFork,
  Layers,
  List,
  ListFilter,
  Loader2,
  Network,
  PanelRight,
  Pencil,
  Pin,
  Settings,
  Share,
  SquarePen,
  Trash2,
  AppWindow,
} from "lucide-react";
import type { AppMode, RightPaneMode, ThreadSummary } from "../types";
import { CodexSidebarToggleIcon } from "./BotCharacter";
import { useI18n } from "../i18n";

function baseName(p: string): string {
  const clean = (p || "").replace(/\/+$/, "");
  const idx = clean.lastIndexOf("/");
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

interface TopBarProps {
  appMode?: AppMode;
  onChangeAppMode?: (mode: AppMode) => void;
  historyThreads?: ThreadSummary[];
  activeSessionId?: string | null;
  onSelectThread?: (t: ThreadSummary) => void;
  onNewThread?: () => void;
  onDeleteThreadById?: (t: ThreadSummary) => void;
  onOpenSettings?: (section?: string) => void;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  title: string;
  activeThread: ThreadSummary | null;
  projects: string[];
  sections: string[];
  rightPane: RightPaneMode;
  summaryActive?: boolean;
  hideWorkspaceToggle?: boolean;
  onToggleSummary: () => void;
  onToggleWorkspace: () => void;
  contextInspectorEnabled?: boolean;
  archifyEnabled?: boolean;
  onOpenContextInspector?: () => void;
  onOpenArchifyCanvas?: () => void;
  onShareThread: () => void;
  onTogglePin: () => void;
  onRenameThread: (newTitle: string) => void;
  onCopyAction: (kind: "id" | "cwd" | "markdown") => void;
  onToggleUnread: () => void;
  onMoveToProject: (projectPath: string) => void;
  onMoveToSection: (section: string) => void;
  onForkThread: () => void;
  onOpenNewWindow: () => void;
  onArchiveThread: () => void;
  onDeleteThread: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  appMode = "stark",
  onChangeAppMode,
  historyThreads = [],
  activeSessionId = null,
  onSelectThread,
  onNewThread,
  onDeleteThreadById,
  onOpenSettings,
  sidebarCollapsed,
  onExpandSidebar,
  title,
  activeThread,
  projects,
  sections,
  rightPane,
  summaryActive,
  hideWorkspaceToggle = false,
  onToggleSummary,
  onToggleWorkspace,
  contextInspectorEnabled,
  archifyEnabled,
  onOpenContextInspector,
  onOpenArchifyCanvas,
  onShareThread,
  onTogglePin,
  onRenameThread,
  onCopyAction,
  onToggleUnread,
  onMoveToProject,
  onMoveToSection,
  onForkThread,
  onOpenNewWindow,
  onArchiveThread,
  onDeleteThread,
}) => {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [collapsedHistoryProjects, setCollapsedHistoryProjects] = useState<Record<string, boolean>>({});
  const [subMenu, setSubMenu] = useState<"none" | "copy" | "project" | "section">("none");
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [newSectionDraft, setNewSectionDraft] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setModeMenuOpen(false);
        setSubMenu("none");
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const commitRename = () => {
    if (renameDraft.trim()) {
      onRenameThread(renameDraft.trim());
    }
    setRenaming(false);
  };

  const isFriday = appMode === "friday";

  return (
    <header
      className={`topbar drag-region ${sidebarCollapsed || isFriday ? "sidebar-collapsed" : ""} ${
        isFriday ? "friday-mode" : ""
      } ${rightPane !== "none" && !isFriday ? "with-divider" : ""}`}
    >
      <div className="topbar-left no-drag" ref={menuRef}>
        {isFriday ? (
          <div style={{ position: "relative" }}>
            <button
              type="button"
              className={`friday-mode-pill ${modeMenuOpen ? "open" : ""}`}
              onClick={() => {
                setMenuOpen(false);
                setModeMenuOpen((v) => !v);
              }}
              title={t("切换工作模式")}
            >
              <span>J.A.R.V.I.S.</span>
              <ChevronDown size={13} strokeWidth={1.9} style={{ color: "var(--text-muted)" }} />
            </button>

            {modeMenuOpen && (
              <div className="mode-switch-card friday-topbar-mode-menu">
                <button
                  type="button"
                  className="mode-switch-option"
                  onClick={() => {
                    setModeMenuOpen(false);
                    onChangeAppMode?.("stark");
                  }}
                >
                  <div>
                    <div className="mode-switch-title">S.T.A.R.K.</div>
                    <div className="mode-switch-desc">{t("构建、调试和发布")}</div>
                  </div>
                </button>

                <button
                  type="button"
                  className="mode-switch-option"
                  onClick={() => {
                    setModeMenuOpen(false);
                    onChangeAppMode?.("friday");
                  }}
                >
                  <div>
                    <div className="mode-switch-title">J.A.R.V.I.S.</div>
                    <div className="mode-switch-desc">{t("极简光标对话")}</div>
                  </div>
                  <Check size={15} strokeWidth={1.8} style={{ flexShrink: 0 }} />
                </button>

                <button
                  type="button"
                  className="mode-switch-option"
                  onClick={() => {
                    setModeMenuOpen(false);
                    onChangeAppMode?.("bot");
                  }}
                >
                  <div>
                    <div className="mode-switch-title">F.R.I.D.A.Y</div>
                    <div className="mode-switch-desc">{t("团队、记忆和协作")}</div>
                  </div>
                </button>

                {onOpenSettings && (
                  <>
                    <div className="menu-divider" />
                    <button
                      type="button"
                      className="menu-item"
                      style={{ padding: "7px 10px", fontSize: 13 }}
                      onClick={() => {
                        setModeMenuOpen(false);
                        onOpenSettings("general");
                      }}
                    >
                      <span className="menu-item-left">
                        <Settings size={14.5} strokeWidth={1.7} />
                        <span>{t("设置")}</span>
                      </span>
                      <span className="shortcut-hint">⌘,</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          sidebarCollapsed && (
            <button
              className="icon-btn sidebar-toggle-btn"
              onClick={onExpandSidebar}
              title={t("展开侧边栏 (⌘B)")}
            >
              <CodexSidebarToggleIcon size={19} />
            </button>
          )
        )}

        {renaming && !isFriday ? (
          <input
            autoFocus
            className="text-input"
            style={{ width: 280, padding: "4px 10px", fontSize: 13.5 }}
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") setRenaming(false);
            }}
          />
        ) : (
          <button
            className={`thread-title-btn ${menuOpen ? "open" : ""}`}
            onClick={() => {
              if (!isFriday && !activeThread) return;
              setModeMenuOpen(false);
              setSubMenu("none");
              setMenuOpen((v) => !v);
            }}
          >
            <span className="thread-title-text">{isFriday ? (activeThread?.title || t("新聊天")) : title}</span>
            {(isFriday || activeThread) && (
              <ChevronDown size={13.5} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
            )}
          </button>
        )}

        {/* F.R.I.D.A.Y History Dropdown Menu (distinguishes project-linked vs standalone chats like Sidebar) */}
        {menuOpen && isFriday && (() => {
          const cleanPath = (p?: string) => (p || "").replace(/\/+$/, "");
          const projectMap = new Map<string, ThreadSummary[]>();
          const standalone: ThreadSummary[] = [];
          const normalizedProjects = projects.map((p) => cleanPath(p)).filter(Boolean);

          for (const item of historyThreads) {
            const pRoot = cleanPath(item.projectRoot);
            const cRoot = cleanPath(item.cwd);
            const matchedProj = normalizedProjects.find((p) => p === pRoot || p === cRoot);
            if (matchedProj) {
              const list = projectMap.get(matchedProj) || [];
              list.push(item);
              projectMap.set(matchedProj, list);
            } else {
              standalone.push(item);
            }
          }

          const renderHistoryRow = (item: ThreadSummary, indented = false) => {
            const isCurrent = item.sessionId === activeSessionId;
            return (
              <div
                key={item.sessionId}
                className={`friday-history-row ${isCurrent ? "active" : ""} ${indented ? "indented" : ""}`}
                onClick={() => {
                  setMenuOpen(false);
                  onSelectThread?.(item);
                }}
              >
                <span className="friday-history-row-left">
                  {item.running ? (
                    <Loader2 size={12.5} className="spin" style={{ color: "var(--accent-blue)", flexShrink: 0 }} />
                  ) : null}
                  <span className="friday-history-row-title">{item.title}</span>
                </span>
                <span className="friday-history-row-right">
                  {isCurrent && <Check size={13.5} strokeWidth={2} className="friday-history-check" />}
                  {onDeleteThreadById && (
                    <button
                      type="button"
                      className="friday-history-del-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteThreadById(item);
                      }}
                      title={t("删除聊天")}
                    >
                      <Trash2 size={12.5} strokeWidth={1.7} />
                    </button>
                  )}
                </span>
              </div>
            );
          };

          const projectEntries = Array.from(projectMap.entries());

          return (
            <div className="popover-menu friday-history-menu">
              <button
                type="button"
                className="menu-item friday-history-new-item"
                onClick={() => {
                  setMenuOpen(false);
                  onNewThread?.();
                }}
              >
                <span className="menu-item-left">
                  <SquarePen size={14.5} strokeWidth={1.75} />
                  <span>{t("新聊天")}</span>
                </span>
                <span className="shortcut-hint">⌘N</span>
              </button>

              {historyThreads.length > 0 && <div className="menu-divider" />}

              <div className="friday-history-list">
                {projectEntries.length > 0 && (
                  <>
                    <div className="friday-history-section-label">{t("项目")}</div>
                    {projectEntries.map(([projPath, items]) => {
                      const collapsed = Boolean(collapsedHistoryProjects[projPath]);
                      return (
                        <div key={projPath} className="friday-history-proj-group">
                          <button
                            type="button"
                            className="friday-history-proj-row"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCollapsedHistoryProjects((prev) => ({
                                ...prev,
                                [projPath]: !prev[projPath],
                              }));
                            }}
                          >
                            <span className="friday-history-proj-left">
                              <Folder size={13.5} strokeWidth={1.7} />
                              <span className="friday-history-proj-name">{baseName(projPath)}</span>
                            </span>
                            <span className="friday-history-proj-right">
                              <span className="friday-history-proj-count">{items.length}</span>
                              {collapsed ? <ChevronRight size={12.5} /> : <ChevronDown size={12.5} />}
                            </span>
                          </button>
                          {!collapsed && (
                            <div className="friday-history-proj-children">
                              {items.map((it) => renderHistoryRow(it, true))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}

                {standalone.length > 0 && (
                  <>
                    {projectEntries.length > 0 && <div className="menu-divider" />}
                    <div className="friday-history-section-label">{t("未关联项目")}</div>
                    {standalone.map((it) => renderHistoryRow(it, false))}
                  </>
                )}
              </div>
            </div>
          );
        })()}

        {/* Exact Thread Action Menu (S.T.A.R.K. mode) */}
        {menuOpen && !isFriday && activeThread && (
          <div className="popover-menu" style={{ width: 238 }}>
            <button
              className="menu-item"
              onClick={() => {
                onTogglePin();
                setMenuOpen(false);
              }}
            >
              <span className="menu-item-left">
                <Pin size={15} />
                <span>{activeThread.pinned ? t("取消置顶") : t("置顶")}</span>
              </span>
              <span className="shortcut-hint">P</span>
            </button>

            <button
              className="menu-item"
              onClick={() => {
                setRenameDraft(activeThread.title);
                setRenaming(true);
                setMenuOpen(false);
              }}
            >
              <span className="menu-item-left">
                <Pencil size={15} />
                <span>{t("重命名")}</span>
              </span>
              <span className="shortcut-hint">R</span>
            </button>

            <button
              className="menu-item"
              onClick={() => {
                onShareThread();
                setMenuOpen(false);
              }}
            >
              <span className="menu-item-left">
                <Share size={15} />
                <span>{t("分享")}</span>
              </span>
            </button>

            <button
              className="menu-item"
              onClick={() => setSubMenu((s) => (s === "copy" ? "none" : "copy"))}
            >
              <span className="menu-item-left">
                <Copy size={15} />
                <span>{t("复制")}</span>
              </span>
              <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
            </button>

            {subMenu === "copy" && (
              <div style={{ paddingLeft: 18, paddingBottom: 4 }}>
                <button
                  className="menu-item"
                  style={{ fontSize: 12.5, padding: "6px 10px" }}
                  onClick={() => {
                    onCopyAction("id");
                    setMenuOpen(false);
                  }}
                >
                  {t("复制会话 ID")}
                </button>
                <button
                  className="menu-item"
                  style={{ fontSize: 12.5, padding: "6px 10px" }}
                  onClick={() => {
                    onCopyAction("cwd");
                    setMenuOpen(false);
                  }}
                >
                  {t("复制工作目录")}
                </button>
                <button
                  className="menu-item"
                  style={{ fontSize: 12.5, padding: "6px 10px" }}
                  onClick={() => {
                    onCopyAction("markdown");
                    setMenuOpen(false);
                  }}
                >
                  {t("复制完整对话")}
                </button>
              </div>
            )}

            <div className="menu-divider" />

            <button
              className="menu-item"
              onClick={() => {
                onToggleUnread();
                setMenuOpen(false);
              }}
            >
              <span className="menu-item-left">
                <Eye size={15} />
                <span>{activeThread.unread ? t("标记为已读") : t("标记为未读")}</span>
              </span>
              <span className="shortcut-hint">U</span>
            </button>

            <button
              className="menu-item"
              onClick={() => setSubMenu((s) => (s === "project" ? "none" : "project"))}
            >
              <span className="menu-item-left">
                <FolderInput size={15} />
                <span>{t("移至项目")}</span>
              </span>
              <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
            </button>

            {subMenu === "project" && (
              <div style={{ paddingLeft: 18, paddingBottom: 4 }}>
                {projects.map((p) => (
                  <button
                    key={p}
                    className="menu-item"
                    style={{ fontSize: 12.5, padding: "6px 10px" }}
                    onClick={() => {
                      onMoveToProject(p);
                      setMenuOpen(false);
                    }}
                  >
                    {baseName(p)}
                  </button>
                ))}
              </div>
            )}

            <button
              className="menu-item"
              onClick={() => setSubMenu((s) => (s === "section" ? "none" : "section"))}
            >
              <span className="menu-item-left">
                <List size={15} />
                <span>{t("移至分区")}</span>
              </span>
              <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
            </button>

            {subMenu === "section" && (
              <div style={{ padding: "4px 8px 6px 18px", display: "flex", flexDirection: "column", gap: 4 }}>
                {sections.map((sec) => (
                  <button
                    key={sec}
                    className="menu-item"
                    style={{ fontSize: 12.5, padding: "5px 8px" }}
                    onClick={() => {
                      onMoveToSection(sec);
                      setMenuOpen(false);
                    }}
                  >
                    {sec}
                  </button>
                ))}
                <div style={{ display: "flex", gap: 4 }}>
                  <input
                    className="text-input"
                    style={{ padding: "4px 7px", fontSize: 12, width: "100%" }}
                    placeholder={t("新建分区名...")}
                    value={newSectionDraft}
                    onChange={(e) => setNewSectionDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newSectionDraft.trim()) {
                        onMoveToSection(newSectionDraft.trim());
                        setNewSectionDraft("");
                        setMenuOpen(false);
                      }
                    }}
                  />
                </div>
              </div>
            )}

            <div className="menu-divider" />

            <button
              className="menu-item"
              onClick={() => {
                onForkThread();
                setMenuOpen(false);
              }}
            >
              <span className="menu-item-left">
                <GitFork size={15} />
                <span>{t("分叉")}</span>
              </span>
            </button>

            <div className="menu-divider" />

            <button
              className="menu-item"
              onClick={() => {
                onOpenNewWindow();
                setMenuOpen(false);
              }}
            >
              <span className="menu-item-left">
                <AppWindow size={15} />
                <span>{t("在新窗口中打开")}</span>
              </span>
              <span className="shortcut-hint">W</span>
            </button>

            <div className="menu-divider" />

            <button
              className="menu-item"
              onClick={() => {
                onArchiveThread();
                setMenuOpen(false);
              }}
            >
              <span className="menu-item-left">
                <Archive size={15} />
                <span>{t("归档")}</span>
              </span>
              <span className="shortcut-hint">A</span>
            </button>

            <button
              className="menu-item danger"
              onClick={() => {
                onDeleteThread();
                setMenuOpen(false);
              }}
            >
              <span className="menu-item-left">
                <Trash2 size={15} />
                <span>{t("删除")}</span>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Exact 3 Top-Right Buttons (hidden in F.R.I.D.A.Y mode) */}
      {!isFriday && (
      <div className="topbar-right no-drag">
        {contextInspectorEnabled && onOpenContextInspector && (
          <button
            className="icon-btn"
            onClick={onOpenContextInspector}
            title="DSH Context 上下文结构透视"
          >
            <Layers size={15} />
          </button>
        )}

        {archifyEnabled && onOpenArchifyCanvas && (
          <button
            className="icon-btn"
            onClick={onOpenArchifyCanvas}
            title="Archify 实时架构图画布"
          >
            <Network size={15} />
          </button>
        )}

        <button className="icon-btn" onClick={onShareThread} title={t("分享 / 复制对话")}>
          <Share size={15} />
        </button>

        <button
          data-summary-toggle="true"
          className={`icon-btn ${summaryActive || rightPane === "summary" ? "ring-active" : ""}`}
          onClick={onToggleSummary}
          title={t("摘要（更改与来源）")}
        >
          <ListFilter size={15} />
        </button>

        {!hideWorkspaceToggle && (
          <button
            className={`icon-btn ${rightPane === "workspace" ? "active" : ""}`}
            onClick={onToggleWorkspace}
            title={t("侧边工作区（终端 / 文件 / 浏览器）")}
          >
            <PanelRight size={15} />
          </button>
        )}
      </div>
      )}
    </header>
  );
};
