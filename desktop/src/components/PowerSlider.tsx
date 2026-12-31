import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { Check, Loader2, Search, Settings2, X } from "lucide-react";
import type { ModelOption } from "../types";
import { useI18n } from "../i18n";
import { EffortTrack } from "./effort/EffortTrack";
import { effortAfterSwitch, effortCatalog } from "./effort/levels";
import { levelColor, normalizeSliderSettings, type EffortLevel } from "./effort/settings";
import { SliderDialog, SliderPreferences } from "./effort/SliderPreferences";

const CARD_W = 292;
const LIST_H = 416;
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

const searchKey = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\s._/-]+/g, "");

function modelEntry(model: ModelOption, external: boolean) {
  const provider = model.providerId || "";
  const label = model.providerName || provider;
  const name = model.name || model.modelId;
  const suffix = " · " + label;
  const title = label && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
  let key = [name, model.modelId, label, provider].map(searchKey).join(" ");
  if (key.includes("deepseek")) key += " 深度求索 " + key.replaceAll("deepseek", "ds");
  return { model, external, provider, label, title, key };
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
  providerModels?: ModelOption[];
  onSwitchProvider?: (model: ModelOption) => Promise<boolean>;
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
  providerModels,
  onSwitchProvider,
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
  const [pos, setPos] = useState<React.CSSProperties>({ left: -9999, top: 0 });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const [switching, setSwitching] = useState<ModelOption | null>(null);
  const [switchError, setSwitchError] = useState(false);
  const listId = React.useId();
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
  const searchRef = useRef<HTMLInputElement>(null);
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

  // Keep alternatives out of the active ACP catalog until the user switches.
  const hasSwitch = !!onSwitchProvider;
  const entries = useMemo(() => {
    if (!open || view !== "models") return [];
    const items = models.map(model => modelEntry(model, false));
    if (hasSwitch && providerModels) {
      for (const model of providerModels) items.push(modelEntry(model, true));
    }
    return items;
  }, [open, view, models, providerModels, hasSwitch]);
  const providers = useMemo(() => new Map(entries.map(row => [row.provider, row.label || t("默认")])), [entries, t]);
  const matches = useMemo(() => {
    const terms = query.trim().split(/\s+/).map(searchKey).filter(Boolean);
    return entries.filter(row => (filter === null || row.provider === filter) && terms.every(term => row.key.includes(term)));
  }, [entries, filter, query]);
  const current = Math.min(cursor, matches.length - 1);

  useLayoutEffect(() => {
    if (open && view === "models") {
      setQuery("");
      setFilter(null);
      setSwitchError(false);
      setCursor(Math.max(0, models.findIndex(m => m.modelId === selectedModel)));
    }
    setHovered(null);
  }, [open, view]);

  useLayoutEffect(() => {
    if (current >= 0) document.getElementById(listId + "-" + current)?.scrollIntoView({ block: "nearest" });
  }, [current, matches, listId]);

  function updateSearch(value: string, provider = filter) {
    setQuery(value);
    setFilter(provider);
    setCursor(0);
    setHovered(null);
    setSwitchError(false);
  }

  async function pick(row: ReturnType<typeof modelEntry>) {
    if (disabled || switching) return;
    setHovered(null);
    const { model } = row;
    if (row.external) {
      if (!onSwitchProvider) return;
      setSwitching(model);
      setSwitchError(false);
      try {
        if (!await onSwitchProvider(model)) return;
        setOpen(false);
      } catch {
        setSwitchError(true);
        return;
      } finally {
        setSwitching(null);
      }
    } else if (model.modelId !== selectedModel) {
      const next = effortAfterSwitch(catalog, model, settings.carryEffort, settings.showOff);
      onSelectModel(model.modelId, next);
    }
    setView("dial");
  }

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
    const pop = view === "models" ? modelsRef.current : popRef.current;
    if (!anchor || !pop) return;
    const rect = anchor.getBoundingClientRect();
    const width = pop.offsetWidth || CARD_W;
    const height = view === "models" ? LIST_H : pop.scrollHeight + 2;
    const left = clamp(rect.left + rect.width / 2 - width / 2, 8, Math.max(8, window.innerWidth - width - 8));
    const above = rect.top - 18;
    const below = window.innerHeight - rect.bottom - 18;
    const down = above < height && below > above;
    const maxHeight = Math.min(view === "models" ? LIST_H : Infinity, window.innerHeight - 16,
      Math.max(172, down ? below : above));
    setPos(down
      ? { left, top: Math.min(rect.bottom + 10, window.innerHeight - maxHeight - 8), maxHeight }
      : { left, bottom: Math.min(window.innerHeight - rect.top + 10, window.innerHeight - maxHeight - 8), maxHeight });
  }, [view]);

  useLayoutEffect(() => {
    if (!open) {
      setPos({ left: -9999, top: 0 });
      setHovered(null);
      return;
    }
    place();
    if (keyboardOpen.current || (view === "models" && !window.matchMedia("(pointer: coarse)").matches)) {
      const target = view === "models"
        ? searchRef.current
        : popRef.current?.querySelector<HTMLElement>('[role="slider"], input[type="range"]')
          ?? popRef.current?.querySelector<HTMLElement>(".ps-segment");
      target?.focus({ preventScroll: true });
    }
    const observer = new ResizeObserver(place);
    if (anchorRef.current) observer.observe(anchorRef.current);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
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
      if (e.key !== "Escape" || e.isComposing || e.keyCode === 229) return;
      e.stopPropagation();
      if (view === "models") {
        if (searchRef.current?.value) {
          updateSearch("", null);
          searchRef.current.focus();
          return;
        }
        keyboardOpen.current = true;
        setView("dial");
      } else {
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
    const flip = base.right + GAP + TIP_W > window.innerWidth - 8 && base.left > window.innerWidth - base.right;
    const room = (flip ? base.left : window.innerWidth - base.right) - GAP - 8;
    return {
      tipLeft: flip ? undefined : base.right + GAP,
      tipRight: flip ? Math.max(8, window.innerWidth - base.left + GAP) : undefined,
      tipMax: Math.min(340, room),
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
            style={pos}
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
                aria-label={t("选择模型") + " · " + fullModelName}
                title={t("搜索模型或提供商")}
                onClick={() => setView((v) => (v === "models" ? "dial" : "models"))}
              >
                <span className="ps-title" style={{ color: tone || undefined }}>{currentLabel || t("选择模型")}</span>
                <span className="ps-subwrap" data-notice={showQuota ? "true" : "false"}>
                  <span className="ps-quota" aria-hidden="true">
                    {t(QUOTA_HINT)}
                  </span>
                  <span className="ps-sub">
                    <span>{compactModelName}</span>
                    <Search size={14} aria-hidden />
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
            style={pos}
          >
            <div className="ps-model-search-bar">
              <Search size={16} aria-hidden />
              <input
                ref={searchRef}
                className="ps-model-search"
                role="combobox"
                autoComplete="off"
                spellCheck={false}
                readOnly={!!switching}
                placeholder={t("搜索模型或提供商")}
                aria-label={t("搜索模型或提供商")}
                aria-controls={listId}
                aria-expanded="true"
                aria-activedescendant={current >= 0 ? listId + "-" + current : undefined}
                value={query}
                onChange={e => updateSearch(e.target.value)}
                onKeyDown={e => {
                  e.stopPropagation();
                  if (e.nativeEvent.isComposing || e.keyCode === 229 || switching) return;
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (!e.repeat && matches[current]) {
                      keyboardOpen.current = true;
                      void pick(matches[current]);
                    }
                  } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                    e.preventDefault();
                    setHovered(null);
                    if (matches.length) {
                      const step = e.key === "ArrowUp" ? -1 : 1;
                      setCursor((current + step + matches.length) % matches.length);
                    }
                  }
                }}
              />
              {query && (
                <button type="button" aria-label={t("清空")} disabled={!!switching}
                  onClick={() => { updateSearch(""); searchRef.current?.focus(); }}>
                  <X size={15} aria-hidden />
                </button>
              )}
            </div>
            {providers.size > 1 && (
              <div className="ps-provider-filters" role="group" aria-label={t("模型提供商")}>
                {([[null, t("全部")], ...providers] as const).map(([id, label]) => (
                  <button type="button" key={id ?? "all"} className="ps-provider-filter"
                    disabled={!!switching} aria-pressed={id === filter} title={label}
                    onClick={() => {
                      updateSearch(query, id);
                      searchRef.current?.focus({ preventScroll: true });
                    }}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            {switchError && <div className="ps-no-results" role="alert">{t("切换模型失败，请重试。")}</div>}
            <div id={listId} className="ps-models-body" role="listbox" aria-label={t("选择模型")}
              aria-busy={!!switching} onMouseLeave={() => setHovered(null)} onScroll={() => setHovered(null)}>
              {matches.length === 0 && (
                <div className="ps-no-results" role="status">
                  {entries.length ? t("未找到匹配的模型") : t("暂无可用模型（请先登录）")}
                </div>
              )}
              {matches.map((row, i) => {
                const { model, external, provider, label, title } = row;
                const chosen = !external && model.modelId === selectedModel;
                const showGroup = (external || (filter === null && providers.size > 1)) && matches[i - 1]?.provider !== provider;
                return (
                  <React.Fragment key={provider + ":" + model.modelId}>
                    {showGroup && (
                      <div className="ps-group-head" role="presentation">
                        <span>{label || t("默认")}</span>
                        {external && <span>{t("切换并新建对话")}</span>}
                      </div>
                    )}
                    <button
                      id={listId + "-" + i}
                      className={"ps-row" + (i === current ? " is-highlighted" : "")}
                      type="button"
                      role="option"
                      aria-selected={chosen}
                      aria-label={[title, label, external && t("切换并新建对话")].filter(Boolean).join(" · ")}
                      disabled={!!switching}
                      tabIndex={-1}
                      onClick={() => void pick(row)}
                      onMouseEnter={e => {
                        if (window.matchMedia("(hover: none)").matches) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const panel = modelsRef.current!.getBoundingClientRect();
                        if (Math.max(panel.left, window.innerWidth - panel.right) < 180) return;
                        setHovered({ text: t(modelBlurb(model)), ...computeTipPlacement(rect) });
                      }}
                      onMouseMove={() => { if (current !== i) setCursor(i); }}
                    >
                      <span>{title}</span>
                      {switching === model ? <Loader2 className="spin" size={16} aria-hidden />
                        : chosen && <Check size={16} aria-hidden />}
                    </button>
                  </React.Fragment>
                );
              })}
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
