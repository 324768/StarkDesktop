const path = require("node:path");

// updates.jsonl is append-only. Match the shell's filter_rewind_by: an older
// unmarked transcript counts contiguous user chunks, newer ones mark each turn.
function* liveSessionUpdates(jsonl) {
  const buffered = jsonl.includes('"rewind_marker"') ? [] : null;
  const starts = [];
  let seenIndex = false;
  let inUser = false;
  let previousIndex;
  for (const line of jsonl.split("\n")) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      inUser = false;
      continue;
    }
    const update = event?.params?.update;
    const kind = update?.sessionUpdate;
    if (event?.method !== "session/update" || !kind) {
      inUser = false;
      if (event?.method === "_x.ai/session/update" && kind === "rewind_marker") {
        const index = update.target_prompt_index;
        if (Number.isSafeInteger(index) && index >= 0 && index < starts.length) {
          buffered.length = starts[index];
          starts.length = index;
        }
      }
      continue;
    }
    const user = kind === "user_message_chunk" && !update._meta?.hostTurn;
    const index = update._meta?.promptIndex;
    const marked = Number.isSafeInteger(index) && index >= 0;
    if (user && marked) seenIndex = true;
    if (user && (!seenIndex || marked) && (!inUser || (seenIndex && index !== previousIndex))) {
      event.startsPrompt = true;
      if (buffered) starts.push(buffered.length);
    }
    inUser = user;
    previousIndex = index;
    if (buffered) buffered.push(event);
    else yield event;
  }
  if (buffered) yield* buffered;
}

const normalize = (s) => s.replace(/\r\n/g, "\n").trim();

function matchesDisplayedText(prompt, displayed) {
  const saved = normalize(prompt);
  if (saved === displayed) return true;
  // The UI shows only the user's text. ACP also sees instructions, references
  // and attachments added by the desktop, side chat or phone.
  const hasReferences = /^(?:\[引用片段 \d+\]|引用自当前主聊天的片段：|附加文件(?:参考)?：)/m.test(saved);
  if (!displayed || displayed === "请解释一下上面这段引用内容") return hasReferences;
  if (/^发送了 \d+ 个附件$/.test(displayed) && saved.includes("[用户从手机端上传了以下附件")) return true;
  const attachmentList = saved.match(/^附加文件(?:参考)?：\n((?:- [^\n]+(?:\n|$))+)/m);
  if (attachmentList && attachmentList[1].trim().split("\n").map(s => path.basename(s.slice(2))).join(", ") === displayed) {
    return true;
  }
  const wrapped = hasReferences || /^\[(?:GSD |Plan Mode|Goal Mode|联网搜索|用户从手机端上传)/m.test(saved)
    || /^（(?:补充偏好|恢复默认)：/m.test(saved);
  return wrapped && ("\n" + saved + "\n").includes("\n" + displayed + "\n");
}

function createSessionActions({ ensureLoaded, request, readHistory, publish }) {
  const rewinding = new Set();
  const sending = new Map();

  function trackPrompt(send) {
    return async (opts = {}) => {
      const sid = opts.sessionId;
      if (rewinding.has(sid)) throw new Error("正在撤回消息，请稍后再发送。");
      sending.set(sid, (sending.get(sid) || 0) + 1);
      try {
        return await send(opts);
      } finally {
        const count = sending.get(sid) - 1;
        if (count) sending.set(sid, count);
        else sending.delete(sid);
      }
    };
  }

  async function rewindSession(opts) {
    const { sessionId, promptIndex, promptCount, text, clientId } = opts || {};
    if (typeof sessionId !== "string" || !sessionId.trim() || /[/\\\0]/.test(sessionId) ||
        sessionId === "." || sessionId === ".." || typeof text !== "string" ||
        !Number.isSafeInteger(promptIndex) || !Number.isSafeInteger(promptCount) ||
        promptIndex < 0 || promptIndex >= promptCount ||
        (clientId !== undefined && (typeof clientId !== "string" || clientId.length > 128))) {
      return { ok: false, error: "撤回请求无效。" };
    }
    if (sending.has(sessionId) || rewinding.has(sessionId)) {
      return { ok: false, error: "这段对话仍在处理中，请等待完成或停止后重试。" };
    }
    rewinding.add(sessionId);
    try {
      await ensureLoaded(sessionId);
      const reply = await request("_x.ai/rewind/points", { sessionId });
      const points = (reply?.result ?? reply)?.rewind_points;
      const stale = { ok: false, error: "对话记录已变化，请重新打开对话后重试。" };
      if (!Array.isArray(points) || points.length !== promptCount ||
          !points.every((point, i) => point?.prompt_index === i)) return stale;

      const displayed = normalize(text);
      const preview = points[promptIndex].prompt_preview;
      if (!displayed || displayed !== preview || displayed.endsWith("...")) {
        // ACP previews only the first line (up to 60 characters). Verify longer
        // or decorated messages against the live transcript before truncating.
        const users = readHistory(sessionId).filter(m => m.role === "user");
        if (users.length !== promptCount || !matchesDisplayedText(users[promptIndex].text, displayed)) return stale;
      }

      // In the shell force=false is a read-only preview, and omitting mode would
      // also restore files. Never forward either option from a client.
      const response = await request("_x.ai/rewind/execute", {
        sessionId, targetPromptIndex: promptIndex, mode: "conversation_only", force: true,
      });
      const result = response?.result ?? response;
      if (result?.success !== true) {
        return { ok: false, error: result?.error || "未能撤回消息，请重试。" };
      }
      publish({ type: "session_rewound", sessionId, promptIndex, promptCount, clientId });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || "未能撤回消息，请重试。" };
    } finally {
      rewinding.delete(sessionId);
    }
  }

  return { trackPrompt, rewindSession, busy: () => sending.size > 0 || rewinding.size > 0 };
}

module.exports = { liveSessionUpdates, createSessionActions };
