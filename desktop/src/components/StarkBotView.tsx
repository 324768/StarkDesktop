import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  AtSign,
  Check,
  Copy,
  ChevronDown,
  ChevronRight,
  Crown,
  Folder,
  Info,
  Loader2,
  Lock,
  Pencil,
  Scissors,
  Search,
  Square,
  Target,
  Trash2,
  X,
} from "lucide-react";
import type {
  ApprovalMode,
  BackendStatus,
  BotChatMessage,
  BotCharacterId,
  BotDelegation,
  BotGroup,
  BotInkId,
  BotProfile,
  BotTeamState,
  ChiefProgress,
  ModelOption,
  ToolCallItem,
} from "../types";
import {
  BOT_CHARACTERS,
  BOT_INKS,
  BotAvatar,
  CodexSidebarToggleIcon,
  GroupAvatarCollage,
  resolveBotInk,
} from "./BotCharacter";
import { CodexMarkdown } from "./CodexMarkdown";
import { ConversationTimeline } from "./ConversationTimeline";
import { stripMarkdownForNotification } from "../notifications/notificationUtils";
import { useI18n } from "../i18n";
import { parseBotMentions, wantsChiefReview } from "../botMentions.mjs";
import { botPromptOptions } from "../botSuggestions";
import { shortcut } from "../desktopShortcuts";
import { BotComposerInput } from "./BotComposerInput";

const DEEPSEEK_BOT_ID = "deepseek-bot";
const DEEPSEEK_LABEL = "DeepSeek · 自动选择";
const DEEPSEEK_FLASH = { modelId: "deepseek-flash", name: "DeepSeek · deepseek-flash" };
const usesDeepSeek = (bot: BotProfile) =>
  bot.id === DEEPSEEK_BOT_ID || bot.modelId === DEEPSEEK_FLASH.modelId;
const CHIEF_ID = "chief";
const ASSIGNMENT_STATUS: Record<BotDelegation["status"], string> = {
  pending: "等待执行", running: "执行中", done: "已完成", failed: "失败", cancelled: "已停止",
};

function uid(prefix = "m"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// Adapted from DS-Bot's new-part-syntax.js (Apache-2.0)
const NEW_PART_ALIASES = ["new-part", "换段", "新的一段", "换到新的一段"];
function parseNewPartCommand(text: string): { isNewPart: boolean; args: string } {
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return { isNewPart: false, args: "" };
  const gap = trimmed.search(/\s/);
  const token = (gap === -1 ? trimmed.slice(1) : trimmed.slice(1, gap)).toLowerCase();
  if (!NEW_PART_ALIASES.includes(token)) return { isNewPart: false, args: "" };
  return { isNewPart: true, args: gap === -1 ? "" : trimmed.slice(gap + 1).trim() };
}

export interface ChatDraft {
  text: string;
  editing?: { id: string; previous: string };
}

function forgetDraft(drafts: Record<string, ChatDraft>, key: string) {
  if (!drafts[key]) return drafts;
  const next = { ...drafts };
  delete next[key];
  return next;
}

interface BotStarterTemplate {
  label: string;
  name: string;
  role: string;
  character: BotCharacterId;
  color: BotInkId;
  instructions: string;
  isPrivate?: boolean;
}

const BOT_TEMPLATES: BotStarterTemplate[] = [
  {
    label: "程序员 Coder",
    name: "Coder",
    role: "全栈开发工程师",
    character: "cube",
    color: "sky",
    instructions: "你是团队的编程专家，负责代码编写、重构、调试与测试验证，修改代码时保持简洁精准。",
  },
  {
    label: "审查员 Reviewer",
    name: "Reviewer",
    role: "代码与架构审查",
    character: "prism",
    color: "violet",
    instructions: "你是严谨的代码与架构审查专家，重点发现边界缺陷、安全隐患、性能瓶颈与过度设计。",
  },
  {
    label: "写手 Writer",
    name: "Writer",
    role: "技术文档与内容写作",
    character: "spark",
    color: "tangerine",
    instructions: "你是清晰精炼的写作专家，擅长文档整理、产品方案、对外说明与总结汇报。",
  },
  {
    label: "研究员 Researcher",
    name: "Researcher",
    role: "资料检索与技术调研",
    character: "orbit",
    color: "aurora",
    instructions: "你是深度技术调研员，擅长梳理复杂系统、对比技术选型并给出带依据的结论。",
  },
  {
    label: "隐私助理 Private",
    name: "Vault",
    role: "隐私隔离 F.R.I.D.A.Y",
    character: "star",
    color: "rose",
    isPrivate: true,
    instructions: "你是用户的私密个人助理。严格遵守隔离原则，仅在指定私密工作目录处理敏感内容。",
  },
];

interface StarkBotViewProps {
  draftCache?: React.MutableRefObject<Record<string, ChatDraft>>;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  team: BotTeamState;
  onTeamChange: React.Dispatch<React.SetStateAction<BotTeamState>>;
  selected: { scope: "bot" | "group"; id: string };
  onSelectTarget: (target: { scope: "bot" | "group"; id: string }) => void;
  runningByKey: Record<string, boolean>;
  onRunningChange: (updater: (prev: Record<string, boolean>) => Record<string, boolean>) => void;
  modalRequest: "none" | "new-bot" | "new-group" | "team-memory";
  onClearModalRequest: () => void;
  models: ModelOption[];
  defaultModelId: string;
  activeProject: string;
  backendStatus: BackendStatus | null;
  onShowToast: (msg: string) => void;
}

const DelegationDetails = ({ tasks, streaming, direct }: { tasks: BotDelegation[]; streaming: boolean; direct: boolean }) => {
  const completed = tasks.filter((task) => task.status === "done").length;
  const failed = tasks.filter((task) => task.status === "failed").length;
  const cancelled = tasks.filter((task) => task.status === "cancelled").length;
  return (
    <details className="sbot-delegation" open={streaming}>
      <summary>
        分派明细 · 已完成 {completed}/{tasks.length}
        {failed > 0 && <span className="sbot-task-error"> · 失败 {failed}</span>}
        {cancelled > 0 && <span> · 已停止 {cancelled}</span>}
      </summary>
      <ol>
        {tasks.map((task, index) => (
          <li key={`${task.botId}-${index}`}>
            <div className="sbot-task-heading">
              <strong>{task.name}</strong>
              <span className={`sbot-task-${task.status}`}>{ASSIGNMENT_STATUS[task.status]}</span>
            </div>
            <div>{task.task}</div>
            {task.error && <div className="sbot-task-error">{task.error}</div>}
            {task.result && !direct && (
              <details>
                <summary>查看 {task.name} 的结果</summary>
                <div className="sbot-task-result">{task.result}</div>
              </details>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
};

const BotMessageBubble = React.memo(function BotMessageBubble({ msg, onRetry, onCopy }: {
  msg: BotChatMessage; onRetry?: () => void; onCopy: (msg: BotChatMessage) => void;
}) {
  const [traceOpen, setTraceOpen] = useState(Boolean(msg.streaming));
  const hasTrace = Boolean(msg.thought || (msg.toolCalls && msg.toolCalls.length > 0));
  const timeStr = new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const direct = msg.delegation?.length === 1 && msg.botId === msg.delegation[0].botId;

  return (
    <div className="sbot-bot-turn">
      <BotAvatar
        character={msg.botCharacter || "cloud"}
        color={msg.botColor || "deepseek"}
        size={32}
        running={msg.streaming}
      />
      <div className="sbot-bot-body">
        <div className="sbot-bot-sender">
          <span className="sbot-bot-name" style={{ color: resolveBotInk(msg.botColor) }}>
            {msg.botName || "F.R.I.D.A.Y"}
          </span>
          {direct && <span className="sbot-assigned-by">由 Chief 分派</span>}
          <span className="sbot-bot-time">{timeStr}</span>
          {msg.durationMs && !msg.streaming && (
            <span className="sbot-bot-time">
              · {msg.durationMs < 1000 ? "< 1s" : `${Math.round(msg.durationMs / 1000)}s`}
            </span>
          )}
        </div>

        {hasTrace && (
          <button
            type="button"
            className="turn-duration-btn"
            style={{ marginLeft: 0, padding: "2px 0" }}
            onClick={() => setTraceOpen((v) => !v)}
          >
            {msg.streaming ? (
              <Loader2 size={12} className="spin" style={{ color: "var(--accent-blue)" }} />
            ) : null}
            <span>
              {msg.streaming
                ? "思考与执行中..."
                : `思考与工具过程${msg.toolCalls?.length ? ` (${msg.toolCalls.length})` : ""}`}
            </span>
            {traceOpen ? <ChevronDown size={12.5} /> : <ChevronRight size={12.5} />}
          </button>
        )}

        {traceOpen && hasTrace && (
          <div
            style={{
              padding: "8px 11px",
              borderRadius: 10,
              background: "var(--bg-surface)",
              fontSize: 12.5,
              color: "var(--text-secondary)",
              whiteSpace: "pre-wrap",
              lineHeight: 1.55,
            }}
          >
            {msg.thought && <div>{msg.thought}</div>}
            {(msg.toolCalls || []).map((tc) => (
              <div
                key={tc.toolCallId}
                style={{
                  fontFamily: '"SF Mono", ui-monospace, monospace',
                  fontSize: 11.5,
                  marginTop: 4,
                  color: "var(--text-muted)",
                }}
              >
                • {tc.title || tc.kind} [{tc.status}]
              </div>
            ))}
          </div>
        )}

        {msg.streaming && (msg.progress || !msg.text) && (
          <div className="sbot-task-progress" role="status">
            <Loader2 size={13} className="spin" />
            {msg.progress || "正在生成回复…"}
          </div>
        )}
        {msg.text && <CodexMarkdown markdown={msg.text} />}

        {msg.error && (
          <div
            style={{
              padding: "8px 11px",
              borderRadius: 9,
              background: "var(--danger-bg)",
              color: "var(--danger-fg)",
              fontSize: 12.5,
            }}
          >
            {msg.error}
            {onRetry && (
              <div>
                <button type="button" className="sbot-chip-btn" onClick={onRetry}>
                  交给 Chief 重试
                </button>
              </div>
            )}
          </div>
        )}
        {!!msg.delegation?.length && (
          <DelegationDetails tasks={msg.delegation} streaming={!!msg.streaming} direct={direct} />
        )}
        {(msg.text || msg.error) && (
          <button type="button" className="sbot-action sbot-copy-bot" aria-label="复制回复" title="复制回复" onClick={() => onCopy(msg)}>
            <Copy size={14} />
          </button>
        )}
      </div>
    </div>
  );
});

export const StarkBotView: React.FC<StarkBotViewProps> = ({
  draftCache,
  sidebarCollapsed,
  onExpandSidebar,
  team,
  onTeamChange,
  selected,
  onSelectTarget,
  runningByKey,
  onRunningChange,
  modalRequest,
  onClearModalRequest,
  models,
  defaultModelId,
  activeProject,
  backendStatus,
  onShowToast,
}) => {
  const { t } = useI18n();
  const [ledgerByKey, setLedgerByKey] = useState<Record<string, BotChatMessage[]>>({});
  const [drafts, setDrafts] = useState<Record<string, ChatDraft>>(() => draftCache?.current ?? {});
  useLayoutEffect(() => {
    if (draftCache) draftCache.current = drafts;
  }, [draftCache, drafts]);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(() => window.innerWidth > 800);

  // Memory states
  const [ownMemory, setOwnMemory] = useState("");
  const [teamMemory, setTeamMemory] = useState("");
  const [memoryTab, setMemoryTab] = useState<"own" | "team">("own");
  const [teamMemoryModalOpen, setTeamMemoryModalOpen] = useState(false);

  // Create Bot / Group Modals
  const [newBotModal, setNewBotModal] = useState(false);
  const [creatingBot, setCreatingBot] = useState(false);
  const creatingBotRef = useRef(false);
  const [nbName, setNbName] = useState("");
  const [nbRole, setNbRole] = useState("");
  const [nbChar, setNbChar] = useState<BotCharacterId>("star");
  const [nbColor, setNbColor] = useState<BotInkId>("sky");
  const [nbModel, setNbModel] = useState("");
  const [nbPrivate, setNbPrivate] = useState(false);
  const [nbInstructions, setNbInstructions] = useState("");

  const [newGroupModalOpen, setNewGroupModalOpen] = useState(false);
  const [ngName, setNgName] = useState("");
  const [ngDesc, setNgDesc] = useState("");
  const [ngMembers, setNgMembers] = useState<string[]>([]);
  const [ngAdmin, setNgAdmin] = useState("chief");
  const [newTodoText, setNewTodoText] = useState("");

  // Track active ACP session -> live streaming message slot
  const activeRunMapRef = useRef<Record<string, { chatKey: string; message: BotChatMessage }>>({});
  const chiefRuns = useRef(new Map<string, string>());
  const chiefRequests = useRef(new Set<string>());
  const finishedChiefMessages = useRef(new Set<string>());
  const submitting = useRef(new Set<string>());
  const stoppedChats = useRef(new Set<string>());
  const followBottom = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const setTeam = onTeamChange;
  const setSelected = onSelectTarget;
  const setRunningByKey = onRunningChange;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const chatKey = `${selected.scope}:${selected.id}`;
  const draft = drafts[chatKey];
  const composerText = draft?.text || "";
  const setComposerText = (text: string) =>
    setDrafts((prev) => text || prev[chatKey]?.editing
      ? { ...prev, [chatKey]: { ...prev[chatKey], text } } : forgetDraft(prev, chatKey));
  const pendingCaret = useRef<number | null>(null);
  const focusComposer = (position: number) => { pendingCaret.current = position; };
  React.useLayoutEffect(() => {
    const position = pendingCaret.current;
    if (position === null) return;
    pendingCaret.current = null;
    textareaRef.current?.focus({ preventScroll: true });
    textareaRef.current?.setSelectionRange(position, position);
  });
  const editMessage = (msg: BotChatMessage) => {
    setDrafts((prev) => ({
      ...prev,
      [chatKey]: { text: msg.text, editing: { id: msg.id, previous: prev[chatKey]?.text || "" } },
    }));
    focusComposer(msg.text.length);
  };
  const replaceDraft = (expected: ChatDraft | undefined, next: ChatDraft | undefined) => {
    const update = (prev: Record<string, ChatDraft>) => {
      if (prev[chatKey] !== expected) return prev;
      return next ? { ...prev, [chatKey]: next } : forgetDraft(prev, chatKey);
    };
    // A pending ledger write can finish after switching away from this page.
    if (draftCache) draftCache.current = update(draftCache.current);
    setDrafts(update);
  };
  const finishDraft = () => {
    const next = draft?.editing?.previous ? { text: draft.editing.previous } : undefined;
    replaceDraft(draft, next);
    return next;
  };
  const copyMessage = useCallback(async (msg: BotChatMessage) => {
    const copied = await window.stark.copyText(msg.text || msg.error || "").catch(() => null);
    onShowToast(copied?.ok ? "已复制" : "复制失败，请重试。");
  }, [onShowToast]);
  const activeBot = selected.scope === "bot" ? team.bots.find((b) => b.id === selected.id) || null : null;
  const activeGroup =
    selected.scope === "group" ? team.groups.find((g) => g.id === selected.id) || null : null;
  const deepSeekMember = team.bots.find((b) => b.id === DEEPSEEK_BOT_ID && !b.isPrivate);
  const botModels = models.some((m) => m.modelId === DEEPSEEK_FLASH.modelId) ? models : [...models, DEEPSEEK_FLASH];
  const nonPrivateBots = team.bots.filter((b) => !b.isPrivate);
  const groupMembers = activeGroup ? nonPrivateBots.filter((b) => activeGroup.memberIds.includes(b.id)) : [];
  const roster = activeGroup ? groupMembers : activeBot?.id === CHIEF_ID ? nonPrivateBots : [];
  const chief = roster.find((b) => b.id === CHIEF_ID);
  const workers = roster.filter((b) => b.id !== CHIEF_ID);
  const mentionMembers = activeGroup ? groupMembers : workers;
  const hasChief = !!chief && (activeBot?.id === CHIEF_ID || !!activeGroup);
  const autoDelegate = hasChief && (activeBot || activeGroup)?.autoDelegate !== false;
  const chiefIsDefault = activeBot?.id === CHIEF_ID || activeGroup?.adminBotId === CHIEF_ID;
  const resolveTargets = (text: string) => {
    if (!activeGroup && activeBot?.id !== CHIEF_ID) {
      return { targets: [], sendToChief: false, error: undefined };
    }
    const parsed = parseBotMentions(text, mentionMembers);
    const explicit = parsed.all || parsed.targets.length > 0;
    const admin = groupMembers.find((m) => m.id === activeGroup?.adminBotId) || groupMembers[0];
    const targets = !explicit && admin ? [admin] : parsed.targets;
    const sendToChief = activeBot?.id === CHIEF_ID
      ? autoDelegate || explicit
      : autoDelegate && !parsed.all && ((targets.length === 1 && targets[0].id === CHIEF_ID) ||
          (explicit && wantsChiefReview(text)));
    const error = parsed.error || (explicit && !parsed.cleanText.trim() ? "请在点名后输入任务内容。" : undefined);
    return { targets, sendToChief, error };
  };
  const { targets, sendToChief, error: mentionError } = resolveTargets(composerText);
  const chiefHint = !autoDelegate ? `${chief?.name} 直接回复，也可以输入 @ 点名成员。`
    : chiefIsDefault
      ? `单人任务由成员直接回复，多人协作由 ${chief?.name} 汇总。输入 @ 可以点名。`
      : `单独 @${chief?.name}，让它在群内招募成员、分派任务并汇总结果。`;
  const canSend = sendToChief || backendStatus?.running || (activeBot && usesDeepSeek(activeBot)) ||
    groupMembers.some(usesDeepSeek);

  const toggleDelegation = async () => {
    if (!hasChief || runningByKey[chatKey]) return;
    const patch = { id: selected.id, autoDelegate: !autoDelegate };
    try {
      if (activeGroup) {
        await window.stark.botSaveGroup(patch);
        setTeam((current) => ({
          ...current,
          groups: current.groups.map((g) => g.id === patch.id ? { ...g, ...patch } : g),
        }));
      } else {
        await window.stark.botSaveBot(patch);
        setTeam((current) => ({
          ...current,
          bots: current.bots.map((b) => b.id === patch.id ? { ...b, ...patch } : b),
        }));
      }
    } catch {
      onShowToast("无法保存自动分派设置，请重试。");
    }
  };

  // Main owns the run. Its broadcasts, recovery snapshot and invocation result
  // all identify the same Chief reply, even after leaving and re-entering the team.
  const receiveChief = useCallback(({ scope, id, message }: ChiefProgress) => {
    if (finishedChiefMessages.current.has(message.id)) return;
    const key = `${scope}:${id}`;
    const wasRunning = chiefRuns.current.has(key);
    if (message.streaming) {
      chiefRuns.current.set(key, message.id);
    } else {
      finishedChiefMessages.current.add(message.id);
      if (chiefRuns.current.get(key) === message.id) chiefRuns.current.delete(key);
    }
    const running = chiefRuns.current.has(key);
    if (wasRunning !== running) setRunningByKey((prev) => ({ ...prev, [key]: running }));
    setLedgerByKey((prev) => {
      const list = [...(prev[key] || [])];
      const index = list.findIndex((item) => item.id === message.id);
      if (message.discarded) return { ...prev, [key]: list.filter(item => item.id !== message.id) };
      if (index < 0) list.push(message);
      else list[index] = message;
      return { ...prev, [key]: list };
    });
  }, [setRunningByKey]);

  useEffect(() => {
    let alive = true;
    const unsubscribe = window.stark.onChiefProgress(receiveChief);
    window.stark.botChiefRuns().then((runs) => {
      if (!alive) return;
      for (const run of runs) {
        if (!chiefRuns.current.has(`${run.scope}:${run.id}`)) receiveChief(run);
      }
    }).catch(() => { if (alive) onShowToast("无法读取正在分派的任务。"); });
    return () => { alive = false; unsubscribe(); };
  }, [receiveChief]);

  const applyBotTemplate = useCallback((tpl?: BotStarterTemplate) => {
    setNbName(tpl?.name || "");
    setNbRole(tpl?.role || "");
    setNbChar(tpl?.character || "star");
    setNbColor(tpl?.color || "sky");
    setNbPrivate(!!tpl?.isPrivate);
    setNbInstructions(tpl?.instructions || "");
  }, []);

  const closeNewBot = () => {
    if (!creatingBotRef.current) setNewBotModal(false);
  };

  useEffect(() => {
    if (modalRequest === "new-bot") {
      applyBotTemplate();
      setNbModel(team.bots.find(b => b.id === CHIEF_ID)?.modelId === DEEPSEEK_FLASH.modelId
        ? DEEPSEEK_FLASH.modelId : "");
      setNewBotModal(true);
      onClearModalRequest();
    } else if (modalRequest === "new-group") {
      const nonPriv = team.bots.filter((b) => !b.isPrivate);
      setNgMembers(nonPriv.map((b) => b.id));
      setNgAdmin(nonPriv[0]?.id || "chief");
      setNewGroupModalOpen(true);
      onClearModalRequest();
    } else if (modalRequest === "team-memory") {
      setTeamMemoryModalOpen(true);
      onClearModalRequest();
    }
  }, [modalRequest, team.bots, onClearModalRequest, applyBotTemplate]);

  // Load ledger & memories when selection changes
  useEffect(() => {
    let alive = true;
    const key = `${selected.scope}:${selected.id}`;
    const atLoad = ledgerByKey[key] || [];
    Promise.all([
      window.stark.botGetLedger(selected.scope, selected.id),
      window.stark.botReadMemory(selected.scope, selected.id),
      window.stark.botReadMemory("team", "team"),
    ]).then(([msgs, ownMem, tmMem]) => {
      if (!alive) return;
      setLedgerByKey((prev) => {
        const seen = new Set(msgs.map((m) => m.id));
        const pending = (prev[key] || []).filter((m) => (m.streaming || !atLoad.includes(m)) && !seen.has(m.id));
        return { ...prev, [key]: [...msgs, ...pending] };
      });
      setOwnMemory(ownMem?.content || "");
      setTeamMemory(tmMem?.content || "");
    });
    return () => {
      alive = false;
    };
  }, [selected.scope, selected.id]);

  const updateMessage = useCallback((key: string, message: BotChatMessage) => {
    setLedgerByKey((prev) => ({
      ...prev,
      [key]: (prev[key] || []).map((msg) => msg.id === message.id ? message : msg),
    }));
  }, []);

  // Keep the latest reply synchronously in the slot. React may batch rendering until
  // after sendPrompt has resolved, even when all ACP chunks have already arrived.
  useEffect(() => {
    const unsub = window.stark.onAcpNotification(({ method, params }) => {
      if (method !== "session/update" || !params) return;
      const sid: string = params.sessionId || "";
      const slot = activeRunMapRef.current[sid];
      if (!slot) return;
      const update = params.update;
      if (!update) return;
      const kind = update.sessionUpdate;

      const target = { ...slot.message, toolCalls: [...(slot.message.toolCalls || [])] };
      if (kind === "agent_message_chunk") {
        target.text += update.content?.text || "";
      } else if (kind === "agent_thought_chunk") {
        target.thought = (target.thought || "") + (update.content?.text || "");
      } else if (kind === "tool_call") {
        const tc: ToolCallItem = {
          toolCallId: update.toolCallId || uid("tc"),
          title: update.title || update.kind || "Tool",
          kind: update.kind,
          status: update.status || "in_progress",
          rawInput: update.rawInput,
          rawOutput: update.rawOutput,
        };
        const tIdx = target.toolCalls.findIndex((x) => x.toolCallId === tc.toolCallId);
        if (tIdx >= 0) target.toolCalls[tIdx] = { ...target.toolCalls[tIdx], ...tc };
        else target.toolCalls.push(tc);
      } else if (kind === "tool_call_update") {
        const tIdx = target.toolCalls.findIndex((x) => x.toolCallId === update.toolCallId);
        if (tIdx >= 0) {
          target.toolCalls[tIdx] = {
            ...target.toolCalls[tIdx],
            title: update.title || target.toolCalls[tIdx].title,
            status: update.status || target.toolCalls[tIdx].status,
          };
        }
      } else return;
      slot.message = target;
      updateMessage(slot.chatKey, target);
    });
    return () => unsub();
  }, [updateMessage]);

  const currentMessages = ledgerByKey[chatKey] || [];
  const recallable = useMemo(() => {
    for (let i = currentMessages.length - 1; i >= 0; i--) {
      const message = currentMessages[i];
      if (message.role === "part-divider" && message.partNumber) break;
      if (message.role === "user") return message;
    }
  }, [currentMessages]);
  const { suggestion, alternatives } = botPromptOptions({
    text: composerText, messages: currentMessages, bot: activeBot, group: activeGroup, members: roster,
  });
  const lastReply = currentMessages.at(-1);
  const lastRequest = currentMessages.at(-2);
  const retryTarget = !runningByKey[chatKey] && lastReply?.botId === CHIEF_ID &&
    !lastReply.delegation?.length && !lastReply.staffedBotId && /HTTP 502\b/.test(lastReply.error || "") &&
    lastRequest?.role === "user" ? resolveTargets(lastRequest.text) : undefined;
  const retryRequest = retryTarget?.sendToChief && !retryTarget.error ? lastRequest?.text : undefined;
  const filteredMessages = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q) return currentMessages;
    return currentMessages.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        (m.botName || "").toLowerCase().includes(q)
    );
  }, [currentMessages, chatSearchQuery]);

  useLayoutEffect(() => {
    followBottom.current = true;
  }, [chatKey]);
  useLayoutEffect(() => {
    const el = streamRef.current;
    if (el && followBottom.current && !chatSearchQuery) el.scrollTop = el.scrollHeight;
  }, [currentMessages, chatKey, chatSearchQuery]);

  const buildBotSystemRules = async (bot: BotProfile, group?: BotGroup | null) => {
    const [bMem, tMem, gMem] = await Promise.all([
      group ? Promise.resolve({ content: "" }) : window.stark.botReadMemory("bot", bot.id),
      bot.isPrivate ? Promise.resolve({ content: "" }) : window.stark.botReadMemory("team", "team"),
      group ? window.stark.botReadMemory("group", group.id) : Promise.resolve({ content: "" }),
    ]);

    const parts: string[] = [
      usesDeepSeek(bot)
        ? `你是 Stark 的 F.R.I.D.A.Y 团队成员「${bot.name}」，使用 DeepSeek 模型。你的角色是${bot.role}。`
        : `你是 S.T.A.R.K.（简称 Stark）旗下 F.R.I.D.A.Y 团队中的「${bot.name}」（角色：${bot.role}），由 ${"Shenzhen Doraemon's Pocket Artificial Intelligence Basic Technology Research Co., Ltd."} 研发（公司名请始终使用英文原名，不要翻译成中文）。`,
      bot.instructions ? `【角色指令】\n${bot.instructions}` : "",
      bot.isPrivate
        ? "【隐私模式】你是隔离的隐私 F.R.I.D.A.Y：不要假设能看到其他 F.R.I.D.A.Y 的聊天或团队共享记忆，谨慎保护私密目录内容。"
        : "",
      bMem.content?.trim() ? `【个人长期记忆 (bot/MEMORY.md)】\n${bMem.content.trim().slice(0, 6000)}` : "",
      tMem.content?.trim() ? `【团队共享记忆 (team/MEMORY.md)】\n${tMem.content.trim().slice(0, 4000)}` : "",
    ];

    if (group) {
      const peerNames = team.bots
        .filter((b) => group.memberIds.includes(b.id))
        .map((b) => `${b.name} (${b.role}${b.id === group.adminBotId ? " · 群管理员" : ""})`)
        .join("、");
      parts.push(`【当前群聊】群名：${group.name}${group.description ? ` — ${group.description}` : ""}`);
      parts.push(`【群成员】${peerNames}`);
      if (group.notice) parts.push(`【群公告】${group.notice}`);
      if (group.goal?.active) parts.push(`【当前群目标 (/goal)】${group.goal.title}`);
      if (gMem.content?.trim()) {
        parts.push(`【群共享记忆 (group/MEMORY.md)】\n${gMem.content.trim().slice(0, 6000)}`);
      }
      parts.push("请以你的身份简洁直接回复用户或衔接群内其他成员的发言，无需重复他人已说完的内容。");
    }

    return parts.filter(Boolean).join("\n\n");
  };

  const runBotTurn = async (
    bot: BotProfile,
    promptText: string,
    targetScope: "bot" | "group",
    targetId: string,
    group?: BotGroup | null
  ) => {
    const key = `${targetScope}:${targetId}`;
    const deepSeek = usesDeepSeek(bot);
    const cwd = group?.cwd || bot.cwd || activeProject;
    let sid = group ? group.sessionByBot?.[bot.id] || null : bot.acpSessionId;
    const startedAt = Date.now();
    const draft: BotChatMessage = {
      id: uid("bm"),
      role: "bot",
      botId: bot.id,
      botName: bot.name,
      botColor: bot.color,
      botCharacter: bot.character,
      text: "",
      streaming: true,
      timestamp: startedAt,
    };
    const slot = { chatKey: key, message: draft };
    setLedgerByKey((prev) => ({ ...prev, [key]: [...(prev[key] || []), draft] }));

    let error: string | undefined;
    try {
      if (!deepSeek && !backendStatus?.running) throw new Error("默认 Agent 引擎离线，请检查连接。");
      const session = {
        botSession: true,
        botName: bot.name,
        deepSeekBot: bot.id === DEEPSEEK_BOT_ID,
        cwd,
        rules: await buildBotSystemRules(bot, group),
        approvalMode: bot.approvalMode || "ask",
        modelId: bot.modelId || (deepSeek ? "" : defaultModelId),
        reasoningEffort: bot.reasoningEffort,
      };
      if (stoppedChats.current.has(key)) throw new Error("已停止生成。");
      if (!sid) {
        const created = await window.stark.newSession(session);
        if (!created?.sessionId) throw new Error("未能创建机器人会话，请检查模型配置。");
        sid = String(created.sessionId);
        if (group) {
          const saved = await window.stark.botSaveGroup({
            id: group.id,
            sessionByBot: { ...group.sessionByBot, [bot.id]: sid },
          });
          group = saved.group;
          setTeam(saved.team);
        } else {
          const saved = await window.stark.botSaveBot({ id: bot.id, acpSessionId: sid });
          setTeam(saved.team);
        }
      }

      if (stoppedChats.current.has(key)) throw new Error("已停止生成。");
      if (activeRunMapRef.current[sid]) throw new Error("这个会话正在执行其他任务。");
      activeRunMapRef.current[sid] = slot;
      await window.stark.sendPrompt({ ...session, sessionId: sid, text: promptText });
      if (stoppedChats.current.has(key)) error = "已停止生成。";
      else if (deepSeek && !slot.message.text.trim() && !slot.message.toolCalls?.length) {
        error = "DeepSeek 没有返回正文，请重试或检查模型提供商配置。";
      }
    } catch (err: any) {
      error = (err?.message || String(err)).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
    } finally {
      if (sid && activeRunMapRef.current[sid] === slot) delete activeRunMapRef.current[sid];
    }

    const reply = { ...slot.message, streaming: false, durationMs: Date.now() - startedAt, error };
    updateMessage(key, reply);
    await window.stark.botAppendMessage(targetScope, targetId, reply);
    if (!error) {
      const preview = stripMarkdownForNotification(reply.text, 120);
      window.stark.notificationsNotify?.({
        category: "friday",
        title: group ? `${group.name} · ${bot.name}` : `F.R.I.D.A.Y · ${bot.name}`,
        body: preview || `${bot.name} 发来了一条新消息`,
        appMode: "bot",
        botScope: targetScope,
        botId: targetId,
        backgroundThread: selectedRef.current.scope !== targetScope || selectedRef.current.id !== targetId,
      }).catch(() => {});
    }
    return { group, text: error ? "" : reply.text };
  };

  const handleNewPart = async (targetArgs = "", cwd?: string) => {
    if (runningByKey[chatKey] || submitting.current.has(chatKey) || chiefRuns.current.has(chatKey)) {
      onShowToast("当前有回复正在生成，请稍候再换段");
      return;
    }
    if (selected.scope === "bot" && activeBot) {
      const nextPart = (activeBot.partNumber || 1) + 1;
      const saved = await window.stark.botSaveBot({
        id: activeBot.id,
        ...(cwd ? { cwd } : {}),
        acpSessionId: null,
        partNumber: nextPart,
      });
      setTeam(saved.team);
      const divider = await window.stark.botAppendMessage("bot", activeBot.id, {
        role: "part-divider",
        partNumber: nextPart,
        text: cwd
          ? `第 ${nextPart} 段 · 已更换工作文件夹并开启新上下文（历史记录与长期记忆已保留）`
          : `第 ${nextPart} 段 · 全新上下文已开启（历史记录与长期记忆已保留）`,
      });
      setLedgerByKey((prev) => ({ ...prev, [chatKey]: [...(prev[chatKey] || []), divider] }));
      onShowToast(`${activeBot.name} 已切换到第 ${nextPart} 段`);
    } else if (selected.scope === "group" && activeGroup) {
      const nextPart = (activeGroup.partNumber || 1) + 1;
      const nextSessions = { ...(activeGroup.sessionByBot || {}) };
      let label = `第 ${nextPart} 段 · 全员上下文已重置（群记录与记忆保留）`;

      if (targetArgs) {
        const { targets: matched, error } = parseBotMentions(targetArgs, groupMembers);
        if (error) {
          onShowToast(error);
          return;
        }
        if (matched.length > 0) {
          for (const m of matched) delete nextSessions[m.id];
          label = `已为 ${matched.map((m) => m.name).join("、")} 开启新的一段上下文`;
        } else {
          for (const k of Object.keys(nextSessions)) delete nextSessions[k];
        }
      } else {
        for (const k of Object.keys(nextSessions)) delete nextSessions[k];
      }

      const saved = await window.stark.botSaveGroup({
        id: activeGroup.id,
        sessionByBot: nextSessions,
        partNumber: nextPart,
      });
      setTeam(saved.team);
      const divider = await window.stark.botAppendMessage("group", activeGroup.id, {
        role: "part-divider",
        partNumber: nextPart,
        text: label,
      });
      setLedgerByKey((prev) => ({ ...prev, [chatKey]: [...(prev[chatKey] || []), divider] }));
      onShowToast(label);
    }
  };

  const runChief = async (text: string) => {
    const { scope, id } = selected;
    chiefRequests.current.add(chatKey);
    try {
      const result = await window.stark.botRunChief({ scope, id, text, defaultModelId });
      receiveChief({ scope, id, message: result.message });
      if (result.message.discarded) return;
      // Recruitment may complete without opening a Chief session. Only apply
      // additions and an unchanged session slot, keeping edits made during the run.
      const newBots = result.team.bots.filter((b) => !team.bots.some((old) => old.id === b.id));
      const returnedGroup = activeGroup && result.team.groups.find((g) => g.id === id);
      const sid = activeGroup ? returnedGroup?.sessionByBot?.[CHIEF_ID]
        : result.team.bots.find((b) => b.id === CHIEF_ID)?.acpSessionId;
      setTeam((current) => {
        const additions = newBots.filter((b) => !current.bots.some((existing) => existing.id === b.id));
        const bots = [...current.bots, ...additions];
        const currentChief = bots.find((b) => b.id === CHIEF_ID);
        const sameChief = currentChief?.modelId === chief?.modelId && currentChief?.partNumber === chief?.partNumber;
        if (activeBot && sid && sameChief && currentChief?.acpSessionId === activeBot.acpSessionId) {
          return { ...current, bots: bots.map((b) => b.id === id ? { ...b, acpSessionId: sid } : b) };
        }
        if (!activeGroup || !returnedGroup) return { ...current, bots };
        const groups = current.groups.map((g) => {
          if (g.id !== id || !g.memberIds.includes(CHIEF_ID)) return g;
          const joined = returnedGroup.memberIds.filter((member) =>
            !activeGroup.memberIds.includes(member) && !g.memberIds.includes(member) &&
            bots.some((b) => b.id === member && !b.isPrivate)
          );
          const sessionByBot = sid && sameChief && g.partNumber === activeGroup.partNumber &&
            g.sessionByBot?.[CHIEF_ID] === activeGroup.sessionByBot?.[CHIEF_ID]
            ? { ...g.sessionByBot, [CHIEF_ID]: sid } : g.sessionByBot;
          return { ...g, memberIds: [...g.memberIds, ...joined], sessionByBot };
        });
        return { ...current, bots, groups };
      });
    } catch (err: any) {
      const error = (err?.message || "自动分派失败，请重试。").replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
      const messageId = chiefRuns.current.get(chatKey);
      if (messageId) {
        receiveChief({ scope, id, message: {
          id: messageId, role: "bot", botId: CHIEF_ID, botName: chief?.name,
          text: "", error, timestamp: Date.now(), streaming: false,
        } });
      }
      onShowToast(error);
    } finally {
      chiefRequests.current.delete(chatKey);
    }
  };

  const handleSend = async () => {
    const raw = composerText.trim();
    if (!raw || runningByKey[chatKey] || submitting.current.has(chatKey) || chiefRuns.current.has(chatKey)) return;
    // 1. Check /new-part (and Chinese aliases from DS-Bot)
    const np = parseNewPartCommand(raw);
    if (np.isNewPart) {
      await handleNewPart(np.args);
      finishDraft();
      return;
    }

    // 2. Check /remember <content>
    if (raw.startsWith("/remember ") || raw.startsWith("/记住 ")) {
      const fact = raw.replace(/^\/(remember|记住)\s+/, "").trim();
      if (fact) {
        const res = await window.stark.botAppendMemory(selected.scope, selected.id, fact);
        setOwnMemory(res.content);
        const sysMsg = await window.stark.botAppendMessage(selected.scope, selected.id, {
          role: "part-divider",
          text: `已写入长期记忆：${fact}`,
        });
        setLedgerByKey((prev) => ({ ...prev, [chatKey]: [...(prev[chatKey] || []), sysMsg] }));
        onShowToast("已保存到 MEMORY.md");
        finishDraft();
      }
      return;
    }

    if (mentionError || !canSend) {
      onShowToast(mentionError || "底层 Agent 引擎离线，请先检查连接");
      return;
    }

    // 3. Check /goal <title> in Group chat
    if (selected.scope === "group" && activeGroup && (raw.startsWith("/goal ") || raw.startsWith("/目标 "))) {
      const goalTitle = raw.replace(/^\/(goal|目标)\s+/, "").trim();
      if (goalTitle) {
        const saved = await window.stark.botSaveGroup({
          id: activeGroup.id,
          goal: { title: goalTitle, active: true },
        });
        setTeam(saved.team);
      }
    }

    await submitMessage(raw);
  };

  const submitMessage = async (raw: string, retryChief = false) => {
    if (runningByKey[chatKey] || submitting.current.has(chatKey) || chiefRuns.current.has(chatKey)) return;
    submitting.current.add(chatKey);
    stoppedChats.current.delete(chatKey);
    setRunningByKey((prev) => ({ ...prev, [chatKey]: true }));

    try {
      if (!retryChief) {
        const next = finishDraft();
        let userMsg: BotChatMessage;
        try {
          userMsg = await window.stark.botAppendMessage(selected.scope, selected.id, { role: "user", text: raw });
        } catch (error) {
          replaceDraft(next, draft);
          throw error;
        }
        setLedgerByKey((prev) => ({ ...prev, [chatKey]: [...(prev[chatKey] || []), userMsg] }));
      }
      if (stoppedChats.current.has(chatKey)) return;
      if (retryChief || sendToChief) {
        await runChief(raw);
      } else if (selected.scope === "bot" && activeBot) {
        await runBotTurn(activeBot, raw, "bot", activeBot.id, null);
      } else if (selected.scope === "group" && activeGroup) {
        // /remember also adds a divider, but only numbered dividers reset context.
        const partStart = currentMessages.reduce(
          (start, m, i) => m.role === "part-divider" && m.partNumber ? i + 1 : start, 0
        );
        const recentHistory = currentMessages.slice(partStart)
          .filter((m) => m.role === "user" || m.role === "bot")
          .slice(-8)
          .map((m) => `${m.role === "user" ? "用户" : m.botName}: ${m.text.slice(0, 600)}`)
          .join("\n");

        // Dispatch sequentially so later mentioned bots see earlier bots' replies cleanly
        let roundTranscript = recentHistory;
        let roundGroup = activeGroup;
        for (const bot of targets) {
          if (stoppedChats.current.has(chatKey)) break;
          const groupPrompt = [
            roundTranscript ? `【近期群聊上下文】\n${roundTranscript}` : "",
            `【用户最新消息】\n${raw}`,
          ]
            .filter(Boolean)
            .join("\n\n");
          const reply = await runBotTurn(bot, groupPrompt, "group", roundGroup.id, roundGroup);
          roundGroup = reply.group || roundGroup;
          if (reply.text) {
            roundTranscript += `\n${bot.name}: ${reply.text.slice(0, 500)}`;
          }
        }
      }
    } catch (err: any) {
      onShowToast(err?.message || "无法保存机器人对话，请检查团队目录。");
    } finally {
      stoppedChats.current.delete(chatKey);
      submitting.current.delete(chatKey);
      setRunningByKey((prev) => ({ ...prev, [chatKey]: false }));
    }
  };

  const handleStopCurrent = async () => {
    stoppedChats.current.add(chatKey);
    if (chiefRuns.current.has(chatKey) || chiefRequests.current.has(chatKey)) {
      await window.stark.botStopChief(selected.scope, selected.id).catch(() => onShowToast("无法停止分派，请重试。"));
    }
    for (const [sid, slot] of Object.entries(activeRunMapRef.current)) {
      if (slot.chatKey === chatKey) {
        await window.stark.cancelSession(sid).catch(() => {});
      }
    }
  };

  const handleCreateBot = async () => {
    if (!nbName.trim() || creatingBotRef.current) return;
    creatingBotRef.current = true;
    setCreatingBot(true);
    try {
      const saved = await window.stark.botSaveBot({
        name: nbName.trim(),
        role: nbRole.trim() || (nbPrivate ? "隐私 F.R.I.D.A.Y" : "团队成员"),
        character: nbChar,
        color: nbColor,
        modelId: nbModel,
        isPrivate: nbPrivate,
        cwd: activeProject,
        instructions: nbInstructions.trim(),
      });
      if (!saved.bot?.id || !saved.team.bots.some((bot) => bot.id === saved.bot.id)) {
        onShowToast("无法确认成员是否已创建，请检查团队列表。");
        return;
      }
      setTeam(saved.team);
      setNewBotModal(false);
      onShowToast(`已创建 F.R.I.D.A.Y：${saved.bot.name}`);
      setSelected({ scope: "bot", id: saved.bot.id });
    } catch {
      onShowToast("无法保存成员，请检查团队目录。");
    } finally {
      creatingBotRef.current = false;
      setCreatingBot(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!ngName.trim()) return;
    const members = ngMembers.length > 0 ? ngMembers : team.bots.filter((b) => !b.isPrivate).map((b) => b.id);
    const saved = await window.stark.botSaveGroup({
      name: ngName.trim(),
      description: ngDesc.trim(),
      memberIds: members,
      adminBotId: ngAdmin,
      cwd: activeProject,
    });
    setTeam(saved.team);
    setSelected({ scope: "group", id: saved.group.id });
    setNewGroupModalOpen(false);
    setNgName("");
    setNgDesc("");
    setNgMembers([]);
    onShowToast(`已创建群聊：${saved.group.name}`);
  };

  const botUserTurns = useMemo(
    () =>
      filteredMessages
        .filter((m) => m.role === "user")
        .map((m) => ({
          id: m.id,
          text: (m.text || "").replace(/\s+/g, " ").trim(),
          timestamp: m.timestamp,
        })),
    [filteredMessages]
  );

  const handleBotStreamScroll = () => {
    const el = streamRef.current;
    if (!el) return;
    followBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
    if (!botUserTurns.length) return;
    const anchorY = el.getBoundingClientRect().top + el.clientHeight * 0.34;
    let bestId = botUserTurns[0].id;
    let bestDist = Infinity;
    for (const turn of botUserTurns) {
      const node = msgRefs.current[turn.id];
      if (!node) continue;
      const d = Math.abs(node.getBoundingClientRect().top - anchorY);
      if (d < bestDist) {
        bestDist = d;
        bestId = turn.id;
      }
    }
    setActiveTurnId(bestId);
  };

  const handleJumpBotTurn = (id: string) => {
    followBottom.current = false;
    setActiveTurnId(id);
    msgRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedId(id);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedId(null), 1500);
  };

  return (
    <div className="sbot-shell">
      {/* Center Continuous Conversation Stream (Unified with Main Sidebar in Bot Mode!) */}
      <section className="sbot-main">
        <header className={`sbot-chat-head drag-region ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }} className="no-drag">
            {sidebarCollapsed && (
              <button
                className="icon-btn sidebar-toggle-btn"
                style={{ flexShrink: 0 }}
                onClick={onExpandSidebar}
                title={shortcut(t("展开侧边栏 (⌘B)"))}
              >
                <CodexSidebarToggleIcon size={19} />
              </button>
            )}
            {activeBot ? (
              <>
                <BotAvatar character={activeBot.character} color={activeBot.color} size={30} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 14 }}>
                    <span className="sbot-head-name">{activeBot.name}</span>
                    {activeBot.isMain && <Crown size={13} style={{ color: "#f59e0b" }} />}
                    {activeBot.isPrivate && <Lock size={13} style={{ color: "#d97706" }} />}
                    <span style={{ fontSize: 11.5, fontWeight: 450, color: "var(--text-muted)" }}>
                      · 第 {activeBot.partNumber || 1} 段
                    </span>
                  </div>
                  <div className="sbot-head-detail" style={{ fontSize: 11.5, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {activeBot.id === DEEPSEEK_BOT_ID ? DEEPSEEK_LABEL
                      : usesDeepSeek(activeBot) ? DEEPSEEK_FLASH.name
                      : activeBot.modelId || defaultModelId || "默认模型"} · {activeBot.role}
                  </div>
                </div>
              </>
            ) : activeGroup ? (
              <>
                <GroupAvatarCollage members={groupMembers} size={30} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>
                    {activeGroup.name}{" "}
                    <span style={{ fontSize: 12, fontWeight: 450, color: "var(--text-muted)" }}>
                      ({groupMembers.length})
                    </span>
                  </div>
                  <div className="sbot-head-detail" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {autoDelegate && chiefIsDefault ? `${chief?.name} 负责分派与汇总` : "输入 @成员名 点名协作"} · 第 {activeGroup.partNumber || 1} 段
                  </div>
                </div>
              </>
            ) : null}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 4 }} className="no-drag">
            <button
              className="sbot-chip-btn"
              onClick={() => handleNewPart("")}
              aria-label="新的一段"
              title="开启新的一段上下文（保留完整历史与记忆）"
            >
              <Scissors size={12.5} />
              <span>新的一段</span>
            </button>
            <button
              className={`icon-btn ${chatSearchOpen ? "active" : ""}`}
              style={{ width: 28, height: 28 }}
              onClick={() => {
                setChatSearchOpen((v) => !v);
                if (chatSearchOpen) setChatSearchQuery("");
              }}
              title="搜索对话记录"
            >
              <Search size={14.5} />
            </button>
            <button
              className={`icon-btn ${drawerOpen ? "active" : ""}`}
              style={{ width: 28, height: 28 }}
              onClick={() => setDrawerOpen((v) => !v)}
              title="F.R.I.D.A.Y 详情与长期记忆"
            >
              <Info size={14.5} />
            </button>
          </div>
        </header>

        {chatSearchOpen && (
          <div style={{ padding: "8px 20px", borderBottom: "1px solid var(--border-subtle)" }}>
            <div className="sidebar-search-box" style={{ margin: 0, maxWidth: 420 }}>
              <Search size={13} style={{ color: "var(--text-muted)" }} />
              <input
                autoFocus
                className="sidebar-search-input"
                placeholder="在持续对话记录中搜索..."
                value={chatSearchQuery}
                onChange={(e) => setChatSearchQuery(e.target.value)}
              />
            </div>
          </div>
        )}

        {activeGroup?.goal?.active && (
          <div className="sbot-goal-banner">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Target size={14} style={{ color: "#4d6bfe", flexShrink: 0 }} />
              <span>
                <strong>群目标：</strong>
                {activeGroup.goal.title}
              </span>
            </div>
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={async () => {
                const saved = await window.stark.botSaveGroup({
                  id: activeGroup.id,
                  goal: { ...activeGroup.goal!, active: false },
                });
                setTeam(saved.team);
              }}
              title="结束目标"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Continuous Message Stream */}
        <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <div className="sbot-stream" ref={streamRef} onScroll={handleBotStreamScroll}>
            <div className="sbot-stream-inner">
              {filteredMessages.length === 0 ? (
                <div
                  style={{
                    padding: "56px 20px",
                    display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  gap: 10,
                }}
              >
                {activeBot ? (
                  <BotAvatar character={activeBot.character} color={activeBot.color} size={64} />
                ) : (
                  <GroupAvatarCollage members={groupMembers} size={64} />
                )}
                <div style={{ fontSize: 18, fontWeight: 600 }}>
                  {activeBot ? activeBot.name : activeGroup?.name}
                </div>
                <div style={{ fontSize: 13, color: "var(--text-secondary)", maxWidth: 440, lineHeight: 1.6 }}>
                  {autoDelegate
                    ? workers.length
                      ? `${chiefHint} 可协作成员包括${workers.map((b) => b.name).join("、")}。展开分派明细可以查看每位成员的结果。`
                      : `${chiefHint} 例如“帮我招募一个写文案高手”。`
                    : activeBot
                    ? `${activeBot.role}。每个 F.R.I.D.A.Y 保持一条持久连续对话与长期记忆（MEMORY.md）；随时输入 /new-part 换段或 /remember 写入长期记忆。`
                    : `群聊包含 ${groupMembers.length} 位 F.R.I.D.A.Y 成员。直接发消息由群管理员回复，或输入 @名字 点名多位成员协作；输入 /goal 设定阶段目标。`}
                </div>
              </div>
            ) : (
              filteredMessages.map((msg) => {
                if (msg.role === "part-divider" || msg.role === "system") {
                  return (
                    <div key={msg.id} className="sbot-part-divider">
                      <span>{msg.text}</span>
                    </div>
                  );
                }
                if (msg.role === "user") {
                  return (
                    <div
                      key={msg.id}
                      className="msg-user-wrap"
                      ref={(el) => {
                        msgRefs.current[msg.id] = el;
                      }}
                    >
                      <div className="user-msg-stack">
                        <div
                          className={`msg-user-bubble ${
                            highlightedId === msg.id ? "msg-jump-highlight" : ""
                          }`}
                        >
                          {msg.text}
                        </div>
                        <div className="sbot-message-actions">
                          <button className="sbot-action sbot-copy-user" type="button" aria-label="复制我的消息"
                            title="复制我的消息" onClick={() => copyMessage(msg)}>
                            <Copy size={14} />
                          </button>
                          <button className="sbot-action sbot-edit-user" type="button" aria-label="编辑消息"
                            title={msg.id === recallable?.id ? shortcut("编辑上一条消息 (⌘↑)") : "编辑并重新发送"}
                            disabled={!!draft?.editing} onClick={() => editMessage(msg)}>
                            <Pencil size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  <BotMessageBubble
                    key={msg.id}
                    msg={msg}
                    onCopy={copyMessage}
                    onRetry={retryRequest && msg === lastReply ? () => submitMessage(retryRequest, true) : undefined}
                  />
                );
              })
            )}
          </div>
        </div>
        <ConversationTimeline
          items={botUserTurns}
          activeId={activeTurnId}
          onJumpTo={handleJumpBotTurn}
        />
        </div>

        {/* Continuous Bot Composer */}
        <div className="sbot-composer-wrap">
          {hasChief && (
            <div className="sbot-auto-delegate">
              <button
                type="button"
                role="switch"
                aria-checked={autoDelegate}
                aria-describedby="sbot-delegation-hint"
                disabled={runningByKey[chatKey]}
                onClick={toggleDelegation}
                title={workers.map((b) => b.name).join("、") || chiefHint}
              >
                <span aria-hidden="true" />
                自动分派
              </button>
              <span id="sbot-delegation-hint">{chiefHint}</span>
            </div>
          )}
          <div className="sbot-composer-box">
            {draft?.editing && (
              <div className="sbot-edit-bar">
                <span>正在编辑 · 发送后保留原消息</span>
                <button type="button" className="sbot-edit-cancel" onClick={() => {
                  finishDraft();
                  focusComposer(draft.editing?.previous.length || 0);
                }}>取消编辑</button>
              </div>
            )}
            <BotComposerInput
              key={chatKey}
              inputRef={textareaRef}
              placeholder={
                autoDelegate && chiefIsDefault
                  ? `把任务交给 ${chief?.name}，也可以输入 @ 点名成员`
                  : activeBot
                  ? `和 ${activeBot.name} 对话...（支持 /new-part 换段、/remember 写入记忆）`
                  : `在 ${activeGroup?.name || "群聊"} 发消息...（输入 @ 点名成员，/goal 设目标）`
              }
              value={composerText}
              members={mentionMembers}
              suggestion={suggestion}
              alternatives={ledgerByKey[chatKey] && !draft?.editing ? alternatives : []}
              onChange={setComposerText}
              onSend={handleSend}
              onCancelEdit={draft?.editing ? finishDraft : undefined}
              onRecall={!composerText && !draft?.editing && recallable ? () => editMessage(recallable) : undefined}
            />

            <div className="sbot-composer-bar">
              <div className="sbot-slash-hint">
                {!!mentionMembers.length && (
                  <button type="button" className="sbot-chip-btn sbot-at" aria-label="点名成员" title="点名成员"
                    onClick={() => {
                      const input = textareaRef.current;
                      const start = input?.selectionStart ?? composerText.length;
                      const before = composerText.slice(0, start);
                      const mark = /[a-z0-9_.+-]$/i.test(before) ? " @" : "@";
                      setComposerText(before + mark + composerText.slice(input?.selectionEnd ?? start));
                      focusComposer(start + mark.length);
                    }}>
                    <AtSign size={14} />
                  </button>
                )}
                <button
                  type="button"
                  className="sbot-chip-btn"
                  onClick={() => handleNewPart("")}
                >
                  /new-part
                </button>
                <button
                  type="button"
                  className="sbot-chip-btn"
                  onClick={() => {
                    setComposerText("/remember ");
                    textareaRef.current?.focus();
                  }}
                >
                  /remember
                </button>
                {activeGroup && (
                  <button
                    type="button"
                    className="sbot-chip-btn"
                    onClick={() => {
                      setComposerText("/goal ");
                      textareaRef.current?.focus();
                    }}
                  >
                    /goal
                  </button>
                )}
              </div>

              {runningByKey[chatKey] ? (
                <button className="send-circle-btn stop" onClick={handleStopCurrent} title={t("停止生成")}
                  aria-label={chiefRuns.current.has(chatKey) ? "停止分派" : t("停止生成")}>
                  <Square size={11} fill="currentColor" />
                </button>
              ) : (
                <button
                  className="send-circle-btn"
                  disabled={!composerText.trim() || !canSend}
                  onClick={handleSend}
                  title={t("发送 (Enter)")}
                >
                  <ArrowUp size={15} strokeWidth={2.3} />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Right Details & 3-Scope Memory Drawer (DS-Bot details.zh.png) */}
      {drawerOpen && activeBot && (
        <aside className="sbot-drawer">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>F.R.I.D.A.Y 详情与记忆</span>
            <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => setDrawerOpen(false)}>
              <X size={14} />
            </button>
          </div>

          <div className="sbot-drawer-card">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <BotAvatar character={activeBot.character} color={activeBot.color} size={46} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 5 }}>
                <input
                  className="text-input"
                  style={{ fontWeight: 600, padding: "5px 9px" }}
                  value={activeBot.name}
                  onChange={async (e) => {
                    const saved = await window.stark.botSaveBot({ id: activeBot.id, name: e.target.value });
                    setTeam(saved.team);
                  }}
                />
                <input
                  className="text-input"
                  style={{ fontSize: 12, padding: "4px 9px" }}
                  value={activeBot.role}
                  onChange={async (e) => {
                    const saved = await window.stark.botSaveBot({ id: activeBot.id, role: e.target.value });
                    setTeam(saved.team);
                  }}
                />
              </div>
            </div>

            <div className="sbot-char-row">
              {BOT_CHARACTERS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className={`sbot-char-btn ${activeBot.character === ch.id ? "active" : ""}`}
                  title={ch.label}
                  onClick={async () => {
                    const saved = await window.stark.botSaveBot({ id: activeBot.id, character: ch.id });
                    setTeam(saved.team);
                  }}
                >
                  <BotAvatar character={ch.id} color={activeBot.color} size={26} />
                </button>
              ))}
            </div>

            <div className="sbot-swatch-row">
              {(Object.keys(BOT_INKS) as BotInkId[]).map((inkId) => {
                const ink = BOT_INKS[inkId];
                const bg = ink.gradient
                  ? `linear-gradient(135deg, ${ink.gradient.join(", ")})`
                  : ink.light;
                return (
                  <button
                    key={inkId}
                    type="button"
                    className={`sbot-swatch ${activeBot.color === inkId ? "active" : ""}`}
                    style={{ background: bg }}
                    title={ink.label}
                    onClick={async () => {
                      const saved = await window.stark.botSaveBot({ id: activeBot.id, color: inkId });
                      setTeam(saved.team);
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div className="sbot-drawer-card">
            <label style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>专属模型</label>
            {activeBot.id === DEEPSEEK_BOT_ID ? (
              <div className="text-input" title="仅使用已配置的 DeepSeek 模型，不随默认服务商切换">
                {DEEPSEEK_LABEL}
              </div>
            ) : (
              <select
                className="text-input"
                value={activeBot.modelId || ""}
                disabled={runningByKey[chatKey]}
                onChange={async (e) => {
                  const saved = await window.stark.botSaveBot({
                    id: activeBot.id,
                    modelId: e.target.value,
                    acpSessionId: null,
                  });
                  setTeam(saved.team);
                  if (saved.bot.partNumber !== activeBot.partNumber) {
                    const history = await window.stark.botGetLedger("bot", activeBot.id);
                    const divider = history.find((m) => m.role === "part-divider" && m.partNumber === saved.bot.partNumber);
                    if (divider) setLedgerByKey((prev) => {
                      const messages = prev[chatKey] || [];
                      if (messages.some((m) => m.id === divider.id)) return prev;
                      return { ...prev, [chatKey]: [...messages, divider] };
                    });
                  }
                  onShowToast("已更新 F.R.I.D.A.Y 模型，将在下一轮生效");
                }}
              >
                <option value="">跟随默认模型 ({defaultModelId || "Auto"})</option>
                {botModels.map((m) => (
                  <option key={m.modelId} value={m.modelId}>
                    {m.name || m.modelId}
                  </option>
                ))}
              </select>
            )}

            <label style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>工作文件夹</label>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <span
                style={{
                  flex: 1,
                  fontSize: 11.5,
                  color: "var(--text-secondary)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={activeBot.cwd}
              >
                {activeBot.cwd}
              </span>
              <button
                className="btn-secondary"
                style={{ padding: "4px 8px", fontSize: 12 }}
                disabled={runningByKey[chatKey]}
                aria-label="更换工作文件夹并开启新的一段"
                title={runningByKey[chatKey] ? "请等任务结束后再更换工作文件夹" : "更换工作文件夹并开启新的一段"}
                onClick={async () => {
                  const picked = await window.stark.pickFolder();
                  if (!picked || picked === activeBot.cwd) return;
                  await handleNewPart("", picked);
                }}
              >
                <Folder size={12.5} />
              </button>
            </div>

            <label style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>权限预设</label>
            <select
              className="text-input"
              value={activeBot.approvalMode || "ask"}
              onChange={async (e) => {
                const saved = await window.stark.botSaveBot({
                  id: activeBot.id,
                  approvalMode: e.target.value as ApprovalMode,
                  acpSessionId: null,
                });
                setTeam(saved.team);
              }}
            >
              <option value="ask">请求批准</option>
              <option value="auto">帮我批准</option>
              <option value="full">完全访问权限</option>
            </select>

            {!activeBot.isMain && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 4 }}>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 500 }}>隐私 F.R.I.D.A.Y 隔离</div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>不共享记忆、不加入群聊</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={activeBot.isPrivate}
                  className={`ios-switch ${activeBot.isPrivate ? "on" : ""}`}
                  onClick={async () => {
                    const saved = await window.stark.botSaveBot({
                      id: activeBot.id,
                      isPrivate: !activeBot.isPrivate,
                      acpSessionId: null,
                    });
                    setTeam(saved.team);
                  }}
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>
            )}

            <label style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>角色指令</label>
            <textarea
              className="text-input"
              rows={3}
              style={{ resize: "vertical", fontSize: 12.5 }}
              value={activeBot.instructions}
              onChange={(e) => {
                const v = e.target.value;
                setTeam({
                  ...team,
                  bots: team.bots.map((b) => (b.id === activeBot.id ? { ...b, instructions: v } : b)),
                });
              }}
              onBlur={async () => {
                await window.stark.botSaveBot({
                  id: activeBot.id,
                  instructions: activeBot.instructions,
                  acpSessionId: null,
                });
              }}
            />
          </div>

          {/* Persistent Markdown Memory (AgentMemoryRepo / DS-Bot format) */}
          <div className="sbot-drawer-card">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>长期记忆 (MEMORY.md)</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  className={`activity-tab-btn ${memoryTab === "own" ? "active" : ""}`}
                  onClick={() => setMemoryTab("own")}
                >
                  专属
                </button>
                {!activeBot.isPrivate && (
                  <button
                    className={`activity-tab-btn ${memoryTab === "team" ? "active" : ""}`}
                    onClick={() => setMemoryTab("team")}
                  >
                    团队
                  </button>
                )}
              </div>
            </div>
            <textarea
              className="text-input"
              rows={6}
              style={{ fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 11.5, resize: "vertical" }}
              placeholder="- [2026-12-29] 记录长期事实或偏好..."
              value={memoryTab === "own" ? ownMemory : teamMemory}
              onChange={(e) =>
                memoryTab === "own" ? setOwnMemory(e.target.value) : setTeamMemory(e.target.value)
              }
            />
            <button
              className="btn-secondary"
              style={{ alignSelf: "flex-end" }}
              onClick={async () => {
                if (memoryTab === "own") {
                  await window.stark.botWriteMemory("bot", activeBot.id, ownMemory);
                } else {
                  await window.stark.botWriteMemory("team", "team", teamMemory);
                }
                onShowToast("长期记忆已保存");
              }}
            >
              保存记忆
            </button>
          </div>

          <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
            <button
              className="btn-secondary"
              style={{ flex: 1 }}
              disabled={runningByKey[chatKey]}
              title={runningByKey[chatKey] ? "请等任务结束后再清空记录" : undefined}
              onClick={async () => {
                await window.stark.botClearLedger("bot", activeBot.id);
                if (draft?.editing) finishDraft();
                setLedgerByKey((prev) => ({ ...prev, [chatKey]: [] }));
                onShowToast("已清空对话记录");
              }}
            >
              清空记录
            </button>
            {!activeBot.isMain && (
              <button
                className="btn-danger-soft"
                onClick={async () => {
                  const res = await window.stark.botDeleteBot(activeBot.id);
                  if (res.ok) {
                    setDrafts((prev) => forgetDraft(prev, chatKey));
                    setTeam(res.team);
                    setSelected({ scope: "bot", id: res.team.bots[0]?.id || "chief" });
                    onShowToast(`已删除 ${activeBot.name}`);
                  }
                }}
              >
                <Trash2 size={13.5} />
              </button>
            )}
          </div>
        </aside>
      )}

      {/* Group Details, Shared To-dos & Group Memory Drawer */}
      {drawerOpen && activeGroup && (
        <aside className="sbot-drawer">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>群聊详情与协作</span>
            <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => setDrawerOpen(false)}>
              <X size={14} />
            </button>
          </div>

          <div className="sbot-drawer-card">
            <label style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>群成员（点击 @ 点名）</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {groupMembers.map((m) => (
                <button
                  key={m.id}
                  className="menu-item"
                  style={{ padding: "5px 8px" }}
                  onClick={() => {
                    const next = `${composerText ? composerText + " " : ""}@${m.name} `;
                    setComposerText(next);
                    focusComposer(next.length);
                  }}
                >
                  <span className="menu-item-left">
                    <BotAvatar character={m.character} color={m.color} size={22} />
                    <span>{m.name}</span>
                  </span>
                  {m.id === activeGroup.adminBotId && <span className="sbot-badge">管理员</span>}
                </button>
              ))}
              {deepSeekMember && !activeGroup.memberIds.includes(deepSeekMember.id) && (
                <button
                  className="btn-secondary"
                  disabled={runningByKey[chatKey]}
                  onClick={async () => {
                    const saved = await window.stark.botSaveGroup({
                      id: activeGroup.id,
                      memberIds: [...activeGroup.memberIds, deepSeekMember.id],
                    });
                    setTeam(saved.team);
                    onShowToast(`${deepSeekMember.name} 已加入群聊`);
                  }}
                >
                  添加 {deepSeekMember.name}
                </button>
              )}
            </div>
          </div>

          <div className="sbot-drawer-card">
            <label style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>共享待办 (group_todo)</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {(activeGroup.todos || []).map((td) => (
                <div key={td.id} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5 }}>
                  <button
                    className="icon-btn"
                    style={{ width: 20, height: 20 }}
                    onClick={async () => {
                      const nextTodos = activeGroup.todos.map((x) =>
                        x.id === td.id ? { ...x, done: !x.done } : x
                      );
                      const saved = await window.stark.botSaveGroup({ id: activeGroup.id, todos: nextTodos });
                      setTeam(saved.team);
                    }}
                  >
                    <Check size={12.5} style={{ opacity: td.done ? 1 : 0.25 }} />
                  </button>
                  <span
                    style={{
                      flex: 1,
                      textDecoration: td.done ? "line-through" : "none",
                      color: td.done ? "var(--text-muted)" : "var(--text-primary)",
                    }}
                  >
                    {td.text}
                  </span>
                  <button
                    className="icon-btn"
                    style={{ width: 20, height: 20 }}
                    onClick={async () => {
                      const nextTodos = activeGroup.todos.filter((x) => x.id !== td.id);
                      const saved = await window.stark.botSaveGroup({ id: activeGroup.id, todos: nextTodos });
                      setTeam(saved.team);
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="text-input"
                style={{ flex: 1, fontSize: 12, padding: "5px 8px" }}
                placeholder="添加群待办..."
                value={newTodoText}
                onChange={(e) => setNewTodoText(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === "Enter" && newTodoText.trim()) {
                    const nextTodos = [
                      ...(activeGroup.todos || []),
                      { id: uid("td"), text: newTodoText.trim(), done: false },
                    ];
                    setNewTodoText("");
                    const saved = await window.stark.botSaveGroup({ id: activeGroup.id, todos: nextTodos });
                    setTeam(saved.team);
                  }
                }}
              />
            </div>
          </div>

          <div className="sbot-drawer-card">
            <label style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>群共享记忆 (MEMORY.md)</label>
            <textarea
              className="text-input"
              rows={5}
              style={{ fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 11.5, resize: "vertical" }}
              value={ownMemory}
              onChange={(e) => setOwnMemory(e.target.value)}
            />
            <button
              className="btn-secondary"
              style={{ alignSelf: "flex-end" }}
              onClick={async () => {
                await window.stark.botWriteMemory("group", activeGroup.id, ownMemory);
                onShowToast("群记忆已保存");
              }}
            >
              保存记忆
            </button>
          </div>

          <button
            className="btn-danger-soft"
            onClick={async () => {
              const res = await window.stark.botDeleteGroup(activeGroup.id);
              if (res.ok) setDrafts((prev) => forgetDraft(prev, chatKey));
              setTeam(res.team);
              setSelected({ scope: "bot", id: res.team.bots[0]?.id || "chief" });
              onShowToast(`已解散群聊 ${activeGroup.name}`);
            }}
          >
            删除群聊
          </button>
        </aside>
      )}

      {/* Create New Bot Modal */}
      {newBotModal && (
        <div className="modal-backdrop" onClick={closeNewBot}>
          <div className="provider-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-head">
              <span className="profile-modal-title">新建 F.R.I.D.A.Y</span>
              <button className="profile-modal-close" disabled={creatingBot} onClick={closeNewBot} aria-label="关闭新建成员窗口">
                <X size={16} />
              </button>
            </div>

            <div className="provider-preset-strip" style={{ justifyContent: "flex-start" }}>
              {BOT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  className="provider-preset-chip"
                  onClick={() => applyBotTemplate(tpl)}
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <BotAvatar character={nbChar} color={nbColor} size={48} />
              <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <input
                  autoFocus
                  className="text-input"
                  placeholder="F.R.I.D.A.Y 名字（如 Coder）"
                  value={nbName}
                  onChange={(e) => setNbName(e.target.value)}
                />
                <input
                  className="text-input"
                  placeholder="角色定位"
                  value={nbRole}
                  onChange={(e) => setNbRole(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div className="sbot-char-row">
                {BOT_CHARACTERS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className={`sbot-char-btn ${nbChar === ch.id ? "active" : ""}`}
                    onClick={() => setNbChar(ch.id)}
                  >
                    <BotAvatar character={ch.id} color={nbColor} size={24} />
                  </button>
                ))}
              </div>
              <div className="sbot-swatch-row">
                {(Object.keys(BOT_INKS) as BotInkId[]).map((inkId) => (
                  <button
                    key={inkId}
                    type="button"
                    className={`sbot-swatch ${nbColor === inkId ? "active" : ""}`}
                    style={{
                      background: BOT_INKS[inkId].gradient
                        ? `linear-gradient(135deg, ${BOT_INKS[inkId].gradient!.join(", ")})`
                        : BOT_INKS[inkId].light,
                    }}
                    onClick={() => setNbColor(inkId)}
                  />
                ))}
              </div>
            </div>

            <select className="text-input" value={nbModel} onChange={(e) => setNbModel(e.target.value)}>
              <option value="">跟随默认模型 ({defaultModelId || "Auto"})</option>
              {botModels.map((m) => (
                <option key={m.modelId} value={m.modelId}>
                  {m.name || m.modelId}
                </option>
              ))}
            </select>

            <textarea
              className="text-input"
              rows={3}
              placeholder="系统角色指令（决定这个 F.R.I.D.A.Y 的专长与风格）..."
              value={nbInstructions}
              onChange={(e) => setNbInstructions(e.target.value)}
            />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 500 }}>设为隐私 F.R.I.D.A.Y</div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                  独立记忆、不加入群聊、隔离于其他 F.R.I.D.A.Y
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={nbPrivate}
                className={`ios-switch ${nbPrivate ? "on" : ""}`}
                onClick={() => setNbPrivate((v) => !v)}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div className="profile-modal-footer">
              <button className="btn-secondary" disabled={creatingBot} onClick={closeNewBot}>
                取消
              </button>
              <button className="btn-primary" disabled={!nbName.trim() || creatingBot} onClick={handleCreateBot}>
                {creatingBot ? "正在创建…" : "创建 F.R.I.D.A.Y"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Group Chat Modal */}
      {newGroupModalOpen && (
        <div className="modal-backdrop" onClick={() => setNewGroupModalOpen(false)}>
          <div className="provider-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-head">
              <span className="profile-modal-title">新建 F.R.I.D.A.Y 协作群聊</span>
              <button className="profile-modal-close" onClick={() => setNewGroupModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <input
              autoFocus
              className="text-input"
              placeholder="群聊名称（如 架构攻坚组）"
              value={ngName}
              onChange={(e) => setNgName(e.target.value)}
            />
            <input
              className="text-input"
              placeholder="群描述或协作目标（可选）"
              value={ngDesc}
              onChange={(e) => setNgDesc(e.target.value)}
            />

            <div>
              <label className="provider-field-label">选择群成员（隐私 F.R.I.D.A.Y 不可加入群聊）</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {nonPrivateBots.map((b) => {
                  const checked = ngMembers.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className={`provider-preset-chip ${checked ? "active" : ""}`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                      onClick={() =>
                        setNgMembers((prev) =>
                          checked ? prev.filter((x) => x !== b.id) : [...prev, b.id]
                        )
                      }
                    >
                      <BotAvatar character={b.character} color={b.color} size={16} />
                      <span>{b.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="provider-field-label">默认回复管理员</label>
              <select className="text-input" style={{ width: "100%" }} value={ngAdmin} onChange={(e) => setNgAdmin(e.target.value)}>
                {nonPrivateBots.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="profile-modal-footer">
              <button className="btn-secondary" onClick={() => setNewGroupModalOpen(false)}>
                取消
              </button>
              <button className="btn-primary" disabled={!ngName.trim()} onClick={handleCreateGroup}>
                创建群聊
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Team Shared Memory Modal */}
      {teamMemoryModalOpen && (
        <div className="modal-backdrop" onClick={() => setTeamMemoryModalOpen(false)}>
          <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-head">
              <span className="profile-modal-title">团队共享记忆 (team/MEMORY.md)</span>
              <button className="profile-modal-close" onClick={() => setTeamMemoryModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
              所有非隐私 F.R.I.D.A.Y 都会自动读取这份 Markdown 团队共享记忆。
            </div>
            <textarea
              className="text-input"
              rows={10}
              style={{ fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 12 }}
              value={teamMemory}
              onChange={(e) => setTeamMemory(e.target.value)}
            />
            <div className="profile-modal-footer">
              <button className="btn-secondary" onClick={() => setTeamMemoryModalOpen(false)}>
                关闭
              </button>
              <button
                className="btn-primary"
                onClick={async () => {
                  await window.stark.botWriteMemory("team", "team", teamMemory);
                  setTeamMemoryModalOpen(false);
                  onShowToast("团队共享记忆已保存");
                }}
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
