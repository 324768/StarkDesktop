import type { VoiceConfig, VoiceDictionaryEntry } from "../types";

export interface VoicePersonaMeta {
  id: string;
  name: string;
  descZh: string;
  descEn: string;
  preferredVoices: string[];
  rate: number;
  pitch: number;
  accentColor: string;
}

export const VOICE_PERSONAS: VoicePersonaMeta[] = [
  {
    id: "Juniper",
    name: "Juniper",
    descZh: "自然明朗、亲切流畅",
    descEn: "Open, upbeat, and clear",
    preferredVoices: ["Tingting", "Samantha", "Flo", "Karen"],
    rate: 1.02,
    pitch: 1.04,
    accentColor: "#10B981",
  },
  {
    id: "Ember",
    name: "Ember",
    descZh: "沉稳自信、温暖有力",
    descEn: "Confident, warm, and steady",
    preferredVoices: ["Daniel", "Eddy", "Sinji", "Alex"],
    rate: 0.98,
    pitch: 0.92,
    accentColor: "#F97316",
  },
  {
    id: "Breeze",
    name: "Breeze",
    descZh: "轻快生动、充满活力",
    descEn: "Animated, bright, and energetic",
    preferredVoices: ["Meijia", "Shelley", "Samantha", "Tessa"],
    rate: 1.08,
    pitch: 1.1,
    accentColor: "#06B6D4",
  },
  {
    id: "Cove",
    name: "Cove",
    descZh: "从容直率、理性清晰",
    descEn: "Composed, direct, and grounded",
    preferredVoices: ["Reed", "Daniel", "Tingting", "Arthur"],
    rate: 0.96,
    pitch: 0.94,
    accentColor: "#3B82F6",
  },
  {
    id: "Sol",
    name: "Sol",
    descZh: "干练果断、节奏利落",
    descEn: "Savvy, crisp, and focused",
    preferredVoices: ["Karen", "Tingting", "Victoria", "Moira"],
    rate: 1.05,
    pitch: 1.0,
    accentColor: "#EAB308",
  },
  {
    id: "Vale",
    name: "Vale",
    descZh: "温和舒缓、娓娓道来",
    descEn: "Calm, inquisitive, and gentle",
    preferredVoices: ["Moira", "Meijia", "Martha", "Tingting"],
    rate: 0.94,
    pitch: 1.02,
    accentColor: "#8B5CF6",
  },
  {
    id: "Arbor",
    name: "Arbor",
    descZh: "随和自然、轻松对话",
    descEn: "Easygoing and versatile",
    preferredVoices: ["Oliver", "Daniel", "Sinji", "Fred"],
    rate: 1.0,
    pitch: 0.96,
    accentColor: "#16A34A",
  },
  {
    id: "Maple",
    name: "Maple",
    descZh: "爽朗坦诚、清晰悦耳",
    descEn: "Cheerful and candid",
    preferredVoices: ["Tessa", "Tingting", "Samantha", "Flo"],
    rate: 1.04,
    pitch: 1.08,
    accentColor: "#EC4899",
  },
  {
    id: "Spruce",
    name: "Spruce",
    descZh: "低沉笃定、娓娓叙述",
    descEn: "Calm, deep, and affirming",
    preferredVoices: ["Aaron", "Daniel", "Reed", "Eddy"],
    rate: 0.92,
    pitch: 0.86,
    accentColor: "#6366F1",
  },
];

export const VOICE_INPUT_SHORTCUT_PRESETS: Array<{ value: string; label: string }> = [
  { value: "Shift+Command+D", label: "⇧⌘D" },
  { value: "Alt+Space", label: "⌥Space" },
  { value: "Control+Command+D", label: "⌃⌘D" },
  { value: "Alt+Command+D", label: "⌥⌘D" },
  { value: "", label: "关闭" },
];

export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  microphoneId: "default",
  microphoneLabel: "",
  language: "auto",
  voiceId: "Juniper",
  voiceChatShortcut: "",
  screenContext: true,
  voiceInputShortcut: "Shift+Command+D",
  globalDictationShortcut: "",
  singlePressShortcut: "",
  pauseMediaOnDictation: true,
  dictionary: [],
};

export function normalizeVoiceConfig(raw?: Partial<VoiceConfig> | null): VoiceConfig {
  const base = raw || {};
  return {
    microphoneId: typeof base.microphoneId === "string" && base.microphoneId ? base.microphoneId : "default",
    microphoneLabel: typeof base.microphoneLabel === "string" ? base.microphoneLabel : "",
    language: typeof base.language === "string" && base.language ? base.language : "auto",
    voiceId: typeof base.voiceId === "string" && base.voiceId ? base.voiceId : "Juniper",
    voiceChatShortcut: typeof base.voiceChatShortcut === "string" ? base.voiceChatShortcut : "",
    screenContext: base.screenContext !== false,
    voiceInputShortcut:
      typeof base.voiceInputShortcut === "string" ? base.voiceInputShortcut : "Shift+Command+D",
    globalDictationShortcut:
      typeof base.globalDictationShortcut === "string" ? base.globalDictationShortcut : "",
    singlePressShortcut:
      typeof base.singlePressShortcut === "string" ? base.singlePressShortcut : "",
    pauseMediaOnDictation: base.pauseMediaOnDictation !== false,
    dictionary: Array.isArray(base.dictionary) ? base.dictionary : [],
  };
}

export function formatAcceleratorMac(acc?: string | null): string {
  const clean = String(acc || "").trim();
  if (!clean) return "";
  const parts = clean.split("+").map((p) => p.trim()).filter(Boolean);
  const symMap: Record<string, string> = {
    Command: "⌘",
    Cmd: "⌘",
    CommandOrControl: "⌘",
    Meta: "⌘",
    Control: "⌃",
    Ctrl: "⌃",
    Alt: "⌥",
    Option: "⌥",
    Shift: "⇧",
    Space: "Space",
    Return: "↵",
    Enter: "↵",
    Escape: "Esc",
    Backspace: "⌫",
    Tab: "⇥",
    Up: "↑",
    Down: "↓",
    Left: "←",
    Right: "→",
  };
  return parts.map((p) => symMap[p] || (p.length === 1 ? p.toUpperCase() : p)).join("");
}

export function keyboardEventToAccelerator(e: KeyboardEvent | React.KeyboardEvent): string | null {
  const key = e.key;
  if (["Meta", "Control", "Alt", "Shift", "CapsLock", "Dead"].includes(key)) {
    return null;
  }
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Control");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Command");
  if (mods.length === 0) return null;

  let mainKey = key;
  if (e.code === "Space" || key === " ") mainKey = "Space";
  else if (e.code?.startsWith("Key")) mainKey = e.code.slice(3).toUpperCase();
  else if (e.code?.startsWith("Digit")) mainKey = e.code.slice(5);
  else if (key.length === 1) mainKey = key.toUpperCase();
  else if (key === "ArrowUp") mainKey = "Up";
  else if (key === "ArrowDown") mainKey = "Down";
  else if (key === "ArrowLeft") mainKey = "Left";
  else if (key === "ArrowRight") mainKey = "Right";

  return [...mods, mainKey].join("+");
}

export function matchesAccelerator(e: KeyboardEvent, acc?: string | null): boolean {
  const clean = String(acc || "").trim();
  if (!clean) return false;
  const parts = clean.split("+").map((p) => p.trim());
  const wantMeta = parts.some((p) => p === "Command" || p === "Cmd" || p === "CommandOrControl" || p === "Meta");
  const wantCtrl = parts.some((p) => p === "Control" || p === "Ctrl");
  const wantAlt = parts.some((p) => p === "Alt" || p === "Option");
  const wantShift = parts.some((p) => p === "Shift");
  if (e.metaKey !== wantMeta || e.ctrlKey !== wantCtrl || e.altKey !== wantAlt || e.shiftKey !== wantShift) {
    return false;
  }
  const keyToken = parts[parts.length - 1];
  if (!keyToken) return false;
  if (keyToken === "Space") return e.code === "Space" || e.key === " ";
  if (keyToken.length === 1) {
    if (e.code === `Key${keyToken.toUpperCase()}` || e.code === `Digit${keyToken}`) return true;
    return e.key.toLowerCase() === keyToken.toLowerCase();
  }
  return e.key.toLowerCase() === keyToken.toLowerCase();
}

export function applyVoiceDictionary(text: string, dictionary?: VoiceDictionaryEntry[]): string {
  if (!text || !dictionary || dictionary.length === 0) return text;
  let out = text;
  for (const item of dictionary) {
    const term = String(item?.term || "").trim();
    if (!term) continue;
    const spoken = String(item?.spoken || "").trim();
    if (spoken) {
      const escaped = spoken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(escaped, "gi"), term);
    } else if (/^[a-zA-Z0-9._-]+$/.test(term)) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(`\\b${escaped}\\b`, "gi"), term);
    }
  }
  return out;
}

export function speakWithPersona(
  text: string,
  voiceId = "Juniper",
  lang = "zh-CN",
  callbacks?: { onEnd?: () => void; onError?: () => void }
): SpeechSynthesisUtterance | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const clean = String(text || "").trim();
  if (!clean) return null;

  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(clean.slice(0, 4000));
  const resolvedLang = lang === "auto" ? (/[一-龥]/.test(clean) ? "zh-CN" : "en-US") : lang;
  utter.lang = resolvedLang;

  const voices = window.speechSynthesis.getVoices() || [];
  const persona = VOICE_PERSONAS.find((p) => p.id === voiceId);
  if (persona) {
    utter.rate = persona.rate;
    utter.pitch = persona.pitch;
    const wantZh = resolvedLang.toLowerCase().startsWith("zh");
    let matched: SpeechSynthesisVoice | undefined;
    for (const pref of persona.preferredVoices) {
      matched = voices.find(
        (v) =>
          v.name.toLowerCase().includes(pref.toLowerCase()) &&
          (wantZh ? v.lang.toLowerCase().startsWith("zh") : !v.lang.toLowerCase().startsWith("zh"))
      );
      if (matched) break;
    }
    if (!matched) {
      matched = voices.find((v) =>
        v.lang.toLowerCase().startsWith(resolvedLang.split("-")[0].toLowerCase())
      );
    }
    if (matched) utter.voice = matched;
  } else {
    const direct = voices.find((v) => v.voiceURI === voiceId || v.name === voiceId);
    if (direct) utter.voice = direct;
  }

  utter.onend = () => callbacks?.onEnd?.();
  utter.onerror = () => callbacks?.onError?.();
  window.speechSynthesis.speak(utter);
  return utter;
}
