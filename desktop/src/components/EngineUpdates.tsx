import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, CheckCircle2, CircleAlert, Download, Loader2, RotateCcw, X } from "lucide-react";
import type { EffectiveTheme, EngineUpdateState, LogoSeries, LogoVariant } from "../types";
import { useI18n } from "../i18n";
import { StarkAnimatedLogo } from "./StarkLogo";
import "../styles/engine-updates.css";

type Operation = () => Promise<EngineUpdateState>;
type Notice = NonNullable<EngineUpdateState["notice"]> & Pick<EngineUpdateState, "phase">;

// Subscribe once per window. The main process owns the schedule and installation.
export function useEngineUpdates() {
  const [state, setState] = useState<EngineUpdateState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<Notice>();
  const dismiss = useCallback(() => setNotice(undefined), []);
  const startup = useRef<Promise<EngineUpdateState> | null>(null);

  useEffect(() => {
    let disposed = false;
    let received = false;
    const off = window.stark.onEngineUpdate?.((next) => {
      received = true;
      setError("");
      setState(next);
      if (next.notice) setNotice({ ...next.notice, phase: next.phase });
      else if (next.phase !== "available") {
        setNotice((prev) => prev?.phase === "available" ? undefined : prev);
      }
    });
    // React StrictMode can mount effects twice. Read the one-time startup notice just once.
    startup.current ??= window.stark.engineUpdateStatus?.();
    startup.current?.then((initial) => {
      if (disposed) return;
      if (!received) setState(initial);
      if (initial.notice) {
        const first = { ...initial.notice, phase: initial.phase };
        setNotice((prev) => prev ?? first);
      }
    }).catch((err) => {
      if (!disposed && !received) setError(String(err.message || err));
    });
    return () => {
      disposed = true;
      off?.();
    };
  }, []);

  const run = async (operation: Operation) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await operation();
      setState(next);
      if (next.phase === "deferred") dismiss();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return { state, notice, error, busy, run, dismiss };
}

export type EngineUpdates = ReturnType<typeof useEngineUpdates>;

const phaseTitles: Record<EngineUpdateState["phase"], string> = {
  idle: "等待检查",
  checking: "正在检查更新",
  current: "已是最新版本",
  available: "发现引擎更新",
  updating: "正在准备更新",
  staged: "下次启动时生效",
  updated: "引擎已更新",
  error: "更新遇到问题",
  deferred: "已推迟更新",
  rolled_back: "已恢复上一版",
};

function StatusIcon({ phase }: { phase: EngineUpdateState["phase"] }) {
  if (phase === "checking" || phase === "updating") return <Loader2 size={18} className="spin" />;
  if (phase === "error") return <CircleAlert size={18} color="var(--danger-fg)" />;
  if (phase === "rolled_back") return <RotateCcw size={18} color="var(--warn-fg)" />;
  if (phase === "updated" || phase === "current") return <CheckCircle2 size={18} color="var(--diff-add-fg)" />;
  return <Download size={18} color="var(--accent-blue)" />;
}

export function EngineUpdateNotice({ updates, onOpen }: { updates: EngineUpdates; onOpen: () => void }) {
  const { t } = useI18n();
  const { state, notice, busy, error, run, dismiss } = updates;
  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => window.stark.onOpenEngineUpdates?.(() => open.current()), []);

  if (!notice || !state) return null;
  return (
    <aside className="engine-notice" aria-label={t("引擎更新通知")}>
      <StatusIcon phase={notice.phase} />
      <div>
        <div role="status">
          <div className="settings-row-label">{t(notice.title)}</div>
          <div className="settings-row-desc">{t(notice.body)}</div>
          {error && <div className="engine-problem">{error}</div>}
        </div>
        <div className="engine-buttons">
          <button className="btn-secondary" onClick={onOpen}>{t("查看更新")}</button>
          {notice.phase === "available" && state.phase === "available" && !state.external && (
            <button className="btn-secondary" disabled={busy} onClick={() => run(window.stark.engineUpdateDefer)}>
              {t("推迟 24 小时")}
            </button>
          )}
        </div>
      </div>
      <button className="icon-btn" aria-label={t("关闭通知")} onClick={dismiss}><X size={15} /></button>
    </aside>
  );
}

function Revision({ sha }: { sha: string }) {
  const { t } = useI18n();
  if (!sha) return <span>{t("未知")}</span>;
  return (
    <button
      className="engine-revision"
      title={sha}
      onClick={() => window.stark.openExternal("https://github.com/xai-org/grok-build/commit/" + encodeURIComponent(sha))}
    >
      {sha.slice(0, 8)} <ArrowUpRight size={12} />
    </button>
  );
}

interface Props {
  updates: EngineUpdates;
  desktopVersion?: string;
  companyName: string;
  theme: EffectiveTheme;
  logoSeries: LogoSeries;
  logoVariant: LogoVariant;
}

export function EngineUpdateSection({ updates, desktopVersion, companyName, theme, logoSeries, logoVariant }: Props) {
  const { t, resolvedLang } = useI18n();
  const { state, notice, busy, error, run, dismiss } = updates;
  const [confirmRollback, setConfirmRollback] = useState(false);
  const staged = state?.phase === "staged";
  const disabled = busy || staged || state?.external || state?.phase === "checking" || state?.phase === "updating";
  const version = state?.desktopVersion || desktopVersion;
  const local = state?.source === "local";

  // Status is shown inline here. Do not repeat its notification on leaving settings.
  useEffect(() => { if (notice) dismiss(); }, [dismiss, notice]);
  useEffect(() => setConfirmRollback(false), [state?.phase, state?.source]);

  return (
    <section className="engine-updates">
      <h1 className="settings-page-title">{t("关于与更新")}</h1>
      <div className="engine-identity">
        <StarkAnimatedLogo theme={theme} series={logoSeries} variant={logoVariant} showCardBackground />
        <div>
          <strong>S.T.A.R.K. Desktop{version && " v" + version}</strong>
          <div className="settings-row-desc">{companyName}</div>
        </div>
      </div>
      {!state ? (
        <div role="status" className="settings-row-line">
          {error || t("正在读取引擎信息…")}
          {error && <button className="btn-secondary" disabled={busy} onClick={() => run(window.stark.engineUpdateStatus)}>{t("重试")}</button>}
        </div>
      ) : (
        <>
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("当前引擎")} · {state.engineVersion || t("版本未知")}</div>
              <div className="settings-row-desc">
                {t("grok-build 基准提交")} <Revision sha={state.upstream} />
                {state.latest && <> · {local ? t("官方最新提交") : t("团队版对应的官方提交")} <Revision sha={state.latest} /></>}
              </div>
              <div className="settings-row-desc">
                {state.checkedAt ? t("上次检查 {time}", {
                  time: new Date(state.checkedAt).toLocaleString(resolvedLang, { dateStyle: "medium", timeStyle: "short" }),
                }) : null}
              </div>
            </div>
            <button className="btn-secondary" disabled={disabled} onClick={() => run(window.stark.engineUpdateCheck)}>
              {t("检查更新")}
            </button>
          </div>
          <div className="engine-progress">
            <StatusIcon phase={state.phase} />
            <div role="status">
              <div className="settings-row-label">
                {state.external ? t("外部引擎") : local && state.phase === "current" ? t("已检查源码") : t(phaseTitles[state.phase])}
              </div>
              {state.message && <div className="settings-row-desc">{t(state.message)}</div>}
              {error && <div className="engine-problem">{error}</div>}
            </div>
            {(state.canApply || state.phase === "available") && !staged && !state.external && (
              <div className="engine-buttons">
                {state.phase === "available" && (
                  <button className="btn-secondary" disabled={disabled} onClick={() => run(window.stark.engineUpdateDefer)}>
                    {t("推迟 24 小时")}
                  </button>
                )}
                {state.canApply && (
                  <button className="btn-primary" disabled={disabled} onClick={() => run(window.stark.engineUpdateApply)}>
                    {local ? t("立即构建") : t("下载并安装")}
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("更新来源")}</div>
              <div className="settings-row-desc">
                {local ? t("在独立目录中合并已提交的 Stark 代码与官方 main 分支，并使用 Git 和 Rust 构建。")
                  : t("仅安装 StarkDesktop 发布且通过签名验证的引擎包。")}
              </div>
            </div>
            <select
              className="pill-select"
              aria-label={t("更新来源")}
              value={state.source}
              disabled={disabled || (!local && !state.localAvailable)}
              onChange={(event) => {
                const source = event.target.value === "local" ? "local" : "team";
                run(() => window.stark.engineUpdateConfigure({ source }));
              }}
            >
              <option value="team">{t("团队发布")}</option>
              <option value="local" disabled={!state.localAvailable}>{t("本机构建")}</option>
            </select>
          </div>
          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("自动更新引擎")}</div>
              <div className="settings-row-desc">
                {state.external ? t("当前引擎由环境变量指定，检查与安装已暂停。") : state.auto
                  ? t("发现更新后先通知你，60 秒后自动准备更新。下次启动时生效，完成后再次通知。")
                  : t("自动检查并通知你，由你决定何时更新。")}
              </div>
            </div>
            <button
              role="switch"
              aria-label={t("自动更新引擎")}
              aria-checked={state.auto}
              className={state.auto ? "ios-switch on" : "ios-switch"}
              disabled={disabled}
              onClick={() => run(() => window.stark.engineUpdateConfigure({ auto: !state.auto }))}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>
          {state.canRollback && !state.external && (
            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">{t("恢复上一版引擎")}</div>
                <div className="settings-row-desc">{t("下次启动时切换到上一版引擎。")}</div>
              </div>
              {confirmRollback ? (
                <div className="engine-buttons">
                  <button className="btn-secondary" onClick={() => setConfirmRollback(false)}>{t("取消")}</button>
                  <button className="btn-danger-soft" disabled={disabled} onClick={() => {
                    setConfirmRollback(false);
                    run(window.stark.engineUpdateRollback);
                  }}>{t("确认恢复")}</button>
                </div>
              ) : (
                <button className="btn-secondary" disabled={disabled} onClick={() => setConfirmRollback(true)}>{t("恢复上一版")}</button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
