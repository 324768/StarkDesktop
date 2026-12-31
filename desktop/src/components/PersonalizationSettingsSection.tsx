import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Eye,
  FolderOpen,
  Laptop,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type {
  AgentsMdPayload,
  BaseStyleTone,
  DesktopState,
  FrequencyLevel,
  MemorySummaryPayload,
  PersonalizationConfig,
  ReferencePhotosPayload,
  SavedMemoryItem,
} from "../types";
import { CodexMarkdown } from "./CodexMarkdown";
import { useI18n } from "../i18n";

interface PersonalizationSettingsSectionProps {
  desktopState: DesktopState;
  activeCwd: string;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onSubViewChange?: (isSubView: boolean) => void;
  onShowToast?: (msg: string) => void;
}

export const DEFAULT_PERSONALIZATION_CONFIG: PersonalizationConfig = {
  memoryEnabled: true,
  localMemoryHost: "local",
  localMemoryEnabled: false,
  localMemoryFromToolChats: true,
  referenceWritingStyle: false,
  referencePhoto: null,
  fullBodyReferencePhoto: null,
  baseStyle: "default",
  warmth: "default",
  enthusiasm: "default",
  emojis: "default",
  visualResponses: "default",
  headersAndLists: "default",
  chatInstructions: "",
  nickname: "",
  occupation: "",
  moreAboutYou: "",
  workspaceInstructions: "",
  quickAnswers: true,
  personalizedSuggestions: true,
  referenceRecordingHistory: true,
  webSearch: true,
  starkVoiceEnabled: true,
  workspaceFilesSearch: true,
  connectorSearch: true,
};

type PersonalizationSubView =
  | "main"
  | "chat-instructions"
  | "workspace-instructions"
  | "agents-md";

type LearnMoreTopic =
  | "memory"
  | "memory-enable"
  | "memory-search"
  | "local-memory"
  | "custom-instructions"
  | "agents-md"
  | "recording-history";

interface RichToneOption {
  value: BaseStyleTone;
  label: string;
  subtitle: string;
}

const BASE_STYLE_OPTIONS: RichToneOption[] = [
  { value: "default", label: "默认", subtitle: "预设风格和语调" },
  { value: "professional", label: "专业可靠", subtitle: "精雕细琢" },
  { value: "friendly", label: "亲和友善", subtitle: "温和健谈" },
  { value: "candid", label: "直言不讳", subtitle: "直率乐观" },
  { value: "quirky", label: "天马行空", subtitle: "趣味幻想" },
  { value: "efficient", label: "高效务实", subtitle: "简练直白" },
  { value: "cynical", label: "吐槽达人", subtitle: "犀利毒舌" },
];

const FREQUENCY_OPTIONS: Array<{ value: FrequencyLevel; label: string }> = [
  { value: "more", label: "更多" },
  { value: "default", label: "默认" },
  { value: "less", label: "更少" },
];

function formatBytesShort(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export const PersonalizationSettingsSection: React.FC<PersonalizationSettingsSectionProps> = ({
  desktopState,
  activeCwd,
  onUpdateState,
  onSubViewChange,
  onShowToast,
}) => {
  const { t } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);

  const cfg = useMemo<PersonalizationConfig>(() => {
    const raw: Partial<PersonalizationConfig> = desktopState.personalization || {};
    return {
      ...DEFAULT_PERSONALIZATION_CONFIG,
      ...raw,
      chatInstructions:
        raw.chatInstructions !== undefined
          ? raw.chatInstructions
          : desktopState.customInstructions || "",
    };
  }, [desktopState.personalization, desktopState.customInstructions]);

  const [subView, setSubView] = useState<PersonalizationSubView>("main");
  const [openMenu, setOpenMenu] = useState<string>("none");

  // Reference photos state
  const [photos, setPhotos] = useState<ReferencePhotosPayload>({
    portrait: null,
    fullbody: null,
  });
  const [photoError, setPhotoError] = useState<{ portrait: boolean; fullbody: boolean }>({
    portrait: false,
    fullbody: false,
  });
  const [photoBusy, setPhotoBusy] = useState<"portrait" | "fullbody" | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ title: string; dataUrl: string } | null>(
    null
  );

  // Memory Summary Modal (Image 10)
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [memorySummary, setMemorySummary] = useState<MemorySummaryPayload | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryQuery, setSummaryQuery] = useState("");
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>(null);

  // Saved Memories Modal
  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [savedMemories, setSavedMemories] = useState<SavedMemoryItem[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedSearch, setSavedSearch] = useState("");
  const [newMemoryDraft, setNewMemoryDraft] = useState("");
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState("");

  // Delete Local Memory Confirm Modal
  const [deleteLocalModalOpen, setDeleteLocalModalOpen] = useState(false);
  const [deletingLocal, setDeletingLocal] = useState(false);

  // Learn More Modal
  const [learnMoreTopic, setLearnMoreTopic] = useState<LearnMoreTopic | null>(null);

  // Sub-view 1: S.T.A.R.K. Chat Custom Instructions Draft (Image 5)
  const [chatInstrDraft, setChatInstrDraft] = useState("");
  const [nicknameDraft, setNicknameDraft] = useState("");
  const [occupationDraft, setOccupationDraft] = useState("");
  const [moreAboutDraft, setMoreAboutDraft] = useState("");

  // Sub-view 2: Workspace / Cloud Custom Instructions Draft (Image 6)
  const [workspaceInstrDraft, setWorkspaceInstrDraft] = useState("");

  // Sub-view 3: AGENTS.md Editor (Image 7)
  const [agentsData, setAgentsData] = useState<AgentsMdPayload | null>(null);
  const [agentsDraft, setAgentsDraft] = useState("");
  const [agentsInitial, setAgentsInitial] = useState("");
  const [agentsSourceMode, setAgentsSourceMode] = useState(false);
  const [agentsPreviewMode, setAgentsPreviewMode] = useState(false);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentsSaving, setAgentsSaving] = useState(false);

  useEffect(() => {
    onSubViewChange?.(subView !== "main");
    return () => {
      onSubViewChange?.(false);
    };
  }, [subView, onSubViewChange]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (openMenu === "none") return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu("none");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu("none");
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  const loadPhotos = useCallback(async (kind?: "portrait" | "fullbody") => {
    try {
      const res = await window.stark.personalizationListPhotos();
      setPhotos({
        portrait: res?.portrait || null,
        fullbody: res?.fullbody || null,
      });
      setPhotoError((prev) => ({
        portrait: kind === "fullbody" ? prev.portrait : false,
        fullbody: kind === "portrait" ? prev.fullbody : false,
      }));
    } catch {
      setPhotoError((prev) => ({
        portrait: kind === "fullbody" ? prev.portrait : true,
        fullbody: kind === "portrait" ? prev.fullbody : true,
      }));
    }
  }, []);

  useEffect(() => {
    loadPhotos();
  }, [loadPhotos]);

  const updatePers = useCallback(
    (patch: Partial<PersonalizationConfig>) => {
      const next: PersonalizationConfig = { ...cfg, ...patch };
      const topPatch: Partial<DesktopState> = { personalization: next };
      if ("chatInstructions" in patch) {
        topPatch.customInstructions = next.chatInstructions;
      }
      onUpdateState(topPatch);
    },
    [cfg, onUpdateState]
  );

  // Memory Summary loader
  const loadMemorySummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const data = await window.stark.personalizationGetMemorySummary();
      setMemorySummary(data);
    } catch {
      setMemorySummary(null);
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (summaryModalOpen) {
      loadMemorySummary();
    }
  }, [summaryModalOpen, loadMemorySummary]);

  // Saved Memories loader
  const loadSavedMemories = useCallback(async () => {
    setSavedLoading(true);
    try {
      const list = await window.stark.personalizationListSavedMemories();
      setSavedMemories(Array.isArray(list) ? list : []);
    } catch {
      setSavedMemories([]);
    } finally {
      setSavedLoading(false);
    }
  }, []);

  useEffect(() => {
    if (savedModalOpen) {
      loadSavedMemories();
    }
  }, [savedModalOpen, loadSavedMemories]);

  // Open sub-views
  const openChatInstructions = () => {
    setChatInstrDraft(cfg.chatInstructions || "");
    setNicknameDraft(cfg.nickname || "");
    setOccupationDraft(cfg.occupation || "");
    setMoreAboutDraft(cfg.moreAboutYou || "");
    setSubView("chat-instructions");
  };

  const openWorkspaceInstructions = () => {
    setWorkspaceInstrDraft(cfg.workspaceInstructions || "");
    setSubView("workspace-instructions");
  };

  const openAgentsMd = async () => {
    setSubView("agents-md");
    setAgentsSourceMode(false);
    setAgentsPreviewMode(false);
    setAgentsLoading(true);
    try {
      const res = await window.stark.personalizationReadAgentsMd(activeCwd);
      setAgentsData(res);
      setAgentsDraft(res?.content || "");
      setAgentsInitial(res?.content || "");
    } catch {
      setAgentsData(null);
      setAgentsDraft("");
      setAgentsInitial("");
    } finally {
      setAgentsLoading(false);
    }
  };

  // Reference photo handlers
  const handlePickPhoto = async (kind: "portrait" | "fullbody") => {
    setPhotoBusy(kind);
    try {
      const res = await window.stark.personalizationPickPhoto(kind);
      if (res?.canceled) return;
      if (res?.ok && res.photos) {
        setPhotos(res.photos);
        setPhotoError((p) => ({ ...p, [kind]: false }));
        if (res.state?.personalization) {
          onUpdateState({ personalization: res.state.personalization });
        }
        onShowToast?.(kind === "fullbody" ? t("已更新全身参考照片") : t("已更新参考照片"));
      } else if (res?.error) {
        onShowToast?.(res.error);
      }
    } finally {
      setPhotoBusy(null);
    }
  };

  const handleDeletePhoto = async (kind: "portrait" | "fullbody") => {
    setPhotoBusy(kind);
    try {
      const res = await window.stark.personalizationDeletePhoto(kind);
      if (res?.ok && res.photos) {
        setPhotos(res.photos);
        if (res.state?.personalization) {
          onUpdateState({ personalization: res.state.personalization });
        }
        onShowToast?.(t("已移除参考照片"));
      }
    } finally {
      setPhotoBusy(null);
    }
  };

  // Local memory toggle (syncs to ~/.grok/config.toml)
  const handleToggleLocalMemory = async () => {
    const nextVal = !cfg.localMemoryEnabled;
    updatePers({ localMemoryEnabled: nextVal });
    try {
      await window.stark.personalizationSyncLocalMemory(nextVal);
      onShowToast?.(nextVal ? t("已启用 S.T.A.R.K. 本地记忆") : t("已停用 S.T.A.R.K. 本地记忆"));
    } catch {
      // state patch already persisted
    }
  };

  // Delete all local memories
  const handleConfirmDeleteLocalMemories = async () => {
    setDeletingLocal(true);
    try {
      const res = await window.stark.personalizationDeleteLocalMemories();
      if (res?.summary) setMemorySummary(res.summary);
      setDeleteLocalModalOpen(false);
      onShowToast?.(
        res?.deletedFiles
          ? `${t("已删除全部本地记忆")} (${formatBytesShort(res.freedBytes)})`
          : t("已删除全部本地记忆")
      );
    } finally {
      setDeletingLocal(false);
    }
  };

  // Save handlers for sub-views
  const chatInstrDirty =
    chatInstrDraft !== (cfg.chatInstructions || "") ||
    nicknameDraft !== (cfg.nickname || "") ||
    occupationDraft !== (cfg.occupation || "") ||
    moreAboutDraft !== (cfg.moreAboutYou || "");

  const handleSaveChatInstructions = () => {
    updatePers({
      chatInstructions: chatInstrDraft,
      nickname: nicknameDraft.trim(),
      occupation: occupationDraft.trim(),
      moreAboutYou: moreAboutDraft.trim(),
    });
    onShowToast?.(t("已保存自定义指令"));
    setSubView("main");
  };

  const workspaceInstrDirty = workspaceInstrDraft !== (cfg.workspaceInstructions || "");

  const handleSaveWorkspaceInstructions = () => {
    updatePers({ workspaceInstructions: workspaceInstrDraft });
    onShowToast?.(t("已保存自定义指令"));
    setSubView("main");
  };

  const agentsDirty = agentsDraft !== agentsInitial;

  const handleSaveAgentsMd = async () => {
    setAgentsSaving(true);
    try {
      const res = await window.stark.personalizationWriteAgentsMd(agentsDraft);
      if (res?.ok) {
        setAgentsData((prev) => ({ ...(prev || res), ...res }));
        setAgentsInitial(agentsDraft);
        onShowToast?.(t("已保存 AGENTS.md"));
        setSubView("main");
      } else {
        onShowToast?.(res?.error || t("保存失败"));
      }
    } finally {
      setAgentsSaving(false);
    }
  };

  // Learn more content
  const learnMoreContent = useMemo<Record<LearnMoreTopic, { title: string; body: string }>>(
    () => ({
      memory: {
        title: t("S.T.A.R.K. 记忆"),
        body: t(
          "启用记忆后，S.T.A.R.K. 会结合你保存的偏好、个人背景信息与已记录的长期记忆，在新会话中提供更贴合你习惯的回答。你可以随时在“记忆摘要”或“已保存的记忆”中查看、编辑或删除任意条目。"
        ),
      },
      "memory-enable": {
        title: t("启用记忆"),
        body: t(
          "开启后，S.T.A.R.K. 会自动将已保存的记忆和个人资料摘要注入会话上下文；关闭后，对话将仅依据当前消息与自定义指令作答，不再引用历史记忆。"
        ),
      },
      "memory-search": {
        title: t("搜索查询个性化"),
        body: t(
          "当“启用记忆”和“网页搜索”同时开启时，S.T.A.R.K. 在发起搜索时可能会参考你的常用技术栈、语言偏好或位置背景以提升检索相关性。关闭记忆或网页搜索即可停止此行为。"
        ),
      },
      "local-memory": {
        title: t("S.T.A.R.K. 本地记忆"),
        body: t(
          "本地记忆由 S.T.A.R.K. 本地 Agent 引擎维护，按工作区保存在本机 ~/.grok/memory-v2 目录中，不会上传至第三方记忆服务。切换此开关会同步更新 ~/.grok/config.toml 中的 [memory] 配置。"
        ),
      },
      "custom-instructions": {
        title: t("自定义指令"),
        body: t(
          "自定义指令会作为系统级偏好自动附加到你发起的 S.T.A.R.K. 会话中，适合固定回答语言、代码风格、测试规范或个人职业背景等信息。"
        ),
      },
      "agents-md": {
        title: "AGENTS.md",
        body: t(
          "全局 AGENTS.md 保存在当前计算机的 ~/.grok/AGENTS.md，对本机所有工作区生效。若某个代码仓库根目录或子目录中也存在 AGENTS.md，S.T.A.R.K. 引擎会在对应仓库中自动合并应用。"
        ),
      },
      "recording-history": {
        title: t("参考录音历史记录"),
        body: t(
          "开启后，S.T.A.R.K. 在回复时可参考你在本地语音设置中保留的最近语音转写笔记（存储于 ~/.stark/voice-recordings.json）。关闭后将不再读取这些语音转写记录。"
        ),
      },
    }),
    [t]
  );

  const renderLearnMoreLink = (topic: LearnMoreTopic) => (
    <button
      type="button"
      className="pers-blue-link"
      onClick={(e) => {
        e.stopPropagation();
        setLearnMoreTopic(topic);
      }}
    >
      {t("了解更多")}
    </button>
  );

  const renderFrequencyDropdown = (
    menuId: string,
    value: FrequencyLevel,
    onSelect: (val: FrequencyLevel) => void
  ) => {
    const current = FREQUENCY_OPTIONS.find((o) => o.value === value) || FREQUENCY_OPTIONS[1];
    const isOpen = openMenu === menuId;
    return (
      <div className="popover-anchor">
        <button
          type="button"
          className={`notif-pill-btn pers-select-pill ${isOpen ? "open" : ""}`}
          onClick={() => setOpenMenu(isOpen ? "none" : menuId)}
        >
          <span>{t(current.label)}</span>
          <ChevronDown size={13.5} className="notif-pill-chevron" />
        </button>
        {isOpen && (
          <div className="notif-popover pers-freq-popover" role="listbox">
            {FREQUENCY_OPTIONS.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`notif-popover-item ${selected ? "active" : ""}`}
                  onClick={() => {
                    onSelect(opt.value);
                    setOpenMenu("none");
                  }}
                >
                  <span>{t(opt.label)}</span>
                  {selected && (
                    <Check size={15} strokeWidth={1.9} className="notif-popover-check" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // Memory Summary filtered lists (must stay before any conditional return — Rules of Hooks)
  const filteredTopics = useMemo(() => {
    const list = memorySummary?.topics || [];
    const q = summaryQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.workspace.toLowerCase().includes(q) ||
        item.snippet.toLowerCase().includes(q) ||
        item.fullContent.toLowerCase().includes(q)
    );
  }, [memorySummary, summaryQuery]);

  const filteredSavedMemories = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    if (!q) return savedMemories;
    return savedMemories.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        (m.category || "").toLowerCase().includes(q)
    );
  }, [savedMemories, savedSearch]);

  // =========================================================================
  // SUB-VIEW 1: S.T.A.R.K. 自定义指令 (Image 5 exact 1:1)
  // =========================================================================
  if (subView === "chat-instructions") {
    return (
      <div ref={rootRef} className="pers-subview-shell">
        <div className="pers-subview-topbar">
          <button
            type="button"
            className="pers-subview-back-btn"
            onClick={() => setSubView("main")}
          >
            <ArrowLeft size={15} />
            <span>{t("返回")}</span>
          </button>

          <div className="pers-subview-actions">
            <button
              type="button"
              className="voice-soft-pill"
              onClick={() => setSubView("main")}
            >
              {t("取消")}
            </button>
            <button
              type="button"
              className={`pers-save-pill ${chatInstrDirty ? "active" : ""}`}
              disabled={!chatInstrDirty}
              onClick={handleSaveChatInstructions}
            >
              {t("保存")}
            </button>
          </div>
        </div>

        <div className="pers-subview-scroll">
          <div className="pers-subview-centered">
            <h1 className="settings-page-title">{t("S.T.A.R.K. 自定义指令")}</h1>
            <p className="settings-page-subtitle" style={{ marginBottom: 22 }}>
              {t("为 S.T.A.R.K. 提供适用于所有聊天的额外指令和背景信息。")}{" "}
              {renderLearnMoreLink("custom-instructions")}
            </p>

            <textarea
              autoFocus
              className="pers-instructions-textarea"
              rows={10}
              placeholder={t("例如：回答简洁一些")}
              value={chatInstrDraft}
              onChange={(e) => setChatInstrDraft(e.target.value)}
            />

            <div className="pers-profile-fields">
              <div className="pers-field-group">
                <label className="pers-field-label">{t("昵称")}</label>
                <input
                  type="text"
                  className="pers-field-input"
                  placeholder={t("S.T.A.R.K. 应该怎么称呼你?")}
                  value={nicknameDraft}
                  onChange={(e) => setNicknameDraft(e.target.value)}
                />
              </div>

              <div className="pers-field-group">
                <label className="pers-field-label">{t("职业")}</label>
                <input
                  type="text"
                  className="pers-field-input"
                  placeholder={t("你是做什么的?")}
                  value={occupationDraft}
                  onChange={(e) => setOccupationDraft(e.target.value)}
                />
              </div>

              <div className="pers-field-group">
                <label className="pers-field-label">{t("关于你的更多信息")}</label>
                <input
                  type="text"
                  className="pers-field-input"
                  placeholder={t("希望 S.T.A.R.K. 记住的兴趣、价值观或偏好")}
                  value={moreAboutDraft}
                  onChange={(e) => setMoreAboutDraft(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        {learnMoreTopic && (
          <div className="voice-modal-overlay" onClick={() => setLearnMoreTopic(null)}>
            <div
              className="voice-modal-card"
              style={{ maxWidth: 460 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="voice-modal-header">
                <div className="voice-modal-title">{learnMoreContent[learnMoreTopic].title}</div>
                <button
                  type="button"
                  className="pers-modal-close-square"
                  onClick={() => setLearnMoreTopic(null)}
                >
                  <X size={15} />
                </button>
              </div>
              <p className="settings-row-desc" style={{ marginTop: 4, lineHeight: 1.65 }}>
                {learnMoreContent[learnMoreTopic].body}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // SUB-VIEW 2: Workspace / Cloud 自定义指令 (Image 6 exact 1:1)
  // =========================================================================
  if (subView === "workspace-instructions") {
    return (
      <div ref={rootRef} className="pers-subview-shell">
        <div className="pers-subview-topbar">
          <button
            type="button"
            className="pers-subview-back-btn"
            onClick={() => setSubView("main")}
          >
            <ArrowLeft size={15} />
            <span>{t("返回")}</span>
          </button>

          <div className="pers-subview-actions">
            <button
              type="button"
              className="voice-soft-pill"
              onClick={() => setSubView("main")}
            >
              {t("取消")}
            </button>
            <button
              type="button"
              className={`pers-save-pill ${workspaceInstrDirty ? "active" : ""}`}
              disabled={!workspaceInstrDirty}
              onClick={handleSaveWorkspaceInstructions}
            >
              {t("保存")}
            </button>
          </div>
        </div>

        <div className="pers-subview-scroll">
          <div className="pers-subview-centered">
            <h1 className="settings-page-title">{t("自定义指令")}</h1>
            <p className="settings-page-subtitle" style={{ marginBottom: 22 }}>
              {t("适用于桌面端和网页端的 S.T.A.R.K. Cloud 聊天")}
            </p>

            <textarea
              autoFocus
              className="pers-instructions-textarea pers-instructions-textarea--tall"
              rows={13}
              placeholder={t("添加自定义指令...")}
              value={workspaceInstrDraft}
              onChange={(e) => setWorkspaceInstrDraft(e.target.value)}
            />
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-VIEW 3: AGENTS.md Editor (Image 7 exact 1:1)
  // =========================================================================
  if (subView === "agents-md") {
    const lineCount = Math.max(1, agentsDraft.split(/\r?\n/).length);
    return (
      <div ref={rootRef} className="pers-subview-shell pers-agents-shell">
        <div className="pers-subview-topbar pers-agents-topbar">
          <div className="pers-agents-topbar-left">
            <button
              type="button"
              className="pers-subview-back-btn"
              onClick={() => setSubView("main")}
            >
              <ArrowLeft size={15} />
              <span>{t("返回")}</span>
            </button>
            <span className="pers-agents-title">AGENTS.md</span>
          </div>

          <div className="pers-agents-floating-actions">
            <button
              type="button"
              className={`pers-elevated-pill ${agentsSourceMode ? "active" : ""}`}
              onClick={() => {
                setAgentsSourceMode((v) => !v);
                setAgentsPreviewMode(false);
              }}
            >
              {agentsSourceMode ? t("返回文档视图") : t("查看源代码")}
            </button>
            <button
              type="button"
              className="pers-elevated-pill"
              onClick={() => setSubView("main")}
            >
              {t("取消")}
            </button>
            <button
              type="button"
              className={`pers-elevated-pill pers-elevated-save ${agentsDirty ? "dirty" : ""}`}
              disabled={!agentsDirty || agentsSaving}
              onClick={handleSaveAgentsMd}
            >
              {agentsSaving ? <Loader2 size={13} className="spin" /> : null}
              <span>{t("保存")}</span>
            </button>
          </div>
        </div>

        <div className="pers-subview-scroll pers-agents-scroll">
          {agentsLoading ? (
            <div className="pers-agents-loading">
              <Loader2 size={18} className="spin" />
            </div>
          ) : agentsSourceMode ? (
            <div className="pers-agents-source-wrap">
              <div className="pers-agents-meta-bar">
                <div className="pers-agents-meta-path">
                  <Code2 size={14} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                  <code>{agentsData?.path || "~/.grok/AGENTS.md"}</code>
                  <span className="pers-agents-meta-pill">
                    {lineCount} {t("行")}
                  </span>
                  {agentsData?.projectAgentsExists && agentsData.projectAgentsPath && (
                    <span className="pers-agents-meta-pill project">
                      {t("当前项目也包含 AGENTS.md")}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button
                    type="button"
                    className="voice-soft-pill"
                    style={{ height: 28, fontSize: 12 }}
                    onClick={() => setAgentsPreviewMode((v) => !v)}
                  >
                    <Eye size={13} />
                    <span>{agentsPreviewMode ? t("编辑源码") : t("Markdown 预览")}</span>
                  </button>
                  {agentsData?.path && (
                    <button
                      type="button"
                      className="voice-soft-pill"
                      style={{ height: 28, fontSize: 12 }}
                      onClick={() => window.stark.openInApp(agentsData.path, "finder")}
                    >
                      <FolderOpen size={13} />
                      <span>Finder</span>
                    </button>
                  )}
                </div>
              </div>

              {agentsPreviewMode ? (
                <div className="pers-agents-preview-box">
                  {agentsDraft.trim() ? (
                    <CodexMarkdown markdown={agentsDraft} />
                  ) : (
                    <div className="settings-row-desc">{t("暂无内容")}</div>
                  )}
                </div>
              ) : (
                <div className="pers-agents-code-editor">
                  <div className="pers-agents-gutter" aria-hidden="true">
                    {Array.from({ length: Math.max(lineCount, 20) }, (_, i) => (
                      <div key={i}>{i + 1}</div>
                    ))}
                  </div>
                  <textarea
                    autoFocus
                    spellCheck={false}
                    className="pers-agents-code-textarea"
                    placeholder={t("添加自定义指令...")}
                    value={agentsDraft}
                    onChange={(e) => setAgentsDraft(e.target.value)}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="pers-agents-doc-wrap">
              <textarea
                autoFocus
                className="pers-agents-doc-textarea"
                placeholder={t("添加自定义指令...")}
                value={agentsDraft}
                onChange={(e) => setAgentsDraft(e.target.value)}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // MAIN PERSONALIZATION PAGE (Images 1, 2, 3, 4, 8, 9, 10 exact 1:1)
  // =========================================================================
  const selectedBaseStyle =
    BASE_STYLE_OPTIONS.find((o) => o.value === cfg.baseStyle) || BASE_STYLE_OPTIONS[0];

  return (
    <div ref={rootRef} className="pers-root">
      <h1 className="settings-page-title">{t("个性化")}</h1>
      <p className="settings-page-subtitle">{t("选择助手要记住的内容及其回复方式")}</p>

      {/* ==================== 1. S.T.A.R.K. 记忆 (Image 1) ==================== */}
      <div className="pers-section-header" style={{ marginTop: 10 }}>
        <div>
          <div className="pers-section-title">{t("S.T.A.R.K. 记忆")}</div>
          <div className="settings-row-desc">
            {t("配置 S.T.A.R.K. 如何管理记忆。")} {renderLearnMoreLink("memory")}
          </div>
        </div>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("启用记忆")}</div>
          <div className="settings-row-desc">
            {t("允许 S.T.A.R.K. 根据你的聊天、文件和已连接的应用，为你提供个性化体验。")}{" "}
            {renderLearnMoreLink("memory-enable")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.memoryEnabled}
          className={`ios-switch pers-switch ${cfg.memoryEnabled ? "on" : ""}`}
          onClick={() => updatePers({ memoryEnabled: !cfg.memoryEnabled })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("记忆摘要")}</div>
          <div className="settings-row-desc">
            {t("查看 S.T.A.R.K. 对你的了解概览。对于希望它始终记住的信息，可以使用")}
            <button
              type="button"
              className="pers-blue-link"
              onClick={openChatInstructions}
            >
              {t("自定义指令")}
            </button>
            {t("。你仍可管理之前的")}
            <button
              type="button"
              className="pers-blue-link"
              onClick={() => setSavedModalOpen(true)}
            >
              {t("已保存的记忆")}
            </button>
            。
          </div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => setSummaryModalOpen(true)}
        >
          {t("管理")}
        </button>
      </div>

      <div className="pers-footnote-line">
        {t("S.T.A.R.K. 可能会使用记忆功能，对发送给搜索服务商的查询进行个性化处理。")}{" "}
        {renderLearnMoreLink("memory-search")}
      </div>

      {/* ==================== 2. S.T.A.R.K. 本地记忆 (Images 1 & 9) ==================== */}
      <div className="pers-section-header with-control" style={{ marginTop: 34 }}>
        <div>
          <div className="pers-section-title">{t("S.T.A.R.K. 本地记忆")}</div>
          <div className="settings-row-desc">
            {t("配置 S.T.A.R.K. 在 Local 上管理记忆的方式。")} {renderLearnMoreLink("local-memory")}
          </div>
        </div>

        <div className="popover-anchor">
          <button
            type="button"
            className={`notif-pill-btn pers-host-pill ${openMenu === "host" ? "open" : ""}`}
            onClick={() => setOpenMenu(openMenu === "host" ? "none" : "host")}
          >
            <Laptop size={14.5} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
            <span>{t("本地主机")}</span>
            <ChevronDown size={13.5} className="notif-pill-chevron" />
          </button>

          {openMenu === "host" && (
            <div className="notif-popover pers-host-popover" role="listbox">
              <div className="pers-host-popover-label">{t("主机")}</div>
              <button
                type="button"
                role="option"
                aria-selected={cfg.localMemoryHost === "local"}
                className="notif-popover-item active"
                onClick={() => {
                  updatePers({ localMemoryHost: "local" });
                  setOpenMenu("none");
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <Laptop size={15} style={{ color: "var(--text-secondary)" }} />
                  <span>{t("本地主机")}</span>
                </span>
                <Check size={15} strokeWidth={1.9} className="notif-popover-check" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("启用 S.T.A.R.K. 记忆功能")}</div>
          <div className="settings-row-desc">
            {t("根据 Local 上的聊天创建记忆，并使用这些记忆为今后在 Local 上的聊天提供个性化体验")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.localMemoryEnabled}
          className={`ios-switch pers-switch ${cfg.localMemoryEnabled ? "on" : ""}`}
          onClick={handleToggleLocalMemory}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("允许从使用工具的聊天中生成记忆")}</div>
          <div className="settings-row-desc">
            {t("从使用过 MCP 工具或网页搜索的聊天生成记忆")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.localMemoryFromToolChats}
          className={`ios-switch pers-switch ${cfg.localMemoryFromToolChats ? "on" : ""} ${
            !cfg.localMemoryEnabled ? "pers-switch-dependent" : ""
          }`}
          onClick={() =>
            updatePers({ localMemoryFromToolChats: !cfg.localMemoryFromToolChats })
          }
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("删除 S.T.A.R.K. 记忆")}</div>
          <div className="settings-row-desc">{t("删除 Local 上的全部 S.T.A.R.K. 记忆")}</div>
        </div>
        <button
          type="button"
          className="config-danger-soft-pill"
          onClick={() => setDeleteLocalModalOpen(true)}
        >
          {t("删除")}
        </button>
      </div>

      {/* ==================== 3. 写作 (Images 1 & 2) ==================== */}
      <div className="pers-section-header" style={{ marginTop: 34 }}>
        <div className="pers-section-title">{t("写作")}</div>
      </div>

      <div className="settings-row-line notif-last-row">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("参考我的写作风格")}</div>
          <div className="settings-row-desc">
            {t("让 S.T.A.R.K. 参考你的聊天记录、资料库中的文件和已连接的应用，按你的风格写作")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.referenceWritingStyle}
          className={`ios-switch pers-switch ${cfg.referenceWritingStyle ? "on" : ""}`}
          onClick={() => updatePers({ referenceWritingStyle: !cfg.referenceWritingStyle })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* ==================== 4. 参考照片 (Image 2) ==================== */}
      <div className="pers-section-header" style={{ marginTop: 34 }}>
        <div className="pers-section-title">{t("参考照片")}</div>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("参考照片")}</div>
          <div className="settings-row-desc">
            {t("创建自己的图像时，S.T.A.R.K. 会以这张照片作为参考。")}
          </div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          disabled={photoBusy === "portrait"}
          onClick={() => handlePickPhoto("portrait")}
        >
          {photoBusy === "portrait" ? (
            <Loader2 size={13} className="spin" />
          ) : photos.portrait ? (
            t("更换")
          ) : (
            t("添加")
          )}
        </button>
      </div>

      {(photoError.portrait || photos.portrait) && (
        <div className="pers-photo-slot-row">
          {photoError.portrait ? (
            <div className="pers-photo-error-line">
              <span>{t("无法加载你的参考照片")}</span>
              <button
                type="button"
                className="pers-photo-retry-btn"
                onClick={() => loadPhotos("portrait")}
              >
                {t("重试")}
              </button>
            </div>
          ) : photos.portrait ? (
            <div className="pers-photo-preview-card">
              <button
                type="button"
                className="pers-photo-thumb-btn"
                onClick={() =>
                  setLightboxPhoto({
                    title: t("参考照片"),
                    dataUrl: photos.portrait!.dataUrl,
                  })
                }
                title={t("点击查看大图")}
              >
                <img
                  src={photos.portrait.dataUrl}
                  alt={t("参考照片")}
                  className="pers-photo-thumb"
                />
              </button>
              <div className="pers-photo-meta">
                <div className="pers-photo-name">{photos.portrait.name}</div>
                <div className="settings-row-desc">{t("已保存在本机，图像创作时自动作为参考")}</div>
              </div>
              <button
                type="button"
                className="pers-photo-remove-btn"
                onClick={() => handleDeletePhoto("portrait")}
                title={t("移除")}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ) : null}
        </div>
      )}

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("全身参考照片")}</div>
          <div className="settings-row-desc">{t("用于展示你穿戴服装和配饰的效果")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          disabled={photoBusy === "fullbody"}
          onClick={() => handlePickPhoto("fullbody")}
        >
          {photoBusy === "fullbody" ? (
            <Loader2 size={13} className="spin" />
          ) : photos.fullbody ? (
            t("更换")
          ) : (
            t("添加")
          )}
        </button>
      </div>

      {(photoError.fullbody || photos.fullbody) && (
        <div className="pers-photo-slot-row">
          {photoError.fullbody ? (
            <div className="pers-photo-error-line">
              <span>{t("无法加载你的参考照片")}</span>
              <button
                type="button"
                className="pers-photo-retry-btn"
                onClick={() => loadPhotos("fullbody")}
              >
                {t("重试")}
              </button>
            </div>
          ) : photos.fullbody ? (
            <div className="pers-photo-preview-card">
              <button
                type="button"
                className="pers-photo-thumb-btn"
                onClick={() =>
                  setLightboxPhoto({
                    title: t("全身参考照片"),
                    dataUrl: photos.fullbody!.dataUrl,
                  })
                }
                title={t("点击查看大图")}
              >
                <img
                  src={photos.fullbody.dataUrl}
                  alt={t("全身参考照片")}
                  className="pers-photo-thumb"
                />
              </button>
              <div className="pers-photo-meta">
                <div className="pers-photo-name">{photos.fullbody.name}</div>
                <div className="settings-row-desc">{t("已保存在本机，用于服装和配饰效果展示")}</div>
              </div>
              <button
                type="button"
                className="pers-photo-remove-btn"
                onClick={() => handleDeletePhoto("fullbody")}
                title={t("移除")}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ) : null}
        </div>
      )}

      {/* ==================== 5. 风格与语气 6 项下拉 (Images 2, 3, 8) ==================== */}
      <div className="pers-tone-block">
        {/* 5.1 基础风格和语气 (Image 8 rich 2-line dropdown) */}
        <div className="settings-row-line">
          <div className="pers-row-text">
            <div className="settings-row-label">{t("基础风格和语气")}</div>
            <div className="settings-row-desc">{t("选择回复的整体语气")}</div>
          </div>

          <div className="popover-anchor">
            <button
              type="button"
              className={`notif-pill-btn pers-select-pill ${openMenu === "baseStyle" ? "open" : ""}`}
              onClick={() => setOpenMenu(openMenu === "baseStyle" ? "none" : "baseStyle")}
            >
              <span>{t(selectedBaseStyle.label)}</span>
              <ChevronDown size={13.5} className="notif-pill-chevron" />
            </button>

            {openMenu === "baseStyle" && (
              <div className="notif-popover pers-style-popover" role="listbox">
                {BASE_STYLE_OPTIONS.map((opt) => {
                  const selected = opt.value === cfg.baseStyle;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`pers-style-option ${selected ? "active" : ""}`}
                      onClick={() => {
                        updatePers({ baseStyle: opt.value });
                        setOpenMenu("none");
                      }}
                    >
                      <div className="pers-style-option-text">
                        <div className="pers-style-option-title">{t(opt.label)}</div>
                        <div className="pers-style-option-sub">{t(opt.subtitle)}</div>
                      </div>
                      {selected && (
                        <Check size={15} strokeWidth={1.9} className="notif-popover-check" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 5.2 亲切程度 */}
        <div className="settings-row-line">
          <div className="pers-row-text">
            <div className="settings-row-label">{t("亲切程度")}</div>
            <div className="settings-row-desc">{t("选择回复语气的亲和友善程度")}</div>
          </div>
          {renderFrequencyDropdown("warmth", cfg.warmth, (warmth) => updatePers({ warmth }))}
        </div>

        {/* 5.3 热情程度 */}
        <div className="settings-row-line">
          <div className="pers-row-text">
            <div className="settings-row-label">{t("热情程度")}</div>
            <div className="settings-row-desc">{t("选择回复语气的热情程度")}</div>
          </div>
          {renderFrequencyDropdown("enthusiasm", cfg.enthusiasm, (enthusiasm) =>
            updatePers({ enthusiasm })
          )}
        </div>

        {/* 5.4 表情符号 */}
        <div className="settings-row-line">
          <div className="pers-row-text">
            <div className="settings-row-label">{t("表情符号")}</div>
            <div className="settings-row-desc">{t("选择在回复中使用表情符号的频率")}</div>
          </div>
          {renderFrequencyDropdown("emojis", cfg.emojis, (emojis) => updatePers({ emojis }))}
        </div>

        {/* 5.5 可视化回答 */}
        <div className="settings-row-line">
          <div className="pers-row-text">
            <div className="settings-row-label">{t("可视化回答")}</div>
            <div className="settings-row-desc">
              {t("在标准回复和包含更多视觉或互动内容的回复之间选择")}
            </div>
          </div>
          {renderFrequencyDropdown("visualResponses", cfg.visualResponses, (visualResponses) =>
            updatePers({ visualResponses })
          )}
        </div>

        {/* 5.6 标题和列表 */}
        <div className="settings-row-line notif-last-row">
          <div className="pers-row-text">
            <div className="settings-row-label">{t("标题和列表")}</div>
            <div className="settings-row-desc">{t("选择回复中标题和列表的使用频率")}</div>
          </div>
          {renderFrequencyDropdown("headersAndLists", cfg.headersAndLists, (headersAndLists) =>
            updatePers({ headersAndLists })
          )}
        </div>
      </div>

      {/* ==================== 6. 自定义指令 (Images 3 & 4) ==================== */}
      <div className="pers-section-header" style={{ marginTop: 34 }}>
        <div className="pers-section-title">{t("自定义指令")}</div>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">S.T.A.R.K.</div>
          <div className="settings-row-desc">
            {t("为 S.T.A.R.K. 提供适用于所有聊天的额外指令和背景信息。")}{" "}
            {renderLearnMoreLink("custom-instructions")}
          </div>
        </div>
        <button type="button" className="voice-soft-pill" onClick={openChatInstructions}>
          {t("编辑")}
        </button>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">S.T.A.R.K. Cloud</div>
          <div className="settings-row-desc">
            {t("适用于桌面端和网页端的 S.T.A.R.K. Cloud 聊天")}
          </div>
        </div>
        <button type="button" className="voice-soft-pill" onClick={openWorkspaceInstructions}>
          {t("编辑")}
        </button>
      </div>

      <div className="settings-row-line notif-last-row">
        <div className="pers-row-text">
          <div className="settings-row-label">AGENTS.md</div>
          <div className="settings-row-desc">
            {t(
              "适用于所选计算机。编辑其 AGENTS.md 文件，为 S.T.A.R.K. 设置指令。代码仓库的指令也可能适用。"
            )}{" "}
            {renderLearnMoreLink("agents-md")}
          </div>
        </div>
        <button type="button" className="voice-soft-pill" onClick={openAgentsMd}>
          {t("编辑")}
        </button>
      </div>

      {/* ==================== 7. 其他 S.T.A.R.K. 设置 (Image 4) ==================== */}
      <div className="pers-section-header" style={{ marginTop: 34 }}>
        <div className="pers-section-title">{t("其他 S.T.A.R.K. 设置")}</div>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("快速回答")}</div>
          <div className="settings-row-desc">
            {t(
              "S.T.A.R.K. 有时可以利用其通用知识，快速提供深入的回答。这些回答并非个性化回答，也不会使用你的记忆。"
            )}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.quickAnswers}
          className={`ios-switch pers-switch ${cfg.quickAnswers ? "on" : ""}`}
          onClick={() => updatePers({ quickAnswers: !cfg.quickAnswers })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("个性化建议")}</div>
          <div className="settings-row-desc">
            {t(
              "允许 S.T.A.R.K. 使用你有权限访问的聊天、页面、文件和已连接的应用，在不同设备上提供个性化建议"
            )}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.personalizedSuggestions}
          className={`ios-switch pers-switch ${cfg.personalizedSuggestions ? "on" : ""}`}
          onClick={() =>
            updatePers({ personalizedSuggestions: !cfg.personalizedSuggestions })
          }
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("参考录音历史记录")}</div>
          <div className="settings-row-desc">
            {t("允许 S.T.A.R.K. 在回复时参考之前的所有录音转写和笔记。")}{" "}
            {renderLearnMoreLink("recording-history")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.referenceRecordingHistory}
          className={`ios-switch pers-switch ${cfg.referenceRecordingHistory ? "on" : ""}`}
          onClick={() =>
            updatePers({ referenceRecordingHistory: !cfg.referenceRecordingHistory })
          }
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("网页搜索")}</div>
          <div className="settings-row-desc">{t("让 S.T.A.R.K. 自动搜索网页以查找答案")}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.webSearch}
          className={`ios-switch pers-switch ${cfg.webSearch ? "on" : ""}`}
          onClick={() => updatePers({ webSearch: !cfg.webSearch })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("S.T.A.R.K. 语音")}</div>
          <div className="settings-row-desc">{t("在 S.T.A.R.K. 中启用语音")}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.starkVoiceEnabled}
          className={`ios-switch pers-switch ${cfg.starkVoiceEnabled ? "on" : ""}`}
          onClick={() => updatePers({ starkVoiceEnabled: !cfg.starkVoiceEnabled })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("资料空间搜索")}</div>
          <div className="settings-row-desc">
            {t("允许 S.T.A.R.K. 自动搜索资料空间文件以查找答案")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.workspaceFilesSearch}
          className={`ios-switch pers-switch ${cfg.workspaceFilesSearch ? "on" : ""}`}
          onClick={() => updatePers({ workspaceFilesSearch: !cfg.workspaceFilesSearch })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line notif-last-row">
        <div className="pers-row-text">
          <div className="settings-row-label">{t("连接器搜索")}</div>
          <div className="settings-row-desc">
            {t("允许 S.T.A.R.K. 自动搜索已连接的来源以查找答案")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.connectorSearch}
          className={`ios-switch pers-switch ${cfg.connectorSearch ? "on" : ""}`}
          onClick={() => updatePers({ connectorSearch: !cfg.connectorSearch })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* ==================== MODAL 1: 记忆摘要 (Image 10 exact 1:1) ==================== */}
      {summaryModalOpen && (
        <div className="voice-modal-overlay" onClick={() => setSummaryModalOpen(false)}>
          <div className="pers-summary-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pers-summary-modal-head">
              <div className="pers-summary-modal-title">{t("记忆摘要")}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  className="pers-modal-close-square"
                  title={t("刷新")}
                  onClick={loadMemorySummary}
                >
                  <RefreshCw size={14} className={summaryLoading ? "spin" : ""} />
                </button>
                <button
                  type="button"
                  className="pers-modal-close-square"
                  aria-label={t("关闭")}
                  onClick={() => setSummaryModalOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="pers-summary-modal-body">
              {summaryLoading && !memorySummary ? (
                <div className="pers-summary-empty">
                  <Loader2 size={20} className="spin" style={{ color: "var(--text-muted)" }} />
                </div>
              ) : !memorySummary?.hasAny ? (
                <div className="pers-summary-empty">
                  <BookOpen size={20} strokeWidth={1.65} style={{ color: "var(--text-muted)" }} />
                  <p className="pers-summary-empty-text">
                    {t(
                      "S.T.A.R.K. 还不太了解你。随着聊天进行，你会在这里看到它了解到了什么。"
                    )}
                  </p>
                </div>
              ) : (
                <div className="pers-summary-content">
                  {/* Profile facts summary */}
                  {memorySummary.profileFacts.length > 0 && (
                    <div className="pers-summary-group">
                      <div className="pers-summary-group-head">
                        <span>{t("个人背景")}</span>
                        <button
                          type="button"
                          className="pers-blue-link"
                          onClick={() => {
                            setSummaryModalOpen(false);
                            openChatInstructions();
                          }}
                        >
                          {t("编辑")}
                        </button>
                      </div>
                      <div className="pers-summary-profile-chips">
                        {memorySummary.profileFacts.map((fact) => (
                          <div key={fact.label} className="pers-summary-profile-row">
                            <span className="pers-summary-profile-label">{t(fact.label)}</span>
                            <span className="pers-summary-profile-val">{fact.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Explicit saved memories quick overview */}
                  {memorySummary.savedMemories.length > 0 && (
                    <div className="pers-summary-group">
                      <div className="pers-summary-group-head">
                        <span>
                          {t("已保存的记忆")} ({memorySummary.savedMemories.length})
                        </span>
                        <button
                          type="button"
                          className="pers-blue-link"
                          onClick={() => {
                            setSummaryModalOpen(false);
                            setSavedModalOpen(true);
                          }}
                        >
                          {t("管理")}
                        </button>
                      </div>
                      <div className="pers-summary-saved-list">
                        {memorySummary.savedMemories.slice(0, 5).map((item) => (
                          <div key={item.id} className="pers-summary-saved-bullet">
                            • {item.content}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Real local engine topics from ~/.grok/memory-v2 */}
                  {memorySummary.topics.length > 0 && (
                    <div className="pers-summary-group">
                      <div className="pers-summary-group-head">
                        <span>
                          {t("已学习的记忆主题")} ({memorySummary.topics.length} ·{" "}
                          {formatBytesShort(memorySummary.localStats.totalBytes)})
                        </span>
                      </div>

                      <div className="pers-modal-search-box">
                        <Search size={13.5} style={{ color: "var(--text-muted)" }} />
                        <input
                          className="pers-modal-search-input"
                          placeholder={t("搜索记忆...")}
                          value={summaryQuery}
                          onChange={(e) => setSummaryQuery(e.target.value)}
                        />
                      </div>

                      <div className="pers-topic-list">
                        {filteredTopics.map((topic) => {
                          const expanded = expandedTopicId === topic.id;
                          return (
                            <div key={topic.id} className="pers-topic-card">
                              <div
                                className="pers-topic-row"
                                onClick={() =>
                                  setExpandedTopicId(expanded ? null : topic.id)
                                }
                              >
                                <ChevronRight
                                  size={14}
                                  className={`pers-topic-caret ${expanded ? "open" : ""}`}
                                />
                                <div className="pers-topic-info">
                                  <div className="pers-topic-title-line">
                                    <span className="pers-topic-title">{topic.title}</span>
                                    <span className="pers-topic-badge">{topic.workspace}</span>
                                  </div>
                                  {!expanded && topic.snippet && (
                                    <div className="pers-topic-snippet">{topic.snippet}</div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="pers-topic-delete-btn"
                                  title={t("删除")}
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const res =
                                      await window.stark.personalizationDeleteMemoryTopic(
                                        topic.filePath
                                      );
                                    if (res?.summary) setMemorySummary(res.summary);
                                    onShowToast?.(t("已删除该条记忆"));
                                  }}
                                >
                                  <Trash2 size={13.5} />
                                </button>
                              </div>
                              {expanded && (
                                <div className="pers-topic-detail">
                                  <CodexMarkdown markdown={topic.fullContent} />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="pers-summary-modal-foot">
              <button
                type="button"
                className="voice-soft-pill"
                onClick={() => {
                  setSummaryModalOpen(false);
                  setSavedModalOpen(true);
                }}
              >
                <Plus size={13.5} />
                <span>{t("管理已保存的记忆")}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: 已保存的记忆 ==================== */}
      {savedModalOpen && (
        <div className="voice-modal-overlay" onClick={() => setSavedModalOpen(false)}>
          <div className="pers-summary-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pers-summary-modal-head">
              <div className="pers-summary-modal-title">{t("已保存的记忆")}</div>
              <button
                type="button"
                className="pers-modal-close-square"
                aria-label={t("关闭")}
                onClick={() => setSavedModalOpen(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="pers-summary-modal-body" style={{ padding: "18px 22px" }}>
              {/* Add new saved memory */}
              <div className="pers-saved-add-bar">
                <input
                  type="text"
                  className="pers-field-input"
                  style={{ flex: 1 }}
                  placeholder={t("例如：我主要使用 TypeScript 和 Rust 开发桌面应用")}
                  value={newMemoryDraft}
                  onChange={(e) => setNewMemoryDraft(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && newMemoryDraft.trim()) {
                      const res = await window.stark.personalizationSaveMemory({
                        content: newMemoryDraft.trim(),
                      });
                      if (res?.ok && res.items) {
                        setSavedMemories(res.items);
                        setNewMemoryDraft("");
                        onShowToast?.(t("已添加记忆"));
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!newMemoryDraft.trim()}
                  onClick={async () => {
                    const res = await window.stark.personalizationSaveMemory({
                      content: newMemoryDraft.trim(),
                    });
                    if (res?.ok && res.items) {
                      setSavedMemories(res.items);
                      setNewMemoryDraft("");
                      onShowToast?.(t("已添加记忆"));
                    }
                  }}
                >
                  {t("添加记忆")}
                </button>
              </div>

              {savedMemories.length > 0 && (
                <div className="pers-modal-search-box" style={{ marginTop: 12 }}>
                  <Search size={13.5} style={{ color: "var(--text-muted)" }} />
                  <input
                    className="pers-modal-search-input"
                    placeholder={t("搜索记忆...")}
                    value={savedSearch}
                    onChange={(e) => setSavedSearch(e.target.value)}
                  />
                </div>
              )}

              <div className="pers-saved-list-scroll">
                {savedLoading ? (
                  <div className="pers-summary-empty">
                    <Loader2 size={18} className="spin" />
                  </div>
                ) : filteredSavedMemories.length === 0 ? (
                  <div className="pers-summary-empty">
                    <BookOpen size={20} strokeWidth={1.65} style={{ color: "var(--text-muted)" }} />
                    <p className="pers-summary-empty-text">
                      {savedMemories.length === 0
                        ? t("暂无已保存的记忆。你可以在上方手动添加希望 S.T.A.R.K. 长期记住的偏好。")
                        : t("没有匹配的记忆条目")}
                    </p>
                  </div>
                ) : (
                  filteredSavedMemories.map((item) => (
                    <div key={item.id} className="pers-saved-item">
                      {editingMemoryId === item.id ? (
                        <div className="pers-saved-edit-row">
                          <input
                            autoFocus
                            className="pers-field-input"
                            style={{ flex: 1 }}
                            value={editingMemoryText}
                            onChange={(e) => setEditingMemoryText(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ minHeight: 30, padding: "4px 12px" }}
                            disabled={!editingMemoryText.trim()}
                            onClick={async () => {
                              const res = await window.stark.personalizationSaveMemory({
                                id: item.id,
                                content: editingMemoryText.trim(),
                              });
                              if (res?.ok && res.items) setSavedMemories(res.items);
                              setEditingMemoryId(null);
                              onShowToast?.(t("已更新记忆"));
                            }}
                          >
                            {t("保存")}
                          </button>
                          <button
                            type="button"
                            className="voice-soft-pill"
                            style={{ height: 30 }}
                            onClick={() => setEditingMemoryId(null)}
                          >
                            {t("取消")}
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="pers-saved-item-text">{item.content}</div>
                          <div className="pers-saved-item-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              title={t("编辑")}
                              onClick={() => {
                                setEditingMemoryId(item.id);
                                setEditingMemoryText(item.content);
                              }}
                            >
                              <Pencil size={13.5} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title={t("删除")}
                              onClick={async () => {
                                const res = await window.stark.personalizationDeleteMemory(
                                  item.id
                                );
                                if (res?.ok) setSavedMemories(res.items || []);
                                onShowToast?.(t("已删除记忆"));
                              }}
                            >
                              <Trash2 size={13.5} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {savedMemories.length > 0 && (
              <div className="pers-summary-modal-foot">
                <button
                  type="button"
                  className="config-danger-soft-pill"
                  onClick={async () => {
                    const res = await window.stark.personalizationClearSavedMemories();
                    if (res?.ok) setSavedMemories([]);
                    onShowToast?.(t("已清空全部已保存的记忆"));
                  }}
                >
                  {t("清空全部")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODAL 3: 删除本地记忆确认 ==================== */}
      {deleteLocalModalOpen && (
        <div
          className="voice-modal-overlay"
          onClick={() => !deletingLocal && setDeleteLocalModalOpen(false)}
        >
          <div
            className="voice-modal-card"
            style={{ maxWidth: 420 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("删除全部本地记忆？")}</div>
              <button
                type="button"
                className="pers-modal-close-square"
                disabled={deletingLocal}
                onClick={() => setDeleteLocalModalOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <p className="settings-row-desc" style={{ marginTop: 4, lineHeight: 1.65 }}>
              {t(
                "这将永久删除当前本地主机上由 S.T.A.R.K. 引擎生成的全部记忆索引与主题文件（~/.grok/memory-v2 与 ~/.grok/memory），且无法撤销。你的聊天记录与自定义指令不受影响。"
              )}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
              <button
                type="button"
                className="voice-soft-pill"
                disabled={deletingLocal}
                onClick={() => setDeleteLocalModalOpen(false)}
              >
                {t("取消")}
              </button>
              <button
                type="button"
                className="config-danger-soft-pill"
                disabled={deletingLocal}
                onClick={handleConfirmDeleteLocalMemories}
              >
                {deletingLocal ? <Loader2 size={13} className="spin" /> : null}
                <span>{t("删除")}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL 4: 了解更多 ==================== */}
      {learnMoreTopic && (
        <div className="voice-modal-overlay" onClick={() => setLearnMoreTopic(null)}>
          <div
            className="voice-modal-card"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="voice-modal-header">
              <div className="voice-modal-title">{learnMoreContent[learnMoreTopic].title}</div>
              <button
                type="button"
                className="pers-modal-close-square"
                onClick={() => setLearnMoreTopic(null)}
              >
                <X size={15} />
              </button>
            </div>
            <p className="settings-row-desc" style={{ marginTop: 4, lineHeight: 1.65 }}>
              {learnMoreContent[learnMoreTopic].body}
            </p>
          </div>
        </div>
      )}

      {/* ==================== MODAL 5: 参考照片大图预览 ==================== */}
      {lightboxPhoto && (
        <div className="voice-modal-overlay" onClick={() => setLightboxPhoto(null)}>
          <div
            className="voice-modal-card"
            style={{ maxWidth: 520 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="voice-modal-header">
              <div className="voice-modal-title">{lightboxPhoto.title}</div>
              <button
                type="button"
                className="pers-modal-close-square"
                onClick={() => setLightboxPhoto(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ display: "flex", justifyContent: "center", paddingTop: 8 }}>
              <img
                src={lightboxPhoto.dataUrl}
                alt={lightboxPhoto.title}
                style={{
                  maxWidth: "100%",
                  maxHeight: "65vh",
                  borderRadius: 12,
                  objectFit: "contain",
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
