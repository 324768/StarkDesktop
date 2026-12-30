import React, { useEffect, useRef, useState } from "react";
import { Eraser, X } from "lucide-react";

interface SketchModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (savedPath: string) => void;
}

export const SketchModal: React.FC<SketchModalProps> = ({ open, onClose, onSave }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [color, setColor] = useState("#141414");

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  }, [open]);

  if (!open) return null;

  const getPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const handleDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    drawingRef.current = true;
    const p = getPos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
  };

  const handleMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = getPos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };

  const handleUp = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  };

  const handleSave = async () => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL("image/png");
    const res = await window.stark.saveSketch(dataUrl);
    if (res?.path) {
      onSave(res.path);
      onClose();
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <span style={{ fontWeight: 600, fontSize: 14 }}>绘制草图</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {["#141414", "#1677ff", "#dc2626", "#16a34a"].map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 999,
                  background: c,
                  border: color === c ? "2px solid var(--accent-blue)" : "1px solid var(--border-strong)",
                  cursor: "pointer",
                }}
              />
            ))}
            <button className="icon-btn" onClick={clearCanvas} title="清空画布">
              <Eraser size={14} />
            </button>
            <button className="icon-btn" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div style={{ padding: 14 }}>
          <canvas
            ref={canvasRef}
            width={520}
            height={320}
            onMouseDown={handleDown}
            onMouseMove={handleMove}
            onMouseUp={handleUp}
            onMouseLeave={handleUp}
            style={{
              width: "100%",
              height: 320,
              borderRadius: 10,
              border: "1px solid var(--border-strong)",
              cursor: "crosshair",
              display: "block",
            }}
          />
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            padding: "0 16px 14px",
          }}
        >
          <button className="btn-secondary" onClick={onClose}>
            取消
          </button>
          <button className="btn-primary" onClick={handleSave}>
            保存并附加到聊天
          </button>
        </div>
      </div>
    </div>
  );
};
