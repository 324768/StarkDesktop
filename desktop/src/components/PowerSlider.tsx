import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { Settings2 } from "lucide-react";
import type { ModelOption } from "../types";
import { useI18n } from "../i18n";
import { EffortTrack } from "./effort/EffortTrack";
import { effortAfterSwitch, effortCatalog } from "./effort/levels";
import { levelColor, normalizeSliderSettings, type EffortLevel } from "./effort/settings";
import { SliderDialog, SliderPreferences } from "./effort/SliderPreferences";

const CARD_W = 292;
const TIP_W = 300;
const QUOTA_HINT = "使用额度消耗更快";
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const MODEL_BLURBS: Array<[string, string]> = [
  ["grok47", "前沿旗舰推理模型，适合复杂代码架构、多步排错与深度推理"],
  ["grok46", "高性能推理与编程模型，兼顾响应速度与复杂工程质量"],
  ["grok4", "长思维链推理模型，适合代码分析与多轮工具调用"],
  ["grok", "S.T.A.R.K. 引擎接入模型，擅长代码推理与工具协作"],
  ["deepseekv4pro", "DeepSeek V4 旗舰，智能体与复杂任务更强"],
  ["deepseek", "DeepSeek 系列，中文与代码表现均衡"],
  ["claude", "Anthropic Claude 系列，长上下文与工程编写稳定"],
  ["gpt", "OpenAI GPT 系列，通用推理与代码生成"],
];

function modelBlurb(model: ModelOption): string {
  const key = `${model.modelId}|${model.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "");
  for (const [needle, blurb] of MODEL_BLURBS) {
    if (key.includes(needle)) return blurb;
  }
  if (model.description && /[\u4e00-\u9fa5]/.test(model.description)) {
    return model.description;
  }
  return model.description || "通用对话与编程模型，具体能力以当前后端配置为准";
}

const LightningSvg: React.FC<{ filled?: boolean; size?: number }> = ({ filled = false, size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M9.2 1.6 3.4 9.1h3.6l-1 5.3 6-7.6H8.3l.9-5.2Z"
      stroke="currentColor"
      strokeWidth={filled ? "1.1" : "1.25"}
      strokeLinejoin="round"
      fill={filled ? "currentColor" : "none"}
    />
  </svg>
);

const ResetSvg: React.FC = () => (
  <svg width={16} height={16} viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <path
      d="M7.52 3.6A5.6 5.6 0 1 1 3.92 6.66"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <path
      d="M4.92 8.96 3.92 6.66 1.72 8.16"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface PowerSliderProps {
  models: ModelOption[];
  selectedModel: string;
  onSelectModel: (modelId: string, effort: string) => void;
  onEnableGoal?: () => void;
  sessionKey: string;
  reasoningEffort: string;
  onSelectReasoning: (effortValue: string, label: string) => void;
  subagentBoost: boolean;
  onToggleSubagentBoost: (next: boolean) => void;
  disabled?: boolean;
}

export const PowerSlider: React.FC<PowerSliderProps> = ({
  models,
  selectedModel,
  onSelectModel,
  sessionKey,
  onEnableGoal,
  reasoningEffort,
  onSelectReasoning,
  subagentBoost,
  onToggleSubagentBoost,
  disabled = false,
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"dial" | "models">("dial");
  const preferences = React.useContext(SliderPreferences);
  const settings = useMemo(() => normalizeSliderSettings(preferences?.settings), [preferences?.settings]);
  const [editing, setEditing] = useState(false);
  const [persistent, setPersistent] = useState(false);
  const [preview, setPreview] = useState<{ index: number; active: boolean; text: string } | null>(null);
  const [autoPreview, setAutoPreview] = useState<number | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; placedBelow: boolean } | null>(null);
  const [showQuota, setShowQuota] = useState(false);
  const [quotaTick, setQuotaTick] = useState(0);
  const [hovered, setHovered] = useState<{
    text: string;
    tipLeft?: number;
    tipRight?: number;
    tipMax?: number;
    tipTop: number;
  } | null>(null);

  const anchorRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const modelsRef = useRef<HTMLDivElement>(null);
  const measuredCardHRef = useRef<number>(126);
  const keyboardOpen = useRef(false);

  const activeModel = models.find((m) => m.modelId === selectedModel) || models[0];
  const fullModelName = activeModel?.name || selectedModel || t("选择模型");
  const compactModelName = fullModelName.split(" · ")[0].split("/").pop() || fullModelName;
  const catalog = useMemo(
    () => effortCatalog(activeModel, reasoningEffort, settings.showOff),
    [activeModel, reasoningEffort, settings.showOff]
  );
  const { manual, auto, selected, defaultLevel } = catalog;
  const isAuto = !!auto && selected === auto;
  const levels = useMemo(() => manual.map((l) => ({ ...l, name: t(l.name) })), [manual, t]);
  const total = levels.length;
  const trackSettings = useMemo(
    () => isAuto ? { ...settings, persistent: false, wheelTrack: false } : settings,
    [settings, isAuto]
  );
  const active = persistent && trackSettings.persistent;
  const index = isAuto ? Math.min(autoPreview ?? catalog.index, total - 1) : preview?.index ?? catalog.index;
  const shownPersistent = preview?.active ?? active;
  const currentLabel = isAuto ? "Auto" : preview?.text ?? (active ? "Persistent" : t(selected?.name || ""));
  const tone = isAuto ? "" : shownPersistent ? settings.persistentColor : levelColor(levels, index, settings);
  const isUltra = !isAuto && !shownPersistent && total >= 3 && index === total - 1;

  useLayoutEffect(() => {
    setPersistent(false);
    setPreview(null);
    setAutoPreview(null);
  }, [sessionKey, selectedModel, trackSettings.persistent]);

  useLayoutEffect(() => {
    if (!open || view !== "dial") setPreview(null);
    if (disabled) setOpen(false);
  }, [open, view, disabled]);

  function selectEffort(level?: EffortLevel) {
    setPersistent(false);
    setPreview(null);
    setAutoPreview(null);
    if (level && level.id !== reasoningEffort) onSelectReasoning(level.id, level.name);
  }

  function changeTrack(nextIndex: number, nextPersistent: boolean) {
    setPreview(null);
    if (isAuto) {
      setAutoPreview(nextIndex);
    } else if (nextPersistent) {
      // ∞ is local to this picker. Never write a synthetic effort to ACP.
      setPersistent(true);
      if (!active && settings.goalLink) onEnableGoal?.();
    } else {
      selectEffort(manual[nextIndex]);
    }
  }

  function openSettings() {
    setOpen(false);
    setEditing(true);
  }

  // Quota notice for 1.6s on reaching Ultra tier
  useEffect(() => {
    if (!open || !isUltra) {
      setShowQuota(false);
      return;
    }
    setShowQuota(true);
    setQuotaTick((n) => n + 1);
  }, [isUltra, open]);

  useEffect(() => {
    if (!showQuota) return;
    const t = setTimeout(() => setShowQuota(false), 1600);
    return () => clearTimeout(t);
  }, [showQuota, quotaTick]);

  const place = useCallback(() => {
    const anchor = anchorRef.current;
    const pop = popRef.current;
    if (!anchor || !pop) return;
    const rect = anchor.getBoundingClientRect();
    const width = pop.offsetWidth || CARD_W;
    const height = pop.offsetHeight || 126;
    if (view === "dial") measuredCardHRef.current = height;
    const left = clamp(rect.left + rect.width / 2 - width / 2, 8, Math.max(8, window.innerWidth - width - 8));
    let top = rect.top - 10 - (view === "models" ? measuredCardHRef.current : height);
    let placedBelow = false;
    if (top < 8) {
      top = Math.max(8, Math.min(window.innerHeight - height - 8, rect.bottom + 8));
      placedBelow = true;
    }
    setPos((prev) =>
      prev && prev.left === left && prev.top === top && prev.placedBelow === placedBelow
        ? prev
        : { left, top, placedBelow }
    );
  }, [view]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      setHovered(null);
      return;
    }
    place();
    if (keyboardOpen.current) {
      const target = view === "models"
        ? modelsRef.current?.querySelector<HTMLElement>(".ps-row")
        : popRef.current?.querySelector<HTMLElement>('[role="slider"], input[type="range"]')
          ?? popRef.current?.querySelector<HTMLElement>(".ps-segment");
      target?.focus({ preventScroll: true });
    }
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, place, view, total, !!auto, settings.persistent]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popRef.current?.contains(target) ||
        modelsRef.current?.contains(target) ||
        anchorRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setView("dial");
      setHovered(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (view === "models") setView("dial");
      else {
        setOpen(false);
        anchorRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, view]);

  const computeTipPlacement = (rowRect: DOMRect) => {
    const panel = modelsRef.current;
    if (!panel) return { tipLeft: 8, tipTop: 80, tipMax: TIP_W };
    const base = panel.getBoundingClientRect();
    const GAP = 5;
    const flip = base.right + GAP + TIP_W > window.innerWidth - 8;
    const room = flip ? Math.max(120, base.left - GAP - 8) : Math.max(120, window.innerWidth - 8 - (base.right + GAP));
    return {
      tipLeft: flip ? undefined : clamp(base.right + GAP, 8, Math.max(8, window.innerWidth - TIP_W - 8)),
      tipRight: flip ? Math.max(8, window.innerWidth - base.left + GAP) : undefined,
      tipMax: Math.min(340, Math.max(TIP_W, room)),
      tipTop: clamp(rowRect.top + rowRect.height / 2, 24, Math.max(24, window.innerHeight - 24)),
    };
  };

  return (
    <div className="ps-root">
      {editing && preferences && (
        <SliderDialog {...preferences} settings={settings} onClose={() => setEditing(false)} />
      )}
      <button
        ref={anchorRef}
        type="button"
        className={`ps-chip ${open ? "is-open" : ""} ${open && view === "models" ? "is-selecting" : ""}`}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        style={{ "--ps-tone": tone || "var(--text-muted)" } as React.CSSProperties}
        onContextMenu={(event) => {
          if (!disabled && preferences) {
            event.preventDefault();
            openSettings();
          }
        }}
        onClick={(event) => {
          keyboardOpen.current = event.detail === 0;
          setOpen((v) => !v);
          setView("dial");
        }}
        title={[activeModel?.name || selectedModel || t("默认"), currentLabel].filter(Boolean).join(" · ")}
      >
        {subagentBoost && <LightningSvg filled size={13.5} />}
        <span className="ps-chip-label">{fullModelName}</span>
        {currentLabel && <span className="ps-chip-effort">{currentLabel}</span>}
      </button>

      {open &&
        ReactDOM.createPortal(
          <div
            ref={popRef}
            className={`ps-pop ${view === "models" ? "is-models" : ""}`}
            role="dialog"
            aria-label={t("推理强度")}
            style={pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : { left: "-9999px", top: "0px" }}
          >
            <div className="ps-head">
              <button
                type="button"
                className={`ps-boost ${subagentBoost ? "is-on" : ""}`}
                aria-pressed={subagentBoost}
                onClick={() => onToggleSubagentBoost(!subagentBoost)}
                title={
                  subagentBoost
                    ? t("已开启：下一条消息优先考虑子智能体并行推进")
                    : t("开启子智能体加速偏好")
                }
              >
                <LightningSvg filled={subagentBoost} size={15} />
              </button>

              <button
                type="button"
                className={`ps-segment ${view === "models" ? "is-open" : ""}`}
                onClick={() => setView((v) => (v === "models" ? "dial" : "models"))}
              >
                <span className="ps-title" style={{ color: tone || undefined }}>{currentLabel || t("选择模型")}</span>
                <span className="ps-subwrap" data-notice={showQuota ? "true" : "false"}>
                  <span className="ps-quota" aria-hidden="true">
                    {t(QUOTA_HINT)}
                  </span>
                  <span className="ps-sub">
                    <span title={fullModelName}>{compactModelName}</span>
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="none">
                      <path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </span>
              </button>

              <button
                type="button"
                className="ps-reset"
                disabled={!defaultLevel || (!active && selected === defaultLevel)}
                onClick={() => selectEffort(defaultLevel)}
                title={t("恢复该模型的默认推理强度")}
              >
                <ResetSvg />
              </button>
              {preferences && (
                <button type="button" className="ps-settings" title={t("滑条设置")} aria-label={t("滑条设置")} onClick={openSettings}>
                  <Settings2 size={16} />
                </button>
              )}
            </div>

            {view === "dial" && (
              <>
                {auto && total > 0 && (
                  <button
                    type="button"
                    className="ps-auto"
                    aria-pressed={isAuto}
                    onClick={() => selectEffort(isAuto ? manual[index] : auto)}
                  >
                    {t(isAuto ? "切换到手动档位" : "使用自动档位")}
                  </button>
                )}
                {total > 0 ? (
                  <EffortTrack
                    key={JSON.stringify([sessionKey, selectedModel, isAuto, levels.map((l) => l.id)])}
                    levels={levels}
                    index={isAuto ? index : catalog.index}
                    persistent={active}
                    settings={trackSettings}
                    onPreview={(i, on, text, dragging) => setPreview(dragging ? { index: i, active: on, text } : null)}
                    onChange={changeTrack}
                    onSettings={preferences ? openSettings : undefined}
                  />
                ) : !isAuto && (
                  <div className="ps-unavailable">{t("当前模型不支持调节推理强度")}</div>
                )}
              </>
            )}
          </div>,
          document.body
        )}

      {open &&
        view === "models" &&
        ReactDOM.createPortal(
          <div
            ref={modelsRef}
            className="ps-models"
            role="dialog"
            aria-label={t("选择模型")}
            style={
              pos
                ? pos.placedBelow
                  ? {
                      left: `${pos.left}px`,
                      top: `${pos.top}px`,
                    }
                  : {
                      left: `${pos.left}px`,
                      bottom: `${window.innerHeight - (pos.top + measuredCardHRef.current)}px`,
                    }
                : { left: "-9999px", top: "0px" }
            }
          >
            <div className="ps-models-head">{t("选择模型")}</div>
            <div className="ps-models-body" onMouseLeave={() => setHovered(null)}>
              <div className="ps-group-head">
                <div className="ps-group-name">{t("默认")}</div>
                <div className="ps-group-sub">{t("后端实时可用模型")}</div>
              </div>
              {models.length === 0 ? (
                <div style={{ padding: "8px 10px", fontSize: 12, color: "var(--ps-dim)" }}>
                  {t("暂无可用模型（请先登录）")}
                </div>
              ) : (
                models.map((m) => {
                  const selected = m.modelId === selectedModel;
                  return (
                    <button
                      key={m.modelId}
                      type="button"
                      className="ps-row"
                      onClick={() => {
                        if (!selected) {
                          const next = effortAfterSwitch(catalog, m, settings.carryEffort, settings.showOff);
                          onSelectModel(m.modelId, next);
                        }
                        setView("dial");
                        setHovered(null);
                      }}
                      onMouseEnter={(e) => {
                        if (window.matchMedia?.("(hover: none)")?.matches) return;
                        const blurb = t(modelBlurb(m));
                        const rect = e.currentTarget.getBoundingClientRect();
                        setHovered({ text: blurb, ...computeTipPlacement(rect) });
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {m.name || m.modelId}
                      </span>
                      {selected && (
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                          <path d="M3.2 8.4l3.1 3.1 6.5-7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}

      {open &&
        view === "models" &&
        hovered &&
        ReactDOM.createPortal(
          <div
            className="ps-tip"
            style={
              {
                top: `${hovered.tipTop}px`,
                transform: "translateY(-50%)",
                left: hovered.tipLeft !== undefined ? `${hovered.tipLeft}px` : undefined,
                right: hovered.tipRight !== undefined ? `${hovered.tipRight}px` : undefined,
                "--ps-tip-max": `${hovered.tipMax || TIP_W}px`,
              } as React.CSSProperties
            }
          >
            {hovered.text}
          </div>,
          document.body
        )}
    </div>
  );
};
