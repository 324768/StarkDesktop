import type { AssistantTimelineBlock, ChatMessage, PlanEntry, ToolCallItem } from "../types";

let seqCounter = 0;
export function createMsgId(prefix = "m"): string {
  seqCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${seqCounter.toString(36)}`;
}

function isSubagentTool(tc: { kind?: string; title?: string }): boolean {
  const s = `${tc.kind || ""} ${tc.title || ""}`.toLowerCase();
  return s === "task" || s.includes("subagent") || s.startsWith("task ") || s.includes("delegate");
}

/**
 * Exact 1:1 Desktop ACP session/update reducer so Mobile PWA builds the
 * identical ChatMessage structure (timeline, thought, toolCalls, subagents, plan, durationMs)
 * consumed by MessageStream.tsx.
 */
export function applyAcpSessionUpdate(prevList: ChatMessage[], update: any): ChatMessage[] {
  if (!update || !update.sessionUpdate) return prevList;
  const kind = update.sessionUpdate;

  if (kind === "user_message_chunk") {
    const chunk = update.content?.text || "";
    if (!chunk) return prevList;
    const list = [...prevList];
    const last = list[list.length - 1];
    if (last && last.role === "user" && last.streaming) {
      list[list.length - 1] = { ...last, text: last.text + chunk };
    } else {
      list.push({
        id: createMsgId("u"),
        role: "user",
        text: chunk,
        timestamp: Date.now(),
        streaming: true,
      });
    }
    return list;
  }

  if (
    kind !== "agent_message_chunk" &&
    kind !== "agent_thought_chunk" &&
    kind !== "tool_call" &&
    kind !== "tool_call_update" &&
    kind !== "plan"
  ) {
    return prevList;
  }

  const list = [...prevList];
  let last = list[list.length - 1];
  if (!last || last.role !== "assistant") {
    last = {
      id: createMsgId("a"),
      role: "assistant",
      text: "",
      thought: "",
      toolCalls: [],
      timeline: [],
      plan: [],
      timestamp: Date.now(),
      streaming: true,
    };
    list.push(last);
  } else {
    last = {
      ...last,
      streaming: true,
      toolCalls: [...(last.toolCalls || [])],
      timeline: (last.timeline || []).map((b) =>
        b.kind === "tools" ? { ...b, tools: [...b.tools] } : { ...b }
      ),
      plan: [...(last.plan || [])],
    };
    list[list.length - 1] = last;
  }

  const tl: AssistantTimelineBlock[] = last.timeline!;

  if (kind === "agent_message_chunk") {
    const chunk = update.content?.text || "";
    if (chunk) {
      last.text += chunk;
      const tail = tl[tl.length - 1];
      if (tail && tail.kind === "narration") {
        tail.text += chunk;
      } else {
        tl.push({ id: createMsgId("tl"), kind: "narration", text: chunk });
      }
    }
  } else if (kind === "agent_thought_chunk") {
    const chunk = update.content?.text || "";
    if (chunk) {
      last.thought = (last.thought || "") + chunk;
      const tail = tl[tl.length - 1];
      if (tail && tail.kind === "thought") {
        tail.text += chunk;
      } else {
        tl.push({ id: createMsgId("tl"), kind: "thought", text: chunk });
      }
    }
  } else if (kind === "tool_call") {
    const now = Date.now();
    const tc: ToolCallItem = {
      toolCallId: update.toolCallId || createMsgId("tc"),
      title: update.title || update.kind || "工具调用",
      kind: update.kind,
      status: update.status || "in_progress",
      rawInput: update.rawInput,
      rawOutput: update.rawOutput,
      content: update.content,
      locations: update.locations,
      startedAt: now,
    };
    const idx = last.toolCalls!.findIndex((t) => t.toolCallId === tc.toolCallId);
    if (idx >= 0) {
      const prevTc = last.toolCalls![idx];
      const isTerminal = tc.status === "completed" || tc.status === "failed";
      last.toolCalls![idx] = {
        ...prevTc,
        ...tc,
        startedAt: prevTc.startedAt || now,
        durationMs:
          prevTc.durationMs ??
          (isTerminal && prevTc.startedAt ? Math.max(0, now - prevTc.startedAt) : undefined),
      };
    } else {
      last.toolCalls!.push(tc);
    }

    if (isSubagentTool(tc)) {
      const subIdx = tl.findIndex((b) => b.kind === "subagent" && b.toolCallId === tc.toolCallId);
      if (subIdx >= 0) {
        const cur = tl[subIdx] as Extract<AssistantTimelineBlock, { kind: "subagent" }>;
        tl[subIdx] = {
          ...cur,
          title: tc.title || cur.title,
          status: tc.status || cur.status,
          rawInput: tc.rawInput ?? cur.rawInput,
          rawOutput: tc.rawOutput ?? cur.rawOutput,
        };
      } else {
        tl.push({
          id: createMsgId("sub"),
          kind: "subagent",
          toolCallId: tc.toolCallId,
          title: tc.title,
          status: tc.status,
          rawInput: tc.rawInput,
          rawOutput: tc.rawOutput,
        });
      }
    } else {
      let updated = false;
      for (const b of tl) {
        if (b.kind === "tools") {
          const ti = b.tools.findIndex((x) => x.toolCallId === tc.toolCallId);
          if (ti >= 0) {
            const prevTc = b.tools[ti];
            const isTerminal = tc.status === "completed" || tc.status === "failed";
            b.tools[ti] = {
              ...prevTc,
              ...tc,
              startedAt: prevTc.startedAt || now,
              durationMs:
                prevTc.durationMs ??
                (isTerminal && prevTc.startedAt ? Math.max(0, now - prevTc.startedAt) : undefined),
            };
            updated = true;
            break;
          }
        }
      }
      if (!updated) {
        let lastVisibleIdx = tl.length - 1;
        while (lastVisibleIdx >= 0 && tl[lastVisibleIdx].kind === "thought") {
          lastVisibleIdx -= 1;
        }
        if (lastVisibleIdx >= 0 && tl[lastVisibleIdx].kind === "tools") {
          (tl[lastVisibleIdx] as Extract<AssistantTimelineBlock, { kind: "tools" }>).tools.push(tc);
        } else {
          tl.push({ id: createMsgId("tools"), kind: "tools", tools: [tc] });
        }
      }
    }
  } else if (kind === "tool_call_update") {
    const now = Date.now();
    const idx = last.toolCalls!.findIndex((t) => t.toolCallId === update.toolCallId);
    if (idx >= 0) {
      const cur = last.toolCalls![idx];
      const nextStatus = update.status || cur.status;
      const isTerminal = nextStatus === "completed" || nextStatus === "failed";
      last.toolCalls![idx] = {
        ...cur,
        title: update.title || cur.title,
        status: nextStatus,
        rawInput: update.rawInput ?? cur.rawInput,
        rawOutput: update.rawOutput ?? cur.rawOutput,
        content: update.content ?? cur.content,
        locations: update.locations ?? cur.locations,
        durationMs:
          cur.durationMs ??
          (isTerminal && cur.startedAt ? Math.max(0, now - cur.startedAt) : undefined),
      };
    }
    for (let i = 0; i < tl.length; i++) {
      const b = tl[i];
      if (b.kind === "subagent" && b.toolCallId === update.toolCallId) {
        tl[i] = {
          ...b,
          title: update.title || b.title,
          status: update.status || b.status,
          rawInput: update.rawInput ?? b.rawInput,
          rawOutput: update.rawOutput ?? b.rawOutput,
        };
      } else if (b.kind === "tools") {
        const ti = b.tools.findIndex((x) => x.toolCallId === update.toolCallId);
        if (ti >= 0) {
          const cur = b.tools[ti];
          const nextStatus = update.status || cur.status;
          const isTerminal = nextStatus === "completed" || nextStatus === "failed";
          b.tools[ti] = {
            ...cur,
            title: update.title || cur.title,
            status: nextStatus,
            rawInput: update.rawInput ?? cur.rawInput,
            rawOutput: update.rawOutput ?? cur.rawOutput,
            content: update.content ?? cur.content,
            locations: update.locations ?? cur.locations,
            durationMs:
              cur.durationMs ??
              (isTerminal && cur.startedAt ? Math.max(0, now - cur.startedAt) : undefined),
          };
        }
      }
    }
  } else if (kind === "plan" && Array.isArray(update.entries)) {
    last.plan = update.entries as PlanEntry[];
  }

  return list;
}

export function finalizeStreamingTurn(prevList: ChatMessage[], errorText?: string): ChatMessage[] {
  const now = Date.now();
  const next = prevList.map((m, idx) => {
    if (!m.streaming && idx !== prevList.length - 1) return m;
    if (m.role === "assistant" && m.streaming) {
      return {
        ...m,
        streaming: false,
        durationMs: m.durationMs ?? Math.max(0, now - (m.timestamp || now)),
        error: errorText || m.error,
      };
    }
    if (m.streaming) return { ...m, streaming: false };
    return m;
  });

  // Remove empty assistant placeholder if turn aborted before any output or error
  const tail = next[next.length - 1];
  if (
    tail &&
    tail.role === "assistant" &&
    !tail.streaming &&
    !tail.text.trim() &&
    !tail.thought?.trim() &&
    (!tail.toolCalls || tail.toolCalls.length === 0) &&
    (!tail.timeline || tail.timeline.length === 0) &&
    (!tail.plan || tail.plan.length === 0) &&
    !tail.error
  ) {
    return next.slice(0, -1);
  }
  return next;
}
