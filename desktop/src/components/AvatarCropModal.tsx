import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { useI18n } from "../i18n";

interface AvatarCropModalProps {
  open: boolean;
  imageSrc: string | null;
  onCancel: () => void;
  onSave: (croppedDataUrl: string) => void;
}

const STAGE_SIZE = 248;
const OUTPUT_SIZE = 512;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  open,
  imageSrc,
  onCancel,
  onSave,
}) => {
  const { t } = useI18n();
  const maskId = `crop-mask-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOriginRef = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!open || !imageSrc) return;
    let alive = true;
    setZoom(1);
    setOffset({ x: 0, y: 0 });

    const probe = new Image();
    probe.onload = () => {
      if (!alive) return;
      setNatSize({
        w: probe.naturalWidth || STAGE_SIZE,
        h: probe.naturalHeight || STAGE_SIZE,
      });
    };
    probe.src = imageSrc;
    if (probe.complete && probe.naturalWidth > 0) {
      setNatSize({ w: probe.naturalWidth, h: probe.naturalHeight });
    }
    return () => {
      alive = false;
    };
  }, [open, imageSrc]);

  const getBaseScale = useCallback((w: number, h: number) => {
    if (!w || !h) return 1;
    return Math.max(STAGE_SIZE / w, STAGE_SIZE / h);
  }, []);

  const clampOffset = useCallback(
    (x: number, y: number, z: number, w: number, h: number) => {
      const effW = w || STAGE_SIZE;
      const effH = h || STAGE_SIZE;
      const scale = getBaseScale(effW, effH) * z;
      const drawW = effW * scale;
      const drawH = effH * scale;
      const maxX = Math.max(0, (drawW - STAGE_SIZE) / 2);
      const maxY = Math.max(0, (drawH - STAGE_SIZE) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, x)),
        y: Math.min(maxY, Math.max(-maxY, y)),
      };
    },
    [getBaseScale]
  );

  const updateZoom = useCallback(
    (nextZoomRaw: number) => {
      const nextZ = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoomRaw.toFixed(3))));
      setZoom(nextZ);
      setOffset((prev) => clampOffset(prev.x, prev.y, nextZ, natSize.w, natSize.h));
    },
    [clampOffset, natSize.w, natSize.h]
  );

  const handleConfirm = useCallback(() => {
    const img = imgRef.current;
    if (!img || !natSize.w || !natSize.h) {
      if (imageSrc) onSave(imageSrc);
      return;
    }
    const scale = getBaseScale(natSize.w, natSize.h) * zoom;
    const drawW = natSize.w * scale;
    const drawH = natSize.h * scale;
    // Top-left of image relative to stage [0..STAGE_SIZE]
    const imgLeft = (STAGE_SIZE - drawW) / 2 + offset.x;
    const imgTop = (STAGE_SIZE - drawH) / 2 + offset.y;

    const sx = Math.max(0, -imgLeft / scale);
    const sy = Math.max(0, -imgTop / scale);
    const sw = Math.min(natSize.w - sx, STAGE_SIZE / scale);
    const sh = Math.min(natSize.h - sy, STAGE_SIZE / scale);

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      if (imageSrc) onSave(imageSrc);
      return;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    onSave(canvas.toDataURL("image/png"));
  }, [getBaseScale, imageSrc, natSize.h, natSize.w, offset.x, offset.y, onSave, zoom]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      if (e.key === "Enter") handleConfirm();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel, handleConfirm]);

  if (!open || !imageSrc) return null;

  const effNatW = natSize.w || STAGE_SIZE;
  const effNatH = natSize.h || STAGE_SIZE;
  const scale = getBaseScale(effNatW, effNatH) * zoom;
  const drawW = effNatW * scale;
  const drawH = effNatH * scale;

  return (
    <div className="modal-backdrop" style={{ zIndex: 320 }} onClick={onCancel}>
      <div className="avatar-crop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="avatar-crop-header">
          <span className="avatar-crop-title">{t("调整您的图片")}</span>
          <button
            type="button"
            className="profile-modal-close"
            onClick={onCancel}
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>

        <div className="avatar-crop-body">
          <div
            className={`avatar-crop-stage ${dragging ? "dragging" : ""}`}
            style={{ width: STAGE_SIZE, height: STAGE_SIZE }}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
              dragOriginRef.current = {
                px: e.clientX,
                py: e.clientY,
                ox: offset.x,
                oy: offset.y,
              };
            }}
            onPointerMove={(e) => {
              if (!dragOriginRef.current) return;
              const dx = e.clientX - dragOriginRef.current.px;
              const dy = e.clientY - dragOriginRef.current.py;
              setOffset(
                clampOffset(
                  dragOriginRef.current.ox + dx,
                  dragOriginRef.current.oy + dy,
                  zoom,
                  natSize.w,
                  natSize.h
                )
              );
            }}
            onPointerUp={(e) => {
              if (dragOriginRef.current) {
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }
              dragOriginRef.current = null;
              setDragging(false);
            }}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.12 : -0.12;
              updateZoom(zoom + delta);
            }}
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Avatar preview"
              draggable={false}
              className="avatar-crop-img"
              style={{
                width: `${drawW}px`,
                height: `${drawH}px`,
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              }}
              onLoad={(e) => {
                const el = e.currentTarget;
                if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                  setNatSize({ w: el.naturalWidth, h: el.naturalHeight });
                }
              }}
            />

            {/* Codex-style translucent corner veil + crisp circle cutout */}
            <svg
              className="avatar-crop-overlay"
              width={STAGE_SIZE}
              height={STAGE_SIZE}
              viewBox={`0 0 ${STAGE_SIZE} ${STAGE_SIZE}`}
              aria-hidden="true"
            >
              <defs>
                <mask id={maskId}>
                  <rect width={STAGE_SIZE} height={STAGE_SIZE} fill="#ffffff" />
                  <circle cx={STAGE_SIZE / 2} cy={STAGE_SIZE / 2} r={STAGE_SIZE / 2 - 1} fill="#000000" />
                </mask>
              </defs>
              <rect
                width={STAGE_SIZE}
                height={STAGE_SIZE}
                className="avatar-crop-veil"
                mask={`url(#${maskId})`}
              />
              <circle
                cx={STAGE_SIZE / 2}
                cy={STAGE_SIZE / 2}
                r={STAGE_SIZE / 2 - 1}
                fill="none"
                className="avatar-crop-ring"
                strokeWidth="1.5"
              />
            </svg>
          </div>

          <div className="avatar-crop-zoom-row">
            <button
              type="button"
              className="avatar-crop-step-btn"
              onClick={() => updateZoom(zoom - 0.15)}
              disabled={zoom <= MIN_ZOOM}
              title="缩小"
            >
              <Minus size={14} />
            </button>
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              onChange={(e) => updateZoom(Number(e.target.value))}
              className="avatar-crop-slider"
              aria-label="缩放图片"
            />
            <button
              type="button"
              className="avatar-crop-step-btn"
              onClick={() => updateZoom(zoom + 0.15)}
              disabled={zoom >= MAX_ZOOM}
              title="放大"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="avatar-crop-footer">
          <button type="button" className="avatar-crop-cancel-btn" onClick={onCancel}>
            {t("取消")}
          </button>
          <button type="button" className="avatar-crop-save-btn" onClick={handleConfirm}>
            {t("保存")}
          </button>
        </div>
      </div>
    </div>
  );
};
