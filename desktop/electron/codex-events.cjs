// Convert Codex app-server v2 wire data at the desktop boundary. Only the
// presentation fields used by the renderer cross IPC. In particular, never
// forward raw reasoning, hook prompts, MCP metadata or an entire thread.
function mapModels(data = []) {
  return data.filter((m) => m && !m.hidden && (m.model || m.id)).map((m) => {
    const modelId = m.model || m.id;
    const reasoningEfforts = (m.supportedReasoningEfforts || []).map(({ reasoningEffort, description }) => ({
      id: reasoningEffort, value: reasoningEffort, label: reasoningEffort, description,
      default: reasoningEffort === m.defaultReasoningEffort,
    }));
    return {
      modelId, name: m.displayName || modelId, description: m.description,
      providerId: "codex", providerName: "Codex CLI", isDefault: Boolean(m.isDefault),
      supportsReasoningEffort: reasoningEfforts.length > 0,
      defaultReasoningEffort: m.defaultReasoningEffort, reasoningEfforts,
    };
  });
}

function sessionResponse({ sessionId, models = [], modelId, reasoningEffort }) {
  const selected = models.find((m) => m.modelId === modelId);
  const availableModels = models.map((m) => ({
    ...m,
    _meta: {
      supportsReasoningEffort: m.supportsReasoningEffort,
      reasoningEfforts: m.reasoningEfforts,
      reasoningEffort: m.defaultReasoningEffort,
    },
  }));
  return {
    sessionId,
    models: { currentModelId: modelId, availableModels },
    configOptions: [
      { id: "model", currentValue: modelId },
      { id: "reasoning_effort", currentValue: reasoningEffort ?? selected?.defaultReasoningEffort ?? "" },
    ],
  };
}

// MessageStream parses this multi-file apply_patch format for per-file counts.
// Add/delete payloads contain plain file contents, updates contain unified diffs.
function fileChange(changes = []) {
  const locations = changes.map((change) => ({ path: change.kind?.move_path || change.path }));
  const patch = changes.map(({ kind, diff = "" }, i) => {
    const action = { add: "Add", delete: "Delete" }[kind?.type] || "Update";
    const sign = action === "Add" ? "+" : "-";
    const body = action === "Update"
      ? diff.replace(/^--- [^\n]*\n\+\+\+ [^\n]*\n/, "")
      : diff && diff.replace(/\r?\n$/, "").split(/\r?\n/).map((line) => sign + line).join("\n");
    return `*** ${action} File: ${locations[i].path}\n${body}`;
  }).join("\n");
  return {
    kind: "edit", title: locations.map((l) => l.path).join(", ") || "apply_patch",
    rawInput: { patch }, locations,
  };
}

function toolFields(item, previous) {
  switch (item.type) {
    case "commandExecution":
      return {
        kind: "execute", title: "Shell", rawInput: { command: item.command, cwd: item.cwd },
        rawOutput: { stdout: item.aggregatedOutput ?? previous?.rawOutput?.stdout ?? "", exitCode: item.exitCode },
      };
    case "fileChange":
      return fileChange(item.changes);
    case "mcpToolCall":
      return {
        kind: "other", title: `${item.server} · ${item.tool}`, rawInput: item.arguments,
        rawOutput: item.error?.message ?? item.result?.structuredContent
          ?? item.result?.content?.filter((part) => part?.type === "text").map((part) => part.text).join("\n"),
      };
    case "dynamicToolCall":
      return {
        kind: "other", title: item.tool, rawInput: item.arguments,
        rawOutput: item.contentItems?.filter((p) => p.type === "inputText").map((p) => p.text).join("\n"),
      };
    case "collabAgentToolCall":
      return { kind: "task", title: `Subagent · ${item.tool}`, rawInput: item.prompt, rawOutput: item.agentsStates };
    case "webSearch":
      return { kind: "search", title: "Search", rawInput: { query: item.query } };
    case "imageView":
      return { kind: "read", title: "View", rawInput: { path: item.path }, locations: [{ path: item.path }] };
    case "imageGeneration":
      return { kind: "other", title: "Image generation", rawOutput: item.savedPath || item.failure?.message };
    default:
      return null;
  }
}

const lastMessage = Symbol("last assistant message");
function textUpdate(state, id, entry, text, summary) {
  if (!text) return [];
  const separate = !summary && state.has(lastMessage) && state.get(lastMessage) !== id;
  if (!summary) state.set(lastMessage, id);
  entry.text = (entry.text || "") + text;
  return [{
    sessionUpdate: summary ? "agent_thought_chunk" : "agent_message_chunk",
    content: { type: "text", text: separate ? "\n\n" + text : text },
  }];
}

// State is scoped to ONE turn by CodexEngine. Codex can send the same item
// as a start snapshot, multiple deltas and a final authoritative snapshot.
function updatesForNotification(method, params, state) {
  if (method === "turn/plan/updated") {
    return [{
      sessionUpdate: "plan",
      entries: (params.plan || []).map(({ step, status }) => ({
        content: step, status: status === "inProgress" ? "in_progress" : status,
      })),
    }];
  }
  const item = params.item;
  const id = item?.id || params.itemId;
  if (!id || state.get(id)?.done) return [];
  const entry = state.get(id) || {};
  state.set(id, entry);
  switch (method) {
    case "item/agentMessage/delta":
      return textUpdate(state, id, entry, params.delta, false);
    case "item/reasoning/summaryTextDelta": {
      const separate = entry.text && entry.summaryIndex !== params.summaryIndex;
      entry.summaryIndex = params.summaryIndex;
      return textUpdate(state, id, entry, separate ? "\n\n" + params.delta : params.delta, true);
    }
    case "item/commandExecution/outputDelta":
      if (entry.tool?.kind !== "execute") return [];
      // The renderer replaces each tool's stdout. Bound the live snapshot
      // size even if a child process is extremely verbose.
      entry.tool = {
        ...entry.tool,
        rawOutput: { stdout: (entry.tool.rawOutput.stdout + params.delta).slice(-32768) },
      };
      return [{ sessionUpdate: "tool_call_update", toolCallId: id, rawOutput: entry.tool.rawOutput }];
    case "item/fileChange/patchUpdated":
      if (entry.tool?.kind !== "edit") return [];
      entry.tool = { ...entry.tool, ...fileChange(params.changes) };
      return [{ ...entry.tool, sessionUpdate: "tool_call_update" }];
    case "item/mcpToolCall/progress":
      return entry.tool ? [{ sessionUpdate: "tool_call_update", toolCallId: id, rawOutput: params.message }] : [];
    case "item/started":
    case "item/completed":
      break;
    default:
      return [];
  }
  const done = method === "item/completed";
  if (done) state.set(id, { done: true });
  if (item.type === "agentMessage" || item.type === "plan" || item.type === "reasoning") {
    if (["hide", "block"].includes(item.moderation?.display?.mode)) return [];
    const summary = item.type === "reasoning";
    const snapshot = (summary ? item.summary?.join("\n\n") : item.text) || "";
    const prior = entry.text || "";
    // A plan's experimental deltas may not match its text. Use the snapshot.
    return snapshot.startsWith(prior) ? textUpdate(state, id, entry, snapshot.slice(prior.length), summary) : [];
  }
  const fields = toolFields(item, entry.tool);
  if (!fields) return [];
  const failed = ["failed", "declined"].includes(item.status) || item.success === false;
  const update = {
    sessionUpdate: entry.tool ? "tool_call_update" : "tool_call",
    toolCallId: id, ...fields, status: failed ? "failed" : done ? "completed" : "in_progress",
  };
  entry.tool = update;
  return [update];
}

function historyForThread(thread) {
  const messages = [];
  for (const turn of thread.turns || []) {
    const state = new Map();
    const started = (turn.startedAt ?? thread.createdAt ?? 0) * 1000;
    let assistant;
    const reply = (timestamp) => {
      if (!assistant) {
        assistant = {
          id: `codex-${turn.id}-${messages.length}`, role: "assistant", text: "", thought: "",
          toolCalls: [], timeline: [], plan: [], streaming: false, timestamp,
          durationMs: turn.durationMs ?? undefined,
        };
        messages.push(assistant);
      }
      return assistant;
    };
    for (const item of turn.items || []) {
      const timestamp = item.startedAtMs ?? started;
      if (item.type === "userMessage") {
        const text = item.content.filter((p) => p.type === "text").map((p) => p.text).join("\n");
        if (text) messages.push({ id: item.id, role: "user", streaming: false, timestamp, text });
        assistant = null;
        state.delete(lastMessage);
        continue;
      }
      // History contains complete items. The same translation as the live
      // path keeps the timeline identical without replaying notifications.
      for (const update of updatesForNotification("item/completed", { item }, state)) {
        const msg = reply(timestamp);
        const tail = msg.timeline.at(-1);
        const id = item.id;
        if (update.sessionUpdate === "tool_call") {
          const { sessionUpdate, ...tool } = update;
          tool.startedAt = timestamp;
          tool.durationMs = item.durationMs ?? undefined;
          msg.toolCalls.push(tool);
          if (tool.kind === "task") msg.timeline.push({ ...tool, id, kind: "subagent" });
          else if (tail?.kind === "tools") tail.tools.push(tool);
          else msg.timeline.push({ id, kind: "tools", tools: [tool] });
        } else {
          const text = update.content.text;
          const thought = update.sessionUpdate === "agent_thought_chunk";
          const kind = thought ? "thought" : "narration";
          msg[thought ? "thought" : "text"] += text;
          if (tail?.kind === kind) tail.text += text;
          else msg.timeline.push({ id, kind, text });
        }
      }
    }
    if (turn.error?.message) reply(started).error = turn.error.message;
    if (assistant && turn.status === "interrupted") assistant.stopReason = "cancelled";
  }
  return messages;
}

const commandApproval = "item/commandExecution/requestApproval";
const fileApproval = "item/fileChange/requestApproval";
const permissionsApproval = "item/permissions/requestApproval";
const userInput = "item/tool/requestUserInput";

function permissionRequest(method, params, rpcId, sessionId, state) {
  const { itemId, reason, cwd, command, networkApprovalContext, grantRoot, permissions } = params;
  const toolCall = { toolCallId: itemId };
  switch (method) {
    case userInput: {
      if (!Array.isArray(params.questions) || !params.questions.length) return null;
      const questions = params.questions.map(({ id, header, question, isOther, isSecret, options }) => ({
        id, header, question, isOther, isSecret,
        options: options?.map(({ label, description }) => ({ label, description })) ?? null,
      }));
      // Generic notification text only. The form owns its inputs until submission.
      return { rpcId, sessionId, questions, toolCall: { toolCallId: itemId, title: "Codex · 等待你的回复" } };
    }
    case commandApproval:
      toolCall.kind = "execute";
      toolCall.title = params.kind === "writeStdin" ? "Codex · 终端输入" : "Codex · 执行命令";
      toolCall.rawInput = { command, cwd, reason, networkApprovalContext };
      break;
    case fileApproval:
      toolCall.kind = "edit";
      toolCall.title = "Codex · 修改文件";
      toolCall.rawInput = { reason, grantRoot, patch: state?.get(itemId)?.tool?.rawInput?.patch };
      break;
    case permissionsApproval:
      toolCall.kind = "other";
      toolCall.title = "Codex · 本轮额外权限";
      toolCall.rawInput = { cwd, reason, permissions };
      break;
    default:
      return null;
  }
  return {
    rpcId, sessionId, toolCall,
    options: [
      { optionId: "accept", name: "Allow once", kind: "allow_once" },
      { optionId: "decline", name: "Deny", kind: "reject_once" },
    ],
  };
}

function permissionResult(method, { optionId, cancelled, answers }, params) {
  if (method === userInput) {
    if (cancelled || optionId !== "answer" || !answers) return { answers: {} };
    // Bind the reply to the original request. A stale form cannot supply
    // answers for a different question, or turn an approval into a reply.
    const entries = [];
    for (const { id } of params.questions) {
      if (!Object.hasOwn(answers, id) || !Array.isArray(answers[id])) continue;
      const values = answers[id].filter((s) => typeof s === "string" && s.trim());
      if (values.length) entries.push([id, { answers: values }]);
    }
    return { answers: Object.fromEntries(entries) };
  }
  const allow = optionId === "accept" && !cancelled;
  if (method === permissionsApproval) {
    const permissions = {};
    if (allow && params.permissions?.network) permissions.network = params.permissions.network;
    if (allow && params.permissions?.fileSystem) permissions.fileSystem = params.permissions.fileSystem;
    return { permissions, scope: "turn" };
  }
  if (method !== commandApproval && method !== fileApproval) return null;
  return { decision: cancelled ? "cancel" : allow ? "accept" : "decline" };
}

module.exports = { mapModels, sessionResponse, updatesForNotification, historyForThread, permissionRequest, permissionResult };
