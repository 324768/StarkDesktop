import { desktopModifier, shortcut } from "../desktopShortcuts";
import React, { useEffect, useRef, useState } from "react";
import ottyFaceUrl from "../assets/otty-face.svg";
import ReactDOM from "react-dom";
import {
  ArrowUp,
  Check,
  ChevronDown,
  CornerDownRight,
  Folder,
  GitFork,
  Laptop,
  Lightbulb,
  Loader2,
  MessageCircle,
  MessageSquareText,
  Mic,
  MoreHorizontal,
  Paperclip,
  Pencil,
  PenTool,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Target,
  Trash2,
  X,
} from "lucide-react";
import type {
  AppMode,
  ApprovalMode,
  ChatMessage,
  ChatEngine,
  EngineInfo,
  ExecMode,
  FollowUpMode,
  ModelOption,
  PluginItem,
  PowertoolsConfig,
  QuoteComment,
  SkillItem,
  VoiceConfig,
} from "../types";
import { PowerSlider } from "./PowerSlider";
import { ComposerGitBranchBar, ComposerTelemetryPill } from "./PowertoolsRuntime";
import { applyVoiceDictionary, normalizeVoiceConfig } from "../voice/voiceUtils";
import { getLanguageMeta, useI18n } from "../i18n";
import { baseName } from "../projectPath";
import { engineNames } from "../useChatEngine";
import { EngineLogo } from "./EngineLogo";

const engineGuide = {
  grok: {
    zh: "用不同模型对比开发方案，用插件查资料，或在手机上继续对话。",
    en: "Compare approaches across models, research with plugins, or continue on mobile.",
  },
  codex: {
    zh: "沿用 Codex 的模型配置，排查故障、跨文件重构、补写测试或审查改动。",
    en: "Use your Codex setup to debug, refactor across files, add tests, or review changes.",
  },
};

interface ComposerProps {
  isNewChat: boolean;
  engine?: ChatEngine;
  onSelectEngine?: (engine: ChatEngine) => void;
  engineLocked?: boolean;
  codexInfo?: EngineInfo | null;
  engineError?: string | null;
  onRefreshEngine?: () => void;
  appMode?: AppMode;
  value: string;
  onChange: (v: string) => void;
  onSend: (opts?: { attachments?: string[]; planMode?: boolean; goalMode?: boolean }) => void;
  onCancel: () => void;
  isRunning: boolean;
  followUpMode?: FollowUpMode;
  queuedMessages?: Array<{ id: string; text: string }>;
  onQueueMessage?: (text: string) => void;
  onSteerMessage?: (text: string) => void;
  onRemoveQueuedMessage?: (id: string) => void;
  onSteerQueuedNow?: (id: string) => void;
  onEditQueuedMessage?: (id: string) => void;
  onOpenQueuedInSideChat?: (id: string) => void;
  onDisableQueueMode?: () => void;
  disabled: boolean;
  models: ModelOption[];
  providerModels?: ModelOption[];
  onSwitchProvider?: (model: ModelOption) => Promise<boolean>;
  selectedModel: string;
  onConfigureModels?: () => void;
  sessionKey: string;
  onSelectModel: (modelId: string, effort: string) => void;
  reasoningEffort: string;
  onSelectReasoning: (effortValue: string, label: string) => void;
  subagentBoost: boolean;
  onToggleSubagentBoost: (next: boolean) => void;
  execMode: ExecMode;
  onSelectExecMode: (mode: ExecMode) => void;
  approvalMode: ApprovalMode;
  onSelectApprovalMode: (mode: ApprovalMode) => void;
  activeCwd: string;
  projects: string[];
  projectBranches: Record<string, string>;
  selectedProject: string | null;
  onSelectProjectForNewChat: (proj: string | null) => void;
  onAddNewProject: () => void;
  contextUsedTokens: number;
  contextMeasured?: boolean;
  contextTotalTokens: number;
  attachments: string[];
  attachmentThumbs: Record<string, string>;
  onAddAttachments: (paths: string[]) => void;
  onRemoveAttachment: (path: string) => void;
  quotes?: QuoteComment[];
  onRemoveQuote?: (id: string) => void;
  onOpenSketch: () => void;
  plugins: PluginItem[];
  skills: SkillItem[];
  voiceLang?: string;
  voiceConfig?: VoiceConfig;
  voiceEnabled?: boolean;
  voiceToggleNonce?: number;
  smartPunctuation?: boolean;
  powertoolsEnabled?: boolean;
  powertoolsConfig?: PowertoolsConfig | null;
  messages?: ChatMessage[];
  sessionUsage?: any;
  onBranchSwitched?: () => void;
  onShowToast?: (msg: string) => void;
}

function formatK(n: number): string {
  if (!n) return "0";
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

const CodexQueueTurnIcon: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.45"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0 }}
    aria-hidden="true"
  >
    <path d="M3.5 4.2v6.6a1.4 1.4 0 0 0 1.4 1.4h8.6" />
    <path d="m11.1 9.8 2.4 2.4-2.4 2.4" />
    <line x1="7.2" y1="5.2" x2="13.5" y2="5.2" />
    <line x1="7.2" y1="8.2" x2="11.5" y2="8.2" />
  </svg>
);

const APPROVAL_OPTIONS: Array<{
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

export const Composer: React.FC<ComposerProps> = ({
  isNewChat,
  engine = "grok",
  onSelectEngine,
  engineLocked,
  codexInfo,
  engineError,
  onRefreshEngine,
  appMode = "stark",
  value,
  onChange,
  onSend,
  onCancel,
  isRunning,
  followUpMode = "queue",
  queuedMessages = [],
  onQueueMessage,
  onSteerMessage,
  onRemoveQueuedMessage,
  onSteerQueuedNow,
  onEditQueuedMessage,
  onOpenQueuedInSideChat,
  onDisableQueueMode,
  disabled,
  models,
  providerModels,
  onSwitchProvider,
  selectedModel,
  onConfigureModels,
  onSelectModel,
  sessionKey,
  reasoningEffort,
  onSelectReasoning,
  subagentBoost,
  onToggleSubagentBoost,
  execMode,
  onSelectExecMode,
  approvalMode,
  onSelectApprovalMode,
  activeCwd,
  projects,
  projectBranches,
  selectedProject,
  onSelectProjectForNewChat,
  onAddNewProject,
  contextUsedTokens,
  contextMeasured = true,
  contextTotalTokens,
  attachments,
  attachmentThumbs,
  onAddAttachments,
  onRemoveAttachment,
  quotes = [],
  onRemoveQuote,
  onOpenSketch,
  plugins,
  skills,
  voiceLang = "zh-CN",
  voiceConfig,
  voiceEnabled = true,
  voiceToggleNonce = 0,
  smartPunctuation = true,
  powertoolsEnabled = false,
  powertoolsConfig = null,
  messages = [],
  sessionUsage = null,
  onBranchSwitched,
  onShowToast,
}) => {
  const { t, resolvedLang } = useI18n();
  const zh = resolvedLang.startsWith("zh");
  const [popover, setPopover] = useState<"none" | "add" | "approval" | "location" | "project" | "engine">("none");
  const engineButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { setPopover("none"); }, [sessionKey]);
  const [queueMenu, setQueueMenu] = useState<{ id: string; text: string; top: number; right: number } | null>(null);
  const queueMenuRef = useRef<HTMLDivElement>(null);
  const [locationFilter, setLocationFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [ctxHover, setCtxHover] = useState(false);

  const [planMode, setPlanMode] = useState(false);
  const [goalMode, setGoalMode] = useState(false);
  // A goal enabled by ∞ follows the draft into its first turn only in this chat.
  const sliderGoal = useRef(false);
  const previousChat = useRef({ sessionKey, isNewChat });
  useEffect(() => {
    const prev = previousChat.current;
    previousChat.current = { sessionKey, isNewChat };
    if (prev.sessionKey === sessionKey || (prev.isNewChat && !isNewChat)) return;
    if (sliderGoal.current) setGoalMode(false);
    sliderGoal.current = false;
  }, [sessionKey, isNewChat]);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceBars, setVoiceBars] = useState<number[]>(() => Array(56).fill(3));
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [mentionMatches, setMentionMatches] = useState<string[]>([]);
  const [hasMention, setHasMention] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const picking = useRef(false);
  const draftSetter = useRef(onChange);
  draftSetter.current = onChange;
  const prevQuoteCountRef = useRef<number>(quotes.length);

  // Auto-focus main composer right after a quote is added ("添加到对话") so pressing Enter sends immediately
  useEffect(() => {
    if (quotes.length > prevQuoteCountRef.current) {
      const timer = window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 20);
      prevQuoteCountRef.current = quotes.length;
      return () => window.clearTimeout(timer);
    }
    prevQuoteCountRef.current = quotes.length;
  }, [quotes.length]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapRef.current && !wrapRef.current.contains(target)) {
        setPopover("none");
      }
      if (
        queueMenuRef.current &&
        !queueMenuRef.current.contains(target) &&
        !(wrapRef.current && wrapRef.current.contains(target))
      ) {
        setQueueMenu(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  useEffect(() => {
    const match = value.match(/(?:^|\s)@([^\s@]*)$/);
    if (!match) {
      setHasMention(false);
      setMentionMatches([]);
      return;
    }
    setHasMention(true);
    let alive = true;
    setMentionMatches([]);
    window.stark.listFiles(activeCwd, match[1]).then((files) => {
      if (alive) setMentionMatches(files.slice(0, 8));
    }).catch(() => { if (alive) setHasMention(false); });
    return () => {
      alive = false;
    };
  }, [value, activeCwd]);

  const pickFiles = async () => {
    if (picking.current) return;
    picking.current = true;
    try {
      const picked = await window.stark.pickFiles();
      if (picked.length) onAddAttachments(picked);
    } catch {
      onShowToast?.(t("选择文件失败，请重试。"));
    } finally {
      picking.current = false;
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (desktopModifier(e) && !e.shiftKey && e.key.toLowerCase() === "u" && !document.querySelector("dialog[open]") &&
          !(e.target instanceof Element && e.target !== textareaRef.current && e.target.closest("input,textarea,.side-chat-pane"))) {
        e.preventDefault();
        if (!e.repeat && !composing.current) void pickFiles();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAddAttachments, onShowToast]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const voiceStartAtRef = useRef<number>(0);
  const voiceTranscriptRef = useRef<string>("");
  const captureId = useRef(0);
  const voiceSend = useRef<string | null>(null);
  const voiceActiveRef = useRef<boolean>(false);
  voiceActiveRef.current = voiceActive;

  const normalizedVoice = normalizeVoiceConfig(voiceConfig);

  const stopVoiceCapture = (saveClip = true) => {
    captureId.current++;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    const startedAt = voiceStartAtRef.current;
    const finalTranscript = applyVoiceDictionary(
      voiceTranscriptRef.current.trim(),
      normalizedVoice.dictionary
    );

    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.onstop = () => {
          const blobs = audioChunksRef.current;
          audioChunksRef.current = [];
          const durMs = startedAt ? Math.max(0, Date.now() - startedAt) : 0;
          if (saveClip && blobs.length > 0 && durMs >= 400) {
            const blob = new Blob(blobs, { type: recorder.mimeType || "audio/webm" });
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === "string") {
                window.stark
                  .voiceSaveRecording({
                    audioDataUrl: reader.result,
                    durationMs: durMs,
                    transcript: finalTranscript,
                  })
                  .catch(() => {});
              }
            };
            reader.readAsDataURL(blob);
          }
        };
        recorder.stop();
      } catch {
        audioChunksRef.current = [];
      }
    } else {
      audioChunksRef.current = [];
    }

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (normalizedVoice.pauseMediaOnDictation) {
      window.stark.voiceResumeMedia().catch(() => {});
    }
    setVoiceActive(false);
  };

  useEffect(() => () => stopVoiceCapture(false), []);

  const startVoiceCapture = async () => {
    const id = ++captureId.current;
    setPopover("none");
    setVoiceTranscript("");
    voiceTranscriptRef.current = "";
    voiceStartAtRef.current = Date.now();
    audioChunksRef.current = [];
    setVoiceActive(true);

    if (normalizedVoice.pauseMediaOnDictation) {
      window.stark.voicePauseMedia().catch(() => {});
    }

    const effectiveSpeechLang =
      normalizedVoice.language && normalizedVoice.language !== "auto"
        ? getLanguageMeta(normalizedVoice.language).speechLang
        : voiceLang;

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = effectiveSpeechLang;
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event: any) => {
          if (id !== captureId.current) return;
          let txt = "";
          for (let i = 0; i < event.results.length; i++) {
            txt += event.results[i][0].transcript;
          }
          const corrected = applyVoiceDictionary(txt, normalizedVoice.dictionary);
          voiceTranscriptRef.current = corrected;
          setVoiceTranscript(corrected);
        };
        rec.start();
        recognitionRef.current = rec;
      } catch {
        // ignore
      }
    }

    try {
      const audioConstraint: MediaTrackConstraints | boolean =
        normalizedVoice.microphoneId && normalizedVoice.microphoneId !== "default"
          ? { deviceId: { exact: normalizedVoice.microphoneId } }
          : true;
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      } catch {
        if (id !== captureId.current || audioConstraint === true) throw new Error();
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      if (id !== captureId.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      mediaStreamRef.current = stream;

      if (typeof MediaRecorder !== "undefined") {
        try {
          const rec = new MediaRecorder(stream);
          rec.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
          };
          rec.start(250);
          mediaRecorderRef.current = rec;
        } catch {
          // ignore if MediaRecorder unsupported
        }
      }

      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const bars: number[] = [];
        for (let i = 0; i < 56; i++) {
          const v = data[i % data.length] || 0;
          bars.push(Math.max(2, Math.round((v / 255) * 24)));
        }
        setVoiceBars(bars);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      if (id !== captureId.current) return;
      setVoiceBars(Array(56).fill(3));
      if (!recognitionRef.current) {
        stopVoiceCapture(false);
        onShowToast?.(t("无法启动语音输入，请检查麦克风权限。"));
      }
    }
  };

  // Trigger voice dictation toggle via keyboard shortcut (e.g. ⇧⌘D or global macOS shortcut)
  const prevVoiceNonceRef = useRef<number>(voiceToggleNonce);
  useEffect(() => {
    if (voiceToggleNonce === prevVoiceNonceRef.current) return;
    prevVoiceNonceRef.current = voiceToggleNonce;
    if (!voiceEnabled) return;
    if (voiceActiveRef.current) {
      const txt = applyVoiceDictionary(voiceTranscriptRef.current.trim(), normalizedVoice.dictionary);
      stopVoiceCapture(true);
      if (txt) onChange(value ? `${value} ${txt}` : txt);
    } else {
      startVoiceCapture();
    }
  }, [voiceToggleNonce]);

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (items) {
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          e.preventDefault();
          const file = item.getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          const failed = () => onShowToast?.(t("粘贴图片失败，请重试。"));
          reader.onerror = failed;
          reader.onload = async () => {
            if (typeof reader.result === "string") {
              const saved = await window.stark.saveSketch(reader.result).catch(() => null);
              if (saved?.path) onAddAttachments([saved.path]);
              else failed();
            }
          };
          reader.readAsDataURL(file);
          return;
        }
      }
    }

    if (powertoolsEnabled && powertoolsConfig?.longPasteToFile) {
      const plain = e.clipboardData?.getData("text/plain") || "";
      const threshold = Math.max(500, Number(powertoolsConfig.longPasteThreshold) || 4000);
      if (plain.length >= threshold) {
        e.preventDefault();
        const el = e.currentTarget;
        const { selectionStart, selectionEnd } = el;
        const saved = await window.stark.powertoolsSavePaste(plain).catch(() => null);
        if (saved?.ok && saved.path) {
          onAddAttachments([saved.path]);
          onShowToast?.(`超长文本（${plain.length} 字符）已自动转为 .txt 附件`);
        } else if (el === textareaRef.current && draftSetter.current === onChange && el.value === value) {
          el.setRangeText(plain, selectionStart, selectionEnd, "end");
          onChange(el.value);
          onShowToast?.(t("转为附件失败，已粘贴原文。"));
        } else {
          onShowToast?.(t("转为附件失败，草稿已更改，请重新粘贴。"));
        }
      }
    }
  };

  const activeApproval = APPROVAL_OPTIONS.find((a) => a.id === approvalMode) || APPROVAL_OPTIONS[0];
  const triggerSend = (invertFollowUp = false) => {
    if (disabled) return;
    if (!value.trim() && attachments.length === 0 && quotes.length === 0) return;
    if (isRunning) {
      const effectiveMode: FollowUpMode = invertFollowUp
        ? followUpMode === "queue"
          ? "steer"
          : "queue"
        : followUpMode;
      if (effectiveMode === "steer") {
        onSteerMessage?.(value.trim());
      } else {
        onQueueMessage?.(value.trim());
      }
      return;
    }
    onSend({ attachments, planMode, goalMode });
  };

  // Wait for the controlled draft and its send callback to agree on the text.
  useEffect(() => {
    if (voiceActive || voiceSend.current === null) return;
    const expected = voiceSend.current;
    voiceSend.current = null;
    if (expected === value) triggerSend();
  }, [voiceActive, value]);

  const insertFileMention = (relPath: string) => {
    const next = value.replace(/(^|\s)@([^\s@]*)$/, `$1@${relPath} `);
    onChange(next);
    setHasMention(false);
    setMentionMatches([]);
    textareaRef.current?.focus();
  };

  const pct =
    contextTotalTokens > 0
      ? Math.min(100, Math.round((contextUsedTokens / contextTotalTokens) * 100))
      : 0;
  const r = 6.5;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - Math.max(0.05, pct / 100));

  const filteredProjects = projects.filter(
    (p) => !projectFilter.trim() || baseName(p).toLowerCase().includes(projectFilter.toLowerCase())
  );

  if (voiceActive) {
    return (
      <div className="composer-outer">
        <div className="voice-capsule">
          <button
            className="icon-btn"
            style={{ border: "1px solid var(--border-subtle)" }}
            onClick={() => {
              stopVoiceCapture();
              setVoiceTranscript("");
            }}
            title={t("取消语音")}
          >
            <X size={15} />
          </button>

          <div className="voice-wave" title={voiceTranscript || t("正在聆听...")}>
            {voiceBars.map((h, i) => (
              <span key={i} className="voice-bar" style={{ height: `${h}px` }} />
            ))}
          </div>

          {voiceTranscript && (
            <span
              style={{
                maxWidth: 180,
                fontSize: 12,
                color: "var(--text-secondary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {voiceTranscript}
            </span>
          )}

          <button
            className="icon-btn"
            style={{ border: "1px solid var(--border-subtle)" }}
            onClick={() => {
              const txt = voiceTranscript.trim();
              stopVoiceCapture();
              if (txt) onChange(value ? `${value} ${txt}` : txt);
            }}
            title={t("停止并填入输入框")}
          >
            <Square size={11} fill="currentColor" />
          </button>

          <button
            type="button"
            className="om-action-btn has-input"
            onClick={() => {
              const txt = voiceTranscript.trim();
              stopVoiceCapture();
              if (txt) {
                const next = value ? value + " " + txt : txt;
                voiceSend.current = next;
                onChange(next);
              }
            }}
            title={t("停止并发送")}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="19" x2="12" y2="5" />
              <polyline points="5 12 12 5 19 12" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  const hasTelemetryData = Boolean(
    !isNewChat &&
      (contextUsedTokens > 0 ||
        sessionUsage?.usage ||
        messages.some((m) => m.role === "assistant" && typeof m.durationMs === "number" && m.durationMs > 0))
  );
  const showPowertoolsToolbar = Boolean(
    powertoolsEnabled &&
      ((powertoolsConfig?.composerGitBar && Boolean(activeCwd)) ||
        (powertoolsConfig?.composerTelemetry && hasTelemetryData))
  );

  return (
    <div className="composer-outer">
      <div className="composer-stack" ref={wrapRef}
        onKeyDown={(event) => {
          if (event.key === "Escape" && popover === "engine") {
            setPopover("none");
            engineButton.current?.focus();
          }
        }}>
        {engineError && (
          <div className="engine-alert" role="alert">
            <span>{engineError}</span>
            <button type="button" className="btn-secondary" onClick={onRefreshEngine}>
              <RefreshCw size={13} /> {t("刷新")}
            </button>
          </div>
        )}
        {/* Powertools Auxiliary Strip — placed ABOVE env-tray so env-tray stays flush with composer-box (zero gap!) */}
        {showPowertoolsToolbar && (
          <div className="pt-composer-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {powertoolsConfig?.composerGitBar && (
                <ComposerGitBranchBar cwd={activeCwd} onBranchSwitched={onBranchSwitched} />
              )}
            </div>
            {powertoolsConfig?.composerTelemetry && hasTelemetryData && (
              <ComposerTelemetryPill
                sessionUsage={sessionUsage}
                messages={messages}
                contextUsed={contextUsedTokens}
                contextTotal={contextTotalTokens}
              />
            )}
          </div>
        )}

        {/* Screenshots 1, 2, 3: Top Attached Environment & Project Tray on New Chat */}
        {isNewChat && (
          <div className="composer-env-tray">
            <div style={{ position: "relative" }}>
              <button
                className={`env-tray-pill ${popover === "location" ? "active" : ""}`}
                onClick={() => setPopover((p) => (p === "location" ? "none" : "location"))}
              >
                {execMode === "worktree" ? <GitFork size={14} /> : <Laptop size={14} />}
                <span>{execMode === "worktree" ? "Worktree" : t("此计算机")}</span>
              </button>

              {popover === "location" && (
                <div className="popover-menu above" style={{ left: 0, width: 248, padding: 8 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "4px 8px 8px",
                      borderBottom: "1px solid var(--border-subtle)",
                      marginBottom: 6,
                    }}
                  >
                    <Search size={13.5} style={{ color: "var(--text-muted)" }} />
                    <input
                      autoFocus
                      className="sidebar-search-input"
                      placeholder={t("工作位置")}
                      value={locationFilter}
                      onChange={(e) => setLocationFilter(e.target.value)}
                    />
                  </div>
                  {(
                    [
                      { id: "local" as const, label: t("此计算机"), icon: <Laptop size={14.5} /> },
                      { id: "worktree" as const, label: t("隔离 Worktree"), icon: <GitFork size={14.5} /> },
                    ]
                  )
                    .filter((item) => !locationFilter.trim() || item.label.toLowerCase().includes(locationFilter.trim().toLowerCase()))
                    .map((item) => (
                      <button
                        key={item.id}
                        className="menu-item"
                        style={{
                          background: execMode === item.id ? "var(--bg-surface)" : undefined,
                        }}
                        onClick={() => {
                          onSelectExecMode(item.id);
                          setPopover("none");
                        }}
                      >
                        <span className="menu-item-left">
                          {item.icon}
                          <span>{item.label}</span>
                        </span>
                        {execMode === item.id && <Check size={14} />}
                      </button>
                    ))}
                </div>
              )}
            </div>

            <div style={{ position: "relative" }}>
              <button
                className={`env-tray-pill ${!selectedProject ? "muted" : ""} ${popover === "project" ? "active" : ""}`}
                onClick={() => setPopover((p) => (p === "project" ? "none" : "project"))}
              >
                <Folder size={14} />
                <span>{selectedProject ? baseName(selectedProject) : t("选择项目")}</span>
              </button>

              {popover === "project" && (
                <div className="popover-menu above" style={{ left: 0, width: 276, padding: 8 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "4px 8px 8px",
                      borderBottom: "1px solid var(--border-subtle)",
                      marginBottom: 6,
                    }}
                  >
                    <Search size={13.5} style={{ color: "var(--text-muted)" }} />
                    <input
                      autoFocus
                      className="sidebar-search-input"
                      placeholder={t("搜索项目")}
                      value={projectFilter}
                      onChange={(e) => setProjectFilter(e.target.value)}
                    />
                  </div>

                  <div style={{ maxHeight: 220, overflowY: "auto" }}>
                    {filteredProjects.map((p) => {
                      const branch = projectBranches[p];
                      const active = selectedProject === p;
                      return (
                        <button
                          key={p}
                          className="menu-item"
                          style={{ background: active ? "var(--bg-surface)" : undefined }}
                          onClick={() => {
                            onSelectProjectForNewChat(p);
                            setPopover("none");
                          }}
                          title={p}
                        >
                          <span className="menu-item-left" style={{ overflow: "hidden" }}>
                            <Folder size={14.5} style={{ flexShrink: 0, color: "var(--text-secondary)" }} />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {baseName(p)}
                            </span>
                            {branch && (
                              <span style={{ fontSize: 12, color: "var(--text-muted)", flexShrink: 0 }}>
                                {branch}
                              </span>
                            )}
                          </span>
                          {active && <Check size={14} />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="menu-divider" />

                  <button
                    className="menu-item"
                    onClick={() => {
                      setPopover("none");
                      onAddNewProject();
                    }}
                  >
                    <span className="menu-item-left">
                      <Plus size={14.5} />
                      <span>{t("新建项目")}</span>
                    </span>
                  </button>

                  <button
                    className="menu-item"
                    onClick={() => {
                      onSelectProjectForNewChat(null);
                      setPopover("none");
                    }}
                  >
                    <span className="menu-item-left">
                      <X size={14} />
                      <span>{t("不在项目中工作")}</span>
                    </span>
                    {selectedProject === null && <Check size={14} />}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Exact Codex Images 3-5 Queued Messages Tray tucked flush behind Composer Box */}
        {!isNewChat && queuedMessages.length > 0 && (
          <div className="composer-queue-tray">
            {queuedMessages.map((item) => {
              const menuOpen = queueMenu?.id === item.id;
              return (
                <div key={item.id} className="queue-tray-row">
                  <div className="queue-tray-left" title={item.text}>
                    <span className="queue-tray-icon">
                      <CodexQueueTurnIcon size={15} />
                    </span>
                    <span className="queue-tray-text">{item.text}</span>
                  </div>

                  <div className="queue-tray-right">
                    {onSteerQueuedNow && (
                      <div className="queue-steer-wrap">
                        <button
                          type="button"
                          className="queue-steer-btn"
                          onClick={() => {
                            setQueueMenu(null);
                            onSteerQueuedNow(item.id);
                          }}
                        >
                          <CornerDownRight size={13.5} strokeWidth={1.75} />
                          <span>{t("引导")}</span>
                        </button>
                        <div className="queue-steer-tooltip" role="tooltip">
                          {t("提交，但不中断模型运行")}
                        </div>
                      </div>
                    )}

                    {onRemoveQueuedMessage && (
                      <button
                        type="button"
                        className="queue-icon-btn"
                        onClick={() => {
                          setQueueMenu(null);
                          onRemoveQueuedMessage(item.id);
                        }}
                        title={t("删除")}
                      >
                        <Trash2 size={14} strokeWidth={1.65} />
                      </button>
                    )}

                    <button
                      type="button"
                      className={`queue-icon-btn ${menuOpen ? "open" : ""}`}
                      onClick={(e) => {
                        if (menuOpen) {
                          setQueueMenu(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        setQueueMenu({
                          id: item.id,
                          text: item.text,
                          top: rect.bottom + 6,
                          right: Math.max(12, window.innerWidth - rect.right),
                        });
                      }}
                      title={t("更多")}
                    >
                      <MoreHorizontal size={15} strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {queueMenu &&
          ReactDOM.createPortal(
            <div
              ref={queueMenuRef}
              className="queue-more-menu"
              style={{ position: "fixed", top: `${queueMenu.top}px`, right: `${queueMenu.right}px` }}
            >
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  const cur = queueMenu;
                  setQueueMenu(null);
                  if (onEditQueuedMessage) {
                    onEditQueuedMessage(cur.id);
                  } else {
                    onChange(cur.text);
                    onRemoveQueuedMessage?.(cur.id);
                  }
                  textareaRef.current?.focus();
                }}
              >
                <span className="menu-item-left">
                  <Pencil size={14.5} strokeWidth={1.7} />
                  <span>{t("编辑消息")}</span>
                </span>
              </button>

              {onOpenQueuedInSideChat && (
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    const cur = queueMenu;
                    setQueueMenu(null);
                    onOpenQueuedInSideChat(cur.id);
                  }}
                >
                  <span className="menu-item-left">
                    <MessageCircle size={14.5} strokeWidth={1.7} />
                    <span>{t("在侧边聊天中打开")}</span>
                  </span>
                </button>
              )}

              {onDisableQueueMode && (
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    setQueueMenu(null);
                    onDisableQueueMode();
                  }}
                >
                  <span className="menu-item-left">
                    <CodexQueueTurnIcon size={15} />
                    <span>{t("关闭排队")}</span>
                  </span>
                </button>
              )}
            </div>,
            document.body
          )}

        {/* Main Rounded White Composer Box */}
        <div className={`composer-box ${isRunning ? "pt-running" : ""}`}>
          {powertoolsEnabled && powertoolsConfig?.composerBeam && isRunning && (
            <div className="pt-composer-beam-overlay" aria-hidden="true" />
          )}
          {hasMention && mentionMatches.length > 0 && (
            <div className="popover-menu above" style={{ left: 12, width: 340 }}>
              <div style={{ padding: "4px 10px", fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>
                {t("引用工作区文件")}
              </div>
              {mentionMatches.map((f) => (
                <button
                  key={f}
                  className="menu-item"
                  style={{ fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 12, padding: "6px 10px" }}
                  onClick={() => insertFileMention(f)}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {popover === "add" && (
            <div className="popover-menu above" style={{ left: 0, width: 320, maxHeight: 380, overflowY: "auto" }}>
              <div style={{ padding: "4px 10px", fontSize: 12, color: "var(--text-muted)" }}>{t("添加")}</div>
              <button
                className="menu-item"
                onClick={() => {
                  setPopover("none");
                  void pickFiles();
                }}
              >
                <span className="menu-item-left">
                  <Paperclip size={15} />
                  <span>{t("文件和文件夹")}</span>
                </span>
                <span className="shortcut-hint">{shortcut("⌘U")}</span>
              </button>

              <button
                className="menu-item"
                onClick={() => {
                  sliderGoal.current = false;
                  setGoalMode((v) => !v);
                  setPopover("none");
                }}
              >
                <span className="menu-item-left">
                  <Target size={15} />
                  <span>{t("目标")}</span>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("设置要持续追求的目标")}</span>
                </span>
                {goalMode && <Check size={14} />}
              </button>

              <button
                className="menu-item"
                onClick={() => {
                  setPlanMode((v) => !v);
                  setPopover("none");
                }}
              >
                <span className="menu-item-left">
                  <Lightbulb size={15} />
                  <span>{t("计划模式")}</span>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("开启计划模式")}</span>
                </span>
                {planMode && <Check size={14} />}
              </button>

              <button
                className="menu-item"
                onClick={() => {
                  setPopover("none");
                  onOpenSketch();
                }}
              >
                <span className="menu-item-left">
                  <PenTool size={15} style={{ color: "#14b8a6" }} />
                  <span>{t("绘图")}</span>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("绘制草图")}</span>
                </span>
              </button>

              {(plugins.length > 0 || skills.length > 0) && (
                <>
                  <div className="menu-divider" />
                  <div style={{ padding: "4px 10px", fontSize: 12, color: "var(--text-muted)" }}>
                    {t("已安装的技能与插件")}
                  </div>
                  {skills.slice(0, 8).map((sk) => (
                    <button
                      key={sk.name}
                      className="menu-item"
                      onClick={() => {
                        onChange(value ? `${value} /${sk.name} ` : `/${sk.name} `);
                        setPopover("none");
                        textareaRef.current?.focus();
                      }}
                    >
                      <span className="menu-item-left" style={{ overflow: "hidden" }}>
                        <Sparkles size={14} style={{ color: "var(--accent-blue)", flexShrink: 0 }} />
                        <span style={{ fontWeight: 500, flexShrink: 0 }}>{sk.name}</span>
                        {sk.description && (
                          <span
                            style={{
                              fontSize: 11.5,
                              color: "var(--text-muted)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {sk.description}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}

          {popover === "engine" && onSelectEngine && (
            <div className="popover-menu above engine-menu" role="group" aria-label={zh ? "选择引擎" : "Select engine"}>
              <div className="engine-caption">{zh ? "对话引擎" : "Chat engine"}</div>
              {(["grok", "codex"] as const).map((id) => (
                <button key={id} type="button" className="menu-item" data-engine={id} autoFocus={id === engine}
                  aria-pressed={engine === id} onClick={() => {
                    setPopover("none");
                    onSelectEngine(id);
                    textareaRef.current?.focus();
                  }}>
                  <EngineLogo engine={id} wordmark />
                  <span className="engine-option">
                    <span className="engine-name">
                      {engineNames[id]}
                      {engine === id && <Check aria-hidden size={16} />}
                    </span>
                    <span className="engine-guide">{engineGuide[id][zh ? "zh" : "en"]}</span>
                  </span>
                </button>
              ))}
              <div className="menu-divider" />
              <div className="engine-caption">
                {isNewChat
                  ? zh ? "新聊天默认使用所选引擎。" : "New chats will use the selected engine."
                  : zh ? "切换后会在同一项目新建聊天。原对话保留，聊天记录不会带入新对话。" : "Switching starts a new chat in this project. Your original chat stays here and its history won’t carry over."}
              </div>
              {engine === "codex" && codexInfo?.running && !engineError && (
                <div className="engine-details" title={codexInfo.binaryPath}>
                  <span>
                    {zh ? "已连接" : "Connected"}
                    {codexInfo.account && " · "}
                    {codexInfo.account === "chatgpt" ? "ChatGPT" : codexInfo.account === "apiKey"
                      ? "API key" : codexInfo.account}
                  </span>
                  <button type="button" className="icon-btn" title={t("刷新")}
                    onClick={() => { setPopover("none"); onRefreshEngine?.(); }}>
                    <RefreshCw size={13} />
                  </button>
                </div>
              )}
            </div>
          )}
          {engine === "grok" && popover === "approval" && (
            <div className="popover-menu above" style={{ left: 26, width: 344, padding: "10px 8px" }}>
              <div style={{ padding: "2px 10px 8px", fontSize: 12.5, color: "var(--text-muted)" }}>
                {t("应如何批准 S.T.A.R.K. 操作?")}
              </div>
              {APPROVAL_OPTIONS.map((opt) => {
                const selected = opt.id === approvalMode;
                const isFull = opt.id === "full";
                return (
                  <button
                    key={opt.id}
                    className="menu-item"
                    style={{
                      alignItems: "center",
                      padding: "9px 10px",
                      color: isFull ? "var(--access-full-fg)" : "var(--text-primary)",
                    }}
                    onClick={() => {
                      onSelectApprovalMode(opt.id);
                      setPopover("none");
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{t(opt.title)}</div>
                      <div
                        style={{
                          fontSize: 12,
                          color: isFull ? "var(--access-full-fg)" : "var(--text-secondary)",
                          opacity: isFull ? 0.85 : 1,
                          marginTop: 1,
                        }}
                      >
                        {t(opt.desc)}
                      </div>
                    </div>
                    {selected && <Check size={15} style={{ flexShrink: 0 }} />}
                  </button>
                );
              })}
            </div>
          )}

          {/* Codex Single-Line Quote Pills (Images 3 & 5: single-line pill, hover X at top-right, NO hover detail card) */}
          {quotes.length > 0 && (
            <div className="composer-quotes-strip">
              {quotes.map((q) => {
                const label = (q.comment || q.quoteText || "").replace(/\s+/g, " ").trim();
                return (
                  <div key={q.id} className="composer-quote-pill">
                    <MessageSquareText
                      size={15}
                      strokeWidth={1.65}
                      className="composer-quote-pill-icon"
                    />
                    <span className="composer-quote-pill-text">
                      {label || t("引用片段")}
                    </span>
                    <button
                      type="button"
                      className="composer-quote-dismiss"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveQuote?.(q.id);
                      }}
                      aria-label={t("删除")}
                    >
                      <X size={11.5} strokeWidth={2.5} />
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                className="composer-quotes-more-btn"
                onClick={() => {
                  for (const q of quotes) onRemoveQuote?.(q.id);
                }}
                title={t("清空全部引用")}
              >
                <MoreHorizontal size={16} strokeWidth={1.8} />
              </button>
            </div>
          )}

          {/* Attachments & mode chips (with image thumbnails!) */}
          {(attachments.length > 0 || planMode || goalMode) && (
            <div className="composer-chips">
              {planMode && (
                <span className="composer-chip" style={{ color: "var(--accent-blue)" }}>
                  <Lightbulb size={12} />
                  计划模式
                  <button style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0, display: "flex" }} onClick={() => setPlanMode(false)}>
                    <X size={11} />
                  </button>
                </span>
              )}
              {goalMode && (
                <span className="composer-chip" style={{ color: "var(--accent-blue)" }}>
                  <Target size={12} />
                  目标模式
                  <button style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0, display: "flex" }} onClick={() => setGoalMode(false)}>
                    <X size={11} />
                  </button>
                </span>
              )}
              {attachments.map((att) => {
                const thumb = attachmentThumbs[att];
                return thumb ? (
                  <div key={att} style={{ position: "relative", display: "inline-flex" }}>
                    <img src={thumb} alt={baseName(att)} className="user-img-thumb" style={{ width: 52, height: 52 }} />
                    <button
                      onClick={() => onRemoveAttachment(att)}
                      style={{
                        position: "absolute",
                        top: -5,
                        right: -5,
                        width: 18,
                        height: 18,
                        borderRadius: 999,
                        border: "none",
                        background: "#18181b",
                        color: "#fff",
                        display: "grid",
                        placeItems: "center",
                        cursor: "pointer",
                      }}
                    >
                      <X size={10} />
                    </button>
                  </div>
                ) : (
                  <span key={att} className="composer-chip" title={att}>
                    <Paperclip size={11.5} />
                    <span>{baseName(att)}</span>
                    <button style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0, display: "flex" }} onClick={() => onRemoveAttachment(att)}>
                      <X size={11} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <textarea
            ref={textareaRef}
            className="composer-textarea"
            placeholder={
              isNewChat
                ? t("随心输入")
                : appMode === "friday"
                  ? t("和 J.A.R.V.I.S. 一起工作")
                  : t("和 S.T.A.R.K. 一起工作")
            }
            value={value}
            onChange={(e) => {
              let next = e.target.value;
              if (smartPunctuation && next.length > value.length && !next.includes("`")) {
                next = next
                  .replace(/\.\.\.$/g, "…")
                  .replace(/--$/g, "—")
                  .replace(/->$/g, "→")
                  .replace(/<-$/g, "←")
                  .replace(/!=$/g, "≠")
                  .replace(/<=$/g, "≤")
                  .replace(/>=$/g, "≥");
              }
              onChange(next);
            }}
            onPaste={handlePaste}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={() => { composing.current = false; }}
            onBlur={() => { composing.current = false; }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !composing.current) {
                e.preventDefault();
                if (e.keyCode === 229 || e.repeat) return;
                triggerSend(Boolean(e.metaKey || e.ctrlKey));
              }
            }}
          />

          <div className="composer-footer">
            <div className="composer-left">
              <button
                className={`composer-plus-btn ${popover === "add" ? "open" : ""}`}
                onClick={() => setPopover((p) => (p === "add" ? "none" : "add"))}
                title={t("添加文件、模式或技能")}
              >
                <Plus size={16} />
              </button>

              {onSelectEngine && (
                <button ref={engineButton} type="button" disabled={engineLocked}
                  className="engine-trigger" aria-expanded={popover === "engine"}
                  title={zh ? "选择引擎" : "Select engine"}
                  onClick={() => setPopover((p) => p === "engine" ? "none" : "engine")}>
                  <EngineLogo engine={engine} />
                  <span>{engineNames[engine]}</span>
                  {engine === "codex" && !codexInfo ? <Loader2 className="spin" size={13} /> : <ChevronDown size={13} />}
                </button>
              )}
              {engine === "grok" && <button
                className={`access-pill-btn ${approvalMode === "full" ? "full" : ""} ${popover === "approval" ? "open" : ""}`}
                onClick={() => setPopover((p) => (p === "approval" ? "none" : "approval"))}
                title={t("默认操作审批策略")}
              >
                {t(activeApproval.shortLabel)}
              </button>}
            </div>

            <div className="composer-right">
              {/* Screenshot 4: Context Usage Ring + Dark Hover Tooltip (shown in active chat) */}
              {!isNewChat && (
                <div
                  className="ctx-ring-wrap"
                  onMouseEnter={() => setCtxHover(true)}
                  onMouseLeave={() => setCtxHover(false)}
                >
                  <svg width="18" height="18" viewBox="0 0 18 18" style={{ transform: "rotate(-90deg)" }}>
                    <circle cx="9" cy="9" r={r} fill="none" stroke="var(--border-strong)" strokeWidth="2.1" />
                    <circle
                      cx="9"
                      cy="9"
                      r={r}
                      fill="none"
                      stroke="var(--text-secondary)"
                      strokeWidth="2.1"
                      strokeDasharray={circ}
                      strokeDashoffset={dashOffset}
                      strokeLinecap="round"
                    />
                  </svg>
                  {ctxHover && (
                    <div className="ctx-tooltip">
                      <div className="ctx-tooltip-label">{t("背景信息窗口：")}</div>
                      <div className="ctx-tooltip-pct">{contextMeasured ? t("{pct}% 已用", { pct }) : t("暂未获取占用量")}</div>
                      <div className="ctx-tooltip-tokens">
                        {t("已用 {used} 标记，共 {total}", {
                          used: contextMeasured ? formatK(contextUsedTokens) : "—",
                          total: formatK(contextTotalTokens),
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {engine === "codex" && !models.length ? null : !models.length && !providerModels?.length && onConfigureModels ? (
                <button type="button" className="btn-secondary" onClick={onConfigureModels}>
                  {t("配置模型")}
                </button>
              ) : <PowerSlider
                sessionKey={sessionKey}
                onEnableGoal={() => {
                  if (!goalMode) sliderGoal.current = true;
                  setGoalMode(true);
                }}
                models={models}
                providerModels={providerModels}
                onSwitchProvider={onSwitchProvider}
                selectedModel={selectedModel}
                onSelectModel={onSelectModel}
                reasoningEffort={reasoningEffort}
                onSelectReasoning={onSelectReasoning}
                subagentBoost={subagentBoost}
                onToggleSubagentBoost={onToggleSubagentBoost}
                disabled={disabled}
              />}

              {voiceEnabled && (
                <button
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={startVoiceCapture}
                  title={t("语音输入")}
                >
                  <Mic size={15} />
                </button>
              )}

              {isRunning ? (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  {(value.trim() || attachments.length > 0 || quotes.length > 0) && (
                    <button
                      type="button"
                      className="om-action-btn has-input"
                      onClick={() => triggerSend(false)}
                      title={
                        followUpMode === "queue"
                          ? shortcut(t("加入队列 (Enter) · ⌘↵ 立即引导"))
                          : shortcut(t("引导当前运行 (Enter) · ⌘↵ 加入队列"))
                      }
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="12" y1="19" x2="12" y2="5" />
                        <polyline points="5 12 12 5 19 12" />
                      </svg>
                    </button>
                  )}
                  <button
                    type="button"
                    className="om-action-btn responding"
                    onClick={e => { if (e.detail < 2) onCancel(); }}
                    title={t("停止生成")}
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="6" width="12" height="12" rx="2" />
                    </svg>
                  </button>
                </div>
              ) : !value.trim() && attachments.length === 0 && quotes.length === 0 ? (
                <button
                  type="button"
                  className={`om-action-btn ${disabled ? "disabled" : "idle"}`}
                  disabled={disabled}
                  onClick={() => textareaRef.current?.focus()}
                  title={
                    appMode === "friday"
                      ? t("J.A.R.V.I.S. 已就绪 · 输入后按 Enter 发送")
                      : t("S.T.A.R.K. 已就绪 · 输入后按 Enter 发送")
                  }
                >
                  {disabled ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="12" y1="19" x2="12" y2="5" />
                      <polyline points="5 12 12 5 19 12" />
                    </svg>
                  ) : (
                    <img
                      className="om-action-idle-icon"
                      src={ottyFaceUrl}
                      alt=""
                      aria-hidden="true"
                    />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  className={`om-action-btn ${disabled ? "disabled" : "has-input"}`}
                  disabled={disabled}
                  onClick={() => triggerSend(false)}
                  title={t("发送 (Enter)")}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="19" x2="12" y2="5" />
                    <polyline points="5 12 12 5 19 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
