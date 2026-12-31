import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createSessionActions, liveSessionUpdates } from "../electron/message-rewind.cjs";
import { ConnectionsService } from "../electron/connections-service.cjs";
import { applyRemoteRewind, beforeMessage, rewindRequest } from "../src/utils/messageRevision.ts";

const input = { sessionId: "test-only", clientId: "local", promptIndex: 1, promptCount: 2, text: "second" };

test("map only user turns to checkpoints, preserve earlier events and ignore delayed local echoes", () => {
  const history = [
    { id: "u1", role: "user", text: "first" },
    { id: "a1", role: "assistant", text: "reply" },
    { id: "model", role: "event", text: "changed model" },
    { id: "u2", role: "user", text: "second" },
    { id: "a2", role: "assistant", text: "second reply" },
  ];
  const request = rewindRequest("chat", history, history[3]);
  assert.equal(request.promptCount, 2);
  assert.equal(request.promptIndex, 1);
  assert.throws(() => rewindRequest("chat", history, history[2]));
  const retained = beforeMessage(history, "u2");
  assert.deepEqual(retained, history.slice(0, 3));
  const replacement = { chat: [...retained, { id: "edited", role: "user", text: "edited" }] };
  assert.equal(applyRemoteRewind(replacement, request), replacement);
  const remote = { ...request, clientId: "phone" };
  const result = applyRemoteRewind({ chat: history, other: history }, remote);
  assert.deepEqual(result.chat, retained);
  assert.equal(result.other, history);
  assert.equal(applyRemoteRewind(result, remote), result);
});

function stub({ prompts = ["first", "second"], execute, ensureLoaded = async () => {} } = {}) {
  const calls = [];
  const events = [];
  const actions = createSessionActions({
    ensureLoaded,
    readHistory: () => prompts.map(text => ({ role: "user", text })),
    publish: event => events.push(event),
    request: async (method, params) => {
      calls.push({ method, params });
      if (method === "_x.ai/rewind/points") {
        const rewind_points = prompts.map((text, prompt_index) => ({
          prompt_index,
          prompt_preview: text.split("\n")[0].slice(0, 60),
        }));
        return { result: { rewind_points } };
      }
      return execute ? execute() : { success: true };
    },
  });
  return { ...actions, calls, events };
}

test("rewind targets the chosen turn, never files, then publishes one event without message content", async () => {
  const service = stub();
  assert.deepEqual(await service.rewindSession({ ...input, mode: "all", force: false }), { ok: true });
  assert.deepEqual(service.calls, [
    { method: "_x.ai/rewind/points", params: { sessionId: input.sessionId } },
    { method: "_x.ai/rewind/execute", params: {
      sessionId: input.sessionId, targetPromptIndex: 1, mode: "conversation_only", force: true,
    } },
  ]);
  assert.deepEqual(service.events, [{
    type: "session_rewound", sessionId: input.sessionId, promptIndex: 1, promptCount: 2, clientId: "local",
  }]);
});

test("rejects invalid indices, stale clients and failed ACP commits without broadcasting", async () => {
  const service = stub({ execute: () => ({ result: { success: false, error: "cannot rewind" } }) });
  for (const stale of [
    { promptIndex: 2 }, { promptIndex: -1 }, { promptIndex: 0.5 }, { promptCount: 3 },
    { clientId: "A".repeat(129) }, { text: "replaced" }, { text: "" }, { sessionId: "../bad" },
  ]) {
    assert.equal((await service.rewindSession({ ...input, ...stale })).ok, false);
  }
  assert.ok(service.calls.every(call => call.method === "_x.ai/rewind/points"));
  assert.deepEqual(await service.rewindSession(input), { ok: false, error: "cannot rewind" });
  assert.deepEqual(service.events, []);
});

test("matches complete prompts and the desktop, side chat, and phone display text", async () => {
  for (const [saved, text] of [
    ["first line\nsecond line", "first line\nsecond line"],
    ["[Plan Mode] instruction\n\nactual\n\n（补充偏好：test）", "actual"],
    ["附加文件参考：\n- /tmp/file.png", "file.png"],
    ["[引用片段 1]\n> text", ""],
    ["引用自当前主聊天的片段：\n> quote\n\nquestion", "question"],
    ["[联网搜索已关闭，请勿发起联网检索]\nhello\n\n[用户从手机端上传了以下附件，请查看并结合回答]\n- a", "hello"],
    ["请查看我上传的附件并帮我处理。\n\n[用户从手机端上传了以下附件，请查看并结合回答]\n- a", "发送了 1 个附件"],
  ]) {
    const service = stub({ prompts: [saved, "second"] });
    assert.equal((await service.rewindSession({ ...input, text, promptIndex: 0 })).ok, true);
  }
});

test("a turn and a rewind cannot overlap in the same session", async () => {
  const pending = Promise.withResolvers();
  const service = stub({ ensureLoaded: () => pending.promise });
  const send = service.trackPrompt(async () => "sent");
  const rewind = service.rewindSession(input);
  await assert.rejects(send(input), /撤回/);
  assert.equal((await service.rewindSession(input)).ok, false);
  assert.equal(await send({ sessionId: "other" }), "sent");
  pending.resolve();
  assert.equal((await rewind).ok, true);
  const slow = Promise.withResolvers();
  const sending = service.trackPrompt(() => slow.promise)(input);
  assert.equal((await service.rewindSession(input)).ok, false);
  slow.resolve();
  await sending;
  assert.equal((await service.rewindSession(input)).ok, true);
});

test("live history and its timestamps follow branch markers, including multi-chunk and adjacent prompts", () => {
  const message = (timestamp, text, index, role = "user") => JSON.stringify({
    timestamp, method: "session/update",
    params: { update: { sessionUpdate: role + "_message_chunk", content: { text }, _meta: { promptIndex: index } } },
  });
  const rewind = target_prompt_index => JSON.stringify({
    method: "_x.ai/session/update", params: { update: { sessionUpdate: "rewind_marker", target_prompt_index } },
  });
  const lines = [
    message(1, "legacy"), message(2, " prompt"), message(3, "rewind_marker", null, "agent"),
    message(4, "second", 1), message(5, " prompt", 1), message(6, "phantom"),
    message(7, "branch", 2), message(8, "obsolete", null, "agent"), rewind(2),
    message(9, "next", 2), message(10, "discard", 3), rewind(3), rewind(98), "{partial",
  ];
  const read = () => [...liveSessionUpdates(lines.join("\n"))];
  assert.deepEqual(read().map(x => x.timestamp), [1, 2, 3, 4, 5, 6, 9]);
  assert.deepEqual(read().filter(x => x.startsPrompt).map(x => x.timestamp), [1, 4, 9]);
  lines.push(rewind(0));
  assert.deepEqual(read(), []);
});

test("the phone endpoint requires an authenticated device with chat permission", async () => {
  const service = new ConnectionsService();
  const controller = stub();
  service.setRuntimeHandlers({ rewindSession: controller.rewindSession });
  service.touchDevice = () => {};
  async function post(device) {
    service.authenticateRequest = () => device;
    const req = Object.assign(Readable.from([JSON.stringify(input)]), {
      method: "POST", url: "/api/rewind", headers: {},
    });
    const res = { setHeader() {}, writeHead(code) { this.code = code; }, end(body) { this.body = JSON.parse(body); } };
    await service.handleHttpRequest(req, res);
    return res;
  }
  assert.equal((await post(null)).code, 401);
  assert.equal((await post({ permissions: { canChat: false } })).code, 403);
  assert.equal((await post({})).code, 403);
  assert.equal(controller.calls.length, 0);
  assert.deepEqual((await post({ permissions: { canChat: true } })).body, { ok: true });
  assert.equal(controller.events.length, 1);
});
