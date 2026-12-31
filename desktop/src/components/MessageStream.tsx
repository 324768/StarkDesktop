import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Copy,
  FileText,
  FoldVertical,
  Loader2,
  MessageCircle,
  MessageSquareText,
  Mic,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Search,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Undo2,
  Volume2,
  Wrench,
} from "lucide-react";
import type { AssistantTimelineBlock, ChatMessage, GitRepoStatus, QuoteComment, ToolCallItem } from "../types";
import { CodexMarkdown, plainReplyText } from "./CodexMarkdown";
import { ConversationTimeline } from "./ConversationTimeline";
import { QuoteDetailTrigger } from "./QuoteDetailPopover";
import { PowertoolsOrbCanvas, inferPowertoolsOrbMode } from "./PowertoolsRuntime";
import { speakWithPersona } from "../voice/voiceUtils";
import { useI18n } from "../i18n";

/**
 * Pixel-accurate Codex rounded-square terminal prompt icon ([>_]) from Images 1 & 2.
 */
const CodexTerminalIcon: React.FC<{ size?: number; strokeWidth?: number; style?: React.CSSProperties }> = ({
  size = 15,
  strokeWidth = 1.35,
  style,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0, ...style }}
    aria-hidden="true"
  >
    <rect x="1.75" y="2.25" width="12.5" height="11.5" rx="2.6" />
    <path d="M4.8 6.2L7.05 8.05L4.8 9.9" />
    <line x1="8.35" y1="10.05" x2="11.15" y2="10.05" />
  </svg>
);

/**
 * Pixel-accurate Codex rounded-square [±] file diff icon (Images 1 & 2).
 */
const CodexDiffSquareIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.45"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="2.25" y="2.25" width="13.5" height="13.5" rx="3.5" />
    <line x1="9" y1="5.6" x2="9" y2="9.6" />
    <line x1="7" y1="7.6" x2="11" y2="7.6" />
    <line x1="7" y1="11.8" x2="11" y2="11.8" />
  </svg>
);

interface EditedFileEntry {
  path: string;
  displayPath: string;
  dirPrefix: string;
  fileName: string;
  additions: number;
  deletions: number;
}

function normalizeRelPath(rawPath: string, activeCwd?: string): string {
  let clean = String(rawPath || "").trim().replace(/^["']|["']$/g, "");
  if (!clean) return "";
  if (activeCwd) {
    const cwdClean = activeCwd.replace(/\/+$/, "") + "/";
    if (clean.startsWith(cwdClean)) {
      clean = clean.slice(cwdClean.length);
    }
  }
  return clean.replace(/^\.\//, "");
}

function countDiffLines(oldStr: string, newStr: string): { additions: number; deletions: number } {
  const oldLines = oldStr ? oldStr.split(/\r?\n/) : [];
  const newLines = newStr ? newStr.split(/\r?\n/) : [];
  let prefix = 0;
  while (prefix < oldLines.length && prefix < newLines.length && oldLines[prefix] === newLines[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }
  return {
    deletions: Math.max(0, oldLines.length - prefix - suffix),
    additions: Math.max(0, newLines.length - prefix - suffix),
  };
}

function parseUnifiedDiffCounts(text: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of String(text || "").split(/\r?\n/)) {
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) additions++;
    else if (line.startsWith("-")) deletions++;
  }
  return { additions, deletions };
}

function isFileEditTool(tc: ToolCallItem): boolean {
  const kind = String(tc.kind || "").toLowerCase();
  const title = String(tc.title || "").toLowerCase();
  if (kind === "edit" || kind === "write" || kind === "delete" || kind === "patch") return true;
  if (kind === "read" || kind === "search" || kind === "execute" || kind === "fetch") return false;
  if (/\b(read|view|open|search|grep|find|glob|list|run|bash|shell|exec)\b/.test(title)) {
    if (!/\b(edit|write|patch|create|modify|replace|apply_edits|str_replace|delete)\b/.test(title)) {
      return false;
    }
  }
  if (
    /\b(edit|edited|write|wrote|patch|patched|create|created|modify|modified|replace|apply_edits|str_replace|insert|update_file|multi_edit|delete_file)\b|已编辑|已修改|已写入|已创建|编辑文件|写入文件/.test(
      title
    )
  ) {
    return true;
  }
  const inp = tc.rawInput && typeof tc.rawInput === "object" ? tc.rawInput : null;
  if (inp && (inp.Replacement !== undefined || inp.new_string !== undefined || inp.new_str !== undefined || inp.Content !== undefined || inp.edits || inp.patch)) {
    return true;
  }
  return false;
}

function extractEditedFilesFromTurn(
  msg: ChatMessage,
  activeCwd?: string,
  gitStatus?: GitRepoStatus | null
): EditedFileEntry[] {
  const allTools: ToolCallItem[] = [];
  const seenToolIds = new Set<string>();
  const pushTool = (tc: ToolCallItem) => {
    const id = tc.toolCallId || `${tc.title}-${allTools.length}`;
    if (seenToolIds.has(id)) return;
    seenToolIds.add(id);
    allTools.push(tc);
  };
  for (const b of msg.timeline || []) {
    if (b.kind === "tools") {
      for (const tc of b.tools) pushTool(tc);
    }
  }
  for (const tc of msg.toolCalls || []) pushTool(tc);

  const byPath = new Map<string, { rawPath: string; additions: number; deletions: number }>();
  const addEntry = (rawPath: string, add = 0, del = 0) => {
    const rel = normalizeRelPath(rawPath, activeCwd);
    if (!rel) return;
    const prev = byPath.get(rel);
    if (prev) {
      prev.additions += add;
      prev.deletions += del;
    } else {
      byPath.set(rel, { rawPath, additions: add, deletions: del });
    }
  };

  for (const tc of allTools) {
    if (!isFileEditTool(tc)) continue;
    const inp = tc.rawInput && typeof tc.rawInput === "object" ? tc.rawInput : null;
    let extractedAny = false;

    // 1. Multi-file edits array (e.g. apply_edits)
    if (inp && Array.isArray(inp.edits)) {
      for (const ed of inp.edits) {
        const p = ed?.path || ed?.Path || ed?.file_path;
        if (!p) continue;
        extractedAny = true;
        let add = 0;
        let del = 0;
        if (typeof ed.create === "string") {
          add += ed.create.split(/\r?\n/).length;
        } else if (Array.isArray(ed.hunks)) {
          for (const h of ed.hunks) {
            const c = countDiffLines(String(h?.target || ""), String(h?.replacement || ""));
            add += c.additions;
            del += c.deletions;
          }
        }
        addEntry(String(p), add, del);
      }
    }

    // 2. Patch string (apply_patch / unified diff)
    const patchStr = typeof inp?.patch === "string" ? inp.patch : typeof inp?.input === "string" && /\*\*\* (?:Update|Add|Delete) File:/.test(inp.input) ? inp.input : "";
    if (patchStr) {
      const sections = patchStr.split(/(?=^\*\*\* (?:Update|Add|Delete) File: |^\+\+\+ b\/)/m);
      for (const sec of sections) {
        const m = sec.match(/^\*\*\* (?:Update|Add|Delete) File:\s*(.+)$/m) || sec.match(/^\+\+\+ b\/(.+)$/m);
        if (!m) continue;
        extractedAny = true;
        const c = parseUnifiedDiffCounts(sec);
        addEntry(m[1].trim(), c.additions, c.deletions);
      }
    }

    // 3. Single file edit/write tool
    const singlePath =
      inp?.path || inp?.Path || inp?.file_path || inp?.target_file || inp?.file || tc.locations?.[0]?.path;
    if (!extractedAny && singlePath) {
      let add = 0;
      let del = 0;
      if (inp) {
        if (Array.isArray(inp.Edits)) {
          for (const e of inp.Edits) {
            const c = countDiffLines(String(e?.Target || ""), String(e?.Replacement || ""));
            add += c.additions;
            del += c.deletions;
          }
        } else if (inp.Target !== undefined || inp.Replacement !== undefined) {
          const c = countDiffLines(String(inp.Target || ""), String(inp.Replacement || ""));
          add += c.additions;
          del += c.deletions;
        } else if (inp.old_string !== undefined || inp.new_string !== undefined) {
          const c = countDiffLines(String(inp.old_string || ""), String(inp.new_string || ""));
          add += c.additions;
          del += c.deletions;
        } else if (inp.old_str !== undefined || inp.new_str !== undefined) {
          const c = countDiffLines(String(inp.old_str || ""), String(inp.new_str || ""));
          add += c.additions;
          del += c.deletions;
        } else if (typeof inp.Content === "string" || typeof inp.content === "string") {
          const body = String(inp.Content ?? inp.content ?? "");
          add += body ? body.split(/\r?\n/).length : 0;
        }
      }

      // Check ACP diff content blocks if present
      if (add === 0 && del === 0 && Array.isArray(tc.content)) {
        for (const blk of tc.content) {
          if (blk && (blk.type === "diff" || blk.oldText !== undefined || blk.newText !== undefined)) {
            const c = countDiffLines(String(blk.oldText || ""), String(blk.newText || ""));
            add += c.additions;
            del += c.deletions;
          }
        }
      }

      // Check rawOutput unified diff / +N/-M fallback
      if (add === 0 && del === 0 && tc.rawOutput) {
        const outStr = typeof tc.rawOutput === "string" ? tc.rawOutput : JSON.stringify(tc.rawOutput);
        const m = outStr.match(/\+(\d+)\s*\/?\s*-(\d+)/);
        if (m) {
          add = Number(m[1]) || 0;
          del = Number(m[2]) || 0;
        } else if (/^@@ /m.test(outStr)) {
          const c = parseUnifiedDiffCounts(outStr);
          add = c.additions;
          del = c.deletions;
        }
      }

      addEntry(String(singlePath), add, del);
      extractedAny = true;
    }

    // 4. Additional locations on edit tools
    if (Array.isArray(tc.locations)) {
      for (const loc of tc.locations) {
        if (loc?.path) {
          const rel = normalizeRelPath(loc.path, activeCwd);
          if (rel && !byPath.has(rel)) addEntry(loc.path, 0, 0);
        }
      }
    }
  }

  // Enrich with real live git diff stats when available
  const gitFileMap = new Map<string, { additions: number; deletions: number }>();
  for (const gf of gitStatus?.files || []) {
    const clean = gf.path.replace(/^\.\//, "");
    gitFileMap.set(clean, { additions: gf.additions || 0, deletions: gf.deletions || 0 });
  }

  const results: EditedFileEntry[] = [];
  for (const [rel, val] of byPath.entries()) {
    const gitHit =
      gitFileMap.get(rel) ||
      Array.from(gitFileMap.entries()).find(([k]) => rel.endsWith(`/${k}`) || k.endsWith(`/${rel}`))?.[1];
    const additions = gitHit && (gitHit.additions > 0 || gitHit.deletions > 0) ? gitHit.additions : val.additions;
    const deletions = gitHit && (gitHit.additions > 0 || gitHit.deletions > 0) ? gitHit.deletions : val.deletions;
    const slashIdx = rel.lastIndexOf("/");
    results.push({
      path: val.rawPath,
      displayPath: rel,
      dirPrefix: slashIdx >= 0 ? rel.slice(0, slashIdx + 1) : "",
      fileName: slashIdx >= 0 ? rel.slice(slashIdx + 1) : rel,
      additions,
      deletions,
    });
  }
  return results;
}

function formatReplyWeekdayStamp(ts: number, lang: string): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (lang.startsWith("zh")) {
    const days = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    return `${days[d.getDay()]}${hh}:${mm}`;
  }
  const day = d.toLocaleDateString(lang || "en", { weekday: "short" });
  return `${day} ${hh}:${mm}`;
}

/**
 * Pixel-accurate Codex floral/star subagent emblem pair (Images 1 & 2).
 */
const CodexSubagentEmblem: React.FC<{ color: string; variant?: "flower" | "diamond"; size?: number }> = ({
  color,
  variant = "flower",
  size = 13,
}) =>
  variant === "flower" ? (
    <svg width={size} height={size} viewBox="0 0 16 16" fill={color} aria-hidden="true">
      <circle cx="8" cy="3.5" r="2.1" />
      <circle cx="11.9" cy="5.75" r="2.1" />
      <circle cx="11.9" cy="10.25" r="2.1" />
      <circle cx="8" cy="12.5" r="2.1" />
      <circle cx="4.1" cy="10.25" r="2.1" />
      <circle cx="4.1" cy="5.75" r="2.1" />
      <circle cx="8" cy="8" r="1.45" fill="#ffffff" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="5.4" stroke={color} strokeWidth="2.1" strokeDasharray="3.2 2" />
      <circle cx="8" cy="8" r="2.1" fill={color} />
    </svg>
  );

function formatDurationZh(ms?: number): string {
  if (!ms || ms < 1000) return "用时 < 1秒";
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `用时 ${secs}秒`;
  return `用时 ${mins}分钟 ${secs}秒`;
}

function formatDateStampZh(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `今天 ${hh}:${mm}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
}

function formatToolPayload(val: any): string {
  if (val === undefined || val === null) return "";
  if (typeof val === "string") return val;
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (typeof item === "string") return item;
        if (item?.content?.text) return item.content.text;
        if (item?.text) return item.text;
        return JSON.stringify(item, null, 2);
      })
      .join("\n");
  }
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
}

type ToolCategory = "edit" | "read" | "search" | "cmd" | "tool";

function classifyTool(tc: ToolCallItem): ToolCategory {
  const s = `${tc.kind || ""} ${tc.title || ""}`.toLowerCase();
  const inp = tc.rawInput && typeof tc.rawInput === "object" && !Array.isArray(tc.rawInput)
    ? (tc.rawInput as Record<string, any>)
    : null;

  if (
    s.includes("edit") ||
    s.includes("write") ||
    s.includes("patch") ||
    s.includes("replace") ||
    s.includes("create") ||
    s.includes("apply") ||
    s.includes("delete") ||
    (inp && ("old_string" in inp || "new_string" in inp || "patch" in inp || "edits" in inp || "diff" in inp))
  ) {
    return "edit";
  }
  if (
    s.includes("exec") ||
    s.includes("term") ||
    s.includes("bash") ||
    s.includes("cmd") ||
    s.includes("shell") ||
    s.includes("run") ||
    (inp && ("command" in inp || "cmd" in inp || "argv" in inp))
  ) {
    return "cmd";
  }
  if (
    s.includes("search") ||
    s.includes("grep") ||
    s.includes("find") ||
    s.includes("glob") ||
    s.includes("list") ||
    s.includes("rg") ||
    s.includes("query") ||
    (inp && ("pattern" in inp || "regex" in inp || "query" in inp || "glob" in inp))
  ) {
    return "search";
  }
  if (
    s.includes("read") ||
    s.includes("view") ||
    s.includes("outline") ||
    s.includes("slice") ||
    s.includes("open") ||
    (inp && ("path" in inp || "file_path" in inp || "filePath" in inp))
  ) {
    return "read";
  }
  // Heuristic: raw regex patterns like `foo|bar\.baz` sent directly as grep title
  const rawTitle = (tc.title || "").trim();
  if (rawTitle && !rawTitle.includes("/") && (rawTitle.includes("|") || rawTitle.includes("\\."))) {
    return "search";
  }
  return "tool";
}

function getCategoryIcon(cat: ToolCategory) {
  switch (cat) {
    case "edit":
      return Pencil;
    case "cmd":
      return CodexTerminalIcon;
    case "search":
      return Search;
    case "read":
      return FileText;
    default:
      return Wrench;
  }
}

function extractCleanToolTarget(tc: ToolCallItem, cat: ToolCategory): string {
  const inp = tc.rawInput && typeof tc.rawInput === "object" && !Array.isArray(tc.rawInput)
    ? (tc.rawInput as Record<string, any>)
    : null;

  let text = (tc.title || "").replace(/\s+/g, " ").trim();
  // Strip wrapping markdown backticks or inline backticks around paths/commands
  text = text.replace(/^`+|`+$/g, "").trim();
  // Strip redundant leading action verbs prepended by ACP tool titles
  text = text
    .replace(
      /^(?:read|view|open|edit|edited|write|wrote|patch|patched|run|ran|execute|executed|exec|search|searched|grep|find|glob|list|call|called|已运行|已读取|已编辑|已搜索|已检索|已调用)\s+/i,
      ""
    )
    .replace(/^`+|`+$/g, "")
    .trim();

  const isGeneric =
    !text ||
    /^(bash|sh|zsh|shell|terminal|exec|execute|run|read|read_file|view|edit|edit_file|write|write_file|search|grep|rg|glob|find|tool|工具调用)$/i.test(
      text
    );

  if (isGeneric && inp) {
    const candidate =
      (cat === "cmd" && (inp.command || inp.cmd || inp.script)) ||
      ((cat === "read" || cat === "edit") && (inp.path || inp.file_path || inp.filePath || inp.target)) ||
      (cat === "search" && (inp.pattern || inp.query || inp.regex || inp.glob)) ||
      inp.command ||
      inp.path ||
      inp.file_path ||
      inp.pattern ||
      inp.query;
    if (typeof candidate === "string" && candidate.trim()) {
      text = candidate.replace(/\s+/g, " ").trim();
    }
  }

  return text || tc.kind || "工具调用";
}

function getCategoryVerb(cat: ToolCategory, t: (k: string, v?: Record<string, string | number>) => string): string {
  switch (cat) {
    case "cmd":
      return t("已运行");
    case "read":
      return t("已读取");
    case "edit":
      return t("已编辑");
    case "search":
      return t("已搜索");
    default:
      return t("已调用");
  }
}

function extractShellDetails(
  tool: ToolCallItem,
  fallbackTarget: string
): { command: string; output: string; exitCode: number | null } {
  const inp =
    tool.rawInput && typeof tool.rawInput === "object" && !Array.isArray(tool.rawInput)
      ? (tool.rawInput as Record<string, any>)
      : null;
  let command = "";
  if (inp) {
    const rawCmd = inp.command ?? inp.cmd ?? inp.script ?? inp.CommandLine;
    if (typeof rawCmd === "string") command = rawCmd.trim();
    else if (Array.isArray(rawCmd)) command = rawCmd.map(String).join(" ").trim();
  } else if (typeof tool.rawInput === "string") {
    command = tool.rawInput.trim();
  }
  if (!command) command = fallbackTarget;

  let output = "";
  let exitCode: number | null = null;
  const out = tool.rawOutput;
  if (out && typeof out === "object" && !Array.isArray(out)) {
    const o = out as Record<string, any>;
    const ec = o.exitCode ?? o.exit_code ?? o.code ?? o.statusCode;
    if (typeof ec === "number" && Number.isFinite(ec)) exitCode = ec;
    const chunks: string[] = [];
    if (typeof o.stdout === "string" && o.stdout.trim()) chunks.push(o.stdout);
    if (typeof o.stderr === "string" && o.stderr.trim()) chunks.push(o.stderr);
    if (typeof o.output === "string" && o.output.trim()) chunks.push(o.output);
    if (typeof o.text === "string" && o.text.trim()) chunks.push(o.text);
    output = chunks.join("\n").trim();
  }
  if (!output) {
    output = formatToolPayload(tool.rawOutput || tool.content).trim();
  }
  if (exitCode === null && output) {
    const m = output.match(/(?:exit(?:ed with)?\s+code|退出码)[:\s]+(-?\d+)/i);
    if (m) exitCode = Number(m[1]);
  }
  if (exitCode === null) {
    if (tool.status === "failed") exitCode = 1;
    else if (tool.status === "completed") exitCode = 0;
  }
  return { command, output, exitCode };
}

const ToolDetailRow: React.FC<{ tool: ToolCallItem }> = ({ tool }) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [copiedShell, setCopiedShell] = useState(false);
  const cat = classifyTool(tool);
  const StepIcon = getCategoryIcon(cat);
  const verb = getCategoryVerb(cat, t);
  const target = extractCleanToolTarget(tool, cat);
  const inputStr = formatToolPayload(tool.rawInput);
  const outputStr = formatToolPayload(tool.rawOutput || tool.content);
  const hasBody = Boolean(inputStr || outputStr || cat === "cmd");

  const isFailed = tool.status === "failed";
  const isRunning = tool.status !== "completed" && !isFailed;
  const durSec =
    tool.durationMs && tool.durationMs >= 1000 ? Math.round(tool.durationMs / 1000) : 0;

  let rowLabel = `${verb} ${target}`;
  if (cat === "cmd") {
    if (isFailed) {
      rowLabel = t("命令执行失败（{cmd}）", { cmd: target });
    } else if (isRunning) {
      rowLabel = `${t("正在运行")} ${target}`;
    } else if (durSec >= 1) {
      rowLabel = t("已在 {s}s 内运行 {cmd}", { s: durSec, cmd: target });
    } else {
      rowLabel = `${t("已运行")} ${target}`;
    }
  }

  const shellDetails = useMemo(
    () => (cat === "cmd" ? extractShellDetails(tool, target) : null),
    [cat, tool, target]
  );

  const handleCopyShell = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!shellDetails) return;
    const result = await window.stark.copyText(shellDetails.command).catch(() => null);
    setCopiedShell(!!result?.ok);
    window.setTimeout(() => setCopiedShell(false), 1500);
  };

  return (
    <div className="codex-tool-step-item">
      <button
        type="button"
        className={`codex-tool-step-row ${hasBody ? "clickable" : ""} ${open ? "open" : ""}`}
        onClick={() => hasBody && setOpen((v) => !v)}
        title={rowLabel}
      >
        <span className="codex-tool-step-icon">
          {isRunning ? (
            <Loader2 size={13.5} className="spin" style={{ color: "var(--accent-blue)" }} />
          ) : isFailed && cat !== "cmd" ? (
            <AlertCircle size={13.5} style={{ color: "var(--diff-del-fg)" }} />
          ) : (
            <StepIcon size={14} strokeWidth={1.5} />
          )}
        </span>
        <span className="codex-tool-step-text">{rowLabel}</span>
        {hasBody && (
          <span className="codex-tool-step-chevron">
            {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </span>
        )}
      </button>

      {open && hasBody && cat === "cmd" && shellDetails ? (
        <div className="codex-shell-card">
          <div className="codex-shell-head">
            <span>Shell</span>
            <button
              type="button"
              className="codex-shell-copy-btn"
              onClick={handleCopyShell}
              title={t("复制命令")}
            >
              {copiedShell ? (
                <Check size={12.5} style={{ color: "var(--diff-add-fg)" }} />
              ) : (
                <Copy size={12.5} />
              )}
            </button>
          </div>
          <div className="codex-shell-cmd">
            <span className="codex-shell-prompt">$ </span>
            <span>{shellDetails.command}</span>
          </div>
          {shellDetails.output && (
            <pre className="codex-shell-out">{shellDetails.output.slice(0, 8000)}</pre>
          )}
          {shellDetails.exitCode !== null && (
            <div className="codex-shell-footer">
              {t("退出码 {code}", { code: shellDetails.exitCode })}
            </div>
          )}
        </div>
      ) : (
        open &&
        hasBody && (
          <div className="codex-tool-step-drawer">
            {inputStr && <div style={{ marginBottom: outputStr ? 8 : 0 }}>{inputStr}</div>}
            {outputStr && <div>{outputStr.slice(0, 6000)}</div>}
          </div>
        )
      )}
    </div>
  );
};

/**
 * Codex-style merged inline tool summary row + vertical hairline tree when expanded:
 * e.g. "[>_] 已运行 14 条命令 ⌄"
 *      │ [>_] 已运行 pwd; git status --short ...
 */
const CodexToolBatchRow: React.FC<{ tools: ToolCallItem[] }> = ({ tools }) => {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);

  const counts = useMemo(() => {
    const c = { edit: 0, read: 0, search: 0, cmd: 0, tool: 0 };
    for (const item of tools) {
      c[classifyTool(item)] += 1;
    }
    return c;
  }, [tools]);

  const anyRunning = tools.some((i) => i.status !== "completed" && i.status !== "failed");
  const parts: string[] = [];
  if (counts.edit > 0) {
    parts.push(
      counts.edit === 1 ? t("已编辑 1 个文件") : t("已编辑 {n} 个文件", { n: counts.edit })
    );
  }
  if (counts.read > 0) {
    parts.push(
      counts.read === 1 ? t("已读取 1 个文件") : t("已读取 {n} 个文件", { n: counts.read })
    );
  }
  if (counts.search > 0) {
    parts.push(
      counts.search === 1 ? t("已检索 1 次代码") : t("已检索 {n} 次代码", { n: counts.search })
    );
  }
  if (counts.cmd > 0) {
    parts.push(
      counts.cmd === 1 ? t("已运行 1 条命令") : t("已运行 {n} 条命令", { n: counts.cmd })
    );
  }
  if (counts.tool > 0) {
    parts.push(
      counts.tool === 1 ? t("已调用 1 个工具") : t("已调用 {n} 个工具", { n: counts.tool })
    );
  }

  const PrimaryIcon =
    counts.edit > 0
      ? Pencil
      : counts.cmd > 0
        ? CodexTerminalIcon
        : counts.search > 0
          ? Search
          : counts.read > 0
            ? FileText
            : Wrench;

  return (
    <div className="codex-tool-batch">
      <button
        type="button"
        className={`codex-timeline-inline-row ${expanded ? "expanded" : ""}`}
        onClick={() => setExpanded((v) => !v)}
      >
        <span className="codex-timeline-row-icon">
          {anyRunning ? (
            <Loader2 size={14} className="spin" style={{ color: "var(--accent-blue)" }} />
          ) : (
            <PrimaryIcon size={14.5} strokeWidth={1.5} />
          )}
        </span>
        <span className="codex-timeline-row-label">{parts.join("  ")}</span>
        <span className="codex-row-chevron">
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </span>
      </button>

      {expanded && (
        <div className="codex-tool-batch-details">
          {tools.map((tc) => (
            <ToolDetailRow key={tc.toolCallId} tool={tc} />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Codex-style Subagent status row (Images 1 & 2):
 * e.g. "✿ ❖ Ui check和Revision logic 已完成 ⌄" / "✿ Web unadoptable 开始工作"
 */
const CodexSubagentRow: React.FC<{
  block: Extract<AssistantTimelineBlock, { kind: "subagent" }>;
}> = ({ block }) => {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const done = block.status === "completed";
  const failed = block.status === "failed";
  const detailText = formatToolPayload(block.rawOutput || block.rawInput);

  return (
    <div className="codex-tool-batch">
      <button
        type="button"
        className={`codex-timeline-inline-row ${expanded ? "expanded" : ""}`}
        onClick={() => setExpanded((v) => !v)}
      >
        <span className="codex-subagent-dots" aria-hidden="true">
          {done || failed ? (
            <>
              <CodexSubagentEmblem color="#f87171" variant="flower" size={13} />
              <CodexSubagentEmblem color="#8b5cf6" variant="diamond" size={13} />
            </>
          ) : (
            <CodexSubagentEmblem color="#f59e0b" variant="flower" size={13} />
          )}
        </span>
        <span className="codex-timeline-row-label">
          {block.title}{" "}
          {done ? t("已完成") : failed ? t("已失败") : t("开始工作")}
        </span>
        <span className="codex-row-chevron">
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </span>
      </button>
      {expanded && (
        <div className="codex-tool-batch-details">
          <div className="codex-tool-step-row">
            <span className="codex-tool-step-icon">
              <MessageCircle size={13.5} strokeWidth={1.6} />
            </span>
            <span className="codex-tool-step-text">
              {t("已向 {name} 发送消息", { name: block.title })}
            </span>
          </div>
          {detailText && (
            <div className="codex-tool-step-drawer" style={{ marginLeft: 0 }}>
              {detailText.slice(0, 6000)}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const renderTimelineBlock = (
  block: AssistantTimelineBlock,
  t: (k: string, v?: Record<string, string | number>) => string
) => {
  if (block.kind === "narration") {
    return <CodexMarkdown key={block.id} markdown={block.text} />;
  }
  if (block.kind === "tools") {
    return <CodexToolBatchRow key={block.id} tools={block.tools} />;
  }
  if (block.kind === "subagent") {
    return <CodexSubagentRow key={block.id} block={block} />;
  }
  if (block.kind === "compaction") {
    return (
      <div key={block.id} className="codex-compaction-row">
        <FoldVertical size={13.5} strokeWidth={1.7} />
        <span>{t(block.label)}</span>
      </div>
    );
  }
  return null;
};

/**
 * Exact Codex paired thumbs-up / thumbs-down icon (Image 2).
 */
const PairedThumbsIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.45"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {/* Upper-left thumbs up */}
    <path d="M2.6 7.3h2.1v5H2.6z" />
    <path d="M4.7 7.6 6.8 3.9a1.15 1.15 0 0 1 2 .78l-.4 2.42h2.35a1.15 1.15 0 0 1 1.12 1.4l-.65 2.75a1.25 1.25 0 0 1-1.22.95H4.7" />
    {/* Lower-right thumbs down */}
    <path d="M17.4 13.6h-1.9V9.4h1.9z" />
    <path d="M15.5 13.3l-1.7 3.1a1.05 1.05 0 0 1-1.82-.72l.34-2.08H10.5a1.05 1.05 0 0 1-1.02-1.28l.45-1.92a1.15 1.15 0 0 1 1.12-.9h4.45" />
  </svg>
);

/**
 * Smooth adaptive typewriter hook so live streaming reasoning text flows
 * continuously like a typewriter instead of jumping in large API chunks.
 */
function useTypewriterText(fullText: string, active: boolean): string {
  const [shownLen, setShownLen] = useState(() => (active ? 0 : fullText.length));
  const targetRef = useRef(fullText);
  targetRef.current = fullText;

  useEffect(() => {
    if (!active) {
      setShownLen(fullText.length);
      return;
    }
    if (fullText.length < shownLen) {
      setShownLen(fullText.length);
      return;
    }
    if (shownLen >= fullText.length) return;

    let rafId = 0;
    let lastTs = 0;
    const step = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const dt = ts - lastTs;
      if (dt >= 16) {
        lastTs = ts;
        setShownLen((cur) => {
          const target = targetRef.current.length;
          if (cur >= target) return cur;
          const backlog = target - cur;
          // Smooth adaptive speed: 2 chars/frame normally, accelerates seamlessly on large bursts
          const inc = Math.max(2, Math.min(48, Math.ceil(backlog / 10)));
          return Math.min(target, cur + inc);
        });
      }
      if (shownLen < targetRef.current.length) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [fullText, active, shownLen]);

  return active ? fullText.slice(0, shownLen) : fullText;
}

const AssistantTurn: React.FC<{
  msg: ChatMessage;
  activeCwd?: string;
  gitStatus?: GitRepoStatus | null;
  defaultExpandThought?: boolean;
  showThinkingOrb?: boolean;
  voiceLang?: string;
  voiceId?: string;
  voiceEnabled?: boolean;
  onAskInSideChat?: (quoteText: string) => void;
  onRegenerate?: () => void;
  onViewAllChanges?: () => void;
  onInspectFileDiff?: (filePath: string) => void;
  onUndoEditedFiles?: (paths: string[]) => Promise<void> | void;
  onShowToast?: (msg: string) => void;
}> = ({
  msg,
  activeCwd,
  gitStatus,
  defaultExpandThought = false,
  showThinkingOrb = false,
  voiceLang = "zh-CN",
  voiceId = "Juniper",
  voiceEnabled = true,
  onAskInSideChat,
  onRegenerate,
  onViewAllChanges,
  onInspectFileDiff,
  onUndoEditedFiles,
  onShowToast,
}) => {
  const { t, resolvedLang } = useI18n();
  const [traceOpen, setTraceOpen] = useState(Boolean(defaultExpandThought));
  const [liveThoughtOpen, setLiveThoughtOpen] = useState(Boolean(defaultExpandThought));
  const [rawThoughtOpen, setRawThoughtOpen] = useState(Boolean(defaultExpandThought));
  const [editedFilesExpanded, setEditedFilesExpanded] = useState(false);
  const [undoingFiles, setUndoingFiles] = useState(false);
  const [copiedReply, setCopiedReply] = useState(false);
  const [feedback, setFeedback] = useState<"none" | "up" | "down">("none");
  const [feedbackMenuOpen, setFeedbackMenuOpen] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const fbRef = useRef<HTMLDivElement>(null);
  const prevStreamingRef = useRef<boolean>(Boolean(msg.streaming));
  const prevHasFinalRef = useRef<boolean>(false);
  const [thoughtFrozenMs, setThoughtFrozenMs] = useState<number | null>(null);
  const [liveNowMs, setLiveNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!msg.streaming || thoughtFrozenMs !== null) return;
    const timer = window.setInterval(() => setLiveNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [msg.streaming, thoughtFrozenMs]);

  // Close action popovers on outside click
  useEffect(() => {
    if (!moreOpen && !feedbackMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (moreRef.current && !moreRef.current.contains(target)) setMoreOpen(false);
      if (fbRef.current && !fbRef.current.contains(target)) setFeedbackMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [moreOpen, feedbackMenuOpen]);

  // Stop speech synthesis on unmount
  useEffect(() => {
    return () => {
      if (speaking && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speaking]);

  // Automatically fold the entire execution timeline into "用时 Xs ›" as soon as a turn completes
  useEffect(() => {
    if (prevStreamingRef.current && !msg.streaming) {
      setTraceOpen(Boolean(defaultExpandThought));
      setRawThoughtOpen(Boolean(defaultExpandThought));
      setLiveThoughtOpen(false);
    }
    prevStreamingRef.current = Boolean(msg.streaming);
  }, [msg.streaming, defaultExpandThought]);

  useEffect(() => {
    setTraceOpen(Boolean(defaultExpandThought));
    setLiveThoughtOpen(Boolean(defaultExpandThought));
    setRawThoughtOpen(Boolean(defaultExpandThought));
  }, [defaultExpandThought]);

  const hasTimeline = Boolean(msg.timeline && msg.timeline.length > 0);
  const rawThoughtText = useMemo(() => {
    if (msg.thought?.trim()) return msg.thought.trim();
    if (!msg.timeline) return "";
    return msg.timeline
      .filter((b): b is Extract<AssistantTimelineBlock, { kind: "thought" }> => b.kind === "thought")
      .map((b) => b.text)
      .join("\n\n")
      .trim();
  }, [msg.thought, msg.timeline]);

  // Visible interleaved Codex blocks (narration, merged tool batches, subagents, compaction)
  const visibleBlocks = useMemo(() => {
    if (!hasTimeline) return [];
    const out: AssistantTimelineBlock[] = [];
    for (const b of msg.timeline || []) {
      if (b.kind === "thought") continue;
      if (b.kind === "narration" && !b.text.trim()) continue;
      const prev = out[out.length - 1];
      if (b.kind === "tools" && prev && prev.kind === "tools") {
        prev.tools = [...prev.tools, ...b.tools];
      } else if (b.kind === "narration" && prev && prev.kind === "narration") {
        prev.text = `${prev.text}\n\n${b.text}`;
      } else {
        out.push(b.kind === "tools" ? { ...b, tools: [...b.tools] } : { ...b });
      }
    }
    return out;
  }, [hasTimeline, msg.timeline]);

  // Split completed timeline into collapsible intermediate process vs. always-visible final summary
  const { processBlocks, finalBlocks } = useMemo(() => {
    if (!hasTimeline) {
      return { processBlocks: [] as AssistantTimelineBlock[], finalBlocks: [] as AssistantTimelineBlock[] };
    }
    let lastStepIdx = -1;
    for (let i = visibleBlocks.length - 1; i >= 0; i--) {
      if (visibleBlocks[i].kind !== "narration") {
        lastStepIdx = i;
        break;
      }
    }
    if (lastStepIdx >= 0) {
      return {
        processBlocks: visibleBlocks.slice(0, lastStepIdx + 1),
        finalBlocks: visibleBlocks.slice(lastStepIdx + 1),
      };
    }
    return {
      processBlocks: [] as AssistantTimelineBlock[],
      finalBlocks: visibleBlocks,
    };
  }, [hasTimeline, visibleBlocks]);

  const hasLegacyTools = !hasTimeline && Boolean(msg.toolCalls && msg.toolCalls.length > 0);
  const hasPlan = Boolean(msg.plan && msg.plan.length > 0);
  const hasProcessTrace =
    processBlocks.length > 0 || hasLegacyTools || Boolean(rawThoughtText) || hasPlan;
  const hasFinalOutput = hasTimeline ? finalBlocks.length > 0 : Boolean(msg.text?.trim());

  const editedFiles = useMemo(
    () => extractEditedFilesFromTurn(msg, activeCwd, gitStatus),
    [msg, activeCwd, gitStatus]
  );

  const editedTotals = useMemo(
    () =>
      editedFiles.reduce(
        (acc, f) => ({
          additions: acc.additions + f.additions,
          deletions: acc.deletions + f.deletions,
        }),
        { additions: 0, deletions: 0 }
      ),
    [editedFiles]
  );

  const formatElapsedLabel = (ms: number): string => {
    if (ms < 1000) return t("用时 < 1秒");
    const totalSec = Math.floor(ms / 1000);
    if (totalSec < 60) return t("用时 {s}秒", { s: totalSec });
    return t("用时 {m}分钟 {s}秒", {
      m: Math.floor(totalSec / 60),
      s: totalSec % 60,
    });
  };

  const fallbackToolsMs = useMemo(
    () => (msg.toolCalls || []).reduce((acc, tc) => acc + (tc.durationMs || 0), 0),
    [msg.toolCalls]
  );

  const effectiveDurationMs =
    msg.durationMs !== undefined
      ? msg.durationMs
      : thoughtFrozenMs !== null
        ? thoughtFrozenMs
        : fallbackToolsMs > 0
          ? fallbackToolsMs
          : 0;

  const durationLabel = formatElapsedLabel(effectiveDurationMs);

  const tailIsThought =
    Boolean(msg.streaming) &&
    (!msg.timeline?.length || msg.timeline[msg.timeline.length - 1]?.kind === "thought");

  // Smooth typewriter stream for live reasoning while thinking
  const typedThought = useTypewriterText(rawThoughtText, Boolean(msg.streaming && rawThoughtText));
  const thoughtStillTyping = Boolean(msg.streaming && rawThoughtText && typedThought.length < rawThoughtText.length);

  // Auto-collapse live thinking preview and freeze real thinking duration as soon as final answer begins streaming
  useEffect(() => {
    if (msg.streaming && hasFinalOutput && !prevHasFinalRef.current && !tailIsThought) {
      setLiveThoughtOpen(false);
      setThoughtFrozenMs((cur) => cur ?? Math.max(0, Date.now() - (msg.timestamp || Date.now())));
    }
    prevHasFinalRef.current = hasFinalOutput;
  }, [msg.streaming, hasFinalOutput, tailIsThought, msg.timestamp]);

  const liveThoughtElapsedMs =
    thoughtFrozenMs !== null ? thoughtFrozenMs : Math.max(0, liveNowMs - (msg.timestamp || liveNowMs));

  const liveOrbMode = useMemo(
    () => (msg.streaming && showThinkingOrb ? inferPowertoolsOrbMode([msg], true, false) : "solving"),
    [msg, showThinkingOrb]
  );

  // If the turn completed with tools/process but emitted no trailing summary text, show the process directly
  const effectiveTraceOpen = traceOpen || (!msg.streaming && !hasFinalOutput && hasProcessTrace);

  const finalCopyText = useMemo(() => {
    if (hasTimeline && finalBlocks.length > 0) {
      return finalBlocks
        .filter((b): b is Extract<AssistantTimelineBlock, { kind: "narration" }> => b.kind === "narration")
        .map((b) => b.text)
        .join("\n\n")
        .trim();
    }
    return (msg.text || "").trim();
  }, [hasTimeline, finalBlocks, msg.text]);

  const handleCopyReply = async (plain = false) => {
    const src = finalCopyText || msg.text || "";
    if (!src) return;
    const payload = plain ? plainReplyText(src) : src;
    const result = await window.stark.copyText(payload).catch(() => null);
    setCopiedReply(!!result?.ok);
    if (!result?.ok) {
      onShowToast?.(t("复制失败，请重试。"));
      return;
    }
    onShowToast?.(t("已复制回复"));
    window.setTimeout(() => setCopiedReply(false), 1600);
  };

  const handleToggleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const clean = (finalCopyText || msg.text || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[#*_`>~]/g, "")
      .trim();
    if (!clean) return;
    setSpeaking(true);
    speakWithPersona(clean, voiceId, voiceLang, {
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const renderPlanBlock = () =>
    hasPlan ? (
      <div className="file-summary-card">
        <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-muted)" }}>{t("执行计划")}</div>
        {msg.plan!.map((entry, idx) => (
          <div
            key={idx}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              fontSize: 12.5,
              color: entry.status === "completed" ? "var(--text-muted)" : "var(--text-primary)",
              textDecoration: entry.status === "completed" ? "line-through" : "none",
            }}
          >
            {entry.status === "completed" ? (
              <CheckCircle2 size={13} style={{ color: "var(--diff-add-fg)" }} />
            ) : entry.status === "in_progress" ? (
              <Loader2 size={13} className="spin" style={{ color: "var(--accent-blue)" }} />
            ) : (
              <Circle size={12} style={{ color: "var(--text-muted)" }} />
            )}
            <span>{entry.content}</span>
          </div>
        ))}
      </div>
    ) : null;

  return (
    <div className="msg-assistant">
      {msg.streaming ? (
        /* LIVE STREAMING: shimmering 3D orb + collapsible thinking toggle pinned on the first line above the interleaved timeline */
        <>
          {(tailIsThought || Boolean(rawThoughtText) || showThinkingOrb || msg.streaming) && (
            <div className="codex-thinking-live">
              <button
                type="button"
                className="codex-thinking-live-toggle"
                onClick={() => {
                  if (rawThoughtText) setLiveThoughtOpen((v) => !v);
                }}
                style={{ cursor: rawThoughtText ? "pointer" : "default" }}
                title={rawThoughtText ? t("点击展开/收起实时思维链") : undefined}
              >
                {showThinkingOrb && (
                  <span className="codex-thinking-orb-wrap" aria-hidden="true">
                    <PowertoolsOrbCanvas mode={liveOrbMode} size={24} forceAnimate />
                  </span>
                )}
                <span className={tailIsThought || liveOrbMode !== "composing" ? "codex-thinking-shimmer" : "codex-thinking-done-label"}>
                  {liveOrbMode === "working"
                    ? t("工具执行")
                    : liveOrbMode === "searching"
                      ? t("检索查阅")
                      : liveOrbMode === "connecting"
                        ? t("协作连接")
                        : tailIsThought
                          ? t("正在思考")
                          : formatElapsedLabel(liveThoughtElapsedMs)}
                </span>
                {rawThoughtText &&
                  (liveThoughtOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
              </button>

              {liveThoughtOpen && typedThought && (
                <div className="codex-live-thought-body">
                  <CodexMarkdown markdown={typedThought} />
                  {(tailIsThought || thoughtStillTyping) && (
                    <span className="codex-typewriter-cursor" aria-hidden="true" />
                  )}
                </div>
              )}
            </div>
          )}

          {hasTimeline ? (
            <div className="codex-interleaved-stream">
              {visibleBlocks.map((block) => renderTimelineBlock(block, t))}
            </div>
          ) : (
            <>
              {msg.toolCalls && msg.toolCalls.length > 0 && (
                <CodexToolBatchRow tools={msg.toolCalls} />
              )}
              {msg.text && <CodexMarkdown markdown={msg.text} />}
            </>
          )}
          {renderPlanBlock()}
        </>
      ) : (
        /* COMPLETED TURN (Codex 1:1): fold entire intermediate timeline under "用时 Xs ›", show final summary cleanly below */
        <>
          {hasProcessTrace && (
            <div className="codex-completed-trace-wrap">
              <button
                type="button"
                className={`turn-duration-btn ${effectiveTraceOpen ? "open" : ""}`}
                onClick={() => setTraceOpen((v) => !v)}
              >
                <span>{durationLabel}</span>
                {effectiveTraceOpen ? <ChevronDown size={13.5} /> : <ChevronRight size={13.5} />}
              </button>

              {effectiveTraceOpen && (
                <div className="codex-expanded-trace">
                  {processBlocks.length > 0 && (
                    <div className="codex-interleaved-stream">
                      {processBlocks.map((block) => renderTimelineBlock(block, t))}
                    </div>
                  )}
                  {hasLegacyTools && <CodexToolBatchRow tools={msg.toolCalls!} />}
                  {renderPlanBlock()}
                  {rawThoughtText &&
                    (processBlocks.length === 0 && !hasLegacyTools ? (
                      <div className="trace-narrative trace-thought-markdown">
                        <CodexMarkdown markdown={rawThoughtText} />
                      </div>
                    ) : (
                      <div className="codex-raw-thought-nested">
                        <button
                          type="button"
                          className={`codex-timeline-inline-row ${rawThoughtOpen ? "expanded" : ""}`}
                          onClick={() => setRawThoughtOpen((v) => !v)}
                        >
                          <span className="codex-timeline-row-icon">
                            <Brain size={13.5} strokeWidth={1.65} />
                          </span>
                          <span className="codex-timeline-row-label">{t("深度思考")}</span>
                          <span className="codex-row-chevron">
                            {rawThoughtOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          </span>
                        </button>
                        {rawThoughtOpen && (
                          <div className="codex-tool-batch-details trace-thought-markdown">
                            <CodexMarkdown markdown={rawThoughtText} />
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Always-visible final summary / answer */}
          {hasTimeline
            ? finalBlocks.map((block) => renderTimelineBlock(block, t))
            : msg.text && <CodexMarkdown markdown={msg.text} />}

          {editedFiles.length > 0 && (
            <div className="codex-edited-card">
              <div className="codex-edited-header">
                <div className="codex-edited-header-left">
                  <div className="codex-edited-icon-box">
                    <CodexDiffSquareIcon size={18} />
                  </div>
                  <div className="codex-edited-title-group">
                    <div className="codex-edited-title">
                      {t("已编辑 {n} 个文件", { n: editedFiles.length })}
                    </div>
                    <div className="codex-edited-totals">
                      <span className="diff-stat-add">+{editedTotals.additions}</span>
                      <span className="diff-stat-del">-{editedTotals.deletions}</span>
                    </div>
                  </div>
                </div>

                <div className="codex-edited-header-right">
                  {onUndoEditedFiles && (
                    <button
                      type="button"
                      className="codex-edited-undo-btn"
                      disabled={undoingFiles}
                      onClick={async () => {
                        setUndoingFiles(true);
                        try {
                          await onUndoEditedFiles(editedFiles.map((f) => f.displayPath));
                        } finally {
                          setUndoingFiles(false);
                        }
                      }}
                      title={t("撤销这些文件的本地未提交更改")}
                    >
                      <span>{undoingFiles ? t("撤销中...") : t("撤销")}</span>
                      <Undo2 size={13.5} strokeWidth={1.7} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="codex-edited-view-btn"
                    onClick={() => onViewAllChanges?.()}
                  >
                    {t("查看变更")}
                  </button>
                </div>
              </div>

              <div className="codex-edited-body">
                {(editedFilesExpanded ? editedFiles : editedFiles.slice(0, 3)).map((file) => (
                  <button
                    key={file.displayPath}
                    type="button"
                    className="codex-edited-row"
                    onClick={() =>
                      onInspectFileDiff
                        ? onInspectFileDiff(file.displayPath)
                        : onViewAllChanges?.()
                    }
                    title={file.displayPath}
                  >
                    <span className="codex-edited-path">
                      {file.dirPrefix && (
                        <span className="codex-edited-dir">{file.dirPrefix}</span>
                      )}
                      <span className="codex-edited-name">{file.fileName}</span>
                    </span>
                    <span className="codex-edited-row-stats">
                      <span className="diff-stat-add">+{file.additions}</span>
                      <span className="diff-stat-del">-{file.deletions}</span>
                    </span>
                  </button>
                ))}

                {editedFiles.length > 3 && (
                  <button
                    type="button"
                    className="codex-edited-toggle-btn"
                    onClick={() => setEditedFilesExpanded((v) => !v)}
                  >
                    {editedFilesExpanded ? (
                      <>
                        <span>{t("收起文件")}</span>
                        <ChevronDown size={14} strokeWidth={1.75} />
                      </>
                    ) : (
                      <>
                        <span>{t("再显示 {n} 个文件", { n: editedFiles.length - 3 })}</span>
                        <ChevronRight size={14} strokeWidth={1.75} />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Exact Image 1 & 2 Post-Reply Action Bar (Copy · Thumbs Up/Down · Read Aloud · More ... · Timestamp) */}
          {(finalCopyText || msg.text || editedFiles.length > 0) && !msg.error && (
            <div className="codex-reply-actions">
              <button
                type="button"
                className="codex-reply-action-btn"
                onClick={() => handleCopyReply(false)}
                title={t("复制")}
              >
                {copiedReply ? (
                  <Check size={15} style={{ color: "var(--diff-add-fg)" }} />
                ) : (
                  <Copy size={15} strokeWidth={1.6} />
                )}
              </button>

              <div style={{ position: "relative" }} ref={fbRef}>
                <button
                  type="button"
                  className={`codex-reply-action-btn ${feedback !== "none" ? "active" : ""}`}
                  onClick={() => setFeedbackMenuOpen((v) => !v)}
                  title={t("反馈")}
                >
                  {feedback === "up" ? (
                    <ThumbsUp size={15} strokeWidth={1.7} />
                  ) : feedback === "down" ? (
                    <ThumbsDown size={15} strokeWidth={1.7} />
                  ) : (
                    <PairedThumbsIcon size={16} />
                  )}
                </button>
                {feedbackMenuOpen && (
                  <div className="codex-feedback-popover">
                    <button
                      type="button"
                      className={`codex-feedback-opt ${feedback === "up" ? "active" : ""}`}
                      onClick={() => {
                        setFeedback((prev) => (prev === "up" ? "none" : "up"));
                        setFeedbackMenuOpen(false);
                        onShowToast?.(t("感谢反馈"));
                      }}
                    >
                      <ThumbsUp size={13.5} />
                      <span>{t("有帮助")}</span>
                    </button>
                    <button
                      type="button"
                      className={`codex-feedback-opt ${feedback === "down" ? "active" : ""}`}
                      onClick={() => {
                        setFeedback((prev) => (prev === "down" ? "none" : "down"));
                        setFeedbackMenuOpen(false);
                        onShowToast?.(t("感谢反馈"));
                      }}
                    >
                      <ThumbsDown size={13.5} />
                      <span>{t("需改进")}</span>
                    </button>
                  </div>
                )}
              </div>

              {voiceEnabled && (
                <button
                  type="button"
                  className={`codex-reply-action-btn ${speaking ? "active" : ""}`}
                  onClick={handleToggleSpeak}
                  title={speaking ? t("停止朗读") : t("朗读回复")}
                >
                  {speaking ? (
                    <Square size={12.5} fill="currentColor" />
                  ) : (
                    <Volume2 size={15.5} strokeWidth={1.6} />
                  )}
                </button>
              )}

              <div style={{ position: "relative" }} ref={moreRef}>
                <button
                  type="button"
                  className={`codex-reply-action-btn ${moreOpen ? "active" : ""}`}
                  onClick={() => setMoreOpen((v) => !v)}
                  title={t("更多")}
                >
                  <MoreHorizontal size={16} strokeWidth={1.7} />
                </button>
                {moreOpen && (
                  <div className="popover-menu above" style={{ left: 0, width: 196, padding: 6 }}>
                    {onRegenerate && (
                      <button
                        type="button"
                        className="menu-item"
                        onClick={() => {
                          setMoreOpen(false);
                          onRegenerate();
                        }}
                      >
                        <span className="menu-item-left">
                          <RotateCcw size={14} />
                          <span>{t("重新生成")}</span>
                        </span>
                      </button>
                    )}
                    {onAskInSideChat && (
                      <button
                        type="button"
                        className="menu-item"
                        onClick={() => {
                          setMoreOpen(false);
                          onAskInSideChat((finalCopyText || msg.text || "").slice(0, 600));
                        }}
                      >
                        <span className="menu-item-left">
                          <MessageCircle size={14} />
                          <span>{t("在侧边聊天中提问")}</span>
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="menu-item"
                      onClick={() => {
                        setMoreOpen(false);
                        handleCopyReply(true);
                      }}
                    >
                      <span className="menu-item-left">
                        <FileText size={14} />
                        <span>{t("复制为纯文本")}</span>
                      </span>
                    </button>
                    {msg.durationMs !== undefined && (
                      <>
                        <div className="menu-divider" />
                        <div style={{ padding: "4px 10px", fontSize: 11.5, color: "var(--text-muted)" }}>
                          {durationLabel}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {msg.timestamp > 0 && (
                <span className="codex-reply-timestamp">
                  {formatReplyWeekdayStamp(msg.timestamp, resolvedLang)}
                </span>
              )}
            </div>
          )}
        </>
      )}

      {msg.error && (
        <div
          style={{
            padding: "9px 12px",
            borderRadius: 10,
            background: "var(--danger-bg)",
            color: "var(--danger-fg)",
            fontSize: 12.5,
          }}
        >
          {msg.error}
        </div>
      )}
    </div>
  );
};

export const MessageStream: React.FC<{
  messages: ChatMessage[];
  activeCwd?: string;
  gitStatus?: GitRepoStatus | null;
  isRunning: boolean;
  defaultExpandThought?: boolean;
  showThinkingOrb?: boolean;
  quotes?: QuoteComment[];
  onAddQuote?: (q: { messageId: string; quoteText: string; comment: string }) => void;
  onUpdateQuote?: (id: string, comment: string) => void;
  onDeleteQuote?: (id: string) => void;
  onAskInSideChat?: (quoteText: string) => void;
  onRegenerateMessage?: (assistantMessageId: string) => void;
  onViewAllChanges?: () => void;
  onInspectFileDiff?: (filePath: string) => void;
  onUndoEditedFiles?: (paths: string[]) => Promise<void> | void;
  onShowToast?: (msg: string) => void;
  voiceLang?: string;
  voiceId?: string;
  voiceEnabled?: boolean;
}> = ({
  messages,
  activeCwd,
  gitStatus,
  isRunning,
  defaultExpandThought = false,
  showThinkingOrb = false,
  quotes = [],
  onAddQuote,
  onUpdateQuote,
  onDeleteQuote,
  onAskInSideChat,
  onRegenerateMessage,
  onViewAllChanges,
  onInspectFileDiff,
  onUndoEditedFiles,
  onShowToast,
  voiceLang = "zh-CN",
  voiceId = "Juniper",
  voiceEnabled = true,
}) => {
  const { t, resolvedLang } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [activeTickId, setActiveTickId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  // Selection floating bar & inline comment editor (Screenshots 1, 2, 5)
  const [selPopup, setSelPopup] = useState<{
    mode: "actions" | "comment";
    messageId: string;
    quoteText: string;
    x: number;
    y: number;
  } | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [editingQuote, setEditingQuote] = useState<{
    quote: QuoteComment;
    x: number;
    y: number;
  } | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [commentListening, setCommentListening] = useState(false);

  const selPopRef = useRef<HTMLDivElement>(null);
  const editPopRef = useRef<HTMLDivElement>(null);
  const commentRecogRef = useRef<any>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (selPopRef.current && selPopRef.current.contains(target)) return;
      if (editPopRef.current && editPopRef.current.contains(target)) return;
      setSelPopup(null);
      setEditingQuote(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing && e.keyCode !== 229) {
        setSelPopup(null);
        setEditingQuote(null);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const handleStreamMouseUp = () => {
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      const text = sel.toString().trim();
      if (!text || text.length < 2) return;
      const container = scrollRef.current;
      if (!container) return;

      const anchorEl =
        sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
      if (!anchorEl || !container.contains(anchorEl)) return;

      const msgEl = anchorEl.closest("[data-msg-id]") as HTMLElement | null;
      const messageId = msgEl?.getAttribute("data-msg-id") || messages[messages.length - 1]?.id || "msg";

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const cx = Math.min(window.innerWidth - 190, Math.max(190, rect.left + rect.width / 2));
      const topY = Math.max(58, rect.top - 10);
      setEditingQuote(null);
      setCommentDraft("");
      setSelPopup({
        mode: "actions",
        messageId,
        quoteText: text,
        x: cx,
        y: topY,
      });
    }, 10);
  };

  const toggleCommentVoice = (setter: React.Dispatch<React.SetStateAction<string>>) => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    if (commentListening) {
      try {
        commentRecogRef.current?.stop();
      } catch {
        // ignore
      }
      setCommentListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = voiceLang;
      rec.interimResults = false;
      rec.onresult = (ev: any) => {
        const txt = ev.results?.[0]?.[0]?.transcript || "";
        if (txt) setter((prev) => (prev ? `${prev} ${txt}` : txt));
      };
      rec.onend = () => setCommentListening(false);
      rec.start();
      commentRecogRef.current = rec;
      setCommentListening(true);
    } catch {
      setCommentListening(false);
    }
  };

  const submitNewQuote = () => {
    if (!selPopup || !onAddQuote) return;
    onAddQuote({
      messageId: selPopup.messageId,
      quoteText: selPopup.quoteText,
      comment: commentDraft.trim(),
    });
    setSelPopup(null);
    setCommentDraft("");
    window.getSelection()?.removeAllRanges();
  };

  const submitEditQuote = () => {
    if (!editingQuote || !onUpdateQuote) return;
    onUpdateQuote(editingQuote.quote.id, editDraft.trim());
    setEditingQuote(null);
  };

  const userTurns = useMemo(
    () =>
      messages
        .filter((m) => m.role === "user")
        .map((m) => ({
          id: m.id,
          text: (m.text || "").replace(/\s+/g, " ").trim() || "（附件消息）",
          timestamp: m.timestamp,
        })),
    [messages]
  );

  // DeepSeek-style streaming auto-scroll:
  // As the AI streams a reply, scroll smoothly upward with the growing output until the
  // top of the current assistant reply reaches the top of the viewport (scrolling past the
  // user's question), then stop scrolling so the user can read comfortably from line 1 while
  // the rest of the reply continues streaming below.
  const autoScrollModeRef = useRef<"follow-capped" | "pinned-at-reply-top" | "user-free">("user-free");
  const activeStreamMsgIdRef = useRef<string | null>(null);
  const firstMsgIdRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef<number>(0);
  const glideTargetRef = useRef<number | null>(null);
  const glideOnReachedRef = useRef<(() => void) | null>(null);
  const glideRafRef = useRef<number | null>(null);

  const cancelScrollGlide = () => {
    if (glideRafRef.current !== null) {
      cancelAnimationFrame(glideRafRef.current);
      glideRafRef.current = null;
    }
    glideTargetRef.current = null;
    glideOnReachedRef.current = null;
  };

  const glideScrollTo = (targetTop: number, onReached?: () => void) => {
    const el = scrollRef.current;
    if (!el) return;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    const clamped = Math.max(0, Math.min(maxTop, targetTop));
    glideTargetRef.current = clamped;
    glideOnReachedRef.current = onReached || null;

    if (glideRafRef.current !== null) return;
    const step = () => {
      const container = scrollRef.current;
      const goal = glideTargetRef.current;
      if (!container || goal === null) {
        glideRafRef.current = null;
        return;
      }
      const cur = container.scrollTop;
      const diff = goal - cur;
      if (Math.abs(diff) <= 1.2) {
        container.scrollTop = goal;
        glideRafRef.current = null;
        glideTargetRef.current = null;
        const cb = glideOnReachedRef.current;
        glideOnReachedRef.current = null;
        cb?.();
        return;
      }
      const delta = diff * 0.28;
      container.scrollTop = cur + (Math.abs(delta) < 1 ? Math.sign(diff) : delta);
      glideRafRef.current = requestAnimationFrame(step);
    };
    glideRafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    return () => cancelScrollGlide();
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const firstId = messages[0]?.id || null;
    const lastMsg = messages[messages.length - 1];
    const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant") || null;

    // 1. Switched to a different thread or loaded a historical conversation -> jump once to bottom
    const switchedThread = firstId !== firstMsgIdRef.current;
    if (switchedThread) {
      firstMsgIdRef.current = firstId;
      prevMsgCountRef.current = messages.length;
      if (lastAssistant?.streaming) {
        activeStreamMsgIdRef.current = lastAssistant.id;
        autoScrollModeRef.current = "follow-capped";
      } else {
        activeStreamMsgIdRef.current = lastAssistant?.id || null;
        autoScrollModeRef.current = "user-free";
        cancelScrollGlide();
        requestAnimationFrame(() => {
          const box = scrollRef.current;
          if (!box) return;
          box.scrollTop = box.scrollHeight;
          setShowScrollBtn(false);
        });
        return;
      }
    }

    // 2. A brand-new streaming assistant turn (or newly sent user turn) started -> engage capped follow
    if (lastAssistant?.streaming && lastAssistant.id !== activeStreamMsgIdRef.current) {
      activeStreamMsgIdRef.current = lastAssistant.id;
      autoScrollModeRef.current = "follow-capped";
    } else if (
      messages.length > prevMsgCountRef.current &&
      lastMsg &&
      (lastMsg.role === "user" || lastMsg.streaming)
    ) {
      if (lastAssistant?.streaming) activeStreamMsgIdRef.current = lastAssistant.id;
      autoScrollModeRef.current = "follow-capped";
    }
    prevMsgCountRef.current = messages.length;

    // 3. Apply DeepSeek-style top-capped auto-scroll while in "follow-capped" mode
    const raf = requestAnimationFrame(() => {
      const box = scrollRef.current;
      if (!box) return;
      const maxScrollTop = Math.max(0, box.scrollHeight - box.clientHeight);

      if (autoScrollModeRef.current === "follow-capped") {
        const replyId = activeStreamMsgIdRef.current || lastAssistant?.id || null;
        const replyNode = replyId ? itemRefs.current[replyId] : null;

        if (replyNode) {
          const boxRect = box.getBoundingClientRect();
          const replyRect = replyNode.getBoundingClientRect();
          const replyTopInScroll = box.scrollTop + (replyRect.top - boxRect.top);
          // Pin the start of the AI reply ~18px from the top edge, scrolling past the user's question
          const topCap = Math.max(0, replyTopInScroll - 18);

          if (maxScrollTop >= topCap && topCap > 0) {
            glideScrollTo(topCap, () => {
              if (autoScrollModeRef.current === "follow-capped") {
                autoScrollModeRef.current = "pinned-at-reply-top";
              }
            });
          } else if (maxScrollTop > box.scrollTop) {
            glideScrollTo(maxScrollTop);
          }
        } else if (maxScrollTop > box.scrollTop) {
          glideScrollTo(maxScrollTop);
        }
      }

      // Always keep the scroll-to-bottom button visibility accurate even when pinned and scrollHeight grows
      const dist = box.scrollHeight - box.scrollTop - box.clientHeight;
      setShowScrollBtn(dist > 120);
    });

    return () => cancelAnimationFrame(raf);
  }, [messages, isRunning]);

  useEffect(() => {
    if (userTurns.length > 0) {
      setActiveTickId(userTurns[userTurns.length - 1].id);
    } else {
      setActiveTickId(null);
    }
  }, [userTurns.length]);

  const handleUserScrollIntent = () => {
    if (autoScrollModeRef.current === "follow-capped") {
      autoScrollModeRef.current = "user-free";
    }
    cancelScrollGlide();
  };

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(dist > 120);

    // Scroll-spy: find user turn closest to upper-middle viewport
    if (userTurns.length > 0) {
      const containerTop = el.getBoundingClientRect().top;
      const anchorY = containerTop + el.clientHeight * 0.34;
      let bestId = userTurns[0].id;
      let bestDist = Infinity;
      for (const turn of userTurns) {
        const node = itemRefs.current[turn.id];
        if (!node) continue;
        const rect = node.getBoundingClientRect();
        const d = Math.abs(rect.top - anchorY);
        if (d < bestDist) {
          bestDist = d;
          bestId = turn.id;
        }
      }
      setActiveTickId(bestId);
    }
  };

  const handleJumpToTurn = (id: string) => {
    autoScrollModeRef.current = "user-free";
    cancelScrollGlide();
    setActiveTickId(id);
    const node = itemRefs.current[id];
    if (node) {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setHighlightedId(id);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedId(null), 1500);
  };

  return (
    <div className="messages-stage">
      <div
        className="messages-scroll"
        ref={scrollRef}
        onScroll={onScroll}
        onWheel={handleUserScrollIntent}
        onTouchStart={handleUserScrollIntent}
        onMouseUp={handleStreamMouseUp}
      >
        <div className="messages-inner">
          {messages.map((msg, idx) => {
            const prev = idx > 0 ? messages[idx - 1] : null;
            const showDate =
              idx === 0 || (prev && msg.timestamp - prev.timestamp > 10 * 60 * 1000);

            const fmtStamp = (ts: number) => {
              const d = new Date(ts);
              const now = new Date();
              const hh = String(d.getHours()).padStart(2, "0");
              const mm = String(d.getMinutes()).padStart(2, "0");
              const sameDay =
                d.getFullYear() === now.getFullYear() &&
                d.getMonth() === now.getMonth() &&
                d.getDate() === now.getDate();
              if (sameDay) return t("今天 {time}", { time: `${hh}:${mm}` });
              const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
              const isYesterday =
                d.getFullYear() === yesterday.getFullYear() &&
                d.getMonth() === yesterday.getMonth() &&
                d.getDate() === yesterday.getDate();
              if (isYesterday) return t("昨天 {time}", { time: `${hh}:${mm}` });
              const dateOpts: Intl.DateTimeFormatOptions =
                d.getFullYear() === now.getFullYear()
                  ? { month: "short", day: "numeric" }
                  : { year: "numeric", month: "short", day: "numeric" };
              return d.toLocaleDateString(resolvedLang, dateOpts) + ` ${hh}:${mm}`;
            };

            if (msg.role === "event") {
              return (
                <React.Fragment key={msg.id}>
                  {showDate && <div className="stream-date-stamp">{fmtStamp(msg.timestamp)}</div>}
                  <div className="stream-event-divider">
                    <span className="stream-event-inner">
                      <Brain size={14} style={{ color: "var(--text-secondary)" }} />
                      <span>{msg.text}</span>
                    </span>
                  </div>
                </React.Fragment>
              );
            }

            if (msg.role === "user") {
              const thumbs = Object.values(msg.imageThumbs || {});
              const thumbKeys = new Set(Object.keys(msg.imageThumbs || {}));
              let displayUserText = msg.text || "";
              let parsedAtts: string[] = Array.isArray(msg.attachments) ? [...msg.attachments] : [];
              // When reloading saved sessions from backend replay, split out injected "附加文件参考：" prefix into clean file chips
              if (parsedAtts.length === 0 && displayUserText) {
                const refMatch = displayUserText.match(/^附加文件参考：\n((?:- [^\n]+\n?)+)(?:\n\n([\s\S]*))?$/);
                if (refMatch) {
                  parsedAtts = refMatch[1]
                    .split("\n")
                    .map((l) => l.replace(/^- /, "").trim())
                    .filter(Boolean);
                  displayUserText = (refMatch[2] || "").trim();
                }
              }
              const fileAtts = parsedAtts.filter((p) => !thumbKeys.has(p));
              const getFileName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p;
              const getFileExt = (name: string) => {
                const dot = name.lastIndexOf(".");
                return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase().slice(0, 6) : "";
              };
              return (
                <React.Fragment key={msg.id}>
                  {showDate && <div className="stream-date-stamp">{fmtStamp(msg.timestamp)}</div>}
                  <div
                    className="msg-user-wrap"
                    data-msg-id={msg.id}
                    ref={(el) => {
                      itemRefs.current[msg.id] = el;
                    }}
                  >
                    <div className="user-msg-stack">
                      {msg.quotes && msg.quotes.length > 0 && (() => {
                        const primaryQuote = msg.quotes[0];
                        const extraCount = msg.quotes.length - 1;
                        const d = new Date(msg.timestamp || Date.now());
                        const timeLabel = `${String(d.getHours()).padStart(2, "0")}:${String(
                          d.getMinutes()
                        ).padStart(2, "0")}`;
                        return (
                          <div className="sent-quotes-stack">
                            <QuoteDetailTrigger quotes={msg.quotes}>
                              <div className="sent-quote-card">
                                <div className="sent-quote-card-main">
                                  {primaryQuote.comment ? (
                                    <>
                                      <div className="sent-quote-comment">
                                        <MessageSquareText
                                          size={14}
                                          style={{ color: "var(--text-muted)", flexShrink: 0 }}
                                        />
                                        <span>{primaryQuote.comment}</span>
                                      </div>
                                      <div className="sent-quote-text indent">
                                        <span>“{primaryQuote.quoteText}”</span>
                                      </div>
                                    </>
                                  ) : (
                                    <div className="sent-quote-comment">
                                      <MessageSquareText
                                        size={14}
                                        style={{ color: "var(--text-muted)", flexShrink: 0 }}
                                      />
                                      <span>“{primaryQuote.quoteText}”</span>
                                    </div>
                                  )}
                                </div>
                                {extraCount > 0 && (
                                  <span className="sent-quote-extra-badge">+{extraCount}</span>
                                )}
                              </div>
                            </QuoteDetailTrigger>
                            {!displayUserText && <span className="sent-quote-time">{timeLabel}</span>}
                          </div>
                        );
                      })()}
                      {thumbs.length > 0 && (
                        <div className="user-img-thumbs">
                          {thumbs.map((src, i) => (
                            <img key={i} src={src} alt="attachment" className="user-img-thumb" />
                          ))}
                        </div>
                      )}
                      {fileAtts.length > 0 && (
                        <div className="user-file-attachments">
                          {fileAtts.map((filePath) => {
                            const name = getFileName(filePath);
                            const ext = getFileExt(name);
                            return (
                              <button
                                key={filePath}
                                type="button"
                                className="user-file-chip"
                                title={filePath}
                                onClick={async () => {
                                  const result = await window.stark.copyText(filePath).catch(() => null);
                                  onShowToast?.(result?.ok ? t("已复制文件路径") : t("复制失败，请重试。"));
                                }}
                              >
                                <span className="user-file-chip-icon">
                                  <FileText size={14} strokeWidth={1.7} />
                                </span>
                                <span className="user-file-chip-name">{name}</span>
                                {ext && <span className="user-file-chip-ext">{ext}</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {displayUserText && (
                        <div
                          className={`msg-user-bubble ${
                            highlightedId === msg.id ? "msg-jump-highlight" : ""
                          }`}
                        >
                          {displayUserText}
                        </div>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            }

            const msgQuotes = quotes
              .map((q, globalIdx) => ({ quote: q, num: globalIdx + 1 }))
              .filter((entry) => entry.quote.messageId === msg.id);

            return (
              <div
                key={msg.id}
                data-msg-id={msg.id}
                className="msg-annotatable-wrap"
                ref={(el) => {
                  itemRefs.current[msg.id] = el;
                }}
              >
                {msgQuotes.length > 0 && (
                  <div className="msg-quote-badges">
                    {msgQuotes.map(({ quote, num }) => (
                      <button
                        key={quote.id}
                        type="button"
                        className="msg-quote-badge"
                        title={quote.comment || quote.quoteText}
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          setSelPopup(null);
                          setEditDraft(quote.comment || "");
                          setEditingQuote({
                            quote,
                            x: Math.min(window.innerWidth - 200, Math.max(200, rect.left - 130)),
                            y: Math.max(70, rect.top - 8),
                          });
                        }}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                )}
                <AssistantTurn
                  msg={msg}
                  activeCwd={activeCwd}
                  gitStatus={gitStatus}
                  defaultExpandThought={defaultExpandThought}
                  showThinkingOrb={showThinkingOrb}
                  voiceLang={voiceLang}
                  voiceId={voiceId}
                  voiceEnabled={voiceEnabled}
                  onAskInSideChat={onAskInSideChat}
                  onRegenerate={
                    onRegenerateMessage && !isRunning
                      ? () => onRegenerateMessage(msg.id)
                      : undefined
                  }
                  onViewAllChanges={onViewAllChanges}
                  onInspectFileDiff={onInspectFileDiff}
                  onUndoEditedFiles={onUndoEditedFiles}
                  onShowToast={onShowToast}
                />
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Codex-style Left-Edge Fisheye Conversation Timeline & Preview Pill */}
      <ConversationTimeline
        items={userTurns}
        activeId={activeTickId}
        onJumpTo={handleJumpToTurn}
      />

      {showScrollBtn && (
        <button
          className="scroll-bottom-btn"
          onClick={() => {
            autoScrollModeRef.current = "user-free";
            cancelScrollGlide();
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
          }}
          title={t("滚动到底部")}
        >
          <ArrowDown size={15} />
        </button>
      )}

      {/* Selection Floating Bar (Screenshot 1) & Inline Comment Capsule (Screenshot 2) */}
      {selPopup &&
        ReactDOM.createPortal(
          <div
            ref={selPopRef}
            className="selection-float-anchor"
            style={{ left: `${selPopup.x}px`, top: `${selPopup.y}px` }}
            onMouseDown={(e) => {
              // Keep browser selection highlight visible when switching to comment mode
              if (selPopup.mode === "actions") e.preventDefault();
            }}
          >
            {selPopup.mode === "actions" ? (
              <div className="selection-action-bar">
                <button
                  type="button"
                  className="selection-action-btn"
                  onClick={() => setSelPopup((prev) => (prev ? { ...prev, mode: "comment" } : null))}
                >
                  {t("添加到对话")}
                </button>
                <span className="selection-action-divider" />
                <button
                  type="button"
                  className="selection-action-btn"
                  onClick={() => {
                    const txt = selPopup.quoteText;
                    setSelPopup(null);
                    window.getSelection()?.removeAllRanges();
                    onAskInSideChat?.(txt);
                  }}
                >
                  {t("在侧边聊天中提问")}
                </button>
              </div>
            ) : (
              <div className="selection-comment-capsule">
                <input
                  autoFocus
                  className="selection-comment-input"
                  placeholder={t("添加可选评论...")}
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229 && !e.repeat) {
                      e.preventDefault();
                      submitNewQuote();
                    }
                    if (e.key === "Escape") setSelPopup(null);
                  }}
                />
                <button
                  type="button"
                  className={`icon-btn ${commentListening ? "active" : ""}`}
                  style={{ width: 28, height: 28 }}
                  onClick={() => toggleCommentVoice(setCommentDraft)}
                  title={t("语音输入")}
                >
                  <Mic size={15} />
                </button>
                <button
                  type="button"
                  className="selection-comment-submit"
                  onClick={submitNewQuote}
                  title={t("添加到对话")}
                >
                  <ArrowUp size={15} strokeWidth={2.3} />
                </button>
              </div>
            )}
          </div>,
          document.body
        )}

      {/* Edit Existing Quote Comment Card (Screenshot 5) */}
      {editingQuote &&
        ReactDOM.createPortal(
          <div
            ref={editPopRef}
            className="selection-float-anchor"
            style={{ left: `${editingQuote.x}px`, top: `${editingQuote.y}px` }}
          >
            <div className="quote-edit-card">
              <input
                autoFocus
                className="quote-edit-input"
                placeholder={t("添加可选评论...")}
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229 && !e.repeat) {
                    e.preventDefault();
                    submitEditQuote();
                  }
                  if (e.key === "Escape") setEditingQuote(null);
                }}
              />
              <div className="quote-edit-footer">
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28, color: "var(--text-secondary)" }}
                  onClick={() => {
                    onDeleteQuote?.(editingQuote.quote.id);
                    setEditingQuote(null);
                  }}
                  title={t("删除")}
                >
                  <Trash2 size={15} />
                </button>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button
                    type="button"
                    className={`icon-btn ${commentListening ? "active" : ""}`}
                    style={{ width: 28, height: 28 }}
                    onClick={() => toggleCommentVoice(setEditDraft)}
                    title={t("语音输入")}
                  >
                    <Mic size={14.5} />
                  </button>
                  <button
                    type="button"
                    className="quote-edit-cancel"
                    onClick={() => setEditingQuote(null)}
                  >
                    {t("取消")}
                  </button>
                  <button
                    type="button"
                    className="quote-edit-save"
                    onClick={submitEditQuote}
                  >
                    {t("保存")}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
