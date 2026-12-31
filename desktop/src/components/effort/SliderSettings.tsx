import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronRight, RotateCcw } from "lucide-react";
import { useI18n } from "../../i18n";
import { PillSegmentedControl } from "../PillSegmentedControl";
import { EffortTrack } from "./EffortTrack";
import {
  DEFAULT_SLIDER_SETTINGS,
  normalizeSliderSettings,
  SLIDER_PRESETS,
  SLIDER_RANGES,
  studioColor,
  type EffortSliderSettings,
} from "./settings";
import "./SliderSettings.css";

interface SliderSettingsProps {
  settings: EffortSliderSettings;
  onChange: (settings: EffortSliderSettings) => void;
  allowGoalLink?: boolean;
}

type SwitchKey = {
  [K in keyof EffortSliderSettings]: EffortSliderSettings[K] extends boolean ? K : never;
}[keyof EffortSliderSettings];

const colors = {
  startColor: "起始色",
  midColor: "中段色",
  endColor: "最高档颜色",
  persistentColor: "Persistent",
} as const;

function Preview({ settings }: Pick<SliderSettingsProps, "settings">) {
  const { t } = useI18n();
  const levels = useMemo(() => [
    ...(settings.showOff ? [{ id: "off", name: "Off" }] : []),
    { id: "low", name: t("标准") },
    { id: "medium", name: t("深度") },
    { id: "high", name: t("极高") },
    { id: "xhigh", name: t("深入") },
  ], [t, settings.showOff]);

  // Keep the preview local, including when ∞ would enable goal mode in a real chat.
  const [level, setLevel] = useState("high");
  const [persistent, setPersistent] = useState(false);
  const [hover, setHover] = useState<{ index: number; on: boolean; text: string } | null>(null);
  const index = Math.max(0, levels.findIndex((item) => item.id === level));
  const active = settings.persistent && persistent;
  const shown = Math.min(hover?.index ?? index, levels.length - 1);
  const tone = (hover?.on ?? active) ? settings.persistentColor : studioColor(levels, shown, settings);
  const text = hover?.text || (active ? "Persistent" : levels[index].name);

  return (
    <div className="slider-settings-preview">
      <div className="slider-settings-sample">
        <div className="slider-settings-preview-head">
          <span>{t("推理强度预览")}</span>
          <span className="slider-settings-level">
            <span style={{ backgroundColor: tone || "var(--text-muted)" }} />
            {text}
          </span>
        </div>
        <EffortTrack
          levels={levels}
          index={index}
          persistent={active}
          settings={settings}
          onPreview={(i, on, text, dragging) => setHover(dragging ? { index: i, on, text } : null)}
          onChange={(i, on) => {
            setLevel(levels[i].id);
            setPersistent(on);
            setHover(null);
          }}
        />
      </div>
      <span className="slider-settings-hint">{t("拖动预览，不会更改当前聊天的档位。")}</span>
    </div>
  );
}

function ColorField({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (color: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="slider-settings-color">
      <label>
        {label}
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} />
      </label>
      <input
        type="text"
        dir="ltr"
        spellCheck={false}
        maxLength={7}
        aria-label={label + " HEX"}
        value={draft ?? value}
        onChange={(event) => {
          const next = event.target.value.trim();
          setDraft(next);
          if (/^#?[\da-f]{6}$/i.test(next)) onChange("#" + next.slice(-6));
        }}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
        onBlur={() => setDraft(null)}
      />
    </div>
  );
}

export function SliderSettings({ settings, onChange, allowGoalLink = true }: SliderSettingsProps) {
  const { t } = useI18n();
  const id = useId();
  const [tab, setTab] = useState<"common" | "appearance" | "motion">("common");
  const [glyph, setGlyph] = useState<string | null>(null);
  const [draft, setDraft] = useState<EffortSliderSettings | null>(null);
  const s = draft ?? settings;

  // Avoid a synchronous disk write and mobile broadcast per color-picker/slider event.
  const pending = useRef<{ timer: number; save: () => void } | null>(null);
  useEffect(() => () => {
    if (pending.current) {
      window.clearTimeout(pending.current.timer);
      pending.current.save();
      pending.current = null;
    }
  }, []);

  function update(patch: Partial<EffortSliderSettings>, defer = false) {
    const next = normalizeSliderSettings({ ...s, ...patch });
    if (pending.current) window.clearTimeout(pending.current.timer);
    if (defer) {
      setDraft(next);
      const save = () => onChange(next);
      const timer = window.setTimeout(() => {
        pending.current = null;
        setDraft(null);
        save();
      }, 120);
      pending.current = { timer, save };
    } else {
      pending.current = null;
      setDraft(null);
      onChange(next);
    }
  }

  function toggle(key: SwitchKey, label: string, hint?: string) {
    return (
      <label className="slider-settings-toggle">
        <span>
          {t(label)}
          {hint && <small className="slider-settings-hint" id={id + key}>{t(hint)}</small>}
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={t(label)}
          aria-describedby={hint ? id + key : undefined}
          checked={s[key]}
          onChange={(event) => update({ [key]: event.target.checked })}
        />
      </label>
    );
  }

  function choices<K extends "motion" | "particleShape" | "particleStyle" | "reachedTicks">(
    key: K, label: string, options: Array<[EffortSliderSettings[K], string]>,
  ) {
    return (
      <fieldset className="slider-settings-choices">
        <legend>{t(label)}</legend>
        <div className="slider-settings-grid" data-count={key === "particleShape" ? 2 : options.length}>
          {options.map(([value, text]) => (
            <label key={value}>
              <input
                type="radio"
                name={id + key}
                checked={s[key] === value}
                onChange={() => update({ [key]: value })}
              />
              {t(text)}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  function range(key: keyof typeof SLIDER_RANGES, label: string) {
    const { min, max, step } = SLIDER_RANGES[key];
    const unit = key === "holdMs" ? "ms" : key === "pullDistance" ? "px" : "%";
    const scale = unit === "%" ? 100 : 1;
    const value = Math.round(s[key] * scale);
    return (
      <label className="slider-settings-range">
        {t(label)}
        <input
          type="range"
          min={Math.round(min * scale)}
          max={Math.round(max * scale)}
          step={Math.round(step * scale)}
          value={value}
          aria-label={t(label)}
          aria-valuetext={value + unit}
          onChange={(event) => update({ [key]: event.target.valueAsNumber / scale }, true)}
        />
        <span dir="ltr">{value}{unit}</span>
      </label>
    );
  }

  function resetAppearance() {
    const { motion, carryEffort, showOff, wheelTrack, persistent, goalLink, holdMs, pullDistance } = s;
    update({
      ...DEFAULT_SLIDER_SETTINGS,
      motion, carryEffort, showOff, wheelTrack, persistent, goalLink, holdMs, pullDistance,
    });
  }

  function navigateTabs(event: React.KeyboardEvent<HTMLDivElement>) {
    const current = event.target;
    if (!(current instanceof HTMLButtonElement) || current.getAttribute("role") !== "tab") return;
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const index = tabs.indexOf(current);
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
      case "ArrowRight": next = (index + 1) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  }

  const colorKeys = (Object.keys(colors) as Array<keyof typeof colors>)
    .filter((key) => key !== "persistentColor" || s.persistent);

  return (
    <section className="slider-settings" aria-label={t("滑条设置")}>
      <div className="slider-settings-layout">
        <Preview key={`${s.persistent}-${s.showOff}`} settings={s} />
        <div className="slider-settings-controls" onKeyDown={navigateTabs}>
          <PillSegmentedControl
            className="slider-settings-tabs"
            value={tab}
            onChange={setTab}
            options={[
              { value: "common", label: t("常用") },
              { value: "appearance", label: t("外观") },
              { value: "motion", label: t("动效") },
            ]}
          />
          {tab === "common" && (
            <>
              {choices("motion", "手感", [
                ["fast", "快速"], ["smooth", "平滑"], ["quick", "简洁"], ["full", "完整"],
              ])}
              <div className="slider-settings-hint">
                {t({
                  fast: "逐档快速切换。",
                  smooth: "越过中点后，平滑吸附到下一档。",
                  quick: "跟随指针移动，松手后快速归位。",
                  full: "拖动时带惯性，松手后平滑归位。",
                }[s.motion])}
              </div>
              <div className="slider-settings-group">
                {toggle("carryEffort", "切换模型时沿用档位")}
                {toggle("showOff", "显示 Off 档位", "仅支持此档位的模型可以关闭思考。")}
                {toggle("wheelTrack", "滚轮换档", "在滑条上向上滚动升档，向下滚动降档。")}
              </div>
              <div className="slider-settings-group">
                {toggle("persistent", "开启 Persistent", "在滑条右侧显示 ∞，保留当前推理档位。")}
                {s.persistent && (
                  <>
                    {allowGoalLink && toggle("goalLink", "进入 ∞ 时开启目标模式", "仅主聊天可用。需手动发送目标，退出 ∞ 不会停止目标。")}
                    <details>
                      <summary><ChevronRight size={14} />{t("右拉与蓄力")}</summary>
                      {range("pullDistance", "右拉距离")}
                      {range("holdMs", "蓄力时间")}
                    </details>
                  </>
                )}
              </div>
            </>
          )}
          {tab === "appearance" && (
            <>
              <div className="slider-settings-title">{t("档位配色")}</div>
              <div className="slider-settings-grid" data-count="4">
                {SLIDER_PRESETS.map(({ name, ...preset }) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={colorKeys.every((key) => s[key] === preset[key])}
                    onClick={() => update({ ...preset, customPalette: true })}
                  >
                    <span style={{ background: `linear-gradient(120deg, ${preset.startColor}, ${preset.midColor}, ${preset.endColor})` }} />
                    {t(name)}
                  </button>
                ))}
              </div>
              <div className="slider-settings-grid slider-settings-colors" data-count={colorKeys.length}>
                {colorKeys.map((key) => (
                  <ColorField
                    key={key}
                    label={t(colors[key])}
                    value={s[key]}
                    onChange={(color) => update({ [key]: color, customPalette: true }, true)}
                  />
                ))}
              </div>
              {s.persistent && toggle("mixStages", "Persistent 融合前面档位的配色")}
              <div className="slider-settings-group">
                {toggle("showTicks", "显示档位刻度点")}
                {s.showTicks && choices("reachedTicks", "已到达档位的刻度点", [
                  ["highlight", "亮白显示"], ["dim", "与未到达同色"], ["hidden", "隐藏"],
                ])}
              </div>
            </>
          )}
          {tab === "motion" && (
            <>
              {toggle("playMotion", "播放动效")}
              {s.persistent && choices("particleStyle", "粒子运动", [
                ["classic", "经典星空"], ["native", "原生星轨"], ["ring", "立体星环"], ["cloud", "星云漩涡"],
              ])}
              {choices("particleShape", "粒子形状", [
                ["dot", "圆点"], ["diamond", "菱形"], ["spark", "四角星"], ["glyph", "自定义符号"],
              ])}
              {s.particleShape === "glyph" && (
                <label className="slider-settings-toggle">
                  {t("粒子符号")}
                  <input
                    className="text-input"
                    type="text"
                    maxLength={32}
                    value={glyph ?? s.particleGlyph}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => {
                      setGlyph(event.target.value);
                      if (event.target.value.trim()) update({ particleGlyph: event.target.value }, true);
                    }}
                    onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
                    onBlur={() => setGlyph(null)}
                  />
                </label>
              )}
              <div className="slider-settings-group">
                <div className="slider-settings-title">{t("附加特效")}</div>
                <div className="slider-settings-effects">
                  {toggle("effectMeteor", "偶发流星")}
                  {toggle("effectDepth", "远景小星")}
                  {toggle("effectTwinkle", "星光微闪")}
                  {toggle("effectBurst", "最高档星尘")}
                </div>
                <details>
                  <summary><ChevronRight size={14} />{t("动效参数")}</summary>
                  {range("starSize", "星点大小")}
                  {range("starDensity", "星点密度")}
                  {range("orbitSpeed", "运动速度")}
                  {s.persistent && s.particleStyle === "cloud" && (
                    <>
                      {range("cloudDensity", "云雾浓度")}
                      {range("cloudDrift", "云团流速")}
                    </>
                  )}
                  {s.persistent && range("hoverScale", "悬停放大幅度")}
                </details>
              </div>
            </>
          )}
          <div className="slider-settings-actions">
            {tab === "appearance" && (
              <button type="button" onClick={resetAppearance}>{t("恢复默认外观")}</button>
            )}
            <button type="button" onClick={() => update(DEFAULT_SLIDER_SETTINGS)}>
              <RotateCcw size={13} />
              {t("恢复默认")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
