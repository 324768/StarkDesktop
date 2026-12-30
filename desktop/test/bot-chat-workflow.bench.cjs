// Opt-in: node test/bot-chat-workflow.bench.cjs [expected-total]
// Uses an isolated Chromium and in-memory IPC. STARK_PLAYWRIGHT_CORE can point
// to playwright-core and STARK_CHROMIUM_PATH to a local Chromium executable.
// Count committed Unicode characters + control keys + clicks. This measures
// editing effort for these exact messages, not IME strokes, time or AI quality.
const assert = require("node:assert/strict");
const path = require("node:path");
const { buildSync } = require("esbuild");
const { chromium } = require(process.env.STARK_PLAYWRIGHT_CORE || "playwright-core");
const desktop = path.resolve(__dirname, "..");

const turns = [
  ["帮我招募一个写文案高手", "已安排「文案高手」负责营销文案策划与撰写。"],
  ["@文案高手 生成一篇现在小红书热门的帖子，附上选题依据，无法核实热度时请注明。", "小红书帖子正文。"],
  ["让他继续润色刚才的小红书文案，再给出三个不同风格的标题。", "标题与润色版。"],
  ["改成60秒口播稿", "60秒口播内容。"],
  ["改成120字以内", "120字以内的改写结果。"],
];

function renderer() {
  const contents = `
    import React, { useState } from "react";
    import { createRoot } from "react-dom/client";
    import { StarkBotView } from "./src/components/StarkBotView";

    const member = (id, name, role = name) => ({
      id, name, role, isMain: id === "chief", partNumber: 1, isPrivate: false,
      character: "star", color: "deepseek", cwd: "fixture", modelId: "fixture",
    });
    const team = { version: 2, bots: [member("chief", "Chief"), member("deepseek-bot", "DeepSeek Bot")], groups: [] };
    const writer = member("writer", "文案高手", "营销文案策划与撰写");
    const history = [];
    const sent = window.sent = [];
    const append = msg => {
      const record = { ...msg, id: String(history.length), timestamp: Date.now() };
      history.push(record);
      return record;
    };
    const subscribe = () => () => {};
    window.stark = {
      onAcpNotification: subscribe, onChiefProgress: subscribe,
      botGetLedger: async () => [...history], botChiefRuns: async () => [],
      botReadMemory: async () => ({ content: "" }),
      botAppendMessage: async (_, __, msg) => append(msg),
      botRunChief: async ({ text }) => {
        const staff = sent.length === 0;
        const reply = window.replies[sent.length];
        sent.push(text);
        if (staff) team.bots.push(writer);
        const bot = staff ? team.bots[0] : writer;
        const message = append({
          role: "bot", text: reply, botName: bot.name, botId: bot.id,
          staffedBotId: staff ? writer.id : undefined,
          delegation: staff ? [] : [{ botId: bot.id, name: bot.name, task: text, status: "done", result: reply }],
        });
        return { message, team: structuredClone(team) };
      },
      copyText: async text => { window.copied = text; return { ok: true }; },
    };

    function Test() {
      const [roster, setRoster] = useState(structuredClone(team));
      const [running, setRunning] = useState({});
      return <StarkBotView team={roster} onTeamChange={setRoster}
        selected={{scope: "bot", id: "chief"}} runningByKey={running} onRunningChange={setRunning}
        models={[]} modalRequest="none" backendStatus={{running:true}} onShowToast={()=>{}} />;
    }
    createRoot(document.querySelector("#root")).render(<Test />);
  `;
  return buildSync({ stdin: { contents, resolveDir: desktop, loader: "tsx" },
    platform: "browser", bundle: true, write: false }).outputFiles[0].text;
}

async function run(page) {
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.setContent('<style>body{margin:0}#root{display:flex;height:100vh}</style><div id="root"></div>');
  for (const name of ["codex", "stark-bot"]) {
    await page.addStyleTag({ path: path.join(desktop, "src/styles", name + ".css") });
  }
  await page.evaluate(replies => { window.replies = replies; }, turns.map(([, reply]) => reply));
  await page.addScriptTag({ content: renderer() });
  const input = page.locator(".sbot-composer-textarea");
  const composer = page.locator(".sbot-composer-wrap");
  await input.focus(); // same initial condition for every run
  const rows = [];
  for (const [i, [target, reply]] of turns.entries()) {
    const row = { task: target, chars: 0, keys: 0, clicks: 0 };
    const click = async button => { await button.click(); row.clicks++; };
    const press = async key => {
      assert.ok(await input.evaluate(el => el === document.activeElement), "composer must have focus");
      await page.keyboard.press(key);
      row.keys++;
    };
    // Use any visible exact match first. Otherwise select the named member
    // via the picker and type only to the first exact completion.
    for (;;) {
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const prefix = await input.inputValue();
      if (prefix === target) break;
      assert.ok(target.startsWith(prefix), "wrong completion: " + prefix);
      const match = composer.getByTitle(target, { exact: true }).first();
      if (await match.isVisible()) {
        if (await match.evaluate(el => el.matches(".sbot-suggestion"))) await press("Tab");
        else await click(match);
      } else if (!prefix && target.startsWith("@")) {
        await click(composer.locator(".sbot-at"));
        await click(composer.getByText("@文案高手", { exact: true }));
      } else {
        await page.keyboard.insertText(Array.from(target.slice(prefix.length))[0]);
        row.chars++;
      }
      assert.ok(row.chars + row.keys + row.clicks <= target.length + 2, "composer did not advance");
    }
    await press("Enter");
    await page.getByText(reply, { exact: true }).first().waitFor();
    assert.deepEqual(await page.evaluate(() => window.sent), turns.slice(0, i + 1).map(([text]) => text));
    rows.push(row);
  }
  await page.locator(".sbot-copy-bot").last().click();
  assert.equal(await page.evaluate(() => window.copied), turns.at(-1)[1]);
  assert.deepEqual(errors, []);
  rows.push({ task: "复制最后回复", chars: 0, keys: 0, clicks: 1 });
  const totals = { chars: 0, keys: 0, clicks: 0 };
  for (const row of rows) for (const k of Object.keys(totals)) totals[k] += row[k];
  const total = totals.chars + totals.keys + totals.clicks;
  console.log(JSON.stringify({ rows, ...totals, total }));
  if (process.argv[2]) assert.equal(total, Number(process.argv[2]));
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STARK_CHROMIUM_PATH });
  try {
    await run(await browser.newPage({ viewport: { width: 1360, height: 820 } }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
