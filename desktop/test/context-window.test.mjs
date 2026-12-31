import test from "node:test";
import assert from "node:assert/strict";
import { readContextWindow } from "../src/utils/contextWindow.ts";

const model = { modelId: "gateway/gpt-6.3-astra", providerId: "gateway", contextWindow: 512000 };
const read = info => readContextWindow(info, "s", model);

test("session/info uses the active context, independent of cumulative session charges", () => {
  const measured = read({
    sessionId: "s", model: "gpt-6.3-astra", context: { used: 136000, total: 512000 },
    usage: { inputTokens: 600000, outputTokens: 5000 },
  });
  assert.deepEqual(measured, { used: 136000, total: 512000 });
  assert.equal(Math.round(measured.used / measured.total * 100), 27);
  assert.deepEqual(read({ usage: { inputTokens: 130000, outputTokens: 6000 } }), { used: null, total: 512000 });
});

test("effective session limits win even after compaction; accept legacy snapshots", () => {
  assert.deepEqual(read({ context: { used: 0, total: 200000 } }), { used: 0, total: 200000 });
  assert.deepEqual(read({ data: { context: { currentTokens: 420, maxTokens: 88000 } } }), { used: 420, total: 88000 });
  assert.deepEqual(read({ result: { context: { usedTokens: "580", contextWindow: "4096" } } }), { used: 580, total: 4096 });
});

test("old sessions, other gateways and stale models cannot supply current occupancy or capacity", () => {
  for (const mismatch of [{ sessionId: "other" }, { model:"gateway/other" }, { model:"other/gpt-6.3-astra" }]) {
    assert.deepEqual(read({ ...mismatch, context:{used: 150, total: 128000} }), { used: null, total: 512000 });
  }
});

test("invalid counts never become occupancy; use only the selected model's fallback", () => {
  assert.deepEqual(read({ context: { used: -1, total: 0 } }), { used: null, total: 512000 });
  assert.deepEqual(read({ context: { used: null, total: "n/a" } }), { used: null, total: 512000 });
  assert.deepEqual(readContextWindow(null, "s", { ...model, contextWindow: null }), { used: null, total: 200000 });
  assert.deepEqual(readContextWindow({}, "s", { modelId: "native", providerId: "builtin-xai" }), { used: null, total: 256000 });
});
