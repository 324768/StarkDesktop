import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, CheckCircle2, CircleAlert, Clock3, Download, Loader2, RotateCcw, X } from "lucide-react";
import type { ChatEngine, EffectiveTheme, EngineUpdateState, LogoSeries, LogoVariant } from "../types";
import { useI18n } from "../i18n";
import { engineNames } from "../useChatEngine";
import { EngineLogo } from "./EngineLogo";
import { StarkAnimatedLogo } from "./StarkLogo";
import "../styles/engine-updates.css";

type Operation = (engine: ChatEngine) => Promise<EngineUpdateState>;
type Notice = NonNullable<EngineUpdateState["notice"]> & Pick<EngineUpdateState, "phase">;

function useEngineChannel(engine: ChatEngine) {
  const [state, setState] = useState<EngineUpdateState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<Notice>();
  const dismiss = useCallback(() => setNotice(undefined), []);
  const startup = useRef<Promise<EngineUpdateState> | null>(null);
  const received = useRef(false);

  const receive = useCallback((next: EngineUpdateState) => {
    received.current = true;
    setError("");
    setState(next);
    if (next.notice) setNotice({ ...next.notice, phase: next.phase });
    else if (next.phase !== "available") {
      setNotice((prev) => prev?.phase === "available" ? undefined : prev);
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    // React StrictMode can mount effects twice. Consume each startup notice once.
    startup.current ??= window.stark.engineUpdateStatus?.(engine);
    startup.current?.then((initial) => {
      if (disposed) return;
      if (!received.current) receive(initial);
      else if (initial.notice && initial.phase !== "available") {
        const first = { ...initial.notice, phase: initial.phase };
        setNotice((prev) => prev ?? first);
      }
    }).catch((err) => {
      if (!disposed && !received.current) setError(String(err.message || err));
    });
    return () => { disposed = true; };
  }, [engine, receive]);

  const run = async (operation: Operation) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await operation(engine);
      receive(next);
      if (next.phase === "deferred") dismiss();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return { engine, state, notice, error, busy, run, receive, dismiss };
}

type Channel = ReturnType<typeof useEngineChannel>;

// One subscription per window. A long Grok build must not block a Codex update.
export function useEngineUpdates() {
  const grok = useEngineChannel("grok");
  const codex = useEngineChannel("codex");
  const focus = useRef<ChatEngine | null>(null);
  const receiveGrok = grok.receive;
  const receiveCodex = codex.receive;
  useEffect(() => window.stark.onEngineUpdate?.((next) => {
    if (next.engine === "codex") receiveCodex(next);
    else if (next.engine === "grok") receiveGrok(next);
  }), [receiveGrok, receiveCodex]);
  return { grok, codex, focus };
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
  if (phase === "idle" || phase === "deferred") return <Clock3 size={18} color="var(--text-secondary)" />;
  return <Download size={18} color="var(--accent-blue)" />;
}

function ChannelNotice({ channel, onOpen }: { channel: Channel; onOpen: () => void }) {
  const { t } = useI18n();
  const { engine, state, notice, busy, error, run, dismiss } = channel;
  if (!notice || !state) return null;
  const name = engineNames[engine];
  return (
    <aside className="engine-notice" aria-label={name + " · " + t("引擎更新通知")}>
      <StatusIcon phase={notice.phase} />
      <div>
        <div role="status">
          <div className="settings-row-label">{!notice.title.includes(name) && name + " · "}{t(notice.title)}</div>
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

export function EngineUpdateNotice({ updates, onOpen }: { updates: EngineUpdates; onOpen: () => void }) {
  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => window.stark.onOpenEngineUpdates?.(() => open.current()), []);
  if (!updates.grok.notice && !updates.codex.notice) return null;
  return (
    <div className="engine-notices">
      {[updates.grok, updates.codex].map(channel => (
        <ChannelNotice key={channel.engine} channel={channel} onOpen={() => {
          updates.focus.current = channel.engine;
          onOpen();
        }} />
      ))}
    </div>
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

function CodexRelease({ version }: { version: string }) {
  const stable = version.replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+$/.test(stable)) return <span>{version}</span>;
  return (
    <button
      className="engine-revision"
      onClick={() => window.stark.openExternal("https://github.com/openai/codex/releases/tag/rust-v" + stable)}
    >
      {stable} <ArrowUpRight size={12} />
    </button>
  );
}

function EnginePanel({ channel, focus }: { channel: Channel; focus: EngineUpdates["focus"] }) {
  const { t, resolvedLang } = useI18n();
  const { engine, state, notice, busy, error, run, dismiss } = channel;
  const panel = useRef<HTMLElement>(null);
  const [confirmRollback, setConfirmRollback] = useState(false);
  const codex = engine === "codex";
  const local = state?.source === "local";
  const official = state?.source === "official";
  const staged = state?.phase === "staged";
  const disabled = busy || staged || state?.external || state?.phase === "checking" || state?.phase === "updating";
  const name = engineNames[engine];
  const statusOnly = !!state?.message && !state.external && !local &&
    (state.phase === "current" || state.phase === "checking" || state.phase === "idle");

  useEffect(() => {
    if (focus.current !== engine) return;
    focus.current = null;
    panel.current?.scrollIntoView({ block: "nearest" });
  }, [engine, focus]);
  // Status is shown inline here. Do not repeat its notification on leaving settings.
  useEffect(() => { if (notice) dismiss(); }, [dismiss, notice]);
  useEffect(() => setConfirmRollback(false), [state?.phase, state?.source]);

  return (
    <section ref={panel} className="engine-panel" aria-label={name}>
      <div className="engine-header">
        <div>
          <div className="engine-version">
            <h2><EngineLogo engine={engine} /> {name}</h2>
            {state && <span>{!state.engineVersion ? t("版本未知") : codex
              ? <CodexRelease version={state.engineVersion} /> : state.engineVersion}</span>}
          </div>
          {state && <div className="engine-meta settings-row-desc">
            {codex ? state.latest && (
              <span>{official ? t("官方最新稳定版") : t("团队最新版本")} <CodexRelease version={state.latest} /></span>
            ) : (
              <>
                <span>{t("基准提交")} <Revision sha={state.upstream} /></span>
                {state.latest && state.upstream !== state.latest && <span>{local ? t("官方最新提交") : t("团队版对应的官方提交")} <Revision sha={state.latest} /></span>}
              </>
            )}
            {!!state.checkedAt && <span>{t("上次检查 {time}", {
              time: new Date(state.checkedAt).toLocaleString(resolvedLang, { dateStyle: "medium", timeStyle: "short" }),
            })}</span>}
          </div>}
        </div>
        {state && <button className="btn-secondary" disabled={disabled} onClick={() => run(window.stark.engineUpdateCheck)}>
          {t("检查更新")}
        </button>}
      </div>
      {!state ? (
        <div role="status" className="engine-progress">
          {error || t("正在读取引擎信息…")}
          {error && <button className="btn-secondary" disabled={busy} onClick={() => run(window.stark.engineUpdateStatus)}>{t("重试")}</button>}
        </div>
      ) : (
        <>
          <div className="engine-progress">
            <StatusIcon phase={state.phase} />
            <div role="status">
              <div className="settings-row-label">
                {state.external ? t("外部引擎") : statusOnly ? t(state.message)
                  : local && state.phase === "current" ? t("已检查源码") : t(phaseTitles[state.phase])}
              </div>
              {!statusOnly && state.message && <div className="settings-row-desc">{t(state.message)}</div>}
              {error && <div className="engine-problem" role="alert">{error}</div>}
            </div>
            {!staged && !state.external && (state.canApply || state.phase === "available") && (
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
          <div className="engine-controls">
            <label>
              {t("更新来源")}
              <select
                className="pill-select"
                aria-label={t("更新来源")}
                value={state.source}
                disabled={disabled || (!codex && !local && !state.localAvailable)}
                onChange={(event) => {
                  const source = event.target.value === "team" ? "team" : codex ? "official" : "local";
                  run(id => window.stark.engineUpdateConfigure({ source }, id));
                }}
              >
                <option value="team">{t("Stark 团队签名")}</option>
                {codex ? <option value="official">{t("OpenAI 官方稳定版")}</option>
                  : <option value="local" disabled={!state.localAvailable}>{t("本机构建")}</option>}
              </select>
            </label>
            <label>
              {t("自动更新")}
              <button
                role="switch"
                aria-label={t("自动更新引擎")}
                aria-checked={state.auto}
                className={state.auto ? "ios-switch on" : "ios-switch"}
                disabled={disabled}
                onClick={() => run(id => window.stark.engineUpdateConfigure({ auto: !state.auto }, id))}
              >
                <span className="ios-switch-thumb" />
              </button>
            </label>
          </div>
          <div className="engine-source settings-row-desc">
            {state.external ? t("当前引擎由环境变量指定，检查与安装已暂停。")
              : local ? t("在独立目录合并 Stark 已提交的代码和官方 main 分支，使用 Git 和 Rust 构建。")
              : official ? t("直接从 npm 下载 OpenAI 官方稳定版并校验完整性，跳过 Stark 团队审核。")
              : t("验证团队签名，仅安装通过审核的版本。")}
          </div>
          {state.canRollback && !state.external && (
            <div className="engine-rollback">
              {confirmRollback ? (
                <>
                  <span>{t("下次启动时恢复上一版 {name} 并暂停自动更新？", { name })}</span>
                  <div className="engine-buttons">
                    <button className="btn-secondary" onClick={() => setConfirmRollback(false)}>{t("取消")}</button>
                    <button className="btn-danger-soft" disabled={disabled} onClick={() => {
                      setConfirmRollback(false);
                      run(window.stark.engineUpdateRollback);
                    }}>{t("确认恢复")}</button>
                  </div>
                </>
              ) : (
                <button className="engine-restore" disabled={disabled} onClick={() => setConfirmRollback(true)}>
                  <RotateCcw size={13} /> {t("恢复上一版")}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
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
  const { t } = useI18n();
  const version = updates.grok.state?.desktopVersion || updates.codex.state?.desktopVersion || desktopVersion;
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
      <EnginePanel channel={updates.grok} focus={updates.focus} />
      <EnginePanel channel={updates.codex} focus={updates.focus} />
      <p className="engine-hint settings-row-desc">
        {t("自动更新会提前 60 秒通知你，可推迟 24 小时。完全退出并重新打开 Stark 后，新引擎通过验证会再次通知你。关闭自动更新后只检查并提醒。")}
      </p>
    </section>
  );
}
