import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Check,
  Gauge,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type {
  AllQuotasResponse,
  ProviderQuotaConfig,
  ProviderQuotaItem,
  ProviderQuotaResult,
  UsageStatsResponse,
} from "../types";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { useI18n } from "../i18n";

const DEFAULT_SCRIPT_TEMPLATE = `{
  request: {
    url: "{{baseUrl}}/user/balance",
    method: "GET",
    headers: {
      "Authorization": "Bearer {{apiKey}}"
    }
  },
  extractor: function(response) {
    return {
      isValid: true,
      remaining: Number(response.balance ?? response.data?.balance ?? 0),
      unit: "USD"
    };
  }
}`;

function formatNumberCompact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function formatCurrency(val: number | null | undefined, unit: string): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  if (unit === "%") return `${Math.round(val)}%`;
  const u = (unit || "").toUpperCase();
  if (u === "CNY" || u === "RMB") return `¥${val.toFixed(2)}`;
  if (u === "USD") return `$${val.toFixed(val < 1 && val > 0 ? 4 : 2)}`;
  return `${val.toFixed(2)}${unit ? ` ${unit}` : ""}`;
}

function formatTimeShort(tsMs: number): string {
  const d = new Date(tsMs);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${min}`;
}

interface UsageBillingSectionProps {
  sessionUsage: any;
  onJumpToProviders: () => void;
}

export const UsageBillingSection: React.FC<UsageBillingSectionProps> = ({
  sessionUsage,
  onJumpToProviders,
}) => {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<"overview" | "analytics">("overview");
  const [quotaResp, setQuotaResp] = useState<AllQuotasResponse | null>(null);
  const [loadingQuotas, setLoadingQuotas] = useState(false);
  const [refreshingProviderId, setRefreshingProviderId] = useState<string | null>(null);

  // Per-provider cc-switch quota config editor state
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [cfgTemplate, setCfgTemplate] = useState<"auto" | "newapi" | "sub2api" | "script">("auto");
  const [cfgAccessToken, setCfgAccessToken] = useState("");
  const [cfgUserId, setCfgUserId] = useState("");
  const [cfgUnit, setCfgUnit] = useState("USD");
  const [cfgScript, setCfgScript] = useState(DEFAULT_SCRIPT_TEMPLATE);
  const [savingCfg, setSavingCfg] = useState(false);

  // Analytics state (cc-switch Usage Statistics)
  const [statsRange, setStatsRange] = useState<"1d" | "7d" | "30d" | "all">("30d");
  const [chartMetric, setChartMetric] = useState<"tokens" | "requests" | "cost">("tokens");
  const [stats, setStats] = useState<UsageStatsResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const loadQuotas = useCallback(async () => {
    setLoadingQuotas(true);
    try {
      const res = await window.stark.queryProviderQuotas();
      setQuotaResp(res);
    } catch {
      // keep previous
    } finally {
      setLoadingQuotas(false);
    }
  }, []);

  const latestRange = React.useRef(0);
  const loadStats = useCallback(async (range: "1d" | "7d" | "30d" | "all") => {
    const request = ++latestRange.current;
    setLoadingStats(true);
    try {
      const res = await window.stark.getUsageStats(range);
      if (request === latestRange.current) setStats(res);
    } catch {
      // ignore
    } finally {
      if (request === latestRange.current) setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    loadQuotas();
  }, [loadQuotas]);

  useEffect(() => {
    loadStats(statsRange);
  }, [loadStats, statsRange]);

  const refreshSingleProvider = async (providerId: string) => {
    setRefreshingProviderId(providerId);
    try {
      const res = await window.stark.queryProviderQuotas(providerId);
      const updatedItem = res?.quotas?.[0];
      if (updatedItem) {
        setQuotaResp((prev) => {
          if (!prev) return res;
          return {
            ...prev,
            queriedAt: Date.now(),
            quotas: prev.quotas.map((q) => (q.providerId === providerId ? updatedItem : q)),
          };
        });
      }
    } finally {
      setRefreshingProviderId(null);
    }
  };

  const openConfigEditor = (q: ProviderQuotaResult) => {
    if (editingProviderId === q.providerId) {
      setEditingProviderId(null);
      return;
    }
    const existing = q.quotaConfig;
    setEditingProviderId(q.providerId);
    setCfgTemplate(existing?.templateType || "auto");
    setCfgAccessToken(existing?.accessToken || "");
    setCfgUserId(existing?.userId || "");
    setCfgUnit(existing?.unit || "USD");
    setCfgScript(existing?.scriptCode || DEFAULT_SCRIPT_TEMPLATE);
  };

  const handleSaveQuotaConfig = async (providerId: string) => {
    setSavingCfg(true);
    try {
      const cfg: ProviderQuotaConfig = {
        templateType: cfgTemplate,
        accessToken: cfgAccessToken.trim() || undefined,
        userId: cfgUserId.trim() || undefined,
        unit: cfgUnit || "USD",
        scriptCode: cfgTemplate === "script" ? cfgScript : undefined,
      };
      await window.stark.saveProviderQuotaConfig(providerId, cfg);
      setEditingProviderId(null);
      await refreshSingleProvider(providerId);
    } finally {
      setSavingCfg(false);
    }
  };

  const maxChartVal = useMemo(() => {
    if (!stats?.daily?.length) return 1;
    const vals = stats.daily.map((d) =>
      chartMetric === "tokens" ? d.totalTokens : chartMetric === "requests" ? d.requests : d.costUsd
    );
    return Math.max(...vals, 0.0001);
  }, [stats, chartMetric]);

  const renderQuotaItemRow = (item: ProviderQuotaItem, idx: number) => {
    const isPercent = item.unit === "%";
    const hasTotal = typeof item.total === "number" && item.total > 0;
    const remPct = isPercent
      ? Math.max(0, Math.min(100, item.remaining ?? 0))
      : hasTotal && typeof item.remaining === "number"
        ? Math.max(0, Math.min(100, (item.remaining / item.total!) * 100))
        : null;
    const lowWarn =
      (remPct !== null && remPct < 20) ||
      (!isPercent && typeof item.remaining === "number" && item.remaining <= 0);

    const formatResetHint = (sec?: number): string | null => {
      if (!sec || sec <= 0) return null;
      const hrs = Math.floor(sec / 3600);
      const mins = Math.floor((sec % 3600) / 60);
      const days = Math.floor(hrs / 24);
      if (days > 0) return t("{d}天{h}小时后重置", { d: days, h: hrs % 24 });
      if (hrs > 0) return t("{h}小时{m}分钟后重置", { h: hrs, m: mins });
      return t("{m}分钟后重置", { m: mins });
    };

    const localizedSub = (() => {
      if (item.resetAfterSeconds) return formatResetHint(item.resetAfterSeconds);
      if (item.toppedUp || item.granted) {
        const parts: string[] = [];
        if (item.toppedUp && item.toppedUp > 0) {
          parts.push(t("充值 {amount}", { amount: item.toppedUp.toFixed(2) }));
        }
        if (item.granted && item.granted > 0) {
          parts.push(t("赠送 {amount}", { amount: item.granted.toFixed(2) }));
        }
        if (parts.length > 0) return parts.join(" · ");
      }
      if (item.resetHint) return t(item.resetHint);
      if (item.extra) return t(item.extra);
      return null;
    })();

    return (
      <div key={`${item.planName}-${idx}`} className="quota-window-box">
        <div className="quota-window-top">
          <div>
            <div className="quota-window-title">{t(item.planName)}</div>
            {localizedSub && <div className="quota-window-sub">{localizedSub}</div>}
          </div>
          <div className="quota-window-right">
            {isPercent ? (
              <span className={`quota-amount-text ${lowWarn ? "low" : ""}`}>
                {t("剩余 {pct}%", { pct: Math.round(item.remaining ?? 0) })}
              </span>
            ) : item.remaining !== null ? (
              <span className={`quota-amount-text ${lowWarn ? "low" : ""}`}>
                {formatCurrency(item.remaining, item.unit)}
                {hasTotal && (
                  <span className="quota-amount-total">
                    {" "}
                    / {formatCurrency(item.total, item.unit)}
                  </span>
                )}
              </span>
            ) : item.used !== null && item.used !== undefined ? (
              <span className="quota-amount-text">
                {t("已用")} {formatCurrency(item.used, item.unit)}
              </span>
            ) : null}
          </div>
        </div>

        {remPct !== null && (
          <div className="quota-progress-track">
            <div
              className={`quota-progress-fill ${lowWarn ? "low" : ""}`}
              style={{ width: `${Math.max(2, remPct)}%` }}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="usage-billing-wrap">
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h1 className="settings-page-title">{t("使用情况和计费")}</h1>
          <p className="settings-page-subtitle">{t("跟踪你的使用情况并查看限额")}</p>
        </div>
        <button
          className="btn-secondary"
          onClick={() => {
            loadQuotas();
            loadStats(statsRange);
          }}
          disabled={loadingQuotas || loadingStats}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <RefreshCw size={13.5} className={loadingQuotas || loadingStats ? "spin" : ""} />
            {t("刷新")}
          </span>
        </button>
      </div>

      {/* Smooth Sliding Pill Tabs: Overview | Analytics */}
      <div className="usage-tabs-bar">
        <PillSegmentedControl
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: "overview", label: t("概览") },
            { value: "analytics", label: t("分析") },
          ]}
        />
      </div>

      {subTab === "overview" ? (
        <>
          {/* Top Unified Summary Banner (Image 6 style) */}
          <div className="usage-unified-banner">
            <div className="usage-unified-left">
              <Gauge size={18} strokeWidth={1.7} style={{ color: "var(--text-primary)", flexShrink: 0 }} />
              <div>
                <div className="settings-row-label">{t("多模型供应商额度自动同步")}</div>
                <div className="settings-row-desc">
                  {t("自动拉取「模型提供商」中所有已配置供应商的真实余额与限额（支持 DeepSeek、Codex、OpenRouter、硅基流动、中转站与自定义脚本）。")}
                </div>
              </div>
            </div>
            <button className="btn-secondary" onClick={onJumpToProviders}>
              {t("管理提供商")}
            </button>
          </div>

          {/* Dynamic Per-Provider Quota Cards */}
          <div className="usage-section-block">
            <div className="usage-section-header">
              <span className="usage-section-title">{t("供应商限额与余额")}</span>
              {quotaResp?.quotas && (
                <span className="usage-badge-soft">
                  {quotaResp.quotas.length === 1
                    ? t("共 1 个提供商")
                    : t("共 {n} 个提供商", { n: quotaResp.quotas.length })}
                </span>
              )}
            </div>

            {loadingQuotas && !quotaResp ? (
              <div className="usage-empty-box">
                <Loader2 size={16} className="spin" />
                <span>{t("正在自动查询所有模型供应商的实时额度...")}</span>
              </div>
            ) : (
              <div className="quota-cards-stack">
                {(quotaResp?.quotas || []).map((q) => {
                  const isRefreshing = refreshingProviderId === q.providerId;
                  const canConfigure =
                    q.providerId !== "builtin-xai" && q.providerId !== "detected-codex-oauth";
                  const isEditing = editingProviderId === q.providerId;

                  return (
                    <div key={q.providerId} className="quota-provider-card">
                      <div className="quota-provider-head">
                        <div className="quota-provider-meta">
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span className="quota-provider-name">{q.providerName}</span>
                            {q.isActive && (
                              <span className="provider-status-pill" style={{ fontSize: 12 }}>
                                <span className="status-dot online" />
                                <span>{t("已连接")}</span>
                              </span>
                            )}
                            {q.planType && <span className="usage-badge-soft">{q.planType}</span>}
                          </div>
                          <div className="quota-provider-url">
                            {t(q.baseUrl)}
                            {q.models?.length > 0 ? ` · ${q.models.slice(0, 3).join(", ")}${q.models.length > 3 ? ` +${q.models.length - 3}` : ""}` : ""}
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                          {canConfigure && (
                            <button
                              type="button"
                              className={`icon-btn ${isEditing ? "active" : ""}`}
                              style={{ width: 28, height: 28 }}
                              onClick={() => openConfigEditor(q)}
                              title={t("配置用量查询（中转站 / New API / 脚本）")}
                            >
                              <SlidersHorizontal size={13.5} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 28, height: 28 }}
                            onClick={() => refreshSingleProvider(q.providerId)}
                            disabled={isRefreshing}
                            title={t("刷新此供应商额度")}
                          >
                            <RefreshCw size={13.5} className={isRefreshing ? "spin" : ""} />
                          </button>
                        </div>
                      </div>

                      {/* Real Quota / Balance Items */}
                      {q.ok && q.items && q.items.length > 0 ? (
                        <div className="quota-windows-list">
                          {q.items.map((item, idx) => renderQuotaItemRow(item, idx))}
                        </div>
                      ) : (
                        <div className="quota-error-row">
                          <AlertCircle size={14} style={{ flexShrink: 0 }} />
                          <span>{q.error ? t(q.error) : t("暂未获取到该供应商的余额数据")}</span>
                          {canConfigure && !isEditing && (
                            <button
                              type="button"
                              className="quota-inline-action"
                              onClick={() => openConfigEditor(q)}
                            >
                              {t("配置查询")}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Inline cc-switch Quota Config Editor (New API / Sub2API / Custom Script) */}
                      {isEditing && (
                        <div className="quota-config-editor">
                          <div className="quota-config-head">
                            <span>{t("配置用量查询（兼容 CC Switch 模板）")}</span>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 24, height: 24 }}
                              onClick={() => setEditingProviderId(null)}
                            >
                              <X size={13} />
                            </button>
                          </div>

                          <PillSegmentedControl
                            size="sm"
                            style={{ alignSelf: "flex-start" }}
                            value={cfgTemplate}
                            onChange={setCfgTemplate}
                            options={[
                              { value: "auto", label: t("自动检测") },
                              { value: "newapi", label: "New API" },
                              { value: "sub2api", label: "Sub2API" },
                              { value: "script", label: t("自定义脚本") },
                            ]}
                          />

                          {cfgTemplate === "newapi" && (
                            <div className="quota-config-grid">
                              <div>
                                <div className="quota-field-label">Access Token</div>
                                <input
                                  type="password"
                                  className="text-input"
                                  style={{ width: "100%" }}
                                  placeholder={t("New API 系统访问令牌")}
                                  value={cfgAccessToken}
                                  onChange={(e) => setCfgAccessToken(e.target.value)}
                                />
                              </div>
                              <div>
                                <div className="quota-field-label">User ID (New-Api-User)</div>
                                <input
                                  className="text-input"
                                  style={{ width: "100%" }}
                                  placeholder="例如 1"
                                  value={cfgUserId}
                                  onChange={(e) => setCfgUserId(e.target.value)}
                                />
                              </div>
                              <div>
                                <div className="quota-field-label">{t("币种单位")}</div>
                                <select
                                  className="pill-select"
                                  style={{ width: "100%" }}
                                  value={cfgUnit}
                                  onChange={(e) => setCfgUnit(e.target.value)}
                                >
                                  <option value="USD">USD ($)</option>
                                  <option value="CNY">CNY (¥)</option>
                                </select>
                              </div>
                            </div>
                          )}

                          {cfgTemplate === "sub2api" && (
                            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                              {t("将自动使用当前供应商的 API Key 请求 /v1/usage 查询中转站剩余额度。")}
                            </div>
                          )}

                          {cfgTemplate === "script" && (
                            <div>
                              <div className="quota-field-label">
                                {t("查询脚本（支持 {{baseUrl}}、{{apiKey}}、{{accessToken}}、{{userId}}）")}
                              </div>
                              <textarea
                                className="text-input"
                                rows={8}
                                style={{
                                  width: "100%",
                                  fontFamily: '"SF Mono", ui-monospace, monospace',
                                  fontSize: 11.5,
                                  lineHeight: 1.5,
                                  resize: "vertical",
                                }}
                                value={cfgScript}
                                onChange={(e) => setCfgScript(e.target.value)}
                              />
                            </div>
                          )}

                          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => setEditingProviderId(null)}
                            >
                              {t("取消")}
                            </button>
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={savingCfg}
                              onClick={() => handleSaveQuotaConfig(q.providerId)}
                            >
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                {savingCfg ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                                {t("保存并查询")}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Usage Summary (Image 6 bottom section) */}
          <div className="usage-section-block">
            <div className="usage-section-header">
              <div>
                <div className="usage-section-title">{t("最近的用量汇总")}</div>
                <div className="settings-row-desc">{t("近 30 天本地真实会话消耗统计与当前活跃会话明细")}</div>
              </div>
              <button className="btn-secondary" onClick={() => setSubTab("analytics")}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <BarChart3 size={13.5} />
                  {t("查看完整分析")}
                </span>
              </button>
            </div>

            <div className="usage-kpi-grid">
              <div className="usage-kpi-card">
                <div className="usage-kpi-label">{t("近 30 天消耗 Tokens")}</div>
                <div className="usage-kpi-val">
                  {formatNumberCompact(stats?.totals.totalTokens || 0)}
                </div>
                <div className="usage-kpi-sub">
                  {t("输入")} {formatNumberCompact(stats?.totals.inputTokens || 0)} · {t("输出")}{" "}
                  {formatNumberCompact(stats?.totals.outputTokens || 0)}
                </div>
              </div>
              <div className="usage-kpi-card">
                <div className="usage-kpi-label">{t("近 30 天估算成本")}</div>
                <div className="usage-kpi-val">
                  {formatCurrency(stats?.totals.costUsd || 0, "USD")}
                </div>
                <div className="usage-kpi-sub">
                  {t("共 {n} 次请求轮次", { n: stats?.totals.turns || 0 })}
                </div>
              </div>
              <div className="usage-kpi-card">
                <div className="usage-kpi-label">{t("缓存命中率")}</div>
                <div className="usage-kpi-val">
                  {(stats?.totals.cacheHitRate || 0).toFixed(1)}%
                </div>
                <div className="usage-kpi-sub">
                  {t("缓存命中")} {formatNumberCompact(stats?.totals.cachedTokens || 0)}
                </div>
              </div>
            </div>

            {sessionUsage?.usage && (
              <div className="quota-provider-card" style={{ marginTop: 10 }}>
                <div className="settings-row-label" style={{ marginBottom: 6 }}>
                  {t("当前活跃会话实时用量")}
                </div>
                <div className="usage-live-session-grid">
                  <div>
                    <span className="usage-kpi-label">{t("输入 Tokens")}</span>
                    <div className="usage-live-val">
                      {(sessionUsage.usage.inputTokens ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <span className="usage-kpi-label">{t("输出 Tokens")}</span>
                    <div className="usage-live-val">
                      {(sessionUsage.usage.outputTokens ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <span className="usage-kpi-label">{t("缓存命中 Tokens")}</span>
                    <div className="usage-live-val">
                      {(sessionUsage.usage.cachedInputTokens ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <span className="usage-kpi-label">{t("推理 Tokens")}</span>
                    <div className="usage-live-val">
                      {(sessionUsage.usage.reasoningTokens ?? 0).toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* ==================== 分析 Tab (cc-switch Usage Statistics) ==================== */
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
            <PillSegmentedControl
              size="sm"
              value={statsRange}
              onChange={setStatsRange}
              options={[
                { value: "1d", label: t("今天") },
                { value: "7d", label: t("近 7 天") },
                { value: "30d", label: t("近 30 天") },
                { value: "all", label: t("全部") },
              ]}
            />

            <PillSegmentedControl
              size="sm"
              value={chartMetric}
              onChange={setChartMetric}
              options={[
                { value: "tokens", label: "Tokens" },
                { value: "requests", label: t("请求数") },
                { value: "cost", label: t("费用") },
              ]}
            />
          </div>

          {/* 4 KPI Summary Cards */}
          <div className="usage-kpi-grid four">
            <div className="usage-kpi-card">
              <div className="usage-kpi-label">{t("总成本 (估算)")}</div>
              <div className="usage-kpi-val">
                {formatCurrency(stats?.totals.costUsd || 0, "USD")}
              </div>
              <div className="usage-kpi-sub">
                {t("扫描 {n} 个本地会话日志", { n: stats?.scannedFiles || 0 })}
              </div>
            </div>
            <div className="usage-kpi-card">
              <div className="usage-kpi-label">{t("总请求轮次")}</div>
              <div className="usage-kpi-val">{(stats?.totals.turns || 0).toLocaleString()}</div>
              <div className="usage-kpi-sub">
                {t("模型调用 {n} 次", { n: stats?.totals.calls || 0 })}
              </div>
            </div>
            <div className="usage-kpi-card">
              <div className="usage-kpi-label">{t("真实消耗 Tokens")}</div>
              <div className="usage-kpi-val">
                {formatNumberCompact(stats?.totals.totalTokens || 0)}
              </div>
              <div className="usage-kpi-sub">
                In {formatNumberCompact(stats?.totals.inputTokens || 0)} · Out{" "}
                {formatNumberCompact(stats?.totals.outputTokens || 0)}
              </div>
            </div>
            <div className="usage-kpi-card">
              <div className="usage-kpi-label">{t("缓存命中率")}</div>
              <div className="usage-kpi-val">{(stats?.totals.cacheHitRate || 0).toFixed(1)}%</div>
              <div className="usage-kpi-sub">
                {t("推理")} {formatNumberCompact(stats?.totals.reasoningTokens || 0)}
              </div>
            </div>
          </div>

          {/* Daily Trend Bar Chart */}
          <div className="quota-provider-card" style={{ marginTop: 14 }}>
            <div className="settings-row-label" style={{ marginBottom: 12 }}>
              {t("使用趋势")}
            </div>
            {!stats?.daily?.length ? (
              <div className="usage-empty-box" style={{ padding: "24px 0" }}>
                <span>{t("所选时间范围内暂无用量记录")}</span>
              </div>
            ) : (
              <div className="usage-bar-chart">
                {stats.daily.slice(-24).map((d) => {
                  const val =
                    chartMetric === "tokens"
                      ? d.totalTokens
                      : chartMetric === "requests"
                        ? d.requests
                        : d.costUsd;
                  const pct = Math.max(4, Math.round((val / maxChartVal) * 100));
                  const labelVal =
                    chartMetric === "tokens"
                      ? `${formatNumberCompact(d.totalTokens)} tokens`
                      : chartMetric === "requests"
                        ? `${d.requests} 次`
                        : formatCurrency(d.costUsd, "USD");
                  return (
                    <div
                      key={d.date}
                      className="usage-bar-col"
                      title={`${d.date}\n${labelVal}\n输入 ${formatNumberCompact(d.inputTokens)} · 输出 ${formatNumberCompact(d.outputTokens)}`}
                    >
                      <div className="usage-bar-track">
                        <div className="usage-bar-fill" style={{ height: `${pct}%` }} />
                      </div>
                      <span className="usage-bar-date">{d.date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Per-Model Breakdown Table */}
          <div className="quota-provider-card" style={{ marginTop: 14 }}>
            <div className="settings-row-label" style={{ marginBottom: 10 }}>
              {t("按模型统计")}
            </div>
            {!stats?.byModel?.length ? (
              <div style={{ fontSize: 12.5, color: "var(--text-muted)", padding: "8px 0" }}>
                {t("暂无模型调用数据")}
              </div>
            ) : (
              <div className="usage-table-wrap">
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th>{t("模型")}</th>
                      <th>{t("轮次")}</th>
                      <th>{t("输入")}</th>
                      <th>{t("输出")}</th>
                      <th>{t("缓存命中")}</th>
                      <th>{t("总计")}</th>
                      <th>{t("估算成本")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.byModel.map((m) => (
                      <tr key={m.model}>
                        <td className="usage-table-mono">{m.model}</td>
                        <td>{m.requests}</td>
                        <td>{formatNumberCompact(m.inputTokens)}</td>
                        <td>{formatNumberCompact(m.outputTokens)}</td>
                        <td>{formatNumberCompact(m.cachedTokens)}</td>
                        <td style={{ fontWeight: 550 }}>{formatNumberCompact(m.totalTokens)}</td>
                        <td>{formatCurrency(m.costUsd, "USD")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Turn Log */}
          <div className="quota-provider-card" style={{ marginTop: 14 }}>
            <div className="settings-row-label" style={{ marginBottom: 10 }}>
              {t("最近调用日志")}
            </div>
            {!stats?.recentTurns?.length ? (
              <div style={{ fontSize: 12.5, color: "var(--text-muted)", padding: "8px 0" }}>
                {t("暂无调用日志")}
              </div>
            ) : (
              <div className="usage-table-wrap">
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th>{t("时间")}</th>
                      <th>{t("模型")}</th>
                      <th>{t("输入")}</th>
                      <th>{t("输出")}</th>
                      <th>{t("缓存")}</th>
                      <th>{t("估算成本")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recentTurns.slice(0, 20).map((tr, idx) => (
                      <tr key={`${tr.tsMs}-${idx}`}>
                        <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                          {formatTimeShort(tr.tsMs)}
                        </td>
                        <td className="usage-table-mono">{tr.model}</td>
                        <td>{formatNumberCompact(tr.inputTokens)}</td>
                        <td>{formatNumberCompact(tr.outputTokens)}</td>
                        <td>{formatNumberCompact(tr.cachedTokens)}</td>
                        <td>{formatCurrency(tr.costUsd, "USD")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
