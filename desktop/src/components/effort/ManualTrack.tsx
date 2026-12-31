// Adapted from dsh-codex-effort-slider 2.0.8 (MIT).
import React, {
  forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
} from "react";
import { useI18n } from "../../i18n";
import { levelColor, wheelStep, type EffortLevel, type EffortSliderSettings } from "./settings";
import { clamp01, detent, ManualMotion } from "./manualMotion";
import "./ManualTrack.css";

interface Props {
  levels: EffortLevel[];
  index: number;
  settings: EffortSliderSettings;
  onChange: (index: number) => void;
  onPreview: (index: number, dragging: boolean) => void;
}

const diameter = 28;
const fraction = (i: number, last: number) => last > 0 ? clamp01(i / last) : 1;

function useMotion(value: number, { motion, playMotion }: EffortSliderSettings) {
  const [position, setPosition] = useState(value);
  const state = useRef(new ManualMotion(value));
  const frame = useRef(0);

  const move = useCallback((target: number, release = false) => {
    const m = state.current;
    m.move(target, motion, release);
    if (!playMotion || m.x === target) {
      m.settle();
      setPosition(target);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      return;
    }
    if (frame.current) return;
    let previous = performance.now();
    const tick = (now: number) => {
      m.advance(Math.min(0.05, Math.max(0.001, (now - previous) / 1000)), motion);
      previous = now;
      setPosition(m.x);
      frame.current = m.x === m.target ? 0 : requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [motion, playMotion]);

  useLayoutEffect(() => () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  }, [move]);

  // Keep release easing intact when the owner confirms the previewed value.
  useLayoutEffect(() => {
    if (!frame.current || state.current.target !== value) move(value);
  }, [value, move]);

  return { position, move };
}

function hash(i: number, salt: number) {
  const seed = ((i + 1) * salt * 2654435761) >>> 0;
  return (Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) >>> 0) / 4294967296;
}

// A fixed duration and stagger per star preserve the phase when speed or density changes.
function starField(count: number, glyph: string, far = false) {
  return Array.from({ length: count }, (_, i) => {
    const duration = 2 * (0.92 + 0.16 * hash(i, 29));
    const phase = ((i + 1) * 0.61803398875 + hash(i, 53) * 0.03) % 1;
    return (
      <span
        key={i}
        className={far ? "em-far" : "em-star"}
        data-symbol={glyph}
        style={{
          top: `${8 + 84 * (far ? hash(i, 113) : ((i * 0.41421356) % 1))}%`,
          animationDuration: `${duration}s`,
          animationDelay: `${-phase * duration}s`,
          "--rank": i / count,
          "--brightness": 0.5 + 0.5 * hash(i, 61),
          "--twinkle-period": `${1.7 + 1.4 * hash(i, 47)}s`,
          "--twinkle-delay": `${-3 * hash(i, 79)}s`,
        } as React.CSSProperties}
      />
    );
  });
}

const distantStars = starField(8, "", true);

export const ManualTrack = forwardRef<{ cancel: () => void }, Props>(function ManualTrack(
  { levels, index, settings, onChange, onPreview }, ref,
) {
  const { t } = useI18n();
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerId: number; index: number | null } | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [offscreen, setOffscreen] = useState(false);
  const last = levels.length - 1;
  const visible = preview ?? index;
  const { position, move } = useMotion(fraction(index, last), settings);

  const end = useCallback((commit: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const el = track.current;
    if (el?.hasPointerCapture(d.pointerId)) el.releasePointerCapture(d.pointerId);
    const chosen = commit && d.index !== null ? d.index : index;
    setPreview(null);
    move(fraction(chosen, last), true);
    onPreview(chosen, false);
    if (chosen !== index) onChange(chosen);
  }, [index, last, onChange, onPreview, move]);

  const cancel = useCallback(() => end(false), [end]);
  useImperativeHandle(ref, () => ({ cancel }), [cancel]);
  useLayoutEffect(() => {
    if (preview === null) return;
    const hide = () => { if (document.hidden) cancel(); };
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [preview, cancel]);

  // React's delegated wheel listener is passive. Consume gestures only on this track.
  const gesture = useRef({});
  useLayoutEffect(() => {
    const el = track.current;
    if (!el || !settings.wheelTrack || last < 1) return;
    function wheel(event: WheelEvent) {
      if (drag.current) return;
      const step = wheelStep(event, gesture.current, performance.now());
      const next = index + step;
      if (step && next >= 0 && next <= last) onChange(next);
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [index, last, settings.wheelTrack, onChange]);

  function follow(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = clamp01((e.clientX - rect.left - diameter / 2) / Math.max(1, rect.width - diameter));
    const next = detent(pct, last, d.index, settings.motion);
    const discrete = settings.motion === "fast" || settings.motion === "smooth";
    move(discrete ? fraction(next, last) : pct);
    if (next !== d.index) {
      d.index = next;
      setPreview(next);
      onPreview(next, true);
    }
  }

  function keyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") return cancel();
    if (last < 1 || drag.current) return;
    let next: number;
    switch (e.key) {
      case "ArrowLeft": case "ArrowDown": next = Math.max(index - 1, 0); break;
      case "ArrowRight": case "ArrowUp": next = Math.min(index + 1, last); break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (next !== index) onChange(next);
  }

  const stars = useMemo(
    () => starField(Math.round(22 * settings.starDensity), settings.particleGlyph),
    [settings.starDensity, settings.particleGlyph],
  );
  useLayoutEffect(() => {
    if (!track.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
    observer.observe(track.current);
    return () => observer.disconnect();
  }, []);

  const flights = useRef<CSSAnimation[]>([]);
  useLayoutEffect(() => {
    flights.current = (track.current?.getAnimations?.({ subtree: true }) ?? [])
      .filter((a): a is CSSAnimation => "animationName" in a && String(a.animationName).startsWith("em-flight"));
  }, [stars, settings.effectDepth]);

  useLayoutEffect(() => {
    const speed = Math.max(0.55, 3 * position - 1) * settings.orbitSpeed / 2;
    const depth = clamp01(3 * position - 2);
    const farSpeed = speed * (0.32 + 0.28 * depth ** 2 * (3 - 2 * depth));
    for (const a of flights.current) {
      const rate = a.animationName === "em-flight-far" ? farSpeed : speed;
      if (a.playbackRate !== rate) a.playbackRate = rate;
    }
  }, [position, settings.orbitSpeed, stars, settings.effectDepth]);

  const previous = useRef(visible);
  const [burst, setBurst] = useState(0);
  useLayoutEffect(() => {
    if (settings.effectBurst && settings.playMotion && previous.current < last && visible === last) {
      setBurst((n) => n + 1);
    }
    previous.current = visible;
  }, [visible, last, settings.effectBurst, settings.playMotion]);

  if (last < 0) return null;
  const energy = clamp01((3 * position - 1) / 2);
  const progress = last > 1 ? clamp01((position * last - 1) / (last - 1)) : position;
  const lower = Math.floor(position * last);
  const color = (i: number) => levelColor(levels, i, settings) || settings.startColor;
  const fillColor = lower === last ? color(last)
    : `color-mix(in srgb, ${color(lower)}, ${color(lower + 1)} ${(position * last - lower) * 100}%)`;

  return (
    <div
      ref={track}
      className="effort-manual-track"
      role="slider"
      tabIndex={last ? 0 : -1}
      aria-disabled={!last}
      aria-label={t("推理强度")}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={visible}
      aria-valuetext={levels[visible]?.name}
      data-grab={preview !== null || undefined}
      data-shape={settings.particleShape}
      data-twinkle={settings.effectTwinkle || undefined}
      data-paused={!settings.playMotion || offscreen || !energy || undefined}
      style={{
        "--em-size": `${diameter}px`,
        "--em-x": position,
        "--em-tone": color(visible),
        "--em-color": fillColor,
        "--em-start": settings.startColor,
        "--em-mid": settings.midColor,
        "--em-end": settings.endColor,
        "--em-energy": energy,
        "--em-progress": progress,
        "--em-star-size": settings.starSize / 0.8,
      } as React.CSSProperties}
      onPointerDown={(e) => {
        if (!last || drag.current || e.button !== 0 || !e.isPrimary) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // The OS can revoke a touch before its pointerdown handler runs.
          return;
        }
        drag.current = { pointerId: e.pointerId, index: null };
        follow(e);
      }}
      onPointerMove={follow}
      onPointerUp={(e) => { if (e.pointerId === drag.current?.pointerId) end(true); }}
      onPointerCancel={(e) => { if (e.pointerId === drag.current?.pointerId) cancel(); }}
      onLostPointerCapture={(e) => { if (e.pointerId === drag.current?.pointerId) cancel(); }}
      onKeyDown={keyDown}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="em-field" aria-hidden="true">
        <span className="em-fill" />
        {settings.effectDepth && distantStars}
        {settings.effectMeteor && <span className="em-meteor" />}
        {stars}
        {burst > 0 && settings.effectBurst && settings.playMotion && (
          <span className="em-burst" key={burst}>
            {[-2, -1, 0, 1, 2].map((i) => <i key={i} style={{
              "--dx": `${-42 + Math.abs(i) * 12}px`, "--dy": `${i * 5}px`,
            } as React.CSSProperties} />)}
          </span>
        )}
      </div>
      <div className="em-range" aria-hidden="true">
        {settings.showTicks && levels.map((level, i) => (
          <span key={level.id} className="em-tick"
            data-passed={i <= visible ? settings.reachedTicks : undefined}
            style={{ left: `${fraction(i, last) * 100}%` }}
          />
        ))}
        <span className="em-knob" />
      </div>
    </div>
  );
});
