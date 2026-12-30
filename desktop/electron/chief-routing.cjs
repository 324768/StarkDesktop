// Use only the visible roster and the current request. A general-purpose bot
// that mentions writing, analysis and coding is not a dedicated specialist.
const skills = {
  writing: /文案|写手|撰稿人|内容编辑|\b(?:copywriter|writer)\b/i,
  code: /开发工程师|软件工程师|程序员|前端开发|后端开发|\b(?:coder|developer|software engineer)\b/i,
  analysis: /数据分析|商业分析师|运营分析师|销售分析师|\banalyst\b/i,
  research: /研究员|调研员|研究助[手理]|资料检索|市场调研|\bresearcher\b/i,
};

function hasSkill(bot, skill) {
  return skills[skill].test(bot.name + " " + bot.role);
}

// A domain keyword alone is insufficient. Require an action AND a matching
// deliverable. Mixed deliverables, multi-step instructions and questions go
// through the planner, which can ask Chief to respond without delegating.
function inspectBrief(text, members) {
  const task = text.trim().replace(/^[@＠]chief[\s，,：:]*/i, "");
  if (task.length > 240 || /[\r\n@＠?？]|[。！？].+/.test(task) ||
      /亲自|你来|主控|团队|协作|分工|分别|各自|一起|先|然后|接着|接下来|再由|之后|最后/.test(task) ||
      /发布|发送|发到|提交|推送|上线|部署|运行|执行|修改原|删除|上传|付款|下单|联系客户/.test(task) ||
      /是否|能否|如何|怎么|为什么|需要什么|不要|不必|不用|方案|计划|教程|招聘|[吗呢][。！!]*$/.test(task) ||
      /(?:并且?|同时|再|后|以及|还要|[，,；;])\s*(?:再|帮我|请|给我)?(?:做|写|生成|分析|开发|设计|实现|统计|计算|修复|修改|创建|调研|检索|查询|整理|汇总|核对|安排)/.test(task) ||
      members.some(m => m.name && task.includes(m.name))) return { planning: true };

  const brief = task.replace(/^(?:请|麻烦)?(?:帮我|为我|给我)?/, "");
  const copy = /文案|帖子|小红书笔记|推文|广告语|宣传语|口播稿|标题|推广语|种草笔记/.test(brief);
  const software = /代码|脚本|程序|函数|组件|单元测试|编译错误|自动化|软件|接口|\b(?:python|typescript|javascript|java|react|vue)\b/i.test(brief);
  const metrics = /数据|销售额|销量|订单|转化率|退款率|退货率|环比|同比|客单价|成交额|成交金额|毛利率|库存/.test(brief);
  const research = /^(?:调研|检索|搜集|查找|收集|搜索|查阅)/.test(brief);

  if ((copy && (software || research || /分析|统计|计算|查询/.test(brief))) ||
      (software && research)) return { planning: true };
  if (copy && /^(?:[给为替][^，,。]{1,36})?(?:生成|撰写|创作|写|拟|起草|润色|改写|设计)/.test(brief))
    return { task, skill: "writing" };
  if (software && /^(?:(?:用|使用|给|为|替)[^，,。]{1,36})?(?:写|编写|补|修复|开发|实现|修改|重构|调试|添加|编制)/.test(brief))
    return { task, skill: "code" };
  if (metrics && !software && /^(?:(?:按|根据|从|对)[^，,。]{1,36})?(?:分析|统计|计算|汇总|找出|比较|对比|核算)/.test(brief))
    return { task, skill: "analysis" };
  if (research && (/^(?:调研|检索)/.test(brief) || /资料|报告|来源|链接|文档|论文|出处|文献/.test(brief)))
    return { task, skill: "research" };
  return { task };
}

function specialistTask(text, members) {
  const { skill, task } = inspectBrief(text, members);
  if (!skill) return;
  const matching = members.filter(m => !m.isPrivate && hasSkill(m, skill));
  if (matching.length === 1) return { botId: matching[0].id, task };
}

module.exports = { inspectBrief, hasSkill, specialistTask };
