import React, { useEffect, useRef, useState } from "react";
import { useSyntax } from "../useSyntax";
import {
  ChevronRight,
  FileText,
  Folder,
  Globe,
  Layers,
  Maximize2,
  MessageCirclePlus,
  MessageSquarePlus,
  Minimize2,
  MoreHorizontal,
  Network,
  PanelRight,
  Plus,
  RotateCw,
  Search,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import type { ApprovalMode, BrowserSettingsConfig, ChatMessage, DirEntry, GitFileStatus, GitRepoStatus, ModelOption, SideChatRecord, SideTab } from "../types";
import { DiffDrawer } from "./DiffDrawer";
import { ArchitectureCanvasPane, ContextInspectorPane } from "./PluginRuntimeWidgets";
import { SideChatPane } from "./SideChatPane";
import { BuiltInBrowserPane } from "./BuiltInBrowserPane";
import type { GitWorktreeItem } from "../types";
import { baseName, normPath, parentPath } from "../projectPath";
import { revealInFolderLabel } from "../desktopShortcuts";
import { useI18n } from "../i18n";

function stripAnsi(str: string): string {
  return str
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "");
}

const EmbeddedTerminal: React.FC<{ tabId: string; cwd: string; initialCommand?: string }> = ({
  tabId,
  cwd,
  initialCommand,
}) => {
  const [output, setOutput] = useState("");
  const [input, setInput] = useState("");
  const [hist, setHist] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const outRef = useRef<HTMLDivElement>(null);
  const sentInitialRef = useRef(false);

  const boot = () => {
    setOutput(
      initialCommand
        ? `S.T.A.R.K. 远程终端 · ${initialCommand}\n`
        : `S.T.A.R.K. 终端 · ${cwd}\n`
    );
    window.stark.terminalCreate(tabId, cwd);
    if (initialCommand && !sentInitialRef.current) {
      sentInitialRef.current = true;
      setTimeout(() => {
        window.stark.terminalWrite(tabId, `${initialCommand}\n`);
      }, 320);
    }
  };

  useEffect(() => {
    boot();
    const u1 = window.stark.onTerminalData((p) => {
      if (p.id !== tabId) return;
      setOutput((prev) => {
        const next = prev + stripAnsi(p.data);
        return next.length > 80000 ? next.slice(-60000) : next;
      });
    });
    const u2 = window.stark.onTerminalExit((p) => {
      if (p.id !== tabId) return;
      setOutput((prev) => prev + `\n[进程已退出: ${p.code}]\n`);
    });
    return () => {
      u1();
      u2();
      window.stark.terminalKill(tabId);
    };
  }, [tabId, cwd]);

  useEffect(() => {
    if (outRef.current) outRef.current.scrollTop = outRef.current.scrollHeight;
  }, [output]);

  return (
    <div className="embedded-terminal">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "6px 12px",
          borderBottom: "1px solid rgba(255,255,255,0.08)",
          fontSize: 11.5,
          color: "#a1a1aa",
        }}
      >
        <span style={{ fontFamily: '"SF Mono", ui-monospace, monospace', overflow: "hidden", textOverflow: "ellipsis" }}>
          {cwd}
        </span>
        <div style={{ display: "flex", gap: 4 }}>
          <button className="icon-btn" style={{ color: "#a1a1aa", width: 24, height: 24 }} onClick={() => window.stark.terminalWrite(tabId, "\x03")} title="Ctrl+C">
            <span style={{ fontSize: 10.5, fontFamily: "monospace" }}>^C</span>
          </button>
          <button className="icon-btn" style={{ color: "#a1a1aa", width: 24, height: 24 }} onClick={() => setOutput("")} title="清屏">
            <Trash2 size={12.5} />
          </button>
          <button className="icon-btn" style={{ color: "#a1a1aa", width: 24, height: 24 }} onClick={boot} title="重启终端">
            <RotateCw size={12.5} />
          </button>
        </div>
      </div>
      <div className="embedded-terminal-out" ref={outRef}>
        {output}
      </div>
      <div className="embedded-terminal-in">
        <span style={{ color: "#4ade80", fontFamily: "monospace" }}>❯</span>
        <input
          autoFocus
          className="embedded-terminal-input"
          placeholder="输入命令后按回车执行..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.repeat) return;
              window.stark.terminalWrite(tabId, input + "\n");
              if (input.trim()) setHist((h) => [input, ...h.slice(0, 49)]);
              setHistIdx(-1);
              setInput("");
            } else if (e.key === "c" && e.ctrlKey) {
              window.stark.terminalWrite(tabId, "\x03");
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              const ni = Math.min(histIdx + 1, hist.length - 1);
              if (hist[ni] !== undefined) {
                setHistIdx(ni);
                setInput(hist[ni]);
              }
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              const ni = histIdx - 1;
              if (ni < 0) {
                setHistIdx(-1);
                setInput("");
              } else {
                setHistIdx(ni);
                setInput(hist[ni]);
              }
            }
          }}
        />
      </div>
    </div>
  );
};

const FileExplorerView: React.FC<{ cwd: string; onOpenFile: (path: string) => void }> = ({
  cwd,
  onOpenFile,
}) => {
  const [curDir, setCurDir] = useState(cwd);
  const [entries, setEntries] = useState<DirEntry[]>([]);

  useEffect(() => {
    setCurDir(cwd);
  }, [cwd]);

  useEffect(() => {
    let current = true;
    setEntries([]);
    window.stark.readDir(curDir).then(list => { if (current) setEntries(list); }).catch(() => {});
    return () => { current = false; };
  }, [curDir]);

  const parent = parentPath(curDir);
  const canGoUp = normPath(curDir) !== normPath(cwd) && parent !== normPath(curDir);

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 12 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "4px 6px 10px",
          fontSize: 12,
          color: "var(--text-secondary)",
          borderBottom: "1px solid var(--border-subtle)",
          marginBottom: 8,
        }}
      >
        <span style={{ fontFamily: '"SF Mono", ui-monospace, monospace', overflow: "hidden", textOverflow: "ellipsis" }}>
          {curDir}
        </span>
        {canGoUp && (
          <button className="btn-secondary" style={{ padding: "3px 8px", fontSize: 11.5 }} onClick={() => setCurDir(parent)}>
            上级目录
          </button>
        )}
      </div>
      {entries.map((entry) => (
        <button
          key={entry.path}
          className="menu-item"
          style={{ padding: "6px 8px", fontSize: 13 }}
          onClick={() => {
            if (entry.isDir) setCurDir(entry.path);
            else onOpenFile(entry.path);
          }}
        >
          <span className="menu-item-left">
            {entry.isDir ? (
              <Folder size={14.5} style={{ color: "var(--text-secondary)" }} />
            ) : (
              <FileText size={14} style={{ color: "var(--text-muted)" }} />
            )}
            <span>{entry.name}</span>
          </span>
          {entry.isDir && <ChevronRight size={13} style={{ color: "var(--text-muted)" }} />}
        </button>
      ))}
    </div>
  );
};

const FileCodeView: React.FC<{ filePath: string }> = ({ filePath }) => {
  const { t } = useI18n();
  const [truncated, setTruncated] = useState(false);
  const [content, setContent] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setContent("");
    setTruncated(false);
    setError(null);
    window.stark.readFile(filePath).then((res) => {
      if (!active) return;
      if (res.error) setError(res.error);
      else {
        setError(null);
        setContent(res.content || "");
        setTruncated(Boolean(res.truncated));
      }
    }).catch(() => { if (active) setError("文件读取失败，请重新打开。"); });
    return () => { active = false; };
  }, [filePath]);

  const syntax = useSyntax(!!content);
  const preview = content.slice(0, 120000).replace(/[\uD800-\uDBFF]$/, "");
  const highlighted = React.useMemo(() => {
    if (!syntax || !preview) return null;
    try {
      return syntax.highlight(preview, filePath.split(".").at(-1)?.toLowerCase()).value;
    } catch {
      return null;
    }
  }, [syntax, preview, filePath]);

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
      <div
        style={{
          padding: "7px 12px",
          borderBottom: "1px solid var(--border-subtle)",
          fontFamily: '"SF Mono", ui-monospace, monospace',
          fontSize: 11.5,
          color: "var(--text-secondary)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span title={filePath} style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{filePath}</span>
        <button
          className="btn-secondary"
          style={{ padding: "3px 8px", fontSize: 11.5, flexShrink: 0 }}
          onClick={() => window.stark.openInApp(filePath, "finder")}
        >
          {t(revealInFolderLabel)}
        </button>
      </div>
      {(truncated || preview.length < content.length) && (
        <div role="status" style={{ padding: "4px 12px", fontSize: 12, color: "var(--text-secondary)" }}>
          {t("仅显示部分内容")}
        </div>
      )}
      {error ? (
        <div style={{ padding: 16, color: "var(--danger-fg)", fontSize: 13 }}>{error}</div>
      ) : (
        <pre
          style={{
            margin: 0,
            flex: 1,
            overflow: "auto",
            padding: 14,
            background: "var(--bg-code)",
            color: "var(--text-primary)",
            fontFamily: '"SF Mono", ui-monospace, Menlo, monospace',
            fontSize: 12,
            lineHeight: 1.55,
            userSelect: "text",
          }}
        >
          {highlighted === null ? <code className="hljs">{preview}</code>
            : <code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }} />}
        </pre>
      )}
    </div>
  );
};

interface SideWorkspaceProps {
  width?: number;
  activeCwd: string;
  tabs: SideTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onAddTab: (tab?: Partial<SideTab>) => void;
  onUpdateTab: (id: string, patch: Partial<SideTab>) => void;
  onReorderTabs?: (fromId: string, toId: string) => void;
  onCloseTab: (id: string) => void;
  onClosePane: () => void;
  gitStatus: GitRepoStatus | null;
  worktrees: GitWorktreeItem[];
  onRefreshGit: () => void;
  onSelectWorktree: (wtPath: string) => void;
  onCreateWorktree: (name?: string) => void;
  onRemoveWorktree: (wtPath: string) => void;
  onOpenSideChat: () => void;
  parentThreadKey?: string;
  sideChatsMap?: Record<string, SideChatRecord>;
  onRegisterSideChatSession?: (sessionId: string) => void;
  onSyncSideChat?: (record: SideChatRecord) => void;
  onOpenExistingOrNewSideChat?: () => void;
  messages?: ChatMessage[];
  customInstructions?: string;
  contextUsed?: number;
  contextTotal?: number;
  sessionUsage?: any;
  contextInspectorEnabled?: boolean;
  archifyEnabled?: boolean;
  approvalMode?: ApprovalMode;
  models?: ModelOption[];
  selectedModel?: string;
  reasoningEffort?: string;
  voiceLang?: string;
  browserSettings?: BrowserSettingsConfig;
  onAttachBrowserScreenshot?: (filePath: string, url: string) => void;
  onSendBrowserContext?: (payload: { quoteText: string; comment?: string }) => void;
  onShowToast?: (msg: string) => void;
}

export const SideWorkspace: React.FC<SideWorkspaceProps> = ({
  width,
  activeCwd,
  tabs,
  activeTabId,
  onSelectTab,
  onAddTab,
  onUpdateTab,
  onReorderTabs,
  onCloseTab,
  onClosePane,
  gitStatus,
  worktrees,
  onRefreshGit,
  onSelectWorktree,
  onCreateWorktree,
  onRemoveWorktree,
  onOpenSideChat,
  parentThreadKey = "default",
  sideChatsMap = {},
  onRegisterSideChatSession,
  onSyncSideChat,
  onOpenExistingOrNewSideChat,
  messages = [],
  customInstructions = "",
  contextUsed = 0,
  contextTotal = 256000,
  sessionUsage = null,
  contextInspectorEnabled = false,
  archifyEnabled = false,
  approvalMode = "ask",
  models = [],
  selectedModel = "",
  reasoningEffort = "high",
  voiceLang = "zh-CN",
  browserSettings,
  onAttachBrowserScreenshot,
  onSendBrowserContext,
  onShowToast,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [omniQuery, setOmniQuery] = useState("");
  const [fileResults, setFileResults] = useState<string[]>([]);
  const fileSearch = useRef<Promise<string[]> | null>(null);
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [dragOverTabId, setDragOverTabId] = useState<string | null>(null);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  useEffect(() => {
    const query = omniQuery.trim();
    setFileResults([]);
    if (!query || /^https?:\/\//i.test(query)) return;
    const search = window.stark.listFiles(activeCwd, query).then(list => {
      // README.md can be both a project file and a domain. Prefer exact
      // filenames, including when Enter was pressed before the IPC reply.
      const exact = list.findIndex(rel => baseName(rel).toLowerCase() === query.toLowerCase());
      if (exact > 0) list.unshift(...list.splice(exact, 1));
      return list.slice(0, 10);
    }).catch(() => []);
    fileSearch.current = search;
    search.then(results => {
      if (fileSearch.current === search) setFileResults(results);
    });
    return () => { fileSearch.current = null; };
  }, [omniQuery, activeCwd, activeTab?.id]);

  const handleOmniSubmit = async () => {
    const q = omniQuery.trim();
    if (!q || !activeTab) return;
    const pending = fileSearch.current;
    const results = pending ? await pending : [];
    if (pending !== fileSearch.current) return;
    const exact = results.length && baseName(results[0]).toLowerCase() === q.toLowerCase();
    if (
      /^https?:\/\//i.test(q) ||
      /^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(q) ||
      (!exact && /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(q))
    ) {
      const url = /^https?:\/\//i.test(q)
        ? q
        : /^(localhost|127\.0\.0\.1)/i.test(q)
          ? `http://${q}`
          : `https://${q}`;
      onUpdateTab(activeTab.id, {
        kind: "browser",
        title: url.replace(/^https?:\/\//i, "").slice(0, 26),
        url,
      });
      setOmniQuery("");
    } else if (results.length > 0) {
      const full = `${activeCwd.replace(/\/+$/, "")}/${results[0]}`;
      onUpdateTab(activeTab.id, { kind: "file-view", title: baseName(full), filePath: full });
      setOmniQuery("");
    }
  };

  return (
    <section
      className="side-pane"
      style={
        expanded
          ? { width: "68%", maxWidth: "75vw" }
          : width
            ? { width, flexShrink: 0 }
            : undefined
      }
    >
      {/* Unified Top-Level Codex Tab Bar (Images 1, 6, 7: aligned with TopBar at y=0, draggable tabs, real favicons) */}
      <div className="side-pane-tabs drag-region">
        <div className="side-tabs-strip no-drag">
          {tabs.map((tab, idx) => {
            const active = tab.id === activeTab?.id;
            const prevActive = idx > 0 && tabs[idx - 1].id === activeTab?.id;
            const showDivider = idx > 0 && !active && !prevActive;
            const isDragging = draggedTabId === tab.id;
            const isDragOver = dragOverTabId === tab.id && draggedTabId && draggedTabId !== tab.id;
            return (
              <React.Fragment key={tab.id}>
                {showDivider && <span className="side-tab-sep" aria-hidden="true" />}
                <div
                  draggable
                  className={`side-tab-pill ${active ? "active" : ""} ${
                    isDragging ? "dragging" : ""
                  } ${isDragOver ? "drag-over" : ""}`}
                  onClick={() => onSelectTab(tab.id)}
                  onDragStart={(e) => {
                    setDraggedTabId(tab.id);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", tab.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverTabId !== tab.id) setDragOverTabId(tab.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverTabId === tab.id) setDragOverTabId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const fromId = e.dataTransfer.getData("text/plain") || draggedTabId;
                    if (fromId && fromId !== tab.id) {
                      onReorderTabs?.(fromId, tab.id);
                    }
                    setDraggedTabId(null);
                    setDragOverTabId(null);
                  }}
                  onDragEnd={() => {
                    setDraggedTabId(null);
                    setDragOverTabId(null);
                  }}
                  title={tab.url || tab.filePath || tab.title}
                >
                  {tab.kind === "side-chat" && <MessageCirclePlus size={13.5} />}
                  {tab.kind === "terminal" && <Terminal size={13.5} />}
                  {(tab.kind === "files" || tab.kind === "file-view") && <Folder size={13.5} />}
                  {(tab.kind === "url" || tab.kind === "browser") &&
                    (tab.favicon ? (
                      <img
                        src={tab.favicon}
                        alt=""
                        className="side-tab-favicon"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <Globe size={13.5} strokeWidth={1.65} />
                    ))}
                  {tab.kind === "context" && <Layers size={13.5} />}
                  {tab.kind === "canvas" && <Network size={13.5} />}
                  <span className="side-tab-label">{tab.title}</span>
                  <button
                    type="button"
                    className="side-tab-close-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    title="关闭标签页"
                  >
                    <X size={12.5} strokeWidth={1.8} />
                  </button>
                </div>
              </React.Fragment>
            );
          })}
          <button
            type="button"
            className="icon-btn side-tab-add-btn"
            onClick={() => onAddTab({ kind: "new", title: "新标签页" })}
            title="新建标签页"
          >
            <Plus size={15} strokeWidth={1.75} />
          </button>
        </div>

        <div className="side-pane-top-actions no-drag">
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? "还原宽度" : "加宽侧边工作区"}
          >
            {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button
            type="button"
            className="icon-btn side-pane-toggle-pill active"
            onClick={onClosePane}
            title="收起侧边工作区"
          >
            <PanelRight size={15} />
          </button>
        </div>
      </div>

      {/* Rounded Surface Card Wrapper for Tab Content (Image 1 Unified Shell Aesthetic) */}
      <div className="side-pane-surface">
      {/* Tab Body */}
      {activeTab?.kind === "new" && (
        <div className="side-new-tab-stage">
          <div>
            <div className="side-search-bar">
              <Search size={15} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
              <input
                className="side-search-input"
                placeholder="搜索文件或输入 URL"
                value={omniQuery}
                onChange={(e) => setOmniQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229 || e.repeat) return;
                  if (e.key === "Enter") handleOmniSubmit();
                }}
              />
            </div>

            {fileResults.length > 0 && (
              <div
                style={{
                  marginTop: 8,
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 12,
                  padding: 6,
                  background: "var(--bg-elevated)",
                }}
              >
                {fileResults.map((rel) => {
                  const full = `${activeCwd.replace(/\/+$/, "")}/${rel}`;
                  return (
                    <button
                      key={rel}
                      className="menu-item"
                      style={{ fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 12, padding: "6px 10px" }}
                      onClick={() => {
                        onUpdateTab(activeTab.id, { kind: "file-view", title: baseName(rel), filePath: full });
                        setOmniQuery("");
                      }}
                    >
                      {rel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
                fontSize: 12.5,
                color: "var(--text-secondary)",
              }}
            >
              <span>打开</span>
              <MoreHorizontal size={14} style={{ color: "var(--text-muted)" }} />
            </div>

            {/* Screenshot 5 exact 3 cards: 侧边聊天 / 终端 / 文件 */}
            <div className="side-open-cards">
              <button
                className="side-open-card"
                onClick={() => {
                  if (onOpenExistingOrNewSideChat) {
                    onOpenExistingOrNewSideChat();
                  } else {
                    onUpdateTab(activeTab.id, { kind: "side-chat", title: "侧边聊天" });
                  }
                }}
              >
                <MessageSquarePlus size={17} style={{ color: "var(--text-secondary)" }} />
                <span>侧边聊天</span>
              </button>

              <button
                className="side-open-card"
                onClick={() => onUpdateTab(activeTab.id, { kind: "terminal", title: "终端" })}
              >
                <Terminal size={17} style={{ color: "var(--text-secondary)" }} />
                <span>终端</span>
              </button>

              <button
                className="side-open-card"
                onClick={() => onUpdateTab(activeTab.id, { kind: "files", title: "文件" })}
              >
                <Folder size={17} style={{ color: "var(--text-secondary)" }} />
                <span>文件</span>
              </button>

              <button
                className="side-open-card"
                onClick={() => onUpdateTab(activeTab.id, { kind: "browser", title: "内置浏览器" })}
              >
                <Globe size={17} style={{ color: "#1d64c8" }} />
                <span>内置浏览器</span>
              </button>

              {contextInspectorEnabled && (
                <button
                  className="side-open-card"
                  onClick={() => onUpdateTab(activeTab.id, { kind: "context", title: "Context 透视" })}
                >
                  <Layers size={17} style={{ color: "#2563eb" }} />
                  <span>Context 透视</span>
                </button>
              )}

              {archifyEnabled && (
                <button
                  className="side-open-card"
                  onClick={() => onUpdateTab(activeTab.id, { kind: "canvas", title: "架构图画布" })}
                >
                  <Network size={17} style={{ color: "#0891b2" }} />
                  <span>架构图画布</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab?.kind === "side-chat" && (() => {
        const scId = activeTab.sideChatId || activeTab.id;
        const scParent = activeTab.parentThreadKey || parentThreadKey;
        const savedRec = sideChatsMap[scId] || null;
        return (
          <SideChatPane
            key={scId}
            tabId={activeTab.id}
            sideChatId={scId}
            parentThreadKey={scParent}
            savedRecord={savedRec}
            activeCwd={activeCwd}
            initialQuote={activeTab.initialQuote}
            quoteNonce={activeTab.quoteNonce}
            mainMessages={messages}
            approvalMode={approvalMode}
            models={models}
            selectedModel={selectedModel}
            reasoningEffort={reasoningEffort}
            customInstructions={customInstructions}
            voiceLang={voiceLang}
            onRegisterSideChatSession={onRegisterSideChatSession}
            onSyncSideChat={onSyncSideChat}
          />
        );
      })()}

      {activeTab?.kind === "terminal" && (
        <EmbeddedTerminal
          tabId={activeTab.id}
          cwd={activeCwd}
          initialCommand={activeTab.initialCommand}
        />
      )}

      {activeTab?.kind === "files" && (
        <FileExplorerView
          cwd={activeCwd}
          onOpenFile={(fp) =>
            onAddTab({ kind: "file-view", title: baseName(fp), filePath: fp })
          }
        />
      )}

      {activeTab?.kind === "file-view" && activeTab.filePath && (
        <FileCodeView filePath={activeTab.filePath} />
      )}

      {/* Keep mounted built-in Chromium browser tabs alive when switching tabs */}
      {tabs
        .filter((tab) => tab.kind === "browser" || tab.kind === "url")
        .map((tab) => {
          const isCurrent = tab.id === activeTab?.id;
          return (
            <div
              key={tab.id}
              style={{
                display: isCurrent ? "flex" : "none",
                flex: 1,
                minHeight: 0,
                flexDirection: "column",
              }}
            >
              <BuiltInBrowserPane
                tabId={tab.id}
                url={tab.url}
                isActive={isCurrent}
                voiceLang={voiceLang}
                browserSettings={browserSettings}
                onUpdateTab={(patch) => onUpdateTab(tab.id, patch)}
                onAttachScreenshot={onAttachBrowserScreenshot}
                onSendContextToChat={onSendBrowserContext}
                onShowToast={onShowToast}
              />
            </div>
          );
        })}

      {activeTab?.kind === "context" && (
        <ContextInspectorPane
          messages={messages}
          customInstructions={customInstructions}
          contextUsed={contextUsed}
          contextTotal={contextTotal}
          sessionUsage={sessionUsage}
        />
      )}

      {activeTab?.kind === "canvas" && (
        <ArchitectureCanvasPane messages={messages} activeCwd={activeCwd} />
      )}

      {activeTab?.kind === "diff" && (
        <DiffDrawer
          activeCwd={activeCwd}
          gitStatus={gitStatus}
          worktrees={worktrees}
          onRefresh={onRefreshGit}
          onClose={() => onCloseTab(activeTab.id)}
          onSelectWorktree={onSelectWorktree}
          onCreateWorktree={onCreateWorktree}
          onRemoveWorktree={onRemoveWorktree}
        />
      )}
      </div>
    </section>
  );
};
