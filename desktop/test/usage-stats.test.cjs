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

test("switching ranges reuses stable files and observes append, replacement, deletion and creation", t => {
  const {log,read} = setup(t);
  const a=log([turn("a")]);
  const b=log([turn("b")],"b");
  const reader=t.mock.method(fs,"readFileSync");
  assert.equal(read("all").totals.turns,2);
  assert.equal(read("7d").totals.turns,2);
  assert.equal(reader.mock.calls.filter(c=>c.arguments[0]===a).length,1);
  fs.appendFileSync(a,"\n"+JSON.stringify(turn("c")));
  assert.equal(read("all").totals.turns,3);
  assert.equal(reader.mock.calls.filter(c=>c.arguments[0]===b).length,1);
  log([turn("old",Date.now()-8*86400000)]);
  assert.equal(read("7d").totals.turns,1);
  assert.equal(read("all").totals.turns,2);
  fs.unlinkSync(b);
  assert.equal(read("all").totals.turns,1);
  log([turn("new")],"b");
  assert.equal(read("7d").totals.turns,1);
});

test("a rolling window expires even when no log changes", t => {
  const {log,read} = setup(t);
  const now = Date.now();
  const clock = t.mock.method(Date,"now",()=>now);
  log([turn("edge",now-7*86400000)]);
  assert.equal(read("7d").totals.turns,1);
  clock.mock.mockImplementation(()=>now+1);
  assert.equal(read("7d").totals.turns,0);
  assert.equal(read("all").totals.turns,1);
});

test("the total tool error count is independent of the display cap and turn failures", t => {
  const {log,read} = setup(t);
  log([...Array.from({length:73},()=>({sessionUpdate:"tool_call_update",status:"failed",title:"tool"})),
    {sessionUpdate:"turn_completed",error:"provider",usage:{inputTokens:1}}]);
  const stats=read("all");
  assert.equal(stats.totals.toolErrors,73);
  assert.equal(stats.errorEvents.length,50);
  assert.equal(stats.totals.errors,1);
});

test("coalesced background scans use the current profile and pick up new writes", async t => {
  const {log} = setup(t);
  const service = require("../electron/usage-worker.cjs");
  t.after(() => service.shutdown());
  const a = log([turn("a")]);
  const first = service.scan("all");
  assert.equal(service.scan("all"), first);
  const second = service.scan("7d");
  const [all,week] = await Promise.all([first,second]);
  assert.equal(all.totals.turns,1);
  assert.equal(week.range,"7d");
  assert.equal(week.totals.turns,1);
  fs.appendFileSync(a,"\n"+JSON.stringify(turn("next")));
  assert.equal((await service.scan("all")).totals.turns,2);
  await service.shutdown();
  assert.equal((await service.scan("all")).totals.turns,2);
});

test("today changes at local midnight and missing update files never count", t => {
  const {log,read} = setup(t);
  const now = new Date(2026, 3, 12, 23, 59, 59, 999).getTime();
  const clock = t.mock.method(Date,"now",()=>now);
  log([turn("today",now)]);
  const empty = log([], "missing");
  fs.unlinkSync(empty);
  assert.equal(read("1d").scannedFiles,1);
  assert.equal(read("1d").totals.turns,1);
  clock.mock.mockImplementation(()=>now+1);
  assert.equal(read("1d").totals.turns,0);
});
