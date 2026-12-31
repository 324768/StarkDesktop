import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Check, Pencil, Undo2 } from "lucide-react";
import { useI18n } from "../i18n";
import type { ChatMessage } from "../types";
import "./UserMessageActions.css";

interface UserMessageActionsProps {
  message: ChatMessage;
  onUndo?: () => void;
  onEdit?: () => void;
  disabledReason?: string;
}

// A single clock serves the whole transcript. Only changed labels re-render.
const listeners = new Set<() => void>();
let timer: number;
function tick() {
  if (!document.hidden) listeners.forEach((notify) => notify());
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    timer = window.setInterval(tick, 15_000);
    document.addEventListener("visibilitychange", tick);
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    }
  };
}

function relativeTime(timestamp: number) {
  const minutes = Math.floor((Date.now() - timestamp) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

function SentTime({ timestamp }: { timestamp: number }) {
  const { resolvedLang } = useI18n();
  const label = useSyncExternalStore(subscribe, () => relativeTime(timestamp));
  const sent = useMemo(() => new Date(timestamp), [timestamp]);
  const title = useMemo(() => sent.toLocaleString(resolvedLang), [sent, resolvedLang]);
  return <time dateTime={sent.toISOString()} title={title} aria-label={title}>{label}</time>;
}

export function UserMessageActions({ message, onUndo, onEdit, disabledReason }: UserMessageActionsProps) {
  const { t } = useI18n();
  const [feedback, setFeedback] = useState<"已复制" | "复制失败" | null>(null);
  useEffect(() => {
    if (!feedback) return;
    const timeout = window.setTimeout(() => setFeedback(null), 1800);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  const text = message.text ||
    message.quotes?.map((q) => [q.comment, q.quoteText].filter(Boolean).join("\n")).join("\n\n") ||
    message.attachments?.join("\n");
  async function copy() {
    if (!text) return;
    try {
      const result = await window.stark.copyText(text);
      setFeedback(result.ok ? "已复制" : "复制失败");
    } catch {
      setFeedback("复制失败");
    }
  }

  return (
    <div className="user-message-actions">
      {!feedback && message.timestamp > 0 && <SentTime timestamp={message.timestamp} />}
      <span role="status" className={feedback === "复制失败" ? "copy-failed" : undefined}>
        {feedback && t(feedback)}
      </span>
      <button type="button" className="user-message-copy" aria-label={t("复制")} title={t("复制")}
        disabled={!text} onClick={copy}>
        {feedback === "已复制" ? <Check size={14} strokeWidth={1.8} /> : (
          <svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.15"
            strokeLinecap="round" fill="none" aria-hidden="true">
            <rect x="5.5" y="1.5" width="8" height="10" rx="1.25" />
            <path d="M2.5 4.5v8.75c0 .7.55 1.25 1.25 1.25h6.75" />
          </svg>
        )}
      </button>
      {onUndo && (
        <button type="button" className="user-message-undo" aria-label={t("撤回")} title={disabledReason || t("撤回")}
          disabled={!!disabledReason} onClick={onUndo}>
          <Undo2 size={14} strokeWidth={1.65} />
        </button>
      )}
      {onEdit && (
        <button type="button" className="user-message-edit" aria-label={t("编辑")} title={disabledReason || t("编辑")}
          disabled={!!disabledReason} onClick={onEdit}>
          <Pencil size={14} strokeWidth={1.65} />
        </button>
      )}
    </div>
  );
}
