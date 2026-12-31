// Opt-in: node test/workspace-chat-ui.smoke.cjs. Configure STARK_PLAYWRIGHT_CORE
// and STARK_CHROMIUM_PATH if not installed. No Electron, account, clipboard,
// microphone, network or workspace content is used by these tests.
const assert = require("node:assert/strict");
const path = require("node:path");
const { buildSync } = require("esbuild");
const { chromium } = require(process.env.STARK_PLAYWRIGHT_CORE || "playwright-core");
const root = path.resolve(__dirname, "..");

function renderer() {
  const contents = `
    import React, { useState } from "react";
    import { createRoot } from "react-dom/client";
    import { Composer } from "./src/components/Composer";
    import { SideChatPane } from "./src/components/SideChatPane";
    import { MessageStream } from "./src/components/MessageStream";
    import { UserMessageBody } from "./src/components/UserMessageBody";
    import { CodexMarkdown } from "./src/components/CodexMarkdown";
    function App() {
      const [value, onChange] = useState("");
      const [engine, setEngine] = useState("grok");
      const [attachments, setFiles] = useState([]);
      const [isRunning, run] = useState(false);
      const [markdown, update] = useState(window.sample || "");
      window.update = update;
      const toast = msg => window.toasts.push(msg);
      const base = { activeCwd: "D:/fixture", models: [], selectedModel: "", reasoningEffort: "", approvalMode: "ask" };
      if (window.mode === "markdown") return <CodexMarkdown markdown={markdown} />;
      if (window.mode === "revision") return <UserMessageBody
        message={{ id: "user", text: "原稿", role: "user", timestamp: Date.now() }}
        isRunning={false} laterTurns={1} onRevise={async (_, text) => { window.calls.push({ name:"revise", text }); }} />;
      if (window.mode === "messages") return <MessageStream isRunning={false} onShowToast={toast}
        messages={[{ id: "m", text: markdown, role: "assistant", timestamp: Date.now() }]} />;
      const send = (name, text = value) => {
        window.calls.push({name, text, attachments});
        run(true); onChange(""); setFiles([]);
      };
      return <>
        <Composer {...base} value={value} onChange={onChange} isRunning={isRunning}
          isNewChat engine={engine} onSelectEngine={window.testEngines ? setEngine : undefined}
          disabled={window.testEngines && engine === "grok"}
          codexInfo={{ running: true, binaryPath: "local", models: [] }}
          onSend={() => send("send")} onQueueMessage={x => send("queue", x)} onSteerMessage={x => send("steer", x)}
          onCancel={() => { window.calls.push({name:"stop"}); run(false); }} projects={[]} projectBranches={{}}
          plugins={[]} skills={[]} powertoolsEnabled powertoolsConfig={{longPasteToFile:true, longPasteThreshold:500}}
          attachments={attachments} attachmentThumbs={{}} onAddAttachments={files => setFiles(prev => [...prev,...files])}
          onShowToast={toast} />
        {window.mode === "side" && <div style={{ width: 420, height: 500 }}>
          <SideChatPane {...base} sideChatId="chat" parentThreadKey="main" mainMessages={[]}
            savedRecord={window.record} onSyncSideChat={x => {window.latest = x;}} />
        </div>}
      </>;
    }
    createRoot(document.getElementById("root")).render(<App />);
  `;
  return buildSync({ stdin: { contents, resolveDir: root, loader: "tsx" }, platform: "browser",
    bundle: true, write: false, loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" } }).outputFiles[0].text;
}

function mock(options) {
  Object.assign(window, { calls: [], toasts: [], held: {}, result: {}, ...options });
  // Shortcut behavior is selected at module load. Pin the platform only for
  // cases that exercise a specific OS, regardless of the host running Chrome.
  if (options.platform) Object.defineProperty(navigator, "platform", { value: options.platform });
  const ipc = (name, fallback = { ok: true }) => async (...args) => {
    calls.push({ name, args });
    if (held[name]) return new Promise(resolve => { held[name] = resolve; });
    if (result[name] === "reject") throw new Error("fixture error");
    return result[name] || fallback;
  };
  Object.defineProperty(navigator, "clipboard", { value: { writeText: ipc("fallback") } });
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: ipc("mic") } });
  window.SpeechRecognition = class {
    start() { window.speech = this; }
    stop() {}
  };
  window.stark = {
    newSession: ipc("create", { sessionId: "side" }), loadSession: ipc("load"),
    setConfigOption: ipc("config"), sendPrompt: ipc("prompt"), cancelSession: ipc("cancel"),
    pickFiles: ipc("pick", ["D:\\fixture\\文件.txt"]), listFiles: ipc("files", ["src/main.ts"]),
    powertoolsSavePaste: ipc("paste"), copyText: ipc("copy"),
    voicePauseMedia: ipc("pause"), voiceResumeMedia: ipc("resume"),
    onAcpNotification: cb => { window.emit = cb; return () => {}; },
  };
}

const scenarios = [];
const test = (name, options, fn) => scenarios.push({ name, options, fn });
const main = p => p.locator(".composer-textarea");
const side = p => p.locator(".side-chat-textarea");
const log = (p, name) => p.evaluate(name => calls.filter(c => c.name === name), name);
const count = async (p, name) => (await log(p, name)).length;
const key = (input, props) => input.evaluate((el, props) => el.dispatchEvent(new KeyboardEvent("keydown", {
  key: "Enter", bubbles: true, cancelable: true, ...props,
})), props);
const paste = (input, text) => input.evaluate((el, text) => {
  const data = new DataTransfer();
  data.setData("text/plain", text);
  el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
}, text);

test("IME Enter, legacy 229, auto-repeat and Shift+Enter", {}, async p => {
  const box = main(p);
  await box.fill("测试");
  await key(box, {isComposing: true});
  await key(box, {keyCode: 229});
  await key(box, {repeat: true});
  assert.equal(await count(p,"send"), 0);
  await box.press("Shift+Enter");
  await box.press("Enter");
  assert.equal((await log(p, "send"))[0].text, "测试\n");
});

test("Windows IME cannot send or discard an edited message while composing", { mode:"revision" }, async p => {
  await p.locator(".user-message-edit").click();
  const editor = p.locator(".user-revision textarea");
  await editor.fill("修改后的文案");
  await key(editor, {ctrlKey:true, isComposing:true});
  await key(editor, {ctrlKey:true, keyCode:229});
  assert.equal(await count(p, "revise"), 0);
  await key(editor, {key:"Escape", keyCode:229});
  assert.equal(await editor.inputValue(), "修改后的文案");
  await editor.press("Control+Enter");
  assert.deepEqual(await log(p, "revise"), [{ name:"revise", text:"修改后的文案" }]);
});

test("real double click sends once without immediately stopping, then queue / steer / stop", {}, async p => {
  await main(p).fill("开始");
  await p.locator(".om-action-btn.has-input").dblclick({ delay: 15 });
  assert.equal(await count(p, "send"), 1);
  assert.equal(await count(p, "stop"), 0);
  await main(p).fill("排队内容");
  await main(p).press("Enter");
  await main(p).fill("引导内容");
  await main(p).press("Control+Enter");
  assert.equal((await log(p,"queue"))[0].text, "排队内容");
  assert.equal((await log(p,"steer"))[0].text, "引导内容");
  await p.locator(".om-action-btn.responding").click();
  assert.equal(await count(p, "stop"), 1);
});

test("failed long-paste attachment preserves the selected insertion point and original text", { result: { paste: "reject" } }, async p => {
  const text = "粘贴".repeat(255);
  await main(p).fill("前面选择后面");
  await main(p).evaluate(el => el.setSelectionRange(2,4));
  await paste(main(p), text);
  assert.equal(await main(p).inputValue(), "前面" + text + "后面");
  assert.equal(await main(p).evaluate(el => el.selectionStart), 2 + text.length);
});

test("successful paste adds just one attachment; late failure leaves newer edits alone", {}, async p => {
  await p.evaluate(() => { result.paste = {ok:true, path:"D:/fixture/paste.txt"}; });
  await paste(main(p), "测".repeat(510));
  await main(p).press("Enter");
  assert.deepEqual((await log(p,"send"))[0].attachments, ["D:/fixture/paste.txt"]);
  await p.evaluate(() => { held.paste = true; });
  await paste(main(p), "字".repeat(510));
  await main(p).fill("新内容");
  await p.evaluate(() => held.paste({ok:false}));
  assert.equal(await main(p).inputValue(), "新内容");
  assert.ok(await p.evaluate(() => toasts.some(msg => /失败|重试/.test(msg))));
});

test("voice stop and send uses current transcript; a late microphone grant releases tracks", {held: {mic:true}}, async p => {
  await main(p).fill("上一段");
  await p.locator('[title="语音输入"]').click();
  await p.evaluate(() => speech.onresult({ results: [[{ transcript: "本次语音" }]] }));
  await p.locator('[title="停止并发送"]').click();
  await p.evaluate(() => held.mic({ getTracks: () => [{ stop: () => calls.push({name:"release"}) }] }));
  await p.waitForFunction(() => calls.some(c => c.name === "send"));
  assert.equal((await log(p,"send"))[0].text, "上一段 本次语音");
  assert.equal(await count(p,"release"), 1);
});

test("an offline Grok engine still allows switching, Escape, and macOS attachments", {
  platform: "MacIntel", testEngines: true,
}, async p => {
  const trigger = p.locator(".engine-trigger");
  const logo = trigger.locator(".engine-icon");
  const grokIcon = await logo.getAttribute("src");
  assert.ok(grokIcon);
  await trigger.click();
  const grok = p.locator('.engine-menu [data-engine="grok"]');
  const codex = p.locator('.engine-menu [data-engine="codex"]');
  assert.match(await grok.innerText(), /手机|mobile/);
  assert.match(await codex.innerText(), /重构|refactor/);
  assert.equal(await grok.getAttribute("aria-pressed"), "true");
  await p.keyboard.press("Escape");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  await trigger.click();
  await codex.click();
  assert.match(await trigger.innerText(), /Codex CLI/);
  assert.notEqual(await logo.getAttribute("src"), grokIcon);
  await main(p).press("Meta+u");
  assert.equal(await count(p, "pick"), 1);
  await main(p).fill("keep this draft");
  await trigger.click();
  assert.equal(await codex.getAttribute("aria-pressed"), "true");
  await grok.click();
  assert.equal(await logo.getAttribute("src"), grokIcon);
  assert.equal(await main(p).inputValue(), "keep this draft");
  assert.equal(await count(p, "send"), 0);
});

test("Ctrl+U picks once, no repeat, and Windows shortcut hint matches", {platform:"Win32"}, async p => {
  await main(p).press("Control+u");
  await key(main(p), { key:"u", ctrlKey:true, repeat:true });
  assert.equal(await count(p,"pick"),1);
  await p.locator(".composer-plus-btn").click();
  assert.equal(await p.locator(".shortcut-hint").first().textContent(), "Ctrl+U");
});

test("side IME, scoped Ctrl+U and Windows file-only message", {mode:"side", platform:"Win32"}, async p => {
  await side(p).fill("测试");
  await key(side(p), {keyCode:229});
  assert.equal(await count(p,"create"), 0);
  await side(p).fill("");
  await side(p).press("Control+u");
  assert.equal(await count(p,"pick"), 1);
  assert.equal(await p.locator(".composer-box .composer-chip").count(), 0);
  assert.equal((await p.locator(".side-chat-pane .composer-chip").textContent()).trim(), "文件.txt");
  await side(p).press("Enter");
  assert.ok((await log(p,"prompt"))[0].args[0].text.includes("D:\\fixture\\文件.txt"));
  assert.equal(await p.locator(".side-chat-pane .msg-user-bubble").count(), 0);
});

test("side stop during creation cancels dispatch; next instruction runs", {mode:"side", held:{create:true}}, async p => {
  await side(p).fill("第一条");
  await side(p).press("Enter");
  await p.locator(".send-circle-btn.stop").click();
  await p.evaluate(() => held.create({sessionId:"side"}));
  await p.locator(".send-circle-btn:not(.stop)").waitFor();
  assert.equal(await count(p,"prompt"), 0);
  await side(p).fill("第二条");
  await side(p).press("Enter");
  assert.equal((await log(p,"prompt"))[0].args[0].text,"第二条");
});

test("side load ignores history replay and unrelated sessions; stop before submission", {
  mode:"side", held:{load:true}, record:{sessionId:"side",messages:[]},
}, async p => {
  await side(p).fill("补充任务");
  await side(p).press("Enter");
  await p.evaluate(() => {
    for (const sessionId of ["other","side"]) emit({method:"session/update", params:{
      sessionId, update:{sessionUpdate:"agent_message_chunk",content:{text:"历史回放"}},
    }});
  });
  assert.ok(!(await p.locator(".side-chat-pane").innerText()).includes("历史回放"));
  await p.locator(".send-circle-btn.stop").click();
  await p.evaluate(() => held.load({}));
  await p.locator(".send-circle-btn:not(.stop)").waitFor();
  assert.equal(await count(p,"prompt"),0);
  assert.equal(await count(p,"cancel"),0);
});

test("side double click does not stop; a failed cancellation is retryable and deduplicated", {
  mode:"side", held:{prompt:true}, result:{cancel:"reject"},
}, async p => {
  await side(p).fill("运行");
  await p.locator(".send-circle-btn").dblclick({delay:15});
  assert.equal(await count(p,"prompt"),1);
  assert.equal(await count(p,"cancel"),0);
  await p.locator(".send-circle-btn.stop").click();
  await p.getByText(/停止失败/).waitFor();
  await p.evaluate(() => { delete result.cancel; held.cancel = true; });
  await p.locator(".send-circle-btn.stop").evaluate(el => { el.click(); el.click(); });
  assert.equal(await count(p,"cancel"),2);
  await p.evaluate(() => { held.cancel({ok:true}); held.prompt({}); });
  await p.locator(".send-circle-btn:not(.stop)").waitFor();
});

test("side active stream receives only its own text, ignores late events after completion", {
  mode:"side", held:{prompt:true},
}, async p => {
  await side(p).fill("问题");
  await side(p).press("Enter");
  await p.evaluate(() => {
    window.chunk = (sessionId, text) => emit({method:"session/update", params:{
      sessionId, update:{sessionUpdate:"agent_message_chunk",content:{text}},
    }});
    window.chunk("side","回答");
    window.chunk("main","无关");
    held.prompt({});
  });
  await p.locator(".send-circle-btn:not(.stop)").waitFor();
  await p.evaluate(() => window.chunk("side","晚到"));
  assert.equal((await p.locator(".side-chat-pane .msg-assistant").innerText()).trim(), "回答");
});


const code = "if (total_price >= 3 && rate < 5) return total_price * 2; // #热卖";
const fenced = ["~~~js", code, "~~~"].join("\n");
const sample = "## 推广\n\n**检查** `product_id` 和 5 > 3，#热门\n\n" + fenced;

test("markdown raw code copy is exact; rejected clipboard never shows success", {
  mode:"markdown", sample, result:{copy:"reject", fallback:"reject"},
}, async p => {
  const copy = p.locator('[data-code-action="copy"]');
  await copy.click();
  assert.equal((await log(p,"copy"))[0].args[0], code);
  assert.ok(!(await copy.evaluate(el => el.classList.contains("copied"))));
  assert.match(await copy.getAttribute("aria-label"), /失败/);
  await p.evaluate(() => { delete result.copy; });
  await copy.click();
  assert.ok(await copy.evaluate(el => el.classList.contains("copied")));
});

test("markdown wrapping survives streaming updates and is local to each block", {
  mode:"markdown", sample:fenced + "\n\n" + fenced,
}, async p => {
  const wrap = p.locator('[data-code-action="wrap"]');
  await wrap.last().click();
  await p.evaluate(() => update(sample + "\n\n正文"));
  await p.getByText("正文").waitFor();
  assert.equal(await p.locator(".codex-code-block.wrapped").count(),1);
  assert.equal(await wrap.last().getAttribute("aria-pressed"), "true");
  await wrap.last().click();
  assert.equal(await p.locator(".codex-code-block.wrapped").count(),0);
});

test("markdown plain-text copy preserves identifiers, code operators and hashtags", {mode:"messages", sample}, async p => {
  await p.locator('.codex-reply-actions [title="更多"]').click();
  await p.getByText("复制为纯文本").click();
  const text = (await log(p,"copy"))[0].args[0];
  assert.ok(text.includes("检查 product_id 和 5 > 3，#热门"));
  assert.ok(text.includes(code));
  assert.ok(!text.includes("~~~") && !text.includes("## "));
});

test("markdown message copy never reports false success and allows retry with original Markdown", {
  mode:"messages", sample, result:{copy:{ok:false}},
}, async p => {
  const copy = p.locator('.codex-reply-actions [title="复制"]');
  await copy.click();
  assert.match(await p.evaluate(() => toasts.at(-1)), /失败/);
  await p.evaluate(() => { delete result.copy; });
  await copy.click();
  assert.match(await p.evaluate(() => toasts.at(-1)), /已复制/);
  assert.equal((await log(p,"copy"))[1].args[0], sample);
});


(async () => {
  const source = renderer();
  const browser = await chromium.launch({ executablePath: process.env.STARK_CHROMIUM_PATH });
  try {
    for (const { name, options, fn } of scenarios) {
      if (process.argv[2] && !name.includes(process.argv[2])) continue;
      const p = await browser.newPage({ viewport: { width: 1000, height: 850 } });
      const errors = [];
      p.on("pageerror", e => errors.push(e.message));
      p.setDefaultTimeout(1500);
      try {
        await p.route("**/*", route => route.abort());
        await p.setContent('<html lang="zh-CN"><body><div style="padding-top:220px" id="root"></div></body></html>');
        await p.addStyleTag({ path: path.join(root, "src/styles/codex.css") });
        await p.evaluate(mock, options);
        await p.addScriptTag({ content: source });
        await fn(p);
        assert.deepEqual(errors, []);
        console.log("PASS", name);
      } catch (error) {
        console.error("FAIL", name, error.message.slice(0, 235));
        process.exitCode = 1;
      } finally { await p.close(); }
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
