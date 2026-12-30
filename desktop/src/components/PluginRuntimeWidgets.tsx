import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  GitBranch,
  Layers,
  Loader2,
  Network,
  RefreshCw,
  Wallet,
  X,
} from "lucide-react";
import type { ApiBalanceResult, ChatMessage } from "../types";

function estimateTokens(text?: string): number {
  if (!text) return 0;
  // ~3 chars per token mixed zh/en heuristic
  return Math.max(1, Math.ceil(text.length / 2.8));
}

function formatK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/**
 * 1. Claude HUD Live Status Strip (jarrodwatts/claude-hud)
 */
export const ClaudeHudBar: React.FC<{
  modelName: string;
  effort: string;
  branch?: string;
  contextUsed: number;
  contextTotal: number;
  messages: ChatMessage[];
  isRunning: boolean;
  showContextInspectorBtn?: boolean;
  onOpenContextInspector?: () => void;
}> = ({
  modelName,
  effort,
  branch,
  contextUsed,
  contextTotal,
  messages,
  isRunning,
  showContextInspectorBtn,
  onOpenContextInspector,
}) => {
  const pct = Math.min(100, Math.round((contextUsed / Math.max(1, contextTotal)) * 100));
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const activeTool = lastAssistant?.toolCalls?.find(
    (tc) => tc.status === "in_progress" || tc.status === "pending"
  );
  const totalTools = messages.reduce((sum, m) => sum + (m.toolCalls?.length || 0), 0);
  const plan = lastAssistant?.plan || [];
  const donePlan = plan.filter((p) => p.status === "completed").length;

  return (
    <div className="claude-hud-bar">
      <div className="claude-hud-item">
        <Activity size={12.5} style={{ color: isRunning ? "#10b981" : "var(--text-muted)" }} />
        <span style={{ fontWeight: 600 }}>{modelName || "S.T.A.R.K."}</span>
        <span className="claude-hud-sep">·</span>
        <span>{effort}</span>
      </div>

      <div className="claude-hud-item" title={`Context: ${contextUsed} / ${contextTotal}`}>
        <div className="claude-hud-meter">
          <div
            className="claude-hud-meter-fill"
            style={{
              width: `${pct}%`,
              background: pct > 80 ? "#ef4444" : pct > 55 ? "#f59e0b" : "#10b981",
            }}
          />
        </div>
        <span style={{ fontVariantNumeric: "tabular-nums" }}>
          {formatK(contextUsed)}/{formatK(contextTotal)} ({pct}%)
        </span>
      </div>

      {branch && (
        <div className="claude-hud-item">
          <GitBranch size={12} />
          <span>{branch}</span>
        </div>
      )}

      {activeTool ? (
        <div className="claude-hud-item" style={{ color: "var(--accent-blue)" }}>
          <Loader2 size={12} className="spin" />
          <span style={{ maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis" }}>
            {activeTool.title}
          </span>
        </div>
      ) : totalTools > 0 ? (
        <div className="claude-hud-item">
          <span>工具调用 {totalTools}</span>
        </div>
      ) : null}

      {plan.length > 0 && (
        <div className="claude-hud-item">
          <span>
            Todo {donePlan}/{plan.length}
          </span>
        </div>
      )}

      {showContextInspectorBtn && onOpenContextInspector && (
        <button className="claude-hud-link" onClick={onOpenContextInspector}>
          <Layers size={11.5} />
          <span>透视</span>
        </button>
      )}
    </div>
  );
};

/**
 * 2. Balance Whale Floating Widget (MeteorNOX/DeepSeek-Balance-Whale-Widget)
 */
export const BalanceWhaleWidget: React.FC<{
  sessionUsage: any;
  contextUsed: number;
}> = ({ sessionUsage, contextUsed }) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [balance, setBalance] = useState<ApiBalanceResult | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const res = await window.stark.checkApiBalance();
      setBalance(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const totalSessTok =
    (sessionUsage?.usage?.inputTokens || 0) + (sessionUsage?.usage?.outputTokens || 0) ||
    contextUsed;

  return (
    <div className="balance-whale-wrap">
      {open && (
        <div className="balance-whale-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Wallet size={14} style={{ color: "#4d6bfe" }} />
              {balance?.providerName || "API 余额与用量"}
            </span>
            <div style={{ display: "flex", gap: 4 }}>
              <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={refresh} title="刷新">
                <RefreshCw size={12} className={loading ? "spin" : ""} />
              </button>
              <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => setOpen(false)}>
                <X size={12} />
              </button>
            </div>
          </div>

          {balance?.supported ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12.5 }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "#4d6bfe" }}>
                {balance.currency} {balance.totalBalance}
              </div>
              <div style={{ color: "var(--text-muted)" }}>
                赠送余额：{balance.grantedBalance ?? "0"} · 充值余额：{balance.toppedUpBalance ?? "0"}
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
              <div>{balance?.note || "正在获取余额信息..."}</div>
              <div style={{ marginTop: 6, fontWeight: 600, color: "var(--text-primary)" }}>
                本会话已用：{formatK(totalSessTok)} tokens
              </div>
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        className="balance-whale-pill"
        onClick={() => setOpen((v) => !v)}
        title="API 余额与用量挂件"
      >
        <Wallet size={13.5} style={{ color: "#4d6bfe" }} />
        <span>
          {balance?.supported
            ? `${balance.currency} ${balance.totalBalance}`
            : `${formatK(totalSessTok)} tok`}
        </span>
      </button>
    </div>
  );
};

/**
 * 3. DSH Context Inspector Pane (bowenliang123/dsh-context)
 */
export const ContextInspectorPane: React.FC<{
  messages: ChatMessage[];
  customInstructions: string;
  contextUsed: number;
  contextTotal: number;
  sessionUsage: any;
}> = ({ messages, customInstructions, contextUsed, contextTotal, sessionUsage }) => {
  const breakdown = useMemo(() => {
    const sysTok = estimateTokens(customInstructions);
    let userTok = 0;
    let assistantTok = 0;
    let thoughtTok = 0;
    let toolTok = 0;

    for (const m of messages) {
      if (m.role === "user") userTok += estimateTokens(m.text);
      if (m.role === "assistant") {
        assistantTok += estimateTokens(m.text);
        thoughtTok += estimateTokens(m.thought);
        for (const tc of m.toolCalls || []) {
          toolTok += estimateTokens(
            `${tc.title} ${JSON.stringify(tc.rawInput || "")} ${JSON.stringify(tc.rawOutput || "")}`
          );
        }
      }
    }
    const estSum = Math.max(1, sysTok + userTok + assistantTok + thoughtTok + toolTok);
    return {
      rows: [
        { label: "系统指令 (System)", tokens: sysTok, color: "#6366f1" },
        { label: "用户输入 (User)", tokens: userTok, color: "#2563eb" },
        { label: "助手回复 (Assistant)", tokens: assistantTok, color: "#10b981" },
        { label: "深度推理 (Thought)", tokens: thoughtTok, color: "#f59e0b" },
        { label: "工具调用与输出 (Tools)", tokens: toolTok, color: "#ec4899" },
      ],
      estSum,
    };
  }, [messages, customInstructions]);

  const pct = Math.min(100, Math.round((contextUsed / Math.max(1, contextTotal)) * 100));

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Layers size={16} style={{ color: "#2563eb" }} />
        <span style={{ fontWeight: 600, fontSize: 14.5 }}>DSH Context 上下文结构透视</span>
      </div>

      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
          <span style={{ color: "var(--text-secondary)" }}>总上下文窗口占用</span>
          <span style={{ fontWeight: 600 }}>
            {contextUsed.toLocaleString()} / {contextTotal.toLocaleString()} ({pct}%)
          </span>
        </div>

        <div className="ctx-stacked-bar">
          {breakdown.rows.map((r) => {
            const w = (r.tokens / breakdown.estSum) * 100;
            if (w <= 0) return null;
            return (
              <div
                key={r.label}
                style={{ width: `${w}%`, background: r.color, height: "100%" }}
                title={`${r.label}: ~${r.tokens} tok`}
              />
            );
          })}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 7, marginTop: 4 }}>
          {breakdown.rows.map((r) => (
            <div key={r.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12.5 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <span style={{ width: 9, height: 9, borderRadius: 3, background: r.color }} />
                <span>{r.label}</span>
              </span>
              <span style={{ color: "var(--text-secondary)", fontVariantNumeric: "tabular-nums" }}>
                ~{r.tokens.toLocaleString()} tok ({Math.round((r.tokens / breakdown.estSum) * 100)}%)
              </span>
            </div>
          ))}
        </div>
      </div>

      {sessionUsage?.usage && (
        <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
          <div style={{ fontWeight: 600, marginBottom: 2 }}>后端实时 UsageLedger</div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "var(--text-muted)" }}>Input Tokens</span>
            <span>{sessionUsage.usage.inputTokens ?? 0}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "var(--text-muted)" }}>Output Tokens</span>
            <span>{sessionUsage.usage.outputTokens ?? 0}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "var(--text-muted)" }}>Cached Input</span>
            <span>{sessionUsage.usage.cachedInputTokens ?? 0}</span>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * 4. Archify Architecture Canvas Pane (archify-dsh)
 */
export const ArchitectureCanvasPane: React.FC<{
  messages: ChatMessage[];
  activeCwd: string;
}> = ({ messages, activeCwd }) => {
  const autoNodes = useMemo(() => {
    const nodes: Array<{ id: string; label: string; kind: "start" | "plan" | "tool" | "output" }> = [];
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const lastAssist = [...messages].reverse().find((m) => m.role === "assistant");
    if (lastUser) {
      nodes.push({ id: "req", label: lastUser.text.slice(0, 36), kind: "start" });
    }
    if (lastAssist?.plan?.length) {
      lastAssist.plan.slice(0, 6).forEach((p, idx) => {
        nodes.push({ id: `p-${idx}`, label: p.content.slice(0, 38), kind: "plan" });
      });
    } else if (lastAssist?.toolCalls?.length) {
      lastAssist.toolCalls.slice(0, 6).forEach((tc, idx) => {
        nodes.push({ id: `t-${idx}`, label: tc.title.slice(0, 38), kind: "tool" });
      });
    }
    if (lastAssist?.text) {
      const headings = Array.from(lastAssist.text.matchAll(/^#{1,3}\s+(.+)$/gm)).map((m) => m[1]);
      if (headings.length > 0 && nodes.length <= 2) {
        headings.slice(0, 5).forEach((h, idx) => {
          nodes.push({ id: `h-${idx}`, label: h.slice(0, 38), kind: "output" });
        });
      }
    }
    return nodes;
  }, [messages]);

  const [customSpec, setCustomSpec] = useState("");
  const parsedNodes = useMemo(() => {
    if (!customSpec.trim()) return autoNodes;
    return customSpec
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => ({
        id: `c-${i}`,
        label: line.replace(/^[-*>\d.]+\s*/, ""),
        kind: (i === 0 ? "start" : "plan") as "start" | "plan",
      }));
  }, [customSpec, autoNodes]);

  const nodeColor = (k: string) =>
    k === "start" ? "#2563eb" : k === "tool" ? "#0891b2" : k === "output" ? "#10b981" : "#7c3aed";

  const svgHeight = Math.max(220, parsedNodes.length * 74 + 36);

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontWeight: 600, fontSize: 14.5, display: "inline-flex", alignItems: "center", gap: 7 }}>
          <Network size={16} style={{ color: "#0891b2" }} />
          Archify 架构图画布
        </span>
        <span style={{ fontSize: 11.5, color: "var(--text-muted)", fontFamily: "monospace" }}>
          {activeCwd.split("/").pop()}
        </span>
      </div>

      <div
        className="card-box"
        style={{
          padding: 12,
          minHeight: 220,
          display: "flex",
          justifyContent: "center",
          alignItems: parsedNodes.length === 0 ? "center" : "flex-start",
          background: "var(--bg-surface)",
        }}
      >
        {parsedNodes.length === 0 ? (
          <div style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>
            <div>开始对话或下方每行输入一个节点，实时生成流程图画布</div>
          </div>
        ) : (
          <svg width="100%" height={svgHeight} viewBox={`0 0 360 ${svgHeight}`}>
            <defs>
              <marker id="arch-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
                <path d="M0,0 L6,3 L0,6 Z" fill="#9ca3af" />
              </marker>
            </defs>
            {parsedNodes.map((n, idx) => {
              const y = 18 + idx * 72;
              const col = nodeColor(n.kind);
              return (
                <g key={n.id}>
                  {idx > 0 && (
                    <line
                      x1="180"
                      y1={y - 24}
                      x2="180"
                      y2={y - 4}
                      stroke="#9ca3af"
                      strokeWidth="1.6"
                      markerEnd="url(#arch-arrow)"
                    />
                  )}
                  <rect
                    x="28"
                    y={y}
                    width="304"
                    height="46"
                    rx="12"
                    fill="var(--bg-elevated)"
                    stroke={col}
                    strokeWidth="1.5"
                  />
                  <circle cx="48" cy={y + 23} r="5" fill={col} />
                  <text
                    x="62"
                    y={y + 27}
                    fill="var(--text-primary)"
                    fontSize="12.5"
                    fontWeight="500"
                  >
                    {n.label}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <textarea
        className="text-input"
        rows={4}
        style={{ width: "100%", fontSize: 12 }}
        placeholder="自定义节点（每行一个步骤，留空则自动追踪当前会话的计划与工具调用链）..."
        value={customSpec}
        onChange={(e) => setCustomSpec(e.target.value)}
      />
    </div>
  );
};
