import React, { createContext, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { useI18n } from "../../i18n";
import { SliderSettings } from "./SliderSettings";
import type { EffortSliderSettings } from "./settings";

interface Preferences {
  settings?: EffortSliderSettings | null;
  onChange: (settings: EffortSliderSettings) => void;
  localOnly?: boolean;
}

export const SliderPreferences = createContext<Preferences | null>(null);

export function SliderDialog({ settings, onChange, localOnly, onClose }: Preferences & {
  settings: EffortSliderSettings;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="ps-settings-dialog"
      aria-label={t("滑条设置")}
      onCancel={onClose}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div>
        <header>
          <strong>{t("滑条设置")}</strong>
          <button type="button" onClick={onClose} aria-label={t("关闭")}><X size={17} /></button>
        </header>
        {localOnly && <p>{t("滑条设置仅在此设备生效，桌面端下次更新时会同步覆盖。")}</p>}
        <SliderSettings allowGoalLink={!localOnly} settings={settings} onChange={onChange} />
      </div>
    </dialog>
  );
}

// A phone may style its own track without acquiring write access to desktop preferences.
// A new desktop configuration supersedes the override, including after a reconnect.
const localKey = "stark.remote.effortSlider";

export function MobileSliderPreferences({ host, children }: {
  host?: EffortSliderSettings | null;
  children: React.ReactNode;
}) {
  const signature = JSON.stringify(host ?? null);
  const [local, setLocal] = React.useState<{ signature: string; settings: EffortSliderSettings } | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(localKey) || "null");
    } catch {
      return null;
    }
  });
  React.useEffect(() => {
    if (host === undefined || !local || local.signature === signature) return;
    setLocal(null);
    try { localStorage.removeItem(localKey); } catch { /* storage can be disabled */ }
  }, [host, local, signature]);

  const onChange = (settings: EffortSliderSettings) => {
    const next = { signature, settings };
    setLocal(next);
    try { localStorage.setItem(localKey, JSON.stringify(next)); } catch { /* retain in memory */ }
  };
  const settings = local?.signature === signature ? local.settings : host;
  return <SliderPreferences.Provider value={{ settings, onChange, localOnly: true }}>{children}</SliderPreferences.Provider>;
}
