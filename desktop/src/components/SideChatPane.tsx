import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  MessageCirclePlus,
  MessageSquareText,
  Mic,
  Paperclip,
  Plus,
  Square,
  X,
} from "lucide-react";
import type { ApprovalMode, ChatMessage, ModelOption, SideChatRecord, ToolCallItem } from "../types";
import { CodexMarkdown } from "./CodexMarkdown";
import { PowerSlider } from "./PowerSlider";
import { QuoteDetailTrigger } from "./QuoteDetailPopover";
import { useI18n } from "../i18n";
import { baseName } from "../projectPath";
import { desktopModifier, shortcut } from "../desktopShortcuts";

const SIDE_APPROVAL_OPTIONS: Array<{
  id: ApprovalMode;
  shortLabel: string;
  title: string;
  desc: string;
}> = [
  {
    id: "ask",
    shortLabel: "请求批准",
    title: "请求批准",
    desc: "编辑外部文件和使用互联网时始终询问",
  },
  {
    id: "auto",
    shortLabel: "帮我批准",
    title: "帮我批准",
    desc: "仅对检测到的风险操作请求批准",
  },
  {
    id: "full",
    shortLabel: "完全访问",
    title: "完全访问权限",
    desc: "可不受限制地访问互联网和你电脑上的任何文件",
  },
];

function uid(prefix = "sc"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface SideChatPaneProps {
  tabId: string;
  sideChatId: string;
  parentThreadKey: string;
  savedRecord?: SideChatRecord | null;
  activeCwd: string;
  initialQuote?: string;
  quoteNonce?: number;
  mainMessages: ChatMessage[];
  approvalMode: ApprovalMode;
  models: ModelOption[];
  selectedModel: string;
  reasoningEffort: string;
  customInstructions?: string;
  voiceLang?: string;
  onRegisterSideChatSession?: (sessionId: string) => void;
  onSyncSideChat?: (record: SideChatRecord) => void;
}

export const SideChatPane: React.FC<SideChatPaneProps> = ({
  sideChatId,
  parentThreadKey,
  savedRecord,
  activeCwd,
  initialQuote,
  quoteNonce,
  mainMessages,
  approvalMode,
  models,
  selectedModel,
  reasoningEffort,
  customInstructions,
  voiceLang = "zh-CN",
  onRegisterSideChatSession,
  onSyncSideChat,
}) => {
  const { t } = useI18n();
  const [pendingQuote, setPendingQuote] = useState<string>(initialQuote || "");
  const [messages, setMessages] = useState<ChatMessage[]>(() => savedRecord?.messages || []);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [notice, setNotice] = useState("");
  const turnRef = useRef<{ submitted: boolean; stopped: boolean; cancelling: boolean } | null>(null);
  const picking = useRef(false);
  const composing = useRef(false);
  const [sideSessionId, setSideSessionId] = useState<string | null>(
    () => savedRecord?.sessionId || null
  );
  const [expandedTrace, setExpandedTrace] = useState<Record<string, boolean>>({});
  const [listening, setListening] = useState(false);

  // Independent model, effort, boost & approval mode for this Side Chat tab
  const [sideModel, setSideModel] = useState<string>(savedRecord?.modelId || selectedModel);
  const [sideEffort, setSideEffort] = useState<string>(savedRecord?.reasoningEffort || reasoningEffort);
  const [sideBoost, setSideBoost] = useState<boolean>(false);
  const [sideApproval, setSideApproval] = useState<ApprovalMode>(approvalMode);
  const [approvalMenuOpen, setApprovalMenuOpen] = useState(false);
  const approvalMenuRef = useRef<HTMLDivElement>(null);

  const sessionRef = useRef<string | null>(savedRecord?.sessionId || null);
  sessionRef.current = sideSessionId;
  // Tracks whether an existing persisted ACP sessionId has been loaded into the current backend process
  const sessionLoadedInBackendRef = useRef<boolean>(false);
  const onSyncRef = useRef(onSyncSideChat);
  onSyncRef.current = onSyncSideChat;
  const onRegisterRef = useRef(onRegisterSideChatSession);
  onRegisterRef.current = onRegisterSideChatSession;

  const persistSnapshot = (
    nextMessages: ChatMessage[],
    sid: string | null,
    mId?: string,
    eff?: string
  ) => {
    if (!onSyncRef.current) return;
    const firstUser = nextMessages.find((m) => m.role === "user");
    const derivedTitle = firstUser?.text
      ? firstUser.text.replace(/\s+/g, " ").trim().slice(0, 32)
      : savedRecord?.title || "侧边聊天";
    onSyncRef.current({
      id: sideChatId,
      parentThreadKey,
      sessionId: sid,
      title: derivedTitle,
      messages: nextMessages.map((m) => ({ ...m, streaming: false })),
      updatedAt: Date.now(),
      modelId: mId || sideModel || selectedModel,
      reasoningEffort: eff || sideEffort || reasoningEffort,
    });
  };

  useEffect(() => {
    if (!sideModel && selectedModel) setSideModel(selectedModel);
  }, [selectedModel, sideModel]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (approvalMenuRef.current && !approvalMenuRef.current.contains(e.target as Node)) {
        setApprovalMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, []);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recogRef = useRef<any>(null);

  // Sync incoming quote whenever user clicks "在侧边聊天中提问"
  useEffect(() => {
    if (initialQuote) {
      setPendingQuote(initialQuote);
      setTimeout(() => textareaRef.current?.focus(), 40);
    }
  }, [initialQuote, quoteNonce]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isRunning]);

  // Keep textarea auto-height identical to main Composer
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  // Listen ONLY to notifications belonging to this independent Side Chat ACP session
  useEffect(() => {
    const unsub = window.stark.onAcpNotification(({ method, params }) => {
      if (method !== "session/update" || !params) return;
      // Loading a persisted session can replay the previous turn's history.
      if (!turnRef.current?.submitted || turnRef.current.stopped) return;
      if (!sessionRef.current || params.sessionId !== sessionRef.current) return;
      const update = params.update;
      if (!update) return;
      const kind = update.sessionUpdate;

      setMessages((prev) => {
        const list = [...prev];
        let last = list[list.length - 1];
        if (!last || last.role !== "assistant") {
          last = {
            id: uid("sa"),
            role: "assistant",
            text: "",
            thought: "",
            toolCalls: [],
            timestamp: Date.now(),
            streaming: true,
          };
          list.push(last);
        } else {
          last = { ...last, toolCalls: [...(last.toolCalls || [])] };
          list[list.length - 1] = last;
        }

        if (kind === "agent_message_chunk") {
          last.text += update.content?.text || "";
        } else if (kind === "agent_thought_chunk") {
          last.thought = (last.thought || "") + (update.content?.text || "");
        } else if (kind === "tool_call") {
          const tc: ToolCallItem = {
            toolCallId: update.toolCallId || uid("stc"),
            title: update.title || update.kind || "工具调用",
            kind: update.kind,
            status: update.status || "in_progress",
            rawInput: update.rawInput,
            rawOutput: update.rawOutput,
          };
          const idx = last.toolCalls!.findIndex((x) => x.toolCallId === tc.toolCallId);
          if (idx >= 0) last.toolCalls![idx] = { ...last.toolCalls![idx], ...tc };
          else last.toolCalls!.push(tc);
        } else if (kind === "tool_call_update") {
          const idx = last.toolCalls!.findIndex((x) => x.toolCallId === update.toolCallId);
          if (idx >= 0) {
            last.toolCalls![idx] = {
              ...last.toolCalls![idx],
              title: update.title || last.toolCalls![idx].title,
              status: update.status || last.toolCalls![idx].status,
            };
          }
        }
        return list;
      });
    });
    return () => unsub();
  }, []);

  const toggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    if (listening) {
      try {
        recogRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = voiceLang;
      rec.interimResults = false;
      rec.onresult = (ev: any) => {
        const txt = ev.results?.[0]?.[0]?.transcript || "";
        if (txt) setInput((prev) => (prev ? `${prev} ${txt}` : txt));
      };
      rec.onend = () => setListening(false);
      rec.start();
      recogRef.current = rec;
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const pickFiles = async () => {
    if (picking.current) return;
    picking.current = true;
    try {
      const files = await window.stark.pickFiles();
      if (files?.length) setAttachments(prev => Array.from(new Set([...prev, ...files])));
    } catch {
      setNotice(t("选择文件失败，请重试。"));
    } finally {
      picking.current = false;
    }
  };

  const stop = async () => {
    const turn = turnRef.current;
    if (!turn || turn.stopped || turn.cancelling) return;
    setStopping(true);
    setNotice("");
    // A pending load/create cannot be cancelled via ACP. Block the prompt locally.
    if (!turn.submitted || !sessionRef.current) {
      turn.stopped = true;
      return;
    }
    turn.cancelling = true;
    const result = await window.stark.cancelSession(sessionRef.current).catch(() => null);
    if (turnRef.current !== turn) return;
    if (result?.ok) turn.stopped = true;
    else {
      turn.cancelling = false;
      setStopping(false);
      setNotice(t("停止失败，请重试。"));
    }
  };

  const handleSend = async () => {
    const raw = input.trim();
    const quote = pendingQuote.trim();
    if (turnRef.current || isRunning || (!raw && !quote && attachments.length === 0)) return;
    const turn = { submitted: false, stopped: false, cancelling: false };
    turnRef.current = turn;
    setNotice("");

    const promptParts: string[] = [];
    if (quote) {
      promptParts.push(`引用自当前主聊天的片段：\n> ${quote.replace(/\n/g, "\n> ")}`);
    }
    if (attachments.length > 0) {
      promptParts.push(`附加文件：\n${attachments.map((p) => `- ${p}`).join("\n")}`);
    }
    if (raw) promptParts.push(raw);
    if (sideBoost && raw) {
      promptParts.push("（补充偏好：如果适合拆分任务，优先考虑用子智能体并行推进。）");
    }
    const fullPrompt = promptParts.join("\n\n");

    const userBubble: ChatMessage = {
      id: uid("su"),
      role: "user",
      text: raw || (quote ? t("请解释一下上面这段引用内容") : ""),
      quotes: quote
        ? [{ id: uid("sq"), messageId: "main", quoteText: quote, comment: "", createdAt: Date.now() }]
        : undefined,
      attachments: attachments.length ? [...attachments] : undefined,
      timestamp: Date.now(),
    };
    const draftAssist: ChatMessage = {
      id: uid("sa"),
      role: "assistant",
      text: "",
      thought: "",
      toolCalls: [],
      timestamp: Date.now(),
      streaming: true,
    };

    setInput("");
    setPendingQuote("");
    setAttachments([]);
    const optimisticMessages = [...messages, userBubble, draftAssist];
    setMessages(optimisticMessages);
    persistSnapshot([...messages, userBubble], sessionRef.current);
    setIsRunning(true);

    const startedAt = Date.now();
    try {
      let sid = sessionRef.current;

      // If resuming a persisted side-chat session after tab close/app restart, ensure backend loaded it
      if (sid && !sessionLoadedInBackendRef.current) {
        try {
          await window.stark.loadSession({ sessionId: sid, cwd: activeCwd });
          sessionLoadedInBackendRef.current = true;
        } catch {
          // Persisted session no longer exists in backend; seamlessly create a new one with prior side-chat history
          sid = null;
        }
      }

      if (!sid && !turn.stopped) {
        // Give the side chat concise context from the main thread (and any prior side-chat turns)
        const recentContext = mainMessages
          .filter((m) => m.role === "user" || m.role === "assistant")
          .slice(-6)
          .map((m) => `${m.role === "user" ? "User" : "S.T.A.R.K."}: ${(m.text || "").slice(0, 400)}`)
          .join("\n");

        const priorSideContext = messages
          .filter((m) => m.role === "user" || m.role === "assistant")
          .slice(-6)
          .map((m) => `${m.role === "user" ? "User" : "S.T.A.R.K."}: ${(m.text || "").slice(0, 400)}`)
          .join("\n");

        const sideRules = [
          "你正在「侧边聊天」中协助用户针对主聊天内容进行补充提问或深入解释，请保持回复简洁精准，不要打断主聊天的既有改动。",
          recentContext ? `[主聊天近期上下文参考]\n${recentContext}` : "",
          priorSideContext ? `[此前侧边聊天历史]\n${priorSideContext}` : "",
          customInstructions || "",
        ]
          .filter(Boolean)
          .join("\n\n");

        const created = await window.stark.newSession({
          cwd: activeCwd,
          approvalMode: sideApproval,
          rules: sideRules,
        });
        if (!created?.sessionId) throw new Error(t("引擎未返回会话 ID"));
        sid = created.sessionId;
        sessionRef.current = sid;
        sessionLoadedInBackendRef.current = true;
        setSideSessionId(sid);
        // Immediately register this sessionId so it is excluded from the left sidebar
        if (sid) onRegisterRef.current?.(sid);
        persistSnapshot([...messages, userBubble], sid);

        const effModel = sideModel || selectedModel;
        if (effModel) {
          await window.stark
            .setConfigOption({
              sessionId: sid!,
              configId: "model",
              value: { value: effModel },
            })
            .catch(() => {});
        }
        if (sideEffort) {
          await window.stark
            .setConfigOption({
              sessionId: sid!,
              configId: "reasoning_effort",
              value: { value: sideEffort },
            })
            .catch(() => {});
        }
      }

      if (turn.stopped) throw new Error(t("已停止生成"));
      turn.submitted = true;
      await window.stark.sendPrompt({ sessionId: sid!, text: fullPrompt });
      const elapsed = Date.now() - startedAt;
      setMessages((prev) => {
        const list = [...prev];
        const last = list[list.length - 1];
        if (last && last.role === "assistant") {
          list[list.length - 1] = {
            ...last, streaming: false, durationMs: elapsed,
            text: last.text || (turn.stopped || turn.cancelling ? t("已停止生成") : ""),
          };
        }
        persistSnapshot(list, sid);
        return list;
      });
    } catch (err: any) {
      setMessages((prev) => {
        const list = [...prev];
        const last = list[list.length - 1];
        if (last && last.role === "assistant") {
          list[list.length - 1] = {
            ...last,
            streaming: false,
            text: last.text || (turn.stopped ? t("已停止生成") : ""),
            error: turn.stopped ? undefined : err?.message || String(err),
          };
        }
        persistSnapshot(list, sessionRef.current);
        return list;
      });
    } finally {
      turnRef.current = null;
      setStopping(false);
      setIsRunning(false);
    }
  };

  const activeApprovalObj =
    SIDE_APPROVAL_OPTIONS.find((a) => a.id === sideApproval) || SIDE_APPROVAL_OPTIONS[0];

  const handleSelectSideModel = async (mId: string) => {
    setSideModel(mId);
    if (sessionRef.current) {
      await window.stark
        .setConfigOption({
          sessionId: sessionRef.current,
          configId: "model",
          value: { value: mId },
        })
        .catch(() => {});
    }
  };

  const handleSelectSideEffort = async (effValue: string) => {
    setSideEffort(effValue);
    if (sessionRef.current) {
      await window.stark
        .setConfigOption({
          sessionId: sessionRef.current,
          configId: "reasoning_effort",
          value: { value: effValue },
        })
        .catch(() => {});
    }
  };

  return (
    <div className="side-chat-pane">
      {/* Message Area or Centered Codex Empty State (Screenshot 6) */}
      <div className="side-chat-stream">
        {messages.length === 0 ? (
          <div className="side-chat-empty">
            <MessageCirclePlus size={30} strokeWidth={1.65} style={{ color: "var(--text-secondary)" }} />
            <div className="side-chat-empty-title">{t("侧边聊天")}</div>
            <div className="side-chat-empty-sub">{t("这里继续提问，不会打断主聊天")}</div>
          </div>
        ) : (
          <div className="side-chat-messages">
            {messages.map((msg) => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="msg-user-wrap">
                    <div className="user-msg-stack" style={{ maxWidth: "88%" }}>
                      {msg.quotes && msg.quotes.length > 0 && (
                        <QuoteDetailTrigger quote={msg.quotes[0]} index={1}>
                          <div className="sent-quote-card">
                            <div className="sent-quote-text">
                              <MessageSquareText size={13} style={{ flexShrink: 0, color: "var(--text-muted)" }} />
                              <span>“{msg.quotes[0].quoteText}”</span>
                            </div>
                          </div>
                        </QuoteDetailTrigger>
                      )}
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="user-file-attachments">
                          {msg.attachments.map((filePath) => {
                            const name = filePath.split(/[\\/]/).filter(Boolean).pop() || filePath;
                            const dot = name.lastIndexOf(".");
                            const ext = dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase().slice(0, 6) : "";
                            return (
                              <button
                                key={filePath}
                                type="button"
                                className="user-file-chip"
                                title={filePath}
                                onClick={() => {
                                  window.stark.copyText(filePath).catch(() => {});
                                }}
                              >
                                <span className="user-file-chip-icon">
                                  <Paperclip size={13} />
                                </span>
                                <span className="user-file-chip-name">{name}</span>
                                {ext && <span className="user-file-chip-ext">{ext}</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {msg.text && <div className="msg-user-bubble">{msg.text}</div>}
                    </div>
                  </div>
                );
              }
              const hasTrace = Boolean(msg.thought || (msg.toolCalls && msg.toolCalls.length > 0));
              const traceOpen = Boolean(expandedTrace[msg.id]);
              return (
                <div key={msg.id} className="msg-assistant">
                  {hasTrace && (
                    <button
                      className="turn-duration-btn"
                      onClick={() =>
                        setExpandedTrace((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                      }
                    >
                      {msg.streaming ? (
                        <>
                          <Loader2 size={12} className="spin" style={{ color: "var(--accent-blue)" }} />
                          <span>{t("思考与执行中...")}</span>
                        </>
                      ) : (
                        <span>
                          {!msg.durationMs || msg.durationMs < 1000
                            ? t("用时 < 1秒")
                            : t("用时 {s}秒", { s: Math.floor(msg.durationMs / 1000) })}
                        </span>
                      )}
                      {traceOpen ? <ChevronDown size={12.5} /> : <ChevronRight size={12.5} />}
                    </button>
                  )}
                  {traceOpen && msg.thought && (
                    <div className="trace-narrative">
                      <div className="trace-thought-para">{msg.thought}</div>
                    </div>
                  )}
                  {msg.text ? (
                    <CodexMarkdown markdown={msg.text} style={{ fontSize: 13.5 }} />
                  ) : msg.streaming ? (
                    <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>...</div>
                  ) : null}
                  {msg.error && (
                    <div
                      style={{
                        padding: "8px 10px",
                        borderRadius: 9,
                        background: "var(--danger-bg)",
                        color: "var(--danger-fg)",
                        fontSize: 12,
                      }}
                    >
                      {msg.error}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Embedded Codex Side Chat Composer (Screenshot 6 bottom-right) */}
      <div className="side-chat-composer-wrap">
        {notice && <div role="alert" style={{ fontSize: 12, color: "var(--danger-fg)" }}>{notice}</div>}
        <div className="side-chat-composer-box">
          {(pendingQuote || attachments.length > 0) && (
            <div className="side-chat-quote-strip">
              {pendingQuote && (
                <QuoteDetailTrigger
                  quote={{
                    id: "side-pending",
                    messageId: "main",
                    quoteText: pendingQuote,
                    comment: "",
                    createdAt: 0,
                  }}
                  index={1}
                >
                  <div className="side-chat-quote-pill">
                    <MessageSquareText size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                    <span className="side-chat-quote-pill-text">{pendingQuote}</span>
                    <button
                      type="button"
                      className="side-chat-quote-dismiss"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingQuote("");
                      }}
                      title="移除引用"
                    >
                      <X size={11.5} />
                    </button>
                  </div>
                </QuoteDetailTrigger>
              )}
              {attachments.map((att) => (
                <span key={att} className="composer-chip">
                  <Paperclip size={11} />
                  <span>{baseName(att)}</span>
                  <button
                    type="button"
                    style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0, display: "flex" }}
                    onClick={() => setAttachments((prev) => prev.filter((x) => x !== att))}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            ref={textareaRef}
            className="side-chat-textarea"
            placeholder={t("和 S.T.A.R.K. 一起工作")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={() => { composing.current = false; }}
            onBlur={() => { composing.current = false; }}
            onKeyDown={(e) => {
              if (composing.current || e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (e.keyCode !== 229 && !e.repeat) void handleSend();
              } else if (desktopModifier(e.nativeEvent) && !e.shiftKey && e.key.toLowerCase() === "u") {
                e.preventDefault();
                if (!e.repeat) void pickFiles();
              }
            }}
          />

          <div className="side-chat-composer-footer">
            <div style={{ display: "flex", alignItems: "center", gap: 6, position: "relative" }} ref={approvalMenuRef}>
              <button
                type="button"
                className="composer-plus-btn"
                onClick={pickFiles}
                title={t("添加文件") + " (" + shortcut("⌘U") + ")"}
              >
                <Plus size={15} />
              </button>

              <button
                type="button"
                className={`access-pill-btn ${sideApproval === "full" ? "full" : ""} ${
                  approvalMenuOpen ? "open" : ""
                }`}
                style={{ fontSize: 12 }}
                onClick={() => setApprovalMenuOpen((v) => !v)}
                title={t("默认操作审批策略")}
              >
                {t(activeApprovalObj.shortLabel)}
              </button>

              {approvalMenuOpen && (
                <div className="popover-menu above" style={{ left: 0, width: 300, padding: "10px 8px" }}>
                  <div style={{ padding: "2px 10px 8px", fontSize: 12.5, color: "var(--text-muted)" }}>
                    {t("应如何批准 S.T.A.R.K. 操作?")}
                  </div>
                  {SIDE_APPROVAL_OPTIONS.map((opt) => {
                    const selected = opt.id === sideApproval;
                    const isFull = opt.id === "full";
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className="menu-item"
                        style={{
                          alignItems: "center",
                          padding: "8px 10px",
                          color: isFull ? "var(--access-full-fg)" : "var(--text-primary)",
                        }}
                        onClick={() => {
                          setSideApproval(opt.id);
                          setApprovalMenuOpen(false);
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{t(opt.title)}</div>
                          <div
                            style={{
                              fontSize: 11.5,
                              color: isFull ? "var(--access-full-fg)" : "var(--text-secondary)",
                              opacity: 0.85,
                            }}
                          >
                            {t(opt.desc)}
                          </div>
                        </div>
                        {selected && <Check size={14} style={{ flexShrink: 0 }} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <PowerSlider
                models={models}
                selectedModel={sideModel || selectedModel}
                onSelectModel={handleSelectSideModel}
                reasoningEffort={sideEffort}
                onSelectReasoning={(effValue) => handleSelectSideEffort(effValue)}
                subagentBoost={sideBoost}
                onToggleSubagentBoost={setSideBoost}
                disabled={isRunning}
              />

              <button
                type="button"
                className={`icon-btn ${listening ? "active" : ""}`}
                style={{ width: 26, height: 26 }}
                onClick={toggleVoice}
                title={t("语音输入")}
              >
                <Mic size={14} />
              </button>
              {isRunning ? (
                <button
                  type="button"
                  className="send-circle-btn stop"
                  style={{ width: 28, height: 28 }}
                  disabled={stopping}
                  onClick={e => { if (e.detail < 2) void stop(); }}
                  title={stopping ? t("正在停止…") : t("停止生成")}
                >
                  <Square size={10} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="button"
                  className="send-circle-btn"
                  style={{ width: 28, height: 28 }}
                  disabled={!input.trim() && !pendingQuote.trim() && attachments.length === 0}
                  onClick={handleSend}
                  title={t("发送 (Enter)")}
                >
                  <ArrowUp size={14} strokeWidth={2.3} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
