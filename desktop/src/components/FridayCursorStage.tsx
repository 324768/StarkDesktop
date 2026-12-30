import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { ArrowUp, Check, Copy, Mic } from "lucide-react";
import type { ChatMessage } from "../types";
import { useI18n } from "../i18n";

interface FridayCursorStageProps {
  sessionKey: string;
  messages: ChatMessage[];
  isRunning: boolean;
  voiceLang?: string;
  stopNonce?: number;
  onAddQuote?: (q: { messageId: string; quoteText: string; comment: string }) => void;
  onTypingChange?: (typing: boolean) => void;
}

interface ParsedBlock {
  kind: "text" | "code";
  content: string;
  lang?: string;
}

function splitMarkdownBlocks(raw: string): ParsedBlock[] {
  const parts = String(raw || "").split(/```/);
  const blocks: ParsedBlock[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i % 2 === 0) {
      blocks.push({ kind: "text", content: part });
    } else {
      const nl = part.indexOf("\n");
      const lang = nl >= 0 ? part.slice(0, nl).trim() : "";
      const code = nl >= 0 ? part.slice(nl + 1) : part;
      blocks.push({ kind: "code", content: code, lang: lang || "code" });
    }
  }
  return blocks;
}

function renderInlineSegments(text: string, showCaret: boolean): React.ReactNode {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={`t-${keyIdx++}`}>{text.slice(lastIndex, match.index)}</React.Fragment>
      );
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={`c-${keyIdx++}`} className="friday-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(<strong key={`b-${keyIdx++}`}>{token.slice(2, -2)}</strong>);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(<React.Fragment key={`t-${keyIdx++}`}>{text.slice(lastIndex)}</React.Fragment>);
  }

  if (showCaret) {
    nodes.push(
      <span key="friday-caret-inline" className="friday-render-caret" aria-hidden="true" />
    );
  }

  return nodes;
}

const FridayCodeBlock: React.FC<{
  lang: string;
  code: string;
  showCaret: boolean;
}> = ({ lang, code, showCaret }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    window.stark?.copyText?.(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1100);
  };

  return (
    <div className="friday-code-block">
      <div className="friday-code-header">
        <span className="friday-code-mark">&lt;/&gt;</span>
        <span className="friday-code-lang">{lang}</span>
        <button
          type="button"
          className={`friday-code-copy ${copied ? "copied" : ""}`}
          onClick={handleCopy}
          title="Copy code"
        >
          {copied ? <Check size={14} strokeWidth={2.3} /> : <Copy size={14} strokeWidth={1.8} />}
        </button>
      </div>
      <pre>
        <code>
          {code}
          {showCaret && <span className="friday-render-caret" aria-hidden="true" />}
        </code>
      </pre>
    </div>
  );
};

/**
 * F.R.I.D.A.Y Minimalist Cursor Chat Stage (1:1 cursor & I/O logic from OmnitrixDesktop):
 * - Idle: single blinking vertical caret centered in the middle of the chat area.
 * - On user send: clears prior output immediately back to centered blinking caret.
 * - On AI response: reveals text character-by-character (~50ms cadence) with blinking caret at tip.
 * - Supports native text selection, double-click word copy, Cmd+C, and "添加到对话" (NO side-chat button).
 */
export const FridayCursorStage: React.FC<FridayCursorStageProps> = ({
  sessionKey,
  messages,
  isRunning,
  voiceLang = "zh-CN",
  stopNonce = 0,
  onAddQuote,
  onTypingChange,
}) => {
  const { t } = useI18n();
  const outputRef = useRef<HTMLDivElement>(null);
  const selPopRef = useRef<HTMLDivElement>(null);
  const commentRecogRef = useRef<any>(null);

  const [selPopup, setSelPopup] = useState<{
    mode: "actions" | "comment";
    messageId: string;
    quoteText: string;
    x: number;
    y: number;
  } | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentListening, setCommentListening] = useState(false);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (selPopRef.current && selPopRef.current.contains(target)) return;
      setSelPopup(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelPopup(null);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const latestMsg = messages.length > 0 ? messages[messages.length - 1] : null;
  const lastAssistant = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i];
    }
    return null;
  }, [messages]);

  const waitingForNewReply =
    Boolean(latestMsg && latestMsg.role === "user") ||
    Boolean(
      latestMsg &&
        latestMsg.role === "assistant" &&
        latestMsg.streaming &&
        !latestMsg.text &&
        !latestMsg.error
    );

  const activeReplyId = waitingForNewReply ? null : lastAssistant?.id || null;
  const targetText = useMemo(() => {
    if (waitingForNewReply || !lastAssistant) return "";
    if (lastAssistant.error) return lastAssistant.error;
    return String(lastAssistant.text || "");
  }, [waitingForNewReply, lastAssistant]);

  const isLiveReply = Boolean(lastAssistant?.streaming && !waitingForNewReply);

  const [displayedText, setDisplayedText] = useState<string>("");
  const prevSessionKeyRef = useRef<string>(sessionKey);
  const prevReplyIdRef = useRef<string | null>(activeReplyId);
  const prevStopNonceRef = useRef<number>(stopNonce);
  const sawUserWaitInSessionRef = useRef<boolean>(false);
  const userStoppedRef = useRef<boolean>(false);
  const targetRef = useRef<string>(targetText);
  const displayedRef = useRef<string>("");
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTypingEmittedRef = useRef<boolean>(false);

  targetRef.current = targetText;

  const emitTyping = (val: boolean) => {
    if (lastTypingEmittedRef.current === val) return;
    lastTypingEmittedRef.current = val;
    onTypingChange?.(val);
  };

  const stopPump = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    emitTyping(false);
  };

  // Explicit Stop signal from Composer halts local typewriter immediately
  useEffect(() => {
    if (stopNonce !== prevStopNonceRef.current) {
      prevStopNonceRef.current = stopNonce;
      userStoppedRef.current = true;
      stopPump();
    }
  }, [stopNonce]);

  // Handle session switch vs. new turn reset vs. historical instant render
  useEffect(() => {
    const sessionChanged = prevSessionKeyRef.current !== sessionKey;
    const replyChanged = prevReplyIdRef.current !== activeReplyId;
    prevSessionKeyRef.current = sessionKey;
    prevReplyIdRef.current = activeReplyId;

    if (sessionChanged) {
      sawUserWaitInSessionRef.current = false;
      userStoppedRef.current = false;
      setSelPopup(null);
    }

    if (waitingForNewReply || !activeReplyId) {
      if (waitingForNewReply) {
        sawUserWaitInSessionRef.current = true;
        userStoppedRef.current = false;
      }
      stopPump();
      displayedRef.current = "";
      setDisplayedText("");
      return;
    }

    if (sessionChanged) {
      stopPump();
      if (!isLiveReply && !isRunning) {
        displayedRef.current = targetText;
        setDisplayedText(targetText);
      } else {
        sawUserWaitInSessionRef.current = true;
        displayedRef.current = "";
        setDisplayedText("");
      }
      return;
    }

    if (replyChanged) {
      stopPump();
      userStoppedRef.current = false;
      if (!isLiveReply && !isRunning && !sawUserWaitInSessionRef.current) {
        displayedRef.current = targetText;
        setDisplayedText(targetText);
      } else {
        displayedRef.current = "";
        setDisplayedText("");
      }
    }
  }, [sessionKey, activeReplyId, waitingForNewReply, isLiveReply, isRunning, targetText]);

  // Character-by-character typewriter pump matching OmnitrixDesktop's 50ms requestAnimationFrame cadence
  useEffect(() => {
    if (waitingForNewReply || !activeReplyId) return;
    if (userStoppedRef.current || lastAssistant?.stopReason === "cancelled") {
      stopPump();
      return;
    }

    const scheduleStep = () => {
      if (timerRef.current !== null || rafRef.current !== null) return;
      const cur = displayedRef.current;
      const full = targetRef.current;
      if (cur.length >= full.length) {
        emitTyping(false);
        return;
      }

      emitTyping(true);
      const step = () => {
        timerRef.current = null;
        rafRef.current = null;
        if (userStoppedRef.current) {
          emitTyping(false);
          return;
        }
        const nowCur = displayedRef.current;
        const nowFull = targetRef.current;
        if (nowCur.length >= nowFull.length) {
          emitTyping(false);
          return;
        }

        let nextIdx = nowCur.length + 1;
        if (nowFull[nowCur.length] === "\n") {
          while (
            nextIdx < nowFull.length &&
            (nowFull[nextIdx] === " " || nowFull[nextIdx] === "\t")
          ) {
            nextIdx += 1;
          }
        }
        const nextStr = nowFull.slice(0, nextIdx);
        displayedRef.current = nextStr;
        setDisplayedText(nextStr);

        if (nextStr.length < nowFull.length) {
          timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            rafRef.current = window.requestAnimationFrame(step);
          }, 50);
        } else {
          emitTyping(false);
        }
      };

      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        rafRef.current = window.requestAnimationFrame(step);
      }, 50);
    };

    if (displayedRef.current.length < targetText.length) {
      scheduleStep();
    } else {
      emitTyping(false);
    }
  }, [targetText, waitingForNewReply, activeReplyId, lastAssistant?.stopReason]);

  useEffect(() => {
    return () => stopPump();
  }, []);

  // Auto-scroll to bottom only while actively typing (don't fight user reading/selecting text)
  useEffect(() => {
    const el = outputRef.current;
    if (el && lastTypingEmittedRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [displayedText, waitingForNewReply]);

  const handleOutputMouseUp = () => {
    if (!onAddQuote) return;
    window.setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      const text = sel.toString().trim();
      if (!text || text.length < 1) return;
      const container = outputRef.current;
      if (!container) return;

      const anchorEl =
        sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
      if (!anchorEl || !container.contains(anchorEl)) return;

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const cx = Math.min(window.innerWidth - 150, Math.max(150, rect.left + rect.width / 2));
      const topY = Math.max(58, rect.top - 10);
      setCommentDraft("");
      setSelPopup({
        mode: "actions",
        messageId: activeReplyId || "friday",
        quoteText: text,
        x: cx,
        y: topY,
      });
    }, 10);
  };

  const toggleCommentVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    if (commentListening) {
      try {
        commentRecogRef.current?.stop();
      } catch {
        // ignore
      }
      setCommentListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = voiceLang;
      rec.interimResults = false;
      rec.onresult = (ev: any) => {
        const txt = ev.results?.[0]?.[0]?.transcript || "";
        if (txt) setCommentDraft((prev) => (prev ? `${prev} ${txt}` : txt));
      };
      rec.onend = () => setCommentListening(false);
      rec.start();
      commentRecogRef.current = rec;
      setCommentListening(true);
    } catch {
      setCommentListening(false);
    }
  };

  const submitNewQuote = () => {
    if (!selPopup || !onAddQuote) return;
    onAddQuote({
      messageId: selPopup.messageId,
      quoteText: selPopup.quoteText,
      comment: commentDraft.trim(),
    });
    setSelPopup(null);
    setCommentDraft("");
    window.getSelection()?.removeAllRanges();
  };

  const isIdle = !displayedText;
  const hasRichMarkdown =
    displayedText.includes("```") || displayedText.includes("**") || displayedText.includes("`");
  const blocks = useMemo(
    () => (hasRichMarkdown ? splitMarkdownBlocks(displayedText) : []),
    [displayedText, hasRichMarkdown]
  );

  return (
    <div className="friday-stage">
      <div
        ref={outputRef}
        className={`friday-output ${isIdle ? "idle" : ""}`}
        onMouseUp={handleOutputMouseUp}
      >
        <div className={`friday-output-line ${hasRichMarkdown ? "rendered-markdown" : ""}`}>
          {isIdle ? (
            <span className="friday-caret" aria-hidden="true" />
          ) : hasRichMarkdown ? (
            <div className="friday-output-text">
              {blocks.map((blk, idx) => {
                const isLast = idx === blocks.length - 1;
                if (blk.kind === "code") {
                  return (
                    <FridayCodeBlock
                      key={`code-${idx}`}
                      lang={blk.lang || "code"}
                      code={blk.content}
                      showCaret={isLast}
                    />
                  );
                }
                if (!blk.content && !isLast) return null;
                return (
                  <div key={`txt-${idx}`} className="friday-md-text">
                    {renderInlineSegments(blk.content, isLast)}
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              <div className="friday-output-text">{displayedText}</div>
              <span className="friday-caret" aria-hidden="true" />
            </>
          )}
        </div>
      </div>

      {/* Selection Floating Bar: ONLY "添加到对话" (NO side-chat button in F.R.I.D.A.Y mode) */}
      {selPopup &&
        ReactDOM.createPortal(
          <div
            ref={selPopRef}
            className="selection-float-anchor"
            style={{ left: `${selPopup.x}px`, top: `${selPopup.y}px` }}
            onMouseDown={(e) => {
              if (selPopup.mode === "actions") e.preventDefault();
            }}
          >
            {selPopup.mode === "actions" ? (
              <div className="selection-action-bar">
                <button
                  type="button"
                  className="selection-action-btn"
                  onClick={() =>
                    setSelPopup((prev) => (prev ? { ...prev, mode: "comment" } : null))
                  }
                >
                  {t("添加到对话")}
                </button>
              </div>
            ) : (
              <div className="selection-comment-capsule">
                <input
                  autoFocus
                  className="selection-comment-input"
                  placeholder={t("添加可选评论...")}
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      submitNewQuote();
                    }
                    if (e.key === "Escape") setSelPopup(null);
                  }}
                />
                <button
                  type="button"
                  className={`icon-btn ${commentListening ? "active" : ""}`}
                  style={{ width: 28, height: 28 }}
                  onClick={toggleCommentVoice}
                  title={t("语音输入")}
                >
                  <Mic size={15} />
                </button>
                <button
                  type="button"
                  className="selection-comment-submit"
                  onClick={submitNewQuote}
                  title={t("添加到对话")}
                >
                  <ArrowUp size={15} strokeWidth={2.3} />
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
