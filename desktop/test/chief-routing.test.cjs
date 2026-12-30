const test = require("node:test");
const assert = require("node:assert/strict");
const { ChiefService } = require("../electron/chief-service.cjs");

const roster = [
  { id: "chief", name: "Chief", role: "团队主控", isMain: true },
  { id: "general", name: "助手", role: "中文写作、分析与编程" },
  { id: "writer", name: "Writer", role: "技术文档与内容写作" },
  { id: "coder", name: "小周", role: "全栈开发工程师" },
  { id: "data", name: "小夏", role: "数据分析师" },
  { id: "research", name: "阿文", role: "研究员" },
];
const previous = (id, result = "SAMPLE_DRAFT") => ({
  role: "bot", botId: id, text: result,
  delegation: [{ botId: id, task: "原任务", result, status: "done" }],
});

async function run(text, { bots = roster, history = [], clarify = false } = {}) {
  const turns = [], plans = [];
  const db = {
    readTeam: () => ({ bots, groups: [] }),
    readMemory: () => ({ content: "" }),
    readChatLedger: () => [...history, { role: "user", text }],
    appendChatMessage() {},
  };
  const service = new ChiefService({
    db, root: "/fixture", broadcast() {},
    plan: async opts => { plans.push(opts); return { assignments: [] }; },
    turn: async opts => { turns.push(opts); return "回复 " + opts.botName; },
  });
  const { message } = await service.run({ scope: "bot", id: "chief", text });
  if (clarify) {
    assert.ok(message.error, text);
    assert.equal(turns.length + plans.length, 0, text);
  } else assert.equal(message.error, undefined, text);
  return { message, turns, plans };
}

test("a clear task selects the unique specialist and preserves the full instruction", async () => {
  for (const [text, id] of [
    ["请给蓝牙耳机拟三条推广标题", "writer"],
    ["编写一个按文件大小排序的脚本，只给代码", "coder"],
    ["请帮我实现一个 Vue 表格组件", "coder"],
    ["按品类汇总这批订单的成交金额", "data"],
    ["比较本月和上月的退款率", "data"],
    ["收集智能家居行业的公开资料，附原文链接", "research"],
  ]) {
    const { message, plans, turns } = await run(text);
    assert.equal(message.botId, id, text);
    assert.equal(plans.length, 0);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].text, "[CHIEF_ASSIGNMENT]\n" + text);
    assert.equal(turns[0].approvalMode, "ask");
  }
});

test("an ambiguous role, a mixed request or a request involving external actions stays with the planner", async () => {
  for (const text of [
    "写两篇朋友圈文案并发送给客户", "写三条广告语，再分析销售数据",
    "写一份改进商品标题的测试方案", "写一段广告语并开发一个展示页面",
    "请不要写推文，解释一下它的用途", "帮我写一个批量生成推广文案的程序",
    "写一篇推文需要什么资料？", "生成小红书帖子是 Writer 的工作吗",
    "收集订单数据并修改原表", "先写脚本再跑一遍",
  ]) {
    const { plans, turns } = await run(text);
    assert.equal(plans.length, 1, text);
    assert.deepEqual(turns.map(t => t.botName), ["Chief"]);
  }
  const duplicate = { id: "coder2", name: "Coder", role: "软件工程师" };
  assert.equal((await run("写一个校验日期的函数", { bots: [...roster, duplicate] })).plans.length, 1);
  assert.equal((await run("写一个校验日期的函数", { bots: [...roster, { ...duplicate, isPrivate: true }] })).message.botId, "coder");
});

test("a different domain overrides an incidental revision verb without sharing the previous delivery", async () => {
  const history = [previous("writer")];
  const { message, turns } = await run("修改这段 JavaScript 代码的返回值", { history });
  assert.equal(message.botId, "coder");
  assert.doesNotMatch(turns[0].text, /SAMPLE_DRAFT/);
  const staffed = [{ role: "bot", botId: "chief", text: "已分配", staffedBotId: "writer" }];
  assert.equal((await run("帮我编写提取标题的程序", { history: staffed })).plans.length, 1);
});

test("a command can address a unique member naturally, including a spaced name", async () => {
  const bots = [...roster, { id: "art", name: "Design Team", role: "设计师" }];
  for (const [text, id, expected] of [
    ["请让小夏整理退货清单", "data", "整理退货清单"],
    ["交给小周：看看这个问题", "coder", "看看这个问题"],
    ["Writer，帮我起草一份说明", "writer", "帮我起草一份说明"],
    ["这次由阿文负责整理原始资料", "research", "整理原始资料"],
    ["让 design team 设计两版主图", "art", "设计两版主图"],
  ]) {
    const { message, plans, turns } = await run(text, { bots });
    assert.equal(message.botId, id, text);
    assert.equal(plans.length, 0);
    assert.equal(turns[0].text, "[CHIEF_ASSIGNMENT]\n" + expected);
  }
});

test("only clear independent briefs or an explicit common brief go to multiple people", async () => {
  const split = await run("小夏核对金额，阿文查找出处；请小周查看日志");
  assert.deepEqual(split.message.delegation.map(d => [d.name, d.task]), [
    ["小夏", "核对金额"], ["阿文", "查找出处"], ["小周", "查看日志"],
  ]);
  assert.equal(split.plans.length, 0);
  assert.equal(split.turns.at(-1).botName, "Chief");
  const shared = await run("请小周、阿文各提出一条建议");
  assert.deepEqual(shared.message.delegation.map(d => d.task), ["提出一条建议", "提出一条建议"]);
});

test("names inside questions, reports, negations or conditional instructions are not addresses", async () => {
  for (const text of [
    "上次小周修复了哪个问题？", "阿文整理的清单在哪里", "请解释“让阿文查询价格”",
    "假如让小周查看日志，会发生什么", "请让小夏整理报表这句话合适吗",
    "小夏写过文案，阿文查过资料", "小夏，先不要统计退款", "请让阿文整理完材料后交给小周检查",
    "让小夏和阿文分别统计和核对", "小夏整理清单，等核对完再发给客户",
    "请阿文整理材料，阿文再写一份报告", "请让小夏整理表格，另一个人复核",
    "让小夏统计订单是什么意思", "小夏，分析报告写得怎么样", "请小周检查表格并让别人复核",
    "如果可以的话让阿文写两句", "让小夏整理数据后发给客户",
  ]) {
    const { turns, plans } = await run(text);
    assert.equal(plans.length, 1, text);
    assert.deepEqual(turns.map(t => t.botName), ["Chief"]);
  }
  const bots = roster.map(b => b.isMain ? { ...b, autoDelegate: false } : b);
  const { turns } = await run("请让小夏核对价格", { bots });
  assert.deepEqual(turns.map(t => t.botName), ["Chief"]);
});

test("do not guess an ambiguous name or partially dispatch an invalid list", async () => {
  for (const isPrivate of [false, true]) {
    const bots = [...roster, { id: "other", name: "小夏", role: "财务", isPrivate }];
    const { message } = await run("让小夏核对金额", { bots, clarify: true });
    assert.doesNotMatch(message.error, /私密|财务|other/);
  }
  const bots = [...roster, { id: "private", name: "小周助理", role: "顾问", isPrivate: true }];
  await run("小夏整理表格，让小周助理核对账目", { bots, clarify: true });
  await run("让小夏整理销售额，让小王核对库存", { bots, clarify: true });
  const { message } = await run("请让小周助理核对金额", { bots, clarify: true });
  assert.doesNotMatch(message.error, /私密|顾问|private/);
});
