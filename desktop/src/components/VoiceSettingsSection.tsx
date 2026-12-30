import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type {
  DesktopState,
  VoiceConfig,
  VoiceDictionaryEntry,
  VoicePermissionsStatus,
  VoiceRecordingItem,
} from "../types";
import {
  VOICE_INPUT_SHORTCUT_PRESETS,
  VOICE_PERSONAS,
  formatAcceleratorMac,
  keyboardEventToAccelerator,
  normalizeVoiceConfig,
  speakWithPersona,
} from "../voice/voiceUtils";
import { WORLD_LANGUAGES, getLanguageMeta, useI18n } from "../i18n";

interface VoiceSettingsSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
}

interface MicDeviceOption {
  deviceId: string;
  label: string;
  isDefault?: boolean;
}

type ShortcutSlot = "voiceChatShortcut" | "voiceInputShortcut" | "globalDictationShortcut" | "singlePressShortcut";

function formatRecordingDuration(ms: number): string {
  const secs = Math.max(1, Math.round((ms || 0) / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `0:${String(s).padStart(2, "0")}`;
}

export const VoiceSettingsSection: React.FC<VoiceSettingsSectionProps> = ({
  desktopState,
  onUpdateState,
}) => {
  const { t, resolvedLang } = useI18n();
  const voice = useMemo(() => normalizeVoiceConfig(desktopState.voice), [desktopState.voice]);

  const [mics, setMics] = useState<MicDeviceOption[]>([]);
  const [defaultMicName, setDefaultMicName] = useState<string>("");
  const [openMenu, setOpenMenu] = useState<"none" | "mic" | "lang" | "voiceInput">("none");
  const [langQuery, setLangQuery] = useState("");
  const [recordingSlot, setRecordingSlot] = useState<ShortcutSlot | null>(null);
  const [shortcutFeedback, setShortcutFeedback] = useState<string | null>(null);

  // Modals: Voice Picker, System Permissions, Voice Dictionary
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);

  const [permModalOpen, setPermModalOpen] = useState(false);
  const [permissions, setPermissions] = useState<VoicePermissionsStatus | null>(null);

  const [dictModalOpen, setDictModalOpen] = useState(false);
  const [dictTerm, setDictTerm] = useState("");
  const [dictSpoken, setDictSpoken] = useState("");

  // Recent real recordings
  const [recordings, setRecordings] = useState<VoiceRecordingItem[]>([]);
  const [playingRecId, setPlayingRecId] = useState<string | null>(null);
  const [copiedRecId, setCopiedRecId] = useState<string | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const updateVoice = useCallback(
    (patch: Partial<VoiceConfig>, extraState?: Partial<DesktopState>) => {
      const nextVoice: VoiceConfig = { ...voice, ...patch };
      onUpdateState({
        voice: nextVoice,
        ...(extraState || {}),
      });
      if (
        "voiceChatShortcut" in patch ||
        "globalDictationShortcut" in patch ||
        "singlePressShortcut" in patch
      ) {
        window.stark
          .voiceSyncShortcuts(nextVoice)
          .then((res) => {
            if (res && !res.ok && res.failed && res.failed.length > 0) {
              setShortcutFeedback(t("快捷键 {key} 可能已被其他应用占用", { key: formatAcceleratorMac(res.failed[0]) }));
              window.setTimeout(() => setShortcutFeedback(null), 3200);
            }
          })
          .catch(() => {});
      }
    },
    [voice, onUpdateState, t]
  );

  // Enumerate real macOS audio input devices
  const refreshMics = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all.filter((d) => d.kind === "audioinput");
      const defaultDev = inputs.find((d) => d.deviceId === "default");
      const physical = inputs.filter((d) => d.deviceId !== "default" && d.deviceId !== "communications");

      let cleanedDefault = "";
      if (defaultDev?.label) {
        cleanedDefault = defaultDev.label
          .replace(/^Default\s*[-–—]\s*/i, "")
          .replace(/^默认\s*[-–—]\s*/, "")
          .trim();
      } else if (physical[0]?.label) {
        cleanedDefault = physical[0].label;
      }
      setDefaultMicName(cleanedDefault);

      setMics(
        physical.map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `${t("麦克风")} ${idx + 1}`,
        }))
      );
    } catch {
      // ignore permission-gated device list
    }
  }, [t]);

  const refreshRecordings = useCallback(async () => {
    try {
      const list = await window.stark.voiceListRecordings();
      setRecordings(Array.isArray(list) ? list : []);
    } catch {
      // ignore
    }
  }, []);

  const refreshPermissions = useCallback(async () => {
    try {
      const st = await window.stark.voiceGetPermissions();
      setPermissions(st);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshMics();
    refreshRecordings();
    const onDevChange = () => refreshMics();
    navigator.mediaDevices?.addEventListener?.("devicechange", onDevChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDevChange);
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [refreshMics, refreshRecordings]);

  useEffect(() => {
    if (!voiceModalOpen || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      setSystemVoices(list);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
  }, [voiceModalOpen]);

  useEffect(() => {
    if (permModalOpen) refreshPermissions();
  }, [permModalOpen, refreshPermissions]);

  // Close menus on outside click / Escape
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
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  // Live keyboard shortcut capture when recordingSlot is active
  useEffect(() => {
    if (!recordingSlot) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecordingSlot(null);
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        updateVoice({ [recordingSlot]: "" } as Partial<VoiceConfig>);
        setRecordingSlot(null);
        return;
      }
      const acc = keyboardEventToAccelerator(e);
      if (acc) {
        updateVoice({ [recordingSlot]: acc } as Partial<VoiceConfig>);
        setRecordingSlot(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recordingSlot, updateVoice]);

  const currentMicDisplay = useMemo(() => {
    if (voice.microphoneId === "default") {
      return {
        prefix: t("系统默认"),
        detail: defaultMicName || t("内置麦克风"),
      };
    }
    const found = mics.find((m) => m.deviceId === voice.microphoneId);
    return {
      prefix: "",
      detail: found?.label || voice.microphoneLabel || t("系统默认"),
    };
  }, [voice.microphoneId, voice.microphoneLabel, defaultMicName, mics, t]);

  const currentLangLabel = useMemo(() => {
    if (!voice.language || voice.language === "auto") return t("自动检测");
    const meta = getLanguageMeta(voice.language);
    return meta ? `${meta.nativeName}` : voice.language;
  }, [voice.language, t]);

  const filteredLanguages = useMemo(() => {
    const base = WORLD_LANGUAGES.filter((l) => l.code !== "auto");
    const q = langQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (l) =>
        l.nativeName.toLowerCase().includes(q) ||
        l.enName.toLowerCase().includes(q) ||
        l.zhName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [langQuery]);

  const activeVoiceLabel = useMemo(() => {
    const persona = VOICE_PERSONAS.find((p) => p.id === voice.voiceId);
    if (persona) return persona.name;
    const sys = systemVoices.find((v) => v.voiceURI === voice.voiceId || v.name === voice.voiceId);
    return sys?.name || voice.voiceId || "Juniper";
  }, [voice.voiceId, systemVoices]);

  const handlePreviewVoice = (voiceId: string) => {
    if (previewingVoiceId === voiceId) {
      window.speechSynthesis?.cancel();
      setPreviewingVoiceId(null);
      return;
    }
    const sample = resolvedLang.startsWith("zh")
      ? "你好，我是 S.T.A.R.K.，很高兴通过语音与你交流。"
      : "Hi, I'm S.T.A.R.K. Ready to build something great together.";
    setPreviewingVoiceId(voiceId);
    speakWithPersona(sample, voiceId, voice.language === "auto" ? (resolvedLang.startsWith("zh") ? "zh-CN" : "en-US") : voice.language, {
      onEnd: () => setPreviewingVoiceId((cur) => (cur === voiceId ? null : cur)),
      onError: () => setPreviewingVoiceId((cur) => (cur === voiceId ? null : cur)),
    });
  };

  const handlePlayRecording = async (rec: VoiceRecordingItem) => {
    if (playingRecId === rec.id) {
      audioElRef.current?.pause();
      audioElRef.current = null;
      setPlayingRecId(null);
      return;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    const dataUrl = await window.stark.voiceReadRecordingAudio(rec.id);
    if (!dataUrl) return;
    const audio = new Audio(dataUrl);
    audioElRef.current = audio;
    setPlayingRecId(rec.id);
    audio.onended = () => {
      setPlayingRecId(null);
      audioElRef.current = null;
    };
    audio.onerror = () => {
      setPlayingRecId(null);
      audioElRef.current = null;
    };
    audio.play().catch(() => setPlayingRecId(null));
  };

  const handleDeleteRecording = async (id: string) => {
    if (playingRecId === id) {
      audioElRef.current?.pause();
      audioElRef.current = null;
      setPlayingRecId(null);
    }
    const res = await window.stark.voiceDeleteRecording(id);
    if (res?.ok && Array.isArray(res.recordings)) {
      setRecordings(res.recordings);
    }
  };

  const handleAddDictionaryEntry = () => {
    const term = dictTerm.trim();
    if (!term) return;
    const entry: VoiceDictionaryEntry = {
      id: `vd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      term,
      spoken: dictSpoken.trim() || undefined,
    };
    updateVoice({ dictionary: [entry, ...(voice.dictionary || [])] });
    setDictTerm("");
    setDictSpoken("");
  };

  const handleRemoveDictionaryEntry = (id: string) => {
    updateVoice({ dictionary: (voice.dictionary || []).filter((d) => d.id !== id) });
  };

  const renderPermissionBadge = (granted: boolean, statusText?: string) => (
    <span className={`voice-perm-badge ${granted ? "granted" : "pending"}`}>
      {granted
        ? t("已授权")
        : statusText === "denied"
          ? t("已拒绝")
          : t("未授权")}
    </span>
  );

  return (
    <div ref={rootRef} className="voice-settings-root">
      <h1 className="settings-page-title">{t("语音")}</h1>
      <p className="settings-page-subtitle">{t("设置语音聊天和听写")}</p>

      {shortcutFeedback && <div className="voice-inline-warn">{shortcutFeedback}</div>}

      {/* 1. 常规 */}
      <div className="settings-subhead" style={{ marginTop: 10 }}>
        {t("常规")}
      </div>

      {/* 麦克风 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("麦克风")}</div>
          <div className="settings-row-desc">{t("用于语音聊天和听写")}</div>
        </div>
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className={`appearance-pill-btn voice-mic-pill ${openMenu === "mic" ? "open" : ""}`}
            onClick={() => {
              refreshMics();
              setOpenMenu((m) => (m === "mic" ? "none" : "mic"));
            }}
          >
            <span className="voice-mic-pill-text">
              {currentMicDisplay.prefix && (
                <strong style={{ fontWeight: 600, marginRight: 5 }}>{currentMicDisplay.prefix}</strong>
              )}
              <span style={{ color: currentMicDisplay.prefix ? "var(--text-secondary)" : "var(--text-primary)" }}>
                {currentMicDisplay.detail}
              </span>
            </span>
            <ChevronDown size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
          </button>

          {openMenu === "mic" && (
            <div className="popover-menu" style={{ right: 0, width: 290, padding: 6 }}>
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  updateVoice({ microphoneId: "default", microphoneLabel: "" });
                  setOpenMenu("none");
                }}
              >
                <span className="menu-item-left" style={{ minWidth: 0 }}>
                  <Mic size={14} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {t("系统默认")} {defaultMicName ? `· ${defaultMicName}` : ""}
                  </span>
                </span>
                {voice.microphoneId === "default" && (
                  <Check size={14} style={{ color: "var(--accent-blue)", flexShrink: 0 }} />
                )}
              </button>

              {mics.length > 0 && <div className="menu-divider" />}
              {mics.map((d) => (
                <button
                  key={d.deviceId}
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    updateVoice({ microphoneId: d.deviceId, microphoneLabel: d.label });
                    setOpenMenu("none");
                  }}
                >
                  <span className="menu-item-left" style={{ minWidth: 0 }}>
                    <Mic size={14} style={{ flexShrink: 0 }} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {d.label}
                    </span>
                  </span>
                  {voice.microphoneId === d.deviceId && (
                    <Check size={14} style={{ color: "var(--accent-blue)", flexShrink: 0 }} />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 语言 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("语言")}</div>
          <div className="settings-row-desc">{t("选择你说话时使用的语言，或让 S.T.A.R.K. 自动识别")}</div>
        </div>
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className={`appearance-pill-btn ${openMenu === "lang" ? "open" : ""}`}
            onClick={() => {
              setLangQuery("");
              setOpenMenu((m) => (m === "lang" ? "none" : "lang"));
            }}
          >
            <span className="appearance-pill-text">{currentLangLabel}</span>
            <ChevronDown size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
          </button>

          {openMenu === "lang" && (
            <div className="popover-menu appearance-font-popover" style={{ width: 268 }}>
              <div className="appearance-font-search">
                <Search size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                <input
                  autoFocus
                  className="sidebar-search-input"
                  placeholder={t("搜索语言")}
                  value={langQuery}
                  onChange={(e) => setLangQuery(e.target.value)}
                />
              </div>
              <div className="appearance-font-list" style={{ maxHeight: 280 }}>
                {!langQuery.trim() && (
                  <button
                    type="button"
                    className={`appearance-font-item ${voice.language === "auto" ? "active" : ""}`}
                    onClick={() => {
                      updateVoice({ language: "auto" });
                      setOpenMenu("none");
                    }}
                  >
                    <span className="appearance-font-item-name">{t("自动检测")}</span>
                    {voice.language === "auto" && (
                      <Check size={14} style={{ color: "var(--accent-blue)" }} />
                    )}
                  </button>
                )}
                {filteredLanguages.map((lang) => {
                  const selected = voice.language === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      className={`appearance-font-item ${selected ? "active" : ""}`}
                      onClick={() => {
                        updateVoice({ language: lang.code }, { voiceLang: lang.speechLang });
                        setOpenMenu("none");
                      }}
                    >
                      <div className="appearance-font-item-main">
                        <span className="appearance-font-item-name">{lang.nativeName}</span>
                        <span className="appearance-font-item-sample">
                          {resolvedLang.startsWith("zh") ? lang.zhName : lang.enName}
                        </span>
                      </div>
                      {selected && <Check size={14} style={{ color: "var(--accent-blue)" }} />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. 语音聊天 */}
      <div className="settings-subhead" style={{ marginTop: 28 }}>
        {t("语音聊天")}
      </div>

      {/* 语音 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("语音")}</div>
          <div className="settings-row-desc">{t("选择用于新语音聊天的语音")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => setVoiceModalOpen(true)}
        >
          {activeVoiceLabel}
        </button>
      </div>

      {/* 语音聊天快捷键 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("语音聊天快捷键")}</div>
          <div className="settings-row-desc">{t("在桌面端任意位置启动语音聊天")}</div>
        </div>
        <button
          type="button"
          className={`voice-inline-shortcut-btn ${recordingSlot === "voiceChatShortcut" ? "recording" : ""}`}
          onClick={() =>
            setRecordingSlot((cur) => (cur === "voiceChatShortcut" ? null : "voiceChatShortcut"))
          }
          title={t("点击后按下快捷键组合，按 Backspace 清除")}
        >
          <span>
            {recordingSlot === "voiceChatShortcut"
              ? t("请按下快捷键...")
              : voice.voiceChatShortcut
                ? formatAcceleratorMac(voice.voiceChatShortcut)
                : t("关闭")}
          </span>
          <Pencil size={13} strokeWidth={1.7} />
        </button>
      </div>

      {/* 屏幕上下文 */}
      <div className="settings-row-line">
        <div style={{ maxWidth: 520 }}>
          <div className="settings-row-label">{t("屏幕上下文")}</div>
          <div className="settings-row-desc">
            {t("当你提到屏幕上的内容时，允许 S.T.A.R.K. 查看你正在使用的应用。S.T.A.R.K. 首次需要访问时，macOS 会请求授权。")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={voice.screenContext}
          className={`ios-switch ${voice.screenContext ? "on" : ""}`}
          onClick={() => updateVoice({ screenContext: !voice.screenContext })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 3. 听写 */}
      <div className="settings-subhead" style={{ marginTop: 28 }}>
        {t("听写")}
      </div>

      {/* S.T.A.R.K. 语音输入 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("S.T.A.R.K. 语音输入")}</div>
          <div className="settings-row-desc">{t("按下即可开始或停止语音输入消息")}</div>
        </div>
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className={`appearance-pill-btn ${openMenu === "voiceInput" ? "open" : ""} ${
              recordingSlot === "voiceInputShortcut" ? "recording-pill" : ""
            }`}
            onClick={() => {
              if (recordingSlot === "voiceInputShortcut") {
                setRecordingSlot(null);
                return;
              }
              setOpenMenu((m) => (m === "voiceInput" ? "none" : "voiceInput"));
            }}
          >
            <span style={{ fontVariantNumeric: "tabular-nums" }}>
              {recordingSlot === "voiceInputShortcut"
                ? t("请按下快捷键...")
                : voice.voiceInputShortcut
                  ? formatAcceleratorMac(voice.voiceInputShortcut)
                  : t("关闭")}
            </span>
            <ChevronDown size={13.5} style={{ color: "var(--text-muted)" }} />
          </button>

          {openMenu === "voiceInput" && (
            <div className="popover-menu" style={{ right: 0, width: 178, padding: 6 }}>
              {VOICE_INPUT_SHORTCUT_PRESETS.map((opt) => (
                <button
                  key={opt.value || "off"}
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    updateVoice({ voiceInputShortcut: opt.value });
                    setOpenMenu("none");
                  }}
                >
                  <span>{opt.value ? opt.label : t("关闭")}</span>
                  {voice.voiceInputShortcut === opt.value && (
                    <Check size={13.5} style={{ color: "var(--accent-blue)" }} />
                  )}
                </button>
              ))}
              <div className="menu-divider" />
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setOpenMenu("none");
                  setRecordingSlot("voiceInputShortcut");
                }}
              >
                <span>{t("自定义快捷键...")}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 全局听写 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("全局听写")}</div>
          <div className="settings-row-desc">{t("按住即可在任意应用中使用语音输入。连按两下即可免持输入")}</div>
        </div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className={`appearance-pill-btn ${recordingSlot === "globalDictationShortcut" ? "open" : ""}`}
            onClick={() =>
              setRecordingSlot((cur) =>
                cur === "globalDictationShortcut" ? null : "globalDictationShortcut"
              )
            }
          >
            {recordingSlot === "globalDictationShortcut" ? (
              <span>{t("请按下快捷键...")}</span>
            ) : voice.globalDictationShortcut ? (
              <span>{formatAcceleratorMac(voice.globalDictationShortcut)}</span>
            ) : (
              <>
                <Plus size={13.5} strokeWidth={2} />
                <span>{t("添加")}</span>
              </>
            )}
          </button>
          {voice.globalDictationShortcut && recordingSlot !== "globalDictationShortcut" && (
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => updateVoice({ globalDictationShortcut: "" })}
              title={t("清除快捷键")}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* └ 单击快捷键 (exact L-shaped child row from Images 1 & 2) */}
      <div className="settings-row-line voice-subrow-indent">
        <div className="voice-subrow-left">
          <span className="voice-corner-glyph" aria-hidden="true" />
          <div>
            <div className="settings-row-label">{t("单击快捷键")}</div>
            <div className="settings-row-desc">{t("轻点一次开始，再轻点一次停止")}</div>
          </div>
        </div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className={`appearance-pill-btn ${recordingSlot === "singlePressShortcut" ? "open" : ""}`}
            onClick={() =>
              setRecordingSlot((cur) =>
                cur === "singlePressShortcut" ? null : "singlePressShortcut"
              )
            }
          >
            {recordingSlot === "singlePressShortcut" ? (
              <span>{t("请按下快捷键...")}</span>
            ) : voice.singlePressShortcut ? (
              <span>{formatAcceleratorMac(voice.singlePressShortcut)}</span>
            ) : (
              <>
                <Plus size={13.5} strokeWidth={2} />
                <span>{t("添加")}</span>
              </>
            )}
          </button>
          {voice.singlePressShortcut && recordingSlot !== "singlePressShortcut" && (
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => updateVoice({ singlePressShortcut: "" })}
              title={t("清除快捷键")}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* 系统权限 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("系统权限")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => setPermModalOpen(true)}
        >
          {t("设置")}
        </button>
      </div>

      {/* 语音输入时暂停播放 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("语音输入时暂停播放")}</div>
          <div className="settings-row-desc">
            {t("在消息输入框中进行语音输入时，暂停 Spotify 或 Apple Music 的播放")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={voice.pauseMediaOnDictation}
          className={`ios-switch ${voice.pauseMediaOnDictation ? "on" : ""}`}
          onClick={() => updateVoice({ pauseMediaOnDictation: !voice.pauseMediaOnDictation })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 4. 最近录音 */}
      <div className="voice-recent-section">
        <div className="settings-row-label" style={{ marginBottom: 4 }}>
          {t("最近录音")}
        </div>
        {recordings.length === 0 ? (
          <div className="settings-row-desc">{t("暂无录音")}</div>
        ) : (
          <div className="voice-recordings-list">
            {recordings.map((rec) => {
              const isPlaying = playingRecId === rec.id;
              const d = new Date(rec.createdAt);
              const dateLabel = `${d.toLocaleDateString(resolvedLang, {
                month: "short",
                day: "numeric",
              })} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
              return (
                <div key={rec.id} className="voice-recording-row">
                  <button
                    type="button"
                    className="voice-rec-play-btn"
                    onClick={() => handlePlayRecording(rec)}
                    title={isPlaying ? t("暂停播放") : t("播放录音")}
                  >
                    {isPlaying ? <Pause size={13} /> : <Play size={13} style={{ marginLeft: 1 }} />}
                  </button>
                  <div className="voice-rec-meta">
                    <div className="voice-rec-transcript">
                      {rec.transcript || t("（未转写到文字）")}
                    </div>
                    <div className="voice-rec-sub">
                      {dateLabel} · {formatRecordingDuration(rec.durationMs)}
                    </div>
                  </div>
                  <div className="voice-rec-actions">
                    {rec.transcript && (
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={() => {
                          window.stark.copyText(rec.transcript).catch(() => {});
                          setCopiedRecId(rec.id);
                          window.setTimeout(() => setCopiedRecId(null), 1500);
                        }}
                        title={t("复制转写文字")}
                      >
                        {copiedRecId === rec.id ? (
                          <Check size={13} style={{ color: "var(--diff-add-fg)" }} />
                        ) : (
                          <Copy size={13} />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => handleDeleteRecording(rec.id)}
                      title={t("删除录音")}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. 语音词典 */}
      <div className="settings-row-line" style={{ borderBottom: "none", paddingTop: 18 }}>
        <div>
          <div className="settings-row-label">
            {t("语音词典")}
            {(voice.dictionary?.length || 0) > 0 && (
              <span className="dock-icon-count" style={{ marginLeft: 8 }}>
                {voice.dictionary.length}
              </span>
            )}
          </div>
          <div className="settings-row-desc">{t("听写应能识别的词语或短语")}</div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => setDictModalOpen(true)}
        >
          {t("管理")}
        </button>
      </div>

      {/* Modal 1: Voice Persona Picker with Live TTS Preview */}
      {voiceModalOpen && (
        <div
          className="voice-modal-overlay"
          onClick={() => {
            window.speechSynthesis?.cancel();
            setPreviewingVoiceId(null);
            setVoiceModalOpen(false);
          }}
        >
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div>
                <div className="voice-modal-title">{t("选择语音")}</div>
                <div className="settings-row-desc">{t("点击试听按钮预览语音风格，将同步用于朗读与语音聊天")}</div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  window.speechSynthesis?.cancel();
                  setPreviewingVoiceId(null);
                  setVoiceModalOpen(false);
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="voice-persona-grid">
              {VOICE_PERSONAS.map((p) => {
                const selected = voice.voiceId === p.id;
                const playing = previewingVoiceId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`voice-persona-card ${selected ? "active" : ""}`}
                    onClick={() => updateVoice({ voiceId: p.id })}
                  >
                    <div className="voice-persona-top">
                      <span
                        className="voice-persona-orb"
                        style={{
                          background: `radial-gradient(circle at 35% 30%, #ffffff, ${p.accentColor})`,
                        }}
                      />
                      <button
                        type="button"
                        className="voice-persona-play"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePreviewVoice(p.id);
                        }}
                        title={playing ? t("停止试听") : t("试听语音")}
                      >
                        {playing ? <Pause size={12} /> : <Volume2 size={12.5} />}
                      </button>
                    </div>
                    <div className="voice-persona-name">
                      <span>{p.name}</span>
                      {selected && <Check size={13.5} style={{ color: "var(--accent-blue)" }} />}
                    </div>
                    <div className="voice-persona-desc">
                      {resolvedLang.startsWith("zh") ? p.descZh : p.descEn}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Real macOS System Permissions */}
      {permModalOpen && (
        <div className="voice-modal-overlay" onClick={() => setPermModalOpen(false)}>
          <div className="voice-modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <ShieldCheck size={18} style={{ color: "var(--accent-blue)" }} />
                <div>
                  <div className="voice-modal-title">{t("系统权限")}</div>
                  <div className="settings-row-desc">{t("实时检查 macOS 麦克风、屏幕录制与辅助功能授权状态")}</div>
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setPermModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="voice-perm-list">
              <div className="voice-perm-row">
                <div>
                  <div className="settings-row-label">{t("麦克风")}</div>
                  <div className="settings-row-desc">{t("语音聊天与消息听写所需")}</div>
                </div>
                <div className="voice-perm-actions">
                  {renderPermissionBadge(permissions?.microphone === "granted", permissions?.microphone)}
                  {permissions?.microphone !== "granted" ? (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={async () => {
                        const res = await window.stark.voiceRequestMic();
                        if (!res?.granted) {
                          await window.stark.voiceOpenPermissionPane("microphone");
                        }
                        refreshPermissions();
                        refreshMics();
                      }}
                    >
                      {t("请求授权")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => window.stark.voiceOpenPermissionPane("microphone")}
                      title={t("在系统设置中打开")}
                    >
                      <ExternalLink size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div className="voice-perm-row">
                <div>
                  <div className="settings-row-label">{t("屏幕录制")}</div>
                  <div className="settings-row-desc">{t("开启屏幕上下文时查看前台应用内容")}</div>
                </div>
                <div className="voice-perm-actions">
                  {renderPermissionBadge(permissions?.screen === "granted", permissions?.screen)}
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => window.stark.voiceOpenPermissionPane("screen")}
                  >
                    {t("打开系统设置")}
                  </button>
                </div>
              </div>

              <div className="voice-perm-row">
                <div>
                  <div className="settings-row-label">{t("辅助功能")}</div>
                  <div className="settings-row-desc">{t("在其他应用中使用全局听写快捷键")}</div>
                </div>
                <div className="voice-perm-actions">
                  {renderPermissionBadge(Boolean(permissions?.accessibility))}
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => window.stark.voiceOpenPermissionPane("accessibility")}
                  >
                    {t("打开系统设置")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Voice Dictionary Manager */}
      {dictModalOpen && (
        <div className="voice-modal-overlay" onClick={() => setDictModalOpen(false)}>
          <div className="voice-modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div>
                <div className="voice-modal-title">{t("语音词典")}</div>
                <div className="settings-row-desc">
                  {t("添加专有名词或口语纠偏，听写结束时自动替换为规范写法")}
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setDictModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="voice-dict-form">
              <input
                className="text-input"
                placeholder={t("目标词语（例如 S.T.A.R.K.）")}
                value={dictTerm}
                onChange={(e) => setDictTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddDictionaryEntry();
                }}
              />
              <input
                className="text-input"
                placeholder={t("口语替换词（可选，例如 斯塔克）")}
                value={dictSpoken}
                onChange={(e) => setDictSpoken(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddDictionaryEntry();
                }}
              />
              <button
                type="button"
                className="btn-primary"
                disabled={!dictTerm.trim()}
                onClick={handleAddDictionaryEntry}
              >
                {t("添加")}
              </button>
            </div>

            <div className="voice-dict-list">
              {(voice.dictionary || []).length === 0 ? (
                <div className="dock-icon-history-empty">
                  {t("暂无词典条目，添加常用产品名、代码术语或人名以提升听写准确度")}
                </div>
              ) : (
                voice.dictionary.map((item) => (
                  <div key={item.id} className="voice-dict-row">
                    <div>
                      <span style={{ fontWeight: 600 }}>{item.term}</span>
                      {item.spoken && (
                        <span style={{ color: "var(--text-muted)", marginLeft: 8, fontSize: 12 }}>
                          ← {item.spoken}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => handleRemoveDictionaryEntry(item.id)}
                      title={t("删除")}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
