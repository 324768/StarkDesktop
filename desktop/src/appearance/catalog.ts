import type { AppearanceConfig, AppearanceProfile, EffectiveTheme } from "../types";

export interface ThemePresetMeta {
  id: string;
  name: string;
  tone: "adaptive" | "light" | "dark";
  light: { bg: string; fg: string; accent: string; sidebar?: string };
  dark: { bg: string; fg: string; accent: string; sidebar?: string };
}

export const THEME_PRESETS: ThemePresetMeta[] = [
  {
    id: "stark",
    name: "S.T.A.R.K.",
    tone: "adaptive",
    light: { bg: "#FFFFFF", fg: "#1A1C1F", accent: "#007AFF", sidebar: "#F7F7F7" },
    dark: { bg: "#141416", fg: "#ECECEF", accent: "#3B82F6", sidebar: "#101012" },
  },
  {
    id: "warm-paper",
    name: "暖纸书卷 · Warm Paper",
    tone: "adaptive",
    light: { bg: "#FAF7F2", fg: "#2A2520", accent: "#D97757", sidebar: "#F2EDE4" },
    dark: { bg: "#24221E", fg: "#EFE9DF", accent: "#D98A63", sidebar: "#1B1916" },
  },
  {
    id: "notion-paper",
    name: "极简米白 · Paper",
    tone: "light",
    light: { bg: "#FBFBFA", fg: "#2F3437", accent: "#2383E2", sidebar: "#F2F1EE" },
    dark: { bg: "#191919", fg: "#E6E6E5", accent: "#529CCA", sidebar: "#202020" },
  },
  {
    id: "morandi",
    name: "莫兰迪青灰 · Morandi",
    tone: "adaptive",
    light: { bg: "#EFF3F1", fg: "#222B2A", accent: "#5A7D7C", sidebar: "#E3E9E6" },
    dark: { bg: "#181D20", fg: "#E3EAEB", accent: "#7BA6A8", sidebar: "#121619" },
  },
  {
    id: "solarized-light",
    name: "经典护眼 · Solarized",
    tone: "adaptive",
    light: { bg: "#FDF6E3", fg: "#586E75", accent: "#268BD2", sidebar: "#EEE8D5" },
    dark: { bg: "#002B36", fg: "#93A1A1", accent: "#2AA198", sidebar: "#073642" },
  },
  {
    id: "lavender",
    name: "薰衣草雾 · Lavender",
    tone: "adaptive",
    light: { bg: "#F7F5FC", fg: "#241F31", accent: "#7C5CFF", sidebar: "#EFEBF8" },
    dark: { bg: "#191624", fg: "#EAE6F7", accent: "#A78BFA", sidebar: "#13101C" },
  },
  {
    id: "mint-breeze",
    name: "薄荷清风 · Mint",
    tone: "adaptive",
    light: { bg: "#F3FAF7", fg: "#192D27", accent: "#10B981", sidebar: "#E6F4EE" },
    dark: { bg: "#111C18", fg: "#E3F4EE", accent: "#34D399", sidebar: "#0C1512" },
  },
  {
    id: "obsidian",
    name: "曜石纯黑 · Obsidian",
    tone: "dark",
    light: { bg: "#0D0E12", fg: "#F2F4F8", accent: "#38BDF8", sidebar: "#08090C" },
    dark: { bg: "#0D0E12", fg: "#F2F4F8", accent: "#38BDF8", sidebar: "#08090C" },
  },
  {
    id: "tokyo-night",
    name: "东京夜 · Tokyo Night",
    tone: "dark",
    light: { bg: "#1A1B26", fg: "#C0CAF5", accent: "#7AA2F7", sidebar: "#16161E" },
    dark: { bg: "#1A1B26", fg: "#C0CAF5", accent: "#7AA2F7", sidebar: "#16161E" },
  },
  {
    id: "catppuccin",
    name: "摩卡猫 · Catppuccin",
    tone: "dark",
    light: { bg: "#1E1E2E", fg: "#CDD6F4", accent: "#CBA6F7", sidebar: "#181825" },
    dark: { bg: "#1E1E2E", fg: "#CDD6F4", accent: "#CBA6F7", sidebar: "#181825" },
  },
  {
    id: "nord",
    name: "北欧极地 · Nord",
    tone: "dark",
    light: { bg: "#2E3440", fg: "#ECEFF4", accent: "#88C0D0", sidebar: "#252A34" },
    dark: { bg: "#2E3440", fg: "#ECEFF4", accent: "#88C0D0", sidebar: "#252A34" },
  },
  {
    id: "dracula",
    name: "德古拉 · Dracula",
    tone: "dark",
    light: { bg: "#282A36", fg: "#F8F8F2", accent: "#BD93F9", sidebar: "#21222C" },
    dark: { bg: "#282A36", fg: "#F8F8F2", accent: "#BD93F9", sidebar: "#21222C" },
  },
  {
    id: "everforest",
    name: "森林深绿 · Everforest",
    tone: "dark",
    light: { bg: "#272E33", fg: "#D3C6AA", accent: "#A7C080", sidebar: "#1E2326" },
    dark: { bg: "#272E33", fg: "#D3C6AA", accent: "#A7C080", sidebar: "#1E2326" },
  },
  {
    id: "rose-pine",
    name: "玫瑰松 · Rosé Pine",
    tone: "dark",
    light: { bg: "#191724", fg: "#E0DEF4", accent: "#EBBCBA", sidebar: "#13111C" },
    dark: { bg: "#191724", fg: "#E0DEF4", accent: "#EBBCBA", sidebar: "#13111C" },
  },
];

export const ACCENT_PRESETS: Array<{ id: string; label: string; color: string }> = [
  { id: "default", label: "默认", color: "#007AFF" },
  { id: "#007AFF", label: "科技蓝", color: "#007AFF" },
  { id: "#6366F1", label: "靛青蓝", color: "#6366F1" },
  { id: "#8B5CF6", label: "星云紫", color: "#8B5CF6" },
  { id: "#EC4899", label: "樱花粉", color: "#EC4899" },
  { id: "#EF4444", label: "绯红", color: "#EF4444" },
  { id: "#F97316", label: "珊瑚橙", color: "#F97316" },
  { id: "#EAB308", label: "琥珀金", color: "#EAB308" },
  { id: "#10B981", label: "翡翠绿", color: "#10B981" },
  { id: "#06B6D4", label: "冰川青", color: "#06B6D4" },
  { id: "#18181B", label: "极简墨黑", color: "#18181B" },
];

export interface FontOptionMeta {
  id: string;
  label: string;
  category: "system" | "sans" | "chinese" | "serif" | "display" | "mono";
  source: "system" | "free-oss";
  family: string;
  cssUrl?: string;
  sample?: string;
}

export const UI_FONT_CATALOG: FontOptionMeta[] = [
  // System & macOS native
  {
    id: "system",
    label: "系统",
    category: "system",
    source: "system",
    family: typeof navigator !== "undefined" && /^Win/.test(navigator.platform)
      ? '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif'
      : '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif',
    sample: "S.T.A.R.K. 系统默认",
  },
  {
    id: "pingfang",
    label: "苹方 (PingFang SC)",
    category: "chinese",
    source: "system",
    family: '"PingFang SC", -apple-system, sans-serif',
    sample: "落霞与孤鹜齐飞",
  },
  {
    id: "songti",
    label: "华文宋体 (Songti SC)",
    category: "chinese",
    source: "system",
    family: '"Songti SC", "STSong", "Noto Serif SC", serif',
    sample: "秋水共长天一色",
  },
  {
    id: "kaiti",
    label: "华文楷体 (Kaiti SC)",
    category: "chinese",
    source: "system",
    family: '"Kaiti SC", "STKaiti", "LXGW WenKai", serif',
    sample: "物华天宝 人杰地灵",
  },
  {
    id: "yuanti",
    label: "圆体 (Yuanti SC)",
    category: "chinese",
    source: "system",
    family: '"Yuanti SC", "STYuanti", "PingFang SC", sans-serif',
    sample: "柔和圆润中文",
  },

  // Free & Open-Source Chinese / CJK Fonts
  {
    id: "noto-sans-sc",
    label: "思源黑体 (Noto Sans SC)",
    category: "chinese",
    source: "free-oss",
    family: '"Noto Sans SC", "PingFang SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@300;400;500;600;700&display=swap",
    sample: "现代清晰开源黑体",
  },
  {
    id: "noto-serif-sc",
    label: "思源宋体 (Noto Serif SC)",
    category: "chinese",
    source: "free-oss",
    family: '"Noto Serif SC", "Songti SC", serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@300;400;500;600;700&display=swap",
    sample: "书卷人文开源宋体",
  },
  {
    id: "lxgw-wenkai",
    label: "霞鹜文楷 (LXGW WenKai)",
    category: "chinese",
    source: "free-oss",
    family: '"LXGW WenKai", "Kaiti SC", serif',
    cssUrl: "https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/style.css",
    sample: "温润雅致开源楷体",
  },
  {
    id: "zcool-kuaile",
    label: "站酷快乐体 (ZCOOL KuaiLe)",
    category: "chinese",
    source: "free-oss",
    family: '"ZCOOL KuaiLe", "Yuanti SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=ZCOOL+KuaiLe&display=swap",
    sample: "活泼可爱趣味体",
  },
  {
    id: "ma-shan-zheng",
    label: "马善政毛笔楷书",
    category: "chinese",
    source: "free-oss",
    family: '"Ma Shan Zheng", "Kaiti SC", cursive',
    cssUrl: "https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&display=swap",
    sample: "书法毛笔气韵",
  },
  {
    id: "long-cang",
    label: "龙藏手写体 (Long Cang)",
    category: "chinese",
    source: "free-oss",
    family: '"Long Cang", "Kaiti SC", cursive',
    cssUrl: "https://fonts.googleapis.com/css2?family=Long+Cang&display=swap",
    sample: "洒脱手写风格",
  },

  // Free & Open-Source Modern Sans-Serif Fonts
  {
    id: "inter",
    label: "Inter",
    category: "sans",
    source: "free-oss",
    family: '"Inter", "PingFang SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap",
    sample: "Clean modern UI",
  },
  {
    id: "geist",
    label: "Geist",
    category: "sans",
    source: "free-oss",
    family: '"Geist", "PingFang SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600;700&display=swap",
    sample: "Sharp developer sans",
  },
  {
    id: "plus-jakarta-sans",
    label: "Plus Jakarta Sans",
    category: "sans",
    source: "free-oss",
    family: '"Plus Jakarta Sans", "PingFang SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700&display=swap",
    sample: "Geometric sleek",
  },
  {
    id: "dm-sans",
    label: "DM Sans",
    category: "sans",
    source: "free-oss",
    family: '"DM Sans", "PingFang SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&display=swap",
    sample: "Minimalist crisp",
  },
  {
    id: "outfit",
    label: "Outfit",
    category: "sans",
    source: "free-oss",
    family: '"Outfit", "PingFang SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&display=swap",
    sample: "Futuristic round",
  },
  {
    id: "space-grotesk",
    label: "Space Grotesk",
    category: "sans",
    source: "free-oss",
    family: '"Space Grotesk", "PingFang SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&display=swap",
    sample: "Tech editorial",
  },
  {
    id: "manrope",
    label: "Manrope",
    category: "sans",
    source: "free-oss",
    family: '"Manrope", "PingFang SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Manrope:wght@300;400;500;600;700&display=swap",
    sample: "Refined grotesque",
  },
  {
    id: "ibm-plex-sans",
    label: "IBM Plex Sans",
    category: "sans",
    source: "free-oss",
    family: '"IBM Plex Sans", "PingFang SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap",
    sample: "Industrial precision",
  },
  {
    id: "nunito",
    label: "Nunito",
    category: "sans",
    source: "free-oss",
    family: '"Nunito", "Yuanti SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Nunito:wght@300;400;500;600;700&display=swap",
    sample: "Warm friendly round",
  },
  {
    id: "avenir",
    label: "Avenir Next",
    category: "sans",
    source: "system",
    family: '"Avenir Next", "PingFang SC", sans-serif',
    sample: "macOS humanist",
  },

  // Free & Open-Source Editorial Serif Fonts
  {
    id: "lora",
    label: "Lora",
    category: "serif",
    source: "free-oss",
    family: '"Lora", "Songti SC", serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Lora:wght@400;500;600;700&display=swap",
    sample: "Warm literary serif",
  },
  {
    id: "source-serif-4",
    label: "Source Serif 4",
    category: "serif",
    source: "free-oss",
    family: '"Source Serif 4", "Songti SC", serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Source+Serif+4:wght@300;400;500;600;700&display=swap",
    sample: "Long-form reading",
  },
  {
    id: "merriweather",
    label: "Merriweather",
    category: "serif",
    source: "free-oss",
    family: '"Merriweather", "Songti SC", serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Merriweather:wght@300;400;700&display=swap",
    sample: "Classic book serif",
  },
  {
    id: "newsreader",
    label: "Newsreader",
    category: "serif",
    source: "free-oss",
    family: '"Newsreader", "Songti SC", serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Newsreader:wght@300;400;500;600&display=swap",
    sample: "Digital magazine",
  },
  {
    id: "playfair",
    label: "Playfair Display",
    category: "serif",
    source: "free-oss",
    family: '"Playfair Display", "Songti SC", serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&display=swap",
    sample: "High-contrast serif",
  },
  {
    id: "georgia",
    label: "Georgia",
    category: "serif",
    source: "system",
    family: 'Georgia, "Songti SC", serif',
    sample: "Classic screen serif",
  },

  // Expressive / Handwritten / Pixel Free & Open-Source Fonts
  {
    id: "comfortaa",
    label: "Comfortaa",
    category: "display",
    source: "free-oss",
    family: '"Comfortaa", "Yuanti SC", sans-serif',
    cssUrl: "https://fonts.googleapis.com/css2?family=Comfortaa:wght@300;400;500;600;700&display=swap",
    sample: "Rounded geometric",
  },
  {
    id: "caveat",
    label: "Caveat",
    category: "display",
    source: "free-oss",
    family: '"Caveat", "Kaiti SC", cursive',
    cssUrl: "https://fonts.googleapis.com/css2?family=Caveat:wght@400;500;600;700&display=swap",
    sample: "Handwritten note",
  },
  {
    id: "patrick-hand",
    label: "Patrick Hand",
    category: "display",
    source: "free-oss",
    family: '"Patrick Hand", "Kaiti SC", cursive',
    cssUrl: "https://fonts.googleapis.com/css2?family=Patrick+Hand&display=swap",
    sample: "Neat notebook pen",
  },
  {
    id: "silkscreen",
    label: "Silkscreen 像素",
    category: "display",
    source: "free-oss",
    family: '"Silkscreen", "PingFang SC", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=Silkscreen:wght@400;700&display=swap",
    sample: "RETRO PIXEL UI",
  },
];

export const CODE_FONT_CATALOG: FontOptionMeta[] = [
  {
    id: "system",
    label: "系统",
    category: "mono",
    source: "system",
    family: '"SF Mono", Menlo, Monaco, ui-monospace, Consolas, monospace',
    sample: "const stark = () => 42;",
  },
  {
    id: "jetbrains-mono",
    label: "JetBrains Mono",
    category: "mono",
    source: "free-oss",
    family: '"JetBrains Mono", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;600&display=swap",
    sample: "fn build() -> Result<()>",
  },
  {
    id: "fira-code",
    label: "Fira Code",
    category: "mono",
    source: "free-oss",
    family: '"Fira Code", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=Fira+Code:wght@300;400;500;600&display=swap",
    sample: "a !== b && x => y",
  },
  {
    id: "geist-mono",
    label: "Geist Mono",
    category: "mono",
    source: "free-oss",
    family: '"Geist Mono", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@300;400;500;600&display=swap",
    sample: "export default App;",
  },
  {
    id: "ibm-plex-mono",
    label: "IBM Plex Mono",
    category: "mono",
    source: "free-oss",
    family: '"IBM Plex Mono", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400;500;600&display=swap",
    sample: "SELECT * FROM logs;",
  },
  {
    id: "source-code-pro",
    label: "Source Code Pro",
    category: "mono",
    source: "free-oss",
    family: '"Source Code Pro", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=Source+Code+Pro:wght@300;400;500;600&display=swap",
    sample: "git commit -m 'ship'",
  },
  {
    id: "victor-mono",
    label: "Victor Mono",
    category: "mono",
    source: "free-oss",
    family: '"Victor Mono", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=Victor+Mono:wght@300;400;500;600&display=swap",
    sample: "// italic cursive mono",
  },
  {
    id: "space-mono",
    label: "Space Mono",
    category: "mono",
    source: "free-oss",
    family: '"Space Mono", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&display=swap",
    sample: "0xFF -> S.T.A.R.K.",
  },
  {
    id: "inconsolata",
    label: "Inconsolata",
    category: "mono",
    source: "free-oss",
    family: '"Inconsolata", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=Inconsolata:wght@300;400;500;600&display=swap",
    sample: "cargo test --release",
  },
  {
    id: "roboto-mono",
    label: "Roboto Mono",
    category: "mono",
    source: "free-oss",
    family: '"Roboto Mono", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@300;400;500;600&display=swap",
    sample: "http://127.0.0.1:3425",
  },
  {
    id: "ubuntu-mono",
    label: "Ubuntu Mono",
    category: "mono",
    source: "free-oss",
    family: '"Ubuntu Mono", "SF Mono", monospace',
    cssUrl: "https://fonts.googleapis.com/css2?family=Ubuntu+Mono:wght@400;700&display=swap",
    sample: "chmod 600 config.toml",
  },
  {
    id: "menlo",
    label: "Menlo (macOS)",
    category: "mono",
    source: "system",
    family: 'Menlo, Monaco, monospace',
    sample: "echo 'Hello S.T.A.R.K.'",
  },
];

export const DEFAULT_APPEARANCE_PROFILE: AppearanceProfile = {
  themePreset: "stark",
  accentColor: "default",
  bgColor: "",
  fgColor: "",
  uiFont: "system",
  uiFontWeight: 400,
  contentFont: "same",
  contentFontWeight: 400,
  codeFont: "system",
  codeFontWeight: 400,
};

export const DEFAULT_APPEARANCE_CONFIG: AppearanceConfig = {
  highContrast: "system",
  separateLightDark: false,
  profile: { ...DEFAULT_APPEARANCE_PROFILE },
  uiFontSize: 14,
  contentFontSize: 15,
  codeFontSize: 12,
  reduceMotion: "system",
  translucentSidebar: true,
  smartPunctuation: true,
  fullWidthPages: false,
  fontSmoothing: true,
};

export function normalizeAppearanceConfig(raw?: Partial<AppearanceConfig> | null): AppearanceConfig {
  const base = raw || {};
  return {
    highContrast:
      base.highContrast === "on" || base.highContrast === "off" ? base.highContrast : "system",
    separateLightDark: Boolean(base.separateLightDark),
    profile: { ...DEFAULT_APPEARANCE_PROFILE, ...(base.profile || {}) },
    lightProfile: base.lightProfile
      ? { ...DEFAULT_APPEARANCE_PROFILE, ...base.lightProfile }
      : undefined,
    darkProfile: base.darkProfile
      ? { ...DEFAULT_APPEARANCE_PROFILE, ...base.darkProfile }
      : undefined,
    uiFontSize: clampNum(base.uiFontSize, 11, 20, 14),
    contentFontSize: clampNum(base.contentFontSize, 12, 22, 15),
    codeFontSize: clampNum(base.codeFontSize, 10, 20, 12),
    reduceMotion:
      base.reduceMotion === "on" || base.reduceMotion === "off" ? base.reduceMotion : "system",
    translucentSidebar: base.translucentSidebar !== false,
    smartPunctuation: base.smartPunctuation !== false,
    fullWidthPages: Boolean(base.fullWidthPages),
    fontSmoothing: base.fontSmoothing !== false,
  };
}

export function getActiveAppearanceProfile(
  cfg: AppearanceConfig,
  effectiveTheme: EffectiveTheme
): AppearanceProfile {
  if (cfg.separateLightDark) {
    if (effectiveTheme === "dark") {
      return cfg.darkProfile || cfg.profile;
    }
    return cfg.lightProfile || cfg.profile;
  }
  return cfg.profile;
}

export function resolveEffectiveColors(
  profile: AppearanceProfile,
  effectiveTheme: EffectiveTheme
): { bg: string; fg: string; accent: string; sidebar: string; isDarkBg: boolean } {
  const preset = THEME_PRESETS.find((p) => p.id === profile.themePreset) || THEME_PRESETS[0];
  const palette = effectiveTheme === "dark" ? preset.dark : preset.light;
  const bg = normalizeHex(profile.bgColor) || palette.bg;
  const fg = normalizeHex(profile.fgColor) || palette.fg;
  const accent =
    profile.accentColor && profile.accentColor !== "default"
      ? normalizeHex(profile.accentColor) || palette.accent
      : palette.accent;
  const isDarkBg = getRelativeLuminance(bg) < 0.35;
  const sidebar =
    !normalizeHex(profile.bgColor) && palette.sidebar
      ? palette.sidebar
      : mixHex(bg, isDarkBg ? "#000000" : "#000000", isDarkBg ? 0.18 : 0.035);
  return { bg, fg, accent, sidebar, isDarkBg };
}

export function clampNum(val: any, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeHex(raw?: string | null): string | null {
  const clean = String(raw || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    const r = clean[1];
    const g = clean[2];
    const b = clean[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = normalizeHex(hex) || "#FFFFFF";
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  const r = Math.round(r1 * (1 - w) + r2 * w);
  const g = Math.round(g1 * (1 - w) + g2 * w);
  const b = Math.round(b1 * (1 - w) + b2 * w);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b
    .toString(16)
    .padStart(2, "0")}`.toUpperCase();
}

export function hexAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function findFontMeta(id: string, isCode = false): FontOptionMeta {
  const list = isCode ? CODE_FONT_CATALOG : UI_FONT_CATALOG;
  return list.find((f) => f.id === id) || list[0];
}
