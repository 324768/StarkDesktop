import React, { useId } from "react";
import type { BotCharacterId, BotInkId, BotProfile } from "../types";

// Authentic DS-Bot ink palette (adapted from Fei-Craft/DS-Bot, Apache-2.0)
export const BOT_INKS: Record<
  BotInkId,
  { label: string; light: string; dark: string; gradient?: [string, string, string] }
> = {
  deepseek: { label: "深海蓝", light: "#4D6BFE", dark: "#6A84FF" },
  aurora: {
    label: "极光青",
    light: "#00B8D4",
    dark: "#2EE6E0",
    gradient: ["#A4FFB0", "#00F0E4", "#2E9EF7"],
  },
  rose: { label: "玫红", light: "#EC2F6B", dark: "#FF5A7A" },
  sky: { label: "天青", light: "#0AA8D6", dark: "#2EE6E0" },
  tangerine: { label: "琥珀橙", light: "#FF6900", dark: "#FF8A2E" },
  violet: { label: "星云紫", light: "#8B5CF6", dark: "#A78BFA" },
  green: { label: "翡翠绿", light: "#10B981", dark: "#34D399" },
  charcoal: { label: "炭黑", light: "#18181B", dark: "#E4E4E7" },
};

export const BOT_CHARACTERS: Array<{ id: BotCharacterId; label: string }> = [
  { id: "cloud", label: "云朵" },
  { id: "star", label: "硅星" },
  { id: "spark", label: "闪耀" },
  { id: "orbit", label: "轨道" },
  { id: "prism", label: "棱镜" },
  { id: "cube", label: "魔方" },
];

export function resolveBotInk(color?: string): string {
  const key = (color || "deepseek") as BotInkId;
  return BOT_INKS[key]?.light || "#4D6BFE";
}

/**
 * Codex Desktop `dot` style plump fluffy cloud icon with gentle smiling eyes
 */
export const DotCloudNavIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 3.2c1.9 0 3.4 1.1 4.05 2.55 1.85-.05 3.5 1.1 4.05 2.8.55 1.65-.05 3.45-1.35 4.45.95 1.35.95 3.2-.1 4.55-1.1 1.4-2.95 2-4.65 1.55-.85 1.1-2.2 1.75-3.7 1.75s-2.85-.65-3.7-1.75c-1.7.45-3.55-.15-4.65-1.55-1.05-1.35-1.05-3.2-.1-4.55-1.3-1-1.9-2.8-1.35-4.45.55-1.7 2.2-2.85 4.05-2.8C8.6 4.3 10.1 3.2 12 3.2Z" />
    <path d="M8.7 11.1c.45-.65 1.35-.65 1.8 0" />
    <path d="M13.5 11.1c.45-.65 1.35-.65 1.8 0" />
  </svg>
);

/** Codex Desktop sidebar icons (refined 1.6px hairline weight matching macOS Codex) */
export const CodexAutomationsIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.8" y="4.8" width="16.4" height="15.4" rx="4" />
    <path d="M8.5 3.2v3M15.5 3.2v3" />
    <path d="m9.2 13 2.1 2.2 3.8-4.2" />
  </svg>
);

export const CodexLibraryIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8.5 5.2h6.8l3.2 3.2v8.2a2 2 0 0 1-2 2H8.5" />
    <path d="M5.5 7.6a2 2 0 0 1 2-2h5.2l3.3 3.3v8.5a2 2 0 0 1-2 2H7.5a2 2 0 0 1-2-2V7.6Z" />
    <path d="M12.7 5.6v3.3H16" />
  </svg>
);

export const CodexReviewIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="7" cy="6.2" r="2.1" />
    <circle cx="7" cy="17.8" r="2.1" />
    <circle cx="17" cy="17.8" r="2.1" />
    <path d="M7 8.3v7.4" />
    <path d="M13 6.2h1.4a2.6 2.6 0 0 1 2.6 2.6v6.9" />
    <path d="m14.8 4.4-2 1.8 2 1.8" />
  </svg>
);

export const CodexPluginsIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15.8 19.3A8.2 8.2 0 1 1 20.2 12c0 2.5-1.5 4.2-3.6 4.2-1.7 0-2.8-1.1-2.8-2.8V9.2" />
    <circle cx="11.5" cy="12" r="2.7" />
  </svg>
);

export const CodexSitesIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="4" width="6.4" height="6.4" rx="1.8" />
    <circle cx="16.8" cy="7.2" r="3.2" />
    <circle cx="7.2" cy="16.8" r="3.2" />
    <rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.8" />
  </svg>
);

export const CodexAgentsIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="6" y="4.8" width="12" height="8.8" rx="3.4" />
    <circle cx="10" cy="9.2" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="14" cy="9.2" r="0.9" fill="currentColor" stroke="none" />
    <path d="M5.5 20c1.4-2.5 3.8-3.8 6.5-3.8s5.1 1.3 6.5 3.8" />
  </svg>
);

export const CodexMoreIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="7.8" cy="7.8" r="2.7" />
    <circle cx="16.2" cy="7.8" r="2.7" />
    <circle cx="7.8" cy="16.2" r="2.7" />
    <circle cx="16.2" cy="16.2" r="2.7" />
  </svg>
);

export const CodexCustomizeIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4.5 8.5h7.2M16.3 8.5h3.2" />
    <circle cx="14" cy="8.5" r="2.2" />
    <path d="M4.5 15.5h3.2M12.3 15.5h7.2" />
    <circle cx="10" cy="15.5" r="2.2" />
  </svg>
);

export const CodexGripIcon: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <circle cx="6" cy="4" r="1.05" />
    <circle cx="10" cy="4" r="1.05" />
    <circle cx="6" cy="8" r="1.05" />
    <circle cx="10" cy="8" r="1.05" />
    <circle cx="6" cy="12" r="1.05" />
    <circle cx="10" cy="12" r="1.05" />
  </svg>
);

/** Exact Codex Desktop macOS sidebar toggle icon aligned with traffic lights (Screenshot 6) */
export const CodexSidebarToggleIcon: React.FC<{ size?: number }> = ({ size = 19 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.55"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="2.75" y="4.5" width="18.5" height="15" rx="4.2" />
    <path d="M9.2 4.5v15" />
  </svg>
);

export const CodexHealthIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3.4 5.2 6.2v5.3c0 4.5 2.9 7.8 6.8 9.1 3.9-1.3 6.8-4.6 6.8-9.1V6.2L12 3.4Z" />
    <path d="M12 15.2s-3.1-1.9-3.1-4a1.85 1.85 0 0 1 3.1-1.35A1.85 1.85 0 0 1 15.1 11.2c0 2.1-3.1 4-3.1 4Z" />
  </svg>
);

export const BotAvatar: React.FC<{
  character?: string;
  color?: string;
  size?: number;
  running?: boolean;
}> = ({ character = "cloud", color = "deepseek", size = 34, running = false }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ink = BOT_INKS[(color as BotInkId) || "deepseek"] || BOT_INKS.deepseek;
  const fillVal = ink.gradient ? `url(#bot-grad-${uid})` : ink.light;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className={running ? "sbot-avatar-pulse" : undefined}
      style={{ display: "block", flexShrink: 0 }}
      aria-hidden="true"
    >
      {ink.gradient && (
        <defs>
          <linearGradient id={`bot-grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={ink.gradient[0]} />
            <stop offset="45%" stopColor={ink.gradient[1]} />
            <stop offset="100%" stopColor={ink.gradient[2]} />
          </linearGradient>
        </defs>
      )}

      {character === "star" ? (
        <g>
          <rect x="2" y="2" width="36" height="36" rx="12" fill={fillVal} />
          <path
            d="M20 8.5c.8 6.4 2.9 8.5 9.3 9.3-6.4.8-8.5 2.9-9.3 9.3-.8-6.4-2.9-8.5-9.3-9.3 6.4-.8 8.5-2.9 9.3-9.3Z"
            fill="#ffffff"
          />
          <circle cx="16.5" cy="18.2" r="1.15" fill={ink.light} />
          <circle cx="23.5" cy="18.2" r="1.15" fill={ink.light} />
        </g>
      ) : character === "spark" ? (
        <g>
          <circle cx="20" cy="20" r="18" fill={fillVal} />
          <path d="M13 18.5c1-1.3 2.6-1.3 3.6 0" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M23.4 18.5c1-1.3 2.6-1.3 3.6 0" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M16.5 24c1.9 1.6 5.1 1.6 7 0" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" fill="none" />
        </g>
      ) : character === "orbit" ? (
        <g>
          <circle cx="20" cy="20" r="17.5" fill={fillVal} />
          <ellipse cx="20" cy="20" rx="13" ry="5.5" transform="rotate(-24 20 20)" stroke="rgba(255,255,255,0.65)" strokeWidth="1.7" fill="none" />
          <circle cx="16" cy="18.5" r="1.8" fill="#ffffff" />
          <circle cx="24" cy="18.5" r="1.8" fill="#ffffff" />
        </g>
      ) : character === "prism" ? (
        <g>
          <path d="M20 3L35 12v16L20 37 5 28V12L20 3Z" fill={fillVal} />
          <circle cx="15.5" cy="18.5" r="2" fill="#ffffff" />
          <circle cx="24.5" cy="18.5" r="2" fill="#ffffff" />
          <path d="M17.5 24.2h5" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : character === "cube" ? (
        <g>
          <rect x="3.5" y="3.5" width="33" height="33" rx="9" fill={fillVal} />
          <rect x="12" y="15.5" width="4.5" height="5" rx="2.2" fill="#ffffff" />
          <rect x="23.5" y="15.5" width="4.5" height="5" rx="2.2" fill="#ffffff" />
        </g>
      ) : (
        /* Default: soft plump Codex dot cloud character */
        <g>
          <path
            d="M20 4.6c3.2 0 5.8 1.9 6.9 4.4 3.1-.1 5.9 1.9 6.9 4.8.9 2.8-.1 5.9-2.3 7.6 1.6 2.3 1.6 5.5-.2 7.8-1.9 2.4-5 3.4-7.9 2.6-1.4 1.9-3.7 3-6.3 3s-4.9-1.1-6.3-3c-2.9.8-6-.2-7.9-2.6-1.8-2.3-1.8-5.5-.2-7.8-2.2-1.7-3.2-4.8-2.3-7.6 1-2.9 3.8-4.9 6.9-4.8C11.3 6.5 13.9 4.6 17.1 4.6h2.9Z"
            fill={fillVal}
          />
          <path d="M13.6 18.6c1-1.4 2.7-1.4 3.7 0" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" fill="none" />
          <path d="M22.7 18.6c1-1.4 2.7-1.4 3.7 0" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" fill="none" />
        </g>
      )}
    </svg>
  );
};

export const GroupAvatarCollage: React.FC<{ members: BotProfile[]; size?: number }> = ({
  members,
  size = 34,
}) => {
  const show = members.slice(0, 4);
  const cell = Math.floor((size - 4) / 2);
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 10,
        background: "var(--bg-surface)",
        border: "1px solid var(--border-subtle)",
        display: "grid",
        gridTemplateColumns: "repeat(2, 1fr)",
        placeItems: "center",
        padding: 2,
        gap: 1,
        flexShrink: 0,
      }}
    >
      {show.map((m) => (
        <BotAvatar key={m.id} character={m.character} color={m.color} size={cell} />
      ))}
    </div>
  );
};
