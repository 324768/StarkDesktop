import React, { useCallback, useMemo } from "react";
import type { DesktopState, GitSettingsConfig } from "../types";
import { useI18n } from "../i18n";

interface GitSettingsSectionProps {
  desktopState: DesktopState;
  onUpdateState: (patch: Partial<DesktopState>) => void;
}

const DEFAULT_GIT_SETTINGS: GitSettingsConfig = {
  branchPrefix: "stark/",
  prMergeMethod: "merge",
  alwaysForcePush: false,
  createDraftPr: true,
  reviewDisplayMode: "inline",
  commitInstructions: "",
  prInstructions: "",
};

export const GitSettingsSection: React.FC<GitSettingsSectionProps> = ({
  desktopState,
  onUpdateState,
}) => {
  const { t } = useI18n();
  const cfg = useMemo<GitSettingsConfig>(
    () => ({ ...DEFAULT_GIT_SETTINGS, ...(desktopState.gitSettings || {}) }),
    [desktopState.gitSettings]
  );

  const updateGit = useCallback(
    (patch: Partial<GitSettingsConfig>) => {
      onUpdateState({ gitSettings: { ...cfg, ...patch } });
    },
    [cfg, onUpdateState]
  );

  return (
    <div className="git-settings-root">
      <h1 className="settings-page-title">Git</h1>
      <p className="settings-page-subtitle">{t("选择应用与你的 Git 代码仓库的交互方式")}</p>

      {/* 1. 分支前缀 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("分支前缀")}</div>
          <div className="settings-row-desc">{t("S.T.A.R.K. 创建新分支时使用的前缀")}</div>
        </div>
        <input
          className="git-prefix-input"
          value={cfg.branchPrefix}
          placeholder="stark/"
          onChange={(e) => updateGit({ branchPrefix: e.target.value })}
        />
      </div>

      {/* 2. Pull Request 合并方法 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("Pull Request 合并方法")}</div>
          <div className="settings-row-desc">{t("选择 S.T.A.R.K. 合并 Pull Request 的方式")}</div>
        </div>
        <div className="git-inline-seg">
          <button
            type="button"
            className={`git-inline-seg-btn ${cfg.prMergeMethod === "merge" ? "active" : ""}`}
            onClick={() => updateGit({ prMergeMethod: "merge" })}
          >
            {t("合并")}
          </button>
          <button
            type="button"
            className={`git-inline-seg-btn ${cfg.prMergeMethod === "squash" ? "active" : ""}`}
            onClick={() => updateGit({ prMergeMethod: "squash" })}
          >
            {t("压缩合并")}
          </button>
        </div>
      </div>

      {/* 3. 始终强制推送 */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("始终强制推送")}</div>
          <div className="settings-row-desc">{t("从 S.T.A.R.K. 推送时使用 --force-with-lease")}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.alwaysForcePush}
          className={`ios-switch ${cfg.alwaysForcePush ? "on" : ""}`}
          onClick={() => updateGit({ alwaysForcePush: !cfg.alwaysForcePush })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 4. 创建草稿 Pull Request */}
      <div className="settings-row-line">
        <div>
          <div className="settings-row-label">{t("创建草稿 Pull Request")}</div>
          <div className="settings-row-desc">
            {t("从 S.T.A.R.K. 创建 PR 时默认使用草稿 Pull Request")}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.createDraftPr}
          className={`ios-switch ${cfg.createDraftPr ? "on" : ""}`}
          onClick={() => updateGit({ createDraftPr: !cfg.createDraftPr })}
        >
          <span className="ios-switch-thumb" />
        </button>
      </div>

      {/* 5. 审查结果呈现方式 */}
      <div className="settings-row-line notif-last-row">
        <div>
          <div className="settings-row-label">{t("审查结果呈现方式")}</div>
          <div className="settings-row-desc">
            {t("尽可能在当前聊天中启动 /review，或启动单独的审查聊天")}
          </div>
        </div>
        <div className="git-inline-seg">
          <button
            type="button"
            className={`git-inline-seg-btn ${cfg.reviewDisplayMode === "inline" ? "active" : ""}`}
            onClick={() => updateGit({ reviewDisplayMode: "inline" })}
          >
            {t("内联")}
          </button>
          <button
            type="button"
            className={`git-inline-seg-btn ${cfg.reviewDisplayMode === "separate" ? "active" : ""}`}
            onClick={() => updateGit({ reviewDisplayMode: "separate" })}
          >
            {t("单独")}
          </button>
        </div>
      </div>

      {/* 提交指令 */}
      <div className="settings-subhead" style={{ marginTop: 26, marginBottom: 4 }}>
        {t("提交指令")}
      </div>
      <div className="settings-row-desc" style={{ marginBottom: 10 }}>
        {t("将添加到提交信息生成提示中")}
      </div>
      <textarea
        className="codex-settings-textarea"
        rows={5}
        placeholder={t("添加提交信息指引...")}
        value={cfg.commitInstructions}
        onChange={(e) => updateGit({ commitInstructions: e.target.value })}
      />

      {/* Pull Request 指令 */}
      <div className="settings-subhead" style={{ marginTop: 24, marginBottom: 4 }}>
        {t("Pull Request 指令")}
      </div>
      <div className="settings-row-desc" style={{ marginBottom: 10 }}>
        {t("将添加到 PR 标题/描述生成提示中")}
      </div>
      <textarea
        className="codex-settings-textarea"
        rows={5}
        placeholder={t("添加 Pull Request 指引...")}
        value={cfg.prInstructions}
        onChange={(e) => updateGit({ prInstructions: e.target.value })}
      />
    </div>
  );
};
