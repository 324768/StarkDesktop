import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { formatLanguageOptionLabel, useI18n, WORLD_LANGUAGES } from "../i18n";

interface LanguagePickerProps {
  value: string;
  onChange: (code: string) => void;
  includeAuto?: boolean;
}

export const LanguagePicker: React.FC<LanguagePickerProps> = ({
  value,
  onChange,
  includeAuto = true,
}) => {
  const { t, resolvedLang } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const options = useMemo(() => {
    const base = includeAuto ? WORLD_LANGUAGES : WORLD_LANGUAGES.filter((l) => l.code !== "auto");
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (l) =>
        l.nativeName.toLowerCase().includes(q) ||
        l.zhName.toLowerCase().includes(q) ||
        l.enName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [includeAuto, query]);

  const currentLabel = formatLanguageOptionLabel(value || (includeAuto ? "auto" : "zh-CN"), resolvedLang);

  return (
    <div ref={rootRef} style={{ position: "relative", display: "inline-block" }}>
      <button
        type="button"
        className="pill-select-btn"
        onClick={() => {
          setOpen((v) => !v);
          setQuery("");
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 180 }}>
          {currentLabel}
        </span>
        <ChevronDown size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
      </button>

      {open && (
        <div
          className="popover-menu"
          style={{
            right: 0,
            top: "calc(100% + 6px)",
            width: 268,
            padding: 8,
            zIndex: 140,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "4px 8px 8px",
              borderBottom: "1px solid var(--border-subtle)",
              marginBottom: 6,
            }}
          >
            <Search size={13.5} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            <input
              autoFocus
              className="sidebar-search-input"
              placeholder={t("搜索语言")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div style={{ maxHeight: 310, overflowY: "auto" }}>
            {options.length === 0 ? (
              <div style={{ padding: "12px 10px", fontSize: 12.5, color: "var(--text-muted)", textAlign: "center" }}>
                {t("未找到匹配的语言")}
              </div>
            ) : (
              options.map((lang) => {
                const selected = (value || "auto") === lang.code;
                const display = formatLanguageOptionLabel(lang.code, resolvedLang);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    className="menu-item"
                    style={{
                      background: selected ? "var(--bg-surface)" : undefined,
                      padding: "7px 10px",
                    }}
                    onClick={() => {
                      onChange(lang.code);
                      setOpen(false);
                    }}
                  >
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontWeight: selected ? 500 : 400,
                      }}
                    >
                      {display}
                    </span>
                    {selected && <Check size={14} style={{ flexShrink: 0 }} />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
