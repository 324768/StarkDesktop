import React, { useEffect, useRef, useState } from "react";
import { AudioLines, ChevronDown, SquarePen } from "lucide-react";
import type { CompanionAnimState, CompanionItem } from "../types";

const SPRITE_ROWS: Record<CompanionAnimState, { row: number; frames: number; fps: number }> = {
  idle: { row: 0, frames: 6, fps: 6 },
  waving: { row: 3, frames: 4, fps: 7 },
  jumping: { row: 4, frames: 5, fps: 8 },
  failed: { row: 5, frames: 8, fps: 7 },
  waiting: { row: 6, frames: 6, fps: 6 },
  running: { row: 7, frames: 8, fps: 9 },
};

/**
 * Detect exact Codex Pet spritesheet grid (8x9 v1 = 1536x1872, 8x11 v2 = 1536x2288,
 * or any scaled multiple of 192x208 cells) and find non-empty frame indices per row
 * so unused transparent cells never flicker.
 */
function analyzeSpritesheet(img: HTMLImageElement, colsHint = 8, rowsHint?: number) {
  const cols = Math.max(1, colsHint || 8);
  const cellW = img.naturalWidth / cols;
  const expectedCellH = cellW * (208 / 192);
  const inferredRows = expectedCellH > 0 ? Math.max(1, Math.round(img.naturalHeight / expectedCellH)) : 9;

  // Prefer inferred rows whenever naturalHeight aligns closely with 192x208 aspect (v1=9, v2=11)
  const aspectDelta = Math.abs(img.naturalHeight / inferredRows - expectedCellH) / (expectedCellH || 1);
  const totalRows =
    aspectDelta < 0.08
      ? inferredRows
      : rowsHint && rowsHint > 0
        ? rowsHint
        : inferredRows;

  const cellH = img.naturalHeight / totalRows;

  // Scan alpha channel on a tiny downsampled canvas to skip empty trailing cells
  const activeFramesByRow: number[][] = [];
  try {
    const sampleW = 16;
    const sampleH = 16;
    const probe = document.createElement("canvas");
    probe.width = sampleW;
    probe.height = sampleH;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    if (pctx) {
      for (let r = 0; r < totalRows; r++) {
        const frames: number[] = [];
        for (let c = 0; c < cols; c++) {
          pctx.clearRect(0, 0, sampleW, sampleH);
          pctx.drawImage(img, c * cellW, r * cellH, cellW, cellH, 0, 0, sampleW, sampleH);
          const data = pctx.getImageData(0, 0, sampleW, sampleH).data;
          let hasOpaque = false;
          for (let i = 3; i < data.length; i += 4) {
            if (data[i] > 16) {
              hasOpaque = true;
              break;
            }
          }
          if (hasOpaque) frames.push(c);
        }
        activeFramesByRow.push(frames);
      }
    }
  } catch {
    // ignore canvas readback errors
  }

  return { cols, totalRows, cellW, cellH, activeFramesByRow };
}

/**
 * Real HTML5 Canvas renderer for Codex Pet v1 (8x9) and v2 (8x11) sprite sheets
 * (192x208 cells, compatible with awesome-codex-pet, codex-pet-collection, petdex.dev).
 */
const SpritesheetCanvas: React.FC<{
  src: string;
  state: CompanionAnimState;
  columns?: number;
  rows?: number;
  size: number;
  animated?: boolean;
}> = ({ src, state, columns = 8, rows, size, animated = true }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const metaRef = useRef<ReturnType<typeof analyzeSpritesheet> | null>(null);
  const [loadSeq, setLoadSeq] = useState(0);

  useEffect(() => {
    let alive = true;
    const handleReady = (img: HTMLImageElement) => {
      if (!alive || !img.naturalWidth) return;
      imgRef.current = img;
      metaRef.current = analyzeSpritesheet(img, columns, rows);
      setLoadSeq((n) => n + 1);
    };
    const img = new Image();
    img.onload = () => handleReady(img);
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      handleReady(img);
    }
    return () => {
      alive = false;
      img.onload = null;
    };
  }, [src, columns, rows]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    const meta = metaRef.current;
    if (!canvas || !img || !meta || !img.naturalWidth || loadSeq === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { cols, totalRows, cellW, cellH, activeFramesByRow } = meta;

    const spec = SPRITE_ROWS[state] || SPRITE_ROWS.idle;
    let rowIdx = Math.min(spec.row, totalRows - 1);
    let frames = activeFramesByRow[rowIdx];

    // If the target row is empty on this pet, fall back cleanly to running-right (row 1) or idle (row 0)
    if (!frames || frames.length === 0) {
      if (state === "running" && activeFramesByRow[1]?.length) {
        rowIdx = 1;
        frames = activeFramesByRow[1];
      } else if (activeFramesByRow[0]?.length) {
        rowIdx = 0;
        frames = activeFramesByRow[0];
      } else {
        const count = Math.min(spec.frames, cols);
        frames = Array.from({ length: count }, (_, i) => i);
      }
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const aspect = cellW > 0 && cellH > 0 ? cellW / cellH : 192 / 208;
    const drawH = size;
    const drawW = Math.round(size * aspect);
    canvas.width = Math.round(drawW * dpr);
    canvas.height = Math.round(drawH * dpr);
    canvas.style.width = `${drawW}px`;
    canvas.style.height = `${drawH}px`;

    let stepIdx = 0;
    let rafId = 0;
    let lastTs = 0;
    const frameInterval = 1000 / spec.fps;

    const drawFrame = (colIdx: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, drawW, drawH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        img,
        colIdx * cellW,
        rowIdx * cellH,
        cellW,
        cellH,
        0,
        0,
        drawW,
        drawH
      );
    };

    drawFrame(frames[0] ?? 0);
    if (!animated || frames.length <= 1) return;

    const tick = (ts: number) => {
      if (!lastTs) lastTs = ts;
      if (ts - lastTs >= frameInterval) {
        lastTs = ts;
        stepIdx = (stepIdx + 1) % frames.length;
        drawFrame(frames[stepIdx]);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [loadSeq, src, state, columns, rows, size, animated]);

  return <canvas ref={canvasRef} className="companion-sprite-canvas" />;
};

export const CompanionEggIcon: React.FC<{ hatched: boolean; size?: number }> = ({
  hatched,
  size = 16,
}) =>
  hatched ? (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="companion-egg-icon hatched"
      aria-hidden="true"
    >
      <path d="M4.3 10.6L6.9 12.1L10 10.1L13.1 12.1L15.7 10.6C15.8 14.5 13.4 17.4 10 17.4C6.6 17.4 4.2 14.5 4.3 10.6Z" />
      <line x1="10" y1="2.9" x2="10" y2="6.2" className="companion-egg-ray" />
      <line x1="5.5" y1="4.8" x2="7.5" y2="7.2" className="companion-egg-ray" />
      <line x1="14.5" y1="4.8" x2="12.5" y2="7.2" className="companion-egg-ray" />
    </svg>
  ) : (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="companion-egg-icon"
      aria-hidden="true"
    >
      <path d="M10 2.6C6.6 2.6 4.4 7.3 4.4 11.4C4.4 15.1 6.7 17.5 10 17.5C13.3 17.5 15.6 15.1 15.6 11.4C15.6 7.3 13.4 2.6 10 2.6Z" />
      <circle cx="8.35" cy="11.1" r="0.95" fill="currentColor" stroke="none" />
      <circle cx="11.65" cy="11.1" r="0.95" fill="currentColor" stroke="none" />
    </svg>
  );

/**
 * Built-in crisp pixel-art companions matching Codex's original companion style
 * (S.T.A.R.K., Dewey, Fireball).
 */
const BuiltinPixelSvg: React.FC<{
  id: string;
  size: number;
  state: CompanionAnimState;
  animated?: boolean;
}> = ({ id, size, state, animated = true }) => {
  const animClass = animated ? `companion-pixel-anim state-${state}` : "";

  if (id === "dewey") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className={`companion-pixel-svg ${animClass}`}
        shapeRendering="crispEdges"
      >
        {/* Outline */}
        <path
          d="M11 2h2v2h1v2h2v2h1v2h1v5h-1v2h-2v1h-2v1h-2v-1H9v-1H7v-2H6v-5h1V8h1V6h2V4h1V2z"
          fill="#1b263b"
        />
        {/* Main droplet fill */}
        <path
          d="M11 4h2v2h1v2h2v2h1v5h-1v2h-2v1h-4v-1H8v-2H7v-5h1V8h2V6h1V4z"
          fill="#38bdf8"
        />
        {/* Highlight */}
        <rect x="9" y="7" width="2" height="2" fill="#bae6fd" />
        <rect x="8" y="9" width="1" height="3" fill="#e0f2fe" />
        {/* Lower shading */}
        <rect x="8" y="15" width="8" height="2" fill="#0284c7" />
        {/* Calm eyes */}
        <rect x="9" y="12" width="2" height="1" fill="#0f172a" />
        <rect x="13" y="12" width="2" height="1" fill="#0f172a" />
        {/* Blush */}
        <rect x="8" y="13" width="1" height="1" fill="#f9a8d4" />
        <rect x="15" y="13" width="1" height="1" fill="#f9a8d4" />
        {/* Little smile */}
        <rect x="11" y="14" width="2" height="1" fill="#0f172a" />
        {/* Little side hands */}
        <rect x="5" y="13" width="1" height="2" fill="#1b263b" />
        <rect x="18" y="13" width="1" height="2" fill="#1b263b" />
      </svg>
    );
  }

  if (id === "fireball") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className={`companion-pixel-svg ${animClass}`}
        shapeRendering="crispEdges"
      >
        {/* Flame crown */}
        <rect x="11" y="2" width="2" height="2" fill="#ea580c" />
        <rect x="10" y="4" width="4" height="2" fill="#f97316" />
        <rect x="9" y="6" width="6" height="2" fill="#fb923c" />
        <rect x="11" y="5" width="2" height="3" fill="#fde047" />
        {/* Head outline */}
        <rect x="7" y="8" width="10" height="8" fill="#431407" />
        {/* Face */}
        <rect x="8" y="9" width="8" height="6" fill="#fed7aa" />
        {/* Eyes */}
        <rect x="9" y="11" width="2" height="2" fill="#1c1917" />
        <rect x="13" y="11" width="2" height="2" fill="#1c1917" />
        <rect x="9" y="11" width="1" height="1" fill="#ffffff" />
        <rect x="13" y="11" width="1" height="1" fill="#ffffff" />
        {/* Mouth */}
        <rect x="11" y="13" width="2" height="1" fill="#c2410c" />
        {/* Body */}
        <rect x="8" y="16" width="8" height="4" fill="#ea580c" />
        <rect x="9" y="17" width="6" height="2" fill="#fb923c" />
        {/* Arms */}
        <rect x="6" y="16" width="2" height="2" fill="#9a3412" />
        <rect x="16" y="16" width="2" height="2" fill="#9a3412" />
        {/* Feet */}
        <rect x="9" y="20" width="2" height="2" fill="#431407" />
        <rect x="13" y="20" width="2" height="2" fill="#431407" />
      </svg>
    );
  }

  // Default: S.T.A.R.K. pixel terminal companion (inspired by classic Codex companion)
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`companion-pixel-svg ${animClass}`}
      shapeRendering="crispEdges"
    >
      {/* Cloud / helmet silhouette */}
      <rect x="8" y="3" width="8" height="2" fill="#1e293b" />
      <rect x="6" y="5" width="12" height="2" fill="#1e293b" />
      <rect x="5" y="7" width="14" height="8" fill="#1e293b" />
      <rect x="7" y="5" width="10" height="9" fill="#4f6ef7" />
      <rect x="6" y="7" width="12" height="7" fill="#6382ff" />
      <rect x="8" y="4" width="8" height="2" fill="#819bff" />
      {/* Visor screen */}
      <rect x="8" y="8" width="8" height="5" fill="#0f172a" />
      {/* Terminal prompt >_ */}
      <rect x="9" y="9" width="1" height="1" fill="#e2e8f0" />
      <rect x="10" y="10" width="1" height="1" fill="#e2e8f0" />
      <rect x="9" y="11" width="1" height="1" fill="#e2e8f0" />
      <rect x="12" y="11" width="3" height="1" fill="#38bdf8" />
      {/* Body */}
      <rect x="8" y="15" width="8" height="4" fill="#1e293b" />
      <rect x="9" y="15" width="6" height="3" fill="#4f6ef7" />
      {/* Arms */}
      <rect x="6" y="15" width="2" height="2" fill="#3b56d9" />
      <rect x="16" y="15" width="2" height="2" fill="#3b56d9" />
      {/* Legs */}
      <rect x="9" y="19" width="2" height="2" fill="#1e293b" />
      <rect x="13" y="19" width="2" height="2" fill="#1e293b" />
    </svg>
  );
};

export const CompanionPillBar: React.FC<{
  compact?: boolean;
  onCompose?: () => void;
  onVoice?: () => void;
  onMenu?: () => void;
  voiceActive?: boolean;
  menuOpen?: boolean;
}> = ({ compact = false, onCompose, onVoice, onMenu, voiceActive = false, menuOpen = false }) => {
  return (
    <div className={`companion-pill-bar ${compact ? "compact" : ""}`}>
      <button
        type="button"
        className="companion-pill-action"
        onClick={onCompose}
        disabled={!onCompose}
      >
        <SquarePen size={compact ? 14 : 16.5} strokeWidth={1.75} />
      </button>
      <span className="companion-pill-sep" />
      <button
        type="button"
        className={`companion-pill-action ${voiceActive ? "active" : ""}`}
        onClick={onVoice}
        disabled={!onVoice}
      >
        <AudioLines size={compact ? 14 : 16.5} strokeWidth={1.85} />
      </button>
      <span className="companion-pill-sep" />
      <button
        type="button"
        className={`companion-pill-action ${menuOpen ? "active" : ""}`}
        onClick={onMenu}
        disabled={!onMenu}
      >
        <ChevronDown size={compact ? 14 : 16.5} strokeWidth={1.8} />
      </button>
    </div>
  );
};

export const CompanionSprite: React.FC<{
  companion: CompanionItem | null | undefined;
  state?: CompanionAnimState;
  size?: number;
  animated?: boolean;
  onClick?: () => void;
}> = ({ companion, state = "idle", size = 96, animated = true, onClick }) => {
  if (!companion || companion.kind === "none") {
    return null;
  }

  return (
    <div
      className={`companion-sprite-wrap ${onClick ? "clickable" : ""}`}
      onClick={onClick}
      style={{ width: size, height: size }}
    >
      {companion.kind === "spritesheet" && companion.imageDataUrl ? (
        <SpritesheetCanvas
          key={companion.id}
          src={companion.imageDataUrl}
          state={state}
          columns={companion.columns || 8}
          rows={companion.rows}
          size={size}
          animated={animated}
        />
      ) : companion.kind === "image" && companion.imageDataUrl ? (
        <img
          key={companion.id}
          src={companion.imageDataUrl}
          alt={companion.displayName}
          className={`companion-image-sprite ${animated ? `state-${state}` : ""}`}
          style={{ maxWidth: size, maxHeight: size }}
          draggable={false}
        />
      ) : (
        <BuiltinPixelSvg key={companion.id} id={companion.id} size={size} state={state} animated={animated} />
      )}
    </div>
  );
};
