import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, ExternalLink, EyeOff, Plus, Settings, X } from "lucide-react";
import type {
  CompanionActivityPayload,
  CompanionAnimState,
  CompanionConfig,
  CompanionItem,
} from "../types";
import { CompanionPillBar, CompanionSprite } from "./CompanionSprite";

const DEFAULT_COMPANION_CFG: CompanionConfig = {
  activeCompanionId: "stark",
  scale: 100,
  showQuickBar: true,
  alwaysOnTop: true,
  shortcutEnabled: true,
  shortcut: "Alt+Space",
  showSpeechBubble: true,
};

export const MiniCompanionWindow: React.FC = () => {
  const [companions, setCompanions] = useState<CompanionItem[]>([]);
  const [cfg, setCfg] = useState<CompanionConfig>(DEFAULT_COMPANION_CFG);
  const [activity, setActivity] = useState<CompanionActivityPayload>({
    state: "idle",
    label: "",
  });
  const [dismissedCardKey, setDismissedCardKey] = useState<string>("");
  const [clickAnim, setClickAnim] = useState<CompanionAnimState | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const animTimerRef = useRef<number | null>(null);
  const draggedRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.add("mini-companion-html");
    document.body.classList.add("mini-companion-body");
    return () => {
      document.documentElement.classList.remove("mini-companion-html");
      document.body.classList.remove("mini-companion-body");
    };
  }, []);

  const refreshData = () => {
    Promise.all([window.stark.getState(), window.stark.companionList()])
      .then(([st, list]) => {
        if (st?.companion) setCfg({ ...DEFAULT_COMPANION_CFG, ...st.companion });
        if (st?.theme === "dark") {
          document.documentElement.setAttribute("data-theme", "dark");
        } else if (st?.theme === "light") {
          document.documentElement.setAttribute("data-theme", "light");
        } else {
          const isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
          document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
        }
        if (Array.isArray(list?.companions)) setCompanions(list.companions);
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshData();
    const u1 = window.stark.onCompanionConfigUpdated?.((next) => {
      setCfg((prev) => ({ ...prev, ...(next || {}) }));
    });
    const u2 = window.stark.onCompanionListUpdated?.(() => refreshData());
    const u3 = window.stark.onCompanionActivity?.((act) => {
      if (act?.state) setActivity(act);
    });
    return () => {
      u1?.();
      u2?.();
      u3?.();
    };
  }, []);

  useEffect(() => {
    if (composeOpen) {
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [composeOpen]);

  const activeCompanion = useMemo(() => {
    return (
      companions.find((c) => c.id === cfg.activeCompanionId) ||
      companions.find((c) => c.id === "stark") ||
      companions[0] ||
      null
    );
  }, [companions, cfg.activeCompanionId]);

  const effectiveState: CompanionAnimState = clickAnim || activity.state || "idle";
  const spriteSize = Math.round((132 * Math.max(60, Math.min(140, cfg.scale || 100))) / 100);
  const hasSprite = Boolean(activeCompanion && activeCompanion.kind !== "none");
  const cardKey = `${activity.threadId || ""}:${activity.threadTitle || ""}:${activity.statusText || ""}`;
  const showStatusCard =
    cfg.showSpeechBubble !== false &&
    Boolean(activity.threadTitle && activity.statusText) &&
    dismissedCardKey !== cardKey;

  // Dynamically resize transparent window downward so pet stays glued to top edge
  useEffect(() => {
    const baseH = (hasSprite ? spriteSize - 4 : 6) + 46 + 24;
    const extraH =
      (showStatusCard ? 84 : 0) +
      (composeOpen ? 56 : 0) +
      (menuOpen ? 164 : 0);
    window.stark.companionResizeMini?.(baseH + extraH);
  }, [hasSprite, spriteSize, showStatusCard, composeOpen, menuOpen]);

  const handlePetClick = () => {
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    setClickAnim((prev) => (prev === "waving" ? "jumping" : "waving"));
    if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
    animTimerRef.current = window.setTimeout(() => setClickAnim(null), 1600);
  };

  const handleDragMouseDown = async (e: React.MouseEvent, allowOnButtons = false) => {
    if (e.button !== 0) return;
    if (!allowOnButtons && (e.target as HTMLElement)?.closest("button, input")) return;
    e.preventDefault();
    draggedRef.current = false;
    const startScreenX = e.screenX;
    const startScreenY = e.screenY;
    const bounds = await window.stark.companionGetMiniBounds?.();
    if (!bounds) return;
    const startWinX = bounds.x;
    const startWinY = bounds.y;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.screenX - startScreenX;
      const dy = ev.screenY - startScreenY;
      if (!draggedRef.current && Math.hypot(dx, dy) >= 4) {
        draggedRef.current = true;
        setDragging(true);
      }
      if (draggedRef.current) {
        window.stark.companionMoveMini?.(startWinX + dx, startWinY + dy);
      }
    };
    const onUp = () => {
      setDragging(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.setTimeout(() => {
        draggedRef.current = false;
      }, 60);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleSend = async () => {
    const clean = prompt.trim();
    if (!clean) return;
    setPrompt("");
    setComposeOpen(false);
    setClickAnim("jumping");
    if (animTimerRef.current) window.clearTimeout(animTimerRef.current);
    animTimerRef.current = window.setTimeout(() => setClickAnim(null), 1200);
    await window.stark.companionSendPrompt(clean);
  };

  return (
    <div className="mini-companion-viewport">
      {/* Draggable companion sprite region right at top edge (exact Codex Image 2 left) */}
      {hasSprite && activeCompanion && (
        <div
          className={`mini-companion-drag-zone ${dragging ? "dragging" : ""}`}
          onMouseDown={(e) => handleDragMouseDown(e, true)}
        >
          <div className="mini-companion-pet-hit" onClick={handlePetClick}>
            <CompanionSprite
              companion={activeCompanion}
              state={effectiveState}
              size={spriteSize}
              animated
            />
          </div>
        </div>
      )}

      {/* Floating Codex Pill Bar */}
      {(cfg.showQuickBar !== false || !hasSprite) && (
        <div
          className={`mini-companion-pill-shell ${!hasSprite ? "standalone-drag" : ""} ${
            dragging ? "dragging" : ""
          }`}
          onMouseDown={(e) => handleDragMouseDown(e, false)}
        >
          <CompanionPillBar
            onCompose={() => {
              setMenuOpen(false);
              setComposeOpen((v) => !v);
            }}
            onVoice={() => {
              setMenuOpen(false);
              window.stark.companionTriggerVoice();
            }}
            onMenu={() => {
              setComposeOpen(false);
              setMenuOpen((v) => !v);
            }}
            menuOpen={menuOpen}
          />
        </div>
      )}

      {/* Codex Floating Thread Status Card directly below Pill Bar (exact Image 2 left) */}
      {showStatusCard && !composeOpen && !menuOpen && (
        <div
          role="button"
          tabIndex={0}
          className="mini-companion-thread-card"
          onClick={() =>
            window.stark.companionFocusMain({
              sessionId: activity.threadId || undefined,
            })
          }
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              window.stark.companionFocusMain({
                sessionId: activity.threadId || undefined,
              });
            }
          }}
        >
          <div className="mini-companion-thread-title">{activity.threadTitle}</div>
          <div className="mini-companion-thread-sub">{activity.statusText}</div>
          <button
            type="button"
            className="mini-companion-card-dismiss"
            onClick={(e) => {
              e.stopPropagation();
              setDismissedCardKey(cardKey);
            }}
            aria-label="关闭"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Floating Quick Input */}
      {composeOpen && (
        <div className="mini-companion-composer">
          <input
            ref={inputRef}
            className="mini-companion-input"
            placeholder="向 S.T.A.R.K. 发送指令..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSend();
              } else if (e.key === "Escape") {
                setComposeOpen(false);
              }
            }}
          />
          <button
            type="button"
            className="mini-companion-send"
            disabled={!prompt.trim()}
            onClick={handleSend}
            title="发送"
          >
            <ArrowUp size={14} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            className="mini-companion-close"
            onClick={() => setComposeOpen(false)}
            title="关闭"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Floating Popover Menu */}
      {menuOpen && (
        <div className="mini-companion-menu">
          <button
            type="button"
            className="mini-companion-menu-item"
            onClick={() => {
              setMenuOpen(false);
              window.stark.companionFocusMain({ openNewChat: true });
            }}
          >
            <Plus size={13.5} />
            <span>新建聊天</span>
          </button>
          <button
            type="button"
            className="mini-companion-menu-item"
            onClick={() => {
              setMenuOpen(false);
              window.stark.companionFocusMain({});
            }}
          >
            <ExternalLink size={13.5} />
            <span>打开 S.T.A.R.K.</span>
          </button>
          <button
            type="button"
            className="mini-companion-menu-item"
            onClick={() => {
              setMenuOpen(false);
              window.stark.companionFocusMain({ openSettings: true, section: "companion" });
            }}
          >
            <Settings size={13.5} />
            <span>智能伙伴设置</span>
          </button>
          <div className="mini-companion-menu-sep" />
          <button
            type="button"
            className="mini-companion-menu-item"
            onClick={() => {
              setMenuOpen(false);
              window.stark.companionToggleMini(false);
            }}
          >
            <EyeOff size={13.5} />
            <span>隐藏迷你界面</span>
          </button>
        </div>
      )}
    </div>
  );
};
