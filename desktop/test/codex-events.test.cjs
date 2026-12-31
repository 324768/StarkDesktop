const test = require("node:test");
const assert = require("node:assert/strict");
const {
  mapModels, sessionResponse, updatesForNotification, historyForThread, permissionRequest, permissionResult,
} = require("../electron/codex-events.cjs");

test("model/list preserves wire model ids and exposes the desktop effort selector", () => {
  const models = mapModels([
    { id: "hidden", hidden: true },
    {
      id: "catalog", model: "wire", displayName: "Example", isDefault: true,
      supportedReasoningEfforts: [{ reasoningEffort: "low" }, { reasoningEffort: "high" }],
      defaultReasoningEffort: "low",
    },
  ]);
  assert.equal(models.length, 1);
  assert.equal(models[0].isDefault, true);
  assert.equal(models[0].modelId, "wire");
  const res = sessionResponse({ sessionId: "codex:a", models, modelId: "wire", reasoningEffort: "high" });
  assert.equal(res.models.currentModelId, "wire");
  assert.equal(res.configOptions[1].currentValue, "high");
  assert.equal(res.models.availableModels[0]._meta.reasoningEfforts[0].default, true);
  assert.equal(res.models.availableModels[0]._meta.reasoningEffort, "low");
});

function turn() {
  const state = new Map();
  const notify = (method, params) => updatesForNotification(method, params, state);
  const start = (item) => notify("item/started", { item });
  const finish = (item) => notify("item/completed", { item });
  return { state, notify, start, finish };
}

test("live assistant delivery uses only the missing suffix of a snapshot and excludes raw reasoning", () => {
  const { notify, start, finish } = turn();
  const message = { id: "m", type: "agentMessage" };
  assert.deepEqual(start({ id: "u", type: "userMessage" }), []);
  assert.equal(start({ ...message, text: "first " })[0].content.text, "first ");
  const delta = notify("item/agentMessage/delta", { itemId: "m", delta: "part" })[0];
  assert.deepEqual(delta, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "part" } });
  assert.equal(finish({ ...message, text: "first part." })[0].content.text, ".");
  assert.deepEqual(finish({ ...message, text: "first part." }), []);
  assert.deepEqual(notify("item/agentMessage/delta", { itemId: "m", delta: "stale" }), []);
  assert.deepEqual(notify("item/reasoning/textDelta", { itemId: "r", delta: "private" }), []);
  const summary = notify("item/reasoning/summaryTextDelta", { itemId: "r", summaryIndex: 0, delta: "Summary" })[0];
  assert.equal(summary.sessionUpdate, "agent_thought_chunk");
  assert.deepEqual(finish({ id: "r", type: "reasoning", content: ["private"], summary: ["Summary"] }), []);
  assert.equal(finish({ ...message, id: "m2", text: "next" })[0].content.text, "\n\nnext");
});

test("commands stream bounded snapshots then finish with stdout and the exit code", () => {
  const { start, notify, finish } = turn();
  const shell = { id: "sh", type: "commandExecution", command: "pwd", cwd: "/tmp" };
  const first = start(shell)[0];
  assert.equal(first.sessionUpdate, "tool_call");
  assert.equal(first.rawInput.command, "pwd");
  const output = (delta) => notify("item/commandExecution/outputDelta", { itemId: "sh", delta })[0].rawOutput.stdout;
  assert.equal(output("a"), "a");
  assert.equal(output("b"), "ab");
  assert.equal(output("c".repeat(50000)).length, 32768);
  assert.equal(first.rawOutput.stdout, "");
  const last = finish({ ...shell, status: "failed", exitCode: 1, aggregatedOutput: "failed" })[0];
  assert.equal(last.sessionUpdate, "tool_call_update");
  assert.equal(last.status, "failed");
  assert.deepEqual(last.rawOutput, { stdout: "failed", exitCode: 1 });
  assert.equal(finish({ ...shell, id: "fallback" })[0].sessionUpdate, "tool_call");
});

test("file updates carry the current patch through approval and completion", () => {
  const { state, notify, start, finish } = turn();
  const edit = { id: "file", type: "fileChange", changes: [] };
  start(edit);
  const changes = [
    { path: "a", diff: "first\nsecond\n", kind: { type: "add" } },
    { path: "b", diff: "--- a/b\n+++ b/b\n@@\n-old\n+new", kind: { type: "update" } },
    { path: "c", diff: "last", kind: { type: "delete" } },
  ];
  const patch = "*** Add File: a\n+first\n+second\n*** Update File: b\n@@\n-old\n+new\n*** Delete File: c\n-last";
  const update = notify("item/fileChange/patchUpdated", { itemId: edit.id, changes })[0];
  assert.equal(update.rawInput.patch, patch);
  const request = permissionRequest("item/fileChange/requestApproval", { itemId: edit.id }, 123, "codex:t", state);
  assert.equal(request.toolCall.rawInput.patch, patch);
  const final = finish({ ...edit, changes, status: "completed" })[0];
  assert.equal(final.rawInput.patch, patch);
  assert.equal(final.locations.length, 3);
});

test("plan steps, MCP progress and content use desktop fields without forwarding MCP metadata", () => {
  const { start, notify, finish } = turn();
  const plan = notify("turn/plan/updated", { plan: [{ step: "Check", status: "inProgress" }] })[0];
  assert.deepEqual(plan.entries, [{ content: "Check", status: "in_progress" }]);
  const tool = { type: "mcpToolCall", id: "mcp", server: "workspace", tool: "find" };
  start(tool);
  const progress = notify("item/mcpToolCall/progress", { itemId: "mcp", message: "Checking" })[0];
  assert.equal(progress.rawOutput, "Checking");
  const result = { content: [{ type: "text", text: "done" }], _meta: { key: "private" } };
  const final = finish({ ...tool, result })[0];
  assert.equal(final.rawOutput, "done");
  assert.doesNotMatch(JSON.stringify(final), /private/);
});

test("historical turns preserve order, transcript boundaries, timestamps, tools and errors", () => {
  const history = historyForThread({
    turns: [
      {
        id: "turn", startedAt: 123, durationMs: 850,
        items: [
          { type: "userMessage", id: "u", content: [{ type: "text", text: "Hi" }] },
          { type: "reasoning", id: "r", summary: ["Summary"], content: ["private"] },
          { type: "hookPrompt", id: "h", fragments: ["private"] },
          { type: "agentMessage", id: "a", text: "Checking", startedAtMs: 123456 },
          { type: "commandExecution", id: "c", command: "pwd", aggregatedOutput: "/tmp", durationMs: 4 },
          { type: "webSearch", id: "s", query: "help" },
          { type: "collabAgentToolCall", id: "sub", tool: "wait" },
          { type: "agentMessage", id: "b", text: "Done" },
        ],
      },
      { id: "turn2", startedAt: 124, items: [], error: { message: "Failed" } },
    ],
  });
  assert.equal(history.length, 3);
  assert.equal(history[0].timestamp, 123000);
  assert.equal(history[1].text, "Checking\n\nDone");
  assert.equal(history[1].durationMs, 850);
  assert.deepEqual(history[1].timeline.map((b) => b.kind), ["thought", "narration", "tools", "subagent", "narration"]);
  assert.equal(history[1].timeline[2].tools[0].rawOutput.stdout, "/tmp");
  assert.equal(history[1].toolCalls.length, 3);
  assert.equal(history[2].error, "Failed");
  assert.doesNotMatch(JSON.stringify(history), /private/);
});

test("approval decisions are one-shot, deny by default, and grant only requested turn permissions", () => {
  for (const method of ["item/commandExecution/requestApproval", "item/fileChange/requestApproval"]) {
    const req = permissionRequest(method, { itemId: "abc", command: "pwd" }, 44, "codex:t");
    assert.equal(req.sessionId, "codex:t");
    assert.equal(req.rpcId, 44);
    assert.equal(req.toolCall.toolCallId, "abc");
    assert.deepEqual(req.options.map((o) => o.optionId), ["accept", "decline"]);
    assert.deepEqual(permissionResult(method, { optionId: "accept" }), { decision: "accept" });
    assert.deepEqual(permissionResult(method, { optionId: "acceptForSession" }), { decision: "decline" });
    assert.deepEqual(permissionResult(method, { cancelled: true, optionId: "accept" }), { decision: "cancel" });
  }
  const method = "item/permissions/requestApproval";
  const params = { permissions: { fileSystem: null, network: { enabled: true }, unknown: true } };
  assert.deepEqual(permissionResult(method, { optionId: "accept" }, params), {
    permissions: { network: { enabled: true } }, scope: "turn",
  });
  assert.deepEqual(permissionResult(method, { cancelled: true }, params), { permissions: {}, scope: "turn" });
  assert.equal(permissionRequest("unknown", {}, 1, "codex:t"), null);
  assert.equal(permissionResult("unknown", {}), null);
});

test("Codex questions preserve choices, isolate answers and keep the notification generic", () => {
  const method = "item/tool/requestUserInput";
  const questions = [
    { id: "color", header: "Palette", question: "Which color?", isOther: true, isSecret: false,
      options: [{ label: "Blue", description: "Use ocean blue" }] },
    { id: "token", header: "Value", question: "Enter a value", isSecret: true, isOther: false, options: null },
  ];
  const params = { itemId: "item", questions };
  const request = permissionRequest(method, params, 33, "codex:t");
  assert.deepEqual(request.questions, questions);
  assert.deepEqual(request.toolCall, { toolCallId: "item", title: "Codex · 等待你的回复" });
  assert.equal(request.rpcId, 33);
  assert.equal(request.sessionId, "codex:t");
  const answers = { color: ["Blue", "user_note: Dark"], token: [" test-value "], stale: ["unrelated"] };
  assert.deepEqual(permissionResult(method, { optionId: "answer", answers }, params), {
    answers: { color: { answers: ["Blue", "user_note: Dark"] }, token: { answers: [" test-value "] } },
  });
  assert.doesNotMatch(JSON.stringify(request), /test-value|unrelated/);
  assert.deepEqual(permissionResult(method, { optionId: "answer", answers, cancelled: true }, params), { answers: {} });
  assert.deepEqual(permissionResult(method, { optionId: "accept", answers }, params), { answers: {} });
  assert.deepEqual(permissionResult(method, {}, params), { answers: {} });
  assert.deepEqual(permissionResult(method, { optionId: "answer", answers: {
    color: [null, 0, {}, "  "], token: "unexpected",
  } }, params), { answers: {} });
  assert.equal(permissionRequest(method, { questions: [] }, 45, "codex:t"), null);
});

test("question ids remain data, and recorded tool outputs never republish answers to the chat", () => {
  const method = "item/tool/requestUserInput";
  const answers = Object.fromEntries([["__proto__", ["custom"]]]);
  const result = permissionResult(method, { optionId: "answer", answers }, { questions: [{ id: "__proto__" }] });
  assert.equal(Object.hasOwn(result.answers, "__proto__"), true);
  assert.deepEqual(result.answers["__proto__"], { answers: ["custom"] });
  const item = { type: "functionCallOutput", id: "q", name: "request_user_input", output: "test-value" };
  assert.deepEqual(turn().finish(item), []);
  assert.deepEqual(historyForThread({ turns: [{ id: "t", items: [item] }] }), []);
});
