import type { NotificationConfig, TurnCompleteNotifyMode } from "../types";

export const DEFAULT_NOTIFICATION_CONFIG: NotificationConfig = {
  turnComplete: "unfocused",
  permission: true,
  question: true,
  friday: true,
  sound: "default",
};

export function normalizeNotificationConfig(
  raw?: Partial<NotificationConfig> | null,
  legacyEnabled?: boolean
): NotificationConfig {
  const base: NotificationConfig =
    legacyEnabled === false && !raw
      ? {
          turnComplete: "never",
          permission: false,
          question: false,
          friday: false,
          sound: "default",
        }
      : DEFAULT_NOTIFICATION_CONFIG;

  const mode = raw?.turnComplete;
  const turnComplete: TurnCompleteNotifyMode =
    mode === "never" || mode === "unfocused" || mode === "always" ? mode : base.turnComplete;

  return {
    turnComplete,
    permission: typeof raw?.permission === "boolean" ? raw.permission : base.permission,
    question: typeof raw?.question === "boolean" ? raw.question : base.question,
    friday: typeof raw?.friday === "boolean" ? raw.friday : base.friday,
    sound: typeof raw?.sound === "string" && raw.sound.trim() ? raw.sound.trim() : base.sound,
  };
}

export function stripMarkdownForNotification(text: string, maxLen = 120): string {
  const clean = String(text || "")
    .replace(/```[\s\S]*?```/g, " [代码] ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^[#>\-*+]\s+/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * Detects whether an assistant reply ends with a direct question directed to the user
 * (ignoring fenced code blocks so code containing `?` is never misclassified).
 */
export function isConversationalQuestion(text: string): boolean {
  const withoutCode = String(text || "")
    .replace(/```[\s\S]*?```/g, "")
    .trim();
  if (!withoutCode) return false;
  const lines = withoutCode
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return false;
  const lastLine = lines[lines.length - 1]
    .replace(/[*_~`"'）)》】\]]+$/g, "")
    .trim();
  return /[?？]$/.test(lastLine);
}

export const FALLBACK_MAC_SOUNDS: string[] = [
  "Glass",
  "Ping",
  "Pop",
  "Tink",
  "Hero",
  "Purr",
  "Submarine",
  "Blow",
  "Bottle",
  "Frog",
  "Funk",
  "Morse",
  "Sosumi",
  "Basso",
];
