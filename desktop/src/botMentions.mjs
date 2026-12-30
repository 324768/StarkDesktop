// Shared between the composer and the Electron dispatcher. Always match
// against the current roster, never trust a member ID supplied by a model.
const everyone = ["所有人", "全体", "all", "everyone"];
const asciiWord = /[a-z0-9_.+-]/i;

export function wantsChiefReview(text) {
  return /(?:最后|然后|再由|(?:chief|主控|你亲自))\s*(?:请|让|由)?\s*(?:你|chief|主控)?\s*(?:来|负责|统一|亲自)?\s*(?:汇总|总结|核对|把关|审核|复核)/i.test(text);
}

export function parseBotMentions(text, members) {
  const targets = [];
  const matches = [];
  let all = false;
  const result = { targets, all, cleanText: text.trim(), matches };
  if (!/[@＠]/.test(text)) return result;
  const publicMembers = members.filter(m => m.name?.trim() && !m.isPrivate);
  const names = [...new Set([...publicMembers.map(m => m.name.trim().toLowerCase()), ...everyone])]
    .sort((a, b) => b.length - a.length);
  // Keep the source offsets, even for code containing newlines or emoji.
  const scan = text.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)|\x60[^\x60\n]*(?:\x60|$)/g, part => " ".repeat(part.length));
  const invalid = error => ({ ...result, targets: [], error });
  let end = 0;
  let unresolved = false;
  for (const mark of scan.matchAll(/[@＠]/g)) {
    const start = mark.index;
    if (start < end || (start && asciiWord.test(scan[start - 1]))) continue;
    const tail = scan.slice(start + 1, start + 2 + (names[0]?.length || 0)).toLowerCase();
    const name = names.find(n => tail.startsWith(n) &&
      !(asciiWord.test(n.at(-1)) && asciiWord.test(tail[n.length] || "")));
    if (!name) {
      if (/^chief(?:\s|[，,。:：]|$)/i.test(scan.slice(start + 1))) continue;
      if (/^(?:请|请让|麻烦|让|叫|交给)?$/.test(text.slice(0, start).trim()))
        return invalid("未找到这位成员，请从 @ 列表中选择。");
      unresolved = true;
      continue;
    }
    end = start + name.length + 1;
    const isAll = everyone.includes(name);
    const selected = isAll ? publicMembers : publicMembers.filter(m => m.name.trim().toLowerCase() === name);
    if (!isAll && selected.length > 1) return invalid("有重名成员，请先给其中一位改名。");
    if (!selected.length) return invalid("当前没有可以点名的成员。");
    for (const member of selected) {
      if (!targets.some(t => t.id === member.id)) targets.push(member);
    }
    all ||= isAll;
    matches.push({ start, end, ids: selected.map(m => m.id) });
  }
  if (!matches.length) return result;
  if (unresolved) return invalid("有未识别的 @ 成员，请从列表重新选择。");
  let cleanText = "", from = 0;
  for (const match of matches) {
    cleanText += text.slice(from, match.start);
    from = match.end;
  }
  cleanText = (cleanText + text.slice(from)).replace(/^[\s,，、:：]+/, "").trim();
  return { targets, all, cleanText, matches };
}
