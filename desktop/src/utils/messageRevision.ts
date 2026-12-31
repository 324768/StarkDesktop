import type { ChatMessage, ConversationRewind } from "../types";

// An HTTP reply and its SSE echo can arrive in either order, even after an
// edited replacement has already been added at the same prompt index.
const clientId = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");

export function rewindRequest(sessionId: string, messages: ChatMessage[], message: ChatMessage) {
  const turns = messages.filter((item) => item.role === "user");
  const promptIndex = turns.findIndex((item) => item.id === message.id);
  if (!sessionId || promptIndex < 0) throw new Error("消息已更新，请重新打开对话后重试。");
  return { sessionId, promptIndex, promptCount: turns.length, text: turns[promptIndex].text, clientId };
}

export function beforeMessage(messages: ChatMessage[], messageId: string): ChatMessage[] {
  const index = messages.findIndex((item) => item.id === messageId && item.role === "user");
  return index < 0 ? messages : messages.slice(0, index);
}

export function applyRemoteRewind(
  sessions: Record<string, ChatMessage[]>,
  event: ConversationRewind
) {
  const messages = sessions[event.sessionId];
  if (!messages || event.clientId === clientId) return sessions;
  const turns = messages.filter((item) => item.role === "user");
  const target = turns[event.promptIndex];
  if (!target || turns.length !== event.promptCount) return sessions;
  return { ...sessions, [event.sessionId]: beforeMessage(messages, target.id) };
}
