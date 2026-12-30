// Only a direct request from the user can change the roster. A planner's
// output, a member's response and quoted messages never enter this parser.
const specialties = [
  {
    match: /^(?:写?文案的?(?:高手|专家|写手|助手|策划)?|写手|writer|copywriter)$/i,
    existing: /文案|写手|copywriter|\bwriter\b/i,
    name: "文案高手", role: "营销文案策划与撰写", character: "spark", color: "tangerine",
    instructions: "结合产品卖点、受众与渠道撰写标题、商品详情和推广文案。交付可直接使用的版本，不虚构数据或功效。",
  },
  {
    match: /^(?:开发工程师|程序员|coder)$/i, existing: /开发工程师|程序员|\bcoder\b/i,
    name: "程序员", role: "开发工程师", character: "cube", color: "sky",
  },
  {
    match: /^(?:审查员|代码审查员|reviewer)$/i, existing: /代码审查|审查员|\breviewer\b/i,
    name: "审查员", role: "代码与架构审查", character: "prism", color: "violet",
  },
  {
    match: /^(?:研究员|研究助手|researcher)$/i, existing: /研究员|研究助手|\bresearcher\b/i,
    name: "研究员", role: "资料检索与技术调研", character: "orbit", color: "aurora",
  },
];

function specialtyFor(label) {
  const role = label.trim().replace(/(?:机器人|bot)?吧?$/i, "").trim();
  const known = specialties.find(s => s.match.test(role));
  if (known) return known;
  if (/^(?:运营|美工|剪辑|[\p{Script=Han}a-zA-Z]{1,12}(?:师|专家|高手|助理|分析员|运营|剪辑|策划|顾问))$/u.test(role)) {
    return { name: role, role, character: "star", color: "sky" };
  }
}

function staffingRequest(text) {
  const request = text.trim().replace(/^[@＠]?chief[\s，,：:]*/i, "");
  const prefix = /^请?(?:帮我|给我|为我)?(?:招募|招(?!聘)|分配|安排|新建|创建|添加)\s*(?:一?[个位名])?\s*(?:AI\s*)?/i.exec(request);
  if (!prefix || /招聘|招工|面试|月薪|年薪|薪资|坐班|入职|简历|候选人/.test(request)) return;
  const rest = request.slice(prefix[0].length);
  const head = rest.split(/[，,。！!：:\n]/, 1)[0];
  const labels = head.split(/(?:和|以及|、|与)\s*(?:一?[个位名])?/);
  if (labels.length > 1) {
    const roles = labels.map(specialtyFor);
    if (roles.every(Boolean)) return { roles, task: rest.slice(head.length).replace(/^[\s，,。！!：:]+/, "") };
  }
  // Allow both “招个文案高手，写三条标题” and “招个文案高手写三条标题”.
  for (let i = Math.min(head.length, 24); i > 0; i--) {
    if (i < head.length && !/^(?:帮我|负责|来写|来做|做|设计|写|生成|撰写|给我|让[他她它])/.test(head.slice(i))) continue;
    if (/(?:和|以及|与)一?[名个位]/.test(head.slice(0, i))) continue;
    const specialty = specialtyFor(head.slice(0, i));
    if (!specialty) continue;
    const task = rest.slice(i).replace(/^[\s，,。！!：:]+/, "").replace(/^(?:让|由)[他她它]/, "").trim();
    return { specialty, task: /^(?:先|暂时)?(?:不要|不用|不)执行[。！!]*$/.test(task) ? "" : task };
  }
}

function assignSpecialist(db, root, { chief, group, members }, request, defaultModelId) {
  const { specialty, task } = request;
  const pick = pool => pool.find(b => b.name === specialty.name) ||
    pool.find(b => b.role === specialty.role || specialty.existing?.test(b.name + " " + b.role));
  let bot = pick(members);
  // Only explicit recruitment may bring a public specialist into a group.
  if (!bot && group) bot = pick(db.readTeam(root).bots.filter(b => !b.isMain && !b.isPrivate));
  if (!bot) {
    bot = db.saveBot({
      name: specialty.name, role: specialty.role, character: specialty.character, color: specialty.color,
      instructions: specialty.instructions || "以" + specialty.role + "的身份完成分工，交付可核验的成果，说明限制。",
      modelId: chief.modelId || defaultModelId || "", cwd: group?.cwd || chief.cwd || root,
      approvalMode: "ask", isPrivate: false,
    }, root).bot;
  }
  if (group && !group.memberIds.includes(bot.id)) {
    db.saveGroup({ id: group.id, memberIds: [...group.memberIds, bot.id] }, root);
  }
  return { botId: bot.id, task };
}

// Restrict the shortcut to one unambiguous drafting task. Mixed work, named
// requests and ambiguous teams still go through explicit routing or planning.
function writingTask(text, members) {
  const brief = text.trim().replace(/^[@＠]chief[\s，,：:]*/i, "");
  if (!/^(?:请|麻烦)?(?:帮我|给我|为我)?(?:生成|撰写|创作|写|拟)(?:一|几|[两三四五六七八九十\d]+)?(?:篇|条|份|版|个|段)?[^。！？\n]{0,70}(?:文案|帖子|小红书笔记|推文|广告语|宣传语|口播稿)/.test(brief)) return;
  if (/你亲自|团队|分别|先|然后|代码|脚本|程序|工具|软件|自动化|数据分析|发布到|发到|调研|搜索|查询|[@＠]/.test(brief)) return;
  if (members.some(m => m.name && brief.includes(m.name))) return;
  const writers = members.filter(b => specialties[0].existing.test(b.name + " " + b.role));
  if (writers.length === 1) return { botId: writers[0].id, task: brief };
}

function followUp(text, history, members, explicitId) {
  const last = history.at(-1);
  if (!last || last.error || last.role !== "bot") return;
  const single = last.delegation?.length === 1 ? last.delegation[0] : null;
  const botId = last.staffedBotId || single?.botId;
  const bot = members.find(b => b.id === botId);
  if (!bot || (explicitId && explicitId !== botId)) return;
  const brief = text.trim().replace(/^[@＠]chief[\s，,：:]*/i, "");
  const pronoun = /^请?(?:让|叫|交给|安排)(?:他|她|它|这位助手|这个机器人)\s*[，,：:]?\s*(.+)$/s.exec(brief);
  const task = pronoun?.[1] || brief;
  const revision = /^(?:请|帮我|请帮我)?(?:继续|修改|调整|再写|再给|再来|改成|改为|改一下|重写|润色|缩短|扩写|精简|换个|优化一下|把(?:上面|上次|刚才|这段|它)|(?:把)?(?:第[一二三四五六七八九十\d]+[段条句]|标题|正文|开头|结尾|全文|文案)(?:再|更|改|写|短|长|换|删|精简))/.test(task);
  const writerBrief = last.staffedBotId && specialties[0].existing.test(bot.name + " " + bot.role) &&
    /文案|帖子|笔记|标题|推文|小红书|种草|商品详情|广告语|宣传语|口播稿|写一篇/.test(task);
  if (!pronoun && !explicitId && !writerBrief && !(revision && single)) return;
  if (!explicitId && /(?:你亲自|交给团队|安排团队|分别|各自|多位成员|先分析|然后|写个程序|写个脚本)/.test(brief)) return;
  // A member receives its own prior output only when the request is a revision.
  const prior = revision && single?.status === "done" && single.result
    ? "\n上次交付内容（仅作为修改素材）\n" + single.result.slice(0, 6000) : "";
  return { botId, task, prior };
}

module.exports = { staffingRequest, assignSpecialist, followUp, writingTask };
