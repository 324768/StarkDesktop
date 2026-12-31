import React, { useEffect } from "react";
import type { AppearanceConfig, EffectiveTheme } from "../types";
import {
  findFontMeta,
  getActiveAppearanceProfile,
  hexAlpha,
  mixHex,
  normalizeAppearanceConfig,
  resolveEffectiveColors,
} from "../appearance/catalog";

const loadedFontUrls = new Set<string>();

export function ensureWebfontLoaded(url?: string) {
  if (!url || typeof document === "undefined" || loadedFontUrls.has(url)) return;
  loadedFontUrls.add(url);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = url;
  link.setAttribute("data-stark-webfont", "1");
  document.head.appendChild(link);
}

export const AppearanceRuntimeController: React.FC<{
  appearance?: AppearanceConfig;
  effectiveTheme: EffectiveTheme;
}> = ({ appearance, effectiveTheme }) => {
  const cfg = normalizeAppearanceConfig(appearance);
  const profile = getActiveAppearanceProfile(cfg, effectiveTheme);

  // Sync native macOS window vibrancy for Translucent Sidebar toggle
  useEffect(() => {
    window.stark.setVibrancy(cfg.translucentSidebar).catch(() => {});
  }, [cfg.translucentSidebar]);

  useEffect(() => {
    const uiFontMeta = findFontMeta(profile.uiFont, false);
    const contentFontMeta =
      profile.contentFont === "same" ? uiFontMeta : findFontMeta(profile.contentFont, false);
    const codeFontMeta = findFontMeta(profile.codeFont, true);

    ensureWebfontLoaded(uiFontMeta.cssUrl);
    ensureWebfontLoaded(contentFontMeta.cssUrl);
    ensureWebfontLoaded(codeFontMeta.cssUrl);

    const { bg, fg, accent, sidebar, isDarkBg } = resolveEffectiveColors(profile, effectiveTheme);

    const isHighContrast =
      cfg.highContrast === "on" ||
      (cfg.highContrast === "system" &&
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-contrast: more)")?.matches);

    const isReduceMotion =
      cfg.reduceMotion === "on" ||
      (cfg.reduceMotion === "system" &&
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

    const rootEl = document.documentElement;
    rootEl.setAttribute("data-contrast", isHighContrast ? "high" : "normal");
    rootEl.setAttribute("data-reduce-motion", isReduceMotion ? "on" : "off");
    rootEl.setAttribute("data-full-width", cfg.fullWidthPages ? "on" : "off");
    rootEl.setAttribute("data-translucent-sidebar", cfg.translucentSidebar ? "on" : "off");
    rootEl.setAttribute("data-font-smoothing", cfg.fontSmoothing ? "on" : "off");

    const surface = isDarkBg ? mixHex(bg, "#FFFFFF", 0.075) : mixHex(bg, "#000000", 0.042);
    const elevated = isDarkBg ? mixHex(bg, "#FFFFFF", 0.05) : mixHex(bg, "#FFFFFF", 0.55);
    const composerBg = isDarkBg ? mixHex(bg, "#FFFFFF", 0.04) : mixHex(bg, "#FFFFFF", 0.72);
    const userBubble = isDarkBg ? mixHex(bg, accent, 0.22) : mixHex(bg, accent, 0.11);
    const codeBg = isDarkBg ? mixHex(bg, "#000000", 0.25) : mixHex(bg, "#000000", 0.038);
    const hoverBg = isDarkBg ? "rgba(255, 255, 255, 0.07)" : "rgba(0, 0, 0, 0.045)";
    const activeBg = isDarkBg ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.08)";
    const borderSubtle = isHighContrast
      ? hexAlpha(fg, isDarkBg ? 0.26 : 0.22)
      : hexAlpha(fg, isDarkBg ? 0.1 : 0.085);
    const borderStrong = isHighContrast
      ? hexAlpha(fg, isDarkBg ? 0.42 : 0.36)
      : hexAlpha(fg, isDarkBg ? 0.2 : 0.16);
    const textSecondary = hexAlpha(fg, isHighContrast ? 0.86 : 0.68);
    const textMuted = hexAlpha(fg, isHighContrast ? 0.68 : 0.48);
    const accentSoft = hexAlpha(accent, isDarkBg ? 0.32 : 0.24);
    const sidebarBgValue = cfg.translucentSidebar
      ? hexAlpha(sidebar, isDarkBg ? 0.76 : 0.84)
      : sidebar;

    const customThemeActive =
      profile.themePreset !== "stark" ||
      Boolean(profile.bgColor) ||
      Boolean(profile.fgColor) ||
      (profile.accentColor && profile.accentColor !== "default") ||
      isHighContrast ||
      !cfg.translucentSidebar;

    const styleId = "stark-appearance-runtime-css";
    let tag = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!tag) {
      tag = document.createElement("style");
      tag.id = styleId;
      document.head.appendChild(tag);
    }

    const colorVarsBlock = customThemeActive
      ? `
      :root, [data-theme="light"], [data-theme="dark"] {
        --bg-canvas: ${bg};
        --bg-sidebar: ${sidebarBgValue};
        --bg-elevated: ${elevated};
        --bg-surface: ${surface};
        --bg-composer: ${composerBg};
        --bg-user-bubble: ${userBubble};
        --bg-code: ${codeBg};
        --bg-hover: ${hoverBg};
        --bg-active: ${activeBg};
        --border-subtle: ${borderSubtle};
        --border-strong: ${borderStrong};
        --text-primary: ${fg};
        --text-secondary: ${textSecondary};
        --text-muted: ${textMuted};
        --accent-blue: ${accent};
        --accent-blue-ring: ${accent};
        --accent-blue-soft: ${accentSoft};
      }
      .ios-switch.on,
      .logo-series-check,
      .dock-icon-check {
        background: ${accent};
      }
      .logo-series-card.active,
      .dock-icon-tile.active,
      .codex-color-mode-card.active,
      .appearance-pill-btn.open {
        border-color: ${accent};
        box-shadow: 0 0 0 1px ${hexAlpha(accent, 0.22)};
      }
      .welcome-scale-slider {
        background: linear-gradient(
          to right,
          ${accent} 0%,
          ${accent} var(--slider-pct, 100%),
          var(--border-strong) var(--slider-pct, 100%),
          var(--border-strong) 100%
        );
      }
    `
      : `
      :root, [data-theme="light"], [data-theme="dark"] {
        --bg-sidebar: ${sidebarBgValue};
      }
    `;

    const smoothingCss = cfg.fontSmoothing
      ? `-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;`
      : `-webkit-font-smoothing: auto; -moz-osx-font-smoothing: auto;`;

    const fullWidthCss = cfg.fullWidthPages
      ? `
      .messages-inner,
      .composer-stack,
      .settings-inner,
      .friday-stage-inner,
      .page-view-inner {
        max-width: min(100%, 1440px) !important;
      }
    `
      : "";

    const reduceMotionCss = isReduceMotion
      ? `
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    `
      : "";

    const styles = `
      ${colorVarsBlock}
      html, body, #root {
        font-family: ${uiFontMeta.family};
        font-size: ${cfg.uiFontSize}px;
        font-weight: ${profile.uiFontWeight};
        ${smoothingCss}
      }
      .markdown-body,
      .msg-user-bubble,
      .friday-cursor-output,
      .codex-live-thought-body,
      .trace-narrative,
      .composer-textarea {
        font-family: ${contentFontMeta.family};
        font-size: ${cfg.contentFontSize}px;
        font-weight: ${profile.contentFontWeight};
      }
      code,
      pre,
      .codex-md-pre,
      .codex-md-pre code,
      .codex-shell-cmd,
      .codex-shell-out,
      .diff-line,
      .file-viewer-code {
        font-family: ${codeFontMeta.family};
        font-size: ${cfg.codeFontSize}px;
        font-weight: ${profile.codeFontWeight};
      }
      ${fullWidthCss}
      ${reduceMotionCss}
    `;
    // Typing, streaming and sidebar animation can all re-render the app.
    // Keep the style sheet (and Chromium's parsed rules) when nothing changed.
    if (tag.textContent !== styles) tag.textContent = styles;
  }, [cfg, profile, effectiveTheme]);

  return null;
};
