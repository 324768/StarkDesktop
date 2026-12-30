import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { DesktopState, NotificationConfig, TurnCompleteNotifyMode } from "../types";
import {
  FALLBACK_MAC_SOUNDS,
  normalizeNotificationConfig,
} from "../notifications/notificationUtils";
import { useI18n } from "../i18n";

interface NotificationSettingsSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
}

const TURN_COMPLETE_OPTIONS: Array<{ value: TurnCompleteNotifyMode; labelKey: string }> = [
  { value: "never", labelKey: "从不" },
  { value: "unfocused", labelKey: "仅在未聚焦时" },
  { value: "always", labelKey: "始终" },
];

export const NotificationSettingsSection: React.FC<NotificationSettingsSectionProps> = ({
  desktopState,
  onUpdateState,
}) => {
  const { t } = useI18n();
  const cfg = useMemo(
    () => normalizeNotificationConfig(desktopState.notifications, desktopState.notificationsEnabled),
    [desktopState.notifications, desktopState.notificationsEnabled]
  );

  const [openMenu, setOpenMenu] = useState<"none" | "turnComplete" | "sound">("none");
  const [systemSounds, setSystemSounds] = useState<string[]>(FALLBACK_MAC_SOUNDS);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    window.stark
      .notificationsListSounds?.()
      .then((list) => {
        if (alive && Array.isArray(list) && list.length > 0) {
          setSystemSounds(list);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (openMenu === "none") return;
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu("none");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu("none");
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  const updateNotifications = useCallback(
    (patch: Partial<NotificationConfig>) => {
      const next: NotificationConfig = { ...cfg, ...patch };
      const anyEnabled =
        next.turnComplete !== "never" || next.permission || next.question || next.friday;
      onUpdateState({
        notifications: next,
        notificationsEnabled: anyEnabled,
      });
    },
    [cfg, onUpdateState]
  );

  const currentTurnLabel = useMemo(() => {
    const found = TURN_COMPLETE_OPTIONS.find((opt) => opt.value === cfg.turnComplete);
    return t(found ? found.labelKey : "仅在未聚焦时");
  }, [cfg.turnComplete, t]);

  const soundOptions = useMemo(() => {
    const base: Array<{ value: string; label: string }> = [
      { value: "default", label: t("默认") },
      { value: "none", label: t("静音") },
    ];
    for (const s of systemSounds) {
      base.push({ value: s, label: s });
    }
    return base;
  }, [systemSounds, t]);

  const currentSoundLabel = useMemo(() => {
    if (cfg.sound === "default") return t("默认");
    if (cfg.sound === "none") return t("静音");
    return cfg.sound;
  }, [cfg.sound, t]);

  const handleSelectSound = (soundId: string) => {
    updateNotifications({ sound: soundId });
    setOpenMenu("none");
    if (soundId !== "none") {
      window.stark.notificationsPreviewSound?.(soundId).catch(() => {});
    }
  };

  return (
    <div ref={rootRef} className="notif-settings-root">
      <h1 className="settings-page-title">{t("通知")}</h1>
      <p className="settings-page-subtitle">{t("选择要接收的通知及接收方式")}</p>

      <div className="settings-subhead notif-subhead">{t("桌面通知")}</div>

      {/* 1. 轮次完成通知 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("轮次完成通知")}</div>
          <div className="settings-row-desc">{t("设置 S.T.A.R.K. 完成后何时提醒你")}</div>
        </div>
        <div className="popover-anchor">
          <button
            type="button"
            className={`notif-pill-btn ${openMenu === "turnComplete" ? "open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "turnComplete" ? "none" : "turnComplete"))}
          >
            <span>{currentTurnLabel}</span>
            <ChevronDown size={14} className="notif-pill-chevron" />
          </button>

          {openMenu === "turnComplete" && (
            <div className="notif-popover" role="listbox" aria-label={t("轮次完成通知")}>
              {TURN_COMPLETE_OPTIONS.map((opt) => {
                const selected = cfg.turnComplete === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`notif-popover-item ${selected ? "active" : ""}`}
                    onClick={() => {
                      updateNotifications({ turnComplete: opt.value });
                      setOpenMenu("none");
                    }}
                  >
                    <span>{t(opt.labelKey)}</span>
                    {selected && <Check size={15} strokeWidth={1.9} className="notif-popover-check" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 2. 启用权限通知 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("启用权限通知")}</div>
          <div className="settings-row-desc">{t("当对话串需要你批准时显示提醒")}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.permission}
          className={`ios-switch ${cfg.permission ? "on" : ""}`}
          onClick={() => updateNotifications({ permission: !cfg.permission })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 3. 启用问题通知 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("启用问题通知")}</div>
          <div className="settings-row-desc">{t("当对话串中有人提问时显示提醒")}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.question}
          className={`ios-switch ${cfg.question ? "on" : ""}`}
          onClick={() => updateNotifications({ question: !cfg.question })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 4. 启用 F.R.I.D.A.Y 通知 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("启用 F.R.I.D.A.Y 通知")}</div>
          <div className="settings-row-desc">
            {t("当 F.R.I.D.A.Y 向你发送消息或需要你提供意见时显示提醒")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.friday}
          className={`ios-switch ${cfg.friday ? "on" : ""}`}
          onClick={() => updateNotifications({ friday: !cfg.friday })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 5. 通知提示音 */}
      <div className="settings-row-line notif-last-row">
        <div>
          <div className="settings-row-label">{t("通知提示音")}</div>
          <div className="settings-row-desc">{t("任务完成、请求权限和提问时的提示音")}</div>
        </div>
        <div className="popover-anchor">
          <button
            type="button"
            className={`notif-pill-btn ${openMenu === "sound" ? "open" : ""}`}
            onClick={() => setOpenMenu((m) => (m === "sound" ? "none" : "sound"))}
          >
            <span>{currentSoundLabel}</span>
            <ChevronDown size={14} className="notif-pill-chevron" />
          </button>

          {openMenu === "sound" && (
            <div className="notif-popover notif-sound-popover" role="listbox" aria-label={t("通知提示音")}>
              {soundOptions.map((opt) => {
                const selected = cfg.sound === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`notif-popover-item ${selected ? "active" : ""}`}
                    onClick={() => handleSelectSound(opt.value)}
                  >
                    <span>{opt.label}</span>
                    {selected && <Check size={15} strokeWidth={1.9} className="notif-popover-check" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
