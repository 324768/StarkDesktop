import React, { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import type { QuoteComment } from "../types";
import { useI18n } from "../i18n";

interface QuoteDetailTriggerProps {
  quote?: QuoteComment;
  quotes?: QuoteComment[];
  index?: number;
  className?: string;
  children: React.ReactNode;
}

/**
 * Codex-style hover/click Quote Detail Popover (Image 1):
 * Displays all quotes numbered "1。 所选文本: ... 用户评论: ..." inside a single unified scrollable card.
 */
export const QuoteDetailTrigger: React.FC<QuoteDetailTriggerProps> = ({
  quote,
  quotes,
  index = 1,
  className,
  children,
}) => {
  const { t, resolvedLang } = useI18n();
  const quoteList: QuoteComment[] = quotes && quotes.length > 0 ? quotes : quote ? [quote] : [];
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; placement: "above" | "below" }>({
    left: 0,
    top: 0,
    placement: "above",
  });

  const triggerRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const computePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popWidth = Math.min(410, window.innerWidth - 32);
    const spaceAbove = rect.top - 56;
    const spaceBelow = window.innerHeight - rect.bottom - 24;
    const placement: "above" | "below" =
      spaceAbove >= 200 || spaceAbove >= spaceBelow ? "above" : "below";

    // Align right edge with trigger if on the right side, otherwise align left edge
    let left =
      rect.left > window.innerWidth * 0.45 ? rect.right - popWidth : rect.left;
    left = Math.max(16, Math.min(window.innerWidth - popWidth - 16, left));
    const top = placement === "above" ? rect.top - 8 : rect.bottom + 8;

    setPos({ left, top, placement });
  };

  const handleEnter = () => {
    clearCloseTimer();
    computePosition();
    setOpen(true);
  };

  const handleLeave = () => {
    if (pinned) return;
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 140);
  };

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (popRef.current?.contains(target)) return;
      setPinned(false);
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPinned(false);
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => () => clearCloseTimer(), []);

  const formatNum = (idx: number) => (resolvedLang.startsWith("zh") ? `${idx}。` : `${idx}.`);

  return (
    <div
      ref={triggerRef}
      className={className}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        e.stopPropagation();
        computePosition();
        setPinned((prev) => {
          const next = !prev;
          setOpen(next);
          return next;
        });
      }}
    >
      {children}

      {open &&
        quoteList.length > 0 &&
        ReactDOM.createPortal(
          <div
            ref={popRef}
            className={`quote-detail-popover ${pos.placement}`}
            style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={handleLeave}
          >
            {quoteList.map((qItem, i) => (
              <React.Fragment key={qItem.id || i}>
                {i > 0 && <div className="quote-detail-sep" />}
                <div className="quote-detail-row">
                  <span className="quote-detail-num">{formatNum(quoteList.length > 1 ? i + 1 : index)}</span>
                  <div className="quote-detail-content">
                    <div className="quote-detail-label">{t("所选文本:")}</div>
                    <div className="quote-detail-body">{qItem.quoteText}</div>
                    {qItem.comment && (
                      <>
                        <div className="quote-detail-label" style={{ marginTop: 12 }}>
                          {t("用户评论:")}
                        </div>
                        <div className="quote-detail-body">{qItem.comment}</div>
                      </>
                    )}
                  </div>
                </div>
              </React.Fragment>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};
