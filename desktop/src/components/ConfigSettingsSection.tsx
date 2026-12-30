import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FolderOpen,
  Loader2,
  Search,
  X,
  XCircle,
} from "lucide-react";
import type { AgentConfigSettings, AppInfo, DesktopState } from "../types";
import { useI18n } from "../i18n";
import { revealInFolderLabel } from "../desktopShortcuts";

interface ConfigSettingsSectionProps {
  desktopState: DesktopState;
  activeCwd: string;
  appInfo: AppInfo | null;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onShowToast?: (msg: string) => void;
}

const DEFAULT_AGENT_CONFIG: AgentConfigSettings = {
  activeTab: "local",
  scope: "user",
  approvalPolicy: "never",
  sandboxMode: "full",
  webSearch: "live",
  outputVerbosity: "model_default",
  reasoningSummary: "auto",
  workspaceToolsEnabled: true,
  cloudSpeed: "standard",
  cloudContextWindow: "",
  cloudAutoCompactLimit: "",
  cloudMaxSubagents: "",
  cloudApprovalPolicy: "on_request",
  cloudFileAccess: "read_only",
  cloudNetworkAccess: "off",
  cloudWebSearch: "off",
};

interface SelectOption<T extends string> {
  value: T;
  label: string;
  defaultTag?: boolean;
}

export const ConfigSettingsSection: React.FC<ConfigSettingsSectionProps> = ({
  desktopState,
  activeCwd,
  appInfo,
  onUpdateState,
  onShowToast,
}) => {
  const { t } = useI18n();
  const cfg = useMemo<AgentConfigSettings>(
    () => ({ ...DEFAULT_AGENT_CONFIG, ...(desktopState.agentConfig || {}) }),
    [desktopState.agentConfig]
  );

  const [openMenu, setOpenMenu] = useState<string>("none");
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [configFilePath, setConfigFilePath] = useState("");
  const [configDraft, setConfigDraft] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);

  const [diagnosing, setDiagnosing] = useState(false);
  const [diagResult, setDiagResult] = useState<{
    checks: Array<{ name: string; ok: boolean; version: string; error?: string }>;
    logPath: string;
  } | null>(null);
  const [reinstalling, setReinstalling] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openMenu === "none") return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu("none");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu("none");
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  const updateCfg = useCallback(
    (patch: Partial<AgentConfigSettings>, extra?: Partial<DesktopState>) => {
      const next: AgentConfigSettings = { ...cfg, ...patch };
      const extraPatch: Partial<DesktopState> = { ...(extra || {}) };
      // Keep top-level approvalMode in sync with Local approvalPolicy + sandboxMode
      if ("approvalPolicy" in patch || "sandboxMode" in patch) {
        if (next.approvalPolicy === "never" && next.sandboxMode === "full") {
          extraPatch.approvalMode = "full";
        } else if (next.approvalPolicy === "never") {
          extraPatch.approvalMode = "auto";
        } else {
          extraPatch.approvalMode = "ask";
        }
      }
      onUpdateState({ agentConfig: next, ...extraPatch });
    },
    [cfg, onUpdateState]
  );

  const handleOpenConfigModal = async () => {
    const res = await window.stark.configReadScoped(cfg.scope, activeCwd);
    setConfigFilePath(res.path || "~/.grok/config.toml");
    setConfigDraft(res.content || "");
    setConfigModalOpen(true);
  };

  const handleSaveConfigFile = async () => {
    setSavingConfig(true);
    try {
      const res = await window.stark.configWriteScoped(cfg.scope, activeCwd, configDraft);
      if (res.ok) {
        setConfigModalOpen(false);
        onShowToast?.(t("配置已保存"));
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDiagnose = async () => {
    setDiagnosing(true);
    try {
      const res = await window.stark.configDiagnoseTools();
      setDiagResult({ checks: res.checks || [], logPath: res.logPath || "" });
    } finally {
      setDiagnosing(false);
    }
  };

  const handleReinstall = async () => {
    setReinstalling(true);
    try {
      const res = await window.stark.configReinstallTools();
      onShowToast?.(res.ok ? t("工作空间工具已重新同步并加载") : res.error || t("重新加载失败"));
    } finally {
      setReinstalling(false);
    }
  };

  const renderDropdown = <T extends string>(
    menuId: string,
    value: T,
    options: SelectOption<T>[],
    onSelect: (val: T) => void
  ) => {
    const current = options.find((o) => o.value === value) || options[0];
    const isOpen = openMenu === menuId;
    return (
      <div className="popover-anchor">
        <button
          type="button"
          className={`notif-pill-btn ${isOpen ? "open" : ""}`}
          onClick={() => setOpenMenu(isOpen ? "none" : menuId)}
        >
          <span>
            {current.label}
            {current.defaultTag && (
              <span style={{ color: "var(--text-muted)", marginLeft: 4 }}>({t("默认")})</span>
            )}
          </span>
          <ChevronDown size={14} className="notif-pill-chevron" />
        </button>
        {isOpen && (
          <div className="notif-popover" role="listbox">
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`notif-popover-item ${selected ? "active" : ""}`}
                  onClick={() => {
                    onSelect(opt.value);
                    setOpenMenu("none");
                  }}
                >
                  <span>
                    {opt.label}
                    {opt.defaultTag && (
                      <span style={{ color: "var(--text-muted)", marginLeft: 4 }}>({t("默认")})</span>
                    )}
                  </span>
                  {selected && <Check size={15} strokeWidth={1.9} className="notif-popover-check" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div ref={rootRef} className="config-settings-root">
      {/* Header + Local / Cloud Segmented Toggle (Images 2 & 4) */}
      <div className="config-settings-header">
        <div>
          <h1 className="settings-page-title">{t("配置")}</h1>
          <p className="settings-page-subtitle" style={{ marginBottom: 18 }}>
            {cfg.activeTab === "local"
              ? t("所选计算机上运行的任务的默认设置")
              : t("云端任务的默认设置")}
          </p>
        </div>

        <div className="config-mode-switch" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={cfg.activeTab === "local"}
            className={`config-mode-tab ${cfg.activeTab === "local" ? "active" : ""}`}
            onClick={() => updateCfg({ activeTab: "local" })}
          >
            {t("本地")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={cfg.activeTab === "cloud"}
            className={`config-mode-tab ${cfg.activeTab === "cloud" ? "active" : ""}`}
            onClick={() => updateCfg({ activeTab: "cloud" })}
          >
            {t("云端")}
          </button>
        </div>
      </div>

      {cfg.activeTab === "local" ? (
        <>
          {/* 智能体配置 */}
          <div className="settings-subhead notif-subhead">{t("智能体配置")}</div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("配置范围")}</div>
            </div>
            {renderDropdown(
              "scope",
              cfg.scope,
              [
                { value: "user", label: t("用户配置") },
                { value: "project", label: t("项目配置") },
              ],
              (scope) => updateCfg({ scope })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("配置文件")}</div>
              <div className="settings-row-desc">{t("查看当前所选配置对应的 config.toml 文件")}</div>
            </div>
            <button type="button" className="voice-soft-pill" onClick={handleOpenConfigModal}>
              {t("打开")}
            </button>
          </div>

          {/* 智能体默认设置 */}
          <div className="settings-subhead notif-subhead" style={{ marginTop: 28 }}>
            {t("智能体默认设置")}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("批准策略")}</div>
              <div className="settings-row-desc">{t("选择 S.T.A.R.K. 何时请求批准")}</div>
            </div>
            {renderDropdown(
              "approvalPolicy",
              cfg.approvalPolicy,
              [
                { value: "never", label: t("从不请求审批") },
                { value: "on_request", label: t("按请求") },
                { value: "on_failure", label: t("出错时") },
                { value: "untrusted", label: t("仅不可信命令") },
              ],
              (approvalPolicy) => updateCfg({ approvalPolicy })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("沙盒设置")}</div>
              <div className="settings-row-desc">{t("选择 S.T.A.R.K. 运行命令时的权限范围")}</div>
            </div>
            {renderDropdown(
              "sandboxMode",
              cfg.sandboxMode,
              [
                { value: "full", label: t("完整访问权限") },
                { value: "workspace_write", label: t("工作区可写") },
                { value: "read_only", label: t("只读") },
              ],
              (sandboxMode) => updateCfg({ sandboxMode })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("网页搜索")}</div>
              <div className="settings-row-desc">{t("选择 S.T.A.R.K. 访问网络的方式")}</div>
            </div>
            {renderDropdown(
              "webSearch",
              cfg.webSearch,
              [
                { value: "live", label: t("实时") },
                { value: "cached", label: t("已缓存") },
                { value: "disabled", label: t("已停用") },
              ],
              (webSearch) => updateCfg({ webSearch })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("输出详细程度")}</div>
              <div className="settings-row-desc">{t("选择 S.T.A.R.K. 回复包含细节的详细程度")}</div>
            </div>
            {renderDropdown(
              "outputVerbosity",
              cfg.outputVerbosity,
              [
                { value: "model_default", label: t("模型默认") },
                { value: "concise", label: t("简洁") },
                { value: "standard", label: t("标准") },
                { value: "detailed", label: t("详细") },
              ],
              (outputVerbosity) => updateCfg({ outputVerbosity })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("推理摘要")}</div>
              <div className="settings-row-desc">{t("选择 S.T.A.R.K. 总结其推理的方式")}</div>
            </div>
            {renderDropdown(
              "reasoningSummary",
              cfg.reasoningSummary,
              [
                { value: "auto", label: t("自动") },
                { value: "concise", label: t("简洁") },
                { value: "detailed", label: t("详细") },
                { value: "off", label: t("关闭") },
              ],
              (reasoningSummary) => updateCfg({ reasoningSummary })
            )}
          </div>

          {/* 工作空间工具 (Image 3) */}
          <div className="settings-subhead notif-subhead" style={{ marginTop: 28 }}>
            {t("工作空间工具")}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("工具")}</div>
              <div className="settings-row-desc">
                {t("允许 S.T.A.R.K. 安装并提供随附的 Node.js 和 Python 工具")}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.workspaceToolsEnabled}
              className={`ios-switch ${cfg.workspaceToolsEnabled ? "on" : ""}`}
              onClick={() => updateCfg({ workspaceToolsEnabled: !cfg.workspaceToolsEnabled })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("检查工具")}</div>
              <div className="settings-row-desc">{t("检查当前捆绑包并记录诊断日志")}</div>
            </div>
            <button
              type="button"
              className="voice-soft-pill"
              disabled={diagnosing}
              onClick={handleDiagnose}
            >
              {diagnosing ? <Loader2 size={13.5} className="spin" /> : <Search size={13.5} />}
              <span>{t("诊断")}</span>
            </button>
          </div>

          <div className="settings-row-line notif-last-row">
            <div>
              <div className="settings-row-label">{t("重新安装工具")}</div>
              <div className="settings-row-desc">{t("下载新的软件包并安装，然后重新加载工具")}</div>
            </div>
            <button
              type="button"
              className="config-danger-soft-pill"
              disabled={reinstalling}
              onClick={handleReinstall}
            >
              {reinstalling ? <Loader2 size={13.5} className="spin" /> : <Download size={13.5} />}
              <span>{t("重新安装")}</span>
            </button>
          </div>

          <div className="config-version-foot">
            {t("当前版本:")} {appInfo?.version || "2.0.0"}
          </div>
        </>
      ) : (
        <>
          {/* 云端 (Image 4 1:1) */}
          <div className="settings-subhead notif-subhead">{t("模型设置")}</div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("速度")}</div>
            </div>
            {renderDropdown(
              "cloudSpeed",
              cfg.cloudSpeed,
              [
                { value: "standard", label: t("标准"), defaultTag: true },
                { value: "fast", label: t("快速") },
                { value: "deep", label: t("深度") },
              ],
              (cloudSpeed) => updateCfg({ cloudSpeed })
            )}
          </div>

          <div className="settings-subhead" style={{ marginTop: 28, marginBottom: 4 }}>
            {t("任务限制")}
          </div>
          <div className="settings-row-desc config-section-note">
            {t("Token 限额适用于所有云端模型，但各模型的 Token 数量不会超过其上限")}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("模型上下文窗口（Token 数）")}</div>
            </div>
            <input
              type="number"
              min={0}
              className="config-num-input"
              placeholder={t("模型默认值")}
              value={cfg.cloudContextWindow}
              onChange={(e) => updateCfg({ cloudContextWindow: e.target.value })}
            />
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("自动压缩上限（Token 数）")}</div>
            </div>
            <input
              type="number"
              min={0}
              className="config-num-input"
              placeholder={t("模型默认值")}
              value={cfg.cloudAutoCompactLimit}
              onChange={(e) => updateCfg({ cloudAutoCompactLimit: e.target.value })}
            />
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("并发子智能体数")}</div>
              <div className="settings-row-desc">
                {t("可在每个新建的 S.T.A.R.K. 云端任务中同时运行的最大数量")}
              </div>
            </div>
            <input
              type="number"
              min={1}
              max={32}
              className="config-num-input"
              placeholder={t("默认（通常为 6）")}
              value={cfg.cloudMaxSubagents}
              onChange={(e) => updateCfg({ cloudMaxSubagents: e.target.value })}
            />
          </div>

          <div className="settings-subhead" style={{ marginTop: 28, marginBottom: 4 }}>
            {t("权限")}
          </div>
          <div className="settings-row-desc config-section-note">
            {t("云端任务使用你的电脑时，文件和网络访问权限才会生效")}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("审批策略")}</div>
              <div className="settings-row-desc">{t("经典版云端聊天仅支持“按需”模式")}</div>
            </div>
            {renderDropdown(
              "cloudApprovalPolicy",
              cfg.cloudApprovalPolicy,
              [
                { value: "on_request", label: t("按请求"), defaultTag: true },
                { value: "never", label: t("从不") },
                { value: "on_failure", label: t("出错时") },
              ],
              (cloudApprovalPolicy) => updateCfg({ cloudApprovalPolicy })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("文件访问")}</div>
            </div>
            {renderDropdown(
              "cloudFileAccess",
              cfg.cloudFileAccess,
              [
                { value: "read_only", label: t("只读"), defaultTag: true },
                { value: "workspace_write", label: t("工作区可写") },
                { value: "full", label: t("完整访问权限") },
              ],
              (cloudFileAccess) => updateCfg({ cloudFileAccess })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("网络访问")}</div>
            </div>
            {renderDropdown(
              "cloudNetworkAccess",
              cfg.cloudNetworkAccess,
              [
                { value: "off", label: t("关闭"), defaultTag: true },
                { value: "allowlist", label: t("仅允许列表") },
                { value: "on", label: t("开启") },
              ],
              (cloudNetworkAccess) => updateCfg({ cloudNetworkAccess })
            )}
          </div>

          <div className="settings-row-line notif-last-row">
            <div>
              <div className="settings-row-label">{t("网页搜索")}</div>
            </div>
            {renderDropdown(
              "cloudWebSearch",
              cfg.cloudWebSearch,
              [
                { value: "off", label: t("关闭"), defaultTag: true },
                { value: "live", label: t("实时") },
                { value: "cached", label: t("已缓存") },
              ],
              (cloudWebSearch) => updateCfg({ cloudWebSearch })
            )}
          </div>
        </>
      )}

      {/* config.toml Editor Modal */}
      {configModalOpen && (
        <div className="voice-modal-overlay" onClick={() => setConfigModalOpen(false)}>
          <div
            className="voice-modal-card"
            style={{ maxWidth: 640 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="voice-modal-header">
              <div>
                <div className="voice-modal-title">config.toml</div>
                <div
                  className="settings-row-desc"
                  style={{ fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 11.5 }}
                >
                  {configFilePath}
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setConfigModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <textarea
              className="text-input"
              rows={15}
              style={{
                width: "100%",
                fontFamily: '"SF Mono", ui-monospace, monospace',
                fontSize: 12.5,
                lineHeight: 1.55,
              }}
              value={configDraft}
              onChange={(e) => setConfigDraft(e.target.value)}
            />

            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 12 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => window.stark.openInApp(configFilePath, "finder")}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <FolderOpen size={13.5} />
                    {t(revealInFolderLabel)}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => window.stark.configOpenFile(configFilePath)}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <ExternalLink size={13.5} />
                    {t("外部编辑器打开")}
                  </span>
                </button>
              </div>
              <button
                type="button"
                className="btn-primary"
                disabled={savingConfig}
                onClick={handleSaveConfigFile}
              >
                {t("保存配置")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tools Diagnostic Report Modal */}
      {diagResult && (
        <div className="voice-modal-overlay" onClick={() => setDiagResult(null)}>
          <div className="voice-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="voice-modal-header">
              <div className="voice-modal-title">{t("工作空间工具诊断报告")}</div>
              <button type="button" className="icon-btn" onClick={() => setDiagResult(null)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {diagResult.checks.map((c) => (
                <div key={c.name} className="config-diag-row">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {c.ok ? (
                      <CheckCircle2 size={15} style={{ color: "#16a34a" }} />
                    ) : (
                      <XCircle size={15} style={{ color: "#dc2626" }} />
                    )}
                    <span style={{ fontWeight: 550, fontSize: 13 }}>{c.name}</span>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      color: "var(--text-secondary)",
                      fontFamily: '"SF Mono", ui-monospace, monospace',
                      maxWidth: 260,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                    title={c.version || c.error}
                  >
                    {c.ok ? c.version : c.error || t("未安装")}
                  </span>
                </div>
              ))}
            </div>
            {diagResult.logPath && (
              <div
                style={{
                  marginTop: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <span
                  style={{
                    fontSize: 11.5,
                    color: "var(--text-muted)",
                    fontFamily: '"SF Mono", monospace',
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {diagResult.logPath}
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => window.stark.openInApp(diagResult.logPath, "finder")}
                >
                  {t("查看日志")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
