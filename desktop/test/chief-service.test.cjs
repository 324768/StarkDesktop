const test = require("node:test");
const assert = require("node:assert/strict");
const { ChiefService, assignments } = require("../electron/chief-service.cjs");

const dm = { scope: "bot", id: "chief", text: "Prepare a report", defaultModelId: "default" };
const chat = { ...dm, scope: "group", id: "room" };
const research = { botId: "deepseek-bot", task: "Collect figures" };
const review = { botId: "reviewer", task: "Check assumptions" };
const plan = { assignments: [research, review] };
const direct = { assignments: [] };

// Every store, model and event is local to this run. Reads return snapshots as the file store does.
function fixture(hooks = {}) {
  const chief = {
    id: "chief", isMain: true, name: "Chief", role: "Lead", instructions: "Coordinate",
    partNumber: 1, cwd: "/chief", acpSessionId: "chief-dm", reasoningEffort: "high",
  };
  const researcher = {
    id: "deepseek-bot", name: "DeepSeek", role: "Analyst", instructions: "Cite sources",
    acpSessionId: "private-research", modelId: "deepseek-flash", cwd: "/research",
  };
  const reviewer = { id: "reviewer", name: "Reviewer", role: "QA", approvalMode: "auto" };
  const group = {
    id: "room", name: "Team", goal: "Forecast", notice: "Stay on topic", partNumber: 2,
    cwd: "/room", memberIds: ["chief", "deepseek-bot", "reviewer", "private"],
    sessionByBot: { chief: "group-chief", reviewer: "group-reviewer" },
  };
  const team = {
    bots: [chief, researcher, reviewer, { id: "private", name: "Private", isPrivate: true },
      { id: "outside", name: "Outside", role: "Sales" }],
    groups: [group],
  };
  const plans = [], turns = [], events = [], writes = [], ledger = [], reads = [];
  const db = {
    readTeam: () => structuredClone(team),
    readChatLedger: (scope, id, limit) => {
      reads.push([scope, id]);
      return structuredClone(ledger.slice(-limit));
    },
    readMemory: (scope, id) => ({ content: "memory-" + scope + "-" + id }),
    saveBot: patch => Object.assign(team.bots.find(b => b.id === patch.id), patch),
    saveGroup: patch => Object.assign(team.groups.find(g => g.id === patch.id), patch),
    appendChatMessage: (...args) => writes.push(structuredClone(args)),
  };
  const service = new ChiefService({
    root: "/root", db,
    plan: async args => {
      plans.push(args);
      return hooks.plan ? hooks.plan(args) : plan;
    },
    turn: async args => {
      turns.push(args);
      return hooks.turn ? hooks.turn(args) : args.onSession ? "Final" : "Evidence";
    },
    broadcast: (channel, payload) => events.push({ channel, ...structuredClone(payload) }),
  });
  return { service, team, chief, group, researcher, reviewer, plans, turns, events, writes, ledger, reads };
}

test("a single Chief DM runs members in order and persists one streamed Chief answer", async () => {
  const f = fixture({
    turn(args) {
      if (!args.onSession) return args.deepSeekBot ? "25 units" : "Checked";
      args.onSession("new-dm");
      args.onText("Draft");
      return "Complete";
    },
  });
  f.chief.acpSessionId = null;
  const { message, team } = await f.service.run(dm);
  assert.equal(message.error, undefined);
  assert.equal(f.plans.length, 1);
  const [request] = f.plans;
  assert.match(request.system, /\[CHIEF_PLAN\]/);
  assert.equal(request.modelId, "default");
  assert.deepEqual(JSON.parse(request.input).members.map(m => m.id), ["deepseek-bot", "reviewer", "outside"]);
  assert.equal(f.turns.length, 3);
  const [first, second, summary] = f.turns;
  assert.equal(first.text, "[CHIEF_ASSIGNMENT]\nCollect figures");
  assert.equal(first.deepSeekBot, true);
  assert.equal(first.modelId, "deepseek-flash");
  assert.equal(first.cwd, "/research");
  assert.equal(first.approvalMode, "ask");
  assert.match(first.rules, /Cite sources/);
  assert.equal(second.text, "[CHIEF_ASSIGNMENT]\nCheck assumptions");
  assert.equal(second.cwd, "/root");
  assert.equal(second.approvalMode, "auto");
  for (const args of [first, second]) {
    assert.equal(args.sessionId, undefined);
    assert.equal(args.onSession, undefined);
    assert.doesNotMatch(args.rules, /memory-bot-/);
    assert.match(args.rules, /memory-team-team/);
  }
  assert.equal(summary.sessionId, null);
  assert.match(summary.rules, /memory-bot-chief/);
  assert.match(summary.text, /\[CHIEF_SUMMARY\]/);
  const input = JSON.parse(summary.text.split("\n").at(-1));
  assert.equal(input.task, dm.text);
  assert.deepEqual(input.results.map(r => [r.name, r.result]), [["DeepSeek", "25 units"], ["Reviewer", "Checked"]]);
  assert.equal(team.bots[0].acpSessionId, "new-dm");
  assert.equal(f.researcher.acpSessionId, "private-research");
  assert.equal(message.botId, "chief");
  assert.equal(message.text, "Complete");
  assert.deepEqual(message.delegation.map(i => i.status), ["done", "done"]);
  assert.deepEqual(f.writes, [["bot", "chief", message]]);
  assert.ok(f.events.some(e => e.message.streaming && e.message.text === "Draft"));
  assert.ok(f.events.every(e => e.channel === "bot:chief-progress" && e.message.id === message.id));
  assert.equal(f.events.at(-1).message.streaming, false);
  assert.deepEqual(f.service.snapshot(), []);
});

test("one selected member streams and persists its own reply without a Chief rewrite", async () => {
  const f = fixture({
    plan: () => ({ assignments: [review] }),
    turn(args) {
      if (args.onSession) return "Unwanted rewrite";
      args.onText?.("First draft");
      return "Original response";
    },
  });
  Object.assign(f.reviewer, { character: "star", color: "sky" });
  const { message } = await f.service.run(dm);
  assert.equal(f.turns.length, 1);
  assert.equal(message.botName, "Reviewer");
  assert.equal(message.botCharacter, "star");
  assert.equal(message.botColor, "sky");
  assert.equal(message.text, "Original response");
  assert.ok(f.events.some(e => e.message.botId === "reviewer" && e.message.text === "First draft"));
  assert.equal(f.writes[0][2].botId, "reviewer");
});

test("explicit names bypass the planner, including with auto-delegation off, and honor private exclusions", async () => {
  const f = fixture();
  f.chief.autoDelegate = false;
  f.researcher.name = "DeepSeek Bot";
  const { message } = await f.service.run({ ...dm, text: "@DeepSeek Bot 检查销售表" });
  assert.equal(message.botId, "deepseek-bot");
  assert.equal(f.plans.length, 0);
  assert.equal(f.turns[0].text, "[CHIEF_ASSIGNMENT]\n检查销售表");
  const other = await f.service.run({ ...dm, text: "@Private 查账" });
  assert.ok(other.message.error);
  assert.equal(f.turns.length, 1);
});

test("each named worker gets their own instructions and Chief combines the responses", async () => {
  const f = fixture();
  const { message } = await f.service.run({ ...dm, text: "@DeepSeek 计算总数，@Reviewer 检查标题" });
  assert.equal(f.plans.length, 0);
  assert.equal(f.turns.length, 3);
  assert.equal(f.turns[0].text, "[CHIEF_ASSIGNMENT]\n计算总数");
  assert.equal(f.turns[1].text, "[CHIEF_ASSIGNMENT]\n检查标题");
  assert.equal(message.botId, "chief");
  assert.equal(message.text, "Final");
});

test("an explicit Chief review is honored even when just one member executes", async () => {
  const f = fixture({ plan: () => ({ assignments: [review] }) });
  const { message } = await f.service.run({ ...dm, text: "请检查标题，最后由 Chief 汇总" });
  assert.equal(message.botId, "chief");
  assert.equal(f.turns.length, 2);
  assert.match(f.turns[1].text, /Evidence/);
});

test("distinguish the worker's own summary from asking Chief to review the work", async () => {
  const f = fixture();
  const worker = await f.service.run({ ...dm, text: "@Reviewer 请总结这段话" });
  assert.equal(worker.message.botId, "reviewer");
  const lead = await f.service.run({ ...chat, text: "＠Reviewer 拟标题，Chief 汇总给我" });
  assert.equal(lead.message.botId, "chief");
  assert.equal(f.plans.length, 0);
  assert.equal(f.turns.length, 3);
  const mixed = fixture();
  await mixed.service.run({ ...dm, text: "请@DeepSeek 统计，@Reviewer 审核" });
  assert.deepEqual(mixed.turns.slice(0, 2).map(t => t.text), ["[CHIEF_ASSIGNMENT]\n统计", "[CHIEF_ASSIGNMENT]\n审核"]);
});

test("Chief can review the direct answer immediately preceding the request", async () => {
  const f = fixture({ plan: () => direct });
  const { message } = await f.service.run({ ...dm, text: "@Reviewer 写标题" });
  f.ledger.push(message);
  await f.service.run({ ...dm, text: "你亲自评价一下上一版" });
  assert.match(f.turns.at(-1).text, /Evidence/);
  f.ledger.push({role:"part-divider",partNumber:2});
  await f.service.run({ ...dm, text: "评价一下" });
  assert.doesNotMatch(f.turns.at(-1).text, /Evidence/);
});

test("a member becoming private during execution cannot pass results to Chief", async () => {
  const f = fixture({ turn(args) {
    if (args.deepSeekBot) { f.researcher.isPrivate = true; return "WITHDRAWN"; }
    return "ok";
  } });
  await f.service.run(chat);
  assert.doesNotMatch(JSON.stringify([f.turns, f.events, f.writes]), /WITHDRAWN/);
});

test("even a failed summary cannot save or broadcast old work to a new part", async () => {
  const f = fixture({ turn(args) {
    if (args.onSession) { f.group.partNumber++; throw Error("failed"); }
    return "OLD_RESULT";
  } });
  const { message } = await f.service.run(chat);
  assert.equal(f.writes.length, 0);
  assert.ok(message.discarded);
  assert.doesNotMatch(JSON.stringify(f.events.at(-1)), /OLD_RESULT/);
});

test("failed individual work is reported under the correct name without fabricated output", async () => {
  const f = fixture({ plan: () => ({ assignments: [review] }), turn() { throw Error("no access"); } });
  const { message } = await f.service.run(dm);
  assert.equal(message.botId, "reviewer");
  assert.equal(message.text, "");
  assert.match(message.error, /no access/);
  assert.equal(f.turns.length, 1);
});

test("a group uses its own workspace, membership, part history and session map", async () => {
  const f = fixture({
    turn({ onSession }) {
      if (!onSession) return "Evidence";
      f.group.sessionByBot.reviewer = "concurrent-update";
      onSession("new-group-chief");
      return "Final";
    },
  });
  delete f.group.sessionByBot.chief;
  f.ledger.push(
    { role: "user", text: "Old part" }, { role: "part-divider", partNumber: 2 },
    { role: "bot", botName: "Reviewer", text: "Previous answer" },
    { role: "bot", text: "Bad answer", error: "failed" }, { role: "user", text: chat.text },
  );
  const { message } = await f.service.run(chat);
  assert.equal(message.error, undefined);
  const input = JSON.parse(f.plans[0].input);
  assert.deepEqual(input.recent, [{ from: "Reviewer", text: "Previous answer" }]);
  assert.equal(input.goal, f.group.goal);
  assert.deepEqual(input.members.map(m => m.id), ["deepseek-bot", "reviewer"]);
  assert.deepEqual(f.reads, [["group", "room"]]);
  for (const args of [f.plans[0], ...f.turns]) assert.equal(args.cwd, "/room");
  for (const args of f.turns) {
    assert.match(args.rules, /memory-group-room/);
    assert.doesNotMatch(args.rules, /memory-bot-/);
    assert.doesNotMatch(args.text, /Old part|Bad answer/);
  }
  assert.doesNotMatch(f.turns[0].text, /Previous answer/);
  assert.match(f.turns.at(-1).text, /Previous answer/);
  assert.equal(f.turns.at(-1).sessionId, undefined);
  assert.deepEqual(f.group.sessionByBot, { chief: "new-group-chief", reviewer: "concurrent-update" });
  assert.equal(f.chief.acpSessionId, "chief-dm");
  assert.deepEqual(f.writes, [["group", "room", message]]);
});

test("a simple question is answered directly, including a fenced empty plan", async () => {
  const fence = "\x60\x60\x60";
  const f = fixture({ plan: () => fence + "json\n" + JSON.stringify(direct) + "\n" + fence });
  const { message } = await f.service.run({ ...dm, text: "Hello" });
  assert.equal(f.plans.length, 1);
  assert.deepEqual(f.turns.map(t => t.text), ["Hello"]);
  assert.equal(f.turns[0].sessionId, "chief-dm");
  assert.equal(message.text, "Final");
  assert.deepEqual(message.delegation, []);
});

test("opting out or having no eligible member skips planning", async () => {
  for (const configure of [
    f => { f.group.autoDelegate = false; },
    f => { f.group.memberIds = ["chief", "private"]; },
  ]) {
    const f = fixture();
    configure(f);
    await f.service.run(chat);
    assert.equal(f.plans.length, 0);
    assert.deepEqual(f.turns.map(t => t.sessionId), ["group-chief"]);
  }
});

test("only a Chief conversation can start delegation", async () => {
  const f = fixture();
  f.group.memberIds = ["reviewer"];
  for (const input of [chat, { ...dm, id: "reviewer" }, { ...dm, scope: "team" }, { ...dm, text: " " }]) {
    await assert.rejects(f.service.run(input));
  }
  assert.deepEqual([f.plans, f.turns, f.writes, f.reads], [[], [], [], []]);
});

test("reject the entire plan before executing any item on a bad format, duplicate or ineligible ID", async () => {
  const invalid = [research, { ...review, task: " " }, { ...review, task: 5 },
    { ...review, task: "a".repeat(12001) }, null,
    ...["chief", "outside", "private", "unknown"].map(botId => ({ ...review, botId }))];
  for (const raw of ["malformed", null, {}, { assignments: {} },
    ...invalid.map(item => ({ assignments: [research, item] }))]) {
    const f = fixture({ plan: () => raw });
    const { message } = await f.service.run(chat);
    assert.ok(message.error);
    assert.deepEqual(message.delegation, []);
    assert.deepEqual(f.turns, []);
  }
  assert.equal(assignments({ assignments: [{ ...review, task: "  check  " }] }, [{ id: "reviewer" }])[0].task, "check");
});

test("newly private, removed or disabled members are rechecked before each assignment", async () => {
  for (const change of [
    f => { f.reviewer.isPrivate = true; },
    f => { f.group.memberIds = ["chief", "deepseek-bot"]; },
    f => { f.group.autoDelegate = false; },
  ]) {
    const f = fixture({ turn(args) { if (args.deepSeekBot) change(f); return "Response"; } });
    const { message } = await f.service.run(chat);
    assert.deepEqual(f.turns.map(t => t.sessionId), [undefined, "group-chief"]);
    assert.deepEqual(message.delegation.map(i => i.status), ["done", "failed"]);
    assert.match(message.error, /Reviewer/);
  }
});

test("a planner outage does not silently run the entire task as Chief or block a retry", async () => {
  const f = fixture({
    plan() {
      if (f.plans.length === 1) throw new Error("Planner unavailable");
      return direct;
    },
  });
  const { message } = await f.service.run(dm);
  assert.match(message.error, /Planner unavailable/);
  assert.deepEqual(f.turns, []);
  assert.deepEqual(f.service.snapshot(), []);
  assert.equal((await f.service.run(dm)).message.text, "Final");
});

test("cancelling an in-flight worker stops only this conversation and releases the busy state", async () => {
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  const f = fixture({
    plan: ({ cwd }) => cwd === "/room" ? direct : plan,
    turn(args) {
      if (!args.deepSeekBot) return "Group answer";
      started.resolve(args.signal);
      return finish.promise;
    },
  });
  const running = f.service.run(dm);
  const signal = await started.promise;
  assert.deepEqual(f.service.snapshot()[0].message.delegation.map(i => i.status), ["running", "pending"]);
  await assert.rejects(f.service.run(dm));
  assert.equal((await f.service.run(chat)).message.text, "Group answer");
  assert.equal(f.service.stop("group", "room").stopped, false);
  assert.equal(signal.aborted, false);
  assert.equal(f.service.stop("bot", "chief").stopped, true);
  assert.equal(signal.aborted, true);
  finish.resolve("Late result");
  const { message } = await running;
  assert.match(message.error, /停止/);
  assert.deepEqual(message.delegation.map(i => i.status), ["cancelled", "cancelled"]);
  assert.doesNotMatch(message.text, /Late result/);
  assert.equal(f.turns.length, 2);
  assert.deepEqual(f.service.snapshot(), []);
  assert.equal(f.service.stop("bot", "chief").stopped, false);
});

test("worker errors are redacted, remaining members still run and Chief gets bounded evidence", async () => {
  const f = fixture({
    turn(args) {
      if (args.deepSeekBot) throw new Error("sk-fixture-key Bearer fixture-token /t/" + "a".repeat(32));
      return args.onSession ? "Partial" : "b".repeat(17000);
    },
  });
  const { message } = await f.service.run(dm);
  assert.deepEqual(message.delegation.map(i => i.status), ["failed", "done"]);
  assert.match(message.error, /DeepSeek/);
  const summary = f.turns.at(-1).text;
  assert.doesNotMatch(JSON.stringify([f.events, f.writes, summary]), /fixture-key|fixture-token|a{32}/);
  assert.equal(JSON.parse(summary.split("\n").at(-1)).results[1].result.length, 16000);
  assert.equal(message.delegation[1].result.length, 17000);
});

test("when summarization fails, the answer retains real output and identifies missing results", async () => {
  const f = fixture({
    turn(args) {
      if (args.onSession) throw new Error("Summary unavailable");
      return args.deepSeekBot ? "Actual findings" : "   ";
    },
  });
  const { message } = await f.service.run(chat);
  assert.match(message.error, /Summary unavailable/);
  assert.match(message.text, /Actual findings/);
  assert.match(message.text, /Reviewer/);
  assert.deepEqual(message.delegation.map(i => i.status), ["done", "failed"]);
  assert.equal(f.writes[0][2].text, message.text);
});

test("workspace changes during planning invalidate the old plan", async () => {
  const f = fixture({ plan() { f.group.cwd = "/changed"; return plan; } });
  const { message } = await f.service.run(chat);
  assert.ok(message.error);
  assert.deepEqual(f.turns, []);
});

test("removing Chief from the group stops pending work and skips summary", async () => {
  const f = fixture({ turn() { f.group.memberIds = ["reviewer"]; return "Evidence"; } });
  const { message } = await f.service.run(chat);
  assert.ok(message.error);
  assert.equal(f.turns.length, 1);
  assert.ok(message.discarded);
  assert.equal(f.writes.length, 0);
  assert.equal(message.delegation.length, 0);
});

test("starting a new part during summary must not restore the old Chief session", async () => {
  const f = fixture({
    plan: () => direct,
    turn({ onSession }) {
      f.group.partNumber++;
      f.group.sessionByBot = {};
      onSession("obsolete");
      return "Old answer";
    },
  });
  delete f.group.sessionByBot.chief;
  const { message } = await f.service.run(chat);
  assert.ok(message.error);
  assert.deepEqual(f.group.sessionByBot, {});
  assert.doesNotMatch(message.text, /Old answer/);
});

test("a resumed Chief summary cannot deliver an old answer into the next part", async () => {
  const f = fixture({
    plan: () => direct,
    turn() {
      f.group.partNumber++;
      f.group.sessionByBot = {};
      return "Stale reply";
    },
  });
  const { message } = await f.service.run(chat);
  assert.ok(message.error);
  assert.doesNotMatch(message.text, /Stale reply/);
});
