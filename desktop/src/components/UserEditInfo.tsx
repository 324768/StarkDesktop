import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import "./UserEditInfo.css";

export function UserEditInfo({ text, label }: { text: string; label: string }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"hover" | "focus" | "pinned" | null>(null);
  const open = mode !== null;

  useLayoutEffect(() => {
    const anchor = button.current;
    const bubble = tip.current;
    if (!open || !anchor || !bubble) return;
    const viewport = window.visualViewport;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const center = rect.left + rect.width / 2;
      const size = Math.min(320, width - 24);
      const left = Math.max(x + 12, Math.min(center - size / 2, x + width - size - 12));
      bubble.style.width = `${size}px`;
      bubble.style.left = `${left}px`;
      bubble.style.setProperty("--arrow-x", `${Math.min(size - 16, Math.max(16, center - left))}px`);
      const above = rect.top - y - 12;
      const below = y + height - rect.bottom - 12;
      bubble.style.setProperty("--tip-height", `${Math.max(above, below)}px`);
      const flip = above < bubble.offsetHeight && below > above;
      bubble.dataset.side = flip ? "below" : "above";
      bubble.style.top = `${flip ? rect.bottom + 2 : rect.top - bubble.offsetHeight - 2}px`;
    };
    place();
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) setMode(null);
    });
    visibility.observe(anchor);
    const controller = new AbortController();
    const { signal } = controller;
    window.addEventListener("scroll", place, { capture: true, signal });
    window.addEventListener("resize", place, { signal });
    viewport?.addEventListener("resize", place, { signal });
    viewport?.addEventListener("scroll", place, { signal });
    document.addEventListener("pointerdown", (event) => {
      const target = event.target as Node;
      if (!anchor.contains(target) && !bubble.contains(target)) setMode(null);
    }, { capture: true, signal });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.stopPropagation();
      event.preventDefault();
      setMode(null);
    }, { capture: true, signal });
    return () => {
      controller.abort();
      visibility.disconnect();
    };
  }, [open, text]);

  function leave(e: React.PointerEvent) {
    const next = e.relatedTarget;
    if (next instanceof Node && (button.current?.contains(next) || tip.current?.contains(next))) return;
    if (mode === "hover") setMode(null);
  }

  return (
    <>
      <button
        type="button" className="user-edit-info" ref={button} aria-label={label}
        aria-describedby={open ? id : undefined} aria-expanded={open}
        onPointerEnter={(e) => { if (e.pointerType === "mouse" && !open) setMode("hover"); }}
        onPointerLeave={leave}
        onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setMode("focus"); }}
        onBlur={() => setMode(null)}
        onClick={() => setMode((prev) => prev === "pinned" ? null : "pinned")}
      >
        <Info size={13} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div id={id} role="tooltip" ref={tip} className="user-edit-tooltip" onPointerLeave={leave}>
          <div>{text}</div>
        </div>,
        document.body
      )}
    </>
  );
}
