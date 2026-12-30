// Fixed usage workload. Run on the same machine for each revision. No user logs.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "stark-usage-bench-"));
const realHome = os.homedir;
const ranges = ["30d", "7d", "1d", "all", "30d"];
const median = values => values.slice().sort((a, b) => a - b)[values.length >> 1];
try {
  os.homedir = () => home;
  const { collectUsageStatistics } = require("../electron/usage-quota-service.cjs");
  const now = Date.now();
  const models = ["deepseek-flash", "local-model", "test-writer"];
  let bytes = 0;
  const expected = new Map();
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  for (const range of new Set(ranges)) expected.set(range, { turns: 0, tokens: 0 });
  for (let session = 0; session < 60; session++) {
    const dir = path.join(home, ".grok", session % 6 ? "sessions" : "archived_sessions",
      "project-" + session % 5, "chat-" + session);
    fs.mkdirSync(dir, {recursive:true});
    const lines = [];
    const write = (timestamp, update) => lines.push(JSON.stringify({timestamp, params:{update}}));
    for (let turn = 0; turn < 100; turn++) {
      const timestamp = now - session * 86400000 - turn * 12000;
      const model = models[(session + turn) % models.length];
      const inputTokens = 500 + turn * 17;
      const outputTokens = 180;
      if (turn % 10 === 0) write(timestamp, { sessionUpdate: "config_option_update", configOptions: [{id:"model",currentValue:model}] });
      write(timestamp, {sessionUpdate:"user_message_chunk",content:{type:"text",text:"帮我分析这份按项目整理的销售趋势。"}});
      for (let k = 0; k < 24; k++) write(timestamp, {
        sessionUpdate:k < 6 ? "agent_thought_chunk" : "agent_message_chunk",
        content:{type:"text",text:"回复片段与示例内容 " + k + " / " + turn},
      });
      if (turn % 20 === 0) write(timestamp, {sessionUpdate:"tool_call_update", status:"failed", title:"sample-tool"});
      write(timestamp, {sessionUpdate:"turn_completed",promptId:session+"-"+turn,model,
        usage:{inputTokens,outputTokens,cachedReadTokens:120,reasoningTokens:35}});
      for (const [range, total] of expected) {
        const cutoff = range === "all" ? 0 : range === "1d" ? midnight : now - Number.parseInt(range) * 86400000;
        if (timestamp >= cutoff) {total.turns++; total.tokens += inputTokens + outputTokens;}
      }
    }
    const text = lines.join("\n") + "\n";
    fs.writeFileSync(path.join(dir, "updates.jsonl"), text);
    bytes += Buffer.byteLength(text);
  }
  const totals = [], byRange = ranges.map(() => []);
  const realNow = Date.now;
  Date.now = () => now; // Keep events at exact day boundaries reproducible within a run.
  let cold;
  for (let pass = -2; pass < 9; pass++) {
    const started = performance.now();
    for (const [index, range] of ranges.entries()) {
      const begin = performance.now();
      const result = collectUsageStatistics(range);
      const duration = performance.now() - begin;
      if (pass >= 0) byRange[index].push(duration);
      if (cold === undefined) cold = duration;
      assert.equal(result.range, range);
      assert.equal(result.scannedFiles, 60);
      assert.equal(result.totals.turns, expected.get(range).turns);
      assert.equal(result.totals.totalTokens, expected.get(range).tokens);
      assert.equal(result.byModel.reduce((sum, m) => sum + m.totalTokens, 0), result.totals.totalTokens);
      assert.equal(result.recentTurns.length, Math.min(60, result.totals.turns));
    }
    if (pass >= 0) totals.push(performance.now() - started);
  }
  Date.now = realNow;
  console.log(JSON.stringify({bytes,ranges,coldMs:cold,medianMs:median(totals),rangeMedians:byRange.map(median),samples:totals}));
} finally {
  os.homedir = realHome;
  if (path.dirname(home) === os.tmpdir() && path.basename(home).startsWith("stark-usage-bench-"))
    fs.rmSync(home, {recursive:true, force:true, maxRetries:3});
}
