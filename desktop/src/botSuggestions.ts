import type { BotChatMessage, BotGroup, BotProfile } from "./types";
import { parseBotMentions } from "./botMentions.mjs";

interface SuggestionContext {
  text: string;
  messages: BotChatMessage[];
  bot: BotProfile | null;
  group: BotGroup | null;
  members: BotProfile[];
}

const writePost = "写一篇小红书文案，给出三个备选标题和一版正文。";
const analyze = "分析这组数据，找出变化最大的指标和可能的原因。";
const summarize = "总结关键结论，并列出需要进一步核实的内容。";
const outline = "把任务拆成几个步骤，列出分工和验收标准。";
const revise = "润色刚才的文案，保留事实，删掉空话。";
const writing = /文案|写手|作者|写作|copywriter|\bwriter\b/i;
const hotPostTopic = "现在小红书热门的帖子，附上选题依据，无法核实热度时请注明。";
export interface BotPromptAction {
  label: string;
  text: string;
}
const specialties = [
  { aliases: ["写文案高手", "文案高手", "写手"], shortName: "文案", existing: /文案|写手|copywriter|\bwriter\b/i },
  { aliases: ["程序员", "开发工程师", "代码高手", "编程高手"], existing: /程序员|开发工程师|软件工程师|(?:代码|编程)(?:高手|专家)|\bcoder\b/i },
  { aliases: ["研究员"], existing: /研究员|研究助手|\bresearcher\b/i },
  { aliases: ["审查员", "代码审查员"], existing: /审查员|代码审查|\breviewer\b/i },
];

function missingSpecialties(members: BotProfile[]) {
  return specialties.filter(({ existing }) =>
    !members.some(m => !m.isMain && existing.test(m.name + " " + m.role))
  );
}

function staffingSuffix(tail: string, members: BotProfile[]) {
  const match = /^招(?:募|聘)(一?[个位名]|一)?(.*)$/.exec(tail);
  if (!match) return "";
  const [, quantity, role] = match;
  if (tail.startsWith("招聘") && (!quantity || !role)) return "";
  const label = missingSpecialties(members).flatMap(item => item.aliases).find(name => name.startsWith(role));
  if (!label || label === role) return "";
  const classifier = quantity === "一" ? "个" : quantity || role ? "" : "一个";
  return classifier + label.slice(role.length);
}

const revisions = [
  ...[120, 200, 500, 80].map(n => "改成" + n + "字以内"),
  ...[30, 60, 15, 90].map(n => "改成" + n + "秒口播稿"),
  "改成长图文，按段落给出配图建议。", "改成适合朋友圈的短文案。", "改成口语化表达，保留关键事实。",
];

// Only the user's typed prefix is copied. History selects a template and is
// never quoted in the candidate. Unknown roles get no specialist shortcuts.
const starters = [
  { match: writing, copywriter: true, primary: writePost, alternatives: [
    { label: "小红书热帖", text: "生成一篇" + hotPostTopic },
    { label: "拟标题", text: "写三条不同角度的标题，并说明各自的亮点。" },
  ] },
  { match: /数据|分析|运营|analyst/i, primary: analyze, alternatives: [
    { label: "核对口径", text: "检查指标定义、统计口径和时间范围是否一致。" },
    { label: "排查异常", text: "找出数据中的异常值，区分录入问题与真实变化。" },
  ] },
  { match: /代码审查|审查员|reviewer/i, primary: "检查这段代码的边界条件，并列出遗漏的测试。", alternatives: [
    { label: "评估风险", text: "按严重程度列出改动的风险和影响范围。" },
    { label: "检查测试", text: "检查现有测试，指出遗漏的边界情况。" },
  ] },
  { match: /开发|程序员|coder/i, primary: "梳理实现思路，列出需要修改的地方和验证步骤。", alternatives: [
    { label: "定位问题", text: "根据现象梳理复现步骤和可能的原因。" },
    { label: "设计测试", text: "列出最小测试用例和每项的预期结果。" },
  ] },
  { match: /研究|调研|research/i, primary: "对比几种可行方案，列出依据和仍待确认的问题。", alternatives: [
    { label: "查证来源", text: "核实核心说法，列出原始来源和时间。" },
    { label: "比较方案", text: "用表格比较备选方案的条件、收益和局限。" },
  ] },
];

const copyFormats = [
  { label: "60 秒口播", text: "改成60秒口播稿", previous: /口播/ },
  { label: "120 字短版", text: "改成120字以内", previous: /\d+\s*字/ },
  { label: "朋友圈版", text: "改成适合朋友圈的短文案。", previous: /朋友圈/ },
];

function nextStep(topic: string, answered: boolean) {
  if (/小红书/.test(topic)) {
    return answered ? "润色刚才的小红书文案，再给出三个不同风格的标题。"
      : "为这篇小红书笔记拟三个标题，分别说明适合的读者。";
  }
  if (writing.test(topic) || /标题|笔记/.test(topic)) return answered ? revise : writePost;
  if (/销量|转化率|数据|销售额/.test(topic)) {
    return answered ? "列出验证这些分析结论需要的数据和检查步骤。" : analyze;
  }
  return answered ? "把刚才的回答整理成一份按优先级排列的行动清单。"
    : "列出这个需求还缺哪些关键信息。";
}

const completions = [
  writePost, "写一个小红书标题，再给出两种不同风格的开头。",
  "生成一篇小红书帖子，附上标题、正文和话题标签。", "改成三句话，保留最重要的事实。",
  "写三条不同角度的标题，并说明各自的亮点。", "写一份简明的执行方案，列出步骤和风险。",
  analyze, summarize, outline, revise, "继续完善刚才的方案，并说明修改的理由。",
  "整理成表格，列出每个选项的优点、缺点和适用场景。", "检查上面的结论是否有遗漏。",
];

// Preserve a topic the user has already typed, without guessing the subject.
function postSuffix(tail: string) {
  const start = /^(?:写|生成|撰写)一?篇(?:关于[\p{L}\p{N}·]{1,24}的)?/u.exec(tail);
  if (!start) return "";
  const partial = tail.slice(start[0].length);
  const ending = [
    "小红书文案，给出三个备选标题和一版正文。",
    "小红书笔记，附上标题、正文和话题标签。",
    "小红书帖子，附上标题、正文和话题标签。",
    hotPostTopic,
  ].find(s => s.startsWith(partial));
  return ending?.slice(partial.length) || "";
}

/** Full candidate including the exact input prefix, or "" when Tab should do nothing. */
export function suggestBotPrompt(context: SuggestionContext): string {
  return botPromptOptions(context).suggestion;
}

/** Visible actions are editable prefills, never dispatch commands. */
export function botPromptOptions(context: SuggestionContext) {
  const alternatives: BotPromptAction[] = [];
  const suggestion = completePrompt(context, alternatives);
  return { suggestion, alternatives };
}

function completePrompt({ text, messages, bot, group, members }: SuggestionContext, alternatives: BotPromptAction[]): string {
  if ((!bot && !group) || bot?.isPrivate || text.length > 120 || /[\r\n]/.test(text)) return "";
  const last = messages.at(-1);
  if (last?.streaming) return "";
  const visible = members.filter(m => !m.isPrivate && (!group || group.memberIds.includes(m.id)));
  let recipient = bot ?? visible.find(m => m.id === group?.adminBotId) ?? visible[0];
  let fragment = text.trimStart();
  if (text && !fragment) return "";
  const mention = /^[@＠]/.test(fragment);
  if (mention) {
    if (!group && bot?.id !== "chief") return "";
    const parsed = parseBotMentions(fragment, group ? visible : visible.filter(m => m.id !== "chief"));
    const [match] = parsed.matches;
    if (parsed.error || parsed.all || parsed.matches.length !== 1 || !/^\s/.test(fragment.slice(match.end))) return "";
    recipient = parsed.targets[0];
    fragment = fragment.slice(match.end).trimStart();
  }
  if (!recipient || /[@＠]/.test(fragment) || fragment.startsWith("/")) return "";

  const chief = recipient.id === "chief" && (group || bot)?.autoDelegate !== false;
  const single = last?.delegation?.length === 1 ? last.delegation[0] : undefined;
  const workerId = last?.staffedBotId || single?.botId;
  const worker = chief && last?.role === "bot" && !last.error &&
    (last.botId === "chief" || last.botId === single?.botId) &&
    (!single || single.status === "done")
    ? visible.find(m => m.id === workerId && m.id !== "chief") : undefined;

  // Only inspect the latest exchange. A divider, error or inaccessible author
  // breaks continuity, including when the team changed since the last answer.
  const person = worker || recipient;
  const role = person.name + " " + person.role;
  const matches = starters.filter(item => item.match.test(role));
  // A generalist may list writing, coding and analytics in a single profile.
  // Only present specialist actions when that profile is unambiguous.
  const starter = matches.length === 1 ? matches[0] : undefined;
  let action = !mention && !worker && group?.goal?.active
    ? "围绕群目标，梳理当前进度、待解决的问题和下一步分工。"
    : starter?.primary || outline;
  let lead = "";
  let canReviseCopy = false;
  if (worker && last?.staffedBotId) {
    lead = "让他";
  } else if (last?.role === "user") {
    action = nextStep(last.text.slice(0, 800), false);
  } else if (last?.role === "bot" && !last.error && (worker ||
    (!workerId && (!last.botId || last.botId === recipient.id)))) {
    const prev = messages.at(-2);
    const topic = [single?.task, last.text, prev?.role === "user" ? prev.text : ""]
      .map(s => s?.slice(0, 800)).join(" ");
    action = nextStep(topic, true);
    canReviseCopy = !!last.text?.trim() && !last.staffedBotId && (last.delegation?.length || 0) <= 1 &&
      !!starter?.copywriter;
    if (worker) lead = "让他继续";
  }

  const preferred = lead + action;
  if (!text && !last && chief && !group) {
    for (const { aliases, shortName } of missingSpecialties(visible).slice(0, 2)) {
      alternatives.push({ label: "招募" + (shortName || aliases[0]), text: "帮我招募一个" + aliases[0] });
    }
  } else if (!text && worker && last?.staffedBotId && starter) {
    // Re-check the display name against the current roster before offering a
    // targeted follow-up. Ambiguous names and aliases must never select @all.
    const prefix = "@" + worker.name + " ";
    const parsed = parseBotMentions(prefix, group ? visible : visible.filter(m => !m.isMain));
    if (!parsed.error && !parsed.all && !parsed.cleanText && parsed.targets.length === 1 && parsed.targets[0].id === worker.id) {
      for (const option of starter.alternatives) {
        alternatives.push({ label: option.label, text: prefix + option.text });
      }
    }
  } else if (!fragment && (mention || canReviseCopy)) {
    const previous = messages.at(-2);
    const priorTask = single?.task || (previous?.role === "user" ? previous.text : "");
    const choices = canReviseCopy && !mention
      ? copyFormats.filter(item => !item.previous.test(priorTask))
      : starter?.alternatives || [];
    for (const option of choices.slice(0, 2)) {
      alternatives.push({ label: option.label, text: text + option.text });
    }
  }
  if (preferred.startsWith(fragment) && fragment !== preferred) return text + preferred.slice(fragment.length);
  const intro = /^(?:请你?|麻烦你?)?(让[他她它])?(?:帮我|给我|为我|我想)?\s*/.exec(fragment)!;
  if (intro[1] && !worker) return "";
  const tail = fragment.slice(intro[0].length);
  if (chief && !mention && !intro[1] && /^招[募聘]/.test(tail)) {
    const staff = staffingSuffix(tail, visible);
    return staff ? text + staff : "";
  }
  const candidates = canReviseCopy ? [action, ...completions, ...revisions] : [action, ...completions];
  const candidate = candidates.find(s => s.startsWith(tail) && s !== tail);
  const suffix = candidate ? candidate.slice(tail.length) : postSuffix(tail);
  return suffix ? text + suffix : "";
}
