// Adapted from dsh-codex-effort-slider 2.0.8 (MIT, see THIRD-PARTY-NOTICES).
export interface EffortLevel {
  id: string;
  value?: string;
  name: string;
}

export const SLIDER_PRESETS = [
  { name: "蓝紫", startColor: "#4d93f8", midColor: "#a14af2", endColor: "#8459e8", persistentColor: "#7c3aed" },
  { name: "碧海", startColor: "#36bfd6", midColor: "#0b948b", endColor: "#1064ac", persistentColor: "#00bba2" },
  { name: "落日", startColor: "#ffb454", midColor: "#f87642", endColor: "#b63850", persistentColor: "#ff5734" },
  { name: "玫瑰", startColor: "#ec86ba", midColor: "#db389a", endColor: "#902560", persistentColor: "#fa537c" },
];

export const SLIDER_RANGES = {
  starSize: { min: 0.6, max: 1.6, step: 0.1 },
  starDensity: { min: 0.4, max: 1.3, step: 0.1 },
  orbitSpeed: { min: 0.5, max: 3, step: 0.1 },
  cloudDensity: { min: 0.3, max: 1.6, step: 0.1 },
  cloudDrift: { min: 0.3, max: 2, step: 0.1 },
  hoverScale: { min: 0, max: 1.6, step: 0.1 },
  holdMs: { min: 500, max: 1500, step: 100 },
  pullDistance: { min: 54, max: 100, step: 2 },
} as const;

const choices = {
  motion: ["fast", "smooth", "quick", "full"],
  reachedTicks: ["highlight", "dim", "hidden"],
  particleShape: ["dot", "diamond", "spark", "glyph"],
  particleStyle: ["classic", "native", "ring", "cloud"],
} as const;
const toggles = {
  carryEffort: true,
  showOff: false,
  showTicks: false,
  wheelTrack: false,
  customPalette: false,
  effectMeteor: false,
  effectDepth: false,
  effectTwinkle: false,
  effectBurst: false,
  persistent: false,
  goalLink: false,
  mixStages: true,
  playMotion: true,
};
type ColorKey = Exclude<keyof typeof SLIDER_PRESETS[number], "name">;

export type EffortSliderSettings = typeof toggles &
  Record<ColorKey | "particleGlyph", string> &
  Record<keyof typeof SLIDER_RANGES, number> &
  { [K in keyof typeof choices]: typeof choices[K][number] };

const blue = SLIDER_PRESETS[0];
export const DEFAULT_SLIDER_SETTINGS: EffortSliderSettings = {
  ...toggles,
  motion: "full",
  reachedTicks: "hidden",
  particleShape: "dot",
  particleStyle: "native",
  particleGlyph: "✦",
  startColor: blue.startColor,
  midColor: blue.midColor,
  endColor: blue.endColor,
  persistentColor: blue.persistentColor,
  starSize: 0.8,
  starDensity: 1,
  orbitSpeed: 2,
  cloudDensity: 1,
  cloudDrift: 1,
  hoverScale: 0.7,
  holdMs: 1000,
  pullDistance: 80,
};

function option<T extends string>(values: readonly T[], value: unknown, fallback: T): T {
  return values.find((v) => v === value) ?? fallback;
}

// The same boundary is used for saved desktop state and updates from the paired host.
export function normalizeSliderSettings(input: unknown): EffortSliderSettings {
  const result = { ...DEFAULT_SLIDER_SETTINGS };
  if (!input || typeof input !== "object") return result;
  const raw = input as Record<string, unknown>;
  for (const key of Object.keys(toggles) as (keyof typeof toggles)[]) {
    const value = raw[key];
    if (typeof value === "boolean") result[key] = value;
  }
  if (!result.persistent) result.goalLink = false;
  for (const key of Object.keys(SLIDER_RANGES) as (keyof typeof SLIDER_RANGES)[]) {
    const { min, max } = SLIDER_RANGES[key];
    const value = raw[key];
    if (typeof value === "number" && Number.isFinite(value)) result[key] = Math.max(min, Math.min(max, value));
  }
  for (const key of ["startColor", "midColor", "endColor", "persistentColor"] as const) {
    const value = raw[key];
    if (typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value)) result[key] = value.toLowerCase();
  }
  result.motion = option(choices.motion, raw.motion, result.motion);
  result.reachedTicks = option(choices.reachedTicks, raw.reachedTicks, result.reachedTicks);
  result.particleShape = option(choices.particleShape, raw.particleShape, result.particleShape);
  result.particleStyle = option(choices.particleStyle, raw.particleStyle, result.particleStyle);
  if (typeof raw.particleGlyph === "string" && raw.particleGlyph.trim()) {
    const symbol = raw.particleGlyph.trim().slice(0, 32);
    result.particleGlyph = typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter().segment(symbol).containing(0)?.segment || result.particleGlyph
      : Array.from(symbol)[0];
  }
  return result;
}

export function isOffLevel(level?: EffortLevel): boolean {
  return !!level && [level.id, level.value, level.name].some((s) => s && /^(off|none|关闭|无)$/i.test(s.trim()));
}

export function studioColor(levels: EffortLevel[], index: number, settings: EffortSliderSettings): string {
  if (!levels[index] || isOffLevel(levels[index])) return "";
  const { startColor, midColor, endColor } = settings;
  const first = isOffLevel(levels[0]) ? 1 : 0;
  const last = levels.length - 1;
  // Anchor High to the same violet even when providers add or omit surrounding levels.
  const high = startColor === blue.startColor && midColor === blue.midColor && endColor === blue.endColor
    ? levels.findIndex((l) => /^(high|高)$/i.test(l.value || l.id) || /^(high|高)$/i.test(l.name))
    : -1;
  const mid = high >= first ? high : (first + last) / 2;
  if (index === mid) return midColor;
  if (index <= first) return startColor;
  if (index >= last) return endColor;
  const [from, to, fraction] = index < mid
    ? [startColor, midColor, (index - first) / (mid - first)] as const
    : [midColor, endColor, (index - mid) / (last - mid)] as const;
  return "#" + [1, 3, 5].map((i) => {
    const a = parseInt(from.slice(i, i + 2), 16);
    const b = parseInt(to.slice(i, i + 2), 16);
    return Math.round(a + (b - a) * fraction).toString(16).padStart(2, "0");
  }).join("");
}
export const levelColor = studioColor;

interface WheelGesture {
  last?: number;
  smooth?: boolean;
  sum?: number;
  used?: boolean;
}

// Smooth touchpad swipes, including inertial events, should trigger just one step.
export function wheelStep(event: WheelEvent, gesture: WheelGesture, now: number): number {
  const dy = event.deltaY;
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      !Number.isFinite(dy) || !dy || Math.abs(event.deltaX) >= Math.abs(dy)) return 0;
  event.preventDefault();
  event.stopPropagation();
  if (gesture.last === undefined || now - gesture.last > 160) {
    gesture.smooth = false;
    gesture.used = false;
    gesture.sum = 0;
  }
  gesture.last = now;
  const distance = Math.abs(dy);
  if (event.deltaMode || (!gesture.smooth && distance >= 40 && distance % 10 === 0)) return dy < 0 ? 1 : -1;
  gesture.smooth = true;
  if (gesture.used) return 0;
  gesture.sum = (gesture.sum ?? 0) + dy;
  if (Math.abs(gesture.sum) < 10) return 0;
  gesture.used = true;
  return gesture.sum < 0 ? 1 : -1;
}
