import React from "react";
import { ShieldAlert } from "lucide-react";
import type { PermissionRequest } from "../types";

interface PermissionBarProps {
  request: PermissionRequest;
  onRespond: (rpcId: number, optionId?: string, cancelled?: boolean) => void;
}

export const PermissionBar: React.FC<PermissionBarProps> = ({ request, onRespond }) => {
  const title = request.toolCall?.title || request.toolCall?.kind || "Tool execution";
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
        <span>Approval required · {title}</span>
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
              {opt.name}
            </button>
          );
        })}
        <button
          className="btn-secondary"
          onClick={() => onRespond(request.rpcId, undefined, true)}
        >
          Cancel
        </button>
      </div>
    </div>
  );
};
