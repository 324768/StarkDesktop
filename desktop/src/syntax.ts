import hljs from "highlight.js";

export function highlight(text: string, lang?: string) {
  if (lang && hljs.getLanguage(lang)) return hljs.highlight(text, { language: lang });
  // Run detection on a sample. Applying every grammar to a long file blocks the UI.
  if (text.length <= 4000) return hljs.highlightAuto(text);
  const { language } = hljs.highlightAuto(text.slice(0, 4000));
  return hljs.highlight(text, { language: language || "plaintext" });
}
