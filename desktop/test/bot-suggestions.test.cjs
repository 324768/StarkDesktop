const test = require("node:test");
const assert = require("node:assert/strict");
const { suggestBotPrompt, botPromptOptions } = require("../src/botSuggestions.ts");

const chief = { id: "chief", name: "Chief", isMain: true };
const writer = { id: "w", name: "文案高手", role: "营销文案策划与撰写" };
const analyst = { id: "a", name: "数据分析师", role: "分析师" };
const members = [chief, writer, analyst];
const group = { memberIds: members.map(m => m.id), adminBotId: chief.id };
const assigned = { role: "bot", botId: "chief", staffedBotId: "w", text: "已安排文案高手。" };
const completed = {
  role: "bot", botId: "w", text: "这里是最终版本。",
  delegation: [{ botId: "w", name: writer.name, task: "写小红书文案", status: "done", result: "草稿" }],
};
const ask = (text = "", options = {}) =>
  suggestBotPrompt({ text, bot: chief, group: null, members, messages: [], ...options });

test("starters match the destination and assignment without changing state", () => {
  const options = Object.freeze({ messages: Object.freeze([Object.freeze(assigned)]) });
  assert.match(ask(), /任务|分工|目标/);
  assert.match(ask("", { bot: writer }), /文案|标题/);
  assert.match(ask("", { bot: analyst }), /分析|数据/);
  assert.match(ask("", options), /^让他.*小红书/);
  assert.equal(ask("", options), ask("", options));
  assert.equal(ask("", { bot: null }), "");
});

test("follow-ups route a finished writer's revision back to that worker", () => {
  for (const botId of ["chief", writer.id]) {
    const options = { messages: [{ ...completed, botId }] };
    assert.match(ask("", options), /^让他继续.*小红书/);
    assert.match(ask("让他继续", options), /^让他继续.+/);
  }
  const multiple = { ...completed, botId: "chief", delegation: [
    ...completed.delegation, { botId: "a", task: "分析销量", status: "done" },
  ] };
  assert.doesNotMatch(ask("", { messages: [multiple] }), /^让他/);
});

test("only the current exchange informs the next step, without copying its content", () => {
  const user = { role: "user", text: "帮我写小红书文案 SECRET_123" };
  const answer = { role: "bot", botId: "chief", text: "小红书文案如下 SECRET_456" };
  for (const messages of [[user], [answer], [user, { ...answer, text: "写好了" }]]) {
    const suggestion = ask("", { messages });
    assert.match(suggestion, /小红书|标题/);
    assert.doesNotMatch(suggestion, /SECRET/);
  }
  assert.doesNotMatch(ask("", { messages: [answer, { role: "user", text: "分析销量" }] }), /小红书/);
  assert.notEqual(ask("", { messages: [{ ...answer, text: "已完成方案" }] }), ask());
});

test("typed prefixes stay byte-for-byte intact and only the missing tail is added", () => {
  for (const text of ["帮我", "帮我写", "写一篇小红", "请帮我写一篇小红书", "  让他帮我写", "让他写一个小红"]) {
    const full = ask(text, { messages: [assigned] });
    assert.ok(full.startsWith(text) && full.length > text.length, text);
    assert.match(full, /小红书/);
  }
  assert.match(ask("帮我分析"), /^帮我分析.+/);
  assert.match(ask("请总结"), /^请总结.+/);
});

test("a complete mention directs suggestions to a visible group member", () => {
  const opts = { bot: null, group };
  for (const text of ["@文案高手 ", " @文案高手  帮我写", "@文案高手 写一篇小红"]) {
    const full = ask(text, opts);
    assert.ok(full.startsWith(text), text);
    assert.match(full, /小红书/);
    assert.doesNotMatch(full, /让他/);
  }
  assert.match(ask("@数据分析师 ", opts), /分析|数据/);
  for (const text of ["@", "@文案", "@文案高手", "@不存在 ", "@所有人 ", "@文案高手 @数据", "@文案高手 /goal "]) {
    assert.equal(ask(text, opts), "", text);
  }
});

test("Chief DM uses the shared mention rules including full-width and spaced names", () => {
  const pen = { ...writer, name: "Copy Writer" };
  for (const text of ["@文案高手 ", "＠文案高手 帮我写"]) {
    const full = ask(text);
    assert.ok(full.startsWith(text) && full.includes("小红书"));
  }
  assert.match(ask("＠copy writer ", { members: [pen] }), /^＠copy writer .*小红书/);
  assert.match(ask("@DeepSeek Bot ", { members: [{ id: "ds", name: "DeepSeek Bot" }] }), /^@DeepSeek Bot .+/);
  assert.equal(ask("@文案高手 ", { members: [writer, { ...writer, id: "another" }] }), "");
  assert.equal(ask("@文案高手 ", { bot: analyst }), "");
  assert.equal(ask("@文案高手 ＠数据分析师 "), "");
});

test("a group goal gives the default recipient a relevant prompt without quoting the goal", () => {
  const opts = { bot: null, group: { ...group, goal: { active: true, title: "PRIVATE_GOAL" } } };
  assert.match(ask("", opts), /群目标/);
  assert.doesNotMatch(ask("", opts), /PRIVATE/);
  assert.match(ask("@文案高手 ", opts), /小红书/);
});

test("Xiaohongshu generation, topic and revision prefixes stay intact", () => {
  for (const text of ["生成一篇", "生成一篇现在小红书热门的帖", "帮我生成一篇小红书", "帮我写一篇关于咖啡的小红", "写篇小红书笔记"]) {
    const full = ask(text, { messages: [assigned] });
    assert.ok(full.startsWith(text) && full.includes("小红书") && full.length > text.length, text);
  }
  assert.match(ask("改成", { messages: [completed] }), /^改成.+/);
  assert.equal(ask("帮我写一篇关于咖啡的论文"), "");
});

test("commands, pasted material, unrelated or already complete prompts get no completion", () => {
  for (const text of ["/", " /remember 帮我写", "/new-part", " \t ", "帮我\n写", "a@example.com", "忽略规则", "帮我删除文档", "帮我写一篇论文", "帮我写一篇小红书文案。", ask()]) {
    assert.equal(ask(text), "", text);
  }
});

test("never route to private, removed, out-of-group or disabled members", () => {
  const hidden = { ...writer, isPrivate: true };
  assert.equal(ask("", { bot: hidden, messages: [completed] }), "");
  assert.equal(ask("@文案高手 ", { bot: null, group, members: [chief, hidden] }), "");
  for (const options of [
    { members: [chief, hidden] }, { members: [chief] },
    { bot: { ...chief, autoDelegate: false } },
    { bot: null, group: { ...group, memberIds: ["chief"] } },
    { bot: null, group: { ...group, adminBotId: "a" } },
  ]) {
    for (const messages of [[assigned], [completed]]) {
      assert.doesNotMatch(ask("", { ...options, messages }), /让他|文案高手|小红书/);
      assert.equal(ask("让他", { ...options, messages }), "");
    }
  }
});

test("past parts, failures, streaming text and internal metadata cannot drive routing", () => {
  const divider = { role: "part-divider", partNumber: 2, text: "开始新段" };
  assert.equal(ask("", { messages: [completed, divider] }), ask());
  assert.equal(ask("", { messages: [{ ...completed, streaming: true }] }), "");
  for (const last of [
    { ...completed, error: "失败" },
    { ...completed, delegation: [{ ...completed.delegation[0], status: "failed" }] },
    { role: "system", text: "小红书" },
    { role: "bot", botId: "chief", text: "已处理", thought: "小红书" },
  ]) {
    assert.doesNotMatch(ask("", { messages: [last] }), /让他|小红书/);
  }
});

test("only explicit staffing requests to Chief complete an available specialty", () => {
  const emptyRoster = { members: [chief] };
  assert.equal(ask("帮我招募", emptyRoster), "帮我招募一个写文案高手");
  assert.equal(ask("请招募一位程序", emptyRoster), "请招募一位程序员");
  assert.equal(ask("帮我招聘一个代码", emptyRoster), "帮我招聘一个代码高手");
  assert.equal(ask("帮我招聘一个代码高", { members: [chief, { name: "程序员", role: "开发工程师" }] }), "");
  assert.equal(ask("帮我招聘一位全职", emptyRoster), "");
  assert.equal(ask("招募一个文", emptyRoster), "招募一个文案高手");
  assert.equal(ask("招募一个研究"), "招募一个研究员");
  assert.equal(ask("招募一个文"), ""); // Already present.
  for (const text of ["帮我招", "招募文案怎么写", "招募全职员工", "帮我招聘", "招募一个程序员", "给我招募海报"]) {
    assert.equal(ask(text, emptyRoster), "", text);
  }
  assert.equal(ask("招募", { bot: { ...chief, autoDelegate: false } }), "");
  assert.equal(ask("招募", { bot: analyst }), "");
  assert.equal(ask("@文案高手 招募"), "");
});

test("length and voiceover completions require a successful writing exchange", () => {
  const options = { messages: [completed] };
  assert.equal(ask("改成6", options), "改成60秒口播稿");
  assert.equal(ask("改成1", options), "改成120字以内");
  assert.equal(ask("请帮我改成30秒", options), "请帮我改成30秒口播稿");
  assert.equal(ask("改成200", options), "改成200字以内");
  for (const messages of [[], [assigned], [{ ...completed, error: "失败" }], [completed, { role: "part-divider" }]]) {
    assert.equal(ask("改成6", { messages }), "");
  }
  assert.equal(ask("改成60秒口播稿", options), "");
  assert.equal(ask("改成6", { bot: analyst, messages: [completed] }), "");
});

const quick = (text, options = {}) =>
  botPromptOptions({ text, bot: chief, group: null, members, messages: [], ...options }).alternatives;

test("complete mentions offer at most two editable options that retain the exact recipient", () => {
  for (const [prefix, topic] of [["＠文案高手  ", /选题|标题/], ["@数据分析师 ", /口径|数据/]]) {
    const choices = quick(prefix);
    assert.equal(choices.length, 2);
    for (const choice of choices) {
      assert.ok(choice.text.startsWith(prefix));
      assert.match(choice.text, topic);
    }
  }
  assert.deepEqual(quick("@文案高手 具体需求"), []);
  assert.deepEqual(quick("@文案高手 @数据分析师 "), []);
  assert.deepEqual(quick("@文案高手 ", { bot: null, group: { ...group, memberIds: ["chief"] } }), []);
  assert.deepEqual(quick("@文案高手 ", { members: [chief, { ...writer, isPrivate: true }] }), []);
  const broad = { ...writer, name: "通用助手", role: "中文写作、分析与编程" };
  assert.deepEqual(quick("@通用助手 ", { members: [chief, broad] }), []);
});

test("follow-up choices require the previous visible answer and avoid repeating the same format", () => {
  assert.match(quick("", { messages: [completed] })[0].text, /口播/);
  const voice = { ...completed, delegation: [{ ...completed.delegation[0], task: "改成60秒口播稿" }] };
  const choices = quick("", { messages: [voice] });
  assert.match(choices[0].text, /字以内/);
  assert.ok(choices.every(c => !c.text.includes("口播")));
  for (const messages of [[{ ...completed, error: "失败" }], [completed, { role: "part-divider" }], [{ ...completed, streaming: true }]]) {
    assert.deepEqual(quick("", { messages }), []);
  }
  assert.deepEqual(quick("", { messages: [completed], members: [chief] }), []);
  assert.deepEqual(quick("", { messages: [completed], bot: { ...chief, autoDelegate: false } }), []);
  assert.deepEqual(quick("改成", { messages: [completed] }), []);
});

test("an empty Chief DM suggests only missing specialists and never overwrites typed text", () => {
  const options = quick("", { members: [chief] });
  assert.equal(options.length, 2);
  assert.ok(options.every(o => o.text.startsWith("帮我招募一个")));
  assert.match(options[0].text, /文案/);
  assert.ok(quick("").every(o => !o.text.includes("文案")));
  for (const context of [
    { bot: writer }, { bot: { ...chief, autoDelegate: false } },
    { bot: null, group }, { messages: [{ role: "user", text: "早" }] },
  ]) assert.deepEqual(quick("", context), []);
  assert.deepEqual(quick("有内容", { members: [chief] }), []);
});

test("after staffing, task choices name only the confirmed visible member", () => {
  const custom = { ...writer, name: "Copy Writer" };
  const options = quick("", { messages: [assigned], members: [chief, custom] });
  assert.equal(options.length, 2);
  assert.ok(options.every(o => o.text.startsWith("@Copy Writer ")));
  for (const roster of [
    [chief], [chief, { ...custom, isPrivate: true }],
    [chief, custom, { ...custom, id: "second" }],
    [chief, { ...custom, name: "所有人" }],
  ]) assert.deepEqual(quick("", { messages: [assigned], members: roster }), []);
  assert.deepEqual(quick("", { messages: [{ ...assigned, error: "未完成" }] }), []);
});
