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
const specialties = [
  { aliases: ["写文案高手", "文案高手", "写手"], existing: /文案|写手|copywriter|\bwriter\b/i },
  { aliases: ["程序员", "开发工程师"], existing: /程序员|开发工程师|\bcoder\b/i },
  { aliases: ["研究员"], existing: /研究员|研究助手|\bresearcher\b/i },
  { aliases: ["审查员", "代码审查员"], existing: /审查员|代码审查|\breviewer\b/i },
];

function staffingSuffix(tail: string, members: BotProfile[]) {
  const match = /^招募(一?[个位名]|一)?(.*)$/.exec(tail);
  if (!match) return "";
  const [, quantity, role] = match;
  const available = specialties.filter(({ existing }) =>
    !members.some(m => !m.isMain && existing.test(m.name + " " + m.role))
  );
  const label = available.flatMap(item => item.aliases).find(name => name.startsWith(role));
  if (!label || label === role) return "";
  const classifier = quantity === "一" ? "个" : quantity || role ? "" : "一个";
  return classifier + label.slice(role.length);
}

const revisions = [
  ...[120, 200, 500, 80].map(n => "改成" + n + "字以内"),
  ...[30, 60, 15, 90].map(n => "改成" + n + "秒口播稿"),
  "改成长图文，按段落给出配图建议。", "改成适合朋友圈的短文案。", "改成口语化表达，保留关键事实。",
];

// The only text copied into a completion is the user's own typed prefix.
// Chat content selects a template, never a snippet of history or model output.
function starter(profile?: BotProfile) {
  const role = profile ? profile.name + " " + profile.role : "";
  if (writing.test(role)) return writePost;
  if (/数据|分析|运营|analyst/i.test(role)) return analyze;
  if (/代码审查|审查员|reviewer/i.test(role)) return "检查这段代码的边界条件，并列出遗漏的测试。";
  if (/开发|程序员|coder/i.test(role)) return "梳理实现思路，列出需要修改的地方和验证步骤。";
  if (/研究|调研|research/i.test(role)) return "对比几种可行方案，列出依据和仍待确认的问题。";
  return outline;
}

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
    "现在小红书热门的帖子，附上选题依据，无法核实热度时请注明。",
  ].find(s => s.startsWith(partial));
  return ending?.slice(partial.length) || "";
}

/** Full candidate including the exact input prefix, or "" when Tab should do nothing. */
export function suggestBotPrompt({ text, messages, bot, group, members }: SuggestionContext): string {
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
  let action = !mention && !worker && group?.goal?.active
    ? "围绕群目标，梳理当前进度、待解决的问题和下一步分工。"
    : starter(worker || recipient);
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
    const author = worker || recipient;
    canReviseCopy = !!last.text?.trim() && !last.staffedBotId && (last.delegation?.length || 0) <= 1 &&
      writing.test(author.name + " " + author.role);
    if (worker) lead = "让他继续";
  }

  const preferred = lead + action;
  if (preferred.startsWith(fragment) && fragment !== preferred) return text + preferred.slice(fragment.length);
  const intro = /^(?:请你?|麻烦你?)?(让[他她它])?(?:帮我|给我|为我|我想)?\s*/.exec(fragment)!;
  if (intro[1] && !worker) return "";
  const tail = fragment.slice(intro[0].length);
  if (chief && !mention && !intro[1] && tail.startsWith("招募")) {
    const staff = staffingSuffix(tail, visible);
    return staff ? text + staff : "";
  }
  const candidates = canReviseCopy ? [action, ...completions, ...revisions] : [action, ...completions];
  const candidate = candidates.find(s => s.startsWith(tail) && s !== tail);
  const suffix = candidate ? candidate.slice(tail.length) : postSuffix(tail);
  return suffix ? text + suffix : "";
}
