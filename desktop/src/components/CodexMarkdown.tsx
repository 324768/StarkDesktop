import React, { useCallback, useMemo, useRef } from "react";
import { marked, type Token, type Tokens } from "marked";
import { useSyntax } from "../useSyntax";

marked.setOptions({ breaks: true, gfm: true });

const LANG_DISPLAY_NAMES: Record<string, string> = {
  sh: "Bash",
  bash: "Bash",
  zsh: "Zsh",
  shell: "Shell",
  console: "Shell",
  py: "Python",
  python: "Python",
  js: "JavaScript",
  javascript: "JavaScript",
  jsx: "JSX",
  ts: "TypeScript",
  typescript: "TypeScript",
  tsx: "TSX",
  rs: "Rust",
  rust: "Rust",
  go: "Go",
  golang: "Go",
  java: "Java",
  kt: "Kotlin",
  kotlin: "Kotlin",
  swift: "Swift",
  c: "C",
  cpp: "C++",
  "c++": "C++",
  cs: "C#",
  csharp: "C#",
  rb: "Ruby",
  ruby: "Ruby",
  php: "PHP",
  sql: "SQL",
  json: "JSON",
  jsonc: "JSON",
  yaml: "YAML",
  yml: "YAML",
  toml: "TOML",
  xml: "XML",
  html: "HTML",
  css: "CSS",
  scss: "SCSS",
  less: "LESS",
  md: "Markdown",
  markdown: "Markdown",
  diff: "Diff",
  dockerfile: "Dockerfile",
  docker: "Dockerfile",
  nginx: "Nginx",
  ini: "INI",
  env: "Env",
  graphql: "GraphQL",
  text: "Plain text",
  plaintext: "Plain text",
  txt: "Plain text",
};

function formatLangLabel(rawLang?: string, detectedLang?: string): string {
  const key = (rawLang || detectedLang || "").trim().toLowerCase().split(/\s+/)[0];
  if (!key) return "Code";
  if (LANG_DISPLAY_NAMES[key]) return LANG_DISPLAY_NAMES[key];
  return key.charAt(0).toUpperCase() + key.slice(1);
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function encodeRawCode(raw: string): string {
  try {
    return encodeURIComponent(raw);
  } catch {
    return escapeHtmlAttr(raw);
  }
}

function decodeRawCode(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

// Inline SVGs matching Codex Desktop code block header icons (</> lang, ->| wrap, copy / check)
const CODE_TAG_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline><line x1="14" y1="4" x2="10" y2="20"></line></svg>`;

const WRAP_SVG = `<svg width="14.5" height="14.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="12" x2="15" y2="12"></line><polyline points="11 8 15 12 11 16"></polyline><line x1="19" y1="5" x2="19" y2="19"></line></svg>`;

const COPY_SVG = `<svg width="14.5" height="14.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2.5"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;

const CHECK_SVG = `<svg width="14.5" height="14.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

// Strip formatting tokens only. Punctuation in identifiers, prose and code is data.
export function plainReplyText(md: string): string {
  function flatten(tokens: Token[]): string {
    return tokens.map((token): string => {
      switch (token.type) {
        case "br": return "\n";
        case "space": return token.raw;
        case "code": return token.text + (token.raw.endsWith("\n") ? "\n" : "");
        case "heading":
        case "paragraph":
        case "blockquote":
          return flatten(token.tokens ?? []) + (token.raw.endsWith("\n") ? "\n" : "");
        case "list": return token.items.map((item: Tokens.ListItem, i: number) => {
          const prefix = token.ordered ? (Number(token.start) + i) + ". " : "• ";
          return prefix + (item.task ? (item.checked ? "[x] " : "[ ] ") : "") + flatten(item.tokens);
        }).join("\n") + "\n";
        case "table": return [token.header, ...token.rows].map(row =>
          row.map((cell: Tokens.TableCell) => flatten(cell.tokens)).join("\t")
        ).join("\n") + "\n";
        case "link":
        case "image": {
          const label = flatten(token.tokens ?? []);
          return label && label !== token.href ? label + " (" + token.href + ")" : token.href;
        }
        default:
          if ("tokens" in token && token.tokens) return flatten(token.tokens);
          return "text" in token ? token.text : token.raw;
      }
    }).join("");
  }
  return flatten(marked.lexer(md)).trimEnd();
}

export function renderCodexMarkdown(md: string, syntax?: typeof import("../syntax"), wrapped?: Set<number>): string {
  const renderer = new marked.Renderer();
  let nextIndex = 0;
  renderer.code = ({ text, lang }) => {
    const index = nextIndex++;
    const wrap = !!wrapped?.has(index);
    const wrapLabel = wrap ? "取消自动换行" : "自动换行";
    const cleanLang = (lang || "").trim().split(/\s+/)[0];
    let highlighted: string | undefined;
    let detected: string | undefined;
    try {
      const result = syntax?.highlight(text, cleanLang);
      highlighted = result?.value;
      detected = result?.language;
    } catch {
      // Plain code remains readable and copyable during loading and on errors.
    }
    highlighted ??= escapeHtmlAttr(text);

    const label = formatLangLabel(cleanLang, detected);
    const encoded = encodeRawCode(text);

    return (
      `<div class="codex-code-block${wrap ? " wrapped" : ""}" data-code-index="${index}" data-raw-code="${encoded}">` +
      `<div class="codex-code-header">` +
      `<span class="codex-code-lang">${CODE_TAG_SVG}<span>${escapeHtmlAttr(label)}</span></span>` +
      `<div class="codex-code-actions">` +
      `<button type="button" class="codex-code-btn${wrap ? " active" : ""}" data-code-action="wrap" title="${wrapLabel}" aria-label="${wrapLabel}" aria-pressed="${wrap}">${WRAP_SVG}</button>` +
      `<button type="button" class="codex-code-btn" data-code-action="copy" title="复制代码" aria-label="复制代码">` +
      `<span class="codex-copy-icon">${COPY_SVG}</span>` +
      `<span class="codex-check-icon">${CHECK_SVG}</span>` +
      `</button>` +
      `</div>` +
      `</div>` +
      `<pre class="codex-code-pre"><code class="hljs">${highlighted}</code></pre>` +
      `</div>`
    );
  };
  return marked.parse(md || "", { renderer }) as string;
}

interface CodexMarkdownProps {
  markdown: string;
  className?: string;
  style?: React.CSSProperties;
}

export const CodexMarkdown: React.FC<CodexMarkdownProps> = ({
  markdown,
  className = "markdown-body",
  style,
}) => {
  const syntax = useSyntax(/\x60{3}|~{3}|^(?: {4}|\t)/m.test(markdown));
  const wrapped = useRef(new Set<number>());
  const html = useMemo(() => renderCodexMarkdown(markdown, syntax, wrapped.current), [markdown, syntax]);

  const handleClick = useCallback(async (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const btn = target.closest<HTMLButtonElement>("[data-code-action]");
    if (!btn) return;

    const action = btn.getAttribute("data-code-action");
    const block = btn.closest<HTMLElement>(".codex-code-block");
    if (!block) return;

    if (action === "wrap") {
      e.preventDefault();
      e.stopPropagation();
      const isWrapped = block.classList.toggle("wrapped");
      const index = Number(block.dataset.codeIndex);
      if (isWrapped) wrapped.current.add(index);
      else wrapped.current.delete(index);
      btn.classList.toggle("active", isWrapped);
      btn.title = isWrapped ? "取消自动换行" : "自动换行";
      btn.setAttribute("aria-pressed", String(isWrapped));
      btn.setAttribute("aria-label", btn.title);
      return;
    }

    if (action === "copy") {
      e.preventDefault();
      e.stopPropagation();
      const encoded = block.getAttribute("data-raw-code") || "";
      const raw = decodeRawCode(encoded);
      btn.disabled = true;
      const result = await window.stark?.copyText?.(raw).catch(() => undefined);
      const copied = result?.ok ?? await navigator.clipboard?.writeText(raw).then(() => true).catch(() => false);
      if (!btn.isConnected) return;
      btn.disabled = false;
      btn.classList.toggle("copied", !!copied);
      btn.title = copied ? "已复制代码" : "复制失败，请重试。";
      btn.setAttribute("aria-label", btn.title);
      const icon = btn.querySelector(".codex-copy-icon");
      if (!copied && icon) icon.textContent = "!";
      const prevTimer = Number(btn.getAttribute("data-copy-timer") || "0");
      if (prevTimer) window.clearTimeout(prevTimer);
      const timer = window.setTimeout(() => {
        btn.classList.remove("copied");
        if (icon) icon.innerHTML = COPY_SVG;
        btn.title = "复制代码";
        btn.setAttribute("aria-label", btn.title);
        btn.removeAttribute("data-copy-timer");
      }, 1600);
      btn.setAttribute("data-copy-timer", String(timer));
    }
  }, []);

  return (
    <div
      className={className}
      style={style}
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
