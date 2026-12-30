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

async function run(text, { bots = roster, history = [] } = {}) {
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
  assert.equal(message.error, undefined, text);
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
