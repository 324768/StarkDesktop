const test = require("node:test");
const assert = require("node:assert/strict");
const { parseBotMentions } = require("../src/botMentions.mjs");

const members = [
  { id: "a", name: "文案" }, { id: "b", name: "文案高手" },
  { id: "d", name: "DeepSeek Bot" }, { id: "x", name: "Private", isPrivate: true },
];

test("mention parsing respects longest names, spaces, fullwidth @ and deduplication", () => {
  const result = parseBotMentions("＠文案高手  @deepseek bot @文案高手，写一篇帖子", members);
  assert.deepEqual(result.targets.map(b => b.id), ["b", "d"]);
  assert.equal(result.cleanText, "写一篇帖子");
  assert.equal(result.all, false);
  assert.equal(parseBotMentions("请@文案高手写三条标题", members).targets[0].id, "b");
  assert.deepEqual(parseBotMentions("@所有人 给个建议", members).targets.map(b => b.id), ["a", "b", "d"]);
});

test("do not mention through email, code, prefix matches or private and ambiguous names", () => {
  for (const s of ["\x60@文案高手\x60", "foo@DeepSeek Bot", "foo@all.io", "\x60\x60\x60\n@所有人\n\x60\x60\x60", "显示 @alliance"]) {
    assert.deepEqual(parseBotMentions(s, members).targets, []);
  }
  assert.ok(parseBotMentions("@Private 写一条", members).error);
  for (const text of ["@文案高手 写标题，@Private 整理预算", "请@已删除 查账", "@失效 写标题 @文案 复核"]) {
    const result = parseBotMentions(text, members);
    assert.ok(result.error);
    assert.deepEqual(result.targets, []);
  }
  assert.ok(parseBotMentions("@不存在 帮我", members).error);
  assert.ok(parseBotMentions("@文案高手 标题", [...members, {id:"second", name:"文案高手"}]).error);
  assert.deepEqual(parseBotMentions("@Chief 你好", members).targets, []);
});
