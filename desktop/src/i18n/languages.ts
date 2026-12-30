export interface LanguageMeta {
  code: string;
  nativeName: string;
  zhName: string;
  enName: string;
  speechLang: string;
  rtl?: boolean;
}

export const WORLD_LANGUAGES: LanguageMeta[] = [
  { code: "auto", nativeName: "自动检测", zhName: "自动检测", enName: "Auto-detect", speechLang: "zh-CN" },
  { code: "zh-CN", nativeName: "简体中文", zhName: "简体中文", enName: "Chinese (Simplified)", speechLang: "zh-CN" },
  { code: "zh-TW", nativeName: "繁體中文（台灣）", zhName: "繁体中文（台湾）", enName: "Chinese (Traditional, Taiwan)", speechLang: "zh-TW" },
  { code: "zh-HK", nativeName: "繁體中文（香港）", zhName: "繁体中文（香港）", enName: "Chinese (Traditional, Hong Kong)", speechLang: "zh-HK" },
  { code: "en", nativeName: "English", zhName: "英语", enName: "English", speechLang: "en-US" },
  { code: "ja", nativeName: "日本語", zhName: "日语", enName: "Japanese", speechLang: "ja-JP" },
  { code: "ko", nativeName: "한국어", zhName: "韩语", enName: "Korean", speechLang: "ko-KR" },
  { code: "fr", nativeName: "Français", zhName: "法语", enName: "French", speechLang: "fr-FR" },
  { code: "de", nativeName: "Deutsch", zhName: "德语", enName: "German", speechLang: "de-DE" },
  { code: "es", nativeName: "Español", zhName: "西班牙语", enName: "Spanish", speechLang: "es-ES" },
  { code: "pt", nativeName: "Português", zhName: "葡萄牙语", enName: "Portuguese", speechLang: "pt-BR" },
  { code: "ru", nativeName: "Русский", zhName: "俄语", enName: "Russian", speechLang: "ru-RU" },
  { code: "it", nativeName: "Italiano", zhName: "意大利语", enName: "Italian", speechLang: "it-IT" },
  { code: "nl", nativeName: "Nederlands", zhName: "荷兰语", enName: "Dutch", speechLang: "nl-NL" },
  { code: "pl", nativeName: "Polski", zhName: "波兰语", enName: "Polish", speechLang: "pl-PL" },
  { code: "tr", nativeName: "Türkçe", zhName: "土耳其语", enName: "Turkish", speechLang: "tr-TR" },
  { code: "ar", nativeName: "العربية", zhName: "阿拉伯语", enName: "Arabic", speechLang: "ar-SA", rtl: true },
  { code: "hi", nativeName: "हिन्दी", zhName: "印地语", enName: "Hindi", speechLang: "hi-IN" },
  { code: "vi", nativeName: "Tiếng Việt", zhName: "越南语", enName: "Vietnamese", speechLang: "vi-VN" },
  { code: "th", nativeName: "ไทย", zhName: "泰语", enName: "Thai", speechLang: "th-TH" },
  { code: "id", nativeName: "Bahasa Indonesia", zhName: "印度尼西亚语", enName: "Indonesian", speechLang: "id-ID" },
  { code: "ms", nativeName: "Bahasa Melayu", zhName: "马来语", enName: "Malay", speechLang: "ms-MY" },
  { code: "uk", nativeName: "Українська", zhName: "乌克兰语", enName: "Ukrainian", speechLang: "uk-UA" },
  { code: "cs", nativeName: "Čeština", zhName: "捷克语", enName: "Czech", speechLang: "cs-CZ" },
  { code: "sv", nativeName: "Svenska", zhName: "瑞典语", enName: "Swedish", speechLang: "sv-SE" },
  { code: "da", nativeName: "Dansk", zhName: "丹麦语", enName: "Danish", speechLang: "da-DK" },
  { code: "nb", nativeName: "Norsk", zhName: "挪威语", enName: "Norwegian", speechLang: "nb-NO" },
  { code: "fi", nativeName: "Suomi", zhName: "芬兰语", enName: "Finnish", speechLang: "fi-FI" },
  { code: "el", nativeName: "Ελληνικά", zhName: "希腊语", enName: "Greek", speechLang: "el-GR" },
  { code: "he", nativeName: "עברית", zhName: "希伯来语", enName: "Hebrew", speechLang: "he-IL", rtl: true },
  { code: "hu", nativeName: "Magyar", zhName: "匈牙利语", enName: "Hungarian", speechLang: "hu-HU" },
  { code: "ro", nativeName: "Română", zhName: "罗马尼亚语", enName: "Romanian", speechLang: "ro-RO" },
  { code: "bg", nativeName: "Български", zhName: "保加利亚语", enName: "Bulgarian", speechLang: "bg-BG" },
  { code: "tl", nativeName: "Filipino", zhName: "菲律宾语", enName: "Filipino", speechLang: "fil-PH" },
  { code: "bn", nativeName: "বাংলা", zhName: "孟加拉语", enName: "Bengali", speechLang: "bn-BD" },
  { code: "fa", nativeName: "فارسی", zhName: "波斯语", enName: "Persian", speechLang: "fa-IR", rtl: true },
  { code: "sq", nativeName: "Shqip", zhName: "阿尔巴尼亚语", enName: "Albanian", speechLang: "sq-AL" },
  { code: "is", nativeName: "Íslenska", zhName: "冰岛语", enName: "Icelandic", speechLang: "is-IS" },
  { code: "ka", nativeName: "ქართული", zhName: "格鲁吉亚语", enName: "Georgian", speechLang: "ka-GE" },
  { code: "mk", nativeName: "Македонски", zhName: "马其顿语", enName: "Macedonian", speechLang: "mk-MK" },
  { code: "mn", nativeName: "Монгол", zhName: "蒙古语", enName: "Mongolian", speechLang: "mn-MN" },
  { code: "my", nativeName: "မြန်မာဘာသာ", zhName: "缅甸语", enName: "Burmese", speechLang: "my-MM" },
];

export function resolveLanguageCode(setting?: string): string {
  const raw = (setting || "auto").trim();
  if (raw && raw !== "auto") {
    const exact = WORLD_LANGUAGES.find((l) => l.code.toLowerCase() === raw.toLowerCase());
    if (exact) return exact.code;
    const prefix = raw.split("-")[0].toLowerCase();
    const byPrefix = WORLD_LANGUAGES.find((l) => l.code.toLowerCase() === prefix);
    if (byPrefix) return byPrefix.code;
  }

  const nav = (typeof navigator !== "undefined" ? navigator.language : "zh-CN") || "zh-CN";
  const lower = nav.toLowerCase();
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hant")) return "zh-TW";
  if (lower.startsWith("zh-hk") || lower.startsWith("zh-mo")) return "zh-HK";
  if (lower.startsWith("zh")) return "zh-CN";
  const exact = WORLD_LANGUAGES.find((l) => l.code.toLowerCase() === lower);
  if (exact && exact.code !== "auto") return exact.code;
  const base = lower.split("-")[0];
  const matched = WORLD_LANGUAGES.find((l) => l.code.toLowerCase() === base);
  return matched && matched.code !== "auto" ? matched.code : "en";
}

export function getLanguageMeta(code: string): LanguageMeta {
  return (
    WORLD_LANGUAGES.find((l) => l.code === code) ||
    WORLD_LANGUAGES.find((l) => l.code === "en")!
  );
}
