import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bug,
  Camera,
  Code2,
  Download,
  ExternalLink,
  Globe,
  Mic,
  Monitor,
  MoreHorizontal,
  RotateCw,
  Send,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  X,
} from "lucide-react";
import type { BrowserAiActivity, BrowserLogEntry, BrowserPickedElement, BrowserSettingsConfig } from "../types";
import { useI18n } from "../i18n";

interface ElectronWebviewElement extends HTMLElement {
  src: string;
  partition: string;
  getWebContentsId: () => number;
  getURL: () => string;
  getTitle: () => string;
  loadURL: (url: string) => Promise<void>;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  stop: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  isLoading: () => boolean;
}

type ViewportPreset = "desktop" | "tablet" | "mobile";

/**
 * Pixel-accurate Codex Visual Annotate / Inspect icon (Images 2 & 3).
 */
const CodexAnnotateIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3 6.2V4.8C3 3.8 3.8 3 4.8 3H6.2" />
    <path d="M11.8 3H13.2C14.2 3 15 3.8 15 4.8V6.2" />
    <path d="M6.2 15H4.8C3.8 15 3 14.2 3 13.2V11.8" />
    <path d="M9.6 9.3L15.1 11.4L12.6 12.4L11.6 14.9L9.6 9.3Z" />
  </svg>
);

function normalizeAddress(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s) || /^about:/i.test(s) || /^file:\/\//i.test(s)) {
    return s;
  }
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/.*)?$/i.test(s)) {
    return `http://${s}`;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(s)) {
    return `http://${s}`;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(s)) {
    return `https://${s}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(s)}`;
}

function compactDisplayUrl(url: string): string {
  if (!url) return "";
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function shortHostTitle(url: string): string {
  try {
    const u = new URL(url);
    return u.host || url;
  } catch {
    return url.replace(/^https?:\/\//i, "").slice(0, 28) || "浏览器";
  }
}

function formatActionLabel(action?: string): string {
  switch (action) {
    case "open":
      return "打开网页";
    case "snapshot":
      return "读取页面结构";
    case "click":
      return "点击元素";
    case "type":
      return "输入内容";
    case "scroll":
      return "滚动页面";
    case "press_key":
      return "发送按键";
    case "screenshot":
      return "截取画面";
    case "get_logs":
      return "检查报错日志";
    case "eval":
      return "检测页面状态";
    default:
      return "操作浏览器";
  }
}

interface BuiltInBrowserPaneProps {
  tabId: string;
  url?: string;
  isActive?: boolean;
  voiceLang?: string;
  browserSettings?: BrowserSettingsConfig;
  onUpdateTab: (patch: { title?: string; url?: string; favicon?: string }) => void;
  onAttachScreenshot?: (filePath: string, url: string) => void;
  onSendContextToChat?: (payload: { quoteText: string; comment?: string }) => void;
  onShowToast?: (msg: string) => void;
}

const QUICK_LAUNCH_TARGETS = [
  { label: "localhost:3000", url: "http://localhost:3000" },
  { label: "localhost:5173", url: "http://localhost:5173" },
  { label: "localhost:8080", url: "http://localhost:8080" },
  { label: "GitHub", url: "https://github.com" },
];

export const BuiltInBrowserPane: React.FC<BuiltInBrowserPaneProps> = ({
  url,
  isActive = true,
  voiceLang = "zh-CN",
  browserSettings,
  onUpdateTab,
  onAttachScreenshot,
  onSendContextToChat,
  onShowToast,
}) => {
  const { t } = useI18n();
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const wcIdRef = useRef<number | null>(null);
  const initialSrcRef = useRef<string>(url ? normalizeAddress(url) : "");
  const lastExternalUrlRef = useRef<string>(url || "");
  const hintTimerRef = useRef<number | null>(null);
  const recogRef = useRef<any>(null);

  const [currentUrl, setCurrentUrl] = useState<string>(url ? normalizeAddress(url) : "");
  const [addressDraft, setAddressDraft] = useState<string>(url ? normalizeAddress(url) : "");
  const [addressFocused, setAddressFocused] = useState(false);
  const [pageTitle, setPageTitle] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewport, setViewport] = useState<ViewportPreset>("desktop");

  // Codex Visual Annotate Mode (Images 2, 3, 4, 5)
  const [annotateMode, setAnnotateMode] = useState(false);
  const [annotateHintVisible, setAnnotateHintVisible] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<BrowserPickedElement | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [includeCroppedShot, setIncludeCroppedShot] = useState(
    browserSettings?.annotationScreenshot !== "drag_only" &&
      browserSettings?.annotationScreenshot !== "never"
  );
  const [voiceActive, setVoiceActive] = useState(false);

  useEffect(() => {
    const mode = browserSettings?.annotationScreenshot;
    if (mode === "never") {
      setIncludeCroppedShot(false);
    } else if (mode === "drag_only") {
      setIncludeCroppedShot(pendingSelection ? pendingSelection.mode === "region" : false);
    } else if (mode === "always") {
      setIncludeCroppedShot(true);
    }
  }, [browserSettings?.annotationScreenshot, pendingSelection]);

  const [capturing, setCapturing] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [logs, setLogs] = useState<BrowserLogEntry[]>([]);
  const [errorCount, setErrorCount] = useState(0);
  const [warnCount, setWarnCount] = useState(0);
  const [aiActivity, setAiActivity] = useState<BrowserAiActivity>({ active: false });

  const hasMountedPage = Boolean(currentUrl);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        if (pendingSelection) {
          setPendingSelection(null);
          setCommentDraft("");
          setAnnotateMode(false);
          window.stark.browserCancelPick(wcIdRef.current || undefined).catch(() => {});
        }
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pendingSelection]);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
      if (wcIdRef.current) {
        window.stark.browserCancelPick(wcIdRef.current).catch(() => {});
      }
    };
  }, []);

  // Sync external URL changes (e.g. AI calling browser_open or clicking a site preview)
  useEffect(() => {
    const incoming = (url || "").trim();
    if (!incoming || incoming === lastExternalUrlRef.current) return;
    lastExternalUrlRef.current = incoming;
    const normalized = normalizeAddress(incoming);
    if (!initialSrcRef.current) {
      initialSrcRef.current = normalized;
    }
    setCurrentUrl(normalized);
    setAddressDraft(normalized);
    setLoadError(null);
    const el = webviewRef.current;
    if (el && wcIdRef.current) {
      try {
        if (el.getURL() !== normalized) {
          el.loadURL(normalized).catch(() => {});
        }
      } catch {
        // ignore until dom-ready
      }
    }
  }, [url]);

  // Keep active webContentsId registered when user switches between tabs/threads
  useEffect(() => {
    if (isActive && wcIdRef.current) {
      window.stark.browserRegisterActive(wcIdRef.current).catch(() => {});
    }
  }, [isActive]);

  // Listen to live AI browser activity & log count updates from Electron main process
  useEffect(() => {
    const u1 = window.stark.onBrowserAiActivity((payload) => {
      setAiActivity(payload || { active: false });
    });
    const u2 = window.stark.onBrowserLogsUpdated((payload) => {
      if (!payload) return;
      if (wcIdRef.current && payload.webContentsId !== wcIdRef.current) return;
      setErrorCount(payload.errorCount || 0);
      setWarnCount(payload.warnCount || 0);
    });
    return () => {
      u1();
      u2();
    };
  }, []);

  const refreshLogs = useCallback(async () => {
    const res = await window.stark.browserGetLogs(wcIdRef.current || undefined);
    if (res?.ok) {
      setLogs(res.logs || []);
      setErrorCount(res.errorCount || 0);
      setWarnCount(res.warnCount || 0);
    }
    return res;
  }, []);

  // Attach native Electron <webview> lifecycle listeners
  useEffect(() => {
    const el = webviewRef.current;
    if (!el || !hasMountedPage) return;

    const syncNavState = () => {
      try {
        setCanBack(el.canGoBack());
        setCanForward(el.canGoForward());
      } catch {
        // webview not ready yet
      }
    };

    const onDomReady = () => {
      try {
        const id = el.getWebContentsId();
        wcIdRef.current = id;
        if (isActive) {
          window.stark.browserRegisterActive(id).catch(() => {});
        }
        syncNavState();
        refreshLogs().catch(() => {});
      } catch {
        // ignore
      }
    };

    const onStartLoading = () => {
      setLoading(true);
      setLoadError(null);
      setPendingSelection(null);
      setAnnotateMode(false);
    };

    const onStopLoading = () => {
      setLoading(false);
      syncNavState();
      try {
        const liveUrl = el.getURL();
        const liveTitle = el.getTitle();
        if (liveUrl) {
          setCurrentUrl(liveUrl);
          setAddressDraft(liveUrl);
          lastExternalUrlRef.current = liveUrl;
        }
        if (liveTitle) {
          setPageTitle(liveTitle);
          onUpdateTab({ title: liveTitle.slice(0, 26), url: liveUrl || currentUrl });
        } else if (liveUrl) {
          onUpdateTab({ title: shortHostTitle(liveUrl), url: liveUrl });
        }
      } catch {
        // ignore
      }
    };

    const onNavigate = (evt: any) => {
      const nextUrl = evt?.url;
      if (nextUrl) {
        setCurrentUrl(nextUrl);
        setAddressDraft(nextUrl);
        lastExternalUrlRef.current = nextUrl;
      }
      syncNavState();
    };

    const onTitleUpdated = (evt: any) => {
      const nextTitle = String(evt?.title || "").trim();
      if (nextTitle) {
        setPageTitle(nextTitle);
        onUpdateTab({ title: nextTitle.slice(0, 26) });
      }
    };

    const onFaviconUpdated = (evt: any) => {
      const fav = Array.isArray(evt?.favicons) && evt.favicons[0] ? String(evt.favicons[0]) : "";
      if (fav) {
        onUpdateTab({ favicon: fav });
      }
    };

    const onFailLoad = (evt: any) => {
      if (evt?.errorCode === -3 || !evt?.isMainFrame) return;
      setLoading(false);
      setLoadError(`${evt?.errorDescription || "页面加载失败"} (${evt?.errorCode ?? ""})`);
    };

    el.addEventListener("dom-ready", onDomReady);
    el.addEventListener("did-start-loading", onStartLoading);
    el.addEventListener("did-stop-loading", onStopLoading);
    el.addEventListener("did-navigate", onNavigate);
    el.addEventListener("did-navigate-in-page", onNavigate);
    el.addEventListener("page-title-updated", onTitleUpdated);
    el.addEventListener("page-favicon-updated", onFaviconUpdated);
    el.addEventListener("did-fail-load", onFailLoad);

    return () => {
      el.removeEventListener("dom-ready", onDomReady);
      el.removeEventListener("did-start-loading", onStartLoading);
      el.removeEventListener("did-stop-loading", onStopLoading);
      el.removeEventListener("did-navigate", onNavigate);
      el.removeEventListener("did-navigate-in-page", onNavigate);
      el.removeEventListener("page-title-updated", onTitleUpdated);
      el.removeEventListener("page-favicon-updated", onFaviconUpdated);
      el.removeEventListener("did-fail-load", onFailLoad);
    };
  }, [hasMountedPage, isActive, refreshLogs]);

  const navigateTo = (raw: string) => {
    const normalized = normalizeAddress(raw);
    if (!normalized) return;
    setLoadError(null);
    setAddressDraft(normalized);
    setPendingSelection(null);
    setAnnotateMode(false);
    lastExternalUrlRef.current = normalized;

    if (!hasMountedPage) {
      initialSrcRef.current = normalized;
      setCurrentUrl(normalized);
      onUpdateTab({ title: shortHostTitle(normalized), url: normalized, favicon: undefined });
      return;
    }

    setCurrentUrl(normalized);
    onUpdateTab({ title: shortHostTitle(normalized), url: normalized, favicon: undefined });
    const el = webviewRef.current;
    if (el) {
      try {
        el.loadURL(normalized).catch(() => {});
      } catch {
        el.setAttribute("src", normalized);
      }
    }
  };

  const handleCaptureScreenshot = async () => {
    if (!hasMountedPage || capturing) return;
    setCapturing(true);
    try {
      const res = await window.stark.browserCaptureScreenshot(wcIdRef.current || undefined);
      if (res?.ok && res.path) {
        onAttachScreenshot?.(res.path, res.url || currentUrl);
        onShowToast?.(t("已将浏览器截图附加到对话框"));
      } else {
        onShowToast?.(res?.error || t("截图失败，请等待页面加载完成"));
      }
    } catch (err: any) {
      onShowToast?.(err?.message || t("截图失败"));
    } finally {
      setCapturing(false);
    }
  };

  const handleToggleLogs = async () => {
    if (!logsOpen) {
      await refreshLogs();
      setLogsOpen(true);
    } else {
      setLogsOpen(false);
    }
  };

  const handleSendLogsToChat = async () => {
    const res = await refreshLogs();
    const list = res?.logs || logs;
    if (!list.length) {
      onShowToast?.(t("当前页面暂无 Console 或网络报错"));
      return;
    }
    const summaryLines = list.slice(-25).map((item) => {
      const tag = `[${item.source.toUpperCase()}:${item.level.toUpperCase()}]`;
      return `${tag} ${item.text}`;
    });
    const quoteText = `内置浏览器报错日志 (${currentUrl || res?.url || ""})\n${summaryLines.join("\n")}`;
    onSendContextToChat?.({
      quoteText,
      comment: "排查浏览器报错",
    });
    setLogsOpen(false);
    onShowToast?.(t("已将浏览器报错发送到对话框"));
  };

  // Start / stop Codex visual annotator (Images 2, 3, 4, 5)
  const handleToggleAnnotator = async () => {
    if (!hasMountedPage) return;
    if (annotateMode || pendingSelection) {
      setAnnotateMode(false);
      setAnnotateHintVisible(false);
      setPendingSelection(null);
      setCommentDraft("");
      await window.stark.browserCancelPick(wcIdRef.current || undefined).catch(() => {});
      return;
    }

    setAnnotateMode(true);
    setAnnotateHintVisible(true);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setAnnotateHintVisible(false), 3800);

    try {
      const picked = await window.stark.browserPickElement(wcIdRef.current || undefined);
      setAnnotateHintVisible(false);
      if (!picked || picked.cancelled || !picked.ok) {
        setAnnotateMode(false);
        return;
      }
      // Show Codex floating comment capsule right over the selected element/region (Image 5)
      if (browserSettings?.annotationScreenshot === "drag_only") {
        setIncludeCroppedShot(picked.mode === "region");
      } else if (browserSettings?.annotationScreenshot === "never") {
        setIncludeCroppedShot(false);
      } else {
        setIncludeCroppedShot(true);
      }
      setPendingSelection(picked);
      setCommentDraft("");
    } catch {
      setAnnotateMode(false);
      setAnnotateHintVisible(false);
    }
  };

  const handleCancelPendingAnnotation = async () => {
    setPendingSelection(null);
    setCommentDraft("");
    setAnnotateMode(false);
    await window.stark.browserCancelPick(wcIdRef.current || undefined).catch(() => {});
  };

  const handleSubmitAnnotation = async () => {
    if (!pendingSelection) return;
    const sel = pendingSelection;
    const comment = commentDraft.trim();

    // Optionally attach cropped PNG of the annotated element / dragged region
    if (includeCroppedShot && sel.rect && sel.rect.width > 12 && sel.rect.height > 12) {
      const pad = 10;
      const cropRect = {
        x: Math.max(0, sel.rect.x - pad),
        y: Math.max(0, sel.rect.y - pad),
        width: sel.rect.width + pad * 2,
        height: sel.rect.height + pad * 2,
      };
      try {
        const shot = await window.stark.browserCaptureScreenshot(wcIdRef.current || undefined, cropRect);
        if (shot?.ok && shot.path) {
          onAttachScreenshot?.(shot.path, sel.url || currentUrl);
        }
      } catch {
        // ignore screenshot fallback
      }
    }

    const lines = [
      sel.mode === "region"
        ? `[浏览器区域批注] ${sel.url || currentUrl}`
        : `[浏览器元素批注] ${sel.url || currentUrl}`,
      sel.selector ? `Selector: ${sel.selector}` : "",
      sel.rect
        ? `Rect: ${sel.rect.width}x${sel.rect.height} (${sel.rect.x}, ${sel.rect.y})`
        : "",
      sel.colorHex ? `Color: ${sel.colorHex}` : "",
      sel.fontSummary ? `Font: ${sel.fontSummary}` : "",
      sel.text ? `Text: ${sel.text}` : "",
      sel.htmlSnippet ? `HTML: ${sel.htmlSnippet}` : "",
    ].filter(Boolean);

    const shortPillTitle =
      comment ||
      (sel.mode === "region"
        ? `区域批注 (${sel.rect?.width || 0}×${sel.rect?.height || 0})`
        : `${sel.tag || "element"} · ${sel.text?.slice(0, 24) || sel.selector || ""}`);

    onSendContextToChat?.({
      quoteText: lines.join("\n"),
      comment: shortPillTitle,
    });

    setPendingSelection(null);
    setCommentDraft("");
    setAnnotateMode(false);
    await window.stark.browserCancelPick(wcIdRef.current || undefined).catch(() => {});
    onShowToast?.(t("已添加页面批注到对话框"));
  };

  const toggleVoiceForComment = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    if (voiceActive) {
      try {
        recogRef.current?.stop();
      } catch {
        // ignore
      }
      setVoiceActive(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = voiceLang;
      rec.interimResults = false;
      rec.onresult = (ev: any) => {
        const txt = ev.results?.[0]?.[0]?.transcript || "";
        if (txt) setCommentDraft((prev) => (prev ? `${prev} ${txt}` : txt));
      };
      rec.onend = () => setVoiceActive(false);
      rec.start();
      recogRef.current = rec;
      setVoiceActive(true);
    } catch {
      setVoiceActive(false);
    }
  };

  const handleToggleDevTools = async () => {
    if (!hasMountedPage) return;
    await window.stark.browserToggleDevTools(wcIdRef.current || undefined).catch(() => {});
  };

  // Compute safe position for floating Comment Capsule inside .browser-stage (Image 5)
  const capsuleStyle: React.CSSProperties | undefined = (() => {
    if (!pendingSelection) return undefined;
    const stageW = stageRef.current?.clientWidth || 520;
    const stageH = stageRef.current?.clientHeight || 600;
    const ax = pendingSelection.anchor?.x ?? (pendingSelection.rect?.x || 120) + 40;
    const ay = pendingSelection.anchor?.y ?? (pendingSelection.rect?.y || 140);
    const capsuleW = Math.min(340, stageW - 24);
    const left = Math.max(12, Math.min(stageW - capsuleW - 12, ax + 12));
    const top = Math.max(12, Math.min(stageH - 64, ay - 20));
    return { left, top, width: capsuleW };
  })();

  const totalBadge = errorCount + warnCount;

  return (
    <div className="browser-pane">
      {/* Single Ultra-Clean Codex Browser Toolbar (Images 2, 3, 4, 5) */}
      <div className="browser-toolbar codex-browser-bar">
        {/* Left Navigation Pill: ← → | ↻ */}
        <div className="browser-nav-pill">
          <button
            type="button"
            className="browser-pill-icon-btn"
            disabled={!hasMountedPage || !canBack}
            onClick={() => webviewRef.current?.goBack()}
            title={t("后退")}
          >
            <ArrowLeft size={14.5} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className="browser-pill-icon-btn"
            disabled={!hasMountedPage || !canForward}
            onClick={() => webviewRef.current?.goForward()}
            title={t("前进")}
          >
            <ArrowRight size={14.5} strokeWidth={1.7} />
          </button>
          <span className="browser-pill-divider" aria-hidden="true" />
          <button
            type="button"
            className="browser-pill-icon-btn"
            disabled={!hasMountedPage}
            onClick={() => {
              if (loading) webviewRef.current?.stop();
              else webviewRef.current?.reload();
            }}
            title={loading ? t("停止加载") : t("刷新")}
          >
            {loading ? <X size={14} strokeWidth={1.8} /> : <RotateCw size={13.5} strokeWidth={1.75} />}
          </button>
        </div>

        {/* Codex Visual Annotate / Element & Region Picker Circle Button (Images 2 & 3) */}
        <div
          className="browser-annotate-wrap"
          onMouseEnter={() => {
            if (hasMountedPage) setAnnotateHintVisible(true);
          }}
          onMouseLeave={() => {
            if (!annotateMode) setAnnotateHintVisible(false);
            else {
              if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
              hintTimerRef.current = window.setTimeout(() => setAnnotateHintVisible(false), 1200);
            }
          }}
        >
          <button
            type="button"
            className={`browser-annotate-btn ${annotateMode || pendingSelection ? "active" : ""}`}
            disabled={!hasMountedPage}
            onClick={handleToggleAnnotator}
            aria-label={t("页面可视化批注与元素选取")}
          >
            <CodexAnnotateIcon size={16.5} />
          </button>

          {annotateHintVisible && hasMountedPage && (
            <div className="browser-annotate-tooltip">
              <div>{t("点击任意位置即可添加批注，也可拖动选取区域。")}</div>
              <div className="browser-annotate-tooltip-line2">
                {t("按住")} <kbd>{t("空格键")}</kbd> {t("时可暂时操作网页。")}
              </div>
            </div>
          )}
        </div>

        {/* Center Clean Pill Address Bar (Images 4 & 5) */}
        <form
          className={`browser-address-form codex-address-pill ${addressFocused ? "focused" : ""}`}
          onSubmit={(e) => {
            e.preventDefault();
            navigateTo(addressDraft);
            (document.activeElement as HTMLElement | null)?.blur?.();
          }}
        >
          <input
            className={`browser-address-input ${!addressFocused && currentUrl ? "centered" : ""}`}
            value={
              addressFocused
                ? addressDraft
                : browserSettings?.showFullUrl
                  ? currentUrl
                  : compactDisplayUrl(currentUrl)
            }
            placeholder={t("输入网址或搜索词...")}
            onChange={(e) => setAddressDraft(e.target.value)}
            onFocus={(e) => {
              setAddressFocused(true);
              setAddressDraft(currentUrl || addressDraft);
              const el = e.currentTarget;
              window.setTimeout(() => el.select(), 0);
            }}
            onBlur={() => setAddressFocused(false)}
            spellCheck={false}
          />
        </form>

        {/* Right Utility Pill Pair + More Circle Button (Images 4 & 5) */}
        <div className="browser-right-tools" ref={moreMenuRef} style={{ position: "relative" }}>
          <div className="browser-util-pill">
            <button
              type="button"
              className={`browser-pill-icon-btn ${logsOpen ? "active" : ""} ${errorCount > 0 ? "has-err" : ""}`}
              disabled={!hasMountedPage}
              onClick={handleToggleLogs}
              title={t("查看或将 Console 与 HTTP 报错发给 S.T.A.R.K.")}
            >
              <Bug size={14} strokeWidth={1.7} />
              {totalBadge > 0 && (
                <span className={`browser-mini-dot-badge ${errorCount > 0 ? "err" : "warn"}`}>
                  {totalBadge > 99 ? "99+" : totalBadge}
                </span>
              )}
            </button>
            <button
              type="button"
              className="browser-pill-icon-btn"
              disabled={!hasMountedPage || capturing}
              onClick={handleCaptureScreenshot}
              title={t("截取当前网页画面并作为图片附件发给 S.T.A.R.K.")}
            >
              <Download size={14} strokeWidth={1.75} />
            </button>
          </div>

          <button
            type="button"
            className={`browser-more-btn ${moreOpen ? "active" : ""}`}
            onClick={() => setMoreOpen((v) => !v)}
            title={t("更多浏览器选项")}
          >
            <MoreHorizontal size={15} strokeWidth={1.8} />
          </button>

          {moreOpen && (
            <div className="browser-more-popover">
              <div className="browser-more-section-label">{t("视口尺寸")}</div>
              <div className="browser-more-vp-row">
                <button
                  type="button"
                  className={`browser-more-vp-chip ${viewport === "desktop" ? "active" : ""}`}
                  onClick={() => setViewport("desktop")}
                >
                  <Monitor size={13} />
                  <span>{t("桌面")}</span>
                </button>
                <button
                  type="button"
                  className={`browser-more-vp-chip ${viewport === "tablet" ? "active" : ""}`}
                  onClick={() => setViewport("tablet")}
                >
                  <Tablet size={13} />
                  <span>{t("平板")}</span>
                </button>
                <button
                  type="button"
                  className={`browser-more-vp-chip ${viewport === "mobile" ? "active" : ""}`}
                  onClick={() => setViewport("mobile")}
                >
                  <Smartphone size={13} />
                  <span>{t("手机")}</span>
                </button>
              </div>

              <div className="menu-divider" />

              <button
                type="button"
                className="menu-item"
                disabled={!hasMountedPage}
                onClick={() => {
                  setMoreOpen(false);
                  handleCaptureScreenshot();
                }}
              >
                <span className="menu-item-left">
                  <Camera size={14.5} />
                  <span>{t("截图发给 S.T.A.R.K.")}</span>
                </span>
              </button>

              <button
                type="button"
                className="menu-item"
                disabled={!hasMountedPage}
                onClick={() => {
                  setMoreOpen(false);
                  handleToggleLogs();
                }}
              >
                <span className="menu-item-left">
                  <Bug size={14.5} />
                  <span>{t("查看报错日志")}</span>
                </span>
                {totalBadge > 0 && (
                  <span className={`browser-log-badge ${errorCount > 0 ? "err" : "warn"}`}>
                    {totalBadge}
                  </span>
                )}
              </button>

              <button
                type="button"
                className="menu-item"
                disabled={!hasMountedPage}
                onClick={() => {
                  setMoreOpen(false);
                  handleToggleDevTools();
                }}
              >
                <span className="menu-item-left">
                  <Code2 size={14.5} />
                  <span>{t("开发者工具 (DevTools)")}</span>
                </span>
              </button>

              <button
                type="button"
                className="menu-item"
                disabled={!currentUrl}
                onClick={() => {
                  setMoreOpen(false);
                  if (currentUrl) window.stark.openExternal(currentUrl);
                }}
              >
                <span className="menu-item-left">
                  <ExternalLink size={14.5} />
                  <span>{t("在系统浏览器中打开")}</span>
                </span>
              </button>

              <div className="menu-divider" />
              <div className="browser-more-mcp-foot">
                <Sparkles size={12} style={{ color: "#1d64c8" }} />
                <span>{t("人机协同 MCP 已就绪")}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Loading progress hairline */}
      <div className={`browser-progress-track ${loading ? "loading" : ""}`}>
        <div className="browser-progress-bar" />
      </div>

      {/* Optional Console / Network Logs Drawer */}
      {logsOpen && (
        <div className="browser-logs-drawer">
          <div className="browser-logs-head">
            <span className="browser-logs-title">
              {t("捕获日志")} ({errorCount} {t("错误")} · {warnCount} {t("警告")})
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                className="browser-logs-btn primary"
                disabled={logs.length === 0}
                onClick={handleSendLogsToChat}
              >
                <Send size={11.5} />
                <span>{t("发给 S.T.A.R.K.")}</span>
              </button>
              <button
                type="button"
                className="browser-logs-btn"
                disabled={logs.length === 0}
                onClick={async () => {
                  await window.stark.browserClearLogs(wcIdRef.current || undefined);
                  setLogs([]);
                  setErrorCount(0);
                  setWarnCount(0);
                }}
                title={t("清空日志")}
              >
                <Trash2 size={11.5} />
              </button>
              <button
                type="button"
                className="browser-logs-btn"
                onClick={() => setLogsOpen(false)}
                title={t("关闭")}
              >
                <X size={12} />
              </button>
            </div>
          </div>
          <div className="browser-logs-body">
            {logs.length === 0 ? (
              <div className="browser-logs-empty">
                {t("当前页面运行正常，暂未捕获到 Console 错误或 HTTP >= 400 请求。")}
              </div>
            ) : (
              logs.slice(-40).reverse().map((item) => (
                <div key={item.id} className={`browser-log-row ${item.level}`}>
                  <span className="browser-log-src">{item.source}</span>
                  <span className="browser-log-msg">{item.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Main Browser Viewport Stage */}
      <div ref={stageRef} className={`browser-stage viewport-${viewport}`}>
        {/* Floating Live AI Activity Pill (only visible while AI operates browser) */}
        {aiActivity.active && (
          <div className="browser-ai-floating-banner">
            <span className="browser-ai-live-dot" />
            <span>
              S.T.A.R.K. {t(formatActionLabel(aiActivity.action))}
              {aiActivity.detail ? ` · ${aiActivity.detail.slice(0, 26)}` : ""}
            </span>
          </div>
        )}

        {!hasMountedPage ? (
          <div className="browser-empty-home">
            <div className="browser-empty-icon">
              <Globe size={26} strokeWidth={1.6} />
            </div>
            <div className="browser-empty-title">S.T.A.R.K. {t("内置浏览器")}</div>
            <div className="browser-empty-sub">
              {t("独立 Chromium 内核，支持任意网页、持久化登录态与 S.T.A.R.K. 实时协同操作")}
            </div>
            <div className="browser-quick-chips">
              {QUICK_LAUNCH_TARGETS.map((item) => (
                <button
                  key={item.url}
                  type="button"
                  className="browser-quick-chip"
                  onClick={() => navigateTo(item.url)}
                >
                  <Globe size={12.5} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className={`browser-frame-shell viewport-${viewport}`}>
            {loadError && (
              <div className="browser-error-banner">
                <span>{loadError}</span>
                <button
                  type="button"
                  className="browser-logs-btn"
                  onClick={() => {
                    setLoadError(null);
                    webviewRef.current?.reload();
                  }}
                >
                  {t("重试")}
                </button>
              </div>
            )}
            {React.createElement("webview", {
              ref: webviewRef,
              src: initialSrcRef.current || currentUrl,
              partition: "persist:stark-browser",
              allowpopups: "true",
              className: "browser-webview-el",
            })}
            {pageTitle && <span className="sr-only">{pageTitle}</span>}
          </div>
        )}

        {/* Exact Image 5 Floating Comment Capsule over selected element/region */}
        {pendingSelection && (
          <>
            <div
              className="browser-comment-backdrop"
              onMouseDown={handleCancelPendingAnnotation}
            />
            <div className="browser-comment-capsule" style={capsuleStyle}>
              <button
                type="button"
                className={`browser-capsule-opt-btn ${includeCroppedShot ? "active" : ""}`}
                onClick={() => setIncludeCroppedShot((v) => !v)}
                title={
                  includeCroppedShot
                    ? t("已开启：发送批注时自动附带选区截图")
                    : t("已关闭：仅发送选择器与样式元数据")
                }
              >
                <SlidersHorizontal size={14.5} strokeWidth={1.75} />
              </button>

              <input
                autoFocus
                className="browser-capsule-input"
                placeholder={t("添加评论...")}
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmitAnnotation();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    handleCancelPendingAnnotation();
                  }
                }}
              />

              <button
                type="button"
                className={`browser-capsule-mic-btn ${voiceActive ? "active" : ""}`}
                onClick={toggleVoiceForComment}
                title={t("语音输入")}
              >
                <Mic size={14.5} strokeWidth={1.75} />
              </button>

              <button
                type="button"
                className={`browser-capsule-send-btn ${commentDraft.trim() ? "ready" : ""}`}
                onClick={handleSubmitAnnotation}
                title={t("添加到对话")}
              >
                <ArrowUp size={15} strokeWidth={2.2} />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
