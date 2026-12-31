import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import { ManualTrack } from "./ManualTrack";
import { mountPersistent, type PersistentController } from "./persistent";
import type { EffortLevel, EffortSliderSettings } from "./settings";

interface TrackProps {
  levels: EffortLevel[];
  index: number;
  persistent: boolean;
  settings: EffortSliderSettings;
  onChange: (index: number, persistent: boolean) => void;
  onPreview?: (index: number, persistent: boolean, text: string, dragging: boolean) => void;
  onSettings?: () => void;
}

function useMotionPreference() {
  const root = document.documentElement;
  const media = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);
  const read = () => root.dataset.reduceMotion ? root.dataset.reduceMotion === "on" : media.matches;
  const [reduce, setReduce] = useState(read);
  useEffect(() => {
    const refresh = () => setReduce(read());
    const observer = new MutationObserver(refresh);
    observer.observe(root, { attributes: true, attributeFilter: ["data-reduce-motion"] });
    media.addEventListener("change", refresh);
    refresh();
    return () => {
      media.removeEventListener("change", refresh);
      observer.disconnect();
    };
  }, [media, root]);
  return reduce;
}

export function EffortTrack({ levels, index, persistent, settings, onChange, onPreview, onSettings }: TrackProps) {
  const { t } = useI18n();
  const reduce = useMotionPreference();
  const config = useMemo(() => reduce ? { ...settings, playMotion: false } : settings, [reduce, settings]);
  const pad = useRef<HTMLDivElement>(null);
  const manual = useRef<{ cancel(): void }>(null);
  const engine = useRef<PersistentController | null>(null);
  const callbacks = useRef({ onChange, onPreview });
  callbacks.current = { onChange, onPreview };
  // The preview may create a new array on every drag. Rebuild only on catalog changes.
  const catalogKey = JSON.stringify(levels);
  useLayoutEffect(() => {
    if (!pad.current || !levels.length) return;
    const controller = mountPersistent(pad.current, levels, index, persistent, config, {
      t,
      start() {},
      paint(i, active, dragging, text) {
        callbacks.current.onPreview?.(i, active, text, dragging);
      },
      commit(i, active) {
        callbacks.current.onChange(i, active);
      },
    });
    engine.current = controller;
    return () => {
      engine.current = null;
      controller.dispose();
    };
  }, [config.persistent, catalogKey, t]);

  useLayoutEffect(() => {
    engine.current?.sync(config, index, persistent);
  }, [config, index, persistent]);

  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const clearPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => clearPress, [catalogKey, config.persistent]);
  const openSettings = () => {
    clearPress();
    manual.current?.cancel();
    engine.current?.cancel();
    onSettings?.();
  };
  if (!levels.length) return null;
  return (
    <div
      className="effort-track"
      dir="ltr"
      onContextMenu={(event) => {
        if (!onSettings) return;
        event.preventDefault();
        openSettings();
      }}
      onKeyDown={(event) => {
        if (onSettings && ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu")) {
          event.preventDefault();
          openSettings();
        }
      }}
      onPointerDownCapture={(event) => {
        clearPress();
        if (!onSettings || event.pointerType === "mouse" || !event.isPrimary || event.button !== 0) return;
        press.current = { x: event.clientX, y: event.clientY, timer: window.setTimeout(openSettings, 550) };
      }}
      onPointerMoveCapture={(event) => {
        const p = press.current;
        if (p && Math.hypot(event.clientX - p.x, event.clientY - p.y) > 5) clearPress();
      }}
      onPointerUpCapture={clearPress}
      onPointerCancelCapture={clearPress}
      onLostPointerCapture={clearPress}
    >
      {config.persistent ? (
        <div className="ces-p-pad" ref={pad} />
      ) : (
        <ManualTrack
          ref={manual}
          levels={levels}
          index={index}
          settings={config}
          onPreview={(i, dragging) => onPreview?.(i, false, levels[i].name, dragging)}
          onChange={(i) => onChange(i, false)}
        />
      )}
    </div>
  );
}
