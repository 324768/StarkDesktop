import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import type {
  DesktopState,
  FreefallEngineStatus,
  FreediveDockIconsPayload,
  SkydiveConfig,
} from "../types";
import { formatMacOsDockIconPng, readBrowserFileAsDataUrl } from "./DockIconSection";
import { SkydiveLaunchIcon } from "./SkydiveIcon";
import { useI18n } from "../i18n";

interface SkydiveSettingsSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onShowToast?: (msg: string) => void;
}

const DEFAULT_SKYDIVE: SkydiveConfig = {
  hotkey: "none",
  modelSpeed: "default",
  mouseSpeed: "default",
  customInstructions: "",
  typeWhileWorking: "automatic",
  autoUpdate: true,
};

export const SkydiveSettingsSection: React.FC<SkydiveSettingsSectionProps> = ({
  desktopState,
  onUpdateState,
  onShowToast,
}) => {
  const { t } = useI18n();
  const cfg = useMemo<SkydiveConfig>(
    () => ({ ...DEFAULT_SKYDIVE, ...(desktopState.skydive || {}) }),
    [desktopState.skydive]
  );

  const [openMenu, setOpenMenu] = useState<string>("none");
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState("");
  const [engine, setEngine] = useState<FreefallEngineStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const windows = engine?.platform === "win32";
  const statusRequest = useRef(0);
  const openingRef = useRef(false);
  const [opening, setOpening] = useState(false);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progressText, setProgressText] = useState<string>("");
  const [clearing, setClearing] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [dockPayload, setDockPayload] = useState<FreediveDockIconsPayload | null>(null);
  const [dockBusy, setDockBusy] = useState(false);
  const [dockDragOver, setDockDragOver] = useState(false);
  const [dockError, setDockError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const loadDockIcons = useCallback(async () => {
    try {
      const res = await window.stark.listFreediveDockIcons?.();
      if (res) setDockPayload(res);
    } catch {}
  }, []);

  const refreshStatus = useCallback(async () => {
    const request = ++statusRequest.current;
    setStatusError(false);
    const res = await window.stark.skydiveStatus().catch(() => null);
    if (request !== statusRequest.current) return;
    setStatusError(!res?.engine);
    if (res) {
      setEngine(res.engine || null);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
    const u1 = window.stark.onSkydiveStatus?.((payload) => {
      if (payload?.engine) {
        ++statusRequest.current;
        setStatusError(false);
        setEngine(payload.engine);
      }
    });
    const u2 = window.stark.onSkydiveUpdateProgress?.((prog) => {
      if (prog?.message) setProgressText(prog.message);
      if (prog?.stage === "checking" || prog?.stage === "downloading" || prog?.stage === "verifying" || prog?.stage === "mounting" || prog?.stage === "installing") {
        setInstalling(true);
      } else if (prog?.stage === "done" || prog?.stage === "error") {
        setInstalling(false);
        refreshStatus();
      }
    });
    return () => {
      ++statusRequest.current;
      u1?.();
      u2?.();
    };
  }, [refreshStatus]);

  useEffect(() => {
    if (engine?.platform === "darwin") loadDockIcons();
  }, [engine?.platform, loadDockIcons]);

  useEffect(() => {
    if (openMenu === "none") return;
    const onDown = (e: MouseEvent) => {
      const menu = rootRef.current?.querySelector('[data-freedive-menu="open"]');
      if (!menu?.contains(e.target as Node)) setOpenMenu("none");
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || e.keyCode === 229) return;
      rootRef.current?.querySelector<HTMLButtonElement>('[data-freedive-menu="open"] > button')?.focus();
      setOpenMenu("none");
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  const updateSkydive = useCallback(
    async (patch: Partial<SkydiveConfig>) => {
      if (savingRef.current) return false;
      savingRef.current = true;
      setSaving(true);
      const next: SkydiveConfig = { ...cfg, ...patch };
      try {
        // Do not persist a hotkey the OS refused to register.
        const result = await window.stark.skydiveSyncConfig(next).catch(() => null);
        if (!result?.ok) {
          onShowToast?.(result?.error || (patch.hotkey
            ? t("无法注册快捷键，请换用其他组合。")
            : t("无法同步 Freedive 设置，请重试。")));
          return false;
        }
        await onUpdateState({ skydive: next });
        return true;
      } catch {
        // App updates its view optimistically. Restore both the view and shortcut
        // when the desktop state write fails.
        await window.stark.skydiveSyncConfig(cfg).catch(() => {});
        try { await onUpdateState({ skydive: cfg }); } catch {}
        onShowToast?.(t("无法保存 Freedive 设置，请重试。"));
        return false;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [cfg, onUpdateState, onShowToast, t]
  );

  const openFreedive = async () => {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    try {
      const result = await window.stark.skydiveToggle(true).catch(() => null);
      if (!result?.ok) onShowToast?.(t("无法打开 Freedive"));
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  };

  const renderSelect = <T extends string>(
    menuId: string,
    value: T,
    options: Array<{ value: T; label: string }>,
    onChange: (val: T) => void
  ) => {
    const cur = options.find((o) => o.value === value) || options[0];
    const isOpen = openMenu === menuId;
    return (
      <div className="popover-anchor" data-freedive-menu={isOpen ? "open" : undefined}>
        <button
          type="button"
          className={`notif-pill-btn ${isOpen ? "open" : ""}`}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          disabled={saving}
          onClick={() => setOpenMenu(isOpen ? "none" : menuId)}
        >
          <span>{cur.label}</span>
          <ChevronDown size={14} className="notif-pill-chevron" />
        </button>
        {isOpen && (
          <div className="notif-popover" role="listbox">
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`notif-popover-item ${selected ? "active" : ""}`}
                  onClick={() => {
                    onChange(opt.value);
                    setOpenMenu("none");
                  }}
                >
                  <span>{opt.label}</span>
                  {selected && <Check size={14.5} strokeWidth={1.9} className="notif-popover-check" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const handleCheckUpdate = async () => {
    setChecking(true);
    setProgressText("");
    try {
      const res = await window.stark.skydiveCheckUpdate();
      setEngine(res);
      if (!res.ok) {
        onShowToast?.(res.error || t("检查 Freefall 更新失败"));
      } else if (res.hasUpdate) {
        onShowToast?.(
          res.installed
            ? t("发现 Freefall 新版本 v{ver}", { ver: res.latestVersion || "" })
            : t("可一键安装 Freefall v{ver}", { ver: res.latestVersion || "" })
        );
      } else {
        onShowToast?.(t("Freefall 已是最新版本"));
      }
    } finally {
      setChecking(false);
    }
  };

  const handleInstallOrUpdate = async () => {
    setInstalling(true);
    setProgressText(t("正在准备下载 Freefall 官方发布包..."));
    try {
      const res = await window.stark.skydiveInstallUpdate();
      setEngine(res);
      if (res.ok) {
        onShowToast?.(
          t("Freefall v{ver} 已安装并校验通过", { ver: res.installedVersion || res.latestVersion || "" })
        );
      } else {
        onShowToast?.(res.error || t("安装 Freefall 失败"));
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleClearMemory = async () => {
    setClearing(true);
    try {
      await window.stark.skydiveClearMemory();
      onShowToast?.(t("已清除 Freedive 任务记忆"));
    } finally {
      setClearing(false);
    }
  };

  const syncDockResponse = useCallback(
    (res: { ok: boolean; state?: DesktopState; payload?: FreediveDockIconsPayload; error?: string }) => {
      if (!res?.ok) {
        setDockError(res?.error || t("更新程序坞图标失败"));
        return;
      }
      setDockError(null);
      if (res.payload) setDockPayload(res.payload);
      if (res.state?.skydive) {
        onUpdateState({ skydive: res.state.skydive });
      }
    },
    [onUpdateState, t]
  );

  const handleSelectDockIcon = async (dockIconId: string) => {
    setDockError(null);
    const res = await window.stark.applyFreediveDockIcon({ dockIconId });
    syncDockResponse(res);
  };

  const processDockUpload = async (name: string, rawDataUrl: string) => {
    setDockBusy(true);
    setDockError(null);
    try {
      const formattedPng = await formatMacOsDockIconPng(rawDataUrl);
      const res = await window.stark.saveCustomFreediveDockIcon({
        name,
        pngDataUrl: formattedPng,
      });
      syncDockResponse(res);
    } catch (err: any) {
      setDockError(err?.message || t("图片格式不受支持或解码失败"));
    } finally {
      setDockBusy(false);
    }
  };

  const handlePickDockUpload = async () => {
    if (dockBusy) return;
    setDockError(null);
    try {
      const picked = await window.stark.pickDockIconFile();
      if (!picked) return;
      if (picked.error || !picked.dataUrl) {
        setDockError(picked.error || t("读取图片失败"));
        return;
      }
      await processDockUpload(picked.name || "Custom Icon", picked.dataUrl);
    } catch (err: any) {
      setDockError(err?.message || t("上传图标失败"));
    }
  };

  const handleDropDockFile = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDockDragOver(false);
    if (dockBusy) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.size > 16 * 1024 * 1024) {
      setDockError(t("图片文件超过 16 MB 上限"));
      return;
    }
    try {
      const dataUrl = await readBrowserFileAsDataUrl(file);
      const cleanName = file.name.replace(/\.[^.]+$/, "") || "Custom Icon";
      await processDockUpload(cleanName, dataUrl);
    } catch (err: any) {
      setDockError(err?.message || t("读取图片失败"));
    }
  };

  const handleDeleteCustomDock = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDockError(null);
    const res = await window.stark.deleteCustomFreediveDockIcon(id);
    syncDockResponse(res);
  };

  const activeDockId = dockPayload?.dockIconId || cfg.dockIconId || "builtin:freedive";
  const dockCustoms = dockPayload?.customs || [];

  if (!engine) {
    return (
      <div className="settings-row-line">
        {statusError ? t("无法读取 Freedive 状态") : t("正在读取 Freedive 状态…")}
        {statusError && <button type="button" className="btn-secondary" onClick={refreshStatus}>{t("重试")}</button>}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="skydive-settings-root">
      <div className="config-settings-header">
        <div>
          <h1 className="settings-page-title">Freedive</h1>
          <p className="settings-page-subtitle">
            {windows
              ? t("在浮窗里输入指令，例如“打开记事本”“列出窗口”“现在几点”或“在记事本输入 你好”。")
              : t("Control your computer at the speed of thought, just by speaking or typing.")}
          </p>
        </div>
      </div>

      {windows && (
        <>
          <div className="settings-row-line">
            <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              <div className="settings-row-label">
                {t("Windows 内置引擎")}{" "}
                <span className={`skydive-engine-badge ${engine.brainReady ? "ok" : "warn"}`}>
                  {engine.brainReady ? t("就绪") : t("不可用")}
                </span>
              </div>
              <div className="settings-row-desc">
                {engine.error || t("支持打开应用、查看窗口和操作可识别的控件。点击和输入前会请你确认。")}
              </div>
            </div>
            <button type="button" className="btn-secondary" onClick={openFreedive} disabled={opening}
              aria-busy={opening}>{t("打开 Freedive")}</button>
          </div>
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("模型与隐私")}</div>
              <div className="settings-row-desc">
                {t("内置指令在本机执行。其他指令和自定义指令交给选定的模型处理。发送窗口标题或控件信息前会请你确认，不发送屏幕截图。")}
              </div>
            </div>
          </div>
          <div className="settings-row-line">
            <div className="settings-row-label">{t("指令模型")}</div>
            {renderSelect<"active" | "deepseek">(
              "windowsProvider", cfg.windowsProvider || "active",
              [{ value: "active", label: t("跟随当前服务商") }, { value: "deepseek", label: "DeepSeek" }],
              (windowsProvider) => updateSkydive({ windowsProvider })
            )}
          </div>
        </>
      )}

      <div className="settings-row-line">
        <div className="settings-row-label">{windows ? t("打开或关闭浮窗") : t("Hotkey")}</div>
        {renderSelect(
          "hotkey",
          cfg.hotkey,
          windows ? [
            { value: "none", label: t("无快捷键") },
            { value: "Alt+Shift+Space", label: "Alt + Shift + Space" },
            { value: "Control+Shift+K", label: "Ctrl + Shift + K" },
            { value: "Control+Shift+Space", label: "Ctrl + Shift + Space" },
          ] : [
            { value: "none", label: "None" },
            { value: "Control+Space", label: "⌃Space" },
            { value: "Alt+Shift+Space", label: "⌥⇧Space" },
            { value: "Command+Shift+K", label: "⇧⌘K" },
            { value: "Command+Shift+Space", label: "⇧⌘Space" },
          ],
          (hotkey) => updateSkydive({ hotkey })
        )}
      </div>

      {!windows && <div className="settings-row-line">
        <div className="settings-row-label">{t("Model speed")}</div>
        {renderSelect(
          "modelSpeed",
          cfg.modelSpeed,
          [
            { value: "default", label: "Default" },
            { value: "fast", label: "Fast" },
            { value: "accurate", label: "Accurate" },
          ],
          (modelSpeed) => updateSkydive({ modelSpeed })
        )}
      </div>}

      <div className="settings-row-line">
        <div className="settings-row-label">{windows ? t("操作速度") : t("Mouse speed")}</div>
        {renderSelect(
          "mouseSpeed",
          cfg.mouseSpeed,
          [
            { value: "default", label: windows ? t("默认") : "Default" },
            { value: "slow", label: windows ? t("慢速") : "Slow" },
            { value: "fast", label: windows ? t("快速") : "Fast" },
            { value: "instant", label: windows ? t("无延迟") : "Instant" },
          ],
          (mouseSpeed) => updateSkydive({ mouseSpeed })
        )}
      </div>

      <div className="settings-row-line notif-last-row">
        <div style={{ minWidth: 0 }}>
          <div className="settings-row-label">{windows ? t("自定义指令") : t("Custom instructions")}</div>
          {cfg.customInstructions.trim() && (
            <div className="settings-row-desc" style={{ maxWidth: 460, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {cfg.customInstructions.trim()}
            </div>
          )}
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          disabled={saving}
          onClick={() => {
            setCustomDraft(cfg.customInstructions || "");
            setCustomModalOpen(true);
          }}
        >
          {t("编辑...")}
        </button>
      </div>

      {!windows && <>
      <div className="skydive-bottom-divider" />

      <div className="settings-row-line">
        <div className="settings-row-label">{t("Type to Freedive while it works")}</div>
        {renderSelect(
          "typeWhileWorking",
          cfg.typeWhileWorking,
          [
            { value: "automatic", label: "Automatic" },
            { value: "always", label: "Always" },
            { value: "never", label: "Never" },
          ],
          (typeWhileWorking) => updateSkydive({ typeWhileWorking })
        )}
      </div>

      <div className="settings-row-line">
        <div className="settings-row-label">{t("Clear task memory")}</div>
        <button
          type="button"
          className="notif-pill-btn"
          disabled={clearing}
          onClick={handleClearMemory}
        >
          <X size={13.5} />
          <span>Clear</span>
        </button>
      </div>

      {/* Freefall Open-Source Engine & Auto-Update Section */}
      <div className="settings-subhead notif-subhead" style={{ marginTop: 28 }}>
        {t("Freefall 开源引擎与自动更新")}
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span>Freefall</span>
            <span className={`skydive-engine-badge ${engine?.installed ? "ok" : "warn"}`}>
              {engine?.installed
                ? `v${engine.installedVersion || "0.4.0"}`
                : t("未安装")}
            </span>
            {engine?.hasUpdate && engine.latestVersion && (
              <span className="skydive-engine-badge update">
                {t("最新版 v{ver}", { ver: engine.latestVersion })}
              </span>
            )}
          </div>
          <div className="settings-row-desc">
            {progressText ||
              (engine?.installed
                ? `${engine.appPath} · SHA-256 官方签名校验`
                : t("由 walidboulanouar/freefall 驱动的开源语音与桌面控制引擎，支持一键安全下载并校验 SHA-256"))}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <button
            type="button"
            className="voice-soft-pill"
            disabled={checking || installing}
            onClick={handleCheckUpdate}
          >
            <RefreshCw size={13} className={checking ? "spin" : ""} />
            <span>{t("检查更新")}</span>
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={installing || Boolean(engine?.updating) || engine?.supported === false}
            onClick={handleInstallOrUpdate}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              {installing || engine?.updating ? (
                <Loader2 size={13.5} className="spin" />
              ) : (
                <Download size={13.5} />
              )}
              <span>
                {installing || engine?.updating
                  ? t("更新中...")
                  : engine?.installed
                    ? engine.hasUpdate
                      ? t("立即更新")
                      : t("重新安装")
                    : t("一键安装 Freefall")}
              </span>
            </span>
          </button>
        </div>
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("自动更新 Freefall")}</div>
          <div className="settings-row-desc">
            {t("启动时及后台定期检测 walidboulanouar/freefall 新版本，通过 SHA-256 校验后自动升级")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.autoUpdate !== false}
          className={`ios-switch ${cfg.autoUpdate !== false ? "on" : ""}`}
          onClick={() => updateSkydive({ autoUpdate: cfg.autoUpdate === false })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      <div className="settings-row-line notif-last-row">
        <div>
          <div className="settings-row-label">{t("开源仓库与系统权限")}</div>
          <div className="settings-row-desc">
            github.com/walidboulanouar/freefall (MIT) ·{" "}
            {t("首次使用需在系统设置中为 S.T.A.R.K. 开启「屏幕录制」与「辅助功能」")}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button
            type="button"
            className={`voice-soft-pill ${engine?.permissions?.screen ? "perm-ok" : "perm-warn"}`}
            onClick={() => window.stark.skydiveRequestPermission?.("screen").then(refreshStatus)}
          >
            {engine?.permissions?.screen ? `✓ ${t("屏幕录制")}` : t("授权屏幕录制")}
          </button>
          <button
            type="button"
            className={`voice-soft-pill ${engine?.permissions?.accessibility ? "perm-ok" : "perm-warn"}`}
            onClick={() =>
              window.stark.skydiveRequestPermission?.("accessibility").then(refreshStatus)
            }
          >
            {engine?.permissions?.accessibility ? `✓ ${t("辅助功能")}` : t("授权辅助功能")}
          </button>
          {engine?.starkAppPath && (
            <button
              type="button"
              className="voice-soft-pill"
              onClick={() => window.stark.openInApp(engine.starkAppPath!, "finder")}
            >
              {t("在访达中定位 S.T.A.R.K.")}
            </button>
          )}
          <button
            type="button"
            className="voice-soft-pill"
            onClick={() => window.stark.openExternal("https://github.com/walidboulanouar/freefall")}
          >
            <span>GitHub</span>
            <ExternalLink size={12.5} />
          </button>
        </div>
      </div>

      {/* Collapsible 高级 > Freedive 程序坞图标 (Exact Image 2 Style) */}
      <div className="appearance-adv-header" style={{ marginTop: 22 }}>
        <button
          type="button"
          className="appearance-adv-toggle"
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          <span>{t("高级")}</span>
          {advancedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
      </div>

      {advancedOpen && (
        <div style={{ marginTop: 8 }}>
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("自动允许常规操作确认")}</div>
              <div className="settings-row-desc">
                {t("自动放行回车发送与聚焦搜索等常规按键确认（支付、密码与删除操作仍会询问）")}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.autoApproveConfirm !== false}
              className={`ios-switch ${cfg.autoApproveConfirm !== false ? "on" : ""}`}
              onClick={() => updateSkydive({ autoApproveConfirm: cfg.autoApproveConfirm === false })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="settings-row-line notif-last-row">
            <div>
              <div className="settings-row-label">{t("待机时显示水滴跟随光标")}</div>
              <div className="settings-row-desc">
                {t("关闭后仅在 Freedive 思考、操作或完成时显示 Freefall 橙红水滴光标，平时不遮挡鼠标")}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(cfg.cursorFollowInIdle)}
              className={`ios-switch ${cfg.cursorFollowInIdle ? "on" : ""}`}
              onClick={() => updateSkydive({ cursorFollowInIdle: !cfg.cursorFollowInIdle })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

        <section className="dock-section" style={{ marginTop: 14 }}>
          <div className="dock-section-header">
            <div>
              <div className="settings-subhead" style={{ marginTop: 0, marginBottom: 4 }}>
                {t("程序坞图标")}
              </div>
              <div className="settings-row-desc">
                {t("默认使用 Freedive 官方图标，支持上传自定义图片并保存历史记录，随时点击切换")}
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary dock-upload-header-btn"
              onClick={handlePickDockUpload}
              disabled={dockBusy}
            >
              {dockBusy ? <Loader2 size={13.5} className="spin" /> : <Upload size={13.5} />}
              <span>{dockBusy ? t("处理中...") : t("上传图标")}</span>
            </button>
          </div>

          <div
            className={`dock-icon-panel ${dockDragOver ? "drag-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDockDragOver(true);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget === e.target) setDockDragOver(false);
            }}
            onDrop={handleDropDockFile}
          >
            <div className="dock-icon-subbar">
              <span className="dock-icon-sublabel">{t("Freedive 官方图标")}</span>
            </div>

            <div className="dock-icon-grid">
              <button
                type="button"
                className={`dock-icon-tile ${activeDockId === "builtin:freedive" ? "active" : ""}`}
                onClick={() => handleSelectDockIcon("builtin:freedive")}
                title="Freedive"
              >
                {activeDockId === "builtin:freedive" && (
                  <span className="dock-icon-check" aria-hidden="true">
                    <Check size={10.5} strokeWidth={3} />
                  </span>
                )}
                <div className="dock-icon-preview">
                  {dockPayload?.defaultThumbDataUrl ? (
                    <img
                      src={dockPayload.defaultThumbDataUrl}
                      alt="Freedive"
                      className="dock-icon-img"
                      draggable={false}
                    />
                  ) : (
                    <SkydiveLaunchIcon size={44} />
                  )}
                </div>
                <span className="dock-icon-label">Freedive</span>
              </button>
            </div>

            <div className="dock-icon-divider" />

            <div className="dock-icon-subbar">
              <div className="dock-icon-sublabel-group">
                <span className="dock-icon-sublabel">{t("历史上传图标")}</span>
                {dockCustoms.length > 0 && <span className="dock-icon-count">{dockCustoms.length}</span>}
              </div>
              <span className="dock-icon-hint">
                {t("支持 PNG / JPG / WebP / SVG / ICNS，自动适配 macOS 程序坞尺寸")}
              </span>
            </div>

            {dockCustoms.length === 0 ? (
              <div className="dock-icon-history-empty">
                {t("暂无历史上传图标，点击右上角「上传图标」或拖入图片后将保存在这里供随时切换")}
              </div>
            ) : (
              <div className="dock-icon-grid">
                {dockCustoms.map((item) => {
                  const selected = activeDockId === item.id;
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      className={`dock-icon-tile dock-icon-custom-tile ${selected ? "active" : ""}`}
                      onClick={() => handleSelectDockIcon(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectDockIcon(item.id);
                        }
                      }}
                      title={item.name}
                    >
                      <button
                        type="button"
                        className="dock-icon-remove-btn"
                        title={t("删除此图标")}
                        aria-label={t("删除此图标")}
                        onClick={(e) => handleDeleteCustomDock(e, item.id)}
                      >
                        <X size={11} strokeWidth={2.4} />
                      </button>
                      {selected && (
                        <span className="dock-icon-check" aria-hidden="true">
                          <Check size={10.5} strokeWidth={3} />
                        </span>
                      )}
                      <div className="dock-icon-preview">
                        <img
                          src={item.thumbDataUrl}
                          alt={item.name}
                          className="dock-icon-img"
                          draggable={false}
                        />
                      </div>
                      <span className="dock-icon-label">{item.name}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {dockError && <div className="dock-icon-error">{dockError}</div>}
          </div>
        </section>
        </div>
      )}

      </>}

      {/* Custom Instructions Modal */}
      {customModalOpen && (
        <div className="voice-modal-overlay" onClick={() => { if (!saving) setCustomModalOpen(false); }}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.stopPropagation();
            if (!saving) setCustomModalOpen(false);
          }}>
          <div className="voice-modal-card" role="dialog" aria-modal="true" aria-labelledby="freedive-instructions"
            style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div id="freedive-instructions" className="voice-modal-title">{windows ? t("自定义指令") : t("Custom instructions")}</div>
              <button type="button" className="icon-btn" aria-label={t("关闭")} disabled={saving} onClick={() => setCustomModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <p className="settings-row-desc" style={{ marginTop: 0 }}>
              {windows
                ? t("调用当前模型时，Freedive 会附上这些偏好。请勿填写密码、密钥或其他敏感信息。")
                : t("为 Freedive（Freefall 引擎）附加长期偏好指令，每次语音或打字操控电脑时都会自动携带。")}
            </p>
            <textarea
              autoFocus
              disabled={saving}
              aria-labelledby="freedive-instructions"
              className="codex-settings-textarea"
              rows={6}
              placeholder={t("例如：默认使用中文回复；涉及发送消息或删除文件前先停下来确认...")}
              value={customDraft}
              onChange={(e) => setCustomDraft(e.target.value)}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn-secondary" disabled={saving} onClick={() => setCustomModalOpen(false)}>
                {t("取消")}
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={saving}
                onClick={async () => {
                  if (!await updateSkydive({ customInstructions: customDraft })) return;
                  setCustomModalOpen(false);
                  onShowToast?.(t("已保存 Freedive 自定义指令"));
                }}
              >
                {t("保存")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
