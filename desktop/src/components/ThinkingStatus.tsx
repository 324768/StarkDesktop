import React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useI18n } from "../i18n";

interface ThinkingStatusProps {
  expanded?: boolean;
  onToggle?: () => void;
}

export function ThinkingStatus({ expanded, onToggle }: ThinkingStatusProps) {
  const { t } = useI18n();
  const label = <span className="codex-thinking-shimmer" role="status">{t("正在思考")}</span>;
  if (!onToggle) return label;
  return (
    <button
      type="button"
      className="codex-thinking-live-toggle"
      aria-expanded={expanded}
      title={t("点击展开/收起实时思维链")}
      onClick={onToggle}
    >
      {label}
      {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
    </button>
  );
}
