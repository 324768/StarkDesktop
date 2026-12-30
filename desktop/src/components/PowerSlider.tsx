import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import type { ModelOption, ModelReasoningOption } from "../types";
import { useI18n } from "../i18n";

const CARD_W = 262;
const CARD_PAD = 13;
const TRACK_H = 22;
const KNOB_D = 25;
const TRACK_INSET = TRACK_H / 2;
const TIP_W = 300;
const INK_SCALE = KNOB_D / 46;
const QUOTA_HINT = "使用额度消耗更快";
const DUST_GAP = 0.8;
const DUST_EDGE = 0.8;
const DUST_SHARE_TOTAL = 0.9;
const HYST_PX = 11;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const posAt = (ratio: number) =>
  `calc(${TRACK_INSET}px + (100% - ${TRACK_H}px) * ${ratio})`;

const CODEX_TIERS = [
  { short: "轻度", full: "快速思考", desc: "提供快速且深思熟虑的回复" },
  { short: "标准", full: "思考中", desc: "平衡思考时间与回复速度" },
  { short: "深度", full: "进阶思考", desc: "延长思考时间以处理复杂问题" },
  { short: "极高", full: "极高推理", desc: "适用于复杂问题的极高推理深度" },
  { short: "深入", full: "深度思考", desc: "针对高难度问题提供更深入的分析" },
];

const CODEX_TIER_BY_ID: Record<string, number> = {
  none: 0,
  min: 0,
  minimal: 0,
  low: 1,
  light: 1,
  standard: 2,
  medium: 2,
  normal: 2,
  high: 3,
  extended: 3,
  xhigh: 4,
  "x-high": 4,
  max: 4,
};

export function getChineseEffortLabel(effort: ModelReasoningOption | undefined, idx: number, total: number): string {
  const id = String(effort?.value || effort?.id || "").toLowerCase();
  if (id === "ultra") return "Ultra";
  if (id === "max") return "Max";
  if (effort?.label && /[\u4e00-\u9fa5]/.test(effort.label)) return effort.label;
  let tier = CODEX_TIER_BY_ID[id];
  if (tier === undefined) {
    tier = clamp(total <= 1 ? 2 : Math.round((idx / Math.max(1, total - 1)) * 4), 0, 4);
  }
  return CODEX_TIERS[tier]?.short || effort?.label || id || "高";
}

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

function makeRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DustSpec {
  id: number;
  kind: "far" | "mid" | "near";
  style: React.CSSProperties;
}

function makeDust(seed: number): DustSpec[] {
  const random = makeRandom(seed);
  const between = (min: number, max: number) => min + random() * (max - min);
  const shuffle = <T,>(list: T[]): T[] => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };

  const H = TRACK_H;
  const W = CARD_W - CARD_PAD * 2;
  const x0 = H / 2;
  const x1 = Math.min(W - H / 2, W - TRACK_INSET - KNOB_D / 2);

  const specs = [
    { kind: "far" as const, count: 18, jitterCount: 8, size: [0.85, 1.6], drift: [2.2, 3.2], jitter: [0.6, 1.0], period: [3.4, 6.0], jitterPeriod: [1.4, 2.4], opacity: [0.3, 0.62] },
    { kind: "mid" as const, count: 4, jitterCount: 3, size: [1.8, 2.6], drift: [2.6, 3.6], jitter: [0.8, 1.3], period: [3.0, 5.2], jitterPeriod: [1.2, 2.0], opacity: [0.5, 0.72] },
    { kind: "near" as const, count: 2, jitterCount: 2, size: [3.0, 3.6], drift: [3.0, 4.0], jitter: [1.2, 1.8], period: [2.6, 4.4], jitterPeriod: [1.0, 1.8], opacity: [0.28, 0.43] },
  ];

  const raw: any[] = [];
  for (const spec of specs) {
    const flags = shuffle(Array.from({ length: spec.count }, (_, i) => i < spec.jitterCount));
    for (let i = 0; i < spec.count; i++) {
      const theta = (between(-25, 25) * Math.PI) / 180;
      raw.push({
        kind: spec.kind,
        size: between(spec.size[0], spec.size[1]),
        opacity: between(spec.opacity[0], spec.opacity[1]),
        ux: Math.cos(theta),
        uy: Math.sin(theta),
        vx: -Math.sin(theta),
        vy: Math.cos(theta),
        targetD: between(spec.drift[0], spec.drift[1]),
        targetJ: flags[i] ? between(spec.jitter[0], spec.jitter[1]) : 0,
        driftPeriod: between(spec.period[0], spec.period[1]),
        jitterPeriod: between(spec.jitterPeriod[0], spec.jitterPeriod[1]),
        tw: between(5.3, 9.1),
      });
    }
  }
  shuffle(raw);
  const cell = (x1 - x0) / raw.length;
  raw.forEach((p, i) => {
    p.id = i;
    p.x = x0 + (i + 0.5 + between(-0.15, 0.15)) * cell;
    p.y = between(4, H - 4);
  });

  return raw.map((p, i) => {
    const r = p.size / 2;
    let allowed = Infinity;
    for (let j = 0; j < raw.length; j++) {
      if (i === j) continue;
      const q = raw[j];
      const rq = q.size / 2;
      const slack = Math.hypot(p.x - q.x, p.y - q.y) - r - rq - DUST_GAP;
      const share = DUST_SHARE_TOTAL * (r / (r + rq));
      const budget = share * slack;
      if (budget < allowed) allowed = budget;
    }
    const edgeBudget = Math.min(p.x - x0, x1 - p.x, p.y, H - p.y) - r - DUST_EDGE;
    allowed = Math.max(0, Math.min(allowed, edgeBudget));
    const wanted = Math.hypot(p.targetD, p.targetJ);
    const scale = wanted > 0 ? Math.min(1, allowed / wanted) : 1;
    const D = p.targetD * scale;
    const J = p.targetJ * scale;
    const dx = p.ux * D;
    const dy = p.uy * D;
    const jx = p.vx * J;
    const jy = p.vy * J;

    return {
      id: p.id,
      kind: p.kind,
      style: {
        left: `${p.x.toFixed(2)}px`,
        top: `${p.y.toFixed(2)}px`,
        "--ps-size": `${p.size.toFixed(3)}px`,
        "--ps-o": p.opacity.toFixed(3),
        "--ps-o-low": (p.opacity * between(0.6, 0.78)).toFixed(3),
        "--ps-tw": `${p.tw.toFixed(3)}s`,
        "--ps-delay-tw": `${(-random() * p.tw).toFixed(3)}s`,
        "--dx": `${dx.toFixed(3)}px`,
        "--dy": `${dy.toFixed(3)}px`,
        "--ndx": `${(-dx).toFixed(3)}px`,
        "--ndy": `${(-dy).toFixed(3)}px`,
        "--jx": `${jx.toFixed(3)}px`,
        "--jy": `${jy.toFixed(3)}px`,
        "--rjx": `${(-0.22 * jx).toFixed(3)}px`,
        "--rjy": `${(-0.22 * jy).toFixed(3)}px`,
        "--ps-td": `${p.driftPeriod.toFixed(3)}s`,
        "--ps-tj": `${p.jitterPeriod.toFixed(3)}s`,
        "--ps-delay-d": `${(-random() * p.driftPeriod).toFixed(3)}s`,
        "--ps-delay-j": `${(-random() * p.jitterPeriod).toFixed(3)}s`,
      } as React.CSSProperties,
    };
  });
}

const ULTRA_DUST = makeDust(0x53a91f2d);

const INK_SPECS = [
  { angle: -95, radius: 49, size: 7.0, ink: "#20204f", delay: 0 },
  { angle: -63, radius: 46, size: 6.8, ink: "#21214b", delay: 14 },
  { angle: -30, radius: 52, size: 7.2, ink: "#242750", delay: 6 },
  { angle: -2, radius: 48, size: 7.0, ink: "#252851", delay: 22 },
  { angle: 38, radius: 51, size: 7.4, ink: "#20204f", delay: 10 },
  { angle: 86, radius: 45, size: 6.6, ink: "#21214b", delay: 28 },
  { angle: 163, radius: 47, size: 7.0, ink: "#242750", delay: 16 },
  { angle: 220, radius: 50, size: 7.2, ink: "#252851", delay: 4 },
];
const INK_START_RADIUS = 24;
const INK_START_DELAY = 70;
const INK_DURATION = 400;
const INK_TOTAL = INK_START_DELAY + INK_DURATION + 28;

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

const UltraLayer: React.FC = () => (
  <div className="ps-ultra" aria-hidden="true">
    <div className="ps-ultra-haze" />
    <div className="ps-aurora">
      <i className="a1" />
      <i className="a2" />
      <i className="a3" />
      <i className="a4" />
    </div>
    <div className="ps-stars">
      {ULTRA_DUST.map((p) => (
        <span key={p.id} className="ps-particle" style={p.style}>
          <span className="ps-drift">
            <span className="ps-jitter">
              <span className={`ps-star ps-star--${p.kind}`} />
            </span>
          </span>
        </span>
      ))}
    </div>
  </div>
);

const InkRing: React.FC<{ knobLeft: string; playKey: number }> = ({ knobLeft, playKey }) => (
  <div key={playKey} className="ps-ink-ring is-bursting" style={{ left: knobLeft }} aria-hidden="true">
    {INK_SPECS.map((spec, i) => {
      const angle = (spec.angle * Math.PI) / 180;
      const r0 = INK_START_RADIUS * INK_SCALE;
      const r1 = spec.radius * INK_SCALE;
      return (
        <span
          key={i}
          className="ps-ink-ray"
          style={
            {
              "--x0": `${(Math.cos(angle) * r0).toFixed(2)}px`,
              "--y0": `${(Math.sin(angle) * r0).toFixed(2)}px`,
              "--x1": `${(Math.cos(angle) * r1).toFixed(2)}px`,
              "--y1": `${(Math.sin(angle) * r1).toFixed(2)}px`,
              "--size": `${(spec.size * INK_SCALE).toFixed(2)}px`,
              "--ink": spec.ink,
              "--duration": `${INK_DURATION}ms`,
              "--delay": `${INK_START_DELAY + spec.delay}ms`,
            } as React.CSSProperties
          }
        />
      );
    })}
  </div>
);

interface PowerSliderProps {
  models: ModelOption[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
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
  reasoningEffort,
  onSelectReasoning,
  subagentBoost,
  onToggleSubagentBoost,
  disabled = false,
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"dial" | "models">("dial");
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [showQuota, setShowQuota] = useState(false);
  const [quotaTick, setQuotaTick] = useState(0);
  const [burstKey, setBurstKey] = useState(0);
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
  const trackRef = useRef<HTMLDivElement>(null);
  const dragIndexRef = useRef<number | null>(null);
  const measuredCardHRef = useRef<number>(126);
  const openedAtRef = useRef<number>(0);

  const activeModel = models.find((m) => m.modelId === selectedModel) || models[0] || null;
  // Sort efforts low -> high so rightmost is highest/Ultra (matching Codex power slider)
  const efforts = useMemo<ModelReasoningOption[]>(() => {
    const raw = activeModel?.reasoningEfforts || [];
    if (raw.length === 0) {
      return [
        { id: "low", value: "low", label: "标准" },
        { id: "medium", value: "medium", label: "深度" },
        { id: "high", value: "high", label: "极高", default: true },
        { id: "xhigh", value: "xhigh", label: "深入" },
      ];
    }
    const order = (v: string) => {
      const k = v.toLowerCase();
      if (k === "none" || k === "min" || k === "minimal") return 0;
      if (k === "low" || k === "light") return 1;
      if (k === "medium" || k === "standard" || k === "normal") return 2;
      if (k === "high") return 3;
      if (k === "xhigh" || k === "extended") return 4;
      if (k === "max") return 5;
      if (k === "ultra") return 6;
      return 3;
    };
    return [...raw].sort((a, b) => order(a.value || a.id) - order(b.value || b.id));
  }, [activeModel]);

  const total = efforts.length;
  const realIndex = Math.max(
    0,
    efforts.findIndex((e) => e.value === reasoningEffort || e.id === reasoningEffort)
  );
  const index = dragIndex !== null ? dragIndex : realIndex;
  const isUltra = total >= 3 && index === total - 1;
  const activeEffort = efforts[clamp(index, 0, Math.max(0, total - 1))];
  const defaultEffort =
    efforts.find((e) => e.default)?.value ||
    activeModel?.defaultReasoningEffort ||
    efforts[Math.min(2, total - 1)]?.value;

  const currentLabel = t(getChineseEffortLabel(activeEffort, index, total));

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

  // 8-dot indigo ink splash on reaching Ultra tier
  useEffect(() => {
    if (!open || !isUltra) {
      setBurstKey(0);
      return;
    }
    setBurstKey((n) => n + 1);
    const t = setTimeout(() => setBurstKey(0), INK_TOTAL);
    return () => clearTimeout(t);
  }, [isUltra, open]);

  const place = useCallback(() => {
    const anchor = anchorRef.current;
    const pop = popRef.current;
    if (!anchor || !pop) return;
    const rect = anchor.getBoundingClientRect();
    const width = pop.offsetWidth || CARD_W;
    const height = pop.offsetHeight || 126;
    if (view === "dial") measuredCardHRef.current = height;
    const left = clamp(rect.left + rect.width / 2 - width / 2, 8, Math.max(8, window.innerWidth - width - 8));
    let top = rect.top - 10 - height;
    if (top < 8) top = Math.min(window.innerHeight - height - 8, rect.bottom + 8);
    setPos((prev) => (prev && prev.left === left && prev.top === top ? prev : { left, top }));
  }, [view]);

  useLayoutEffect(() => {
    openedAtRef.current = performance.now();
    if (!open) {
      setPos(null);
      setHovered(null);
      return;
    }
    place();
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, place, view, total]);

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
      if (performance.now() - openedAtRef.current < 120) return;
      setOpen(false);
      setView("dial");
      setHovered(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (view === "models") setView("dial");
      else setOpen(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, view]);

  const levelPositionFromClientX = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track || total <= 1) return { pos: 0, pxPerLevel: 1 };
      const rect = track.getBoundingClientRect();
      const usable = Math.max(1, rect.width - TRACK_INSET * 2);
      const ratio = clamp((clientX - rect.left - TRACK_INSET) / usable, 0, 1);
      return { pos: ratio * (total - 1), pxPerLevel: usable / (total - 1) };
    },
    [total]
  );

  const commitEffortIndex = useCallback(
    (nextIdx: number) => {
      const clamped = clamp(nextIdx, 0, Math.max(0, total - 1));
      const target = efforts[clamped];
      if (!target) return;
      if (target.value !== reasoningEffort) {
        onSelectReasoning(target.value, getChineseEffortLabel(target, clamped, total));
      }
    },
    [efforts, total, reasoningEffort, onSelectReasoning]
  );

  const onTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || total <= 1) return;
    e.preventDefault();
    const { pos: p } = levelPositionFromClientX(e.clientX);
    const nextIdx = Math.round(p);
    dragIndexRef.current = nextIdx;
    if (total >= 3 && nextIdx === total - 1 && realIndex === total - 1) {
      setShowQuota(true);
      setQuotaTick((n) => n + 1);
    }
    setDragIndex(nextIdx);

    const onMove = (me: PointerEvent) => {
      const { pos: mp, pxPerLevel } = levelPositionFromClientX(me.clientX);
      const cur = dragIndexRef.current ?? nextIdx;
      const hyst = HYST_PX / Math.max(1, pxPerLevel);
      if (Math.abs(mp - cur) < 0.5 + hyst) return;
      const snapped = clamp(Math.round(mp), 0, total - 1);
      if (snapped === dragIndexRef.current) return;
      dragIndexRef.current = snapped;
      setDragIndex(snapped);
    };

    const onUp = (ue: PointerEvent) => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      const finalIdx = dragIndexRef.current ?? Math.round(levelPositionFromClientX(ue.clientX).pos);
      dragIndexRef.current = null;
      setDragIndex(null);
      commitEffortIndex(finalIdx);
    };

    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
  };

  const ratio = total > 1 ? index / (total - 1) : 0;
  const knobLeft = posAt(ratio);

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
      <button
        ref={anchorRef}
        type="button"
        className={`ps-chip ${open ? "is-open" : ""} ${open && view === "models" ? "is-selecting" : ""}`}
        disabled={disabled}
        onClick={() => {
          setOpen((v) => !v);
          setView("dial");
        }}
        title={`${activeModel?.name || selectedModel || t("默认")} · ${currentLabel}`}
      >
        {subagentBoost && <LightningSvg filled size={13.5} />}
        {open ? (
          <span className="ps-chip-label">{t("选择推理强度")}</span>
        ) : (
          <>
            <span className="ps-chip-label">{activeModel?.name || selectedModel || t("选择模型")}</span>
            <span className="ps-chip-effort">{currentLabel}</span>
          </>
        )}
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
                <span className={`ps-title ${isUltra ? "is-ultra" : ""}`}>{currentLabel}</span>
                <span className="ps-subwrap" data-notice={showQuota ? "true" : "false"}>
                  <span className="ps-quota" aria-hidden="true">
                    {t(QUOTA_HINT)}
                  </span>
                  <span className="ps-sub">
                    <span>{activeModel?.name || selectedModel || t("选择模型")}</span>
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="none">
                      <path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </span>
              </button>

              <button
                type="button"
                className="ps-reset"
                disabled={!defaultEffort || reasoningEffort === defaultEffort}
                onClick={() => {
                  if (!defaultEffort) return;
                  const defIdx = efforts.findIndex((e) => e.value === defaultEffort);
                  commitEffortIndex(defIdx >= 0 ? defIdx : 0);
                }}
                title={t("恢复该模型的默认推理强度")}
              >
                <ResetSvg />
              </button>
            </div>

            {view === "dial" && (
              <div
                ref={trackRef}
                className={`ps-track ${dragIndex !== null ? "is-dragging" : ""} ${total <= 1 ? "is-locked" : ""}`}
                role="slider"
                tabIndex={0}
                aria-label={t("推理强度")}
                aria-valuemin={1}
                aria-valuemax={total}
                aria-valuenow={index + 1}
                aria-valuetext={currentLabel}
                onPointerDown={onTrackPointerDown}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                    e.preventDefault();
                    commitEffortIndex(index - 1);
                  } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                    e.preventDefault();
                    commitEffortIndex(index + 1);
                  }
                }}
              >
                <div className="ps-fill" style={{ width: total > 0 ? knobLeft : "0px" }}>
                  {isUltra ? <UltraLayer /> : subagentBoost ? <div className="ps-fill-stars-soft" /> : null}
                </div>
                <div>
                  {efforts.map((item, i) => (
                    <span
                      key={item.value}
                      className={`ps-dot ${i <= index ? "is-passed" : ""}`}
                      style={{ left: posAt(total > 1 ? i / (total - 1) : 0) }}
                    />
                  ))}
                </div>
                {burstKey > 0 && <InkRing knobLeft={knobLeft} playKey={burstKey} />}
                {total > 0 && <div className="ps-knob" style={{ left: knobLeft }} />}
              </div>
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
            aria-label="选择模型"
            style={
              pos
                ? {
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
                        onSelectModel(m.modelId);
                        setView("dial");
                        setHovered(null);
                      }}
                      onMouseEnter={(e) => {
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
