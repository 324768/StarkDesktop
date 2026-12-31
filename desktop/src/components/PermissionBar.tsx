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
  onRespond: (rpcId: number, optionId?: string, cancelled?: boolean, answers?: Record<string, string[]>) => void;
}

function sanitizeOptionLabel(name: string, t: (k: string) => string): string {
  const branded = String(name || "").replace(/\bGrok(?:\s+Build)?\b/gi, "S.T.A.R.K.");
  if (/^yes,\s*proceed$/i.test(branded)) return t("允许执行");
  if (/^allow once$/i.test(branded)) return t("本次允许");
  if (/^deny$/i.test(branded)) return t("拒绝");
  return branded;
}

export const PermissionBar: React.FC<PermissionBarProps> = ({ request, source, onRespond }) => {
  const { t } = useI18n();
  if (request.questions?.length) {
    return <CodexQuestions key={request.rpcId} request={request} source={source} onRespond={onRespond} />;
  }
  const engine = sessionEngine(request.sessionId);
  const title = (request.toolCall?.title || request.toolCall?.kind || t("工具调用")).replace(
    /\bGrok(?:\s+Build)?\b/gi,
    "S.T.A.R.K."
  );
  const preview = request.toolCall?.rawInput
    ? typeof request.toolCall.rawInput === "string"
      ? request.toolCall.rawInput
      : JSON.stringify(request.toolCall.rawInput, null, 2)
    : "";

  const options = request.options && request.options.length > 0
    ? request.options
    : [
        { optionId: "allow_once", name: "Allow once", kind: "allow_once" },
        { optionId: "reject_once", name: "Deny", kind: "reject_once" },
      ];

  return (
    <div className="permission-banner">
      <div className="permission-header">
        <ShieldAlert size={15} />
        <span>
          <EngineLogo engine={engine} /> {engineNames[engine]} · {source && `${source} · `}{t("需要批准")} · {title.replace(/^Codex · /, "")}
        </span>
      </div>

      {preview && <div className="permission-preview">{preview}</div>}

      <div className="permission-actions">
        {options.map((opt) => {
          const isAllow = opt.kind?.includes("allow");
          return (
            <button
              key={opt.optionId}
              className={isAllow ? "btn-primary" : "btn-secondary"}
              onClick={() => onRespond(request.rpcId, opt.optionId, false)}
            >
              {sanitizeOptionLabel(opt.name, t)}
            </button>
          );
        })}
        <button
          className="btn-secondary"
          onClick={() => onRespond(request.rpcId, undefined, true)}
        >
          {t("取消")}
        </button>
      </div>
    </div>
  );
};
