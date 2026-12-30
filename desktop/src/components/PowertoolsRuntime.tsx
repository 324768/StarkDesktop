import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  GitBranch,
  Loader2,
  RefreshCw,
  Zap,
} from "lucide-react";
import type { ChatMessage, GitBranchItem, PowertoolsBeamTheme, PowertoolsConfig } from "../types";
import { useI18n } from "../i18n";

export const POWERTOOLS_THEME_PRESETS: Array<{
  id: PowertoolsConfig["cssTheme"];
  name: string;
  subtitle: string;
  swatches: [string, string, string];
}> = [
  {
    id: "default",
    name: "默认 Codex",
    subtitle: "保持 S.T.A.R.K. 原生纯净界面",
    swatches: ["#ffffff", "#f7f7f7", "#1677ff"],
  },
  {
    id: "warm-paper",
    name: "暖纸书卷",
    subtitle: "护眼羊皮暖白 + 赤陶橙点缀",
    swatches: ["#FAF7F2", "#F2EDE4", "#D97757"],
  },
  {
    id: "morandi",
    name: "莫兰迪矿物",
    subtitle: "低饱和灰绿矿物色调 + 深青点缀",
    swatches: ["#EFF3F1", "#E3E9E6", "#5A7D7C"],
  },
  {
    id: "pixel-mascots",
    name: "像素三玩偶",
    subtitle: "输入框顶部 Claude / Codex / Gemini 60fps 律动",
    swatches: ["#8B5CF6", "#34D399", "#5CC6FC"],
  },
  {
    id: "custom",
    name: "自定义 CSS",
    subtitle: "加载 ~/.stark/powertools/custom.css",
    swatches: ["#18181b", "#7c3aed", "#06b6d4"],
  },
];

export const BEAM_THEME_PRESETS: Array<{
  id: PowertoolsBeamTheme;
  label: string;
  gradient: string;
}> = [
  {
    id: "aurora",
    label: "极光",
    gradient: "conic-gradient(from var(--pt-beam-angle), #38bdf8, #818cf8, #c084fc, #34d399, #38bdf8)",
  },
  {
    id: "cyber",
    label: "赛博",
    gradient: "conic-gradient(from var(--pt-beam-angle), #00f5d4, #00bbf9, #9b5de5, #f15bb5, #00f5d4)",
  },
  {
    id: "emerald",
    label: "翡翠",
    gradient: "conic-gradient(from var(--pt-beam-angle), #10b981, #34d399, #06b6d4, #6ee7b7, #10b981)",
  },
  {
    id: "lava",
    label: "熔岩",
    gradient: "conic-gradient(from var(--pt-beam-angle), #f97316, #ef4444, #f59e0b, #ec4899, #f97316)",
  },
  {
    id: "sakura",
    label: "樱粉",
    gradient: "conic-gradient(from var(--pt-beam-angle), #f472b6, #c084fc, #fb7185, #f9a8d4, #f472b6)",
  },
  {
    id: "mono",
    label: "极简银",
    gradient: "conic-gradient(from var(--pt-beam-angle), #18181b, #a1a1aa, #e4e4e7, #52525b, #18181b)",
  },
];

// Adapted 1:1 from WhiteBr1ck/agy-powertools/lib/custom-css-themes.mjs for S.T.A.R.K. Desktop CSS variables
const WARM_PAPER_STARK_CSS = `
:root, [data-theme="light"] {
  --bg-canvas: #FAF7F2 !important;
  --bg-sidebar: #F2EDE4 !important;
  --bg-elevated: #FFFDF9 !important;
  --bg-surface: #EFE8DC !important;
  --bg-composer: #FFFFFF !important;
  --bg-hover: rgba(42, 37, 32, 0.05) !important;
  --bg-active: rgba(42, 37, 32, 0.09) !important;
  --bg-user-bubble: #F1E5D8 !important;
  --border-subtle: #E2D9CB !important;
  --border-strong: #D5C8B6 !important;
  --text-primary: #2A2520 !important;
  --text-secondary: #6E655A !important;
  --text-muted: #9A8F82 !important;
  --accent-blue: #D97757 !important;
  --accent-blue-ring: #D97757 !important;
  --accent-blue-soft: #E9B39E !important;
}
[data-theme="dark"] {
  --bg-canvas: #24221E !important;
  --bg-sidebar: #1B1916 !important;
  --bg-elevated: #2C2924 !important;
  --bg-surface: #302C26 !important;
  --bg-composer: #2C2924 !important;
  --bg-hover: rgba(239, 233, 223, 0.06) !important;
  --bg-active: rgba(239, 233, 223, 0.11) !important;
  --bg-user-bubble: #3B322A !important;
  --border-subtle: #3C372F !important;
  --border-strong: #4A443B !important;
  --text-primary: #EFE9DF !important;
  --text-secondary: #A69C8F !important;
  --text-muted: #7C7368 !important;
  --accent-blue: #D98A63 !important;
  --accent-blue-ring: #D98A63 !important;
  --accent-blue-soft: #7E513A !important;
}
`;

const MORANDI_STARK_CSS = `
:root, [data-theme="light"] {
  --bg-canvas: #EFF3F1 !important;
  --bg-sidebar: #E3E9E6 !important;
  --bg-elevated: #F8FAF9 !important;
  --bg-surface: #DFE7E3 !important;
  --bg-composer: #F8FAF9 !important;
  --bg-hover: rgba(34, 43, 42, 0.05) !important;
  --bg-active: rgba(34, 43, 42, 0.09) !important;
  --bg-user-bubble: #D8E4E0 !important;
  --border-subtle: #CFDAD5 !important;
  --border-strong: #C0CFC9 !important;
  --text-primary: #222B2A !important;
  --text-secondary: #5C6B68 !important;
  --text-muted: #849490 !important;
  --accent-blue: #5A7D7C !important;
  --accent-blue-ring: #5A7D7C !important;
  --accent-blue-soft: #9BB7B6 !important;
}
[data-theme="dark"] {
  --bg-canvas: #181D20 !important;
  --bg-sidebar: #121619 !important;
  --bg-elevated: #20262A !important;
  --bg-surface: #22292E !important;
  --bg-composer: #20262A !important;
  --bg-hover: rgba(227, 234, 235, 0.06) !important;
  --bg-active: rgba(227, 234, 235, 0.1) !important;
  --bg-user-bubble: #243338 !important;
  --border-subtle: #2F393F !important;
  --border-strong: #3D494F !important;
  --text-primary: #E3EAEB !important;
  --text-secondary: #8FA0A6 !important;
  --text-muted: #687980 !important;
  --accent-blue: #7BA6A8 !important;
  --accent-blue-ring: #7BA6A8 !important;
  --accent-blue-soft: #436264 !important;
}
`;

// Exact pixel-art three mascots adapted from @FantasticSkyBaby & agy-powertools onto .composer-box
const PIXEL_MASCOTS_STARK_CSS = `
.composer-outer {
  padding-top: 28px !important;
}
.composer-box {
  position: relative !important;
  overflow: visible !important;
}
@keyframes pt-idle-bob {
  0%, 100% { transform: translate3d(0, 0, 0); }
  50% { transform: translate3d(0, -2.5px, 0); }
}
@keyframes pt-claude-think {
  0%, 100% { transform: translate3d(0, 0, 0) scale3d(1, 1, 1) rotate3d(0, 0, 1, 0deg); }
  15% { transform: translate3d(0, 1.8px, 0) scale3d(1.07, 0.92, 1) rotate3d(0, 0, 1, -2.2deg); }
  40% { transform: translate3d(0, -7.5px, 0) scale3d(0.95, 1.06, 1) rotate3d(0, 0, 1, 3.2deg); }
  60% { transform: translate3d(0, -0.8px, 0) scale3d(1.04, 0.96, 1) rotate3d(0, 0, 1, -2.6deg); }
  80% { transform: translate3d(0, -4.2px, 0) scale3d(0.98, 1.03, 1) rotate3d(0, 0, 1, 1.8deg); }
}
@keyframes pt-duo-think {
  0%, 100% { transform: translate3d(0, 0, 0) scale3d(1, 1, 1) rotate3d(0, 0, 1, 0deg); }
  22% { transform: translate3d(0, -7px, 0) scale3d(0.96, 1.05, 1) rotate3d(0, 0, 1, -2.6deg); }
  48% { transform: translate3d(0, 1.5px, 0) scale3d(1.06, 0.93, 1) rotate3d(0, 0, 1, 0deg); }
  74% { transform: translate3d(0, -5.2px, 0) scale3d(0.98, 1.03, 1) rotate3d(0, 0, 1, 2.6deg); }
}
@keyframes pt-claude-glow {
  0%, 100% { filter: drop-shadow(0 0 12px rgba(224, 109, 83, 0.85)); }
  20% { filter: drop-shadow(0 0 14px rgba(251, 188, 4, 0.85)); }
  40% { filter: drop-shadow(0 0 15px rgba(155, 114, 203, 0.9)); }
  60% { filter: drop-shadow(0 0 14px rgba(92, 198, 252, 0.88)); }
  80% { filter: drop-shadow(0 0 14px rgba(244, 114, 182, 0.85)); }
}
@keyframes pt-duo-glow {
  0%, 100% { filter: drop-shadow(0 0 13px rgba(16, 163, 127, 0.88)); }
  18% { filter: drop-shadow(0 0 14px rgba(52, 211, 153, 0.88)); }
  36% { filter: drop-shadow(0 0 15px rgba(66, 133, 244, 0.9)); }
  54% { filter: drop-shadow(0 0 15px rgba(92, 198, 252, 0.9)); }
  72% { filter: drop-shadow(0 0 15px rgba(155, 114, 203, 0.9)); }
  88% { filter: drop-shadow(0 0 14px rgba(244, 114, 182, 0.85)); }
}
.composer-box::after {
  content: "";
  position: absolute;
  right: 138px;
  bottom: calc(100% - 7px);
  width: 56px;
  height: 70px;
  z-index: 8;
  pointer-events: none;
  image-rendering: pixelated;
  transform-origin: center bottom;
  backface-visibility: hidden;
  will-change: transform;
  background-repeat: no-repeat;
  background-position: center bottom;
  background-size: contain;
  filter: drop-shadow(0 0 10px rgba(155, 114, 203, 0.35));
  animation: pt-idle-bob 2.8s ease-in-out infinite;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 20' shape-rendering='crispEdges'%3E%3Crect x='4' y='1' width='2' height='2' fill='%239B72CB'/%3E%3Crect x='10' y='1' width='2' height='2' fill='%239B72CB'/%3E%3Crect x='4' y='3' width='8' height='5' fill='%238B5CF6'/%3E%3Crect x='5' y='4' width='6' height='1' fill='%23A78BFA'/%3E%3Crect x='5' y='5' width='1' height='2' fill='%2311131A'/%3E%3Crect x='10' y='5' width='1' height='2' fill='%2311131A'/%3E%3Crect x='7' y='6' width='2' height='1' fill='%23F472B6'/%3E%3Crect x='3' y='8' width='10' height='2' fill='%235CC6FC'/%3E%3Crect x='4' y='9' width='8' height='1' fill='%23F472B6'/%3E%3Crect x='5' y='10' width='6' height='1' fill='%23FBBF24'/%3E%3Crect x='7' y='11' width='2' height='1' fill='%23FBBF24'/%3E%3Crect x='2' y='12' width='2' height='3' fill='%23E06D53'/%3E%3Crect x='12' y='12' width='2' height='3' fill='%23E06D53'/%3E%3Crect x='4' y='12' width='8' height='5' fill='%23E06D53'/%3E%3Crect x='5' y='12' width='6' height='1' fill='%23F28B72'/%3E%3Crect x='5' y='14' width='1' height='2' fill='%231A1822'/%3E%3Crect x='10' y='14' width='1' height='2' fill='%231A1822'/%3E%3Crect x='5' y='17' width='1' height='2' fill='%23C85A42'/%3E%3Crect x='7' y='17' width='1' height='2' fill='%23C85A42'/%3E%3Crect x='9' y='17' width='1' height='2' fill='%23C85A42'/%3E%3Crect x='11' y='17' width='1' height='2' fill='%23C85A42'/%3E%3C/svg%3E");
}
.composer-box::before {
  content: "";
  position: absolute;
  right: 18px;
  bottom: calc(100% - 7px);
  width: 112px;
  height: 58px;
  z-index: 8;
  pointer-events: none;
  image-rendering: pixelated;
  transform-origin: center bottom;
  backface-visibility: hidden;
  will-change: transform;
  background-repeat: no-repeat, no-repeat;
  background-position: 4px bottom, right bottom;
  background-size: 48px 49px, 52px 56px;
  filter: drop-shadow(0 0 8px rgba(92, 198, 252, 0.35));
  animation: pt-idle-bob 3.1s ease-in-out -1.1s infinite;
  background-image:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'%3E%3Crect x='5' y='1' width='6' height='1' fill='%23A7F3D0'/%3E%3Crect x='3' y='2' width='10' height='1' fill='%236EE7B7'/%3E%3Crect x='2' y='3' width='12' height='2' fill='%2334D399'/%3E%3Crect x='4' y='2' width='2' height='1' fill='%23ECFDF5'/%3E%3Crect x='3' y='3' width='1' height='1' fill='%23ECFDF5'/%3E%3Crect x='1' y='5' width='14' height='3' fill='%2334D399'/%3E%3Crect x='1' y='8' width='14' height='3' fill='%2310A37F'/%3E%3Crect x='1' y='11' width='14' height='2' fill='%23059669'/%3E%3Crect x='3' y='5' width='3' height='4' fill='%23FFFFFF'/%3E%3Crect x='4' y='6' width='2' height='2' fill='%230F172A'/%3E%3Crect x='9' y='5' width='3' height='4' fill='%23FFFFFF'/%3E%3Crect x='10' y='6' width='2' height='2' fill='%230F172A'/%3E%3Crect x='1' y='13' width='3' height='1' fill='%23047857'/%3E%3Crect x='6' y='13' width='4' height='1' fill='%23047857'/%3E%3Crect x='12' y='13' width='3' height='1' fill='%23047857'/%3E%3Crect x='1' y='14' width='2' height='1' fill='%23047857'/%3E%3Crect x='7' y='14' width='2' height='1' fill='%23047857'/%3E%3Crect x='13' y='14' width='2' height='1' fill='%23047857'/%3E%3C/svg%3E"),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'%3E%3Crect x='7' y='0' width='2' height='2' fill='%23FFFFFF'/%3E%3Crect x='6' y='2' width='4' height='2' fill='%235CC6FC'/%3E%3Crect x='5' y='4' width='6' height='1' fill='%234285F4'/%3E%3Crect x='3' y='5' width='10' height='1' fill='%234285F4'/%3E%3Crect x='1' y='6' width='14' height='2' fill='%235CC6FC'/%3E%3Crect x='0' y='7' width='16' height='1' fill='%239B72CB'/%3E%3Crect x='3' y='8' width='10' height='2' fill='%234285F4'/%3E%3Crect x='5' y='10' width='6' height='2' fill='%239B72CB'/%3E%3Crect x='6' y='12' width='4' height='1' fill='%23C084FC'/%3E%3Crect x='7' y='13' width='2' height='1' fill='%23F472B6'/%3E%3Crect x='6' y='6' width='1' height='2' fill='%230F172A'/%3E%3Crect x='9' y='6' width='1' height='2' fill='%230F172A'/%3E%3Crect x='7' y='5' width='2' height='1' fill='%23FFFFFF'/%3E%3Crect x='5' y='14' width='2' height='2' fill='%237C5CBF'/%3E%3Crect x='9' y='14' width='2' height='2' fill='%237C5CBF'/%3E%3C/svg%3E");
}
.composer-box.pt-running::after {
  animation:
    pt-claude-think 0.62s cubic-bezier(0.22, 0.85, 0.3, 1) infinite,
    pt-claude-glow 2.4s linear infinite;
}
.composer-box.pt-running::before {
  animation:
    pt-duo-think 0.66s cubic-bezier(0.22, 0.85, 0.3, 1) -0.2s infinite,
    pt-duo-glow 2.8s linear infinite;
}
`;

const BUBBLE_TINT_CSS: Record<string, string> = {
  terracotta: `
    [data-theme="light"] { --bg-user-bubble: #F9E6DC !important; }
    [data-theme="dark"] { --bg-user-bubble: #3F271E !important; }
  `,
  emerald: `
    [data-theme="light"] { --bg-user-bubble: #DCF5EC !important; }
    [data-theme="dark"] { --bg-user-bubble: #17362D !important; }
  `,
  violet: `
    [data-theme="light"] { --bg-user-bubble: #EDE6FD !important; }
    [data-theme="dark"] { --bg-user-bubble: #2D2246 !important; }
  `,
  amber: `
    [data-theme="light"] { --bg-user-bubble: #FEF1D6 !important; }
    [data-theme="dark"] { --bg-user-bubble: #3D2F18 !important; }
  `,
};

const COMPACT_LAYOUT_CSS = `
.messages-inner { gap: 14px !important; padding: 14px 20px 20px !important; }
.msg-user-bubble { padding: 8px 13px !important; font-size: 13px !important; }
.thread-item { padding: 5px 10px !important; font-size: 12.5px !important; }
.sidebar-nav-item { padding: 6px 10px !important; font-size: 13px !important; }
.composer-textarea { min-height: 36px !important; font-size: 13px !important; }
`;

function sanitizeCssFont(raw: string): string {
  return raw.replace(/[{};<>]/g, "").trim();
}

export const PowertoolsStyleController: React.FC<{
  enabled: boolean;
  config: PowertoolsConfig;
  customCss: string;
}> = ({ enabled, config, customCss }) => {
  useEffect(() => {
    const id = "stark-powertools-runtime-css";
    let tag = document.getElementById(id) as HTMLStyleElement | null;
    if (!enabled) {
      if (tag) tag.remove();
      return;
    }
    if (!tag) {
      tag = document.createElement("style");
      tag.id = id;
      document.head.appendChild(tag);
    }

    const chunks: string[] = [];
    if (config.cssTheme === "warm-paper") chunks.push(WARM_PAPER_STARK_CSS);
    else if (config.cssTheme === "morandi") chunks.push(MORANDI_STARK_CSS);
    else if (config.cssTheme === "pixel-mascots") chunks.push(PIXEL_MASCOTS_STARK_CSS);
    else if (config.cssTheme === "custom" && customCss.trim()) chunks.push(customCss);

    if (config.compactLayout) chunks.push(COMPACT_LAYOUT_CSS);
    if (
      config.userBubbleTint &&
      config.userBubbleTint !== "default" &&
      BUBBLE_TINT_CSS[config.userBubbleTint]
    ) {
      chunks.push(BUBBLE_TINT_CSS[config.userBubbleTint]);
    }
    const uiFont = sanitizeCssFont(config.customFontFamily || "");
    if (uiFont) {
      chunks.push(
        `html, body, #root { font-family: ${uiFont}, -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif !important; }`
      );
    }
    const codeFont = sanitizeCssFont(config.codeFontFamily || "");
    if (codeFont) {
      chunks.push(
        `code, pre, .codex-md-pre, .codex-shell-cmd, .codex-shell-out { font-family: ${codeFont}, "SF Mono", ui-monospace, monospace !important; }`
      );
    }

    const speed = Math.max(0.35, Math.min(3, Number(config.composerBeamSpeed) || 1));
    const durSec = (2.6 / speed).toFixed(2);
    const activeBeam =
      BEAM_THEME_PRESETS.find((b) => b.id === config.composerBeamTheme) || BEAM_THEME_PRESETS[0];
    chunks.push(`
      :root {
        --pt-beam-duration: ${durSec}s;
        --pt-beam-gradient: ${activeBeam.gradient};
      }
    `);

    tag.textContent = chunks.join("\n");
  }, [enabled, config, customCss]);

  useEffect(() => {
    return () => {
      document.getElementById("stark-powertools-runtime-css")?.remove();
    };
  }, []);

  return null;
};

// ============================================================================
// EXACT 1:1 PORT OF WhiteBr1ck/agy-powertools MONOCHROME 128-PARTICLE 3D ORB
// ============================================================================
export type PowertoolsOrbMode =
  | "idle"
  | "solving"
  | "searching"
  | "working"
  | "composing"
  | "connecting"
  | "breathing"
  | "complete"
  | "stopped"
  | "error";

const ORB_N = 128;

interface OrbSeed {
  fx: number;
  fy: number;
  fz: number;
  fth: number;
  row: number;
  col: number;
  latPhi: number;
  latTh: number;
  h1: number;
  h2: number;
  h3: number;
  nodePhi: number;
  nodeTh: number;
}

const ORB_SEEDS: OrbSeed[] = (() => {
  const out: OrbSeed[] = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  const rings = 8;
  const perRing = 16;
  for (let i = 0; i < ORB_N; i++) {
    const fy = 1 - ((i + 0.5) / ORB_N) * 2;
    const fr = Math.sqrt(Math.max(0, 1 - fy * fy));
    const fth = ga * i;
    const row = Math.floor(i / perRing);
    const col = i % perRing;
    const latPhi = ((row + 0.8) / (rings + 0.6)) * Math.PI;
    const latTh = (col / perRing) * Math.PI * 2;
    const h1 = ((i * 37 + 13) % 97) / 97;
    const h2 = ((i * 53 + 29) % 89) / 89;
    const h3 = ((i * 71 + 7) % 83) / 83;
    out.push({
      fx: Math.cos(fth) * fr,
      fy,
      fz: Math.sin(fth) * fr,
      fth,
      row,
      col,
      latPhi,
      latTh,
      h1,
      h2,
      h3,
      nodePhi: Math.acos(1 - (2 * ((i % 26) + 0.5)) / 26),
      nodeTh: Math.PI * (1 + Math.sqrt(5)) * (i % 26),
    });
  }
  return out;
})();

function rot3(x: number, y: number, z: number, ax: number, ay: number): [number, number, number] {
  const ca = Math.cos(ay);
  const sa = Math.sin(ay);
  const x1 = x * ca + z * sa;
  const z1 = -x * sa + z * ca;
  const cb = Math.cos(ax);
  const sb = Math.sin(ax);
  const y2 = y * cb - z1 * sb;
  const z2 = y * sb + z1 * cb;
  return [x1, y2, z2];
}

interface OrbParticle {
  x: number;
  y: number;
  z: number;
  a: number;
  r: number;
}

function orbParticleTarget(mode: PowertoolsOrbMode, i: number, t: number): OrbParticle {
  const s = ORB_SEEDS[i];
  if (mode === "complete" || mode === "stopped" || mode === "error") {
    const ang = (i / ORB_N) * Math.PI * 2 - Math.PI / 2;
    const jitter = mode === "error" ? (((i * 3) % 5) - 2) * 0.045 : 0;
    const visible = i % 3 === 0;
    const rad = 1.02 + jitter;
    const [x, y, z] = rot3(Math.cos(ang) * rad, Math.sin(ang) * rad, 0, 0.12, -0.08);
    return { x, y, z, a: visible ? (mode === "stopped" ? 0.52 : 0.78) : 0, r: visible ? 0.78 : 0.4 };
  }
  if (mode === "idle") {
    const ang = (i / ORB_N) * Math.PI * 2;
    const visible = i % 4 === 0;
    return {
      x: Math.cos(ang) * 0.94,
      y: Math.sin(ang) * 0.94,
      z: 0,
      a: visible ? 0.42 : 0,
      r: 0.72,
    };
  }
  if (mode === "breathing") {
    const b = Math.sin(t * 1.9);
    const outer = i < 84;
    const idx = outer ? i : i - 84;
    const cnt = outer ? 84 : 44;
    const ang = (idx / cnt) * Math.PI * 2 + (outer ? t * 0.22 : -t * 0.3);
    const rad = outer ? 0.98 + b * 0.07 : 0.66 - b * 0.05;
    const visible = idx % 2 === 0;
    const [x, y, z] = rot3(
      Math.cos(ang) * rad,
      Math.sin(ang) * rad,
      Math.sin(ang * 2) * 0.06,
      0.12,
      Math.sin(t * 0.5) * 0.12
    );
    return { x, y, z, a: visible ? (outer ? 0.82 : 0.42) : 0, r: outer ? 0.74 : 0.6 };
  }
  if (mode === "solving") {
    // Dense lat-long spherical dot-matrix globe with alternating row spin & periodic lock
    const lock = Math.sin(t * 0.85);
    const rowDir = s.row % 2 === 0 ? 1 : -1;
    const twist = Math.max(0, lock) * 0.55 * rowDir;
    const th = s.latTh + t * 0.42 * rowDir + twist;
    const sp = Math.sin(s.latPhi);
    const cp = Math.cos(s.latPhi);
    const [x, y, z] = rot3(sp * Math.cos(th), cp, sp * Math.sin(th), 0.32, t * 0.38);
    return { x, y, z, a: 0.84, r: 0.72 };
  }
  if (mode === "searching") {
    // Dense Fibonacci dot sphere with luminous meridian radar scan sweep
    const [x, y, z] = rot3(s.fx, s.fy, s.fz, 0.26, t * 0.52);
    const scan = (t * 2.1) % (Math.PI * 2);
    const ang = (Math.atan2(x, z) + Math.PI * 2) % (Math.PI * 2);
    let diff = Math.abs(ang - scan);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    const beam = Math.max(0, 1 - diff / 0.52);
    return { x, y, z, a: 0.36 + beam * 0.64, r: 0.62 + beam * 0.44 };
  }
  if (mode === "composing") {
    // Sculpted round silk-wave sphere (polar-tapered harmonic ripple across a perfect sphere)
    const col = i % 16;
    const row = Math.floor(i / 16);
    const u = (col / 16) * Math.PI * 2 + t * 0.42;
    const v = ((row + 0.6) / 8.2) * Math.PI;
    const sp = Math.sin(v);
    const cp = Math.cos(v);
    const ripple = Math.sin(u * 2 - t * 2.8 + row * 0.65) * 0.11 * sp;
    const rad = 0.98 + ripple;
    const [x, y, z] = rot3(sp * Math.cos(u) * rad, cp * rad, sp * Math.sin(u) * rad, 0.26, t * 0.32);
    const crest = 0.5 + 0.5 * Math.sin(u * 2 - t * 2.8 + row * 0.65);
    return { x, y, z, a: 0.32 + crest * 0.66, r: 0.62 + crest * 0.3 };
  }
  if (mode === "working") {
    // Energetic spherical vortex swarm maintaining a crisp round 3D silhouette
    const phi0 = Math.acos(Math.max(-1, Math.min(1, s.fy)));
    const flow = t * (0.9 + 0.55 * Math.sin(phi0 * 2 - t * 1.2));
    const th = s.fth + flow;
    const phi = Math.max(0.14, Math.min(Math.PI - 0.14, phi0 + Math.sin(t * 1.7 + s.h1 * 6.283) * 0.16));
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    const rad = 0.96 + 0.06 * Math.sin(t * 2.4 + s.h2 * 6.283);
    const [x, y, z] = rot3(sp * Math.cos(th) * rad, cp * rad, sp * Math.sin(th) * rad, 0.24, t * 0.45);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.2 + s.h3 * 6.283);
    return { x, y, z, a: 0.34 + pulse * 0.62, r: 0.6 + pulse * 0.34 };
  }
  // connecting: 26 bright constellation nodes on sphere shell + faint atmospheric sphere dust
  if (i < 26) {
    const phi = s.nodePhi + Math.sin(t * (0.24 + s.h1 * 0.3) + s.h2 * 6.283) * 0.22;
    const th = s.nodeTh + t * (0.28 + s.h3 * 0.26);
    const [x, y, z] = rot3(
      Math.sin(phi) * Math.cos(th),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(th),
      0.22,
      t * 0.22
    );
    return { x, y, z, a: 0.94, r: 0.86 };
  }
  const [x, y, z] = rot3(s.fx * 0.96, s.fy * 0.96, s.fz * 0.96, 0.22, t * 0.26);
  return { x, y, z, a: 0.2, r: 0.52 };
}

function isDocumentDark(): boolean {
  if (typeof document === "undefined") return false;
  return (
    document.documentElement.getAttribute("data-theme") === "dark" ||
    document.documentElement.classList.contains("dark")
  );
}

function drawMorphOrb(
  ctx: CanvasRenderingContext2D,
  size: number,
  particles: OrbParticle[],
  channels: { edge: number; check: number; stop: number; err: number },
  t: number,
  isDark: boolean,
  tiltX = 0,
  tiltY = 0
) {
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.39;
  const fov = 3.4;
  const unit = size / 44;
  // Exact monochrome graphite / charcoal palette from agy-powertools (Image 3)
  const mono = isDark ? [244, 244, 246] : [24, 24, 27];
  const rgba = (a: number) =>
    `rgba(${mono[0]},${mono[1]},${mono[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;

  ctx.clearRect(0, 0, size, size);
  const proj = (x: number, y: number, z: number) => {
    const [rx, ry, rz] = tiltX || tiltY ? rot3(x, y, z, tiltX, tiltY) : [x, y, z];
    const s = fov / (fov - rz);
    return { sx: cx + rx * R * s, sy: cy + ry * R * s, z: rz, s, d: (rz + 1) * 0.5 };
  };

  const projected = new Array(particles.length);
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    projected[i] = { ...proj(p.x, p.y, p.z), a: p.a, r: p.r, i };
  }

  // Constellation edges + traveling pulse dots when connecting channel is active
  if (channels.edge > 0.01) {
    ctx.lineWidth = Math.max(0.55, unit * 0.6);
    const nodeCount = Math.min(26, particles.length);
    const activeEdges: Array<[any, any]> = [];
    for (let i = 0; i < nodeCount; i++) {
      const a0 = particles[i];
      const pa = projected[i];
      for (let j = i + 1; j < nodeCount; j++) {
        const b0 = particles[j];
        const dist = Math.hypot(a0.x - b0.x, a0.y - b0.y, a0.z - b0.z);
        if (dist < 0.95) {
          const pb = projected[j];
          const fade = (1 - dist / 0.95) * (0.2 + 0.8 * ((pa.d + pb.d) * 0.5)) * channels.edge;
          ctx.strokeStyle = rgba(fade * (isDark ? 0.46 : 0.36));
          ctx.beginPath();
          ctx.moveTo(pa.sx, pa.sy);
          ctx.lineTo(pb.sx, pb.sy);
          ctx.stroke();
          if (activeEdges.length < 4 && fade > 0.22) activeEdges.push([pa, pb]);
        }
      }
    }
    for (let k = 0; k < activeEdges.length; k++) {
      const [pa, pb] = activeEdges[k];
      const u = (t * 0.85 + k * 0.33) % 1;
      ctx.fillStyle = rgba(0.9 * channels.edge);
      ctx.beginPath();
      ctx.arc(
        pa.sx + (pb.sx - pa.sx) * u,
        pa.sy + (pb.sy - pa.sy) * u,
        Math.max(0.75, unit * 0.95),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  // Sort back-to-front for crisp 3D depth shading
  projected.sort((a, b) => a.z - b.z);
  for (const p of projected) {
    if (p.a < 0.015) continue;
    const depthAlpha = p.a * (0.16 + 0.84 * Math.pow(Math.max(0, p.d), 1.15));
    ctx.fillStyle = rgba(depthAlpha * (isDark ? 0.96 : 0.88));
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, Math.max(0.45, p.r * unit * p.s), 0, Math.PI * 2);
    ctx.fill();
  }

  // Smoothly cross-faded terminal center marks (complete / stopped / error)
  if (channels.check > 0.02 || channels.stop > 0.02 || channels.err > 0.02) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(1.65, size * 0.042);
    if (channels.check > 0.02) {
      ctx.strokeStyle = rgba(0.88 * channels.check);
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.12, cy + size * 0.01);
      ctx.lineTo(cx - size * 0.03, cy + size * 0.1);
      ctx.lineTo(cx + size * 0.13, cy - size * 0.09);
      ctx.stroke();
    }
    if (channels.stop > 0.02) {
      ctx.fillStyle = rgba(0.68 * channels.stop);
      const sq = size * 0.15;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(cx - sq / 2, cy - sq / 2, sq, sq, size * 0.032);
      else ctx.rect(cx - sq / 2, cy - sq / 2, sq, sq);
      ctx.fill();
    }
    if (channels.err > 0.02) {
      ctx.strokeStyle = rgba(0.88 * channels.err);
      ctx.fillStyle = rgba(0.88 * channels.err);
      ctx.beginPath();
      ctx.moveTo(cx, cy - size * 0.12);
      ctx.lineTo(cx, cy + size * 0.03);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + size * 0.11, Math.max(1.1, size * 0.026), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export const PowertoolsOrbCanvas: React.FC<{
  mode: PowertoolsOrbMode;
  size?: number;
  forceAnimate?: boolean;
}> = ({ mode, size = 40, forceAnimate = false }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<{
    mode: PowertoolsOrbMode;
    isAnimated: boolean;
    particles: OrbParticle[];
    channels: { edge: number; check: number; stop: number; err: number };
    t: number;
    tiltX: number;
    tiltY: number;
    targetX: number;
    targetY: number;
    wake: (() => void) | null;
  } | null>(null);

  if (!stateRef.current) {
    const t0 = 1.2;
    stateRef.current = {
      mode,
      isAnimated: true,
      particles: Array.from({ length: ORB_N }, (_, i) => orbParticleTarget(mode, i, t0)),
      channels: {
        edge: mode === "connecting" ? 1 : 0,
        check: mode === "complete" ? 1 : 0,
        stop: mode === "stopped" ? 1 : 0,
        err: mode === "error" ? 1 : 0,
      },
      t: t0,
      tiltX: 0,
      tiltY: 0,
      targetX: 0,
      targetY: 0,
      wake: null,
    };
  }

  const prevMode = stateRef.current.mode;
  stateRef.current.mode = mode;
  const isAnimated =
    forceAnimate ||
    mode === "solving" ||
    mode === "searching" ||
    mode === "working" ||
    mode === "composing" ||
    mode === "connecting" ||
    mode === "breathing";
  stateRef.current.isAnimated = isAnimated;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 2));
    const px = Math.round(size * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }

    const inForeground = () => !document.hidden;
    let rafId: number | null = null;
    let lastMs = 0;
    let stopped = false;

    const drawNow = () => {
      const st = stateRef.current!;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawMorphOrb(ctx, size, st.particles, st.channels, st.t, isDocumentDark(), st.tiltX, st.tiltY);
      ctx.restore();
    };

    const snapToTarget = () => {
      const st = stateRef.current!;
      for (let i = 0; i < ORB_N; i++) st.particles[i] = orbParticleTarget(st.mode, i, st.t);
      st.channels.edge = st.mode === "connecting" ? 1 : 0;
      st.channels.check = st.mode === "complete" ? 1 : 0;
      st.channels.stop = st.mode === "stopped" ? 1 : 0;
      st.channels.err = st.mode === "error" ? 1 : 0;
      drawNow();
    };

    const pause = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
      lastMs = 0;
    };

    const step = (now: number) => {
      rafId = null;
      if (stopped) return;
      if (!inForeground()) {
        pause();
        return;
      }
      const dt = lastMs ? Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000)) : 0.016;
      lastMs = now;
      const st = stateRef.current!;
      if (st.isAnimated) st.t += dt;
      const k = 1 - Math.exp(-dt * 6.2);
      st.tiltX += (st.targetX - st.tiltX) * Math.min(1, dt * 10);
      st.tiltY += (st.targetY - st.tiltY) * Math.min(1, dt * 10);

      let maxDelta = 0;
      for (let i = 0; i < ORB_N; i++) {
        const p = st.particles[i];
        const tg = orbParticleTarget(st.mode, i, st.t);
        const dx = tg.x - p.x;
        const dy = tg.y - p.y;
        const dz = tg.z - p.z;
        const da = tg.a - p.a;
        const dr = tg.r - p.r;
        p.x += dx * k;
        p.y += dy * k;
        p.z += dz * k;
        p.a += da * k;
        p.r += dr * k;
        const d = Math.abs(dx) + Math.abs(dy) + Math.abs(dz) + Math.abs(da);
        if (d > maxDelta) maxDelta = d;
      }
      const chTargets = {
        edge: st.mode === "connecting" ? 1 : 0,
        check: st.mode === "complete" ? 1 : 0,
        stop: st.mode === "stopped" ? 1 : 0,
        err: st.mode === "error" ? 1 : 0,
      };
      (["edge", "check", "stop", "err"] as const).forEach((key) => {
        const diff = chTargets[key] - st.channels[key];
        st.channels[key] += diff * k;
        if (Math.abs(diff) > maxDelta) maxDelta = Math.abs(diff);
      });

      drawNow();
      if (!st.isAnimated && maxDelta < 0.004 && Math.abs(st.tiltX) < 0.002 && Math.abs(st.tiltY) < 0.002) {
        snapToTarget();
        lastMs = 0;
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    const wake = () => {
      if (stopped) return;
      if (!inForeground()) {
        pause();
        return;
      }
      if (rafId === null) rafId = requestAnimationFrame(step);
    };

    stateRef.current!.wake = wake;
    if (stateRef.current!.isAnimated && inForeground()) wake();
    else snapToTarget();

    // Re-render cleanly when data-theme toggles light/dark
    const mo = new MutationObserver(() => {
      if (!stateRef.current?.isAnimated) drawNow();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", wake);

    return () => {
      stopped = true;
      if (stateRef.current) stateRef.current.wake = null;
      pause();
      mo.disconnect();
      document.removeEventListener("visibilitychange", wake);
    };
  }, [size]);

  useEffect(() => {
    if (!isAnimated && stateRef.current) {
      stateRef.current.targetX = 0;
      stateRef.current.targetY = 0;
    }
    if (prevMode !== mode || isAnimated) stateRef.current?.wake?.();
  }, [mode, isAnimated, prevMode]);

  return (
    <div
      ref={wrapRef}
      className="pt-progress-orb"
      style={{ width: size, height: size }}
      onPointerMove={
        isAnimated
          ? (e) => {
              const rect = wrapRef.current?.getBoundingClientRect();
              if (!rect || !rect.width || !rect.height || !stateRef.current) return;
              const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
              const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
              stateRef.current.targetY = nx * 0.28;
              stateRef.current.targetX = -ny * 0.28;
            }
          : undefined
      }
      onPointerLeave={() => {
        if (!stateRef.current) return;
        stateRef.current.targetX = 0;
        stateRef.current.targetY = 0;
      }}
    >
      <canvas ref={canvasRef} style={{ width: size, height: size, display: "block" }} />
    </div>
  );
};

export const ORB_FIVE_MODES: Array<{
  mode: PowertoolsOrbMode;
  zh: string;
  en: string;
}> = [
  { mode: "solving", zh: "思考推演", en: "Solving" },
  { mode: "searching", zh: "检索查阅", en: "Searching" },
  { mode: "working", zh: "工具执行", en: "Working" },
  { mode: "composing", zh: "生成回复", en: "Composing" },
  { mode: "connecting", zh: "协作连接", en: "Connecting" },
];

/**
 * Exact Image 3 5-Orb Monochrome Showcase Strip.
 */
export const PowertoolsOrbShowcase: React.FC = () => (
  <div className="pt-orb-showcase-card">
    {ORB_FIVE_MODES.map((item) => (
      <div key={item.mode} className="pt-orb-showcase-item">
        <div className="pt-orb-showcase-ring">
          <PowertoolsOrbCanvas mode={item.mode} size={64} forceAnimate />
        </div>
        <div className="pt-orb-showcase-zh">{item.zh}</div>
        <div className="pt-orb-showcase-en">{item.en}</div>
      </div>
    ))}
  </div>
);

const ORB_CONNECT_TOOL_RE =
  /^(?:subagent|delegate|spawn|agent\b|mcp\b|browser[_:\s]|web[_:\s]?search|search_web|fetch|web_fetch|http\b|invoke_subagent)/i;
const ORB_WORK_TOOL_RE =
  /^(?:execute|run|bash|shell|terminal|command|exec|edit|write|create|patch|apply|replace|delete|remove|move|rename|mkdir|install|build|compile|test|git\s+(?:commit|push|checkout|merge|rebase|add|reset))/i;
const ORB_SEARCH_TOOL_RE =
  /^(?:search|read|view|grep|rg|find|glob|list|inspect|outline|locate|query|explore|look\s+up)/i;

function classifyToolOrbMode(tc?: { kind?: string; title?: string } | null): PowertoolsOrbMode {
  if (!tc) return "working";
  const kind = String(tc.kind || "").trim().toLowerCase();
  const title = String(tc.title || "").trim();

  // 1. Subagent / MCP / Browser / Network -> Connecting (协作连接)
  if (
    kind === "subagent" ||
    kind === "mcp" ||
    kind === "fetch" ||
    kind === "network" ||
    kind === "browser" ||
    ORB_CONNECT_TOOL_RE.test(title)
  ) {
    return "connecting";
  }

  // 2. Shell Execute / Edit / Write / Delete / Build -> Working (工具执行)
  // Checked BEFORE search so commands like `Execute \`ls -la ...\`` stay in Working mode!
  if (
    kind === "execute" ||
    kind === "edit" ||
    kind === "write" ||
    kind === "delete" ||
    kind === "move" ||
    kind === "terminal" ||
    kind === "bash" ||
    kind === "shell" ||
    ORB_WORK_TOOL_RE.test(title)
  ) {
    return "working";
  }

  // 3. Read / Grep / Find / Search -> Searching (检索查阅)
  if (kind === "read" || kind === "search" || ORB_SEARCH_TOOL_RE.test(title)) {
    return "searching";
  }

  // 4. Default any other tool invocation to Working (工具执行)
  return "working";
}

export function inferPowertoolsOrbMode(
  messages: ChatMessage[],
  isRunning: boolean,
  hasPendingPermission = false
): PowertoolsOrbMode {
  if (hasPendingPermission) return "breathing";
  const last = [...messages].reverse().find((m) => m.role === "assistant");
  if (!isRunning) {
    if (last?.error) return "error";
    if (last && ((last.toolCalls?.length || 0) > 0 || (last.plan?.length || 0) > 0 || last.text)) {
      return "complete";
    }
    return "idle";
  }
  if (!last) return "solving";
  const runningTool = [...(last.toolCalls || [])]
    .reverse()
    .find((tc) => tc.status !== "completed" && tc.status !== "failed");
  if (runningTool) {
    return classifyToolOrbMode(runningTool);
  }
  const tl = last.timeline || [];
  const tail = tl[tl.length - 1];
  if (!tail) return last.text ? "composing" : "solving";
  if (tail.kind === "subagent") return "connecting";
  if (tail.kind === "tools") {
    const lastTc = tail.tools[tail.tools.length - 1];
    return classifyToolOrbMode(lastTc);
  }
  if (tail.kind === "narration") return "composing";
  return "solving";
}

function formatClock(ms?: number): string {
  if (!ms || ms < 0) return "";
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatStepDur(ms?: number): string {
  if (!ms || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Exact Image 2 Task Progress Card for the right Summary drawer.
 * Powered 100% by real current-turn plan steps, tool calls, elapsed timing, and monochrome 3D orb.
 */
export const PowertoolsTaskProgressCard: React.FC<{
  messages: ChatMessage[];
  isRunning: boolean;
  hasPendingPermission?: boolean;
}> = ({ messages, isRunning, hasPendingPermission = false }) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(true);
  const [trailOpen, setTrailOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  const lastAssistant = useMemo(
    () => [...messages].reverse().find((m) => m.role === "assistant") || null,
    [messages]
  );

  const orbMode = useMemo(
    () => inferPowertoolsOrbMode(messages, isRunning, hasPendingPermission),
    [messages, isRunning, hasPendingPermission]
  );

  const plan = lastAssistant?.plan || [];
  const allTools = useMemo(() => {
    const out: Array<{
      id: string;
      label: string;
      status: "running" | "complete" | "failed";
      durationMs?: number;
    }> = [];
    for (const m of messages) {
      if (m.role !== "assistant") continue;
      for (const tc of m.toolCalls || []) {
        out.push({
          id: tc.toolCallId,
          label: tc.title || tc.kind || t("工具调用"),
          status:
            tc.status === "completed"
              ? "complete"
              : tc.status === "failed"
                ? "failed"
                : "running",
          durationMs: tc.durationMs,
        });
      }
    }
    return out;
  }, [messages, t]);

  const doneCount = plan.filter((p) => p.status === "completed").length;
  const percent = plan.length > 0 ? Math.round((doneCount / plan.length) * 100) : null;
  const elapsedMs = isRunning
    ? lastAssistant?.timestamp
      ? Math.max(0, nowMs - lastAssistant.timestamp)
      : 0
    : lastAssistant?.durationMs || 0;
  const waitSec = Math.floor(elapsedMs / 1000);
  const elapsedText = formatClock(elapsedMs);

  const activeTool = [...allTools].reverse().find((x) => x.status === "running");
  const activeStep = plan.find((p) => p.status === "in_progress") || plan.find((p) => p.status !== "completed");

  const headline = (() => {
    if (hasPendingPermission) return t("等待操作确认");
    if (!isRunning) {
      if (lastAssistant?.error) return t("执行异常");
      if (lastAssistant) return t("已完成");
      return t("等待任务");
    }
    if (orbMode === "connecting") return t("协作连接");
    if (orbMode === "searching") return `${t("检索查阅")}${waitSec >= 3 ? ` (${waitSec}s)` : ""}`;
    if (orbMode === "working") {
      return activeTool
        ? `${t("工具执行")} (${waitSec}s)`
        : `${t("工具执行")}${waitSec >= 3 ? ` (${waitSec}s)` : ""}`;
    }
    if (orbMode === "composing") return `${t("生成回复")}${waitSec >= 3 ? ` (${waitSec}s)` : ""}`;
    return `${t("正在思考")}${waitSec >= 2 ? ` (${waitSec}s)` : ""}`;
  })();

  const subText =
    (isRunning && (activeTool?.label || activeStep?.content)) ||
    (!isRunning && activeStep?.content) ||
    "";

  const badgeText =
    plan.length > 0
      ? `${doneCount}/${plan.length}`
      : allTools.length > 0
        ? String(allTools.length)
        : "";
  const badgeTone = hasPendingPermission
    ? "warning"
    : lastAssistant?.error
      ? "critical"
      : isRunning
        ? "active"
        : undefined;

  const barState = hasPendingPermission
    ? "warning"
    : lastAssistant?.error
      ? "error"
      : !isRunning && percent === 100
        ? "complete"
        : "running";

  const DOT_COUNT = 20;

  return (
    <section className="pt-ov-card">
      <button
        type="button"
        className="pt-ov-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="pt-ov-title">{t("任务进度")}</span>
        {badgeText && (
          <span className="pt-ov-badge" data-tone={badgeTone}>
            {badgeText}
          </span>
        )}
        <ChevronRight size={14} className={`pt-ov-chev ${open ? "open" : ""}`} />
      </button>

      {open && (
        <div className="pt-ov-body">
          <div className="pt-progress-top">
            <div className="pt-progress-header">
              <PowertoolsOrbCanvas mode={orbMode} size={40} />
              <div className="pt-progress-heading">
                <div className="pt-progress-title" title={headline}>
                  {headline}
                </div>
                {subText && (
                  <div className="pt-progress-sub" title={subText}>
                    {subText}
                  </div>
                )}
              </div>
              {percent !== null && <span className="pt-progress-pct">{percent}%</span>}
            </div>

            {percent !== null && (
              <div className="pt-dot-progress" data-state={barState}>
                {percent > 0 && (
                  <span
                    className="pt-dot-progress-fill"
                    data-full={percent === 100 ? "true" : undefined}
                    style={{ width: `${percent}%` }}
                  >
                    {percent < 100 && <span className="pt-dot-progress-edge" />}
                  </span>
                )}
                <span className="pt-dot-progress-dots">
                  {Array.from({ length: DOT_COUNT }, (_, i) => {
                    const filled =
                      percent === 100 || (percent > 0 && ((i + 0.5) / DOT_COUNT) * 100 <= percent);
                    return (
                      <span
                        key={i}
                        className="pt-dot-progress-pip"
                        data-filled={filled ? "true" : "false"}
                      />
                    );
                  })}
                </span>
              </div>
            )}
          </div>

          {plan.length > 0 && (
            <div className="pt-task-list">
              {plan.map((task, idx) => {
                const st =
                  task.status === "completed"
                    ? "complete"
                    : task.status === "in_progress"
                      ? "running"
                      : "pending";
                return (
                  <div key={idx} className="pt-task" data-status={st}>
                    {st === "complete" ? (
                      <CheckCircle2 size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                    ) : st === "running" ? (
                      <Loader2 size={13.5} className="spin" style={{ color: "var(--text-primary)", flexShrink: 0 }} />
                    ) : (
                      <Circle size={13} style={{ color: "var(--text-muted)", opacity: 0.7, flexShrink: 0 }} />
                    )}
                    <span className="pt-task-label" title={task.content}>
                      {task.content}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {(allTools.length > 0 || elapsedText) && (
            <div className="pt-progress-foot">
              {allTools.length > 0 ? (
                <button
                  type="button"
                  className="pt-progress-tools-btn"
                  aria-expanded={trailOpen}
                  onClick={() => setTrailOpen((v) => !v)}
                >
                  <span>
                    {t("工具调用")} {allTools.length}
                  </span>
                  <ChevronRight
                    size={13}
                    className={`pt-progress-tools-chev ${trailOpen ? "open" : ""}`}
                  />
                </button>
              ) : (
                <span />
              )}
              {elapsedText && (
                <span style={{ marginLeft: "auto", fontVariantNumeric: "tabular-nums" }}>
                  {t("用时")} {elapsedText}
                </span>
              )}
            </div>
          )}

          {trailOpen && allTools.length > 0 && (
            <div className="pt-trail">
              {allTools.slice(-14).map((call) => (
                <div key={call.id} className="pt-trail-node" data-status={call.status}>
                  <span className="pt-trail-dot-wrap">
                    <span className="pt-trail-dot" />
                  </span>
                  <span className="pt-trail-label" title={call.label}>
                    {call.label}
                  </span>
                  {call.status === "failed" ? (
                    <AlertCircle size={11.5} style={{ color: "var(--danger-fg)", flexShrink: 0 }} />
                  ) : (
                    <span className="pt-trail-dur">
                      {call.status === "running" ? t("运行中...") : formatStepDur(call.durationMs)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

/**
 * Compact Git Branch switcher bar above Composer (adapted from agy-powertools Composer Git Bar).
 */
export const ComposerGitBranchBar: React.FC<{
  cwd: string;
  onBranchSwitched?: () => void;
}> = ({ cwd, onBranchSwitched }) => {
  const { t } = useI18n();
  const [current, setCurrent] = useState("");
  const [branches, setBranches] = useState<GitBranchItem[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  const loadBranches = async () => {
    if (!cwd) return;
    try {
      const res = await window.stark.gitBranches(cwd);
      setCurrent(res?.current || "");
      setBranches(res?.branches || []);
    } catch {
      setCurrent("");
      setBranches([]);
    }
  };

  useEffect(() => {
    loadBranches();
  }, [cwd]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  if (!current) return null;

  return (
    <div className="pt-git-bar-wrap" ref={popRef}>
      <button
        type="button"
        className={`pt-git-pill ${open ? "open" : ""}`}
        onClick={() => setOpen((v) => !v)}
        title={current}
      >
        <GitBranch size={12.5} />
        <span>{current}</span>
        <ChevronDown size={12} />
      </button>

      {open && (
        <div className="popover-menu above pt-git-popover">
          <div className="pt-git-pop-head">
            <span>{t("切换本地分支")}</span>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={loadBranches}
              title={t("刷新")}
            >
              <RefreshCw size={12} className={busy ? "spin" : ""} />
            </button>
          </div>
          <div style={{ maxHeight: 200, overflowY: "auto" }}>
            {branches.map((b) => (
              <button
                key={b.name}
                type="button"
                className="menu-item"
                disabled={busy}
                onClick={async () => {
                  if (b.current) {
                    setOpen(false);
                    return;
                  }
                  setBusy(true);
                  try {
                    const res = await window.stark.gitCheckout(cwd, b.name);
                    setCurrent(res?.current || b.name);
                    setBranches(res?.branches || branches);
                    setOpen(false);
                    onBranchSwitched?.();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <span className="menu-item-left" style={{ overflow: "hidden" }}>
                  <GitBranch size={13} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {b.name}
                  </span>
                </span>
                {b.current && <Check size={13.5} />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Real-time Session Telemetry Pill (real sessionUsage + turn timing, zero fake data).
 */
export const ComposerTelemetryPill: React.FC<{
  sessionUsage: any;
  messages: ChatMessage[];
  contextUsed: number;
  contextTotal: number;
}> = ({ sessionUsage, messages, contextUsed, contextTotal }) => {
  const { t } = useI18n();
  const stats = useMemo(() => {
    const u = sessionUsage?.usage || sessionUsage || {};
    const inTok = Number(u.inputTokens || u.input_tokens || 0);
    const outTok = Number(u.outputTokens || u.output_tokens || 0);
    const cachedTok = Number(u.cachedTokens || u.cached_input_tokens || u.cacheReadTokens || 0);
    const cachePct =
      inTok > 0 && cachedTok > 0 ? Math.min(100, Math.round((cachedTok / inTok) * 100)) : null;

    const lastAssistant = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && typeof m.durationMs === "number" && m.durationMs > 0);
    const lastSec = lastAssistant?.durationMs ? (lastAssistant.durationMs / 1000).toFixed(1) : null;
    const approxOutTok = lastAssistant?.text ? Math.max(1, Math.round(lastAssistant.text.length / 2.6)) : 0;
    const tokPerSec =
      lastAssistant?.durationMs && lastAssistant.durationMs > 250 && approxOutTok > 5
        ? Math.round((approxOutTok / lastAssistant.durationMs) * 1000)
        : null;

    const ctxPct =
      contextTotal > 0 ? Math.min(100, Math.round((contextUsed / contextTotal) * 100)) : 0;

    return { inTok, outTok, cachePct, lastSec, tokPerSec, ctxPct };
  }, [sessionUsage, messages, contextUsed, contextTotal]);

  const hasData = stats.inTok > 0 || stats.outTok > 0 || stats.lastSec !== null || contextUsed > 0;
  if (!hasData) return null;

  return (
    <div className="pt-telemetry-pill">
      <Zap size={11.5} style={{ color: "var(--accent-blue)", flexShrink: 0 }} />
      {stats.tokPerSec !== null && <span>~{stats.tokPerSec} tok/s</span>}
      {stats.lastSec !== null && <span>{stats.lastSec}s</span>}
      {stats.cachePct !== null && (
        <span>
          {t("缓存")} {stats.cachePct}%
        </span>
      )}
      <span>
        {t("上下文")} {stats.ctxPct}%
      </span>
    </div>
  );
};
