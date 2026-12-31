// Opt-in: run after npm run build, with both real CLIs and STARK_PLAYWRIGHT_CORE.
// Both model endpoints are loopback fixtures, using a disposable desktop profile.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { _electron } = require(process.env.STARK_PLAYWRIGHT_CORE || "playwright-core");
const root = path.resolve(__dirname, "..");

function modelServer(requests) {
  return http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "local-grok" }] }));
    if (req.method !== "POST" || !["/v1/responses", "/v1/chat/completions"].includes(req.url)) {
      res.writeHead(404);
      return res.end();
    }
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const index = requests.push({ url: req.url, body });
    if (req.url === "/v1/chat/completions") {
      const base = { id: "chatcmpl-" + index, model: body.model, created: Math.floor(Date.now()/1000) };
      if (!body.stream) {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ ...base, object: "chat.completion",
          choices: [{ index: 0, message: { role: "assistant", content: "GROK_REPLY" }, finish_reason: "stop" }] }));
      }
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      for (const content of ["GROK_", "REPLY", ""]) {
        res.write("data: " + JSON.stringify({ ...base, object: "chat.completion.chunk",
          choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: content ? null : "stop" }] }) + "\n\n");
      }
      return res.end("data: [DONE]\n\n");
    }
    const last = body.input?.findLast(item => item.role === "user");
    if (JSON.stringify(last || {}).includes("HOLD_UNTIL_CANCEL")) return;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const event = (type, data) => res.write("event: " + type + "\ndata: " + JSON.stringify({ type, ...data }) + "\n\n");
    const id = "resp_" + index;
    const item = { id: "msg_" + index, type: "message", role: "assistant", content: [] };
    event("response.created", { response: { id, status: "in_progress" } });
    if (JSON.stringify(last || {}).includes("TEST_APPROVAL") &&
        !body.input.some(i => i.type === "function_call_output" && i.call_id === "ask_once")) {
      const exec = body.tools?.find(tool => tool.name === "exec_command");
      const cmd = exec ? { cmd: "pwd" } : { command: "pwd" };
      const approval = {
        id: "fc_test", call_id: "ask_once", type: "function_call", name: exec ? "exec_command" : "shell_command",
        arguments: JSON.stringify({ ...cmd, sandbox_permissions: "require_escalated", justification: "TEST_APPROVAL" }),
      };
      event("response.output_item.done", { item: approval, output_index: 0 });
      event("response.completed", { response: { id, status: "completed", output: [approval] } });
      return res.end();
    }
    if (JSON.stringify(last || {}).includes("TEST_QUESTION") &&
        !body.input.some(i => i.type === "function_call_output" && i.call_id === "question_once")) {
      const question = {
        id: "fc_q", call_id: "question_once", type: "function_call", name: "request_user_input",
        arguments: JSON.stringify({ questions: [{
          header: "Test", id: "color", question: "Choose a color", options: [
            { label: "Blue", description: "First option" }, { label: "Green", description: "Second option" },
          ],
        }] }),
      };
      event("response.output_item.done", { item: question, output_index: 0 });
      event("response.completed", { response: { id, status: "completed", output: [question] } });
      return res.end();
    }
    event("response.output_item.added", { item, output_index: 0 });
    for (const delta of ["CODEX_", "REPLY"]) {
      event("response.output_text.delta", { item_id: item.id, delta, output_index: 0, content_index: 0 });
    }
    item.content = [{ type: "output_text", text: "CODEX_REPLY" }];
    event("response.output_item.done", { item, output_index: 0 });
    event("response.completed", { response: { id, status: "completed", output: [item],
      usage: { input_tokens: 100, output_tokens: 8, total_tokens: 108 } } });
    res.end();
  });
}

function prepare(home, url) {
  for (const folder of [".stark", ".grok", ".codex", "workspace"]) fs.mkdirSync(path.join(home, folder));
  const cwd = path.join(home, "workspace");
  const save = (file, value) => fs.writeFileSync(path.join(home, file), value);
  save(".stark/desktop-state.json", JSON.stringify({ projects: [cwd], appLanguage: "zh-CN", approvalMode: "ask" }));
  save(".stark/providers.json", JSON.stringify({
    activeProviderId: "fixture",
    providers: [{ id: "fixture", name: "Fixture", kind: "custom", apiBackend: "chat_completions",
      baseUrl: url, models: ["local-grok"], apiKey: "local-only", authMode: "api_key" }],
  }));
  save(".grok/config.toml", '[models]\ndefault = "local-grok"\nsession_summary = "local-grok"\n');
  save(".codex/config.toml", [
    'model_provider = "fixture"', 'model = "gpt-5.4"', 'cli_auth_credentials_store = "file"',
    '[features]', 'default_mode_request_user_input = true',
    '[model_providers.fixture]', 'name = "Test"', 'base_url = "' + url + '"',
    'wire_api = "responses"', 'requires_openai_auth = false', 'supports_websockets = false',
  ].join("\n") + "\n");
  return cwd;
}

async function launch(home) {
  const offline = "http://127.0.0.1:1";
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(?:GROK|XAI|ANTHROPIC|GEMINI|OPENAI|DEEPSEEK|ELECTRON|CODEX|HOME|USERPROFILE|(?:https?|all|no)_proxy)/i.test(key)));
  return _electron.launch({
    executablePath: require("electron"), cwd: root, timeout: 30000,
    args: [root, "--user-data-dir=" + path.join(home, "chromium"), "--proxy-server=" + offline],
    env: { ...env, HOME: home, USERPROFILE: home, STARK_DEV_HOME: home, GROK_HOME: path.join(home, ".grok"),
      CODEX_HOME: path.join(home, ".codex"), HTTP_PROXY: offline, HTTPS_PROXY: offline,
      ALL_PROXY: offline, NO_PROXY: "127.0.0.1,localhost,::1" },
  });
}

async function check(home, cwd, requests) {
  const errors = [];
  let app;
  const start = async () => {
    app = await launch(home);
    const page = await app.firstWindow();
    page.setDefaultTimeout(15000);
    page.on("pageerror", error => errors.push(error.message));
    await page.locator(".brand-switcher").waitFor();
    assert.equal((await page.evaluate(() => window.stark.getAppInfo())).starkDir, path.join(home, ".stark"));
    return page;
  };
  try {
    let page = await start();
    const grok = await page.evaluate(() => window.stark.engineInfo("grok"));
    assert.ok(grok.running, grok.recentStderr);
    const target = path.resolve(root, "..", "engines", "grok", "target");
    const binary = process.platform === "win32" ? "xai-grok-pager.exe" : "xai-grok-pager";
    const local = ["release", "debug"].map(profile => path.join(target, profile, binary)).find(file => fs.existsSync(file));
    if (local && !process.env.STARK_BACKEND_BIN?.trim()) assert.equal(grok.binaryPath, local);
    console.log("Grok ACP ready", grok.binaryPath);
    const status = await page.evaluate(() => window.stark.engineInfo("codex"));
    assert.ok(status.running && !status.error, status.error);
    assert.ok(status.models.length);
    console.log("Codex app-server ready", status.currentModelId, status.binaryPath);
    const ids = await page.evaluate(async cwd => {
      const s = window.stark;
      const seen = {};
      s.onAcpNotification(({ params, method }) => {
        if (method === "session/update" && params.update.sessionUpdate === "agent_message_chunk") {
          const id = params.sessionId;
          seen[id] = (seen[id] || "") + params.update.content.text;
        }
      });
      const { sessionId: codex } = await s.newSession({ cwd, engine: "codex" });
      const { sessionId: grok } = await s.newSession({ cwd });
      const results = await Promise.all([
        s.sendPrompt({ sessionId: codex, text: "TEST_CODEX_ONLY" }),
        s.sendPrompt({ sessionId: grok, text: "TEST_GROK_ONLY" }),
      ]);
      return { codex, grok, seen, results };
    }, cwd);
    assert.match(ids.codex, /^codex:/);
    assert.doesNotMatch(ids.grok, /^codex:/);
    assert.equal(ids.seen[ids.codex], "CODEX_REPLY");
    assert.equal(ids.seen[ids.grok], "GROK_REPLY");
    for (const { url, body } of requests) {
      const codex = url.endsWith("/responses");
      assert.doesNotMatch(JSON.stringify(body), codex ? /TEST_GROK_ONLY/ : /TEST_CODEX_ONLY/);
      if (!codex) assert.equal(body.model, "local-grok");
    }
    console.log("Concurrent Grok and Codex streams remained isolated");
    const list = await page.evaluate(() => window.stark.listSessions(60));
    for (const id of [ids.codex, ids.grok]) assert.ok(list.some(row => row.sessionId === id));
    const pending = page.evaluate(sessionId => window.stark.sendPrompt({ sessionId, text: "HOLD_UNTIL_CANCEL" }), ids.codex);
    for (let i = 0; i < 100 && !requests.some(r => JSON.stringify(r.body).includes("HOLD_UNTIL_CANCEL")); i++) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(requests.some(r => JSON.stringify(r.body).includes("HOLD_UNTIL_CANCEL")));
    await page.evaluate(sessionId => window.stark.cancelSession(sessionId), ids.codex);
    assert.equal((await pending).stopReason, "cancelled");
    await app.close();
    page = await start();
    const history = await page.evaluate(async ({ sessionId, cwd }) => {
      const s = window.stark;
      await s.loadSession({ sessionId, cwd });
      return s.readSessionHistory(sessionId, cwd);
    }, { sessionId: ids.codex, cwd });
    assert.equal(history.filter(m => m.text === "CODEX_REPLY").length, 1);
    assert.equal(history[0].text, "TEST_CODEX_ONLY");
    console.log("Cancellation, restart, thread resume and history passed");
    await page.evaluate(sessionId => {
      window.approvalTest = window.stark.sendPrompt({ sessionId, text: "TEST_APPROVAL" });
    }, ids.codex);
    const approval = page.locator(".permission-banner").filter({ hasText: "pwd" });
    await approval.waitFor();
    assert.match(await approval.innerText(), /Codex/);
    await approval.getByText("拒绝", { exact: true }).click();
    assert.equal((await page.evaluate(() => window.approvalTest)).stopReason, "end_turn");
    await approval.waitFor({ state: "hidden" });
    console.log("Command approval was displayed and declined");
    await page.evaluate(sessionId => {
      window.questionTest = window.stark.sendPrompt({ sessionId, text: "TEST_QUESTION" });
    }, ids.codex);
    const question = page.locator(".codex-questions");
    await question.locator('input[value="Blue"]').check();
    await question.getByRole("button", { name: "发送" }).click();
    await page.evaluate(() => window.questionTest);
    assert.ok(requests.some(({body}) => body.input?.some(i => i.type === "function_call_output"
      && i.call_id === "question_once" && JSON.stringify(i.output).includes("Blue"))));
    console.log("Native Codex question and answer passed");
    const removed = await page.evaluate(id => window.stark.deleteSession(id), ids.codex);
    assert.deepEqual(removed, { ok: true });
    assert.equal(await page.evaluate(async id => (await window.stark.listSessions()).some(s => s.sessionId === id), ids.codex), false);
    await checkUI(page);
    assert.deepEqual(errors, []);
  } finally {
    await app?.close().catch(() => {});
  }
}

async function checkUI(page) {
  const trigger = page.locator(".engine-trigger").first();
  await trigger.click();
  const logos = page.locator(".engine-menu .engine-wordmark");
  assert.equal(await logos.count(), 2);
  await logos.evaluateAll(images => Promise.all(images.map(image => image.decode())));
  assert.notEqual(await logos.first().getAttribute("src"), await logos.last().getAttribute("src"));
  await page.locator('[data-engine="codex"]').last().click();
  await page.locator(".engine-trigger .spin").waitFor({ state: "detached" });
  const input = page.locator(".composer-textarea").first();
  await input.fill("UI_CODEX_TURN");
  await input.press("Enter");
  await page.getByText("CODEX_REPLY", { exact: true }).first().waitFor();
  await trigger.click();
  assert.match(await page.locator(".engine-menu").innerText(), /原对话保留|original chat/);
  await page.locator('[data-engine="grok"]').last().click();
  await input.fill("UI_GROK_TURN");
  await input.press("Enter");
  await page.getByText("GROK_REPLY", { exact: true }).first().waitFor();
  for (const [id, name] of [["grok", "Grok Build"], ["codex", "Codex CLI"]]) {
    const icon = page.locator(`.thread-engine[data-engine-id="${id}"] img`).first();
    await icon.evaluate(image => image.decode());
    assert.equal(await icon.getAttribute("alt"), name);
  }
  await page.locator("aside").getByText("UI_CODEX_TURN", { exact: true }).first().click();
  await page.getByText("CODEX_REPLY", { exact: true }).first().waitFor();
  assert.match(await trigger.innerText(), /Codex/);
  console.log("Composer engine menu, send, switch and reopen passed");
}

async function main() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "stark-engines-")));
  const requests = [];
  const server = modelServer(requests);
  const deadline = setTimeout(() => { throw new Error("Dual-engine smoke test timed out"); }, 120000);
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const cwd = prepare(home, "http://127.0.0.1:" + server.address().port + "/v1");
    await check(home, cwd, requests);
  } finally {
    clearTimeout(deadline);
    server.closeAllConnections();
    server.close();
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
