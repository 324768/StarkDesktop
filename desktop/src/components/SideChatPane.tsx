import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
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
import { ThinkingStatus } from "./ThinkingStatus";
import { UserMessageBody } from "./UserMessageBody";
import { beforeMessage, rewindRequest } from "../utils/messageRevision";
import { effortCatalog } from "./effort/levels";
import { applySelection, pendingSelection, rememberSelection, selectionFor } from "./effort/session";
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
  const draftRef = useRef({ input, pendingQuote, attachments });
  draftRef.current = { input, pendingQuote, attachments };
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
  const [requestedModel, setSideModel] = useState(savedRecord?.modelId || selectedModel);
  const [requestedEffort, setSideEffort] = useState(savedRecord?.reasoningEffort ?? reasoningEffort);
  const [selectionError, setSelectionError] = useState("");
  const model = models.find((m) => m.modelId === (requestedModel || selectedModel)) ?? models[0];
  const sideModel = model?.modelId || requestedModel || selectedModel;
  const sideEffort = effortCatalog(model, requestedEffort, true).selected?.id ?? "";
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
      : "侧边聊天";
    onSyncRef.current({
      id: sideChatId,
      parentThreadKey,
      sessionId: sid,
      title: derivedTitle,
      messages: nextMessages.map((m) => ({ ...m, streaming: false })),
      updatedAt: Date.now(),
      modelId: mId || sideModel || selectedModel,
      reasoningEffort: eff ?? sideEffort,
    });
  };

  useEffect(() => {
    if (!requestedModel && selectedModel) setSideModel(selectedModel);
  }, [selectedModel, requestedModel]);

  const restoreSelection = (sid: string) => {
    const confirmed = selectionFor(sid);
    if (!confirmed || sessionRef.current !== sid || pendingSelection(sid)) return;
    setSideModel(confirmed.modelId);
    setSideEffort(confirmed.effort);
    persistSnapshot(messages, sid, confirmed.modelId, confirmed.effort);
  };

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
      if (!["agent_message_chunk", "agent_thought_chunk", "tool_call", "tool_call_update"].includes(kind)) return;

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

  const handleSend = async (original?: ChatMessage, editedText?: string) => {
    const undo = original && editedText === undefined;
    const raw = (original ? editedText ?? "" : input).trim();
    const quote = (original ? original.quotes?.[0]?.quoteText ?? "" : pendingQuote).trim();
    const files = original ? original.attachments ?? [] : attachments;
    if (turnRef.current || isRunning || (!undo && !raw && !quote && !files.length)) return;
    const turn = { submitted: false, stopped: false, cancelling: false };
    turnRef.current = turn;
    setNotice("");

    const promptParts: string[] = [];
    if (quote) {
      promptParts.push(`引用自当前主聊天的片段：\n> ${quote.replace(/\n/g, "\n> ")}`);
    }
    if (files.length > 0) {
      promptParts.push(`附加文件：\n${files.map((p) => `- ${p}`).join("\n")}`);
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
      quotes: original ? original.quotes : quote
        ? [{ id: uid("sq"), messageId: "main", quoteText: quote, comment: "", createdAt: Date.now() }]
        : undefined,
      attachments: files.length ? [...files] : undefined,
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

    setSelectionError("");
    setIsRunning(true);

    const startedAt = Date.now();
    try {
      let sid = sessionRef.current;
      if (original && !sid) throw new Error(t("无法撤回这条消息，请重新打开对话后重试。"));
      if (sid) await pendingSelection(sid);

      // If resuming a persisted side-chat session after tab close/app restart, ensure backend loaded it
      if (sid && !sessionLoadedInBackendRef.current && !turn.stopped) {
        try {
          const loaded = await window.stark.loadSession({ sessionId: sid, cwd: activeCwd });
          rememberSelection(sid, loaded?.configOptions, { modelId: loaded?.models?.currentModelId });
        } catch (error) {
          if (original) throw error;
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
        setSideSessionId(sid);
        // Immediately register this sessionId so it is excluded from the left sidebar
        if (sid) {
          onRegisterRef.current?.(sid);
          rememberSelection(sid, created.configOptions, { modelId: created.models?.currentModelId });
        }
      }

      if (turn.stopped) throw new Error(t("已停止生成"));
      if (!sid) throw new Error(t("引擎未返回会话 ID"));
      const current = selectionFor(sid);
      const changeModel = current?.modelId !== sideModel;
      if (!undo && (changeModel || current?.effort !== sideEffort)) {
        await applySelection(sid, changeModel ? sideModel : null, sideEffort);
      }
      sessionLoadedInBackendRef.current = true;
      if (turn.stopped) throw new Error(t("已停止生成"));

      // Wait for the conversation rewind before changing the saved side-chat snapshot.
      const history = original ? beforeMessage(messages, original.id) : messages;
      if (original) {
        const result = await window.stark.rewindSession(rewindRequest(sid, messages, original));
        if (!result.ok) throw new Error(result.error || t("无法撤回这条消息，请重新打开对话后重试。"));
        // A stop during rewind cannot undo the rewind, but must block the replacement prompt.
        if (undo || turn.stopped) {
          setMessages(history);
          persistSnapshot(history, sid);
          const draft = draftRef.current;
          if (!draft.input && !draft.pendingQuote && !draft.attachments.length) {
            setInput(editedText ?? original.text);
            setPendingQuote(quote);
            setAttachments(files);
            textareaRef.current?.focus();
          }
          return;
        }
      } else {
        setInput((value) => value === input ? "" : value);
        setPendingQuote((value) => value === pendingQuote ? "" : value);
        setAttachments((currentFiles) => currentFiles.filter((file) => !files.includes(file)));
      }
      turn.submitted = true;
      setMessages([...history, userBubble, draftAssist]);
      persistSnapshot([...history, userBubble], sid);
      await window.stark.sendPrompt({ sessionId: sid, text: fullPrompt });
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
      if (!turn.submitted) {
        if (original) throw err;
        if (turn.stopped) return;
        if (sessionRef.current) restoreSelection(sessionRef.current);
        setSelectionError(t("侧边聊天未能发送，请检查模型设置后重试。"));
        return;
      }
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

  const selectSide = async (mId: string, effort: string) => {
    setSelectionError("");
    setSideModel(mId);
    setSideEffort(effort);
    const sid = sessionRef.current;
    if (!sid) {
      persistSnapshot(messages, null, mId, effort);
      return;
    }
    const confirmed = selectionFor(sid) ?? rememberSelection(sid, [], { modelId: sideModel, effort: sideEffort });
    try {
      await applySelection(sid, mId === sideModel && mId === confirmed.modelId ? null : mId, effort);
    } catch {
      if (sessionRef.current === sid && !pendingSelection(sid)) setSelectionError(t("模型或推理强度设置失败，请重新选择。"));
    }
    restoreSelection(sid);
  };

  let remainingTurns = messages.filter((m) => m.role === "user").length;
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
                remainingTurns -= 1;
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
                      <UserMessageBody
                        message={msg}
                        isRunning={isRunning}
                        laterTurns={remainingTurns}
                        onRevise={handleSend}
                      />
                    </div>
                  </div>
                );
              }
              const hasTrace = Boolean(msg.thought || (msg.toolCalls && msg.toolCalls.length > 0));
              const traceOpen = Boolean(expandedTrace[msg.id]);
              const toggleTrace = () => setExpandedTrace((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }));
              const thinking = msg.streaming && !msg.error && (
                !msg.text.trim() || msg.toolCalls?.some((tc) => tc.status === "in_progress" || tc.status === "pending")
              );
              return (
                <div key={msg.id} className="msg-assistant">
                  {hasTrace && !msg.streaming && (
                    <button type="button" className="turn-duration-btn" onClick={toggleTrace} aria-expanded={traceOpen}>
                      <span>
                        {!msg.durationMs || msg.durationMs < 1000
                          ? t("用时 < 1秒")
                          : t("用时 {s}秒", { s: Math.floor(msg.durationMs / 1000) })}
                      </span>
                      {traceOpen ? <ChevronDown size={12.5} /> : <ChevronRight size={12.5} />}
                    </button>
                  )}
                  {traceOpen && msg.thought && (!msg.streaming || thinking) && (
                    <div className="trace-narrative">
                      <div className="trace-thought-para">{msg.thought}</div>
                    </div>
                  )}
                  {msg.text && <CodexMarkdown markdown={msg.text} style={{ fontSize: 13.5 }} />}
                  {thinking && <ThinkingStatus expanded={traceOpen} onToggle={msg.thought ? toggleTrace : undefined} />}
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
        {selectionError && (
          <div role="alert" style={{ color: "var(--danger-fg)", fontSize: 12, padding: "4px 8px" }}>
            {selectionError}
          </div>
        )}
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
                sessionKey={sideChatId}
                models={models}
                selectedModel={sideModel}
                onSelectModel={selectSide}
                reasoningEffort={sideEffort}
                onSelectReasoning={(effValue) => selectSide(sideModel, effValue)}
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
                  onClick={() => handleSend()}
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
