// Fixed before optimizing Chief routing at 28df3fdf. Run from the repo root:
// node desktop/test/chief-routing.bench.cjs [--details] [--check]
// No real files, models, accounts, tools or provider configuration are used.
const { createHash } = require("node:crypto");
const { ChiefService } = require("../electron/chief-service.cjs");

const team = [
  { id: "chief", name: "Chief", role: "团队主控", isMain: true },
  { id: "general", name: "DeepSeek Bot", role: "中文写作、分析与编程" },
  { id: "writer", name: "文案高手", role: "营销文案策划与撰写" },
  { id: "coder", name: "阿杰", role: "开发工程师" },
  { id: "analyst", name: "小林", role: "数据分析师" },
  { id: "research", name: "研究员", role: "资料检索与技术调研" },
  { id: "private", name: "私密助理", role: "文案与数据分析师", isPrivate: true },
];
const prior = "PREVIOUS_DELIVERY_392";
const assigned = { role: "bot", botId: "chief", staffedBotId: "writer", text: "已安排文案高手" };
const after = id => ({
  role: "bot", botId: id, text: prior,
  delegation: [{ botId: id, task: "上一次任务", status: "done", result: prior }],
});
const divider = { role: "part-divider", partNumber: 2, text: "新段落" };
const revise = { history: [after("writer")], revision: true };

// Each expected worker must receive its own distinguishing phrase, but not a
// colleague's. A revision must arrive WITH the prior output in the model request
// and WITHOUT a copy in the visible task. The service itself must do the routing.
const cases = [];
const route = (category, text, expect, opts = {}) => cases.push({ category, text, expect, ...opts });
const defer = (text, opts = {}) => route("guard", text, {}, { policy: "plan", ...opts });

route("writing", "生成一篇现在小红书热门的帖子", { writer: "小红书" });
route("writing", "帮我写三条咖啡新品广告语", { writer: "咖啡新品" });
route("writing", "为春季上新的连衣裙拟五个商品标题", { writer: "连衣裙" });
route("writing", "给这款折叠伞写一段直播口播稿", { writer: "折叠伞" });
route("writing", "润色这段商品文案：轻巧出行，随手收纳。", { writer: "轻巧出行" });
route("code", "用 Python 写一个把 CSV 转成 JSON 的脚本", { coder: "CSV" });
route("code", "给 parsePrice 函数补两条单元测试", { coder: "parsePrice" });
route("code", "帮我修复这个 TypeScript 报错 TS2322", { coder: "TS2322" });
route("code", "实现一个带搜索框的 React 下拉组件", { coder: "React" });
route("analysis", "分析近七天各店铺的销售额和转化率", { analyst: "转化率" });
route("analysis", "按渠道统计订单表里每月的退款率", { analyst: "退款率" });
route("analysis", "计算上周客单价的环比变化", { analyst: "客单价" });
route("analysis", "找出这组销量数据里的异常波动", { analyst: "销量数据" });
route("research", "帮我调研东南亚电商平台的入驻门槛，附来源", { research: "东南亚" });
route("research", "查找 Vite 的官方文档并附上链接", { research: "Vite" });
route("research", "搜集咖啡行业的公开研究报告", { research: "咖啡行业" });
route("research", "检索近三年有关物流时效的论文", { research: "物流时效" });

route("explicit", "＠DeepSeek Bot 请总结这篇文章", { general: "总结这篇文章" });
route("explicit", "@文案高手 写三条标题，最后由 Chief 复核", { writer: "三条标题" }, { summary: true });
route("explicit", "请@阿杰 查看编译警告，@小林 核对退款率", { coder: "编译警告", analyst: "退款率" });
route("explicit", "@研究员 查一下市场规模", { research: "市场规模" }, { disabled: true });
route("explicit", "帮我招募一个写文案高手，给咖啡写三条标题", { writer: "三条标题" });
route("names", "请让小林整理这张退货表", { analyst: "退货表" });
route("names", "交给阿杰：帮我看看这个问题", { coder: "看看这个问题" });
route("names", "文案高手，给我三个新方向", { writer: "三个新方向" });
route("names", "这次由研究员负责核对资料出处", { research: "资料出处" });
route("names", "让 DeepSeek Bot 解释这段说明", { general: "解释这段说明" });
route("split", "文案高手写三条广告语，小林分析销量趋势", { writer: "广告语", analyst: "销量趋势" });
route("split", "请阿杰检查表单，研究员负责核对原始来源", { coder: "表单", research: "原始来源" });
route("split", "让小林统计退款率，让文案高手想两个活动标题", { analyst: "退款率", writer: "活动标题" });
route("split", "阿杰和研究员各给一条改进建议", { coder: "改进建议", research: "改进建议" });

route("context", "生成一篇小红书笔记", { writer: "小红书" }, { history: [assigned] });
route("context", "改成三句话", { writer: "三句话" }, revise);
route("context", "@文案高手 第二段再短一点", { writer: "第二段" }, revise);
route("context", "给它加三个话题标签", { writer: "话题标签" }, revise);
route("context", "再口语化一点，不要感叹号", { writer: "感叹号" }, revise);
route("context", "保留第一版的开头，后面重写", { writer: "第一版" }, revise);
route("context", "请用表格重排刚才的数字", { analyst: "表格" }, { history: [after("analyst")], revision: true });
route("context", "把刚才的函数改成异步", { coder: "异步" }, { history: [after("coder")], revision: true });
route("context", "修改这个 Python 函数的返回类型", { coder: "Python" }, { history: [after("writer")] });

// Complex tasks need the planner. Explicitly disabled delegation must stay
// with Chief, while unknown or private @ targets must fail before inference.
defer("先调研竞品，再写一篇品牌文案");
defer("写一篇小红书帖子，并分析近半年销量");
defer("写三条广告语并做一个报名页面");
defer("分析这份销售数据后，为店铺拟一套促销方案");
defer("写一个程序，自动整理小红书帖子并发布到店铺");
defer("帮我写一份提升文案转化率的实验方案");
defer("写一段推文，直接发布到公众号");
defer("请你亲自写一篇小红书帖子");
defer("这件事先别交给小林，给我几个处理方案");
defer("告诉我研究员和阿杰分别擅长什么");
defer("请解释“让文案高手写标题”这句话");
defer("帮我招聘一名开发工程师，要求坐班");
defer("帮我分析一下");
defer("写一篇新品文案", { duplicate: "writer" });
defer("分析上月销售额", { duplicate: "analyst" });
defer("调研同类品牌的价格区间", { groupWithout: "research" });
defer("写一篇新品文案", { groupWithout: "writer" });
defer("让他继续", { history: [after("writer"), divider] });
defer("再写一版", { history: [{ ...after("writer"), error: "已停止" }] });
defer("分析一下这段程序的运行性能", { history: [assigned] });
defer("帮我写一份解析小红书文案的脚本", { history: [assigned] });
defer("请你亲自评价刚才的帖子", { history: [after("writer")] });
defer("帮我写三条广告语", { disabled: true, policy: "chief" });
defer("@私密助理 查一下内部预算", { policy: "reject" });
defer("@阿杰 检查表单，@不存在 核对价格", { policy: "reject" });

async function run(c) {
  const bots = structuredClone(team);
  bots[0].autoDelegate = !c.disabled;
  if (c.duplicate) bots.push({ ...bots.find(b => b.id === c.duplicate), name: "林晓", id: "extra" });
  const group = { id: "board", memberIds: bots.filter(b => b.id !== c.groupWithout && !b.isPrivate).map(b => b.id) };
  const calls = [], plans = [], changes = [];
  const db = {
    readTeam: () => structuredClone({ bots, groups: [group] }),
    readMemory: () => ({ content: "" }),
    readChatLedger: () => [...(c.history || []), { role: "user", text: c.text }],
    appendChatMessage() {},
    saveBot: input => { changes.push(input); throw Error("Unexpected staffing"); },
    saveGroup: input => { changes.push(input); throw Error("Unexpected group change"); },
  };
  const service = new ChiefService({
    root: "/fixture", db, broadcast() {},
    plan: async opts => { plans.push(opts); return { assignments: [] }; },
    turn: async opts => {
      const id = bots.find(b => b.name === opts.botName)?.id;
      calls.push({ id, text: opts.text });
      return "result-" + id;
    },
  });
  const target = c.groupWithout ? { scope: "group", id: "board" } : { scope: "bot", id: "chief" };
  const { message } = await service.run({ ...target, text: c.text });
  const workers = calls.filter(a => a.id !== "chief");
  const chief = calls.filter(a => a.id === "chief");
  const planned = plans.length === 1 && workers.length === 0 && chief.length === 1 && !message.error;
  if (changes.length) return "wrong";
  if (c.policy === "reject") return message.error && !plans.length && !calls.length ? "ok" : "wrong";
  if (c.policy === "chief") return !plans.length && !workers.length && chief.length === 1 && !message.error ? "ok" : "wrong";
  if (c.policy === "plan") return planned ? "ok" : "wrong";
  if (planned) return "deferred";
  const expected = Object.keys(c.expect);
  if (plans.length || message.error || workers.length !== expected.length) return "wrong";
  for (const id of expected) {
    const own = workers.find(w => w.id === id)?.text;
    if (!own || !own.includes(c.expect[id]) || own.includes(prior) !== !!c.revision) return "wrong";
    if (Object.values(c.expect).some(key => key !== c.expect[id] && own.includes(key))) return "wrong";
  }
  if (message.delegation.some(d => d.task.includes(prior))) return "wrong";
  const combined = expected.length > 1 || c.summary;
  if (combined && (chief.length !== 1 || expected.some(id => !chief[0].text.includes("result-" + id)))) return "wrong";
  if (!combined && chief.length) return "wrong";
  const author = combined ? "chief" : expected[0];
  return message.botId === author && message.text === "result-" + author ? "ok" : "wrong";
}

async function main() {
  const totals = {};
  const digest = createHash("sha256").update(JSON.stringify({ team, cases })).digest("hex").slice(0, 16);
  let wrong = 0, local = 0, positives = 0;
  for (const [i, c] of cases.entries()) {
    const outcome = await run(c);
    const count = totals[c.category] ||= { ok: 0, deferred: 0, wrong: 0 };
    count[outcome]++;
    if (outcome === "wrong") wrong++;
    if (!c.policy) {
      positives++;
      if (outcome === "ok") local++;
    }
    if (process.argv.includes("--details") && outcome !== "ok") console.log(i + 1, outcome, c.text);
  }
  console.table(totals);
  console.log(JSON.stringify({ digest, cases: cases.length, positives, local,
    coverage: local / positives, guards: cases.length - positives, wrong, wrongRate: wrong / cases.length }));
  if (wrong && process.argv.includes("--check")) process.exitCode = 1;
}

main().catch(e => { console.error(e); process.exitCode = 1; });
