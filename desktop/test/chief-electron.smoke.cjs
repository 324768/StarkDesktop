// Windows opt-in integration test. Run after npm run build. Set STARK_BACKEND_BIN
// and, if Playwright isn't installed locally, STARK_PLAYWRIGHT_CORE. No real keys.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");
const { _electron } = require(process.env.STARK_PLAYWRIGHT_CORE || "playwright-core");

const root = path.resolve(__dirname, "..");
const models = ["smoke-chief", "smoke-analyst", "smoke-writer", "smoke-switch", "smoke-race", "smoke-title"];
const defaultRule = "DESKTOP_DEFAULT_SMOKE_3951";
const userRule = "CLIENT_RULE_SMOKE_7195";
const sentinel = "PRIVATE_DATA_MUST_NOT_LEAVE_0827";
const group = "Planning board";
const plan = {
  assignments: [{ botId: "analyst", task: "A" }, { botId: "writer", task: "B" }],
};

function prepare(home, baseUrl) {
  const workspace = path.join(home, "workspace");
  const profile = path.join(home, ".stark");
  const bots = path.join(profile, "bots");
  const chats = path.join(bots, "chats");
  const privateMemory = path.join(bots, "memory", "bots", "deepseek-bot");
  const grok = path.join(home, ".grok");
  for (const dir of [workspace, chats, privateMemory, grok]) fs.mkdirSync(dir, { recursive: true });
  const save = (file, data) => fs.writeFileSync(file, JSON.stringify(data) + "\n");
  save(path.join(profile, "providers.json"), {
    activeProviderId: "smoke",
    providers: [{
      id: "smoke", name: "Local smoke", kind: "custom", apiBackend: "chat_completions",
      baseUrl, models, apiKey: "local-fixture", authMode: "api_key",
      modelContextWindows: process.argv.includes("--workspace") ? undefined : { "smoke-writer": 512000 },
    }, ...(process.argv.includes("--models") ? [{
      id: "deepseek", name: "DeepSeek", kind: "deepseek", apiBackend: "chat_completions",
      baseUrl: baseUrl.replace("/v1", "/ds"), models: ["deepseek-flash", "deepseek-v4-pro"],
      authMode: "api_key", apiKey: "ds-fixture",
    }] : []), ...(process.argv.includes("--workspace") ? [{
      id: "stark-quick-openai", name: "GPT Fixture", kind: "custom", quickId: "openai",
      apiBackend: "chat_completions", baseUrl, models: ["gpt-5.4-mini", "gpt-6.3-astra"],
      authMode: "none", sealedKey: "unused-fixture",
    }] : [])],
  });
  fs.writeFileSync(path.join(grok, "config.toml"), '[models]\ndefault = "smoke-chief"\nsession_summary = "smoke-title"\n');
  save(path.join(profile, "desktop-state.json"), {
    projects: [workspace], appLanguage: "zh-CN", customInstructions: defaultRule, approvalMode: "ask",
  });
  const roster = [
    ["chief", "Chief"], ["analyst", "Analyst"], ["writer", "Writer"], ["deepseek-bot", sentinel],
  ].map(([id, name]) => ({
    id, name, role: name, instructions: "Role " + name, isMain: id === "chief", isPrivate: id === "deepseek-bot",
    color: "deepseek", character: "star", cwd: workspace, acpSessionId: null,
    modelId: "smoke-" + id, approvalMode: "ask", partNumber: 1,
  }));
  save(path.join(bots, "team.json"), {
    version: 2, bots: roster,
    groups: [{
      id: "board", name: group, memberIds: ["chief", "analyst", "writer"], adminBotId: "chief",
      cwd: workspace, sessionByBot: {}, todos: [], partNumber: 1,
    }],
  });
  fs.writeFileSync(path.join(privateMemory, "MEMORY.md"), sentinel);
  for (const id of ["analyst", "writer", "deepseek-bot"]) {
    save(path.join(chats, "bot-" + id + ".jsonl"), { role: "user", id: "prior", text: sentinel });
  }
  return workspace;
}

function text(message) {
  const content = message?.content;
  return Array.isArray(content) ? content.map(part => part.text || "").join("\n") : String(content || "");
}

function completion(res, model, answer, stream, usage) {
  const base = { id: "chatcmpl-fixture", created: Math.floor(Date.now() / 1000), model };
  const message = { role: "assistant", content: answer };
  if (!stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      ...base, object: "chat.completion", choices: [{ index: 0, message, finish_reason: "stop" }],
    }));
    return;
  }
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  for (const [delta, finish_reason] of [
    [{ role: "assistant", content: answer.slice(0, 3) }, null],
    [{ content: answer.slice(3) }, null],
    [{}, "stop"],
  ]) {
    const event = { ...base, usage: finish_reason ? usage : undefined,
      object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] };
    res.write("data: " + JSON.stringify(event) + "\n\n");
  }
  res.end("data: [DONE]\n\n");
}

function localModel() {
  const requests = [];
  const failures = [];
  const fixture = { requests, failures, hold: false };
  fixture.server = http.createServer(async (req, res) => {
    try {
      if (req.url === "/stark-browser") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end('<title>本地浏览器测试</title><link rel="icon" href="data:,"><p>仅本机测试</p>');
      }
      if (req.url === "/favicon.ico") { res.writeHead(204); return res.end(); }
      if (req.url === "/api/usage/token/") {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ data: { total_available: 1500000, total_used: 500000 } }));
      }
      if (req.url === "/v1/models") {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ data: models.map(id => ({ id })) }));
      }
      const ds = process.argv.includes("--models") && req.url === "/ds/chat/completions";
      if (!ds) assert.equal(req.url, "/v1/chat/completions");
      const chunks = [];
      for await (const bytes of req) chunks.push(bytes);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const raw = JSON.stringify(body);
      if (raw.includes(sentinel)) failures.push("Private member, memory or other chat reached a request");
      const { model, messages, stream } = body;
      if (ds) {
        assert.ok(["deepseek-flash", "deepseek-v4-pro"].includes(model));
        assert.equal(req.headers.authorization, "Bearer ds-fixture");
        assert.ok(!raw.includes("ORIGINAL_PROVIDER_ONLY"), "prior history crossed providers");
      } else {
        assert.ok(!raw.includes("DEEPSEEK_ONLY"), "DeepSeek history crossed providers");
        assert.ok(models.includes(model), "unrecognized model");
      }
      if (model === "smoke-title") return completion(res, model, "Smoke", stream);
      const system = messages.filter(m => m.role === "system" || m.role === "developer").map(text).join("\n");
      // ACP may append MCP status reminders to the user query and request separate
      // dashboard and session titles using the same model after every turn.
      const last = text(messages.findLast(m => m.role === "user"));
      if (system.startsWith("You are Freedive in Stark on Windows.")) {
        const { steps } = JSON.parse(last);
        const action = [
          { op: "windows" }, { op: "inspect", hwnd: "731" },
          { op: "click", hwnd: "731", id: steps[1]?.result?.controls[0].id }, { op: "done", text: "测试按钮已点击" },
        ][steps.length];
        assert.ok(action);
        requests.push({ phase: "FREEDIVE", op: action.op });
        return completion(res, model, JSON.stringify(action), stream);
      }
      if (system.startsWith("Write an ultra-short dashboard line") ||
          last.startsWith("<system-reminder>Generate a session title")) {
        return completion(res, model, "Smoke", stream);
      }
      const latest = text(messages.findLast(m => m.role === "user" && !text(m).startsWith("<system-reminder>")));
      const phase = latest.match(/\[CHIEF_(PLAN|SUMMARY|ASSIGNMENT)\]/)?.[1] ||
        system.match(/\[CHIEF_(PLAN|SUMMARY|ASSIGNMENT)\]/)?.[1] || "CHAT";
      const entry = { model, phase, latest, system };
      requests.push(entry);
      console.log("request", phase, model, stream ? "streaming" : "non-streaming");
      let answer = "OK";
      if (phase === "PLAN") answer = JSON.stringify(plan);
      if (phase === "ASSIGNMENT") {
        if (fixture.hold) {
          res.once("close", () => { entry.closed = true; });
          return;
        }
        if (latest.includes("SHOW_JS_CODE")) answer = "\x60\x60\x60js\nconst label = '<tag>';\n\x60\x60\x60";
        else if (latest.includes("给咖啡写三条标题")) answer = "COFFEE_TITLES_DONE";
        else answer = model === "smoke-analyst" ? "ANALYSIS_DONE" : "WRITING_DONE";
      }
      if (phase === "SUMMARY") {
        answer = latest.includes("COFFEE_TITLES_DONE") ? "CHIEF_COFFEE_SUMMARY" : "CHIEF_FINAL_RESULT";
      }
      const contextSample = latest.includes("VERIFY_WAITING_DRAFT") || latest.includes("VERIFY_ACTIVE_CONTEXT");
      completion(res, model, answer, stream, contextSample
        ? { prompt_tokens: 135900, completion_tokens: 100, total_tokens: 136000 } : undefined);
    } catch (err) {
      failures.push(err.message);
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  });
  return fixture;
}

async function until(check, label, timeout = 35000) {
  const end = Date.now() + timeout;
  do {
    if (await check()) return;
    await sleep(100);
  } while (Date.now() < end);
  throw new Error("Timed out waiting for " + label);
}

async function checkIdentity(page, fixture, cwd, app) {
  const id = await page.evaluate(async ({ cwd, rules }) => {
    const { sessionId } = await window.stark.newSession({ cwd, rules, approvalMode: "ask" });
    await window.stark.setConfigOption({ sessionId, configId: "model", value: { value: "smoke-switch" } });
    return sessionId;
  }, { cwd, rules: userRule });
  for (const stage of ["SWITCH", "RESTART", "LOAD", "RACE"]) {
    if (stage === "RESTART") await page.evaluate(() => window.stark.backendRestart());
    if (stage === "LOAD") await page.evaluate(opts => window.stark.loadSession(opts), { sessionId: id, cwd });
    const marker = "VERIFY_" + stage;
    const first = fixture.requests.length;
    const expectedModel = stage === "RACE" ? "smoke-race" : "smoke-switch";
    if (stage === "RACE") {
      // Dispatch both renderer IPC calls in one turn, without awaiting the switch.
      await page.evaluate(async ({ sessionId, text, model }) => {
        await Promise.all([
          window.stark.setConfigOption({ sessionId, configId: "model", value: { value: model } }),
          window.stark.sendPrompt({ sessionId, text }),
        ]);
      }, { sessionId: id, text: marker, model: expectedModel });
    } else {
      await page.evaluate(opts => window.stark.sendPrompt(opts), { sessionId: id, text: marker });
    }
    const matches = fixture.requests.slice(first).filter(entry => entry.latest.includes(marker));
    assert.equal(matches.length, 1, "expected exactly one inference request for " + stage);
    const [request] = matches;
    const observed = ["S.T.A.R.K.", "<progress_updates>", "<built_in_browser>", userRule]
      .map(tag => [tag, request.system.includes(tag)]);
    console.log(stage, request.model, Object.fromEntries(observed));
    for (const [tag, present] of observed) {
      if (!present) fixture.failures.push(stage + " missing " + tag);
    }
    assert.equal(request.model, expectedModel, stage + " used the wrong model");
    assert.ok(!request.system.includes(defaultRule), stage + " lost the per-session rules override");
  }
  // Simulate a rejected provider option in this isolated instance, then verify
  // that recovery never applies the model the backend rejected.
  await app.evaluate(({ app }) => {
    const local = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/package.json");
    const { AcpBridge } = local("./electron/acp-bridge.cjs");
    const original = AcpBridge.prototype.request;
    AcpBridge.prototype.request = async function (method, params, timeout) {
      if (method === "session/set_config_option" && params?.value === "smoke-analyst") {
        AcpBridge.prototype.request = original;
        throw Error("TEST_OPTION_REJECTED");
      }
      return original.call(this, method, params, timeout);
    };
  });
  await assert.rejects(page.evaluate(sessionId => window.stark.setConfigOption({
    sessionId, configId: "model", value: "smoke-analyst",
  }), id), /TEST_OPTION_REJECTED/);
  await page.evaluate(() => window.stark.backendRestart());
  const start = fixture.requests.length;
  await page.evaluate(sessionId => window.stark.sendPrompt({ sessionId, text: "VERIFY_RECOVERY" }), id);
  const recovered = fixture.requests.slice(start).find(r => r.latest.includes("VERIFY_RECOVERY"));
  assert.equal(recovered?.model, "smoke-race");
  assert.ok(recovered.system.includes(userRule));
  console.log("a rejected model selection did not change the session after restart");
  return id;
}

async function checkMobileIntegration(app, page, fixture, workspaceId) {
  // Exercise the same handlers used for paired devices without starting a
  // network listener or pairing anything in the user's profile.
  await app.evaluate(({ app }) => {
    const local = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/package.json");
    const { ConnectionsService } = local("./electron/connections-service.cjs");
    const original = ConnectionsService.prototype.getState;
    ConnectionsService.prototype.getState = function () {
      ConnectionsService.prototype.getState = original;
      globalThis.smokeMobile = this.handlers;
      return original.call(this);
    };
  });
  await page.evaluate(() => window.stark.connectionsGetState());
  const ids = await app.evaluate(async () => (await globalThis.smokeMobile.listSessions()).map(s => s.sessionId));
  assert.deepEqual(ids, workspaceId ? [workspaceId] : []);
  await assert.rejects(app.evaluate(() =>
    globalThis.smokeMobile.getSessionMessages("dsbot:fixture")), /团队会话/);
  if (workspaceId) {
    const first = fixture.requests.length;
    await app.evaluate(async (_, sessionId) => {
      const api = globalThis.smokeMobile;
      await api.setConfigOption({ sessionId, configId: "model", value: "smoke-switch" });
      await api.sendPrompt({ sessionId, text: "VERIFY_MOBILE_RULES" });
    }, workspaceId);
    const request = fixture.requests.slice(first).find(r => r.latest.includes("VERIFY_MOBILE_RULES"));
    assert.equal(request?.model, "smoke-switch");
    assert.ok(request.system.includes(userRule) && !request.system.includes(defaultRule));
  }
  await app.evaluate(() => { delete globalThis.smokeMobile; });
  console.log("Mobile workspace excluded team sessions and preserved per-session rules");
}

async function checkWorkspaceDrafts(page, cwd) {
  // The identity scenario created one ordinary workspace session via IPC.
  await page.reload();
  const input = page.locator(".composer-textarea").first();
  await input.waitFor();
  const switchBack = async () => {
    await page.keyboard.press("Control+k");
    const quick = page.locator("dialog.quick-switch");
    const target = quick.locator("[role=option]").filter({ hasText: /workspace/i });
    await target.first().waitFor();
    await quick.locator("input").fill(cwd.split(/[\\/]/).at(-1));
    await quick.locator("input").press("Enter");
    await quick.waitFor({ state: "hidden" });
  };
  await page.keyboard.press("Control+n");
  await input.fill("第一份未发送文字");
  await switchBack();
  assert.equal(await input.inputValue(), "");
  await input.fill("第二份未发送文字");
  await page.keyboard.press("Control+n");
  assert.equal(await input.inputValue(), "第一份未发送文字");
  await input.fill("");
  await switchBack();
  assert.equal(await input.inputValue(), "第二份未发送文字");
  await input.fill("");
  console.log("workspace drafts are isolated when switching conversations");
}

async function checkSendDuringSwitch(page, fixture, app) {
  // Hold one real renderer selection. Both Enter events occur before ACP acknowledges it.
  await app.evaluate(({ app }) => {
    const local = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/package.json");
    const { AcpBridge } = local("./electron/acp-bridge.cjs");
    const original = AcpBridge.prototype.request;
    AcpBridge.prototype.request = async function (method, params, timeout) {
      if (method === "session/set_config_option" && params?.value === "smoke-writer") {
        AcpBridge.prototype.request = original;
        await new Promise(resolve => { globalThis.resumeSwitch = resolve; });
      }
      return original.call(this, method, params, timeout);
    };
  });
  const marker = "VERIFY_WAITING_DRAFT";
  const input = page.locator(".composer-textarea").first();
  await page.locator(".ps-chip").first().click();
  await page.locator(".ps-segment").click();
  await page.locator(".ps-row").filter({ hasText: "smoke-writer" }).click();
  await until(() => app.evaluate(() => !!globalThis.resumeSwitch), "model change", 5000);
  await page.keyboard.press("Escape");
  await input.fill(marker);
  await input.press("Enter");
  await input.press("Enter");
  await app.evaluate(() => { globalThis.resumeSwitch(); delete globalThis.resumeSwitch; });
  const sent = () => fixture.requests.filter(r => r.latest?.includes(marker));
  await until(() => sent().length, "queued draft", 8000);
  await page.locator(".om-action-btn.responding").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".msg-user-bubble").filter({ hasText: marker }).count(), 1);
  assert.deepEqual(sent().map(r => r.model), ["smoke-writer"]);
  console.log("Two Enter presses during model selection submitted the draft once");
  // Two billed calls at 136k each still occupy only 136k in the current window.
  await input.fill("VERIFY_ACTIVE_CONTEXT");
  await input.press("Enter");
  await until(() => fixture.requests.some(r => r.latest?.includes("VERIFY_ACTIVE_CONTEXT")), "context sample");
  await page.locator(".om-action-btn.responding").waitFor({ state: "hidden" });
  await page.locator(".ctx-ring-wrap").hover();
  await page.locator(".ctx-tooltip-tokens").filter({ hasText: /136k.*512k/ }).waitFor({ timeout: 5000 });
  assert.match(await page.locator(".ctx-tooltip-pct").innerText(), /27%/);
  console.log("Two 136k usage reports rendered as 136k of 512k (27%)");
}

async function checkTeam(page, fixture, app) {
  if ((await page.locator(".brand-switcher").innerText()).trim() !== "F.R.I.D.A.Y") {
    await page.locator(".brand-switcher").click();
    await page.locator(".mode-switch-option").filter({ hasText: "F.R.I.D.A.Y" }).click();
  }
  const select = name => page.locator(".sbot-roster-item").filter({ hasText: name }).click();
  await page.keyboard.press("Control+k");
  const quick = page.locator("dialog.quick-switch");
  await quick.waitFor();
  assert.ok(!(await quick.innerText()).includes(sentinel));
  await quick.locator("input").fill("Analyst");
  await quick.locator("input").press("Enter");
  await quick.waitFor({ state: "hidden" });
  await page.locator(".sbot-roster-item.active").filter({hasText:"Analyst"}).waitFor();
  await page.keyboard.press("Control+k");
  await quick.locator("input").press("Escape");
  await quick.waitFor({ state: "hidden" });
  console.log("Ctrl+K opened a public member, Escape closed without switching");
  const input = page.locator(".sbot-composer-textarea");
  await input.fill("团队未发的草稿");
  await page.locator(".brand-switcher").click();
  await page.locator(".mode-switch-option").filter({hasText:"S.T.A.R.K."}).click();
  await page.locator(".composer-textarea").first().waitFor();
  assert.equal(await page.locator(".composer-textarea").first().inputValue(), "");
  await page.keyboard.press("Control+k");
  await quick.locator("input").fill("Analyst");
  await quick.locator("input").press("Enter");
  await input.waitFor();
  assert.equal(await input.inputValue(), "团队未发的草稿");
  await input.fill("");
  console.log("team drafts survived a workspace round trip and stayed isolated");
  const send = async instruction => {
    const textarea = page.locator(".sbot-composer-textarea");
    await textarea.fill(instruction);
    await textarea.press("Enter");
  };
  const ledger = (scope, id) => page.evaluate(([scope, id]) => window.stark.botGetLedger(scope, id), [scope, id]);
  for (const [scope, id, name] of [["bot", "chief", "Chief"], ["group", "board", group]]) {
    await select(name);
    const first = fixture.requests.length;
    const task = "请安排团队进行数据分析和撰写报告，最后汇总给我。" + scope;
    await send(task);
    await until(async () => {
      const rows = await ledger(scope, id);
      assert.ok(!rows.some(m => m.error), "unexpected failure in the " + scope + " ledger");
      return rows.some(m => m.botId === "chief" && m.text.includes("CHIEF_FINAL_RESULT"));
    }, scope + " Chief summary");
    const rows = await ledger(scope, id);
    assert.equal(rows.filter(m => m.role === "user").length, 1);
    assert.equal(rows.find(m => m.role === "user").text, task);
    assert.equal(rows.filter(m => m.botId === "chief" && m.text.includes("CHIEF_FINAL_RESULT")).length, 1);
    assert.ok(rows.every(m => !m.text.includes('"assignments"') && !m.text.includes(sentinel)));
    await page.getByText("CHIEF_FINAL_RESULT", { exact: true }).first().waitFor();
    const run = fixture.requests.slice(first);
    assert.deepEqual(run.map(r => r.phase), ["PLAN", "ASSIGNMENT", "ASSIGNMENT", "SUMMARY"]);
    assert.deepEqual(run.slice(1, 3).map(r => r.model).sort(), ["smoke-analyst", "smoke-writer"]);
    assert.equal(run[0].model, "smoke-chief");
    assert.equal(run[3].model, "smoke-chief");
    assert.ok(run[0].latest.includes(task));
    assert.ok(run[3].latest.includes("ANALYSIS_DONE") && run[3].latest.includes("WRITING_DONE"));
    console.log(scope, "single user message, two independent model outputs, Chief summary persisted");
  }
  const team = await page.evaluate(() => window.stark.botGetTeam());
  assert.deepEqual(team.groups[0].memberIds, ["chief", "analyst", "writer"]);
  assert.equal(team.groups[0].adminBotId, "chief");
  for (const id of ["writer", "analyst", "deepseek-bot"]) {
    const rows = await ledger("bot", id);
    assert.equal(rows.length, 1, "unrelated DM changed");
    assert.equal(rows[0].text, sentinel);
  }
  await select("Chief");
  const before = fixture.requests.length;
  fixture.hold = true;
  await send("请安排团队再次进行数据分析和写作，最后汇总。");
  const held = () => fixture.requests.slice(before).filter(r => r.phase === "ASSIGNMENT");
  await until(() => held().length > 0, "held assignment");
  const stop = page.locator(".sbot-composer-bar .send-circle-btn.stop");
  await stop.click();
  await stop.waitFor({ state: "hidden" });
  await until(() => held().every(r => r.closed), "aborted model stream", 10000);
  assert.ok(!fixture.requests.slice(before).some(r => r.phase === "SUMMARY"));
  console.log("stop cancelled outstanding inference and prevented a new summary");

  fixture.hold = false;
  // Capture clipboard IPC inside this test instance. Leave the OS clipboard alone.
  await app.evaluate(({ ipcMain }) => {
    globalThis.testCopies = [];
    ipcMain.removeHandler("clipboard:write-text");
    ipcMain.handle("clipboard:write-text", (_, text) => {
      globalThis.testCopies.push(text);
      return { ok: true };
    });
  });
  const textarea = page.locator(".sbot-composer-textarea");
  const choices = page.locator(".sbot-mention-menu [role=option]");
  const picked = fixture.requests.length;
  await textarea.fill("@");
  await choices.first().waitFor();
  assert.equal(await choices.count(), 3);
  assert.ok(!(await choices.allInnerTexts()).join(" ").includes(sentinel));
  await textarea.fill("@Anal");
  await textarea.press("Tab");
  assert.equal(await textarea.inputValue(), "@Analyst ");
  const originalTask = "@Analyst 分析今天的数据";
  await send(originalTask);
  await page.locator(".sbot-assigned-by").first().waitFor();
  await stop.waitFor({ state: "hidden" });
  const answer = (await ledger("bot", "chief")).at(-1);
  assert.deepEqual([answer.botId, answer.text], ["analyst", "ANALYSIS_DONE"]);
  assert.deepEqual(fixture.requests.slice(picked).map(r => r.phase), ["ASSIGNMENT"]);
  await page.locator(".sbot-copy-user").last().click();
  await page.locator(".sbot-copy-bot").last().click();
  assert.deepEqual(await app.evaluate(() => globalThis.testCopies), [originalTask, answer.text]);
  await textarea.fill("未发送的草稿");
  await page.locator(".sbot-edit-user").last().click();
  assert.equal(await textarea.inputValue(), originalTask);
  await page.locator(".sbot-edit-cancel").click();
  assert.equal(await textarea.inputValue(), "未发送的草稿");
  await page.locator(".sbot-edit-user").last().click();
  await send("@Analyst 改成三句话");
  await until(async () => (await ledger("bot", "chief")).filter(m => m.botId === "analyst").length === 2, "edited task");
  await stop.waitFor({ state: "hidden" });
  assert.equal(await textarea.inputValue(), "未发送的草稿");
  assert.deepEqual((await ledger("bot", "chief")).filter(m => m.role === "user").slice(-2).map(m => m.text),
    [originalTask, "@Analyst 改成三句话"]);
  console.log("Chief mentions, direct reply, copy and edit with restored draft passed");

  // With the original writer now private, Chief needs a new public copywriter.
  await page.evaluate(() => window.stark.botSaveBot({ id: "writer", isPrivate: true }));
  const roster = () => page.evaluate(async () => (await window.stark.botGetTeam()).bots);
  const original = await roster();
  const chief = original.find(b => b.id === "chief");
  const recruit = "帮我招募一个写文案高手";
  const modal = page.locator(".modal-backdrop .provider-modal-card");
  const activeChief = page.locator(".sbot-roster-item.active .sbot-roster-name").filter({ hasText: "Chief" });
  const submitToChief = async instruction => {
    const offset = (await ledger("bot", "chief")).length;
    await send(instruction);
    let rows;
    await until(async () => {
      assert.equal(await modal.count(), 0, "recruitment opened a member draft");
      assert.ok(await activeChief.isVisible(), "recruitment navigated away from Chief");
      rows = (await ledger("bot", "chief")).slice(offset);
      return rows.some(m => m.role === "bot");
    }, "Chief recruitment reply");
    await stop.waitFor({ state: "hidden" });
    assert.deepEqual(rows.filter(m => m.role === "user").map(m => m.text), [instruction]);
    const reply = rows.findLast(m => m.role === "bot");
    assert.ok(!reply.error && reply.text, "Chief recruitment failed");
    assert.equal(await modal.count(), 0);
    assert.ok(await activeChief.isVisible());
    return reply;
  };
  const start = fixture.requests.length;
  let worker;
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = await submitToChief(recruit);
    assert.ok(reply.text.includes("文案高手"));
    assert.equal(fixture.requests.length, start, "role-only recruitment used the model");
    const current = await roster();
    assert.equal(current.length, original.length + 1);
    const added = current.filter(b => !original.some(old => old.id === b.id));
    assert.equal(added.length, 1);
    worker ??= added[0];
    assert.equal(added[0].id, worker.id, "repeat recruitment replaced the member");
    assert.equal(worker.name, "文案高手");
    assert.equal(worker.isPrivate, false);
    assert.equal(worker.approvalMode, "ask");
    assert.equal(worker.modelId, chief.modelId);
    await page.locator(".sbot-roster-name").filter({ hasText: worker.name }).waitFor();
  }
  console.log("Chief recruited once locally, reused the member and kept the current chat open");

  await textarea.fill("生成一篇现在小红书热门的帖");
  const suggestion = page.locator("button.sbot-suggestion");
  await suggestion.waitFor();
  assert.doesNotMatch(await page.locator(".sbot-composer-box").innerText(), /猜我想问|\/remember|\/new-part/);
  assert.ok(await suggestion.locator("span").first().isVisible());
  const proposed = await suggestion.getAttribute("title");
  assert.ok(proposed.startsWith("生成一篇现在小红书热门的帖子"));
  await textarea.press("Tab");
  assert.equal(await textarea.inputValue(), proposed);
  assert.equal(fixture.requests.length, start);
  await textarea.press("Enter");
  await until(async () => (await ledger("bot", "chief")).at(-1).botId === worker.id, "suggested task");
  await stop.waitFor({ state: "hidden" });
  const written = (await ledger("bot", "chief")).at(-1);
  assert.deepEqual([written.botName, written.text], [worker.name, "WRITING_DONE"]);
  assert.deepEqual(fixture.requests.slice(start).map(r => r.phase), ["ASSIGNMENT"]);
  assert.equal(await page.getByText("WRITING_DONE", { exact: true }).filter({ visible: true }).count(), 1);
  const next = fixture.requests.length;
  const reply = await submitToChief(recruit + "，给咖啡写三条标题");
  const run = fixture.requests.slice(next);
  assert.deepEqual(run.map(r => r.phase), ["ASSIGNMENT"]);
  assert.deepEqual(run.map(r => r.model), [worker.modelId]);
  assert.ok(run[0].system.includes(worker.name) && run[0].latest.includes("给咖啡写三条标题"));
  assert.deepEqual(reply.delegation.map(d => [d.botId, d.status, d.result]), [[worker.id, "done", "COFFEE_TITLES_DONE"]]);
  assert.equal(reply.botId, worker.id);
  assert.equal(reply.text, "COFFEE_TITLES_DONE");
  assert.equal((await roster()).length, original.length + 1);
  await page.getByText("COFFEE_TITLES_DONE", { exact: true }).waitFor();
  console.log("Tab accepted the suggestion, Enter sent it, and the copywriter replied without a second model call");
  assert.equal(fixture.syntaxLoads, 0);
  await submitToChief("@Analyst SHOW_JS_CODE");
  const code = page.locator(".sbot-stream .codex-code-block").last();
  await code.locator(".hljs-keyword").waitFor();
  assert.equal(fixture.syntaxLoads, 1);
  assert.equal(await code.locator("code").innerText(), "const label = '<tag>';");
  await code.locator('[data-code-action="copy"]').click();
  assert.equal(await app.evaluate(() => globalThis.testCopies.at(-1)), "const label = '<tag>';");
  console.log("syntax highlighting loaded only for code and preserved raw code copy");
  const beforeHiring = fixture.requests.length;
  const hired = await submitToChief("帮我招聘一个代码高手");
  assert.ok(hired.staffedBotId && hired.text.includes("代码高手"));
  assert.equal((await submitToChief("请帮我招募一名程序员")).staffedBotId, hired.staffedBotId);
  assert.equal(fixture.requests.length, beforeHiring, "local team change reached the planner or agent");
  assert.equal((await roster()).length, original.length + 2);
  const auto = page.locator(".sbot-auto-delegate button");
  await auto.click();
  await page.locator('.sbot-auto-delegate button[aria-checked="false"]').waitFor();
  assert.match((await submitToChief("帮我招聘一个设计师")).text, /自动分派已关闭/);
  assert.equal((await roster()).length, original.length + 2);
  assert.equal(fixture.requests.length, beforeHiring);
  console.log("Chief handled 招聘一个代码高手 and reused the member without model or tool calls");
}

async function main() {
  assert.equal(process.platform, "win32", "Windows only");
  assert.ok(process.env.STARK_BACKEND_BIN, "Set STARK_BACKEND_BIN to a local Windows ACP backend");
  assert.ok(fs.existsSync(path.join(root, "dist", "index.html")), "Run npm run build first");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "stark-chief-smoke-"));
  const fixture = localModel();
  let app;
  try {
    await new Promise(resolve => fixture.server.listen(0, "127.0.0.1", resolve));
    const cwd = prepare(home, "http://127.0.0.1:" + fixture.server.address().port + "/v1");
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
      !/^(?:GROK|XAI|ANTHROPIC|GEMINI|OPENAI|DEEPSEEK|ELECTRON|STARK_DEV_HOME|HOME|USERPROFILE|(?:https?|all|no)_proxy)/i.test(name)
    ));
    // Block non-loopback connections by the agent and the test instance.
    const offline = "http://127.0.0.1:1";
    app = await _electron.launch({
      executablePath: require("electron"), args: [root, "--proxy-server=" + offline], cwd: root, timeout: 35000,
      env: { ...env, STARK_DEV_HOME: home, USERPROFILE: home, HOME: home, GROK_HOME: path.join(home, ".grok"),
        HTTP_PROXY: offline, HTTPS_PROXY: offline, ALL_PROXY: offline, NO_PROXY: "127.0.0.1,localhost,::1" },
    });
    const page = await app.firstWindow();
    fixture.syntaxLoads = 0;
    page.on("request", request => {
      if (/\/syntax-[^/]+\.js/.test(request.url())) fixture.syntaxLoads++;
    });
    page.setDefaultTimeout(16000);
    page.on("pageerror", error => fixture.failures.push(error.message.slice(0, 150)));
    await page.locator(".brand-switcher").waitFor();
    await page.keyboard.press("Control+b");
    await page.locator("aside.sidebar.collapsed").waitFor({ state: "attached" });
    await page.keyboard.press("Control+b");
    await page.locator("aside.sidebar:not(.collapsed) .brand-switcher").waitFor();
    console.log("Windows Ctrl+B toggled the sidebar both ways");
    const profile = await page.evaluate(() => window.stark.getAppInfo());
    assert.equal(profile.starkDir, path.join(home, ".stark"));
    if (process.argv.includes("--models")) {
      await require("./workspace-models-electron.cjs")({ app, page, fixture, cwd, until });
      assert.deepEqual(fixture.failures, []);
      console.log("PASS");
      return;
    }
    if (process.argv.includes("--workspace")) {
      await require("./workspace-electron.cjs")({ app, page, fixture, cwd, home });
      assert.deepEqual(fixture.failures, []);
      console.log("PASS");
      return;
    }
    if (process.argv.includes("--freedive")) {
      await require("./freedive-electron.cjs")({ app, page, fixture });
      assert.deepEqual(fixture.failures, []);
      console.log("PASS");
      return;
    }
    const ranges = await page.evaluate(async () => {
      const scans = ["1d","all","7d","30d"].map(range => window.stark.getUsageStats(range));
      return (await Promise.all(scans)).map(s => [s.range, s.totals.turns]);
    });
    assert.deepEqual(ranges, [["1d",0],["all",0],["7d",0],["30d",0]]);
    console.log("usage worker inspected only the temporary profile");
    assert.equal((await page.evaluate(() => window.stark.backendStatus())).running, true);
    const workspaceId = process.argv.includes("--team") ? null : await checkIdentity(page, fixture, cwd, app);
    if (!process.argv.includes("--identity")) {
      if (workspaceId) await checkWorkspaceDrafts(page, cwd);
      if (workspaceId) await checkSendDuringSwitch(page, fixture, app);
      assert.equal(await page.evaluate(dir => window.stark.gitBranchName(dir), cwd), "");
      await checkTeam(page, fixture, app);
      await page.evaluate(() => window.stark.backendRestart());
      const listed = await page.evaluate(() => window.stark.listSessions(60));
      assert.deepEqual(listed.map(s => s.sessionId), workspaceId ? [workspaceId] : []);
      console.log("bot sessions absent from workspace history after backend restart");
      await checkMobileIntegration(app, page, fixture, workspaceId);
    }
    assert.deepEqual(fixture.failures, []);
    console.log("PASS");
  } finally {
    await app?.close().catch(() => {});
    fixture.server.closeAllConnections();
    fixture.server.close();
    if (path.dirname(home) === os.tmpdir() && path.basename(home).startsWith("stark-chief-smoke-")) {
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

main().catch(err => {
  console.error(err.message.slice(0, 800), err.stack?.split("\n").filter(l => l.includes("-electron")).slice(-4));
  process.exitCode = 1;
});
