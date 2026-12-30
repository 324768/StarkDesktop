import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface PillSegmentOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  title?: string;
}

interface PillSegmentedControlProps<T extends string = string> {
  options: Array<PillSegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  iconOnly?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Smooth sliding pill segmented control matching modern macOS / Codex capsule style.
 * Dynamically measures the active option's offsetLeft & offsetWidth and glides a
 * GPU-accelerated floating white pill thumb smoothly between selections.
 */
export function PillSegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  size = "md",
  iconOnly = false,
  className = "",
  style,
}: PillSegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [thumb, setThumb] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });
  const [animated, setAnimated] = useState(false);

  const measure = useCallback(() => {
    const activeEl = itemRefs.current[value];
    if (!activeEl) return;
    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    if (width <= 0) return;
    setThumb((prev) =>
      prev.left === left && prev.width === width && prev.visible
        ? prev
        : { left, width, visible: true }
    );
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, options]);

  useEffect(() => {
    if (!thumb.visible || animated) return;
    const raf = requestAnimationFrame(() => setAnimated(true));
    return () => cancelAnimationFrame(raf);
  }, [thumb.visible, animated]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(track);
    for (const opt of options) {
      const btn = itemRefs.current[opt.value];
      if (btn) ro.observe(btn);
    }
    return () => ro.disconnect();
  }, [measure, options]);

  return (
    <div
      ref={trackRef}
      role="tablist"
      className={`pill-seg-track ${size === "sm" ? "sm" : ""} ${iconOnly ? "icon-only" : ""} ${className}`}
      style={style}
    >
      {thumb.visible && (
        <span
          aria-hidden="true"
          className={`pill-seg-thumb ${animated ? "animated" : ""}`}
          style={{
            width: `${thumb.width}px`,
            transform: `translate3d(${thumb.left}px, 0, 0)`,
          }}
        />
      )}
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              itemRefs.current[opt.value] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            title={opt.title}
            className={`pill-seg-item ${active ? "active" : ""}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
