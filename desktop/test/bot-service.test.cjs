const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "stark-team-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  t.mock.method(os, "homedir", () => home);
  const file = require.resolve("../electron/bot-service.cjs");
  delete require.cache[file];
  const service = require(file);
  assert.equal(service.BOTS_DIR, path.join(home, ".stark", "bots"));
  fs.mkdirSync(service.BOTS_DIR, { recursive: true });
  return { service, teamFile: path.join(service.BOTS_DIR, "team.json"), home };
}

test("team and transient worker session IDs stay out of the workspace after restart and part changes", (t) => {
  const { service, home } = fixture(t);
  const team = service.readTeam(home);
  team.bots[0].acpSessionId = "chief-dm";
  team.groups.push({ id: "g", memberIds: ["chief"], sessionByBot: { chief: "chief-group" } });
  service.writeTeam(team);
  service.rememberBotSession("temporary-worker");
  service.rememberBotSession("temporary-worker");
  service.rememberBotSession("dsbot:isolated");
  service.saveBot({ id: "chief", acpSessionId: null, partNumber: 2 }, home);
  service.deleteGroup("g", home);
  delete require.cache[require.resolve("../electron/bot-service.cjs")];
  const restored = require("../electron/bot-service.cjs");
  assert.deepEqual([...restored.botSessionIds()].sort(), ["chief-dm", "chief-group", "temporary-worker"]);
});

test("switching the bot provider resets its own sessions while keeping history and other members intact", t => {
  const { service, home } = fixture(t);
  const { bot } = service.saveBot({ name: "文案高手", instructions: "writer", modelId: "gateway/model" }, home);
  service.saveBot({ id: bot.id, acpSessionId: "stale-dm" }, home);
  const { group } = service.saveGroup({ name: "Market", memberIds: ["chief", bot.id] }, home);
  service.saveGroup({ id: group.id, sessionByBot: { chief: "kept", [bot.id]: "stale-group" } }, home);
  service.appendChatMessage("bot", bot.id, { role: "user", text: "old" });
  const switched = service.saveBot({ id: bot.id, modelId: "deepseek-flash" }, home);
  assert.equal(switched.bot.acpSessionId, null);
  assert.equal(switched.bot.instructions, "writer");
  assert.deepEqual(switched.team.groups[0].sessionByBot, { chief: "kept" });
  assert.equal(service.readChatLedger("bot", bot.id)[0].text, "old");
  assert.equal(switched.bot.partNumber, 2);
  assert.equal(service.readChatLedger("bot", bot.id).at(-1).partNumber, 2);
  service.saveBot({ id: bot.id, acpSessionId: "dsbot:new" }, home);
  const same = service.saveBot({ id: bot.id, modelId: "deepseek-flash" }, home);
  assert.equal(same.bot.acpSessionId, "dsbot:new");
  assert.equal(same.bot.partNumber, 2);
  const back = service.saveBot({ id: bot.id, modelId: "" }, home);
  assert.equal(back.bot.acpSessionId, null);
});

test("changing approval mode drops only that member's cached sessions and preserves messages", t => {
  const { service, home } = fixture(t);
  const id = "deepseek-bot";
  service.saveBot({ id, approvalMode: "auto" }, home);
  service.saveBot({ id, acpSessionId: "dsbot:dm" }, home);
  const { group } = service.saveGroup({ name: "Market", memberIds: ["chief", id] }, home);
  const sessions = { chief: "kept", [id]: "dsbot:group" };
  service.saveGroup({ id: group.id, sessionByBot: sessions }, home);
  service.appendChatMessage("bot", id, { role: "user", text: "old" });
  const same = service.saveBot({ id, approvalMode: "auto" }, home);
  assert.equal(same.bot.acpSessionId, "dsbot:dm");
  assert.deepEqual(same.team.groups[0].sessionByBot, sessions);
  const switched = service.saveBot({ id, approvalMode: "ask" }, home);
  assert.equal(switched.bot.acpSessionId, null);
  assert.deepEqual(switched.team.groups[0].sessionByBot, { chief: "kept" });
  assert.equal(switched.bot.partNumber, same.bot.partNumber);
  assert.equal(service.readChatLedger("bot", id).at(-1).text, "old");
});

test("new teams get a separate DeepSeek Bot, edits and explicit deletion survive reload", (t) => {
  const { service, home } = fixture(t);
  const first = service.readTeam(home);
  assert.equal(first.version, 2);
  assert.deepEqual(first.bots.map((bot) => bot.id), ["chief", "deepseek-bot"]);
  const bot = first.bots[1];
  assert.equal(bot.name, "DeepSeek Bot");
  assert.equal(bot.modelId, "deepseek-flash");
  assert.equal(bot.approvalMode, "ask");
  assert.equal(bot.isMain, false);
  assert.equal(bot.cwd, home);
  service.saveBot({ id: bot.id, name: "研究助手", acpSessionId: "kept" });
  assert.equal(service.readTeam().bots[1].name, "研究助手");
  assert.equal(service.readTeam().bots[1].acpSessionId, "kept");
  service.deleteBot(bot.id);
  assert.deepEqual(service.readTeam().bots.map((b) => b.id), ["chief"]);
});

test("v1 migration preserves custom profiles and existing groups without adding members", (t) => {
  const { service, teamFile } = fixture(t);
  const original = {
    version: 1,
    bots: [
      { id: "chief", name: "主管", isMain: true, role: "主管", acpSessionId: "original" },
      { id: "my-bot", name: "同事", instructions: "保留", partNumber: 5 },
    ],
    groups: [{ id: "office", name: "群聊", memberIds: ["my-bot"], adminBotId: "my-bot", sessionByBot: { "my-bot": "s" } }],
    custom: "keep",
  };
  fs.writeFileSync(teamFile, JSON.stringify(original));
  const migrated = service.readTeam();
  assert.deepEqual(migrated.bots.slice(0, 2), original.bots);
  assert.equal(migrated.bots[2].id, "deepseek-bot");
  assert.deepEqual(migrated.groups, original.groups);
  assert.equal(migrated.custom, "keep");
  assert.deepEqual(service.readTeam(), migrated);
  // A profile that already has the stable ID must keep its name and history.
  migrated.bots[2].name = "自定义助手";
  fs.writeFileSync(teamFile, JSON.stringify({ ...migrated, version: 1 }));
  assert.deepEqual(service.readTeam(), migrated);
});

test("malformed team files are never reset or overwritten", (t) => {
  const { service, teamFile } = fixture(t);
  for (const broken of ["{", "null", "{}", '{"bots":[]}', '{"bots":[null]}',
    '{"bots":[{"id":"chief","name":"Chief"}],"groups":"bad"}']) {
    fs.writeFileSync(teamFile, broken);
    assert.throws(() => service.readTeam(), /team\.json/);
    assert.throws(() => service.saveBot({ name: "new" }), /team\.json/);
    assert.equal(fs.readFileSync(teamFile, "utf8"), broken);
  }
});

test("group session, todo and goal updates preserve roster, admin and per-member sessions", (t) => {
  const { service } = fixture(t);
  const memberIds = ["chief", "deepseek-bot"];
  const { group: { id } } = service.saveGroup({ name: "讨论", memberIds, adminBotId: "deepseek-bot" });
  const sessions = { chief: "s1", "deepseek-bot": "s2" };
  service.saveGroup({ id, sessionByBot: { chief: "s1" } });
  service.saveGroup({ id, sessionByBot: sessions });
  service.saveGroup({ id, todos: [{ id: "todo", text: "检查", done: false }] });
  const { group } = service.saveGroup({ id, goal: { title: "目标", active: true } });
  assert.deepEqual(group.memberIds, memberIds);
  assert.equal(group.adminBotId, "deepseek-bot");
  assert.deepEqual(group.sessionByBot, sessions);
  assert.equal(group.todos.length, 1);
  const reset = service.saveGroup({ id, sessionByBot: {}, partNumber: 2 }).group;
  assert.deepEqual(reset.sessionByBot, {});
  assert.deepEqual(reset.memberIds, memberIds);
  service.saveGroup({ id, sessionByBot: sessions });
  const removed = service.saveGroup({ id, memberIds: ["chief"] }).group;
  assert.equal(removed.adminBotId, "chief");
  assert.deepEqual(removed.memberIds, ["chief"]);
  assert.deepEqual(removed.sessionByBot, { chief: "s1" });
});

test("making a DeepSeek group admin private or deleting it drops its group session", (t) => {
  const { service } = fixture(t);
  const id = "deepseek-bot";
  const memberIds = ["chief", id];
  const { group } = service.saveGroup({ name: "协作", memberIds, adminBotId: id });
  for (const remove of [() => service.saveBot({ id, isPrivate: true }), () => service.deleteBot(id)]) {
    service.saveBot({ id, isPrivate: false });
    service.saveGroup({ id: group.id, memberIds, adminBotId: id, sessionByBot: { [id]: "s2" } });
    const updated = remove().team.groups[0];
    assert.deepEqual(updated.memberIds, ["chief"]);
    assert.equal(updated.adminBotId, "chief");
    assert.deepEqual(updated.sessionByBot, {});
  }
});

test("ledger reads preserve valid JSONL records, order and slice limits across malformed lines", t => {
  const { service } = fixture(t);
  assert.deepEqual(service.readChatLedger("group", "room"), []);
  const file = path.join(service.BOTS_DIR, "chats", "group-room.jsonl");
  const records = [
    { role: "part-divider", partNumber: 3 }, { role: "user", text: "准备报告\n要点" },
    { role: "bot", text: "完成", delegation: [{ status: "done", result: "🔎" }], staffedBotId: "reviewer" },
  ];
  const input = ["", JSON.stringify(records[0]), "{bad", JSON.stringify(records[1]), " \t", "oops",
    JSON.stringify(records[2]), '{"text":'].join("\r\n");
  fs.writeFileSync(file, input);
  for (const limit of [1, 2, 5, 0, -1, 2.5]) {
    assert.deepEqual(service.readChatLedger("group", "room", limit), records.slice(-limit));
  }
  assert.equal(fs.readFileSync(file, "utf8"), input);
  fs.writeFileSync(file, "");
  assert.deepEqual(service.readChatLedger("group", "room"), []);
});

test("a long UTF-8 message spanning multiple reads and a final line without LF stay intact", t => {
  const { service } = fixture(t);
  const first = service.appendChatMessage("bot", "chief", { text: "first" });
  const file = path.join(service.BOTS_DIR, "chats", "bot-chief.jsonl");
  const long = { text: "中文🧩".repeat(40000) };
  const last = { text: "最后一条" };
  fs.appendFileSync(file, JSON.stringify(long) + "\n" + JSON.stringify(last));
  assert.deepEqual(service.readChatLedger("bot", "chief", 2), [long, last]);
  assert.deepEqual(service.readChatLedger("bot", "chief").map(m => m.id), [first.id, undefined, undefined]);
});

test("recent ledger requests only read and parse a small tail of a large conversation", t => {
  const { service } = fixture(t);
  service.readChatLedger("bot", "chief");
  const file = path.join(service.BOTS_DIR, "chats", "bot-chief.jsonl");
  const rows = Array.from({ length: 5000 }, (_, id) => ({ id, text: "测试".repeat(64) }));
  fs.writeFileSync(file, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
  const fullSize = fs.statSync(file).size;
  const read = fs.readSync;
  let bytes = 0;
  t.mock.method(fs, "readSync", (...args) => {
    const n = read(...args);
    bytes += n;
    return n;
  });
  const parse = t.mock.method(JSON, "parse");
  for (const limit of [15, 250]) {
    bytes = 0;
    parse.mock.resetCalls();
    const result = limit === 250 ? service.readChatLedger("bot", "chief") : service.readChatLedger("bot", "chief", limit);
    assert.deepEqual(result, rows.slice(-limit));
    assert.equal(parse.mock.callCount(), limit);
    assert.ok(bytes > 0 && bytes < fullSize / 4, "expected a bounded tail read");
  }
});
