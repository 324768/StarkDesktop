import React from "react";

/**
 * Exact 8-lobe Codex Skydive scalloped cloud + cursor pointer glyph.
 * Matches Settings sidebar (outline), Sidebar footer launch button (solid),
 * and the floating sky-blue glowing orb (Image 3).
 */
const CLOUD_PATH =
  "M12 2.2 C13.5 2.2 14.5 3.1 15.1 4.1 C16.3 3.8 17.7 4.3 18.5 5.4 C19.3 6.5 19.3 7.9 18.8 9.0 C19.9 9.7 20.6 10.8 20.6 12.1 C20.6 13.5 19.8 14.6 18.7 15.2 C19.1 16.4 18.7 17.8 17.6 18.6 C16.5 19.4 15.1 19.4 14.0 18.8 C13.4 19.9 12.3 20.6 11.0 20.6 C9.6 20.6 8.5 19.8 7.9 18.7 C6.7 19.1 5.3 18.6 4.5 17.5 C3.7 16.4 3.7 15.0 4.3 13.9 C3.2 13.2 2.5 12.1 2.5 10.8 C2.5 9.4 3.3 8.3 4.4 7.7 C4.0 6.5 4.4 5.1 5.5 4.3 C6.6 3.5 8.0 3.5 9.1 4.1 C9.8 2.9 10.8 2.2 12 2.2 Z";

const CURSOR_PATH = "M9.3 8.5 L15.7 11.1 L12.7 12.3 L11.5 15.3 Z";

export const SkydiveNavIcon: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.65"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={CLOUD_PATH} />
    <path d={CURSOR_PATH} fill="currentColor" stroke="none" />
  </svg>
);

export const SkydiveLaunchIcon: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d={CLOUD_PATH} fill="currentColor" />
    <path d={CURSOR_PATH} fill="#ffffff" />
  </svg>
);

export const SkydiveGlowingOrb: React.FC<{
  size?: number;
  state?: "listening" | "working" | "idle";
}> = ({ size = 56, state = "listening" }) => (
  <div className={`skydive-orb-shell state-${state}`} style={{ width: size, height: size }}>
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="skydive-orb-svg">
      <defs>
        <radialGradient id="skydiveOrbGrad" cx="38%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#bce7ff" stopOpacity="0.96" />
          <stop offset="48%" stopColor="#72c4ff" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#42a5f5" stopOpacity="0.88" />
        </radialGradient>
        <radialGradient id="skydiveOrbShine" cx="35%" cy="24%" r="48%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={CLOUD_PATH} fill="url(#skydiveOrbGrad)" stroke="rgba(255,255,255,0.65)" strokeWidth="0.6" />
      <path d={CLOUD_PATH} fill="url(#skydiveOrbShine)" />
      <path d={CURSOR_PATH} fill="#0c2d48" />
    </svg>
  </div>
);
