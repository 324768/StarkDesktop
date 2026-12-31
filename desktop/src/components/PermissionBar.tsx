import React from "react";
import { ShieldAlert } from "lucide-react";
import type { PermissionRequest } from "../types";
import { useI18n } from "../i18n";
import { engineNames, sessionEngine } from "../useChatEngine";
import { CodexQuestions } from "./CodexQuestions";
import { EngineLogo } from "./EngineLogo";

export interface PermissionBarProps {
  request: PermissionRequest;
  source?: string;
  onRespond: (rpcId: number, optionId?: string, cancelled?: boolean, answers?: Record<string, string[]>) => Promise<void>;
}

function sanitizeOptionLabel(name: string, t: (k: string) => string): string {
  const branded = String(name || "").replace(/\bGrok(?:\s+Build)?\b/gi, "S.T.A.R.K.");
  if (/^yes,\s*proceed$/i.test(branded)) return t("本次允许");
  if (/^yes, and don't ask again for bash commands$/i.test(branded)) return t("允许后续所有 Bash 命令");
  if (/^no, and tell .* what to do differently$/i.test(branded)) return t("拒绝");
  if (/^no, and don't ask again for this command$/i.test(branded)) return t("始终拒绝此命令");
  if (/^always allow$/i.test(branded)) return t("始终允许");
  if (/^reject once$/i.test(branded)) return t("拒绝");
  if (/^allow once$/i.test(branded)) return t("本次允许");
  if (/^deny$/i.test(branded)) return t("拒绝");
  return branded;
}

export const PermissionBar: React.FC<PermissionBarProps> = ({ request, source, onRespond }) => {
  const { t } = useI18n();
  const [busy, setBusy] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  if (request.questions?.length) {
    return <CodexQuestions key={request.rpcId} request={request} source={source} onRespond={onRespond} />;
  }
  const engine = sessionEngine(request.sessionId);
  const raw = request.toolCall?.rawInput;
  const command = raw?.variant === "Bash" && typeof raw.command === "string" ? raw.command : "";
  const title = command ? t("运行命令") : (request.toolCall?.title || request.toolCall?.kind || t("工具调用")).replace(
    /\bGrok(?:\s+Build)?\b/gi,
    "S.T.A.R.K."
  );
  const preview = command && !raw.is_background && Object.keys(raw).every(k =>
    ["variant", "command", "description", "is_background"].includes(k))
    ? command : typeof raw === "string" ? raw : raw ? JSON.stringify(raw, null, 2) : "";

  const options = request.options && request.options.length > 0
    ? request.options
    : [
        { optionId: "allow_once", name: "Allow once", kind: "allow_once" },
        { optionId: "reject_once", name: "Deny", kind: "reject_once" },
      ];

  const persistent = (kind: string) => Boolean(kind?.includes("always"));
  const canCollapse = options.some(opt => persistent(opt.kind)) && options.some(opt => !persistent(opt.kind));
  const respond = async (event: React.MouseEvent, optionId?: string) => {
    if (busy || event.detail > 1) return;
    setBusy(true);
    try { await onRespond(request.rpcId, optionId, !optionId); }
    finally { setBusy(false); }
  };
  return (
    <div className="permission-banner" role="alertdialog" aria-label={t("需要批准")}>
      <div className="permission-header">
        <ShieldAlert size={15} />
        <span>
          <EngineLogo engine={engine} /> {engineNames[engine]} · {source && `${source} · `}{t("需要批准")} · {title.replace(/^Codex · /, "")}
        </span>
      </div>

      {preview && <div className="permission-preview">{preview}</div>}

      <div className="permission-actions">
        {options.filter(opt => !canCollapse || expanded || !persistent(opt.kind)).map((opt) => {
          const isAllow = opt.kind?.includes("allow") && !persistent(opt.kind);
          return (
            <button
              key={opt.optionId}
              className={isAllow ? "btn-primary" : "btn-secondary"}
              disabled={busy}
              onClick={event => void respond(event, opt.optionId)}
            >
              {sanitizeOptionLabel(opt.name, t)}
            </button>
          );
        })}
        {canCollapse && (
          <button type="button" className="btn-secondary" disabled={busy} aria-expanded={expanded}
            onClick={() => setExpanded(v => !v)}>
            {expanded ? t("收起") : t("更多")}
          </button>
        )}
        <button
          className="btn-secondary"
          disabled={busy}
          onClick={event => void respond(event)}
        >
          {t("取消")}
        </button>
      </div>
    </div>
  );
};
