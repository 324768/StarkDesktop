import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, Search, Trash2 } from "lucide-react";
import type { CodeReviewConfig, DesktopState, InstalledLspServer } from "../types";
import { useI18n } from "../i18n";

interface CodeReviewSettingsSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
  onShowToast?: (msg: string) => void;
}

const NAV_LANGUAGES = [
  "Java",
  "JavaScript",
  "Kotlin",
  "LaTeX",
  "Python",
  "Rust",
  "Swift",
  "TypeScript",
];

const DEFAULT_CODE_REVIEW: CodeReviewConfig = {
  activeTab: "preferences",
  collapseTestFiles: true,
  provider: "github",
  githubInstance: "github.com",
  reviewInstructions: "",
  autoCodeReview: false,
  reviewTrigger: "on_pr_open",
  thoroughReview: false,
  autoSecurityReview: false,
  securityTrigger: "every_review",
  autoMinSeverity: "high",
  manualMinSeverity: "medium",
  codeNavigationEnabled: true,
  navDisabledProjects: [],
  navLanguages: {
    Java: true,
    JavaScript: true,
    Kotlin: true,
    LaTeX: true,
    Python: true,
    Rust: true,
    Swift: true,
    TypeScript: true,
  },
};

function fmtSize(b: number): string {
  if (!b || b <= 0) return "";
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function baseName(p: string): string {
  const clean = (p || "").replace(/\/+$/, "");
  const idx = clean.lastIndexOf("/");
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

export const CodeReviewSettingsSection: React.FC<CodeReviewSettingsSectionProps> = ({
  desktopState,
  onUpdateState,
  onShowToast,
}) => {
  const { t } = useI18n();
  const cfg = useMemo<CodeReviewConfig>(
    () => ({
      ...DEFAULT_CODE_REVIEW,
      ...(desktopState.codeReview || {}),
      navDisabledProjects: Array.isArray(desktopState.codeReview?.navDisabledProjects)
        ? desktopState.codeReview!.navDisabledProjects
        : [],
      navLanguages: {
        ...DEFAULT_CODE_REVIEW.navLanguages,
        ...(desktopState.codeReview?.navLanguages || {}),
      },
    }),
    [desktopState.codeReview]
  );

  const [openMenu, setOpenMenu] = useState<string>("none");
  const [repoQuery, setRepoQuery] = useState("");
  const [lspServers, setLspServers] = useState<InstalledLspServer[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (cfg.activeTab === "navigation") {
      window.stark
        .reviewListLsp()
        .then((list) => setLspServers(Array.isArray(list) ? list : []))
        .catch(() => setLspServers([]));
    }
  }, [cfg.activeTab]);

  useEffect(() => {
    if (openMenu === "none") return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenMenu("none");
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

  const updateCr = useCallback(
    (patch: Partial<CodeReviewConfig>) => {
      onUpdateState({ codeReview: { ...cfg, ...patch } });
    },
    [cfg, onUpdateState]
  );

  const renderSelect = <T extends string>(
    menuId: string,
    value: T,
    options: Array<{ value: T; label: string }>,
    onChange: (val: T) => void
  ) => {
    const cur = options.find((o) => o.value === value) || options[0];
    const isOpen = openMenu === menuId;
    return (
      <div className="popover-anchor">
        <button
          type="button"
          className={`notif-pill-btn ${isOpen ? "open" : ""}`}
          onClick={() => setOpenMenu(isOpen ? "none" : menuId)}
        >
          <span>{cur.label}</span>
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
                    onChange(opt.value);
                    setOpenMenu("none");
                  }}
                >
                  <span>{opt.label}</span>
                  {selected && <Check size={14.5} strokeWidth={1.9} className="notif-popover-check" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const severityOpts: Array<{ value: "critical" | "high" | "medium" | "low"; label: string }> = [
    { value: "critical", label: t("严重") },
    { value: "high", label: t("高") },
    { value: "medium", label: t("中") },
    { value: "low", label: t("低") },
  ];

  const projects = desktopState.projects || [];
  const filteredRepos = useMemo(() => {
    const q = repoQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => p.toLowerCase().includes(q));
  }, [projects, repoQuery]);

  return (
    <div ref={rootRef} className="review-settings-root">
      <h1 className="settings-page-title">{t("代码审查")}</h1>
      <p className="settings-page-subtitle">
        {t("选择 S.T.A.R.K. 如何审查你的代码仓库中的变更")}
      </p>

      {/* Top 3 Tab Pills matching Images 5, 6, 8 */}
      <div className="codex-underline-tabs" role="tablist">
        {(
          [
            ["preferences", t("偏好设置")],
            ["agent", t("审查智能体")],
            ["navigation", t("代码导航")],
          ] as const
        ).map(([tabId, label]) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={cfg.activeTab === tabId}
            className={`codex-tab-pill ${cfg.activeTab === tabId ? "active" : ""}`}
            onClick={() => updateCr({ activeTab: tabId })}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: 偏好设置 (Image 5) */}
      {cfg.activeTab === "preferences" && (
        <>
          <div className="settings-subhead notif-subhead">{t("应用偏好设置")}</div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("默认折叠测试文件")}</div>
              <div className="settings-row-desc">
                {t("关闭此选项后，打开代码审查时会展开测试文件的差异。")}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.collapseTestFiles}
              className={`ios-switch ${cfg.collapseTestFiles ? "on" : ""}`}
              onClick={() => updateCr({ collapseTestFiles: !cfg.collapseTestFiles })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="settings-row-line">
            <div className="settings-row-label">{t("代码审查服务提供商")}</div>
            {renderSelect(
              "provider",
              cfg.provider,
              [
                { value: "github", label: "GitHub" },
                { value: "gitlab", label: "GitLab" },
                { value: "local", label: t("本地 Git") },
              ],
              (provider) => updateCr({ provider })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("GitHub 实例")}</div>
              <div className="settings-row-desc">{t("选择 github.com 或已连接的实例")}</div>
            </div>
            {renderSelect(
              "ghInstance",
              cfg.githubInstance,
              [
                { value: "github.com", label: "github.com" },
                { value: "github.enterprise", label: "GitHub Enterprise" },
              ],
              (githubInstance) => updateCr({ githubInstance })
            )}
          </div>

          <div className="settings-row-line notif-last-row">
            <div className="settings-row-label">{t("代码仓库访问权限")}</div>
            <button
              type="button"
              className="notif-pill-btn"
              onClick={() =>
                window.stark.openExternal("https://github.com/settings/installations")
              }
            >
              <span>{t("在 GitHub 上管理")}</span>
              <ExternalLink size={13.5} />
            </button>
          </div>

          <div className="settings-subhead" style={{ marginTop: 26, marginBottom: 4 }}>
            {t("审查说明")}
          </div>
          <div className="settings-row-desc" style={{ marginBottom: 12 }}>
            {t("适用于所有代码仓库，会添加到你在“代码审查”中发起的审查中")}
          </div>
          <textarea
            className="codex-settings-textarea"
            rows={7}
            placeholder={t("例如：我最关心的是数据模型。告诉我我们可能在哪些地方把事情搞得太复杂了。")}
            value={cfg.reviewInstructions}
            onChange={(e) => updateCr({ reviewInstructions: e.target.value })}
          />
        </>
      )}

      {/* TAB 2: 审查智能体 (Images 6 & 7) */}
      {cfg.activeTab === "agent" && (
        <>
          <div className="browser-section-head-row" style={{ borderBottom: "none", paddingBottom: 10 }}>
            <div className="settings-subhead" style={{ margin: 0 }}>
              {t("代码仓库")}
            </div>
            {renderSelect(
              "agentProvider",
              cfg.provider,
              [
                { value: "github", label: "GitHub" },
                { value: "gitlab", label: "GitLab" },
                { value: "local", label: t("本地 Git") },
              ],
              (provider) => updateCr({ provider })
            )}
          </div>

          <div className="review-repo-search">
            <Search size={14.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            <input
              className="review-repo-search-input"
              placeholder={t("搜索代码仓库")}
              value={repoQuery}
              onChange={(e) => setRepoQuery(e.target.value)}
            />
          </div>

          {cfg.provider !== "local" ? (
            <div className="review-repo-connect-empty">
              <button
                type="button"
                className="data-inline-link-btn"
                style={{ textDecoration: "none", color: "var(--text-secondary)" }}
                onClick={() =>
                  window.stark.openExternal("https://github.com/settings/installations")
                }
              >
                {t("关联 GitHub 账户以配置代码仓库审查")}
              </button>
            </div>
          ) : filteredRepos.length === 0 ? (
            <div className="review-repo-connect-empty">{t("暂无匹配的本地代码仓库")}</div>
          ) : (
            <div style={{ marginBottom: 16 }}>
              {filteredRepos.map((proj) => (
                <div key={proj} className="settings-row-line">
                  <div>
                    <div className="settings-row-label">{baseName(proj)}</div>
                    <div className="settings-row-desc">{proj}</div>
                  </div>
                  <span className="soft-pill">{t("本地已连接")}</span>
                </div>
              ))}
            </div>
          )}

          {/* 个人偏好 */}
          <div className="settings-subhead notif-subhead" style={{ marginTop: 14 }}>
            {t("个人偏好")}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("自动代码审查")}</div>
              <div className="settings-row-desc">
                {t("如果代码仓库的审查设置与你的个人偏好不同，则以代码仓库的设置为准")}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.autoCodeReview}
              className={`ios-switch ${cfg.autoCodeReview ? "on" : ""}`}
              onClick={() => updateCr({ autoCodeReview: !cfg.autoCodeReview })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("审核触发条件")}</div>
              <div className="settings-row-desc">{t("选择 S.T.A.R.K. 何时审查你的 Pull Request")}</div>
            </div>
            {renderSelect(
              "reviewTrigger",
              cfg.reviewTrigger,
              [
                { value: "on_pr_open", label: t("打开 PR 时") },
                { value: "on_push", label: t("每次推送时") },
                { value: "manual", label: t("仅手动触发") },
              ],
              (reviewTrigger) => updateCr({ reviewTrigger })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("全面代码审查")}</div>
              <div className="settings-row-desc">{t("继续查找结果，直到 S.T.A.R.K. 不再发现新问题")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.thoroughReview}
              className={`ios-switch ${cfg.thoroughReview ? "on" : ""}`}
              onClick={() => updateCr({ thoroughReview: !cfg.thoroughReview })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          {/* 个人安全检查偏好 */}
          <div className="settings-subhead notif-subhead" style={{ marginTop: 28 }}>
            {t("个人安全检查偏好")}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("自动安全审查")}</div>
              <div className="settings-row-desc">
                {t("如果代码仓库的审查设置与你的个人偏好不同，则以代码仓库的设置为准")}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.autoSecurityReview}
              className={`ios-switch ${cfg.autoSecurityReview ? "on" : ""}`}
              onClick={() => updateCr({ autoSecurityReview: !cfg.autoSecurityReview })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("安全审查触发条件")}</div>
              <div className="settings-row-desc">
                {t("选择 S.T.A.R.K. 何时对你的 Pull Request 进行安全审查")}
              </div>
            </div>
            {renderSelect(
              "securityTrigger",
              cfg.securityTrigger,
              [
                { value: "every_review", label: t("每次运行代码审查时") },
                { value: "on_pr_open", label: t("打开 PR 时") },
                { value: "manual", label: t("仅手动触发") },
              ],
              (securityTrigger) => updateCr({ securityTrigger })
            )}
          </div>

          <div className="settings-row-line">
            <div>
              <div className="settings-row-label">{t("自动审查报告的最低严重级别")}</div>
              <div className="settings-row-desc">{t("选择自动审查报告的最低严重级别")}</div>
            </div>
            {renderSelect("autoMinSeverity", cfg.autoMinSeverity, severityOpts, (autoMinSeverity) =>
              updateCr({ autoMinSeverity })
            )}
          </div>

          <div className="settings-row-line notif-last-row">
            <div>
              <div className="settings-row-label">{t("人工审核报告的最低严重级别")}</div>
              <div className="settings-row-desc">
                {t("选择使用 @stark 请求审查时报告的最低严重级别")}
              </div>
            </div>
            {renderSelect(
              "manualMinSeverity",
              cfg.manualMinSeverity,
              severityOpts,
              (manualMinSeverity) => updateCr({ manualMinSeverity })
            )}
          </div>
        </>
      )}

      {/* TAB 3: 代码导航 (Images 8 & 9) */}
      {cfg.activeTab === "navigation" && (
        <>
          <div className="settings-row-line notif-last-row">
            <div>
              <div className="settings-row-label">{t("启用代码导航")}</div>
              <div className="settings-row-desc">{t("使用语言服务器查找项目中的定义和引用")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.codeNavigationEnabled}
              className={`ios-switch ${cfg.codeNavigationEnabled ? "on" : ""}`}
              onClick={() => updateCr({ codeNavigationEnabled: !cfg.codeNavigationEnabled })}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>

          <div className="settings-subhead notif-subhead" style={{ marginTop: 22 }}>
            {t("项目")}
          </div>

          {projects.length === 0 ? (
            <div className="settings-row-desc" style={{ padding: "14px 0" }}>
              {t("暂无已添加项目")}
            </div>
          ) : (
            projects.map((proj) => {
              const enabled = !cfg.navDisabledProjects.includes(proj);
              return (
                <div key={proj} className="settings-row-line">
                  <div style={{ minWidth: 0 }}>
                    <div className="settings-row-label">{baseName(proj)}</div>
                    <div className="settings-row-desc">{proj}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    className={`ios-switch ${enabled ? "on" : ""}`}
                    onClick={() => {
                      const next = enabled
                        ? [...cfg.navDisabledProjects, proj]
                        : cfg.navDisabledProjects.filter((x) => x !== proj);
                      updateCr({ navDisabledProjects: next });
                    }}
                  >
                    <span className="ios-switch-thumb" />
                  </button>
                </div>
              );
            })
          )}

          <div className="settings-subhead notif-subhead" style={{ marginTop: 26 }}>
            {t("语言")}
          </div>

          {NAV_LANGUAGES.map((lang) => {
            const on = cfg.navLanguages[lang] !== false;
            return (
              <div key={lang} className="settings-row-line">
                <div className="settings-row-label">{lang}</div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  className={`ios-switch ${on ? "on" : ""}`}
                  onClick={() =>
                    updateCr({
                      navLanguages: { ...cfg.navLanguages, [lang]: !on },
                    })
                  }
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>
            );
          })}

          <div className="settings-subhead notif-subhead" style={{ marginTop: 28 }}>
            {t("已安装的服务器")}
          </div>

          {lspServers.length === 0 ? (
            <div className="settings-row-desc" style={{ padding: "16px 0" }}>
              {t("暂未检测到已安装的本地语言服务器")}
            </div>
          ) : (
            lspServers.map((srv) => (
              <div key={srv.id} className="settings-row-line">
                <div style={{ minWidth: 0 }}>
                  <div className="settings-row-label">{srv.name}</div>
                  <div className="settings-row-desc">
                    {fmtSize(srv.bytes) || srv.path}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  title={srv.removable ? t("删除服务器") : srv.path}
                  onClick={async () => {
                    const res = await window.stark.reviewRemoveLsp(srv.id);
                    if (res?.ok && res.servers) {
                      setLspServers(res.servers);
                      onShowToast?.(t("已移除语言服务器"));
                    } else if (res?.error) {
                      onShowToast?.(res.error);
                    }
                  }}
                >
                  <Trash2 size={14.5} style={{ color: "var(--text-muted)" }} />
                </button>
              </div>
            ))
          )}

          <div className="browser-perms-footnote" style={{ marginTop: 12 }}>
            {t("删除服务器前，请先关闭所有仍在使用该服务器的旧版 S.T.A.R.K. 应用")}
          </div>
        </>
      )}
    </div>
  );
};
