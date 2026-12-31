import type { ModelOption, ModelReasoningOption } from "../../types";
import { isOffLevel, type EffortLevel } from "./settings.ts";

const rank = new Map(Object.entries({
  off: 0, none: 0, min: 1, minimal: 1, light: 2, low: 2,
  medium: 3, mid: 3, standard: 3, normal: 3, high: 4, on: 4,
  xhigh: 5, "x-high": 5, extra_high: 5, extended: 5, max: 6, ultra: 7,
}));

const tierNames = ["Off", "轻度", "标准", "深度", "极高", "深入", "Max", "Ultra"];

function getChineseEffortLabel(effort: ModelReasoningOption, index: number, total: number): string {
  const id = (effort.value || effort.id).toLowerCase();
  if (id === "auto") return "Auto";
  if (id === "none" || id === "off") return "Off";
  if (effort.label && /[\u4e00-\u9fa5]/.test(effort.label)) return effort.label;
  const tier = rank.get(id);
  return tier === undefined
    ? effort.label || id || tierNames[total <= 1 ? 3 : 1 + Math.round(index * 4 / (total - 1))]
    : tierNames[tier];
}

const fallback = ["low", "medium", "high", "xhigh"].map((value) => ({
  value, id: value, label: "",
}));
const legacy = [{ value: "minimal", id: "minimal", label: "" }, ...fallback];

export function effortCatalog(model: ModelOption | undefined, current: string, showOff: boolean) {
  // Older clients that omitted capability metadata used four tiers. When ACP
  // explicitly advertises support with no menu, use its five legacy selectors.
  const options: ModelReasoningOption[] = model?.reasoningEfforts?.length
    ? model.reasoningEfforts
    : !model || model.supportsReasoningEffort === false ? [] : model.supportsReasoningEffort ? legacy : fallback;
  const levels: EffortLevel[] = [];
  const ranks = new Map<string, number>();
  const seen = new Set<string>();
  let auto: EffortLevel | undefined;
  let selected: EffortLevel | undefined;
  let defaultLevel: EffortLevel | undefined;
  for (const [i, item] of options.entries()) {
    // ACP validates the selector id, which can differ from the wire effort value.
    const id = item.id || item.value;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const level = { id, value: item.value || id, name: getChineseEffortLabel(item, i, options.length) };
    const order = rank.get((item.value || id).toLowerCase());
    if (order !== undefined) ranks.set(id, order);
    if (id === current || (!selected && item.value === current)) selected = level;
    const preferred = model?.defaultReasoningEffort;
    if (item.default || (!defaultLevel && preferred && (id === preferred || item.value === preferred))) defaultLevel = level;
    if ([id, item.value, item.label].some((s) => /^auto$/i.test(s))) auto = level;
    else levels.push(level);
  }
  // Keep provider-specific entries in place while ordering the standard tiers.
  const known = levels.filter((l) => ranks.has(l.id))
    .sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!);
  let next = 0;
  const sorted = levels.map((l) => ranks.has(l.id) ? known[next++] : l);
  defaultLevel ??= sorted.find((l) => ranks.get(l.id) === rank.get("high"))
    ?? sorted.find((l) => !isOffLevel(l)) ?? sorted[0] ?? auto;
  selected ??= defaultLevel;
  const manual = sorted.filter((l) => showOff || l === selected || l === defaultLevel || !isOffLevel(l));
  const index = Math.max(0, manual.findIndex((l) => l === (selected === auto ? defaultLevel : selected)));
  return { manual, auto, selected, defaultLevel, index };
}

type Catalog = ReturnType<typeof effortCatalog>;

export function effortAfterSwitch(previous: Catalog, model: ModelOption, carry: boolean, showOff: boolean): string {
  const target = effortCatalog(model, "", showOff);
  const fallbackId = target.defaultLevel?.id ?? "";
  if (!carry || !previous.selected || previous.auto === previous.selected || !target.manual.length) return fallbackId;
  const prior = previous.selected;
  const match = target.manual.find((l) => l.id === prior.id)
    ?? target.manual.find((l) => l.value === prior.value)
    ?? target.manual.find((l) => l.name === prior.name && isOffLevel(l) === isOffLevel(prior));
  if (match) return match.id;
  if (isOffLevel(prior)) return fallbackId;
  // Never implicitly turn reasoning off when moving to a model with fewer tiers.
  const active = target.manual.filter((l) => !isOffLevel(l));
  const ratio = previous.index / Math.max(1, previous.manual.length - 1);
  return active[Math.round(ratio * (active.length - 1))]?.id ?? fallbackId;
}
