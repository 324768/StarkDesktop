const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ChiefService } = require("../electron/chief-service.cjs");

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stark-assignment-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  t.mock.method(os, "homedir", () => root);
  const file = require.resolve("../electron/bot-service.cjs");
  delete require.cache[file];
  const db = require(file);
  assert.ok(db.BOTS_DIR.startsWith(root));
  db.saveBot({ id: "chief", modelId: "deepseek-flash", approvalMode: "full" }, root);
  const turns = [], plans = [];
  const service = new ChiefService({
    root, db, broadcast: () => {},
    plan: async opts => { plans.push(opts); return { assignments: [] }; },
    turn: async opts => { turns.push(opts); return opts.onSession ? "Chief combined" : "Evidence"; },
  });
  const run = async (text, id = "chief") => {
    const scope = id === "chief" ? "bot" : "group";
    db.appendChatMessage(scope, id, { role: "user", text });
    return (await service.run({ scope, id, text, defaultModelId: "wrong-gateway" })).message;
  };
  return { db, turns, plans, run, roster: () => db.readTeam(root).bots };
}

test("a request for a writer works even with only Chief, creates once and routes the follow-up", async t => {
  const f = fixture(t);
  f.db.deleteBot("deepseek-bot");
  for (const request of ["帮我招募一个写文案高手", "帮我分配一个文案高手"]) {
    const reply = await f.run(request);
    assert.equal(reply.error, undefined);
    assert.match(reply.text, /文案高手/);
    assert.equal(f.roster().length, 2);
    assert.equal(f.turns.length, 0);
  }
  const writer = f.roster()[1];
  assert.equal(writer.modelId, "deepseek-flash");
  assert.equal(writer.approvalMode, "ask");
  const reply = await f.run("让他给咖啡写三条标题");
  assert.deepEqual(reply.delegation.map(i => i.botId), [writer.id]);
  assert.equal(f.plans.length, 0);
  assert.equal(f.turns.length, 2);
  assert.match(f.turns[0].text, /给咖啡写三条标题/);
  assert.match(f.turns[1].text, /Evidence/);
  assert.equal(reply.text, "Chief combined");
});

test("reuse the actual copywriter rather than the generalist without overwriting their profile", async t => {
  const f = fixture(t);
  const { bot } = f.db.saveBot({ name: "文案高手", role: "营销文案策划与撰写", modelId: "deepseek-flash", instructions: "Only true claims" });
  const reply = await f.run("帮我招募一个写文案高手，给咖啡写三条标题");
  assert.equal(f.roster().length, 3);
  assert.deepEqual(reply.delegation.map(i => i.botId), [bot.id]);
  assert.equal(f.turns[0].modelId, "deepseek-flash");
  assert.equal(f.turns[0].botName, "文案高手");
  assert.equal(f.turns[1].botName, "Chief");
  assert.match(f.turns[0].rules, /Only true claims/);
  assert.equal(f.turns[1].modelId, "deepseek-flash");
  assert.equal(f.plans.length, 0);
});

test("group staffing never uses private roles and does not change unrelated members or sessions", async t => {
  const f = fixture(t);
  const hidden = f.db.saveBot({ name: "设计师", isPrivate: true, instructions: "never-disclose" }).bot;
  const g = f.db.saveGroup({ name: "设计", memberIds: ["chief"], cwd: "/group" }).group;
  f.db.saveGroup({ id: g.id, sessionByBot: { chief: "dsbot:chief" } });
  const reply = await f.run("招一个设计师，做三版草图", g.id);
  const member = f.roster().find(b => b.id === reply.delegation[0]?.botId);
  assert.ok(member && member.id !== hidden.id);
  assert.equal(member.cwd, "/group");
  const saved = f.db.readTeam().groups[0];
  assert.deepEqual(saved.memberIds, ["chief", member.id]);
  assert.equal(saved.sessionByBot.chief, "dsbot:chief");
  assert.doesNotMatch(JSON.stringify(f.turns), /never-disclose/);
});

test("an inline task goes directly to a copywriter, real hiring requests never modify the roster", async t => {
  const f = fixture(t);
  await f.run("招聘一个文案高手，月薪9000");
  await f.run("招募一个设计师，在上海坐班");
  assert.equal(f.roster().length, 2);
  const reply = await f.run("帮我招个文案高手写三条标题");
  assert.equal(reply.delegation[0]?.name, "文案高手");
  assert.equal(reply.delegation[0]?.task, "写三条标题");
  const pause = await f.run("给我安排一个运营，先不要执行");
  assert.match(pause.text, /运营/);
  assert.deepEqual(pause.delegation, []);
});

test("ordinary tasks, hiring ads, disabled delegation, and old parts do not create or silently reuse roles", async t => {
  const f = fixture(t);
  for (const text of ["帮我写一篇招募文案", "如何招聘设计师", "不要创建机器人", "帮我招募一个设计师的招聘启事", "写一段关于招募文案高手的宣传语"]) {
    await f.run(text);
  }
  assert.equal(f.roster().length, 2);
  assert.equal(f.plans.length, 5);
  f.db.saveBot({ id: "chief", autoDelegate: false });
  await f.run("帮我招募一个写文案高手");
  assert.equal(f.roster().length, 2);
  f.db.saveBot({ id: "chief", autoDelegate: true });
  await f.run("帮我招募一个写文案高手");
  f.db.appendChatMessage("bot", "chief", { role: "part-divider", partNumber: 3, text: "new" });
  await f.run("让他继续");
  assert.equal(f.plans.length, 6);
});
