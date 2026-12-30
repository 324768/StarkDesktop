import React, { createContext, useCallback, useContext, useEffect, useMemo } from "react";
import { getLanguageMeta, resolveLanguageCode, WORLD_LANGUAGES } from "./languages";
import { EN_DICT, MAJOR_LANG_DICTS, ZH_TW_DICT } from "./translations-core";
import { WORLD_EXTRA_DICTS } from "./translations-world";

export { WORLD_LANGUAGES, getLanguageMeta, resolveLanguageCode } from "./languages";
export type { LanguageMeta } from "./languages";

interface I18nContextValue {
  appLanguage: string; // "auto" or BCP-47 code
  resolvedLang: string; // concrete code e.g. "en", "zh-CN", "ja", "ar"
  dir: "ltr" | "rtl";
  speechLang: string;
  t: (zhKey: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  appLanguage: "auto",
  resolvedLang: "zh-CN",
  dir: "ltr",
  speechLang: "zh-CN",
  t: (k) => k,
});

function interpolate(str: string, vars?: Record<string, string | number>): string {
  if (!vars) return str;
  return str.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

export function translateRaw(
  resolvedLang: string,
  zhKey: string,
  vars?: Record<string, string | number>
): string {
  let out = zhKey;
  if (resolvedLang === "zh-CN") {
    out = zhKey;
  } else if (resolvedLang === "zh-TW" || resolvedLang === "zh-HK") {
    out = ZH_TW_DICT[zhKey] ?? zhKey;
  } else if (resolvedLang === "en") {
    out = EN_DICT[zhKey] ?? zhKey;
  } else {
    const specific = MAJOR_LANG_DICTS[resolvedLang] || WORLD_EXTRA_DICTS[resolvedLang];
    out = specific?.[zhKey] ?? EN_DICT[zhKey] ?? zhKey;
  }
  return interpolate(out, vars);
}

export const I18nProvider: React.FC<{
  appLanguage?: string;
  children: React.ReactNode;
}> = ({ appLanguage = "auto", children }) => {
  const resolvedLang = useMemo(() => resolveLanguageCode(appLanguage), [appLanguage]);
  const meta = useMemo(() => getLanguageMeta(resolvedLang), [resolvedLang]);
  const dir: "ltr" | "rtl" = meta.rtl ? "rtl" : "ltr";

  useEffect(() => {
    document.documentElement.lang = resolvedLang;
    document.documentElement.dir = dir;
  }, [resolvedLang, dir]);

  const t = useCallback(
    (zhKey: string, vars?: Record<string, string | number>) =>
      translateRaw(resolvedLang, zhKey, vars),
    [resolvedLang]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      appLanguage,
      resolvedLang,
      dir,
      speechLang: meta.speechLang,
      t,
    }),
    [appLanguage, resolvedLang, dir, meta.speechLang, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export function formatLanguageOptionLabel(code: string, resolvedLang: string): string {
  const meta = WORLD_LANGUAGES.find((l) => l.code === code);
  if (!meta) return code;
  if (code === "auto") return translateRaw(resolvedLang, "自动检测");
  if (resolvedLang === "zh-CN" || resolvedLang === "zh-TW" || resolvedLang === "zh-HK") {
    if (meta.code.startsWith("zh-") || meta.code === "ja") return meta.nativeName;
    return meta.zhName === meta.nativeName ? meta.nativeName : `${meta.zhName} (${meta.nativeName})`;
  }
  return meta.nativeName;
}
