const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ChiefService } = require("../electron/chief-service.cjs");
const { staffingRequest } = require("../electron/chief-staffing.cjs");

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
  assert.equal(f.turns.length, 1);
  assert.match(f.turns[0].text, /给咖啡写三条标题/);
  assert.equal(reply.botId, writer.id);
  assert.equal(reply.text, "Evidence");
});

test("Chief can recruit in automatic mode without changing a member's explicit approval policy", async t => {
  const f = fixture(t);
  f.db.saveBot({ id: "chief", approvalMode: "auto" });
  const { staffedBotId } = await f.run("帮我招聘一个代码高手");
  assert.equal(f.roster().find(b => b.id === staffedBotId).approvalMode, "auto");
  await f.run("写一个 Python 函数");
  assert.equal(f.turns[0].approvalMode, "auto");
  assert.match(f.turns[0].rules, /不要.*检查.*环境/);
  f.db.saveBot({ id: staffedBotId, approvalMode: "ask" });
  await f.run("帮我招聘一个代码高手");
  assert.equal(f.roster().find(b => b.id === staffedBotId).approvalMode, "ask");
});

test("招聘一个代码高手 is a local team action, including repeated and equivalent requests", async t => {
  const f = fixture(t);
  const first = await f.run("帮我招聘一个代码高手");
  const coder = f.roster().find(b => b.name === "代码高手");
  assert.ok(coder);
  assert.equal(first.staffedBotId, coder.id);
  assert.equal(coder.modelId, "deepseek-flash");
  assert.equal(coder.approvalMode, "ask");
  for (const instruction of ["帮我招聘一个代码高手", "请帮我招募一个程序员", "给我招个编程高手吧"]) {
    assert.equal((await f.run(instruction)).staffedBotId, coder.id);
  }
  assert.equal(f.roster().length, 3);
  assert.equal(f.turns.length, 0);
  assert.equal(f.plans.length, 0);
  assert.equal((await f.run("写一个 Python 函数")).botId, coder.id);
  assert.equal(f.turns.length, 1);
});

test("recruiting language about a real job or a post does not create a bot", async t => {
  const f = fixture(t);
  for (const text of ["帮我招聘一个代码高手，月薪一万", "招聘一位程序员，要求全职", "招聘一个代码高手，工作地点北京", "帮我招聘一个代码高手的招聘启事", "帮我招聘一名兼职设计师"]) {
    await f.run(text);
  }
  assert.equal(f.roster().length, 2);
});

test("courtesy, team scope and hold instructions recruit without invoking any model", async t => {
  const f = fixture(t);
  for (const text of [
    "帮忙招聘一个代码高手～", "请帮我招聘一个代码高手到团队里", "帮我招聘一个代码高手，谢谢。",
    "帮我招聘一个代码高手，先别执行", "帮我招聘一个代码高手，不要跑命令",
    "请帮我招聘一个代码高手，暂时不要执行任务", "帮我招聘一个 代码 高手，先待命，谢谢",
    "＠Chief 请帮忙招聘一位写代码的高手吧！", "帮我招聘一个代码高手，先不要运行任何命令。",
    "帮我招聘一个代码高手？", "帮我招聘一个代码高手谢谢", "招聘一个代码高手，先不用做任何事",
  ]) {
    const reply = await f.run(text);
    assert.equal(reply.staffedBotId, f.roster().find(b => b.name === "代码高手")?.id, text);
    assert.ok(reply.staffedBotId, text);
    assert.equal(f.plans.length + f.turns.length, 0, text);
  }
  assert.equal(f.roster().length, 3);
  await f.run("招聘一个代码高手和一个数据分析师，先不要执行");
  await f.run("帮我招聘一个代码高手和一个数据分析师，辛苦了。");
  assert.equal(f.roster().length, 4);
  assert.equal(f.plans.length + f.turns.length, 0);
});

test("experience, workplace and pay details belong to real hiring, and recruiting materials remain ordinary tasks", () => {
  for (const text of [
    "招聘一名程序员，要求3年以上经验", "帮我招聘一个代码高手，深圳上班",
    "招聘代码高手，15K-20K", "招聘一名设计师，三年设计经验", "帮我招一个后端工程师，需到岗",
    "招聘程序员，双休", "帮我招聘一个代码高手，待遇面议", "帮我招聘一个代码高手，薪水两万",
    "帮我招聘一个代码高手的广告", "招聘文案怎么写", "招聘一名程序员需要多少钱？",
    "写个招聘代码高手的帖子", "帮我创建一个活动策划方案", "安排一次技术评审",
  ]) assert.equal(staffingRequest(text), undefined, text);
});

test("an explicit task still reaches the programmer and keeps constraints on the work", async t => {
  const f = fixture(t);
  for (const [text, task] of [
    ["招聘一个代码高手并让他优化下面的代码", "优化下面的代码"],
    ["帮我招聘一个代码高手，写个转换函数，不要运行命令", "写个转换函数，不要运行命令"],
    ["招个代码高手，先不要跑命令，只给我实现思路", "先不要跑命令，只给我实现思路"],
  ]) {
    const reply = await f.run(text);
    assert.equal(reply.botName, "代码高手", text);
    assert.equal(f.turns.at(-1).text, "[CHIEF_ASSIGNMENT]\n" + task);
    assert.equal(f.plans.length, 0);
  }
});

test("an incomplete explicit bot request asks locally instead of invoking a coding agent", async t => {
  const f = fixture(t);
  for (const text of ["帮我招募一个机器人", "帮我创建一个 AI 机器人", "招聘一个会做动画的机器人"]) {
    assert.deepEqual(staffingRequest(text), { clarify: true }, text);
    const reply = await f.run(text);
    assert.ok(reply.text && !reply.error, text);
  }
  assert.equal(f.roster().length, 2);
  assert.equal(f.plans.length + f.turns.length, 0);
  assert.equal(staffingRequest("帮我创建一个机器人聊天页面"), undefined);
});

test("reuse the actual copywriter rather than the generalist without overwriting their profile", async t => {
  const f = fixture(t);
  const { bot } = f.db.saveBot({ name: "文案高手", role: "营销文案策划与撰写", modelId: "deepseek-flash", instructions: "Only true claims" });
  const reply = await f.run("帮我招募一个写文案高手，给咖啡写三条标题");
  assert.equal(f.roster().length, 3);
  assert.deepEqual(reply.delegation.map(i => i.botId), [bot.id]);
  assert.equal(f.turns[0].modelId, "deepseek-flash");
  assert.equal(f.turns[0].botName, "文案高手");
  assert.equal(reply.botName, "文案高手");
  assert.match(f.turns[0].rules, /Only true claims/);
  assert.equal(f.turns.length, 1);
  assert.equal(f.plans.length, 0);
});

test("a plain brief after staffing and a revision stay with the writer, while new topics return to planning", async t => {
  const f = fixture(t);
  const staffed = await f.run("帮我招募一个写文案高手");
  const reply = await f.run("生成一篇现在小红书热门的帖子");
  assert.equal(reply.botId, staffed.staffedBotId);
  assert.equal(reply.botName, "文案高手");
  assert.equal(reply.text, "Evidence");
  const revision = await f.run("改成三句话");
  assert.equal(revision.botId, reply.botId);
  assert.match(f.turns[1].text, /Evidence/);
  assert.equal(f.plans.length, 0);
  await f.run("分析一下这段程序的运行性能");
  assert.equal(f.plans.length, 1);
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

test("recognize full-width Chief, unpunctuated briefs and ordinary revision language", async t => {
  const f = fixture(t);
  const first = await f.run("＠Chief 帮我招募一个写文案高手生成一篇小红书帖子");
  assert.equal(first.botName, "文案高手");
  for (const text of ["@文案高手 第二段再短一点", "标题短一点", "帮我把第二段改短", "优化一下"]) {
    const result = await f.run(text);
    assert.equal(result.botId, first.botId);
    assert.match(f.turns.at(-1).text, /Evidence/);
    assert.doesNotMatch(result.delegation[0].task, /Evidence/);
  }
  assert.equal(f.plans.length, 0);
});

test("two named roles must not turn into a single combined member", async t => {
  const f = fixture(t);
  const reply = await f.run("帮我招募一个文案高手和一个设计师");
  assert.ok(!reply.error);
  assert.deepEqual(f.roster().slice(2).map(m => m.name), ["文案高手", "设计师"]);
  assert.equal(f.turns.length, 0);
});

test("a clear new copywriting brief can skip planning only when a single public specialist matches", async t => {
  const f = fixture(t);
  f.db.saveBot({ name: "私密写手", role: "营销文案", isPrivate: true });
  const writer = f.db.saveBot({ name: "文案高手", role: "营销文案" }).bot;
  const task = "生成一篇现在小红书热门的帖子";
  assert.equal((await f.run(task)).botId, writer.id);
  assert.equal(f.plans.length, 0);
  assert.equal(f.turns.length, 1);
  await f.run("请你亲自写一篇小红书帖子");
  await f.run("先分析销售数据，然后写一篇小红书文案");
  await f.run("写个程序，用来整理小红书帖子");
  f.db.saveBot({ name: "另一位写手", role: "写手" });
  await f.run(task);
  assert.equal(f.plans.length, 4);
});

test("a constrained rewrite passes an output budget without modifying the original draft", async t => {
  const f = fixture(t);
  await f.run("招个文案高手，写一篇咖啡文案");
  await f.run("改成80字以内，保留饮品全名");
  assert.match(f.turns.at(-1).rules, /80 个字符/);
  assert.match(f.turns.at(-1).text, /Evidence/);
  await f.run("改成30秒口播稿");
  assert.match(f.turns.at(-1).rules, /30 秒/);
  assert.doesNotMatch(f.turns.at(-1).rules, /80 个字符/);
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
