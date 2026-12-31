// S.T.A.R.K. Mobile Remote Control PWA — Flagship iOS Native Design
// Matches all 9 reference screenshots:
// - Minimal top bar (NO top-right 3 buttons): Left drawer toggle + Model/Thinking selector pill (Images 1, 8, 9)
// - Left slide-over drawer with "开启新对话" white pill button & active blue pill row (Image 2)
// - S.T.A.R.K. Desktop-style bottom composer: left "+", right animated otty-face idle / send ↑ / stop ■ (Images 3, 4, 5)
// - Bottom frosted "+" sheet with horizontal action tiles (拍照/照片/本地文件/语音/常用语/终端/Git) + 插件/技能/联网搜索 rows (Images 6, 7)

function buildPwaManifest(hostName) {
  return JSON.stringify(
    {
      name: `S.T.A.R.K. · ${hostName}`,
      short_name: "S.T.A.R.K.",
      description: "S.T.A.R.K. AI Engineering Assistant — Remote Sync & Control",
      start_url: "/",
      display: "standalone",
      background_color: "#ffffff",
      theme_color: "#ffffff",
      icons: [
        {
          src: "/icon.svg",
          sizes: "any",
          type: "image/svg+xml",
          purpose: "any maskable",
        },
      ],
    },
    null,
    2
  );
}

// Official S.T.A.R.K. 02-si-silicon-star (Si✦) Home Screen Icon
const PWA_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#0d0f17"/>
  <g transform="translate(98.56, 137.92) scale(2.4600)">
    <path d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5" fill="none" stroke="#ffffff" stroke-width="15.5" stroke-linecap="butt"/>
    <g transform="translate(105, 0)">
      <g transform="translate(8, 100) skewX(12) translate(-8, -100)">
        <rect x="0" y="34" width="16" height="66" fill="#ffffff"/>
      </g>
    </g>
    <g transform="translate(94.08, 11)">
      <path d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z" fill="#4d6bfe"/>
    </g>
  </g>
</svg>`;

const STARK_LOGO_INLINE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="54" height="54" aria-label="S.T.A.R.K.">
  <g transform="translate(98.56, 137.92) scale(2.4600)">
    <path d="M 68.5 22.5 C 66.5 12.2 56.8 7.5 39.2 7.5 C 21.8 7.5 10.5 14.0 10.5 26.2 C 10.5 37.8 19.5 43.2 37.0 46.2 L 44.5 47.5 C 62.0 50.5 70.5 57.5 70.5 71.5 C 70.5 85.8 58.2 92.5 38.2 92.5 C 19.2 92.5 9.2 86.2 7.0 75.5" fill="none" stroke="var(--brand)" stroke-width="15.5" stroke-linecap="butt"/>
    <g transform="translate(105, 0)">
      <g transform="translate(8, 100) skewX(12) translate(-8, -100)">
        <rect x="0" y="34" width="16" height="66" fill="var(--brand)"/>
      </g>
    </g>
    <g transform="translate(94.08, 11)">
      <path d="M 0 -16.5 C 0.9 -3.8, 3.6 -0.9, 14.8 0 C 3.6 0.9, 0.9 3.8, 0 16.5 C -0.9 3.8, -3.6 0.9, -14.8 0 C -3.6 -0.9, -0.9 -3.8, 0 -16.5 Z" fill="var(--brand-star)"/>
    </g>
  </g>
</svg>`;

function buildRemotePwaHtml(hostName = "Mac") {
  const safeHost = String(hostName || "Mac")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="S.T.A.R.K." />
  <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
  <meta name="theme-color" content="#0e1015" media="(prefers-color-scheme: dark)" />
  <link rel="manifest" href="/manifest.json" />
  <link rel="apple-touch-icon" href="/icon.svg" />
  <title>S.T.A.R.K. · ${safeHost}</title>
  <style>
    :root {
      --bg: #ffffff;
      --drawer-bg: #f7f8fa;
      --surface: #f2f3f6;
      --surface-elev: #ffffff;
      --border: rgba(15, 23, 42, 0.08);
      --border-strong: rgba(15, 23, 42, 0.14);
      --text: #111827;
      --text-2: #4b5563;
      --muted: #8b92a1;
      --brand: #4d6bfe;
      --brand-star: #3b82f6;
      --active-row-bg: #e8f0fe;
      --active-row-fg: #3b66f5;
      --user-bubble: #eff4ff;
      --user-bubble-text: #111827;
      --code-bg: #f5f6fa;
      --cta-bg: #18181b;
      --cta-fg: #ffffff;
      --shadow-pill: 0 2px 10px rgba(15, 23, 42, 0.06);
      --shadow-card: 0 4px 20px rgba(15, 23, 42, 0.06);
      --shadow-popover: 0 14px 44px rgba(15, 23, 42, 0.14), 0 2px 10px rgba(15, 23, 42, 0.06);
      --green: #16a34a;
      --red: #dc2626;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0e1015;
        --drawer-bg: #141720;
        --surface: #1b1f2a;
        --surface-elev: #171a23;
        --border: rgba(255, 255, 255, 0.09);
        --border-strong: rgba(255, 255, 255, 0.16);
        --text: #f3f4f6;
        --text-2: #cbd5e1;
        --muted: #8b95a8;
        --brand: #6382ff;
        --brand-star: #38bdf8;
        --active-row-bg: rgba(99, 130, 255, 0.18);
        --active-row-fg: #7ea0ff;
        --user-bubble: #1f2942;
        --user-bubble-text: #f8fafc;
        --code-bg: #161a24;
        --cta-bg: #f4f4f5;
        --cta-fg: #111827;
        --shadow-pill: 0 2px 12px rgba(0, 0, 0, 0.34);
        --shadow-card: 0 8px 28px rgba(0, 0, 0, 0.38);
        --shadow-popover: 0 18px 48px rgba(0, 0, 0, 0.55);
        --green: #22c55e;
        --red: #f87171;
      }
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body {
      margin: 0; padding: 0; height: 100%; width: 100%;
      background: var(--drawer-bg); color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", sans-serif;
      font-size: 15px; line-height: 1.6; overflow: hidden;
    }

    .viewport {
      position: relative; width: 100%; height: 100dvh; overflow: hidden;
      background: var(--drawer-bg);
    }

    /* ================= LEFT DRAWER (Image 2 exact: 新对话按钮 + 浅蓝选中项) ================= */
    .drawer {
      position: absolute; inset: 0 auto 0 0; width: min(82vw, 336px);
      background: var(--drawer-bg);
      display: flex; flex-direction: column;
      padding: calc(env(safe-area-inset-top) + 12px) 16px calc(env(safe-area-inset-bottom) + 12px);
      z-index: 1;
      opacity: 0; transform: translateX(-18px);
      transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease;
      pointer-events: none;
    }
    .viewport.drawer-open .drawer {
      opacity: 1; transform: translateX(0); pointer-events: auto;
    }
    .drawer-new-btn {
      width: 100%; height: 46px; border-radius: 999px;
      border: 1px solid var(--border); background: var(--surface-elev);
      color: var(--text); font-size: 15px; font-weight: 550;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
      display: flex; align-items: center; justify-content: center; gap: 8px;
      cursor: pointer; flex-shrink: 0; margin-bottom: 10px;
      transition: transform 110ms ease, background 110ms ease;
    }
    .drawer-new-btn:active { transform: scale(0.98); background: var(--surface); }
    .drawer-search {
      display: flex; align-items: center; gap: 8px;
      height: 40px; padding: 0 14px; border-radius: 999px;
      background: var(--surface-elev); border: 1px solid var(--border);
      flex-shrink: 0;
    }
    .drawer-search input {
      flex: 1; min-width: 0; border: none; outline: none; background: transparent;
      color: var(--text); font-size: 14px; font-family: inherit;
    }
    .drawer-search input::placeholder { color: var(--muted); }
    .drawer-scroll {
      flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch;
      margin: 12px -4px 10px; padding: 0 4px;
    }
    .drawer-group-head {
      display: flex; align-items: center; justify-content: space-between;
      font-size: 12.5px; font-weight: 500; color: var(--muted);
      padding: 14px 10px 6px;
    }
    .drawer-group-head:first-child { padding-top: 4px; }
    .drawer-item {
      width: 100%; border: none; background: transparent; text-align: left;
      padding: 11px 12px; border-radius: 13px; cursor: pointer;
      color: var(--text); font-size: 15px; font-weight: 430;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      transition: background 110ms ease;
    }
    .drawer-item:active { background: var(--surface); }
    .drawer-item.active {
      background: var(--active-row-bg); color: var(--active-row-fg); font-weight: 540;
    }
    .drawer-item-title {
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0;
    }
    .drawer-item-dots { color: var(--muted); flex-shrink: 0; display: inline-flex; }
    .drawer-footer {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 4px 2px; border-top: 1px solid var(--border); flex-shrink: 0;
    }
    .drawer-account {
      display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; cursor: pointer;
    }
    .drawer-avatar {
      width: 34px; height: 34px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border);
      display: inline-flex; align-items: center; justify-content: center;
      color: var(--muted); overflow: hidden; flex-shrink: 0; font-weight: 600; font-size: 13px;
    }
    .drawer-avatar img { width: 100%; height: 100%; object-fit: cover; }
    .drawer-account-text {
      min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      font-size: 14px; font-weight: 480; color: var(--text);
    }
    .drawer-more-btn {
      width: 32px; height: 32px; border-radius: 999px; border: none;
      background: transparent; color: var(--muted);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    }

    /* ================= MAIN STAGE ================= */
    .stage {
      position: relative; z-index: 2; width: 100%; height: 100%;
      background: var(--bg);
      display: flex; flex-direction: column;
      transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 280ms ease, box-shadow 280ms ease;
      will-change: transform;
    }
    .viewport.drawer-open .stage {
      transform: translateX(min(82vw, 336px));
      border-radius: 26px 0 0 26px;
      box-shadow: -12px 0 36px rgba(15, 23, 42, 0.12);
      overflow: hidden;
    }
    .stage-scrim {
      display: none; position: absolute; inset: 0; z-index: 30;
      background: rgba(15, 23, 42, 0.04);
    }
    .viewport.drawer-open .stage-scrim { display: block; }

    /* Top Header: ONLY Left Drawer Button + Model Selector Pill (Images 1 & 8 exact) */
    .topbar {
      display: flex; align-items: center; justify-content: flex-start; gap: 10px;
      padding: calc(env(safe-area-inset-top) + 10px) 16px 8px;
      flex-shrink: 0; background: var(--bg); z-index: 20; position: relative;
    }
    .circle-btn {
      position: relative;
      width: 42px; height: 42px; border-radius: 999px;
      border: 1px solid var(--border); background: var(--surface-elev);
      color: var(--text); box-shadow: var(--shadow-pill);
      display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; flex-shrink: 0; transition: transform 110ms ease;
    }
    .circle-btn:active { transform: scale(0.94); }
    .online-badge-dot {
      position: absolute; top: 9px; right: 9px;
      width: 7px; height: 7px; border-radius: 999px;
      background: var(--muted); border: 1.5px solid var(--surface-elev);
    }
    .online-badge-dot.on { background: #2563eb; }

    /* Image 8 Exact Model Switcher Pill */
    .model-pill-btn {
      height: 42px; padding: 0 16px; border-radius: 999px;
      border: 1px solid var(--border); background: var(--surface-elev);
      box-shadow: var(--shadow-pill);
      display: inline-flex; align-items: center; gap: 7px;
      cursor: pointer; max-width: calc(100vw - 88px);
      transition: transform 110ms ease, background 110ms ease;
    }
    .model-pill-btn:active { transform: scale(0.97); }
    .model-pill-name {
      font-size: 15px; font-weight: 560; color: var(--text);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .model-pill-effort {
      font-size: 14.5px; font-weight: 450; color: var(--muted); flex-shrink: 0;
    }

    /* Image 9 Exact Floating Model & Thinking Card Popover */
    .model-popover-mask {
      position: fixed; inset: 0; z-index: 45; background: rgba(15, 23, 42, 0.08);
    }
    .model-popover {
      position: fixed;
      top: calc(env(safe-area-inset-top) + 60px);
      left: 56px;
      width: min(306px, calc(100vw - 72px));
      max-height: 70dvh; overflow-y: auto;
      border-radius: 24px;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(22px); -webkit-backdrop-filter: blur(22px);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-popover);
      padding: 8px 0; z-index: 46;
    }
    @media (prefers-color-scheme: dark) {
      .model-popover { background: rgba(24, 27, 36, 0.94); }
    }
    .mp-item {
      width: 100%; border: none; background: transparent; text-align: left;
      padding: 12px 18px; cursor: pointer;
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      transition: background 100ms ease;
    }
    .mp-item:active { background: var(--surface); }
    .mp-item-text { min-width: 0; flex: 1; }
    .mp-item-title {
      font-size: 15.5px; font-weight: 600; color: var(--text); line-height: 1.3;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .mp-item-sub {
      font-size: 12.5px; color: var(--muted); margin-top: 2px; line-height: 1.35;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .mp-active-orb {
      width: 22px; height: 22px; border-radius: 999px; flex-shrink: 0;
      background: radial-gradient(circle at 35% 35%, #52525b, #18181b 72%);
      box-shadow: inset -2px -2px 4px rgba(255, 255, 255, 0.22), 0 2px 6px rgba(0, 0, 0, 0.2);
    }
    .mp-divider { height: 1px; background: var(--border); margin: 4px 18px; }
    .mp-row {
      width: 100%; border: none; background: transparent; text-align: left;
      padding: 13px 18px; cursor: pointer;
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      font-size: 15px; font-weight: 560; color: var(--text);
    }
    .mp-row:active { background: var(--surface); }
    .mp-row-right {
      display: inline-flex; align-items: center; gap: 5px;
      font-size: 14px; font-weight: 450; color: var(--muted);
    }

    /* Pending Permission Banner */
    .perm-banner {
      margin: 4px 16px 6px; padding: 12px 14px; border-radius: 16px;
      background: rgba(217, 119, 6, 0.11); border: 1px solid rgba(217, 119, 6, 0.3);
      display: flex; flex-direction: column; gap: 8px; flex-shrink: 0;
    }
    .perm-title { font-size: 13.5px; font-weight: 600; color: var(--text); }
    .perm-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .mini-pill {
      height: 30px; padding: 0 13px; border-radius: 999px; border: 1px solid var(--border);
      background: var(--surface-elev); color: var(--text); font-size: 12.5px; font-weight: 550; cursor: pointer;
    }
    .mini-pill.primary { background: var(--brand); color: #fff; border-color: transparent; }
    .mini-pill.danger { background: rgba(220,38,38,0.14); color: var(--red); border-color: transparent; }

    /* Center Scroll Area */
    .chat-scroll {
      flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch;
      padding: 8px 18px 18px; display: flex; flex-direction: column;
    }
    .welcome-stage {
      flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center; padding-bottom: 44px; gap: 14px;
    }
    .welcome-title {
      margin: 0; font-size: 21px; font-weight: 600; color: var(--text); letter-spacing: -0.01em;
    }
    .msg-list {
      display: flex; flex-direction: column; gap: 16px; max-width: 720px; width: 100%; margin: 0 auto;
    }
    .msg-user-wrap { display: flex; justify-content: flex-end; }
    .msg-user {
      max-width: 84%; padding: 10px 15px; border-radius: 20px 20px 6px 20px;
      background: var(--user-bubble); color: var(--user-bubble-text);
      font-size: 15px; line-height: 1.55; white-space: pre-wrap; word-break: break-word;
    }
    .msg-asst { display: flex; flex-direction: column; gap: 8px; color: var(--text); }
    .thought-box {
      border-radius: 14px; background: var(--surface); border: 1px solid var(--border); overflow: hidden;
    }
    .thought-toggle {
      width: 100%; border: none; background: transparent; padding: 8px 12px;
      display: flex; align-items: center; justify-content: space-between;
      font-size: 12.5px; font-weight: 550; color: var(--muted); cursor: pointer;
    }
    .thought-body {
      padding: 8px 12px 10px; font-size: 12.5px; line-height: 1.55; color: var(--muted);
      white-space: pre-wrap; word-break: break-word; border-top: 1px solid var(--border);
    }
    .tool-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .tool-chip {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 10px; border-radius: 999px; font-size: 12px;
      background: var(--surface); border: 1px solid var(--border); color: var(--text-2);
      max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .md-body { font-size: 15.5px; line-height: 1.68; word-break: break-word; color: var(--text); }
    .md-body p { margin: 0 0 10px; }
    .md-body p:last-child { margin-bottom: 0; }
    .md-body h1, .md-body h2, .md-body h3 { margin: 14px 0 8px; font-weight: 650; line-height: 1.35; }
    .md-body h1 { font-size: 18px; }
    .md-body h2 { font-size: 16.5px; }
    .md-body h3 { font-size: 15.5px; }
    .md-body ul, .md-body ol { margin: 4px 0 10px; padding-left: 20px; }
    .md-body li { margin: 4px 0; }
    .md-body code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px;
      padding: 2px 6px; border-radius: 6px; background: var(--code-bg);
    }
    .md-body pre {
      margin: 10px 0; padding: 12px 14px; border-radius: 12px;
      background: var(--code-bg); border: 1px solid var(--border);
      overflow-x: auto; font-size: 12.5px; line-height: 1.5;
    }
    .md-body pre code { padding: 0; background: transparent; }
    .md-body blockquote { margin: 8px 0; padding: 4px 12px; border-left: 3px solid var(--brand); color: var(--text-2); }

    /* ================= S.T.A.R.K. DESKTOP-STYLE COMPOSER (Images 4 & 5 exact) ================= */
    .composer-dock {
      padding: 6px 14px calc(env(safe-area-inset-bottom) + 12px);
      background: var(--bg); flex-shrink: 0;
    }
    .composer-card {
      max-width: 720px; margin: 0 auto;
      border-radius: 22px; background: var(--surface-elev);
      border: 1px solid var(--border-strong); box-shadow: var(--shadow-card);
      padding: 12px 14px 10px; display: flex; flex-direction: column; gap: 10px;
    }
    .att-preview-row { display: flex; gap: 6px; flex-wrap: wrap; }
    .att-chip {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 4px 10px; border-radius: 999px; font-size: 12px;
      background: var(--surface); border: 1px solid var(--border); color: var(--text);
    }
    .att-chip button {
      border: none; background: transparent; color: var(--muted); cursor: pointer; padding: 0; font-size: 14px; line-height: 1;
    }
    .composer-ta {
      width: 100%; min-height: 28px; max-height: 120px; border: none; outline: none; resize: none;
      background: transparent; color: var(--text); font-family: inherit; font-size: 15.5px; line-height: 1.48;
      padding: 2px 2px;
    }
    .composer-ta::placeholder { color: var(--muted); }
    .composer-footer {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .composer-plus-btn {
      width: 34px; height: 34px; border-radius: 999px; border: none;
      background: transparent; color: var(--text);
      display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; transition: background 110ms ease, transform 110ms ease;
    }
    .composer-plus-btn:active { background: var(--surface); transform: scale(0.92); }
    .composer-right {
      display: flex; align-items: center; gap: 8px;
    }
    .composer-mic-btn {
      width: 32px; height: 32px; border-radius: 999px; border: none;
      background: transparent; color: var(--muted);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    }
    .composer-mic-btn.listening { color: var(--brand); background: var(--active-row-bg); }

    /* Exact S.T.A.R.K. Desktop om-action-btn (Image 4 & 5: 36x36 idle otty-face / dark send ↑ / stop ■) */
    .om-action-btn {
      width: 36px; height: 36px; border-radius: 999px; border: none; padding: 0;
      display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; flex-shrink: 0;
      transition: transform 130ms cubic-bezier(0.22, 1, 0.36, 1), opacity 130ms ease;
    }
    .om-action-btn:active { transform: scale(0.93); }
    .om-action-btn.idle { background: transparent; }
    .om-action-btn.has-input, .om-action-btn.responding {
      background: var(--cta-bg); color: var(--cta-fg);
    }
    .om-action-idle-icon {
      width: 36px; height: 36px; display: block; border-radius: 999px; object-fit: contain;
    }

    /* ================= "+" BOTTOM SHEET (Images 6 & 7 exact 1:1) ================= */
    .sheet-mask {
      position: fixed; inset: 0; z-index: 50; background: rgba(15, 23, 42, 0.28);
      display: flex; align-items: flex-end; justify-content: center;
      animation: fade-in 150ms ease;
    }
    @keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }
    .plus-sheet {
      width: 100%; max-width: 640px; max-height: 82dvh;
      border-radius: 28px 28px 0 0;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px);
      padding: 10px 18px calc(env(safe-area-inset-bottom) + 20px);
      display: flex; flex-direction: column; gap: 14px; overflow: hidden;
      box-shadow: 0 -10px 40px rgba(15, 23, 42, 0.14);
      animation: slide-up 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    @media (prefers-color-scheme: dark) {
      .plus-sheet { background: rgba(24, 27, 36, 0.96); }
    }
    @keyframes slide-up { from { transform: translateY(48px); opacity: 0.7; } to { transform: translateY(0); opacity: 1; } }
    .sheet-grabber {
      width: 40px; height: 4px; border-radius: 99px; background: var(--border-strong);
      margin: 0 auto 2px; flex-shrink: 0;
    }
    .sheet-tiles-scroll {
      display: flex; gap: 10px; overflow-x: auto; -webkit-overflow-scrolling: touch;
      padding: 2px 0 4px; scrollbar-width: none;
    }
    .sheet-tiles-scroll::-webkit-scrollbar { display: none; }
    .sheet-tile {
      width: 84px; height: 84px; border-radius: 20px; border: none;
      background: var(--surface); color: var(--text);
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px;
      font-size: 13px; font-weight: 500; cursor: pointer; flex-shrink: 0;
      transition: transform 110ms ease, background 110ms ease;
    }
    .sheet-tile:active { transform: scale(0.95); background: var(--border); }

    .sheet-menu-list {
      display: flex; flex-direction: column; gap: 2px;
    }
    .sheet-menu-row {
      width: 100%; border: none; background: transparent; text-align: left;
      padding: 13px 6px; border-radius: 14px; cursor: pointer;
      display: flex; align-items: center; justify-content: space-between; gap: 14px;
    }
    .sheet-menu-row:active { background: var(--surface); }
    .sheet-menu-left { display: flex; align-items: center; gap: 14px; min-width: 0; flex: 1; }
    .sheet-menu-icon {
      width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center;
      color: var(--text); flex-shrink: 0;
    }
    .sheet-menu-title { font-size: 15.5px; font-weight: 560; color: var(--text); line-height: 1.3; }
    .sheet-menu-desc { font-size: 12.5px; color: var(--muted); margin-top: 2px; line-height: 1.35; }
    .sheet-menu-right {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 14px; color: var(--muted); flex-shrink: 0;
    }

    /* Sub-sheet header & content */
    .subsheet-head {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding-bottom: 10px; border-bottom: 1px solid var(--border);
    }
    .subsheet-title { font-size: 16px; font-weight: 650; }
    .subsheet-body {
      flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 8px;
    }
    .term-pre {
      background: #0d1117; color: #e6edf3; font-family: ui-monospace, Menlo, monospace;
      font-size: 12px; line-height: 1.5; padding: 12px; border-radius: 14px;
      min-height: 220px; max-height: 44dvh; overflow: auto; white-space: pre-wrap; word-break: break-all; margin: 0;
    }
    .kv-row {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      padding: 10px 4px; border-bottom: 1px solid var(--border); font-size: 14px;
    }
    .kv-row:last-child { border-bottom: none; }
    .ios-toggle {
      width: 42px; height: 24px; border-radius: 999px; border: none; padding: 2px;
      background: #d1d5db; cursor: pointer; flex-shrink: 0; transition: background 180ms ease;
    }
    .ios-toggle.on { background: #007aff; }
    .ios-toggle span {
      display: block; width: 20px; height: 20px; border-radius: 999px; background: #fff;
      transition: transform 180ms ease;
    }
    .ios-toggle.on span { transform: translateX(18px); }

    /* Pairing Overlay */
    .pair-overlay {
      position: fixed; inset: 0; z-index: 60; background: var(--bg);
      display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px;
    }
    .pair-box {
      width: 100%; max-width: 360px; display: flex; flex-direction: column; align-items: center; text-align: center;
    }
    .pair-title { font-size: 21px; font-weight: 650; margin: 14px 0 6px; }
    .pair-sub { font-size: 13.5px; color: var(--muted); margin: 0 0 22px; }
    .pair-input {
      width: 100%; height: 46px; padding: 0 15px; border-radius: 14px;
      border: 1px solid var(--border-strong); background: var(--surface);
      color: var(--text); font-size: 15px; outline: none; margin-bottom: 10px;
    }
    .pair-input:focus { border-color: var(--brand); }
    .pair-submit {
      width: 100%; height: 46px; border-radius: 999px; border: none;
      background: var(--brand); color: #fff; font-size: 15.5px; font-weight: 600; cursor: pointer; margin-top: 4px;
    }
    .pair-err { color: var(--red); font-size: 13px; margin-top: 10px; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <!-- Pairing Screen -->
  <div id="pairOverlay" class="pair-overlay hidden">
    <div class="pair-box">
      <div>${STARK_LOGO_INLINE_SVG}</div>
      <h1 class="pair-title">连接到 ${safeHost}</h1>
      <p class="pair-sub">输入 S.T.A.R.K. 桌面端「设置 → 连接」显示的 6 位配对码，或扫码自动连接。</p>
      <input id="pinInput" class="pair-input" inputmode="numeric" maxlength="24" placeholder="6 位配对码" />
      <input id="nameInput" class="pair-input" placeholder="设备名称（可选，如 我的 iPhone）" />
      <button id="pairBtn" class="pair-submit" onclick="submitPair()">配对并同步对话</button>
      <div id="pairErr" class="pair-err"></div>
    </div>
  </div>

  <!-- Main Viewport -->
  <div id="viewport" class="viewport">
    <!-- Left Slide-Over Drawer (Image 2 exact: 开启新对话 + 分组历史 + 浅蓝激活态) -->
    <aside class="drawer">
      <button class="drawer-new-btn" onclick="startFreshChat()">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
          <line x1="12" y1="8.5" x2="12" y2="14.5"/><line x1="9" y1="11.5" x2="15" y2="11.5"/>
        </svg>
        <span>开启新对话</span>
      </button>

      <div class="drawer-search">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input id="drawerSearch" type="search" placeholder="搜索对话内容..." oninput="renderDrawer()" />
      </div>

      <div id="drawerList" class="drawer-scroll"></div>

      <div class="drawer-footer">
        <div class="drawer-account" onclick="openPlusSheet('status')">
          <div id="drawerAvatar" class="drawer-avatar">S</div>
          <div id="drawerAccountName" class="drawer-account-text">${safeHost}</div>
        </div>
        <button class="drawer-more-btn" onclick="openPlusSheet('term')" aria-label="Mac 工具">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
        </button>
      </div>
    </aside>

    <!-- Main Chat Stage -->
    <div class="stage">
      <div class="stage-scrim" onclick="toggleDrawer(false)"></div>

      <!-- Minimal Top Bar: Drawer Button + Model/Thinking Switcher Pill ONLY (Images 1 & 8 exact) -->
      <header class="topbar">
        <button class="circle-btn" onclick="toggleDrawer()" aria-label="侧边栏">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="5" y1="7.5" x2="19" y2="7.5" />
            <line x1="5" y1="12" x2="19" y2="12" />
            <line x1="5" y1="16.5" x2="14" y2="16.5" />
          </svg>
          <span id="connDot" class="online-badge-dot"></span>
        </button>

        <button id="modelPillBtn" class="model-pill-btn" onclick="toggleModelPopover()">
          <span id="modelPillName" class="model-pill-name">S.T.A.R.K.</span>
          <span id="modelPillEffort" class="model-pill-effort">深度</span>
        </button>
      </header>

      <!-- Live Permission Banner -->
      <div id="permBanner" class="perm-banner hidden"></div>

      <!-- Main Chat Area -->
      <main id="chatScroll" class="chat-scroll">
        <div id="welcomeStage" class="welcome-stage">
          <div>${STARK_LOGO_INLINE_SVG}</div>
          <h1 class="welcome-title">你好，我能帮什么忙？</h1>
        </div>
        <div id="msgList" class="msg-list hidden"></div>
      </main>

      <!-- S.T.A.R.K. Desktop-Style Bottom Composer (Images 4 & 5 exact, NO 深度思考/智能搜索) -->
      <div class="composer-dock">
        <div class="composer-card">
          <div id="attPreviewRow" class="att-preview-row hidden"></div>
          <textarea id="promptInput" class="composer-ta" rows="1" placeholder="和 S.T.A.R.K. 一起工作" oninput="onInputChange()" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendPrompt();}"></textarea>
          <div class="composer-footer">
            <button class="composer-plus-btn" onclick="openPlusSheet('main')" aria-label="更多操作">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </button>

            <div class="composer-right">
              <button id="micBtn" class="composer-mic-btn" onclick="toggleVoiceInput()" aria-label="语音输入" title="语音输入">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
              </button>

              <!-- Exact Image 5 S.T.A.R.K. Action Button (Idle otty-face / Has-input ↑ / Running ■) -->
              <button id="sendWhileRunBtn" class="om-action-btn has-input hidden" onclick="sendPrompt()" aria-label="发送">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
              </button>
              <button id="omActionBtn" class="om-action-btn idle" onclick="onOmAction()" aria-label="发送或停止">
                <img id="omIdleFace" class="om-action-idle-icon" src="/otty-face.svg" alt="" />
                <svg id="omSendArrow" class="hidden" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
                <svg id="omStopSquare" class="hidden" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
              </button>
            </div>
          </div>
        </div>

        <input id="cameraInput" type="file" accept="image/*" capture="environment" class="hidden" onchange="handleFileUpload(this)" />
        <input id="albumInput" type="file" accept="image/*" multiple class="hidden" onchange="handleFileUpload(this)" />
        <input id="fileInput" type="file" multiple class="hidden" onchange="handleFileUpload(this)" />
      </div>
    </div>
  </div>

  <!-- Image 9 Exact Floating Model & Thinking Popover -->
  <div id="modelPopoverMask" class="model-popover-mask hidden" onclick="closeModelPopover()"></div>
  <div id="modelPopover" class="model-popover hidden"></div>

  <!-- Images 6 & 7 Exact "+" Bottom Action Sheet -->
  <div id="plusSheetMask" class="sheet-mask hidden" onclick="closePlusSheet()">
    <div id="plusSheet" class="plus-sheet" onclick="event.stopPropagation()"></div>
  </div>

<script>
const TOKEN_KEY = "stark_remote_token_v1";
let token = localStorage.getItem(TOKEN_KEY) || "";
let sessions = [];
let models = [];
let currentModelId = "";
let reasoningEffort = "high";
let webSearchMode = "auto";
let activeSessionId = "";
let messagesBySession = {};
let expandedThoughts = {};
let pendingAttachments = [];
let pendingPerms = [];
let running = false;
let listening = false;
let recognition = null;
let evtSource = null;
let lastStatus = null;
let modelPopoverView = "main"; // main | more | effort
let plusSheetView = "main"; // main | plugins | skills | phrases | term | git | status

const EFFORT_OPTIONS = [
  { value: "low", label: "快速", desc: "轻量思考，即时响应" },
  { value: "medium", label: "均衡", desc: "平衡速度与推理质量" },
  { value: "high", label: "深度", desc: "深度推理，适合复杂任务" },
  { value: "xhigh", label: "极致", desc: "最高推理预算，攻克难题" }
];

const QUICK_PHRASES = [
  "帮我检查当前项目的 git 变更并总结修改内容",
  "运行项目编译与单元测试，如有报错请直接修复",
  "帮我梳理当前目录的核心架构和关键文件",
  "继续上次未完成的任务并汇报进度"
];

function escHtml(s) {
  return String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

function shortModelName(id, name) {
  const raw = String(name || id || "S.T.A.R.K.");
  const cleaned = raw.replace(/\\s*\\([^)]*\\)\\s*$/, "").split("/").pop();
  return cleaned.length > 18 ? cleaned.slice(0, 17) + "…" : cleaned;
}

function effortLabel(val) {
  const hit = EFFORT_OPTIONS.find(o => o.value === val);
  return hit ? hit.label : "深度";
}

function webSearchLabel(mode) {
  if (mode === "on") return "开启";
  if (mode === "off") return "关闭";
  return "自动";
}

function renderMarkdown(md) {
  let src = String(md || "");
  const codeBlocks = [];
  src = src.replace(/\`\`\`([a-zA-Z0-9_-]*)\\n([\\s\\S]*?)\`\`\`/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push('<pre><code>' + escHtml(code.trimEnd()) + '</code></pre>');
    return "@@CODEBLOCK_" + idx + "@@";
  });
  let html = escHtml(src);
  html = html.replace(/\`([^\`\\n]+)\`/g, "<code>$1</code>");
  html = html.replace(/\\*\\*([^\\*\\n]+)\\*\\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|\\n)### ([^\\n]+)/g, "$1<h3>$2</h3>");
  html = html.replace(/(^|\\n)## ([^\\n]+)/g, "$1<h2>$2</h2>");
  html = html.replace(/(^|\\n)# ([^\\n]+)/g, "$1<h1>$2</h1>");
  html = html.replace(/(^|\\n)&gt; ([^\\n]+)/g, "$1<blockquote>$2</blockquote>");
  html = html.replace(/((?:^|\\n)[-*] [^\\n]+)+/g, (block) => {
    const items = block.trim().split("\\n").map(l => "<li>" + l.replace(/^[-*]\\s+/, "") + "</li>").join("");
    return "<ul>" + items + "</ul>";
  });
  html = html.split(/\\n\\n+/).map(p => {
    const t = p.trim();
    if (!t) return "";
    if (/^<(h1|h2|h3|ul|ol|pre|blockquote)|^@@CODEBLOCK_/.test(t)) return t;
    return "<p>" + t.replace(/\\n/g, "<br/>") + "</p>";
  }).join("");
  codeBlocks.forEach((b, i) => { html = html.replace("@@CODEBLOCK_" + i + "@@", b); });
  return html;
}

function maskEmail(str) {
  const s = String(str || "").trim();
  if (!s.includes("@")) return s || "${safeHost}";
  const [name, dom] = s.split("@");
  if (name.length <= 4) return s;
  return name.slice(0, 3) + "******" + name.slice(-2) + "@" + dom;
}

function detectDeviceLabel() {
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android 手机";
  if (/Macintosh/i.test(ua)) return "Mac 浏览器";
  return "移动设备";
}

async function api(path, opts = {}) {
  const headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
  if (token) headers["Authorization"] = "Bearer " + token;
  const res = await fetch(path, Object.assign({}, opts, { headers }));
  if (res.status === 401) {
    localStorage.removeItem(TOKEN_KEY); token = "";
    showPairOverlay("设备授权已失效或被 Mac 断开，请重新扫码配对。");
    throw new Error("unauthorized");
  }
  return res.json();
}

function showPairOverlay(msg) {
  if (evtSource) { evtSource.close(); evtSource = null; }
  document.getElementById("connDot").classList.remove("on");
  document.getElementById("pairOverlay").classList.remove("hidden");
  document.getElementById("pairErr").textContent = msg || "";
}

function hidePairOverlay() {
  document.getElementById("pairOverlay").classList.add("hidden");
}

async function submitPair(codeOverride) {
  const code = (codeOverride || document.getElementById("pinInput").value || "").trim();
  const name = (document.getElementById("nameInput").value || "").trim() || detectDeviceLabel();
  if (!code) { document.getElementById("pairErr").textContent = "请输入配对码"; return; }
  document.getElementById("pairBtn").disabled = true;
  document.getElementById("pairErr").textContent = "";
  try {
    const res = await fetch("/api/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, deviceName: name, userAgent: navigator.userAgent })
    }).then(r => r.json());
    if (!res.ok || !res.token) {
      document.getElementById("pairErr").textContent = res.error || "配对失败或配对码已过期";
      return;
    }
    token = res.token;
    localStorage.setItem(TOKEN_KEY, token);
    if (window.location.search || window.location.hash) history.replaceState({}, "", "/");
    bootAuthed();
  } catch (e) {
    document.getElementById("pairErr").textContent = "连接失败：" + e.message;
  } finally {
    document.getElementById("pairBtn").disabled = false;
  }
}

function toggleDrawer(force) {
  closeModelPopover();
  const vp = document.getElementById("viewport");
  const next = typeof force === "boolean" ? force : !vp.classList.contains("drawer-open");
  vp.classList.toggle("drawer-open", next);
  if (next) refreshStatus();
}

// ================= IMAGE 8 & 9: MODEL & THINKING SWITCHER =================
function updateModelPill() {
  const found = models.find(m => m.modelId === currentModelId) || models[0];
  document.getElementById("modelPillName").textContent = found ? shortModelName(found.modelId, found.name) : "S.T.A.R.K.";
  document.getElementById("modelPillEffort").textContent = effortLabel(reasoningEffort);
}

function toggleModelPopover() {
  const pop = document.getElementById("modelPopover");
  if (!pop.classList.contains("hidden")) { closeModelPopover(); return; }
  modelPopoverView = "main";
  document.getElementById("modelPopoverMask").classList.remove("hidden");
  pop.classList.remove("hidden");
  renderModelPopover();
}

function closeModelPopover() {
  document.getElementById("modelPopoverMask").classList.add("hidden");
  document.getElementById("modelPopover").classList.add("hidden");
}

function renderModelPopover() {
  const pop = document.getElementById("modelPopover");
  if (modelPopoverView === "effort") {
    let html = '<button class="mp-row" onclick="modelPopoverView=\\'main\\';renderModelPopover()"><span>← 思考等级</span></button><div class="mp-divider"></div>';
    EFFORT_OPTIONS.forEach(opt => {
      const act = opt.value === reasoningEffort;
      html += '<button class="mp-item" onclick="selectEffort(\\'' + opt.value + '\\')">' +
        '<div class="mp-item-text"><div class="mp-item-title">' + opt.label + '</div><div class="mp-item-sub">' + opt.desc + '</div></div>' +
        (act ? '<span class="mp-active-orb"></span>' : '') + '</button>';
    });
    pop.innerHTML = html;
    return;
  }

  const list = modelPopoverView === "more" ? models : models.slice(0, 3);
  let html = "";
  if (modelPopoverView === "more") {
    html += '<button class="mp-row" onclick="modelPopoverView=\\'main\\';renderModelPopover()"><span>← 返回常用模型</span></button><div class="mp-divider"></div>';
  }
  if (!list.length) {
    html += '<div style="padding:16px 18px;color:var(--muted);font-size:13.5px;">正在加载模型列表...</div>';
  } else {
    list.forEach(m => {
      const act = m.modelId === currentModelId;
      const desc = m.description || m.providerName || "S.T.A.R.K. 智能模型";
      html += '<button class="mp-item" onclick="selectModel(\\'' + escHtml(m.modelId) + '\\')">' +
        '<div class="mp-item-text"><div class="mp-item-title">' + escHtml(shortModelName(m.modelId, m.name)) + '</div>' +
        '<div class="mp-item-sub">' + escHtml(desc) + '</div></div>' +
        (act ? '<span class="mp-active-orb"></span>' : '') + '</button>';
    });
  }
  if (modelPopoverView === "main" && models.length > 3) {
    html += '<div class="mp-divider"></div>' +
      '<button class="mp-row" onclick="modelPopoverView=\\'more\\';renderModelPopover()"><span>更多模型</span><span class="mp-row-right">' + models.length + ' ›</span></button>';
  }
  html += '<div class="mp-divider"></div>' +
    '<button class="mp-row" onclick="modelPopoverView=\\'effort\\';renderModelPopover()"><span>思考等级</span><span class="mp-row-right">' + effortLabel(reasoningEffort) + ' ›</span></button>';
  pop.innerHTML = html;
}

async function selectModel(modelId) {
  currentModelId = modelId;
  updateModelPill();
  closeModelPopover();
  await api("/api/config", { method: "POST", body: JSON.stringify({ sessionId: activeSessionId, configId: "model", value: modelId }) }).catch(()=>{});
}

async function selectEffort(val) {
  reasoningEffort = val;
  updateModelPill();
  closeModelPopover();
  await api("/api/config", { method: "POST", body: JSON.stringify({ sessionId: activeSessionId, configId: "reasoning_effort", value: val }) }).catch(()=>{});
}

// ================= IMAGE 4 & 5: S.T.A.R.K. ACTION BUTTON LOGIC =================
function updateOmActionButton() {
  const hasInput = Boolean(document.getElementById("promptInput").value.trim()) || pendingAttachments.length > 0;
  const btn = document.getElementById("omActionBtn");
  const sendWhileRun = document.getElementById("sendWhileRunBtn");
  const idleImg = document.getElementById("omIdleFace");
  const sendArrow = document.getElementById("omSendArrow");
  const stopSq = document.getElementById("omStopSquare");

  btn.classList.remove("idle", "has-input", "responding");
  idleImg.classList.add("hidden");
  sendArrow.classList.add("hidden");
  stopSq.classList.add("hidden");
  sendWhileRun.classList.add("hidden");

  if (running) {
    btn.classList.add("responding");
    stopSq.classList.remove("hidden");
    if (hasInput) sendWhileRun.classList.remove("hidden");
  } else if (hasInput) {
    btn.classList.add("has-input");
    sendArrow.classList.remove("hidden");
  } else {
    btn.classList.add("idle");
    idleImg.classList.remove("hidden");
  }
}

function onInputChange() {
  const ta = document.getElementById("promptInput");
  ta.style.height = "auto";
  ta.style.height = Math.min(120, ta.scrollHeight) + "px";
  updateOmActionButton();
}

function onOmAction() {
  if (running) { cancelTurn(); return; }
  const hasInput = Boolean(document.getElementById("promptInput").value.trim()) || pendingAttachments.length > 0;
  if (hasInput) sendPrompt();
  else document.getElementById("promptInput").focus();
}

// ================= IMAGES 6 & 7: "+" BOTTOM SHEET =================
function openPlusSheet(view) {
  toggleDrawer(false);
  closeModelPopover();
  plusSheetView = view || "main";
  document.getElementById("plusSheetMask").classList.remove("hidden");
  renderPlusSheet();
}

function closePlusSheet() {
  document.getElementById("plusSheetMask").classList.add("hidden");
}

async function renderPlusSheet() {
  const el = document.getElementById("plusSheet");
  if (plusSheetView === "main") {
    el.innerHTML =
      '<div class="sheet-grabber"></div>' +
      '<div class="sheet-tiles-scroll">' +
        '<button class="sheet-tile" onclick="closePlusSheet();document.getElementById(\\'cameraInput\\').click()">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>' +
          '<span>拍照</span></button>' +
        '<button class="sheet-tile" onclick="closePlusSheet();document.getElementById(\\'albumInput\\').click()">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>' +
          '<span>照片</span></button>' +
        '<button class="sheet-tile" onclick="closePlusSheet();document.getElementById(\\'fileInput\\').click()">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><polyline points="9 14 12 11 15 14"/></svg>' +
          '<span>本地文件</span></button>' +
        '<button class="sheet-tile" onclick="closePlusSheet();toggleVoiceInput()">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>' +
          '<span>语音</span></button>' +
        '<button class="sheet-tile" onclick="plusSheetView=\\'phrases\\';renderPlusSheet()">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>' +
          '<span>常用语</span></button>' +
        '<button class="sheet-tile" onclick="plusSheetView=\\'term\\';renderPlusSheet()">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>' +
          '<span>终端</span></button>' +
        '<button class="sheet-tile" onclick="plusSheetView=\\'git\\';renderPlusSheet()">' +
          '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/></svg>' +
          '<span>Git 变更</span></button>' +
      '</div>' +
      '<div class="sheet-menu-list">' +
        '<button class="sheet-menu-row" onclick="plusSheetView=\\'plugins\\';renderPlusSheet()">' +
          '<div class="sheet-menu-left"><span class="sheet-menu-icon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg></span>' +
          '<div><div class="sheet-menu-title">插件</div><div class="sheet-menu-desc">接入 App 和数据库，帮你自动操作</div></div></div>' +
          '<span class="sheet-menu-right">›</span></button>' +
        '<button class="sheet-menu-row" onclick="plusSheetView=\\'skills\\';renderPlusSheet()">' +
          '<div class="sheet-menu-left"><span class="sheet-menu-icon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/></svg></span>' +
          '<div><div class="sheet-menu-title">技能</div><div class="sheet-menu-desc">复用专业能力，稳定处理特定任务</div></div></div>' +
          '<span class="sheet-menu-right">›</span></button>' +
        '<button class="sheet-menu-row" onclick="cycleWebSearchMode()">' +
          '<div class="sheet-menu-left"><span class="sheet-menu-icon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg></span>' +
          '<div><div class="sheet-menu-title">联网搜索</div></div></div>' +
          '<span class="sheet-menu-right">' + webSearchLabel(webSearchMode) + ' ›</span></button>' +
      '</div>';
    return;
  }

  if (plusSheetView === "plugins") {
    el.innerHTML = '<div class="sheet-grabber"></div><div class="subsheet-head"><button class="mini-pill" onclick="plusSheetView=\\'main\\';renderPlusSheet()">← 返回</button><span class="subsheet-title">插件</span><button class="mini-pill" onclick="closePlusSheet()">关闭</button></div><div id="subBody" class="subsheet-body"><div style="color:var(--muted);padding:16px 0;">加载插件中...</div></div>';
    const res = await api("/api/plugins").catch(() => ({ plugins: [] }));
    const list = res.plugins || [];
    document.getElementById("subBody").innerHTML = list.length ? list.map(p =>
      '<div class="kv-row"><div style="min-width:0;flex:1;"><div style="font-weight:560;">' + escHtml(p.name) + '</div><div style="font-size:12px;color:var(--muted);">' + escHtml(p.shortDesc) + '</div></div>' +
      '<button class="ios-toggle ' + (p.enabled ? "on" : "") + '" onclick="toggleMobilePlugin(\\'' + escHtml(p.id) + '\\',' + (!p.enabled) + ')"><span></span></button></div>'
    ).join("") : '<div style="color:var(--muted);padding:16px 0;">暂无已安装插件</div>';
    return;
  }

  if (plusSheetView === "skills") {
    el.innerHTML = '<div class="sheet-grabber"></div><div class="subsheet-head"><button class="mini-pill" onclick="plusSheetView=\\'main\\';renderPlusSheet()">← 返回</button><span class="subsheet-title">技能</span><button class="mini-pill" onclick="closePlusSheet()">关闭</button></div><div id="subBody" class="subsheet-body"><div style="color:var(--muted);padding:16px 0;">加载技能中...</div></div>';
    const res = await api("/api/skills").catch(() => ({ skills: [] }));
    const list = res.skills || [];
    document.getElementById("subBody").innerHTML = list.length ? list.map(s =>
      '<button class="sheet-menu-row" onclick="insertPromptText(\\'/' + escHtml(s.name) + ' \\')"><div class="sheet-menu-left"><div><div class="sheet-menu-title">/' + escHtml(s.name) + '</div><div class="sheet-menu-desc">' + escHtml(s.description || "点击插入技能指令") + '</div></div></div><span class="sheet-menu-right">插入</span></button>'
    ).join("") : '<div style="color:var(--muted);padding:16px 0;">当前工作区暂无可用技能</div>';
    return;
  }

  if (plusSheetView === "phrases") {
    el.innerHTML = '<div class="sheet-grabber"></div><div class="subsheet-head"><button class="mini-pill" onclick="plusSheetView=\\'main\\';renderPlusSheet()">← 返回</button><span class="subsheet-title">常用语</span><button class="mini-pill" onclick="closePlusSheet()">关闭</button></div><div class="subsheet-body">' +
      QUICK_PHRASES.map(ph => '<button class="sheet-menu-row" onclick="insertPromptText(\\'' + escHtml(ph) + '\\')"><div class="sheet-menu-title" style="font-weight:450;font-size:14.5px;">' + escHtml(ph) + '</div></button>').join("") +
      '</div>';
    return;
  }

  if (plusSheetView === "term") {
    el.innerHTML = '<div class="sheet-grabber"></div><div class="subsheet-head"><button class="mini-pill" onclick="plusSheetView=\\'main\\';renderPlusSheet()">← 返回</button><span class="subsheet-title">Mac 远程终端</span><button class="mini-pill" onclick="closePlusSheet()">关闭</button></div>' +
      '<div class="subsheet-body">' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button class="mini-pill" onclick="runQuickCmd(\\'git status -sb\\')">git status</button>' +
          '<button class="mini-pill" onclick="runQuickCmd(\\'ls -la\\')">ls -la</button>' +
          '<button class="mini-pill" onclick="runQuickCmd(\\'uptime\\')">uptime</button>' +
        '</div>' +
        '<div style="display:flex;gap:8px;"><input id="cmdInput" class="pair-input" style="margin:0;height:38px;font-family:ui-monospace,monospace;font-size:13px;" placeholder="输入要在 Mac 上运行的命令..." onkeydown="if(event.key===\\'Enter\\')runShellCmd()" /><button class="mini-pill primary" style="height:38px;" onclick="runShellCmd()">运行</button></div>' +
        '<pre id="termOut" class="term-pre">就绪：输入命令即可在 ${safeHost} 上执行。</pre>' +
      '</div>';
    return;
  }

  if (plusSheetView === "git") {
    el.innerHTML = '<div class="sheet-grabber"></div><div class="subsheet-head"><button class="mini-pill" onclick="plusSheetView=\\'main\\';renderPlusSheet()">← 返回</button><span class="subsheet-title">Git 变更</span><button class="mini-pill" onclick="closePlusSheet()">关闭</button></div><div id="subBody" class="subsheet-body"><div style="color:var(--muted);padding:16px 0;">正在读取 Git 状态...</div></div>';
    const res = await api("/api/git").catch(() => ({ ok: false }));
    if (!res.ok) { document.getElementById("subBody").innerHTML = '<div style="color:var(--muted);padding:16px 0;">当前目录不是 Git 仓库</div>'; return; }
    const files = (res.status?.files || []).map(f => '<div class="kv-row"><span>' + escHtml(f.path) + '</span><span style="color:var(--muted);">' + escHtml(f.status) + '</span></div>').join("");
    document.getElementById("subBody").innerHTML = '<div class="kv-row"><strong>分支</strong><span>' + escHtml(res.status?.branch || "—") + '</span></div>' +
      '<div class="kv-row"><strong>目录</strong><span style="color:var(--muted);font-size:12px;">' + escHtml(res.cwd || "") + '</span></div>' +
      (files || '<div style="color:var(--muted);padding:12px 0;">工作区干净，暂无更改。</div>');
    return;
  }

  if (plusSheetView === "status") {
    el.innerHTML = '<div class="sheet-grabber"></div><div class="subsheet-head"><span class="subsheet-title">Mac 连接状态</span><button class="mini-pill" onclick="closePlusSheet()">关闭</button></div><div id="subBody" class="subsheet-body"></div>';
    await refreshStatus();
    const st = lastStatus || {};
    document.getElementById("subBody").innerHTML =
      '<div class="kv-row"><span>Mac 主机</span><strong>' + escHtml(st.hostName || "Mac") + '</strong></div>' +
      '<div class="kv-row"><span>系统</span><span>' + escHtml(st.platform || "") + '</span></div>' +
      '<div class="kv-row"><span>工作区</span><span style="color:var(--muted);font-size:12px;">' + escHtml(st.activeCwd || "") + '</span></div>' +
      '<div class="kv-row"><span>Agent 引擎</span><span>' + (st.backendRunning ? "运行中" : "已停止") + '</span></div>' +
      '<div class="kv-row"><span>已同步会话</span><span>' + sessions.length + '</span></div>' +
      '<button class="mini-pill danger" style="height:40px;margin-top:8px;" onclick="disconnectDevice()">断开此设备连接</button>';
  }
}

async function toggleMobilePlugin(pluginId, enabled) {
  await api("/api/plugins/toggle", { method: "POST", body: JSON.stringify({ pluginId, enabled }) }).catch(()=>{});
  renderPlusSheet();
}

async function cycleWebSearchMode() {
  const order = ["auto", "on", "off"];
  webSearchMode = order[(order.indexOf(webSearchMode) + 1) % order.length];
  await api("/api/config", { method: "POST", body: JSON.stringify({ configId: "web_search", value: webSearchMode }) }).catch(()=>{});
  renderPlusSheet();
}

function insertPromptText(txt) {
  closePlusSheet();
  const ta = document.getElementById("promptInput");
  ta.value = ta.value ? ta.value + " " + txt : txt;
  onInputChange();
  ta.focus();
}

function runQuickCmd(cmd) {
  const inp = document.getElementById("cmdInput");
  if (inp) { inp.value = cmd; runShellCmd(); }
}

async function runShellCmd() {
  const inp = document.getElementById("cmdInput");
  const cmd = (inp?.value || "").trim();
  if (!cmd) return;
  const out = document.getElementById("termOut");
  out.textContent += "\\n$ " + cmd + "\\n";
  const res = await api("/api/shell", { method: "POST", body: JSON.stringify({ command: cmd }) });
  out.textContent += (res.stdout || "") + (res.stderr ? "\\n[stderr]\\n" + res.stderr : "") + (res.error && !res.stderr ? "\\n[error] " + res.error : "") + "\\n";
  out.scrollTop = out.scrollHeight;
}

function toggleVoiceInput() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { alert("当前浏览器不支持语音识别，建议使用 Safari 或 Chrome"); return; }
  if (listening && recognition) {
    recognition.stop(); listening = false;
    document.getElementById("micBtn").classList.remove("listening");
    return;
  }
  recognition = new SR();
  recognition.lang = "zh-CN";
  recognition.interimResults = true;
  listening = true;
  document.getElementById("micBtn").classList.add("listening");
  const ta = document.getElementById("promptInput");
  const base = ta.value;
  recognition.onresult = (e) => {
    let txt = "";
    for (let i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript;
    ta.value = base ? base + " " + txt : txt;
    onInputChange();
  };
  recognition.onend = () => { listening = false; document.getElementById("micBtn").classList.remove("listening"); };
  recognition.onerror = () => { listening = false; document.getElementById("micBtn").classList.remove("listening"); };
  recognition.start();
}

async function handleFileUpload(input) {
  const files = Array.from(input.files || []);
  input.value = "";
  if (!files.length) return;
  for (const file of files) {
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
    const res = await api("/api/upload", {
      method: "POST",
      body: JSON.stringify({ name: file.name, mimeType: file.type, dataBase64: dataUrl })
    });
    if (res.ok && res.path) pendingAttachments.push({ name: res.name, path: res.path });
  }
  renderAttachments();
  updateOmActionButton();
}

function renderAttachments() {
  const row = document.getElementById("attPreviewRow");
  if (!pendingAttachments.length) { row.classList.add("hidden"); row.innerHTML = ""; return; }
  row.classList.remove("hidden");
  row.innerHTML = pendingAttachments.map((a, idx) =>
    '<span class="att-chip"><span>📎 ' + escHtml(a.name) + '</span><button onclick="removeAttachment(' + idx + ')">×</button></span>'
  ).join("");
}

function removeAttachment(idx) {
  pendingAttachments.splice(idx, 1);
  renderAttachments();
  updateOmActionButton();
}

function connectEvents() {
  if (evtSource) evtSource.close();
  evtSource = new EventSource("/api/events?token=" + encodeURIComponent(token));
  evtSource.onopen = () => document.getElementById("connDot").classList.add("on");
  evtSource.onerror = () => document.getElementById("connDot").classList.remove("on");
  evtSource.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === "revoked") {
        localStorage.removeItem(TOKEN_KEY); token = "";
        showPairOverlay("Mac 已断开此设备授权");
        return;
      }
      if (msg.type === "permission") {
        pendingPerms = pendingPerms.filter(p => p.rpcId !== msg.payload.rpcId);
        pendingPerms.push(msg.payload);
        renderPermissions();
      } else if (msg.type === "permission-resolved") {
        pendingPerms = pendingPerms.filter(p => p.rpcId !== msg.rpcId);
        renderPermissions();
      } else if (msg.type === "session_created" && msg.session?.sessionId) {
        if (!sessions.some(s => s.sessionId === msg.session.sessionId)) {
          sessions.unshift(msg.session);
          renderDrawer();
        }
      } else if (msg.type === "user_message" && msg.sessionId) {
        const sid = msg.sessionId;
        if (!messagesBySession[sid]) messagesBySession[sid] = [];
        const list = messagesBySession[sid];
        const last = list[list.length - 1];
        const isDup = last && last.role === "user" && last.text === msg.text && Math.abs((msg.timestamp || Date.now()) - (last.timestamp || 0)) < 5000;
        if (!isDup) {
          list.push({ role: "user", text: msg.text, timestamp: msg.timestamp || Date.now() });
          if (sid === activeSessionId) renderMessages(true);
        }
        const hit = sessions.find(s => s.sessionId === sid);
        if (hit) {
          hit.updatedAt = new Date().toISOString();
          if (!hit.title || hit.title === "新聊天") hit.title = String(msg.text || "").slice(0, 40);
          sessions = [hit, ...sessions.filter(s => s.sessionId !== sid)];
          renderDrawer();
        } else {
          refreshStatus();
        }
      } else if (msg.type === "turn_done" && msg.sessionId) {
        if (msg.sessionId === activeSessionId) {
          running = false;
          updateOmActionButton();
        }
      } else if (msg.type === "acp" && msg.payload?.method === "session/update") {
        handleSessionUpdate(msg.payload.params);
      }
    } catch {}
  };
}

function handleSessionUpdate(params) {
  const sid = params?.sessionId;
  const upd = params?.update;
  if (!sid || !upd) return;
  if (!messagesBySession[sid]) messagesBySession[sid] = [];
  const list = messagesBySession[sid];
  const kind = upd.sessionUpdate;
  if (kind !== "agent_message_chunk" && kind !== "agent_thought_chunk" && kind !== "tool_call" && kind !== "tool_call_update") return;

  let last = list[list.length - 1];
  if (!last || last.role !== "assistant") {
    last = { role: "assistant", text: "", thought: "", tools: [], timestamp: Date.now() };
    list.push(last);
  }
  if (kind === "agent_thought_chunk" && upd.content?.text) last.thought = (last.thought || "") + upd.content.text;
  else if (kind === "agent_message_chunk" && upd.content?.text) last.text = (last.text || "") + upd.content.text;
  else if (kind === "tool_call") {
    const tid = upd.toolCallId || ("t-" + last.tools.length);
    const hit = last.tools.find(t => t.id === tid);
    if (hit) { if (upd.title) hit.title = upd.title; if (upd.status) hit.status = upd.status; }
    else last.tools.push({ id: tid, title: upd.title || "工具调用", status: upd.status || "running" });
  } else if (kind === "tool_call_update") {
    const hit = last.tools.find(t => t.id === upd.toolCallId);
    if (hit) { if (upd.title) hit.title = upd.title; if (upd.status) hit.status = upd.status; }
  }
  if (sid === activeSessionId) renderMessages(true);
}

function groupSessionsByTime(list) {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  const start7d = startToday - 7 * 86400000;
  const groups = { "今天": [], "昨天": [], "7 天内": [], "更早": [] };
  for (const s of list) {
    const ts = s.updatedAt ? Date.parse(s.updatedAt) : 0;
    if (!ts || ts >= startToday) groups["今天"].push(s);
    else if (ts >= startYesterday) groups["昨天"].push(s);
    else if (ts >= start7d) groups["7 天内"].push(s);
    else groups["更早"].push(s);
  }
  return groups;
}

function renderDrawer() {
  const q = (document.getElementById("drawerSearch").value || "").trim().toLowerCase();
  const filtered = q ? sessions.filter(s => (s.title || "").toLowerCase().includes(q) || (s.cwd || "").toLowerCase().includes(q)) : sessions;
  const box = document.getElementById("drawerList");
  if (!filtered.length) {
    box.innerHTML = '<div style="text-align:center;color:var(--muted);padding:36px 12px;font-size:13.5px;">暂无对话记录</div>';
    return;
  }
  const groups = groupSessionsByTime(filtered);
  let html = "";
  let firstGroup = true;
  for (const [label, items] of Object.entries(groups)) {
    if (!items.length) continue;
    html += '<div class="drawer-group-head"><span>' + label + '</span>' +
      (firstGroup ? '<button class="drawer-more-btn" style="width:26px;height:26px;" onclick="openPlusSheet(\\'term\\')" title="远程工具"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="6" cy="8" r="2"/><line x1="11" y1="8" x2="20" y2="8"/><circle cx="6" cy="16" r="2"/><line x1="11" y1="16" x2="20" y2="16"/></svg></button>' : '') +
      '</div>';
    firstGroup = false;
    for (const s of items) {
      const act = s.sessionId === activeSessionId;
      html += '<button class="drawer-item' + (act ? " active" : "") + '" onclick="selectSession(\\'' + escHtml(s.sessionId) + '\\')"><span class="drawer-item-title">' + escHtml(s.title || "新聊天") + '</span>' +
        (act ? '<span class="drawer-item-dots">···</span>' : '') + '</button>';
    }
  }
  box.innerHTML = html;
}

function renderMessages(scrollBottom) {
  const list = activeSessionId ? (messagesBySession[activeSessionId] || []) : [];
  const welcome = document.getElementById("welcomeStage");
  const msgList = document.getElementById("msgList");

  if (list.length === 0) {
    welcome.classList.remove("hidden");
    msgList.classList.add("hidden");
    return;
  }
  welcome.classList.add("hidden");
  msgList.classList.remove("hidden");

  let html = "";
  list.forEach((m, idx) => {
    if (m.role === "user") {
      html += '<div class="msg-user-wrap"><div class="msg-user">' + escHtml(m.text) + '</div></div>';
    } else {
      const tkKey = activeSessionId + ":" + idx;
      const isOpen = Boolean(expandedThoughts[tkKey]);
      html += '<div class="msg-asst">';
      if (m.thought && m.thought.trim()) {
        html += '<div class="thought-box">' +
          '<button class="thought-toggle" onclick="toggleThought(\\'' + tkKey + '\\')"><span>✦ 深度思考</span><span>' + (isOpen ? "收起 ▴" : "展开 ▾") + '</span></button>' +
          (isOpen ? '<div class="thought-body">' + escHtml(m.thought.trim()) + '</div>' : '') + '</div>';
      }
      if (m.tools && m.tools.length) {
        html += '<div class="tool-chips">' + m.tools.map(t =>
          '<span class="tool-chip">⚙ ' + escHtml(t.title) + (t.status === "completed" ? " ✓" : "") + '</span>'
        ).join("") + '</div>';
      }
      if (m.text && m.text.trim()) {
        html += '<div class="md-body">' + renderMarkdown(m.text) + '</div>';
      } else if (running && idx === list.length - 1) {
        html += '<div class="md-body" style="color:var(--muted);">思考中...</div>';
      }
      html += '</div>';
    }
  });
  msgList.innerHTML = html;

  if (scrollBottom) {
    const sc = document.getElementById("chatScroll");
    sc.scrollTop = sc.scrollHeight;
  }
}

function toggleThought(key) {
  expandedThoughts[key] = !expandedThoughts[key];
  renderMessages(false);
}

function renderPermissions() {
  const el = document.getElementById("permBanner");
  if (!pendingPerms.length) { el.classList.add("hidden"); return; }
  el.classList.remove("hidden");
  const p = pendingPerms[0];
  const title = p.toolCall?.title || p.title || "Mac 正在请求操作批准";
  const opts = Array.isArray(p.options) && p.options.length ? p.options : [
    { optionId: "allow_once", name: "允许一次" },
    { optionId: "reject_once", name: "拒绝" }
  ];
  el.innerHTML = '<div class="perm-title">🔐 权限请求：' + escHtml(title) + '</div><div class="perm-actions"></div>';
  const act = el.querySelector(".perm-actions");
  opts.forEach(o => {
    const b = document.createElement("button");
    b.className = "mini-pill " + (String(o.kind || o.optionId).includes("reject") ? "danger" : "primary");
    b.textContent = o.name || o.optionId;
    b.onclick = () => respondPerm(p.rpcId, o.optionId);
    act.appendChild(b);
  });
}

async function respondPerm(rpcId, optionId) {
  await api("/api/permission", { method: "POST", body: JSON.stringify({ rpcId, optionId }) });
  pendingPerms = pendingPerms.filter(p => p.rpcId !== rpcId);
  renderPermissions();
}

async function refreshStatus() {
  const st = await api("/api/status");
  lastStatus = st;
  sessions = Array.isArray(st.sessions) ? st.sessions : [];
  models = Array.isArray(st.models) ? st.models : [];
  if (st.currentModelId) currentModelId = st.currentModelId;
  else if (!currentModelId && models[0]) currentModelId = models[0].modelId;
  if (st.reasoningEffort) reasoningEffort = st.reasoningEffort;
  if (st.webSearchMode) webSearchMode = st.webSearchMode;
  updateModelPill();
  pendingPerms = st.pendingPermissions || [];
  renderPermissions();
  renderDrawer();
  const acct = st.account || {};
  document.getElementById("drawerAccountName").textContent = maskEmail(acct.email || acct.displayName || st.hostName);
  const av = document.getElementById("drawerAvatar");
  if (acct.avatarDataUrl) av.innerHTML = '<img src="' + acct.avatarDataUrl + '" alt="" />';
  else av.textContent = (acct.displayName || "S").slice(0, 1).toUpperCase();
}

async function selectSession(sid) {
  activeSessionId = sid;
  toggleDrawer(false);
  renderDrawer();
  const sess = sessions.find(s => s.sessionId === sid);
  try {
    const res = await api("/api/sessions/" + encodeURIComponent(sid) + "/messages?cwd=" + encodeURIComponent(sess?.cwd || ""));
    if (res.ok && Array.isArray(res.messages)) messagesBySession[sid] = res.messages;
  } catch {}
  renderMessages(true);
}

function startFreshChat() {
  activeSessionId = "";
  toggleDrawer(false);
  renderDrawer();
  renderMessages(false);
  document.getElementById("promptInput").focus();
}

async function sendPrompt() {
  const ta = document.getElementById("promptInput");
  const text = ta.value.trim();
  const atts = pendingAttachments.slice();
  if (!text && !atts.length) return;
  ta.value = "";
  ta.style.height = "auto";
  pendingAttachments = [];
  renderAttachments();

  running = true;
  updateOmActionButton();
  try {
    const displayText = text || ("发送了 " + atts.length + " 个附件");
    if (!activeSessionId) {
      const created = await api("/api/sessions/new", {
        method: "POST",
        body: JSON.stringify({ title: displayText.slice(0, 44) })
      });
      activeSessionId = created.sessionId || "";
      if (activeSessionId && !sessions.some(s => s.sessionId === activeSessionId)) {
        sessions.unshift({ sessionId: activeSessionId, title: displayText.slice(0, 44), updatedAt: new Date().toISOString() });
        renderDrawer();
      }
    }
    if (!messagesBySession[activeSessionId]) messagesBySession[activeSessionId] = [];
    messagesBySession[activeSessionId].push({ role: "user", text: displayText, timestamp: Date.now() });
    renderMessages(true);

    const res = await api("/api/prompt", {
      method: "POST",
      body: JSON.stringify({
        sessionId: activeSessionId,
        text: text || "请查看我上传的附件并帮我处理。",
        displayText,
        attachments: atts.map(a => a.path),
        modelId: currentModelId,
        reasoningEffort,
        webSearchMode
      })
    });
    if (res.error) {
      messagesBySession[activeSessionId].push({ role: "assistant", text: "错误: " + res.error, thought: "", tools: [] });
      renderMessages(true);
    }
  } finally {
    running = false;
    updateOmActionButton();
  }
}

async function cancelTurn() {
  if (!activeSessionId) return;
  await api("/api/cancel", { method: "POST", body: JSON.stringify({ sessionId: activeSessionId }) });
  running = false;
  updateOmActionButton();
}

function disconnectDevice() {
  localStorage.removeItem(TOKEN_KEY); token = "";
  closePlusSheet();
  showPairOverlay("已断开连接");
}

function bootAuthed() {
  hidePairOverlay();
  connectEvents();
  refreshStatus();
  renderMessages(false);
  updateOmActionButton();
}

(function init() {
  const params = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams((window.location.hash || "").replace(/^#/, ""));
  const hashToken = hashParams.get("token");
  if (hashToken) {
    token = hashToken;
    localStorage.setItem(TOKEN_KEY, token);
    history.replaceState({}, "", "/");
    bootAuthed();
    return;
  }
  const pairCode = params.get("code");
  if (pairCode) {
    document.getElementById("pinInput").value = pairCode;
    submitPair(pairCode);
    return;
  }
  if (token) bootAuthed();
  else showPairOverlay("");
})();
</script>
</body>
</html>`;
}

module.exports = {
  buildPwaManifest,
  PWA_ICON_SVG,
  buildRemotePwaHtml,
};
