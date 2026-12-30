import React, { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Upload, X } from "lucide-react";
import type {
  DesktopState,
  DockIconTone,
  DockIconsPayload,
  LogoSeries,
} from "../types";
import { StarkIcon } from "./StarkLogo";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { useI18n } from "../i18n";

interface DockIconSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
}

const OFFICIAL_DOCK_META: Array<{
  id: string;
  series: LogoSeries;
  labelKey: string;
  folder: string;
}> = [
  { id: "builtin:si", series: "si", labelKey: "Si✦ 硅星", folder: "02-si-silicon-star" },
  { id: "builtin:crest", series: "crest", labelKey: "S\\✦ 锐棱", folder: "01-crest-S-slash-star" },
  { id: "builtin:s-star", series: "s-star", labelKey: "S✦ 星标", folder: "03-s-star-minimal" },
  { id: "builtin:wordmark", series: "wordmark", labelKey: "S.T.A.R.K.", folder: "00-full-wordmark" },
];

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Formats any user-uploaded image (PNG/JPG/WebP/SVG/ICNS) into a crisp
 * 1024x1024 macOS HIG-compliant Dock PNG:
 * - Full-bleed opaque images are center-cropped into Apple's exact 824x824
 *   squircle (100px transparent padding, 185px radius, soft drop shadow).
 * - Pre-padded transparent macOS icons retain their native padding.
 * - Tight transparent logos/mascots are aspect-fitted inside the 824x824 safe box.
 */
export async function formatMacOsDockIconPng(srcDataUrl: string): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Image decode failed"));
    el.src = srcDataUrl;
  });

  const rawW = img.naturalWidth || img.width || 1024;
  const rawH = img.naturalHeight || img.height || 1024;

  // Probe alpha on a small aspect-preserving canvas
  const probeScale = Math.min(256 / rawW, 256 / rawH);
  const pw = Math.max(4, Math.round(rawW * probeScale));
  const ph = Math.max(4, Math.round(rawH * probeScale));
  const probe = document.createElement("canvas");
  probe.width = pw;
  probe.height = ph;
  const pctx = probe.getContext("2d");
  if (!pctx) throw new Error("Canvas context unavailable");
  pctx.drawImage(img, 0, 0, pw, ph);
  const pixels = pctx.getImageData(0, 0, pw, ph).data;

  const alphaAt = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(pw - 1, x));
    const cy = Math.max(0, Math.min(ph - 1, y));
    return pixels[(cy * pw + cx) * 4 + 3];
  };

  const inset = Math.min(2, Math.floor(Math.min(pw, ph) / 4));
  const cornersOpaque =
    alphaAt(inset, inset) > 235 &&
    alphaAt(pw - 1 - inset, inset) > 235 &&
    alphaAt(inset, ph - 1 - inset) > 235 &&
    alphaAt(pw - 1 - inset, ph - 1 - inset) > 235;

  let minX = pw;
  let minY = ph;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      if (pixels[(y * pw + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const outSize = 1024;
  const pad = 100;
  const tile = 824;
  const radius = 185;

  const canvas = document.createElement("canvas");
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (cornersOpaque) {
    // Full-bleed image -> macOS HIG 824x824 squircle with soft elevation shadow
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = "#000000";
    drawRoundedRectPath(ctx, pad, pad, tile, tile, radius);
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, pad, pad, tile, tile, radius);
    ctx.clip();
    const coverScale = Math.max(tile / rawW, tile / rawH);
    const dw = rawW * coverScale;
    const dh = rawH * coverScale;
    const dx = pad + (tile - dw) / 2;
    const dy = pad + (tile - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  } else {
    const aspect = rawW / rawH;
    const hasValidBbox = maxX >= minX && maxY >= minY;
    const leftPad = hasValidBbox ? minX / pw : 0;
    const rightPad = hasValidBbox ? (pw - 1 - maxX) / pw : 0;
    const topPad = hasValidBbox ? minY / ph : 0;
    const bottomPad = hasValidBbox ? (ph - 1 - maxY) / ph : 0;
    const alreadyMacPadded =
      aspect >= 0.9 &&
      aspect <= 1.1 &&
      leftPad >= 0.065 &&
      rightPad >= 0.065 &&
      topPad >= 0.065 &&
      bottomPad >= 0.065;

    if (alreadyMacPadded) {
      ctx.drawImage(img, 0, 0, outSize, outSize);
    } else {
      const fitScale = Math.min(tile / rawW, tile / rawH);
      const dw = rawW * fitScale;
      const dh = rawH * fitScale;
      const dx = pad + (tile - dw) / 2;
      const dy = pad + (tile - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
    }
  }

  return canvas.toDataURL("image/png");
}

export function readBrowserFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}

export const DockIconSection: React.FC<DockIconSectionProps> = ({
  desktopState,
  onUpdateState,
}) => {
  const { t } = useI18n();
  const [payload, setPayload] = useState<DockIconsPayload | null>(null);
  const [tone, setTone] = useState<DockIconTone>(desktopState.dockIconTone || "dark");
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadIcons = useCallback(async (toneOverride?: DockIconTone) => {
    try {
      const res = await window.stark.listDockIcons(toneOverride);
      setPayload(res);
      setTone(toneOverride || res.dockIconTone || "dark");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadIcons(desktopState.dockIconTone);
  }, [desktopState.dockIconTone, loadIcons]);

  const activeDockIconId = payload?.dockIconId || desktopState.dockIconId || "builtin:si";
  const customs = payload?.customs || [];

  const syncFromResponse = useCallback(
    (res: {
      ok: boolean;
      state?: DesktopState;
      payload?: DockIconsPayload;
      error?: string;
    }) => {
      if (!res.ok) {
        setErrorMsg(res.error || t("更新程序坞图标失败"));
        return;
      }
      setErrorMsg(null);
      if (res.payload) {
        setPayload(res.payload);
        setTone(res.payload.dockIconTone);
      }
      if (res.state) {
        onUpdateState({
          dockIconId: res.state.dockIconId,
          dockIconTone: res.state.dockIconTone,
          customDockIcons: res.state.customDockIcons,
        });
      }
    },
    [onUpdateState, t]
  );

  const handleSelectIcon = async (dockIconId: string) => {
    setErrorMsg(null);
    const res = await window.stark.applyDockIcon({
      dockIconId,
      dockIconTone: tone,
    });
    syncFromResponse(res);
  };

  const handleChangeTone = async (nextTone: DockIconTone) => {
    setTone(nextTone);
    setErrorMsg(null);
    const res = await window.stark.applyDockIcon({ dockIconTone: nextTone });
    syncFromResponse(res);
  };

  const processAndSaveUpload = async (name: string, rawDataUrl: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const formattedPng = await formatMacOsDockIconPng(rawDataUrl);
      const res = await window.stark.saveCustomDockIcon({
        name,
        pngDataUrl: formattedPng,
      });
      syncFromResponse(res);
    } catch (err: any) {
      setErrorMsg(err?.message || t("图片格式不受支持或解码失败"));
    } finally {
      setBusy(false);
    }
  };

  const handlePickUpload = async () => {
    if (busy) return;
    setErrorMsg(null);
    try {
      const picked = await window.stark.pickDockIconFile();
      if (!picked) return;
      if (picked.error || !picked.dataUrl) {
        setErrorMsg(picked.error || t("读取图片失败"));
        return;
      }
      await processAndSaveUpload(picked.name || "Custom Icon", picked.dataUrl);
    } catch (err: any) {
      setErrorMsg(err?.message || t("上传图标失败"));
    }
  };

  const handleDropFile = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (busy) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.size > 16 * 1024 * 1024) {
      setErrorMsg(t("图片文件超过 16 MB 上限"));
      return;
    }
    try {
      const dataUrl = await readBrowserFileAsDataUrl(file);
      const cleanName = file.name.replace(/\.[^.]+$/, "") || "Custom Icon";
      await processAndSaveUpload(cleanName, dataUrl);
    } catch (err: any) {
      setErrorMsg(err?.message || t("读取图片失败"));
    }
  };

  const handleDeleteCustom = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setErrorMsg(null);
    const res = await window.stark.deleteCustomDockIcon(id);
    syncFromResponse(res);
  };

  const builtinThumbMap = new Map<string, string | null>(
    (payload?.builtins || []).map((b) => [b.id, b.thumbDataUrl])
  );

  return (
    <section className="dock-section">
      <div className="dock-section-header">
        <div>
          <div className="settings-subhead" style={{ marginTop: 0, marginBottom: 4 }}>
            {t("程序坞图标")}
          </div>
          <div className="settings-row-desc">
            {t("默认使用 S.T.A.R.K. 官方图标，支持上传自定义图片并保存历史记录，随时点击切换")}
          </div>
        </div>
        <button
          type="button"
          className="btn-secondary dock-upload-header-btn"
          onClick={handlePickUpload}
          disabled={busy}
        >
          {busy ? <Loader2 size={13.5} className="spin" /> : <Upload size={13.5} />}
          <span>{busy ? t("处理中...") : t("上传图标")}</span>
        </button>
      </div>

      <div
        className={`dock-icon-panel ${dragOver ? "drag-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragOver(false);
        }}
        onDrop={handleDropFile}
      >
        {/* Official S.T.A.R.K. Dock Icons */}
        <div className="dock-icon-subbar">
          <span className="dock-icon-sublabel">{t("S.T.A.R.K. 官方图标")}</span>
          <PillSegmentedControl<DockIconTone>
            size="sm"
            value={tone}
            onChange={handleChangeTone}
            options={[
              { value: "dark", label: t("深色") },
              { value: "light", label: t("浅色") },
              { value: "highlight", label: t("科技蓝") },
            ]}
          />
        </div>

        <div className="dock-icon-grid">
          {OFFICIAL_DOCK_META.map((item) => {
            const selected = activeDockIconId === item.id;
            const thumb = builtinThumbMap.get(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={`dock-icon-tile ${selected ? "active" : ""}`}
                onClick={() => handleSelectIcon(item.id)}
                title={`${t(item.labelKey)} (${item.folder})`}
              >
                {selected && (
                  <span className="dock-icon-check" aria-hidden="true">
                    <Check size={10.5} strokeWidth={3} />
                  </span>
                )}
                <div className="dock-icon-preview">
                  {thumb ? (
                    <img src={thumb} alt={item.labelKey} className="dock-icon-img" draggable={false} />
                  ) : (
                    <StarkIcon
                      size={50}
                      withTile
                      series={item.series}
                      variant={tone === "highlight" ? "highlight" : "auto"}
                      theme={tone === "light" ? "light" : "dark"}
                    />
                  )}
                </div>
                <span className="dock-icon-label">{t(item.labelKey)}</span>
              </button>
            );
          })}
        </div>

        <div className="dock-icon-divider" />

        {/* Custom Uploaded Dock Icons History */}
        <div className="dock-icon-subbar">
          <div className="dock-icon-sublabel-group">
            <span className="dock-icon-sublabel">{t("历史上传图标")}</span>
            {customs.length > 0 && <span className="dock-icon-count">{customs.length}</span>}
          </div>
          <span className="dock-icon-hint">{t("支持 PNG / JPG / WebP / SVG / ICNS，自动适配 macOS 程序坞尺寸")}</span>
        </div>

        {customs.length === 0 ? (
          <div className="dock-icon-history-empty">
            {t("暂无历史上传图标，点击右上角「上传图标」或拖入图片后将保存在这里供随时切换")}
          </div>
        ) : (
          <div className="dock-icon-grid">
            {customs.map((item) => {
              const selected = activeDockIconId === item.id;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  className={`dock-icon-tile dock-icon-custom-tile ${selected ? "active" : ""}`}
                  onClick={() => handleSelectIcon(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectIcon(item.id);
                    }
                  }}
                  title={item.name}
                >
                  <button
                    type="button"
                    className="dock-icon-remove-btn"
                    title={t("删除此图标")}
                    aria-label={t("删除此图标")}
                    onClick={(e) => handleDeleteCustom(e, item.id)}
                  >
                    <X size={11} strokeWidth={2.4} />
                  </button>
                  {selected && (
                    <span className="dock-icon-check" aria-hidden="true">
                      <Check size={10.5} strokeWidth={3} />
                    </span>
                  )}
                  <div className="dock-icon-preview">
                    <img src={item.thumbDataUrl} alt={item.name} className="dock-icon-img" draggable={false} />
                  </div>
                  <span className="dock-icon-label">{item.name}</span>
                </div>
              );
            })}
          </div>
        )}

        {errorMsg && <div className="dock-icon-error">{errorMsg}</div>}
      </div>
    </section>
  );
};
