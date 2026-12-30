import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Lock, Plus, Trash2, X } from "lucide-react";
import type { ComputerUseConfig, ComputerUseStatus, DesktopState } from "../types";
import { useI18n } from "../i18n";

interface ComputerUseSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onShowToast?: (msg: string) => void;
}

const DEFAULT_COMPUTER_USE: ComputerUseConfig = {
  allowedApps: [],
  excelAddin: true,
  wordAddin: true,
  anyAppControl: true,
  lockScreenOps: false,
};

const ChromeGlyph: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="#ea4335" />
    <path d="M12 12 L21.4 8.5 A10 10 0 0 1 12 22 Z" fill="#fbbc05" />
    <path d="M12 12 L12 22 A10 10 0 0 1 3.4 7 Z" fill="#34a853" />
    <circle cx="12" cy="12" r="4.6" fill="#ffffff" />
    <circle cx="12" cy="12" r="3.5" fill="#4285f4" />
  </svg>
);

const OfficeBadge: React.FC<{ letter: string; bg: string }> = ({ letter, bg }) => (
  <div
    style={{
      width: 24,
      height: 24,
      borderRadius: 6,
      background: bg,
      color: "#ffffff",
      fontSize: 12.5,
      fontWeight: 700,
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    }}
  >
    {letter}
  </div>
);

const AnyAppBadge: React.FC = () => (
  <div
    style={{
      width: 24,
      height: 24,
      borderRadius: 7,
      background: "linear-gradient(135deg, #38bdf8 0%, #6366f1 55%, #ec4899 100%)",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    }}
  >
    <svg width="13" height="13" viewBox="0 0 16 16" fill="#ffffff">
      <path d="M3 2l10 5.5-4.3 1.5L7.2 13.3 3 2z" />
    </svg>
  </div>
);

export const ComputerUseSection: React.FC<ComputerUseSectionProps> = ({
  desktopState,
  onUpdateState,
  onShowToast,
}) => {
  const { t } = useI18n();
  const cfg = useMemo<ComputerUseConfig>(
    () => ({
      ...DEFAULT_COMPUTER_USE,
      ...(desktopState.computerUse || {}),
      allowedApps: Array.isArray(desktopState.computerUse?.allowedApps)
        ? desktopState.computerUse!.allowedApps
        : [],
    }),
    [desktopState.computerUse]
  );

  const [status, setStatus] = useState<ComputerUseStatus | null>(null);
  const [chromeModalOpen, setChromeModalOpen] = useState(false);
  const [addAppName, setAddAppName] = useState("");

  const refreshStatus = useCallback(() => {
    window.stark
      .computerUseStatus()
      .then(setStatus)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const updateCu = useCallback(
    (patch: Partial<ComputerUseConfig>) => {
      onUpdateState({ computerUse: { ...cfg, ...patch } });
    },
    [cfg, onUpdateState]
  );

  const toggleAllowedApp = (appName: string) => {
    const exists = cfg.allowedApps.includes(appName);
    const next = exists
      ? cfg.allowedApps.filter((a) => a !== appName)
      : [...cfg.allowedApps, appName];
    updateCu({ allowedApps: next });
  };

  return (
    <div className="computer-use-root">
      <h1 className="settings-page-title">{t("电脑操控")}</h1>
      <p className="settings-page-subtitle">
        {t("管理 S.T.A.R.K. 如何使用你电脑上的其他应用程序")}
      </p>

      {/* 始终允许的应用 */}
      <div className="settings-subhead notif-subhead">{t("始终允许的应用")}</div>

      {cfg.allowedApps.length === 0 ? (
        <div className="cu-empty-center">{t("暂无")}</div>
      ) : (
        <div style={{ marginBottom: 12 }}>
          {cfg.allowedApps.map((name) => (
            <div key={name} className="settings-row-line">
              <div className="settings-row-label">{name}</div>
              <button
                type="button"
                className="icon-btn"
                title={t("移除")}
                onClick={() => toggleAllowedApp(name)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 控制 */}
      <div className="settings-subhead notif-subhead" style={{ marginTop: 18 }}>
        {t("控制")}
      </div>

      {/* Google Chrome */}
      <div className="settings-row-line">
        <div className="cu-app-left">
          <ChromeGlyph />
          <div>
            <div className="settings-row-label">Google Chrome</div>
            <div className="settings-row-desc">
              {status?.chromeInstalled === false
                ? t("未在本机检测到 Google Chrome")
                : t("无法检查浏览器扩展程序的状态")}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="voice-soft-pill"
          onClick={() => setChromeModalOpen(true)}
        >
          {t("管理")}
        </button>
      </div>

      {/* Microsoft Excel */}
      <div className="settings-row-line">
        <div className="cu-app-left">
          <OfficeBadge letter="X" bg="#16a34a" />
          <div>
            <div className="settings-row-label">Microsoft Excel</div>
            <div className="settings-row-desc">
              {t("允许 S.T.A.R.K. 使用 Microsoft Excel 加载项以获得更多控制权限")}
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.excelAddin}
          className={`ios-switch ${cfg.excelAddin ? "on" : ""}`}
          onClick={() => updateCu({ excelAddin: !cfg.excelAddin })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* Microsoft Word */}
      <div className="settings-row-line">
        <div className="cu-app-left">
          <OfficeBadge letter="W" bg="#2563eb" />
          <div>
            <div className="settings-row-label">Microsoft Word</div>
            <div className="settings-row-desc">
              {t("允许 S.T.A.R.K. 使用 Microsoft Word 加载项以获得更多控制权限")}
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.wordAddin}
          className={`ios-switch ${cfg.wordAddin ? "on" : ""}`}
          onClick={() => updateCu({ wordAddin: !cfg.wordAddin })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 任意应用 */}
      <div className="settings-row-line">
        <div className="cu-app-left">
          <AnyAppBadge />
          <div>
            <div className="settings-row-label">{t("任意应用")}</div>
            <div className="settings-row-desc">{t("允许 S.T.A.R.K. 控制你电脑上的应用")}</div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.anyAppControl}
          className={`ios-switch ${cfg.anyAppControl ? "on" : ""}`}
          onClick={() => {
            const next = !cfg.anyAppControl;
            updateCu({ anyAppControl: next });
            if (next && status && !status.accessibilityTrusted) {
              window.stark.voiceOpenPermissionPane?.("accessibility");
              onShowToast?.(t("请在 macOS 辅助功能设置中授权 S.T.A.R.K."));
            }
          }}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 锁屏操作 */}
      <div className="settings-row-line notif-last-row" style={{ marginTop: 18 }}>
        <div className="cu-app-left">
          <div className="cu-lock-icon">
            <Lock size={15} />
          </div>
          <div>
            <div className="settings-row-label">{t("锁屏操作")}</div>
            <div className="settings-row-desc">
              {t("允许 S.T.A.R.K. 在 Mac 锁定时使用此 Mac。")}{" "}
              <button
                type="button"
                className="data-inline-link-btn"
                style={{ color: "var(--accent-blue)", textDecoration: "none" }}
                onClick={() => window.stark.voiceOpenPermissionPane?.("accessibility")}
              >
                {t("了解更多")}
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.lockScreenOps}
          className={`ios-switch ${cfg.lockScreenOps ? "on" : ""}`}
          onClick={() => updateCu({ lockScreenOps: !cfg.lockScreenOps })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* Google Chrome & Allowed Apps Modal */}
      {chromeModalOpen && (
        <div className="voice-modal-overlay" onClick={() => setChromeModalOpen(false)}>
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">Google Chrome & {t("始终允许的应用")}</div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setChromeModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">{t("始终允许控制 Google Chrome")}</div>
                <div className="settings-row-desc">
                  {status?.chromeInstalled
                    ? t("已在本机检测到 Google Chrome")
                    : t("未检测到 Google Chrome.app")}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cfg.allowedApps.includes("Google Chrome")}
                className={`ios-switch ${cfg.allowedApps.includes("Google Chrome") ? "on" : ""}`}
                onClick={() => toggleAllowedApp("Google Chrome")}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">{t("macOS 辅助功能权限")}</div>
                <div className="settings-row-desc">
                  {status?.accessibilityTrusted ? t("已授权") : t("未授权")}
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => window.stark.voiceOpenPermissionPane?.("accessibility")}
              >
                {t("打开系统设置")}
              </button>
            </div>

            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <input
                className="text-input"
                style={{ flex: 1 }}
                placeholder={t("添加其他始终允许的应用名（如 Terminal、Finder）")}
                value={addAppName}
                onChange={(e) => setAddAppName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && addAppName.trim()) {
                    const n = addAppName.trim();
                    if (!cfg.allowedApps.includes(n)) updateCu({ allowedApps: [...cfg.allowedApps, n] });
                    setAddAppName("");
                  }
                }}
              />
              <button
                type="button"
                className="btn-primary"
                disabled={!addAppName.trim()}
                onClick={() => {
                  const n = addAppName.trim();
                  if (n && !cfg.allowedApps.includes(n)) {
                    updateCu({ allowedApps: [...cfg.allowedApps, n] });
                  }
                  setAddAppName("");
                }}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
