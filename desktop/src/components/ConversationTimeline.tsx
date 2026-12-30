import React, { useEffect, useRef, useState } from "react";
import { Bookmark } from "lucide-react";

export interface TimelineTurnItem {
  id: string;
  text: string;
  timestamp?: number;
}

interface ConversationTimelineProps {
  items: TimelineTurnItem[];
  activeId: string | null;
  onJumpTo: (id: string) => void;
}

const BOOKMARK_STORAGE_KEY = "stark.bookmarkedTurns";

function loadBookmarks(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(BOOKMARK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

export const ConversationTimeline: React.FC<ConversationTimelineProps> = ({
  items,
  activeId,
  onJumpTo,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pillTop, setPillTop] = useState<number>(0);
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>(() => loadBookmarks());
  const railRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (hoveredIdx !== null && hoveredIdx >= items.length) {
      setHoveredIdx(null);
    }
  }, [items.length, hoveredIdx]);

  if (items.length === 0) return null;

  const updateHover = (idx: number) => {
    setHoveredIdx(idx);
    const rail = railRef.current;
    const row = rowRefs.current[idx];
    if (rail && row) {
      const railRect = rail.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      setPillTop(rowRect.top - railRect.top + rowRect.height / 2);
    }
  };

  const toggleBookmark = (id: string) => {
    setBookmarks((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = true;
      try {
        window.localStorage.setItem(BOOKMARK_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const getTickWidth = (idx: number, isActive: boolean, isBookmarked: boolean): number => {
    if (hoveredIdx !== null) {
      const dist = Math.abs(idx - hoveredIdx);
      if (dist === 0) return 28;
      if (dist === 1) return 20;
      if (dist === 2) return 14;
      if (dist === 3) return 10;
      return 6;
    }
    if (isActive) return 15;
    if (isBookmarked) return 10;
    return 6;
  };

  const hoveredItem = hoveredIdx !== null ? items[hoveredIdx] : null;
  const hoveredBookmarked = hoveredItem ? Boolean(bookmarks[hoveredItem.id]) : false;

  return (
    <div
      ref={railRef}
      className="codex-timeline-rail"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      <div className="codex-timeline-ticks">
        {items.map((item, idx) => {
          const isHovered = hoveredIdx === idx;
          const isActive = activeId === item.id;
          const isBookmarked = Boolean(bookmarks[item.id]);
          const width = getTickWidth(idx, isActive, isBookmarked);

          return (
            <button
              key={item.id}
              ref={(el) => {
                rowRefs.current[idx] = el;
              }}
              type="button"
              className={`codex-timeline-row ${isHovered ? "hovered" : ""} ${
                isActive ? "active" : ""
              } ${isBookmarked ? "bookmarked" : ""}`}
              onMouseEnter={() => updateHover(idx)}
              onFocus={() => updateHover(idx)}
              onClick={() => onJumpTo(item.id)}
              aria-label={item.text}
            >
              <span
                className="codex-timeline-bar"
                style={{ width: `${width}px` }}
              />
            </button>
          );
        })}
      </div>

      {/* Floating Codex stadium pill beside the hovered tick */}
      {hoveredItem && (
        <div
          className="codex-timeline-pill-bridge"
          style={{ top: `${pillTop}px` }}
        >
          <div className="codex-timeline-pill">
            <button
              type="button"
              className="codex-timeline-pill-text"
              onClick={() => {
                onJumpTo(hoveredItem.id);
                setHoveredIdx(null);
              }}
              title="点击跳转到这条聊天记录"
            >
              {hoveredItem.text}
            </button>
            <button
              type="button"
              className={`codex-timeline-bookmark-btn ${hoveredBookmarked ? "active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                toggleBookmark(hoveredItem.id);
              }}
              title={hoveredBookmarked ? "取消书签标记" : "添加书签标记"}
            >
              <Bookmark
                size={15.5}
                strokeWidth={1.7}
                fill={hoveredBookmarked ? "currentColor" : "none"}
              />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
