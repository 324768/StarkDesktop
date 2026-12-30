const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stark-stats-"));
  t.after(() => fs.rmSync(root, {recursive:true,force:true,maxRetries:3}));
  t.mock.method(os, "homedir", () => root);
  const file = require.resolve("../electron/usage-quota-service.cjs");
  delete require.cache[file];
  const {collectUsageStatistics: read} = require(file);
  function log(entries, name = "a", type = "sessions") {
    const file = path.join(root, ".grok", type, encodeURIComponent("D:\\工作目录\\日常项目"), name, "updates.jsonl");
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, entries.map(e => typeof e === "string" ? e : JSON.stringify(e)).join("\r\n"));
    return file;
  }
  return {root,log,read};
}
const config = {params:{update:{sessionUpdate:"config_option_update",configOptions:[{id:"model",currentValue:"模型甲"}]}}};
function turn(id, timestamp = Date.now()) {
  return {timestamp,update:{sessionUpdate:"turn_completed",promptId:id,
    usage:{inputTokens:100,outputTokens:25,cachedReadTokens:30,modelCalls:2}}};
}

test("usage range filters, model changes, malformed data, errors, duplicate turns and multi-model counts", t => {
  const {log,read} = setup(t);
  const now = Date.now();
  const old = now - 8*86400000;
  log([config, "bad:turn_completed", "", turn("old", old),
    {sessionUpdate:"agent_message_chunk",content:"😃".repeat(32000)+"turn_completed tool_call_update"},
    {sessionUpdate:"tool_call_update",status:"failed",rawOutput:{stderr:"断开"},timestamp:now},
    turn("a"),turn("a"),{sessionUpdate:"turn_completed",timestamp:new Date(now).toISOString(),error:"忙",
      modelUsage:{M:{promptTokens:20,completionTokens:4},N:{inputTokens:20,outputTokens:2}}},
    turn(undefined),turn(undefined)]);
  log([turn("b")],"b","archived_sessions");
  const a=read("7d");
  assert.equal(a.scannedFiles,2);
  assert.equal(a.totals.turns,6);
  assert.equal(a.totals.totalTokens,546);
  assert.equal(a.byModel.find(m=>m.model==="模型甲").requests,3);
  assert.deepEqual(a.errorEvents.map(e=>e.message).sort(),["忙","断开"].sort());
  assert.equal(read("all").totals.totalTokens,671);
  assert.equal(read("30d").totals.turns,7);
});

test("an update file without a trailing LF and a host usage file both contribute", t => {
  const {log,read,root} = setup(t);
  log([config,turn("a")]);
  const file=path.join(root,".grok","agent-host","sessions","b","usage.json");
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify({turns:[{turnId:"b",model:"M",inputTokens:10,outputTokens:20}]}));
  assert.equal(read("all").totals.totalTokens,155);
});
