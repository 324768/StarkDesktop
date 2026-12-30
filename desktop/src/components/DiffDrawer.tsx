import React, { useEffect, useState } from "react";
import {
  Check,
  GitFork,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { GitFileStatus, GitRepoStatus, GitWorktreeItem } from "../types";

interface DiffDrawerProps {
  activeCwd: string;
  gitStatus: GitRepoStatus | null;
  worktrees: GitWorktreeItem[];
  fullWidth?: boolean;
  onRefresh: () => void;
  onClose: () => void;
  onSelectWorktree: (wtPath: string) => void;
  onCreateWorktree: (name?: string) => void;
  onRemoveWorktree: (wtPath: string) => void;
}

export const DiffDrawer: React.FC<DiffDrawerProps> = ({
  activeCwd,
  gitStatus,
  worktrees,
  fullWidth = false,
  onRefresh,
  onClose,
  onSelectWorktree,
  onCreateWorktree,
  onRemoveWorktree,
}) => {
  const [tab, setTab] = useState<"changes" | "worktrees">("changes");
  const [selectedFile, setSelectedFile] = useState<GitFileStatus | null>(null);
  const [patch, setPatch] = useState<string>("");
  const [loadingPatch, setLoadingPatch] = useState(false);
  const [commitMsg, setCommitMsg] = useState("");
  const [commitFeedback, setCommitFeedback] = useState<string | null>(null);
  const [newWtName, setNewWtName] = useState("");

  const files = gitStatus?.files || [];

  useEffect(() => {
    if (!files.length) {
      setSelectedFile(null);
      setPatch("");
      return;
    }
    const stillExists = selectedFile && files.find((f) => f.path === selectedFile.path);
    const target = stillExists || files[0];
    setSelectedFile(target);
  }, [gitStatus]);

  useEffect(() => {
    if (!selectedFile) {
      setPatch("");
      return;
    }
    let alive = true;
    setLoadingPatch(true);
    window.stark
      .gitFileDiff(activeCwd, selectedFile.path, {
        staged: selectedFile.staged && !selectedFile.unstaged,
        untracked: selectedFile.untracked,
      })
      .then((res) => {
        if (alive) setPatch(res?.patch || "");
      })
      .finally(() => {
        if (alive) setLoadingPatch(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedFile, activeCwd, gitStatus]);

  const handleStage = async (paths?: string[]) => {
    await window.stark.gitStage(activeCwd, paths);
    onRefresh();
  };

  const handleUnstage = async (paths?: string[]) => {
    await window.stark.gitUnstage(activeCwd, paths);
    onRefresh();
  };

  const handleDiscard = async (f: GitFileStatus) => {
    await window.stark.gitDiscard(activeCwd, f.path, f.untracked);
    onRefresh();
  };

  const handleCommit = async () => {
    if (!commitMsg.trim()) return;
    try {
      // Auto-stage all if nothing staged yet
      const hasStaged = files.some((f) => f.staged);
      if (!hasStaged) {
        await window.stark.gitStage(activeCwd);
      }
      await window.stark.gitCommit(activeCwd, commitMsg.trim());
      setCommitMsg("");
      setCommitFeedback("Committed successfully");
      setTimeout(() => setCommitFeedback(null), 2500);
      onRefresh();
    } catch (e: any) {
      setCommitFeedback(e?.message || "Commit failed");
    }
  };

  const renderDiffLines = () => {
    if (loadingPatch) {
      return (
        <div style={{ padding: 16, color: "var(--text-muted)" }}>Loading diff...</div>
      );
    }
    if (!patch.trim()) {
      return (
        <div style={{ padding: 16, color: "var(--text-muted)" }}>
          {files.length === 0 ? "Working tree is clean." : "No diff content to display."}
        </div>
      );
    }
    return patch.split("\n").map((line, i) => {
      let cls = "diff-line";
      if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff --git") || line.startsWith("index ")) {
        cls += " meta";
      } else if (line.startsWith("@@")) {
        cls += " hunk";
      } else if (line.startsWith("+")) {
        cls += " add";
      } else if (line.startsWith("-")) {
        cls += " del";
      }
      return (
        <div key={i} className={cls}>
          {line || " "}
        </div>
      );
    });
  };

  return (
    <aside
      className="diff-drawer"
      style={
        fullWidth
          ? { flex: 1, width: "100%", maxWidth: "100%", minWidth: 0, borderLeft: "none", display: "flex", flexDirection: "column" }
          : { flex: 1, width: "100%", maxWidth: "100%", minWidth: 0, borderLeft: "none", display: "flex", flexDirection: "column" }
      }
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 12px",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <div style={{ display: "flex", gap: 6 }}>
          <button
            className={tab === "changes" ? "btn-primary" : "btn-secondary"}
            style={{ padding: "4px 10px", fontSize: 12 }}
            onClick={() => setTab("changes")}
          >
            更改 ({files.length})
          </button>
          <button
            className={tab === "worktrees" ? "btn-primary" : "btn-secondary"}
            style={{ padding: "4px 10px", fontSize: 12 }}
            onClick={() => setTab("worktrees")}
          >
            Worktrees ({worktrees.length})
          </button>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <button className="icon-btn" onClick={onRefresh} title="刷新 git 状态">
            <RefreshCw size={13.5} />
          </button>
          {!fullWidth && (
            <button className="icon-btn" onClick={onClose} title="关闭">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {tab === "changes" ? (
        <>
          <div style={{ maxHeight: 210, overflowY: "auto", borderBottom: "1px solid var(--border-subtle)", padding: "6px 10px" }}>
            {files.length === 0 ? (
              <div style={{ padding: "12px 8px", fontSize: 12.5, color: "var(--text-muted)" }}>
                当前工作区没有未提交的更改。
              </div>
            ) : (
              files.map((f) => {
                const isSelected = selectedFile?.path === f.path;
                return (
                  <div
                    key={f.path}
                    className={`menu-item ${isSelected ? "active" : ""}`}
                    style={{
                      padding: "6px 8px",
                      background: isSelected ? "var(--bg-active)" : undefined,
                      fontSize: 12,
                    }}
                    onClick={() => setSelectedFile(f)}
                    title={f.path}
                  >
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        width: 14,
                        textAlign: "center",
                        color:
                          f.status === "deleted"
                            ? "var(--diff-del-fg)"
                            : f.status === "added" || f.status === "untracked"
                              ? "var(--diff-add-fg)"
                              : "var(--warn-fg)",
                      }}
                    >
                      {f.status === "untracked"
                        ? "U"
                        : f.status === "added"
                          ? "A"
                          : f.status === "deleted"
                            ? "D"
                            : "M"}
                    </span>
                    <span className="diff-file-path">{f.path}</span>
                    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                      {f.additions > 0 && <span className="diff-stat-add">+{f.additions}</span>}
                      {f.deletions > 0 && <span className="diff-stat-del">-{f.deletions}</span>}
                      {f.staged ? (
                        <button
                          className="icon-btn"
                          style={{ width: 20, height: 20 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUnstage([f.path]);
                          }}
                          title="Unstage file"
                        >
                          <Minus size={11.5} />
                        </button>
                      ) : (
                        <button
                          className="icon-btn"
                          style={{ width: 20, height: 20 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStage([f.path]);
                          }}
                          title="Stage file"
                        >
                          <Plus size={11.5} />
                        </button>
                      )}
                      <button
                        className="icon-btn"
                        style={{ width: 20, height: 20 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDiscard(f);
                        }}
                        title="Discard changes"
                      >
                        <RotateCcw size={11} />
                      </button>
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <div className="diff-viewer">{renderDiffLines()}</div>

          <div className="diff-commit-bar">
            <input
              className="text-input"
              placeholder="Commit message..."
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && commitMsg.trim()) handleCommit();
              }}
            />
            <button
              className="btn-primary"
              disabled={!commitMsg.trim() || files.length === 0}
              onClick={handleCommit}
            >
              Commit
            </button>
          </div>
          {commitFeedback && (
            <div style={{ padding: "0 12px 8px", fontSize: 11.5, color: "var(--text-secondary)" }}>
              {commitFeedback}
            </div>
          )}
        </>
      ) : (
        <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              className="text-input"
              placeholder="Worktree name (e.g. feat-auth)..."
              value={newWtName}
              onChange={(e) => setNewWtName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  onCreateWorktree(newWtName.trim() || undefined);
                  setNewWtName("");
                }
              }}
            />
            <button
              className="btn-primary"
              onClick={() => {
                onCreateWorktree(newWtName.trim() || undefined);
                setNewWtName("");
              }}
            >
              New
            </button>
          </div>

          {worktrees.map((wt) => {
            const isCurrent = wt.path.replace(/\/+$/, "") === activeCwd.replace(/\/+$/, "");
            return (
              <div
                key={wt.path}
                className="catalog-card"
                style={{
                  padding: 11,
                  borderColor: isCurrent ? "var(--border-strong)" : undefined,
                  cursor: "pointer",
                }}
                onClick={() => onSelectWorktree(wt.path)}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 12.5 }}>
                    <GitFork size={13} />
                    <span>{wt.branch || "(detached)"}</span>
                    {wt.isMain && (
                      <span className="badge-count" style={{ fontSize: 10 }}>
                        main
                      </span>
                    )}
                    {isCurrent && <Check size={13} style={{ color: "var(--diff-add-fg)" }} />}
                  </div>
                  {!wt.isMain && (
                    <button
                      className="icon-btn"
                      style={{ width: 22, height: 22 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveWorktree(wt.path);
                      }}
                      title="Remove worktree"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--text-muted)",
                    fontFamily: '"SF Mono", ui-monospace, monospace',
                    wordBreak: "break-all",
                  }}
                >
                  {wt.path}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
};
