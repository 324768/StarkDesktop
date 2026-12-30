import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Upload, X } from "lucide-react";
import type {
  DesktopState,
  EffectiveTheme,
  LogoSeries,
  LogoVariant,
  WelcomeLogosPayload,
} from "../types";
import { LOGO_SERIES_CATALOG, StarkAnimatedLogo, StarkIcon } from "./StarkLogo";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { useI18n } from "../i18n";

interface WelcomeLogoSectionProps {
  desktopState: DesktopState;
  effectiveTheme: EffectiveTheme;
  onUpdateState: (patch: Partial<DesktopState>) => void;
}

function readBrowserFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}

export const WelcomeLogoSection: React.FC<WelcomeLogoSectionProps> = ({
  desktopState,
  effectiveTheme,
  onUpdateState,
}) => {
  const { t } = useI18n();
  const [payload, setPayload] = useState<WelcomeLogosPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const initialScale = Math.max(35, Math.min(100, Number(desktopState.welcomeLogoScale ?? 100)));
  const [scaleDraft, setScaleDraft] = useState<number>(initialScale);
  const scaleSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const next = Math.max(35, Math.min(100, Number(desktopState.welcomeLogoScale ?? 100)));
    setScaleDraft(next);
  }, [desktopState.welcomeLogoScale]);

  useEffect(() => {
    return () => {
      if (scaleSaveTimerRef.current) window.clearTimeout(scaleSaveTimerRef.current);
    };
  }, []);

  const commitScale = useCallback(
    (nextVal: number) => {
      const clamped = Math.max(35, Math.min(100, Math.round(nextVal)));
      if (scaleSaveTimerRef.current) {
        window.clearTimeout(scaleSaveTimerRef.current);
        scaleSaveTimerRef.current = null;
      }
      onUpdateState({ welcomeLogoScale: clamped });
    },
    [onUpdateState]
  );

  const handleScaleInput = (nextVal: number) => {
    const clamped = Math.max(35, Math.min(100, Math.round(nextVal)));
    setScaleDraft(clamped);
    if (scaleSaveTimerRef.current) window.clearTimeout(scaleSaveTimerRef.current);
    scaleSaveTimerRef.current = window.setTimeout(() => {
      scaleSaveTimerRef.current = null;
      onUpdateState({ welcomeLogoScale: clamped });
    }, 100);
  };

  const scaleFactor = scaleDraft / 100;
  const sliderPct = ((scaleDraft - 35) / (100 - 35)) * 100;

  const activeLogoSeries: LogoSeries = desktopState.logoSeries || "si";

  const loadWelcomeLogos = useCallback(async () => {
    try {
      const res = await window.stark.listWelcomeLogos();
      setPayload(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadWelcomeLogos();
  }, [loadWelcomeLogos]);

  const customs = payload?.customs || [];
  const activeCustomId =
    payload !== null ? payload.welcomeLogoId : (desktopState.welcomeLogoId ?? null);
  const activeCustomItem = activeCustomId
    ? customs.find((c) => c.id === activeCustomId) || null
    : null;

  const syncFromResponse = useCallback(
    (res: {
      ok?: boolean;
      state?: DesktopState;
      payload?: WelcomeLogosPayload;
      error?: string;
    }) => {
      if (!res.ok) {
        setErrorMsg(res.error || t("更新新聊天 Logo 失败"));
        return;
      }
      setErrorMsg(null);
      if (res.payload) setPayload(res.payload);
      if (res.state) {
        onUpdateState({
          logoSeries: res.state.logoSeries,
          welcomeLogoId: res.state.welcomeLogoId ?? null,
          customWelcomeLogos: res.state.customWelcomeLogos || [],
        });
      }
    },
    [onUpdateState, t]
  );

  const handleSelectOfficialSeries = async (series: LogoSeries) => {
    setErrorMsg(null);
    const res = await window.stark.applyWelcomeLogo({
      welcomeLogoId: null,
      logoSeries: series,
    });
    syncFromResponse(res);
  };

  const handleSelectCustomLogo = async (id: string) => {
    setErrorMsg(null);
    const res = await window.stark.applyWelcomeLogo({ welcomeLogoId: id });
    syncFromResponse(res);
  };

  const handleSelectLogoVariant = (variant: LogoVariant) => {
    onUpdateState({ logoVariant: variant });
  };

  const handlePickUpload = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await window.stark.pickWelcomeLogoFile();
      if (!res || res.canceled) return;
      syncFromResponse(res);
    } catch (err: any) {
      setErrorMsg(err?.message || t("上传图标失败"));
    } finally {
      setBusy(false);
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
    setBusy(true);
    setErrorMsg(null);
    try {
      const dataUrl = await readBrowserFileAsDataUrl(file);
      const cleanName = file.name.replace(/\.[^.]+$/, "") || "Custom Logo";
      const res = await window.stark.saveWelcomeLogoData({
        name: cleanName,
        dataUrl,
      });
      syncFromResponse(res);
    } catch (err: any) {
      setErrorMsg(err?.message || t("读取图片失败"));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCustom = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setErrorMsg(null);
    const res = await window.stark.deleteCustomWelcomeLogo(id);
    syncFromResponse(res);
  };

  return (
    <section className="welcome-logo-section">
      <div className="dock-section-header" style={{ marginTop: 22 }}>
        <div>
          <div className="settings-subhead" style={{ marginTop: 0, marginBottom: 4 }}>
            {t("S.T.A.R.K. Logo 系列")}
          </div>
          <div className="settings-row-desc">
            {t("已完整收录 S.T.A.R.K. 全部 4 套品牌标志与动效，也可上传自定义图片作为新聊天页 Logo 并随时切换")}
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

      <div className="logo-series-grid">
        {LOGO_SERIES_CATALOG.map((item) => {
          const selected = !activeCustomId && activeLogoSeries === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`logo-series-card ${selected ? "active" : ""}`}
              onClick={() => handleSelectOfficialSeries(item.id)}
            >
              <div className="logo-series-card-top">
                <StarkIcon
                  size={44}
                  withTile
                  series={item.id}
                  variant={desktopState.logoVariant}
                  theme={effectiveTheme}
                />
                {selected && (
                  <span className="logo-series-check">
                    <Check size={11} strokeWidth={2.8} />
                  </span>
                )}
              </div>
              <div className="logo-series-name">{t(item.name)}</div>
              <div className="logo-series-sub">{t(item.subtitle)}</div>
              <div className="logo-series-folder">{item.folder}</div>
            </button>
          );
        })}
      </div>

      {/* Uploaded Icon History for New Chat Welcome Logo */}
      <div
        className={`dock-icon-panel ${dragOver ? "drag-over" : ""}`}
        style={{ marginTop: 12 }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragOver(false);
        }}
        onDrop={handleDropFile}
      >
        <div className="dock-icon-subbar">
          <div className="dock-icon-sublabel-group">
            <span className="dock-icon-sublabel">{t("历史上传图标")}</span>
            {customs.length > 0 && <span className="dock-icon-count">{customs.length}</span>}
          </div>
          <span className="dock-icon-hint">{t("支持 PNG / JPG / WebP / SVG / GIF，原样保留透明背景与动效")}</span>
        </div>

        {customs.length === 0 ? (
          <div className="dock-icon-history-empty">
            {t("暂无历史上传图标，点击右上角「上传图标」或拖入图片后将作为新聊天 Logo 保存在这里供随时切换")}
          </div>
        ) : (
          <div className="dock-icon-grid">
            {customs.map((item) => {
              const selected = activeCustomId === item.id;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  className={`dock-icon-tile dock-icon-custom-tile ${selected ? "active" : ""}`}
                  onClick={() => handleSelectCustomLogo(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectCustomLogo(item.id);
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
                    <img
                      src={item.dataUrl}
                      alt={item.name}
                      className="welcome-history-thumb-img"
                      draggable={false}
                    />
                  </div>
                  <span className="dock-icon-label">{item.name}</span>
                </div>
              );
            })}
          </div>
        )}

        {errorMsg && <div className="dock-icon-error">{errorMsg}</div>}
      </div>

      <div className="settings-row-line" style={{ marginTop: 14 }}>
        <div>
          <div className="settings-row-label">{t("S.T.A.R.K. 动态 Logo 效果")}</div>
          <div className="settings-row-desc">
            {activeLogoSeries === "wordmark"
              ? t("切换完整字标的收尾星标与科技蓝配色")
              : t("切换当前 Logo 系列的官方动效与高亮配色")}
          </div>
        </div>
        <PillSegmentedControl<LogoVariant>
          size="sm"
          value={desktopState.logoVariant}
          onChange={handleSelectLogoVariant}
          options={[
            { value: "auto", label: t("星落成点") },
            { value: "keepstar", label: t("保留四角星") },
            { value: "highlight", label: t("科技蓝高亮") },
          ]}
        />
      </div>

      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("新聊天 Logo 大小")}</div>
          <div className="settings-row-desc">
            {t("拖动滑块缩小或放大新聊天页面显示的 Logo（100% 为最大尺寸）")}
          </div>
        </div>
        <div className="welcome-scale-control">
          <input
            type="range"
            className="welcome-scale-slider"
            min={35}
            max={100}
            step={1}
            value={scaleDraft}
            style={{ "--slider-pct": `${sliderPct}%` } as React.CSSProperties}
            onChange={(e) => handleScaleInput(Number(e.target.value))}
            onPointerUp={() => commitScale(scaleDraft)}
            onKeyUp={() => commitScale(scaleDraft)}
            aria-label={t("新聊天 Logo 大小")}
          />
          <button
            type="button"
            className="welcome-scale-badge"
            onClick={() => {
              setScaleDraft(100);
              commitScale(100);
            }}
            title={scaleDraft < 100 ? t("点击恢复最大尺寸 (100%)") : t("当前已是最大尺寸")}
          >
            {scaleDraft}%
          </button>
        </div>
      </div>

      <div style={{ marginTop: 16 }} className="card-box">
        {activeCustomItem ? (
          <div className="welcome-logo-preview-custom">
            <img
              src={activeCustomItem.dataUrl}
              alt={activeCustomItem.name}
              className="welcome-custom-logo-img"
              style={{
                maxWidth: Math.round(280 * scaleFactor),
                maxHeight: Math.round(96 * scaleFactor),
                borderRadius: Math.max(6, Math.round(14 * scaleFactor)),
              }}
              draggable={false}
            />
          </div>
        ) : (
          <div
            style={{
              maxWidth: Math.round(440 * scaleFactor),
              margin: "0 auto",
              transition: "max-width 80ms ease-out",
            }}
          >
            <StarkAnimatedLogo
              theme={effectiveTheme}
              series={activeLogoSeries}
              variant={desktopState.logoVariant}
              showCardBackground
            />
          </div>
        )}
      </div>
    </section>
  );
};
