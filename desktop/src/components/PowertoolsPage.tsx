import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  GitBranch,
  Layers,
  Loader2,
  Receipt,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import type {
  AllQuotasResponse,
  PowertoolsBeamTheme,
  PowertoolsBubbleTint,
  PowertoolsConfig,
  PowertoolsFullState,
  PowertoolsUpdateCheckResult,
  UsageStatsResponse,
} from "../types";
import {
  BEAM_THEME_PRESETS,
  POWERTOOLS_THEME_PRESETS,
  PowertoolsOrbShowcase,
} from "./PowertoolsRuntime";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { useI18n } from "../i18n";

export type PowertoolsPageTab =
  | "overview"
  | "requests"
  | "errors"
  | "quota"
  | "pricing"
  | "settings";

interface PowertoolsPageProps {
  initialTab?: PowertoolsPageTab;
  pluginEnabled: boolean;
  onTogglePlugin: (enabled: boolean) => Promise<void>;
  state: PowertoolsFullState;
  updateCheck: PowertoolsUpdateCheckResult | null;
  onSaveConfig: (patch: Partial<PowertoolsConfig>) => Promise<void>;
  onSaveCss: (css: string) => Promise<void>;
  onCheckUpdate: (channel?: "stable" | "beta") => Promise<PowertoolsUpdateCheckResult | null>;
  onApplyUpdate: (channel?: "stable" | "beta") => Promise<boolean>;
  onShowToast: (msg: string) => void;
}

const CHART_COLORS = ["#4f7cf6", "#38bdf8", "#8b5cf6", "#10b981", "#f59e0b", "#94a3b8"];

const BUBBLE_TINT_OPTIONS: Array<{ id: PowertoolsBubbleTint; label: string; dot: string }> = [
  { id: "default", label: "默认蓝", dot: "#eaf1fb" },
  { id: "terracotta", label: "赤陶暖橘", dot: "#f4cbb8" },
  { id: "emerald", label: "翡翠青绿", dot: "#bcecd9" },
  { id: "violet", label: "极光浅紫", dot: "#d9cbfc" },
  { id: "amber", label: "琥珀暖黄", dot: "#fce1a6" },
];

function fmtCompact(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function fmtUsd(v: number): string {
  if (!Number.isFinite(v)) return "$0.00";
  if (v > 0 && v < 0.01) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(2)}`;
}

function fmtMoney(val: number | null | undefined, unit: string): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  if (unit === "%") return `${Math.round(val)}%`;
  const u = (unit || "").toUpperCase();
  if (u === "CNY" || u === "RMB") return `¥${val.toFixed(2)}`;
  if (u === "USD") return fmtUsd(val);
  return `${val.toFixed(2)} ${unit}`;
}

function fmtTime(tsMs: number): string {
  const d = new Date(tsMs);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${min}`;
}

const MiniSparkline: React.FC<{ values: number[]; color?: string }> = ({
  values,
  color = "#4169b5",
}) => {
  const pts = values.length > 1 ? values : [0, values[0] || 0];
  const max = Math.max(...pts, 0.0001);
  const W = 220;
  const H = 34;
  const coords = pts.map((v, idx) => {
    const x = pts.length === 1 ? W : (idx / (pts.length - 1)) * W;
    const y = H - 3 - (v / max) * (H - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const linePath = `M ${coords.join(" L ")}`;
  const areaPath = `${linePath} L ${W},${H} L 0,${H} Z`;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="pt-kpi-sparkline"
      aria-hidden="true"
    >
      <path d={areaPath} fill={color} fillOpacity={0.08} />
      <path d={linePath} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
};

const DonutRing: React.FC<{
  slices: Array<{ label: string; value: number; color: string }>;
  centerValue: string;
  centerLabel: string;
}> = ({ slices, centerValue, centerLabel }) => {
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = 46;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="pt-dash-donut">
      <svg viewBox="0 0 120 120">
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          className="pt-dash-donut-track"
          strokeWidth="12"
        />
        {total > 0 &&
          slices.map((s, idx) => {
            const frac = Math.max(0, s.value) / total;
            const len = Math.max(0.5, frac * circ);
            const curOffset = offset;
            offset += len;
            return (
              <circle
                key={`${s.label}-${idx}`}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth="12"
                strokeDasharray={`${len} ${circ}`}
                strokeDashoffset={-curOffset}
                transform="rotate(-90 60 60)"
              />
            );
          })}
      </svg>
      <div className="pt-dash-donut-center">
        <strong>{centerValue}</strong>
        <span>{centerLabel}</span>
      </div>
    </div>
  );
};

export const PowertoolsPage: React.FC<PowertoolsPageProps> = ({
  initialTab = "overview",
  pluginEnabled,
  onTogglePlugin,
  state,
  updateCheck,
  onSaveConfig,
  onSaveCss,
  onCheckUpdate,
  onApplyUpdate,
  onShowToast,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<PowertoolsPageTab>(initialTab);
  const [range, setRange] = useState<"1d" | "7d" | "30d" | "all">("30d");
  const [modelFilter, setModelFilter] = useState<string>("all");
  const [heatMetric, setHeatMetric] = useState<"tokens" | "requests" | "cost">("tokens");
  const [projMetric, setProjMetric] = useState<"tokens" | "requests" | "cost">("tokens");

  const [stats, setStats] = useState<UsageStatsResponse | null>(null);
  const [quotas, setQuotas] = useState<AllQuotasResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Settings drafts
  const [cssDraft, setCssDraft] = useState(state.customCss || "");
  const [uiFontDraft, setUiFontDraft] = useState(state.config.customFontFamily || "");
  const [codeFontDraft, setCodeFontDraft] = useState(state.config.codeFontFamily || "");
  const [savingCss, setSavingCss] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setCssDraft(state.customCss || "");
    setUiFontDraft(state.config.customFontFamily || "");
    setCodeFontDraft(state.config.codeFontFamily || "");
  }, [state.customCss, state.config.customFontFamily, state.config.codeFontFamily]);

  // The date selector is local. Never query provider balances just to filter history.
  const [refresh, setRefresh] = useState(0);
  const needQuota = tab === "quota";
  const needStats = tab === "overview" || tab === "requests" || tab === "errors";
  const statsRange = needStats ? range : null;
  useEffect(() => {
    if (!needQuota && !statsRange) {
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    const request = needQuota
      ? window.stark.queryProviderQuotas().then(next => { if (current) setQuotas(next); })
      : window.stark.getUsageStats(statsRange!).then(next => { if (current) setStats(next); });
    request.catch(() => {
      if (current) onShowToast(needQuota ? "额度查询失败，请重试" : "用量统计加载失败，请重试");
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [needQuota, statsRange, refresh, onShowToast]);

  const cfg = state.config;
  const meta = state.meta;
  const latest = updateCheck?.release || meta.latestRelease;
  const hasUpdate = Boolean(updateCheck?.hasUpdate);

  // Filtered turns when model filter is chosen
  const filteredTurns = useMemo(() => {
    const all = stats?.recentTurns || [];
    if (modelFilter === "all") return all;
    return all.filter((tr) => tr.model === modelFilter);
  }, [stats, modelFilter]);

  const availableModels = useMemo(
    () => (stats?.byModel || []).map((m) => m.model),
    [stats]
  );

  const summaryTotals = useMemo(() => {
    if (modelFilter === "all" && stats?.totals) {
      return stats.totals;
    }
    const matching = (stats?.byModel || []).find((m) => m.model === modelFilter);
    if (!matching) {
      return {
        turns: 0,
        calls: 0,
        successes: 0,
        errors: 0,
        toolErrors: 0,
        inputTokens: 0,
        outputTokens: 0,
        cachedTokens: 0,
        reasoningTokens: 0,
        totalTokens: 0,
        cacheHitRate: 0,
        costUsd: 0,
      };
    }
    return {
      turns: matching.requests,
      calls: matching.calls,
      successes: matching.successes ?? matching.requests,
      errors: matching.errors ?? 0,
      toolErrors: 0,
      inputTokens: matching.inputTokens,
      outputTokens: matching.outputTokens,
      cachedTokens: matching.cachedTokens,
      reasoningTokens: 0,
      totalTokens: matching.totalTokens,
      cacheHitRate:
        matching.inputTokens > 0 ? Math.min(100, (matching.cachedTokens / matching.inputTokens) * 100) : 0,
      costUsd: matching.costUsd,
    };
  }, [stats, modelFilter]);

  // Build real heatmap cells (7 rows x 32 cols = 224 slots mapped across daily / turn timestamps)
  const heatmapData = useMemo(() => {
    const COLS = 36;
    const ROWS = 7;
    const totalCells = COLS * ROWS;
    const buckets = new Array(totalCells).fill(0);
    const labels = new Array<string>(totalCells).fill("");

    const daily = stats?.daily || [];
    const now = Date.now();
    const spanDays = range === "1d" ? 1 : range === "7d" ? 7 : range === "30d" ? 30 : 90;
    const startMs = now - spanDays * 86400000;

    if (range === "1d" && filteredTurns.length > 0) {
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);
      const sMs = dayStart.getTime();
      const dur = Math.max(3600_000, now - sMs);
      for (const tr of filteredTurns) {
        const idx = Math.max(
          0,
          Math.min(totalCells - 1, Math.floor(((tr.tsMs - sMs) / dur) * totalCells))
        );
        const v =
          heatMetric === "tokens"
            ? tr.totalTokens
            : heatMetric === "requests"
              ? 1
              : tr.costUsd;
        buckets[idx] += v;
        labels[idx] = fmtTime(tr.tsMs);
      }
    } else if (daily.length > 0) {
      for (const d of daily) {
        const dMs = Date.parse(`${d.date}T12:00:00`);
        if (Number.isNaN(dMs)) continue;
        const ratio = Math.max(0, Math.min(0.999, (dMs - startMs) / Math.max(1, now - startMs)));
        const col = Math.floor(ratio * COLS);
        const val =
          heatMetric === "tokens"
            ? d.totalTokens
            : heatMetric === "requests"
              ? d.requests
              : d.costUsd;
        // Distribute across column rows deterministically based on activity density so active days show crisp vertical columns like Image 1
        const activeRows = Math.max(1, Math.min(ROWS, Math.ceil(Math.log2(d.requests + 1) + 1)));
        for (let r = 0; r < activeRows; r++) {
          const cellIdx = col * ROWS + (ROWS - 1 - r);
          buckets[cellIdx] += val / activeRows;
          labels[cellIdx] = `${d.date} · ${
            heatMetric === "tokens"
              ? `${fmtCompact(d.totalTokens)} tokens`
              : heatMetric === "requests"
                ? `${d.requests} reqs`
                : fmtUsd(d.costUsd)
          }`;
        }
      }
    }

    const maxVal = Math.max(...buckets, 0.0001);
    const axisLabels = [
      new Date(startMs).toISOString().slice(5, 10),
      new Date(startMs + (now - startMs) * 0.33).toISOString().slice(5, 10),
      new Date(startMs + (now - startMs) * 0.66).toISOString().slice(5, 10),
      t("现在"),
    ];
    return { buckets, labels, maxVal, axisLabels };
  }, [stats, filteredTurns, range, heatMetric, t]);

  const dailyReqSeries = useMemo(() => (stats?.daily || []).map((d) => d.requests), [stats]);
  const dailyTokSeries = useMemo(() => (stats?.daily || []).map((d) => d.totalTokens), [stats]);
  const dailyCostSeries = useMemo(() => (stats?.daily || []).map((d) => d.costUsd), [stats]);

  const modelTokenSlices = useMemo(
    () =>
      (stats?.byModel || []).slice(0, 6).map((m, i) => ({
        label: m.model,
        value: m.totalTokens,
        color: CHART_COLORS[i % CHART_COLORS.length],
      })),
    [stats]
  );

  const modelCostSlices = useMemo(
    () =>
      (stats?.byModel || []).slice(0, 6).map((m, i) => ({
        label: m.model,
        value: m.costUsd,
        color: CHART_COLORS[i % CHART_COLORS.length],
      })),
    [stats]
  );

  const overallSuccessRate = useMemo(() => {
    const total = summaryTotals.turns || 0;
    if (total === 0) return 100;
    const succ = summaryTotals.successes ?? total;
    return Math.round((succ / total) * 100);
  }, [summaryTotals]);

  const renderSwitchRow = (
    title: string,
    desc: string,
    checked: boolean,
    onChange: (next: boolean) => void
  ) => (
    <div className="pt-setting-row">
      <div className="pt-setting-info">
        <div className="pt-setting-title">{title}</div>
        <div className="pt-setting-desc">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={`ios-switch ${checked ? "on" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className="ios-switch-thumb" />
      </button>
    </div>
  );

  const avgCost =
    summaryTotals.turns > 0 ? summaryTotals.costUsd / summaryTotals.turns : 0;

  return (
    <div className="pt-full-page">
      <div className="pt-full-inner">
        {/* Exact Image 1 Top Header Bar */}
        <div className="pt-page-head">
          <div className="pt-page-brand">
            <span className="pt-page-brand-icon">
              <SlidersHorizontal size={16} strokeWidth={2} />
            </span>
            <h1 className="pt-page-brand-title">Powertools</h1>
            <span className="pt-ver-pill">v{meta.installedVersion || "2.20.27"}</span>
          </div>

          <div className="pt-page-head-right">
            <PillSegmentedControl<PowertoolsPageTab>
              size="sm"
              value={tab}
              onChange={setTab}
              options={[
                { value: "overview", label: t("概览") },
                { value: "requests", label: t("请求事件") },
                { value: "errors", label: t("错误事件") },
                { value: "quota", label: t("额度") },
                { value: "pricing", label: t("价格") },
                {
                  value: "settings",
                  label: (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <span>{t("设置")}</span>
                      {hasUpdate && <span className="pt-mini-update-dot" />}
                    </span>
                  ),
                },
              ]}
            />

            {(needQuota || needStats) && <button
              type="button"
              className="icon-btn pt-refresh-circle"
              onClick={() => setRefresh(value => value + 1)}
              disabled={loading}
              title={t("刷新")}
            >
              <RefreshCw size={14} className={loading ? "spin" : ""} />
            </button>}
          </div>
        </div>

        {/* ==================== TAB 1: 概览 (EXACT IMAGE 1) ==================== */}
        {tab === "overview" && (
          <div className="pt-dash-stack">
            {/* Filter Pills Row */}
            <div className="pt-filter-row">
              <select
                className="pill-select"
                value={range}
                onChange={(e) => setRange(e.target.value as any)}
              >
                <option value="1d">{t("今天")}</option>
                <option value="7d">{t("近 7 天")}</option>
                <option value="30d">{t("近 30 天")}</option>
                <option value="all">{t("全部")}</option>
              </select>

              <select
                className="pill-select"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
              >
                <option value="all">{t("全部模型")}</option>
                {availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <span className="pt-filter-span">
                {t("扫描 {n} 个本地会话日志", { n: stats?.scannedFiles || 0 })} ·{" "}
                {new Date().toLocaleDateString()} {t("现在")}
              </span>
            </div>

            {/* 3 KPI Sparkline Cards (Exact Image 1) */}
            <div className="pt-kpi-grid">
              <div className="pt-kpi-card">
                <div className="pt-kpi-top">
                  <span className="pt-kpi-label">{t("请求次数")}</span>
                  <span className="pt-kpi-icon">
                    <GitBranch size={13.5} />
                  </span>
                </div>
                <div className="pt-kpi-val">{summaryTotals.turns.toLocaleString()}</div>
                <div className="pt-kpi-meta">
                  <span className="pt-kpi-ok">
                    ● {(summaryTotals.successes ?? summaryTotals.turns).toLocaleString()} {t("成功")}
                  </span>
                  {(summaryTotals.errors ?? 0) > 0 && (
                    <span className="pt-kpi-err">
                      ● {summaryTotals.errors} {t("错误")}
                    </span>
                  )}
                </div>
                <div className="pt-kpi-sub">
                  {t("模型调用 {n} 次", { n: summaryTotals.calls })}
                </div>
                <MiniSparkline values={dailyReqSeries} />
              </div>

              <div className="pt-kpi-card">
                <div className="pt-kpi-top">
                  <span className="pt-kpi-label">{t("累计 Token")}</span>
                  <span className="pt-kpi-icon">
                    <Layers size={13.5} />
                  </span>
                </div>
                <div className="pt-kpi-val">{fmtCompact(summaryTotals.totalTokens)}</div>
                <div className="pt-kpi-sub">
                  {fmtCompact(summaryTotals.inputTokens)} {t("输入")} /{" "}
                  {fmtCompact(summaryTotals.outputTokens)} {t("输出")}
                </div>
                <div className="pt-kpi-sub">
                  {t("缓存命中")} {summaryTotals.cacheHitRate.toFixed(1)}% (
                  {fmtCompact(summaryTotals.cachedTokens)})
                </div>
                <MiniSparkline values={dailyTokSeries} />
              </div>

              <div className="pt-kpi-card">
                <div className="pt-kpi-top">
                  <span className="pt-kpi-label">{t("费用")}</span>
                  <span className="pt-kpi-icon">
                    <Receipt size={13.5} />
                  </span>
                </div>
                <div className="pt-kpi-val">{fmtUsd(summaryTotals.costUsd)}</div>
                <div className="pt-kpi-sub">
                  {t("单次均价")} {fmtUsd(avgCost)}
                </div>
                <MiniSparkline values={dailyCostSeries} />
              </div>
            </div>

            {/* Heatmap Card (Exact Image 1) */}
            <div className="pt-dash-card">
              <div className="pt-dash-card-head">
                <span className="pt-dash-card-title">{t("用量热力图")}</span>
                <PillSegmentedControl
                  size="sm"
                  value={heatMetric}
                  onChange={setHeatMetric}
                  options={[
                    { value: "tokens", label: "Token" },
                    { value: "requests", label: t("请求") },
                    { value: "cost", label: t("费用") },
                  ]}
                />
              </div>
              <div className="pt-heat-wrap">
                <div className="pt-heat-grid">
                  {heatmapData.buckets.map((val, i) => {
                    const level =
                      val <= 0
                        ? 0
                        : Math.min(4, Math.max(1, Math.ceil((val / heatmapData.maxVal) * 4)));
                    return (
                      <span
                        key={i}
                        className={`pt-heat-cell lvl-${level}`}
                        title={heatmapData.labels[i] || ""}
                      />
                    );
                  })}
                </div>
                <div className="pt-heat-axis">
                  {heatmapData.axisLabels.map((lbl, i) => (
                    <span key={i}>{lbl}</span>
                  ))}
                </div>
              </div>
            </div>

            {/* Model Health Timeline Card (Exact Image 1) */}
            <div className="pt-dash-card">
              <div className="pt-dash-card-head">
                <span className="pt-dash-card-title">{t("模型健康时间线")}</span>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {overallSuccessRate}% {t("成功")}
                </span>
              </div>
              {!stats?.byModel?.length ? (
                <div className="pt-empty-muted">{t("暂无模型调用数据")}</div>
              ) : (
                <div className="pt-health-list">
                  {stats.byModel.slice(0, 6).map((m) => {
                    const mTurns = (stats.recentTurns || [])
                      .filter((tr) => tr.model === m.model)
                      .slice(0, 32)
                      .reverse();
                    const pct =
                      m.requests > 0
                        ? Math.round(((m.successes ?? m.requests) / m.requests) * 100)
                        : 100;
                    const padCount = Math.max(0, 32 - mTurns.length);
                    return (
                      <div key={m.model} className="pt-health-row">
                        <span className="pt-health-name" title={m.model}>
                          {m.model}
                        </span>
                        <div className="pt-health-rail">
                          {Array.from({ length: padCount }, (_, idx) => (
                            <span key={`p-${idx}`} className="pt-health-cell idle" />
                          ))}
                          {mTurns.map((tr, idx) => (
                            <span
                              key={`t-${idx}`}
                              className={`pt-health-cell ${tr.status === "error" ? "err" : "ok"}`}
                              title={`${fmtTime(tr.tsMs)} · ${fmtCompact(tr.totalTokens)} tokens`}
                            />
                          ))}
                        </div>
                        <span className="pt-health-pct">{pct}%</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2-Column Donut Cards: Token Distribution + Cost Distribution (Exact Image 1) */}
            <div className="pt-grid2">
              <div className="pt-dash-card">
                <div className="pt-dash-card-head">
                  <span className="pt-dash-card-title">{t("Token 分布")}</span>
                </div>
                <div className="pt-dist-body">
                  <DonutRing
                    slices={modelTokenSlices}
                    centerValue={fmtCompact(summaryTotals.totalTokens)}
                    centerLabel="Token"
                  />
                  <div className="pt-dist-legend">
                    {modelTokenSlices.length === 0 ? (
                      <span className="pt-empty-muted">{t("暂无模型调用数据")}</span>
                    ) : (
                      modelTokenSlices.map((s) => {
                        const share =
                          summaryTotals.totalTokens > 0
                            ? ((s.value / summaryTotals.totalTokens) * 100).toFixed(1)
                            : "0.0";
                        return (
                          <div key={s.label} className="pt-dist-row">
                            <span className="pt-dist-model" title={s.label}>
                              <span className="pt-dist-dot" style={{ background: s.color }} />
                              <span>{s.label}</span>
                            </span>
                            <span className="pt-dist-val">{fmtCompact(s.value)}</span>
                            <span className="pt-dist-share">{share}%</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-dash-card">
                <div className="pt-dash-card-head">
                  <span className="pt-dash-card-title">{t("费用分布")}</span>
                </div>
                <div className="pt-dist-body">
                  <DonutRing
                    slices={modelCostSlices}
                    centerValue={fmtUsd(summaryTotals.costUsd)}
                    centerLabel={`${t("费用")} (USD)`}
                  />
                  <div className="pt-dist-legend">
                    {modelCostSlices.length === 0 ? (
                      <span className="pt-empty-muted">{t("暂无模型调用数据")}</span>
                    ) : (
                      modelCostSlices.map((s) => {
                        const share =
                          summaryTotals.costUsd > 0
                            ? ((s.value / summaryTotals.costUsd) * 100).toFixed(1)
                            : "0.0";
                        return (
                          <div key={s.label} className="pt-dist-row">
                            <span className="pt-dist-model" title={s.label}>
                              <span className="pt-dist-dot" style={{ background: s.color }} />
                              <span>{s.label}</span>
                            </span>
                            <span className="pt-dist-val">{fmtUsd(s.value)}</span>
                            <span className="pt-dist-share">{share}%</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Project Usage Statistics Card (Exact Image 1 bottom) */}
            <div className="pt-dash-card">
              <div className="pt-dash-card-head">
                <span className="pt-dash-card-title">{t("项目用量统计")}</span>
                <PillSegmentedControl
                  size="sm"
                  value={projMetric}
                  onChange={setProjMetric}
                  options={[
                    { value: "tokens", label: "Token" },
                    { value: "requests", label: t("请求") },
                    { value: "cost", label: t("费用") },
                  ]}
                />
              </div>
              {!stats?.byProject?.length ? (
                <div className="pt-empty-muted">{t("所选时间范围内暂无用量记录")}</div>
              ) : (
                <div className="pt-proj-list">
                  {stats.byProject.map((pr, idx) => {
                    const totalMetric = stats.byProject!.reduce(
                      (acc, x) =>
                        acc +
                        (projMetric === "tokens"
                          ? x.totalTokens
                          : projMetric === "requests"
                            ? x.requests
                            : x.costUsd),
                      0
                    );
                    const curVal =
                      projMetric === "tokens"
                        ? pr.totalTokens
                        : projMetric === "requests"
                          ? pr.requests
                          : pr.costUsd;
                    const pct = totalMetric > 0 ? Math.round((curVal / totalMetric) * 100) : 0;
                    return (
                      <div key={pr.project} className="pt-proj-row">
                        <div className="pt-proj-row-head">
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 550 }}>
                            <span
                              className="pt-dist-dot"
                              style={{ background: CHART_COLORS[idx % CHART_COLORS.length] }}
                            />
                            <span>{pr.project}</span>
                            <span style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 400 }}>
                              {pct}%
                            </span>
                          </span>
                          <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 12.5 }}>
                            {projMetric === "tokens"
                              ? `${fmtCompact(pr.totalTokens)} Token`
                              : projMetric === "requests"
                                ? `${pr.requests} ${t("请求")}`
                                : fmtUsd(pr.costUsd)}
                          </span>
                        </div>
                        <div className="pt-proj-bar-track">
                          <div
                            className="pt-proj-bar-fill"
                            style={{
                              width: `${Math.max(3, pct)}%`,
                              background: CHART_COLORS[idx % CHART_COLORS.length],
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 2: 请求事件 ==================== */}
        {tab === "requests" && (
          <div className="pt-dash-card">
            <div className="pt-dash-card-head">
              <span className="pt-dash-card-title">
                {t("请求事件")} ({filteredTurns.length})
              </span>
            </div>
            {filteredTurns.length === 0 ? (
              <div className="pt-empty-muted">{t("暂无调用日志")}</div>
            ) : (
              <div className="usage-table-wrap">
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th>{t("时间")}</th>
                      <th>{t("模型")}</th>
                      <th>{t("项目")}</th>
                      <th>{t("输入")}</th>
                      <th>{t("输出")}</th>
                      <th>{t("缓存")}</th>
                      <th>{t("估算成本")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTurns.map((tr, i) => (
                      <tr key={`${tr.tsMs}-${i}`}>
                        <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                          {fmtTime(tr.tsMs)}
                        </td>
                        <td className="usage-table-mono">{tr.model}</td>
                        <td>{tr.project || "workspace"}</td>
                        <td>{fmtCompact(tr.inputTokens)}</td>
                        <td>{fmtCompact(tr.outputTokens)}</td>
                        <td>{fmtCompact(tr.cachedTokens)}</td>
                        <td>{fmtUsd(tr.costUsd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: 错误事件 ==================== */}
        {tab === "errors" && (
          <div className="pt-dash-card">
            <div className="pt-dash-card-head">
              <span className="pt-dash-card-title">
                {t("错误事件")} ({stats?.errorEvents?.length || 0})
              </span>
            </div>
            {!stats?.errorEvents?.length ? (
              <div className="pt-empty-muted">{t("当前时间范围内暂无错误事件")}</div>
            ) : (
              <div className="usage-table-wrap">
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th>{t("时间")}</th>
                      <th>{t("模型")}</th>
                      <th>{t("来源")}</th>
                      <th>{t("错误信息")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.errorEvents.map((ev, i) => (
                      <tr key={`${ev.tsMs}-${i}`}>
                        <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                          {fmtTime(ev.tsMs)}
                        </td>
                        <td className="usage-table-mono">{ev.model}</td>
                        <td>{ev.source}</td>
                        <td style={{ color: "var(--danger-fg)", maxWidth: 420 }}>{ev.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: 额度 ==================== */}
        {tab === "quota" && (
          <div className="pt-dash-stack">
            {(quotas?.quotas || []).map((q) => (
              <div key={q.providerId} className="pt-dash-card">
                <div className="pt-dash-card-head">
                  <div>
                    <div className="pt-dash-card-title">{q.providerName}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                      {t(q.baseUrl)}
                      {q.models?.length ? ` · ${q.models.join(", ")}` : ""}
                    </div>
                  </div>
                  {q.isActive && (
                    <span className="provider-status-pill" style={{ fontSize: 12 }}>
                      <span className="status-dot online" />
                      <span>{t("已连接")}</span>
                    </span>
                  )}
                </div>
                {q.ok && q.items?.length ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {q.items.map((item, idx) => (
                      <div key={idx} className="quota-window-box">
                        <div className="quota-window-top">
                          <div>
                            <div className="quota-window-title">{t(item.planName)}</div>
                            {item.toppedUp ? (
                              <div className="quota-window-sub">
                                {t("充值 {amount}", { amount: item.toppedUp.toFixed(2) })}
                              </div>
                            ) : item.extra ? (
                              <div className="quota-window-sub">{t(item.extra)}</div>
                            ) : null}
                          </div>
                          <span className="quota-amount-text">
                            {fmtMoney(item.remaining, item.unit)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="quota-error-row">
                    <AlertCircle size={14} />
                    <span>{q.error ? t(q.error) : t("暂未获取到该供应商的余额数据")}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ==================== TAB 5: 价格 ==================== */}
        {tab === "pricing" && (
          <div className="pt-dash-card">
            <div className="pt-dash-card-head">
              <span className="pt-dash-card-title">{t("模型参考价格表 (USD / 1M Tokens)")}</span>
            </div>
            <div className="usage-table-wrap">
              <table className="usage-table">
                <thead>
                  <tr>
                    <th>{t("模型")}</th>
                    <th>{t("输入")} ($/1M)</th>
                    <th>{t("输出")} ($/1M)</th>
                    <th>{t("缓存命中")} ($/1M)</th>
                  </tr>
                </thead>
                <tbody>
                  {(stats?.pricing || []).map((row) => (
                    <tr key={row.name}>
                      <td style={{ fontWeight: 550 }}>{row.name}</td>
                      <td>${row.input.toFixed(2)}</td>
                      <td>${row.output.toFixed(2)}</td>
                      <td>${row.cacheRead.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ==================== TAB 6: 设置 (INCLUDING EXACT IMAGE 3 5-ORB SHOWCASE) ==================== */}
        {tab === "settings" && (
          <div className="pt-dash-stack">
            {/* Master Toggle + Monochrome 5-Orb Showcase (Image 3 1:1) */}
            <div className="pt-dash-card">
              <div className="pt-dash-card-head" style={{ marginBottom: 14 }}>
                <div>
                  <div className="pt-dash-card-title">{t("3D 粒子进度球（5 态实时预览）")}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                    {t("根据 Agent 实际阶段在「待机 / 深度思考 / 工具执行 / 生成回复 / 子智能体」之间平滑变形")}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Powertools</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={pluginEnabled}
                    className={`ios-switch ${pluginEnabled ? "on" : ""}`}
                    onClick={() => onTogglePlugin(!pluginEnabled)}
                  >
                    <span className="ios-switch-thumb" />
                  </button>
                </div>
              </div>
              <PowertoolsOrbShowcase />
            </div>

            {/* Theme Presets & Custom CSS */}
            <div className="pt-dash-card">
              <div className="pt-dash-card-head">
                <span className="pt-dash-card-title">{t("外观与主题")}</span>
              </div>
              <div className="pt-theme-grid" style={{ marginBottom: 14 }}>
                {POWERTOOLS_THEME_PRESETS.map((preset) => {
                  const active = cfg.cssTheme === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`pt-theme-card ${active ? "active" : ""}`}
                      onClick={() => onSaveConfig({ cssTheme: preset.id })}
                    >
                      <div className="pt-theme-card-top">
                        <span className="pt-swatch-row">
                          {preset.swatches.map((hex, i) => (
                            <span key={i} className="pt-swatch-dot" style={{ background: hex }} />
                          ))}
                        </span>
                        {active && <Check size={14} style={{ color: "var(--accent-blue)" }} />}
                      </div>
                      <div className="pt-theme-name">{t(preset.name)}</div>
                      <div className="pt-theme-sub">{t(preset.subtitle)}</div>
                    </button>
                  );
                })}
              </div>

              {cfg.cssTheme === "custom" && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>{t("自定义样式表")}</span>
                    <span style={{ fontSize: 11, color: "var(--text-muted)", fontFamily: "monospace" }}>
                      {state.customCssPath}
                    </span>
                  </div>
                  <textarea
                    className="text-input"
                    rows={5}
                    style={{ width: "100%", fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 12 }}
                    value={cssDraft}
                    onChange={(e) => setCssDraft(e.target.value)}
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                    <button type="button" className="btn-secondary" onClick={() => setCssDraft("")}>
                      {t("清空")}
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={savingCss}
                      onClick={async () => {
                        setSavingCss(true);
                        try {
                          await onSaveCss(cssDraft);
                          onShowToast("自定义 CSS 已保存并生效");
                        } finally {
                          setSavingCss(false);
                        }
                      }}
                    >
                      {savingCss ? t("保存中...") : t("保存并生效")}
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-setting-row">
                <div className="pt-setting-info">
                  <div className="pt-setting-title">{t("用户消息气泡着色")}</div>
                  <div className="pt-setting-desc">{t("按个人审美调整你发出的消息气泡底色")}</div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {BUBBLE_TINT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`pt-mini-pill ${cfg.userBubbleTint === opt.id ? "active" : ""}`}
                      onClick={() => onSaveConfig({ userBubbleTint: opt.id })}
                    >
                      <span className="pt-swatch-dot" style={{ background: opt.dot, width: 9, height: 9 }} />
                      <span>{t(opt.label)}</span>
                    </button>
                  ))}
                </div>
              </div>

              {renderSwitchRow(
                t("紧凑对话排版"),
                t("缩小聊天气泡、工具链与侧边栏行间距，一屏展示更多代码和对话"),
                cfg.compactLayout,
                (v) => onSaveConfig({ compactLayout: v })
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, paddingTop: 10 }}>
                <div>
                  <label className="provider-field-label">{t("界面字体 (UI Font)")}</label>
                  <input
                    className="text-input"
                    style={{ width: "100%" }}
                    placeholder='Inter, PingFang SC'
                    value={uiFontDraft}
                    onChange={(e) => setUiFontDraft(e.target.value)}
                    onBlur={() => onSaveConfig({ customFontFamily: uiFontDraft.trim() })}
                  />
                </div>
                <div>
                  <label className="provider-field-label">{t("代码字体 (Code Font)")}</label>
                  <input
                    className="text-input"
                    style={{ width: "100%", fontFamily: "monospace" }}
                    placeholder='JetBrains Mono, SF Mono'
                    value={codeFontDraft}
                    onChange={(e) => setCodeFontDraft(e.target.value)}
                    onBlur={() => onSaveConfig({ codeFontFamily: codeFontDraft.trim() })}
                  />
                </div>
              </div>
            </div>

            {/* Motion, Sidebar & Input Controls */}
            <div className="pt-dash-card">
              <div className="pt-dash-card-head">
                <span className="pt-dash-card-title">{t("动效与侧栏")}</span>
              </div>

              {renderSwitchRow(
                t("工作时输入框流光边框"),
                t("当 S.T.A.R.K. 正在思考或执行工具时，输入框外缘渲染丝滑旋转流光边框"),
                cfg.composerBeam,
                (v) => onSaveConfig({ composerBeam: v })
              )}

              {cfg.composerBeam && (
                <div style={{ padding: "8px 0 10px", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{t("流光配色")}</span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {BEAM_THEME_PRESETS.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className={`pt-mini-pill ${cfg.composerBeamTheme === b.id ? "active" : ""}`}
                          onClick={() => onSaveConfig({ composerBeamTheme: b.id as PowertoolsBeamTheme })}
                        >
                          {t(b.label)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                    <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                      {Number(cfg.composerBeamSpeed || 1).toFixed(1)}x
                    </span>
                    <input
                      type="range"
                      min={0.4}
                      max={2.4}
                      step={0.1}
                      value={cfg.composerBeamSpeed || 1}
                      onChange={(e) => onSaveConfig({ composerBeamSpeed: Number(e.target.value) })}
                      style={{ width: 180 }}
                    />
                  </div>
                </div>
              )}

              {renderSwitchRow(
                t("侧边栏运行中任务流光"),
                t("为正在后台运行的聊天会话条目增加柔和的流光边框高亮"),
                cfg.sidebarBeam,
                (v) => onSaveConfig({ sidebarBeam: v })
              )}

              {renderSwitchRow(
                t("摘要栏 3D 粒子进度球"),
                t("在右侧摘要面板顶部展示实时 3D 粒子进度球（后台切走自动暂停零耗电）"),
                cfg.progressOrb,
                (v) => onSaveConfig({ progressOrb: v })
              )}

              {renderSwitchRow(
                t("输入框上方 Git 分支快捷切换栏"),
                t("在输入框左上方展示当前工作区真实 Git 分支胶囊，点击即可切换本地分支"),
                cfg.composerGitBar,
                (v) => onSaveConfig({ composerGitBar: v })
              )}

              {renderSwitchRow(
                t("侧边栏聊天显示日期前缀 (MM-DD)"),
                t("在左侧最近会话与项目聊天标题前展示创建/更新日期，方便按时间回溯"),
                cfg.sidebarDatePrefix,
                (v) => onSaveConfig({ sidebarDatePrefix: v })
              )}

              {renderSwitchRow(
                t("窗口标题栏显示未读会话计数"),
                t("有未读回复时在窗口标题前自动显示 (N) 标记"),
                cfg.unreadTitleBadge,
                (v) => onSaveConfig({ unreadTitleBadge: v })
              )}

              {renderSwitchRow(
                t("默认展开思考过程与工具链"),
                t("任务完成后默认保持「用时 Xs」工具链与思维链展开，无需手动点击"),
                cfg.defaultExpandThought,
                (v) => onSaveConfig({ defaultExpandThought: v })
              )}

              {renderSwitchRow(
                t("实时会话速率与缓存命中浮标"),
                t("在输入框上方展示真实会话吞吐速度 (tok/s)、上轮耗时、Prompt 缓存命中率与上下文占用"),
                cfg.composerTelemetry,
                (v) => onSaveConfig({ composerTelemetry: v })
              )}

              {renderSwitchRow(
                t("粘贴超长文本自动转为 .txt 附件"),
                t("粘贴大段日志或源码超过阈值字符时，自动保存为 ~/.stark/powertools/pastes/*.txt 并作为附件挂载，保持输入框清爽"),
                cfg.longPasteToFile,
                (v) => onSaveConfig({ longPasteToFile: v })
              )}

              {cfg.longPasteToFile && (
                <div className="pt-setting-row">
                  <div className="pt-setting-info">
                    <div className="pt-setting-title">{t("触发转换字符阈值")}</div>
                    <div className="pt-setting-desc">{t("单次粘贴字符数超过此值时触发自动转 .txt（默认 4000）")}</div>
                  </div>
                  <input
                    type="number"
                    min={500}
                    max={100000}
                    step={500}
                    className="text-input"
                    style={{ width: 110, textAlign: "right" }}
                    value={cfg.longPasteThreshold || 4000}
                    onChange={(e) =>
                      onSaveConfig({
                        longPasteThreshold: Math.max(500, Number(e.target.value) || 4000),
                      })
                    }
                  />
                </div>
              )}
            </div>

            {/* Upstream Auto-Updater Card */}
            <div className="pt-dash-card">
              <div className="pt-dash-card-head">
                <div>
                  <div className="pt-dash-card-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span>{t("关于与更新")}</span>
                    <span className="pt-ver-pill">v{meta.installedVersion || "2.20.27"}</span>
                    {hasUpdate && updateCheck?.latestVersion && (
                      <span className="pt-update-badge">v{updateCheck.latestVersion}</span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                    {meta.repo} ·{" "}
                    {meta.syncedSkills?.length
                      ? `Skills: ${meta.syncedSkills.join(", ")}`
                      : "MIT License"}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => window.stark.openExternal(`https://github.com/${meta.repo}/releases`)}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <ExternalLink size={13} />
                    Releases
                  </span>
                </button>
              </div>

              <div className="pt-setting-row">
                <div className="pt-setting-info">
                  <div className="pt-setting-title">{t("上游更新渠道")}</div>
                  <div className="pt-setting-desc">{t("稳定版仅推送正式 Release；测试版包含 Beta / Pre-release 尝鲜版")}</div>
                </div>
                <PillSegmentedControl
                  size="sm"
                  value={cfg.updateChannel}
                  onChange={(ch) => onSaveConfig({ updateChannel: ch })}
                  options={[
                    { value: "stable", label: t("稳定版") },
                    { value: "beta", label: t("测试版") },
                  ]}
                />
              </div>

              {renderSwitchRow(
                t("启动时自动检查上游更新"),
                t("打开 S.T.A.R.K. Desktop 时静默比对 WhiteBr1ck/agy-powertools 最新 Release，发现新版在顶栏红点提醒"),
                cfg.autoCheckUpdates,
                (v) => onSaveConfig({ autoCheckUpdates: v })
              )}

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={checkingUpdate || applyingUpdate}
                    onClick={async () => {
                      setCheckingUpdate(true);
                      try {
                        const res = await onCheckUpdate(cfg.updateChannel);
                        if (!res?.ok) onShowToast(res?.error || "检查更新失败");
                        else if (res.hasUpdate) onShowToast(`v${res.latestVersion}`);
                        else onShowToast(`v${res.currentVersion} (${t("已是最新")})`);
                      } finally {
                        setCheckingUpdate(false);
                      }
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {checkingUpdate ? <Loader2 size={13.5} className="spin" /> : <RefreshCw size={13.5} />}
                      {t("检查上游更新")}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="btn-primary"
                    disabled={applyingUpdate || checkingUpdate}
                    onClick={async () => {
                      setApplyingUpdate(true);
                      try {
                        await onApplyUpdate(cfg.updateChannel);
                      } finally {
                        setApplyingUpdate(false);
                      }
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {applyingUpdate ? <Loader2 size={13.5} className="spin" /> : <Download size={13.5} />}
                      {hasUpdate && latest
                        ? `Update → v${latest.version}`
                        : t("拉取并同步上游最新版本")}
                    </span>
                  </button>

                  {updateCheck?.ok && !updateCheck.hasUpdate && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--diff-add-fg)" }}>
                      <CheckCircle2 size={14} />
                      {t("已是最新")}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    onSaveConfig({
                      cssTheme: "default",
                      compactLayout: false,
                      userBubbleTint: "default",
                      customFontFamily: "",
                      codeFontFamily: "",
                      composerBeam: true,
                      composerBeamTheme: "aurora",
                      composerBeamSpeed: 1.0,
                      sidebarBeam: true,
                      progressOrb: true,
                      composerGitBar: false,
                      sidebarDatePrefix: false,
                      unreadTitleBadge: true,
                      defaultExpandThought: false,
                      composerTelemetry: true,
                      longPasteToFile: false,
                      longPasteThreshold: 4000,
                    });
                    onShowToast(t("恢复默认"));
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <RotateCcw size={13} />
                    {t("恢复默认")}
                  </span>
                </button>
              </div>

              {latest && (
                <pre className="pt-release-notes" style={{ marginTop: 12 }}>
                  {`${latest.name || latest.tagName}${latest.publishedAt ? ` (${new Date(latest.publishedAt).toLocaleDateString()})` : ""}\n\n${latest.body?.trim() || ""}`}
                </pre>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
