const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { test } = require("node:test");
const { execute, isAvailable } = require("../electron/freedive-native.cjs");

const windowsOnly = { skip: process.platform !== "win32", timeout: 25000 };

test("Windows adapter rejects unsupported applications, keys and malformed input before launch", async () => {
  const hwnd = "123";
  for (const action of [
    { op: "shell", command: "whoami" },
    { op: "open", app: "notepad; calc" },
    { op: "open", app: "__proto__" },
    { op: "open", app: "powershell.exe" },
    { op: "key", hwnd, key: "win+r" },
    { op: "type", hwnd, text: "a\nb" },
    { op: "type", hwnd, text: "a".repeat(2049) },
    { op: "scroll", hwnd, direction: "left" },
    { op: "inspect", hwnd: "0" },
    { op: "focus", hwnd: "123;exit" },
    { op: "focus", hwnd, title: "" },
    { op: "click", hwnd, id: "submit" },
  ]) {
    await assert.rejects(execute(action), /不支持的 Windows 操作/);
  }
});

test("a transient modifier waits before sending once, with no write after focus changes", windowsOnly, () => {
  // Compile the real input routine against inert keyboard, clock and focus
  // implementations. No window, clipboard, UI Automation or user32 calls.
  const source = require("node:fs").readFileSync(path.join(__dirname, "../electron/freedive-windows.ps1"), "utf8");
  const input = source.match(/    public static void Input\(IntPtr h,[\s\S]*?\r?\n}\r?\n'@/)[0].split(/\r?\n}\r?\n'@/)[0];
  const probe = [
    "using System; using System.Collections.Generic; using System.Runtime.InteropServices;",
    "public static class Probe {",
    "  struct INPUT { public int dummy; }",
    "  static INPUT Stroke(ushort vk, ushort scan, bool up) { return new INPUT { dummy = 1 }; }",
    "  static int held, elapsed, writes; static string change;",
    "  static class Thread { public static void Sleep(int ms) { elapsed += ms; } }",
    "  static class Automation { public static bool Compare(string a, string b) { return a == b; } }",
    "  static short GetAsyncKeyState(int key) { return (short)(key == 16 && elapsed < held ? -1 : 0); }",
    '  static string CheckInput(IntPtr h, bool typing) { return elapsed > 0 && change == "field" ? "other" : "original"; }',
    '  static void CheckFocus(IntPtr h) { if (elapsed > 0 && change == "focus") throw new Exception("focus"); }',
    "  static uint SendInput(uint n, INPUT[] records, int size) { writes++; return n; }",
    "  public static string Run(int duration, string mode) {",
    '    held = duration; change = mode; elapsed = writes = 0; string outcome = "ok";',
    '    try { Input(IntPtr.Zero, "text", ""); } catch (Exception ex) { outcome = ex.Message; }',
    '    return outcome + ":" + writes + ":" + elapsed;',
    "  }",
    input, "}",
  ].join("\n");
  const command = [
    "$ErrorActionPreference = 'Stop'", "Add-Type -TypeDefinition @'", probe, "'@",
    "[Probe]::Run(0, '')", "[Probe]::Run(100, '')", "[Probe]::Run(1000, '')",
    "[Probe]::Run(100, 'focus')", "[Probe]::Run(100, 'field')",
  ].join("\n");
  const shell = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const reply = require("node:child_process").execFileSync(shell,
    ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", command],
    { windowsHide: true, timeout: 10000, encoding: "utf8" });
  const lines = reply.trim().split(/\r?\n/);
  assert.deepEqual(lines.slice(0, 3), ["ok:1:0", "ok:1:100", "busy:0:500"]);
  assert.match(lines[3], /^focus:0:/);
  assert.match(lines[4], /^input:0:/);
});

function freshNative(t) {
  const file = require.resolve("../electron/freedive-native.cjs");
  delete require.cache[file];
  const native = require(file);
  t.after(() => { native.closeReaders?.(); delete require.cache[file]; });
  return native;
}

test("read-only PowerShell is reused per task and released on abort or finish", windowsOnly, async t => {
  const cp = require("node:child_process");
  const spawnReader = t.mock.method(cp, "spawn");
  const oneshot = t.mock.method(cp, "execFile");
  const native = freshNative(t);
  const first = new AbortController(), second = new AbortController();
  // An invalid handle exercises real PowerShell compilation and target validation
  // without enumerating, inspecting or changing any user window.
  const inspect = signal => native.execute({ op: "inspect", hwnd: "1", title: "测试窗口" }, signal);
  for (const task of [first, first, second]) await assert.rejects(inspect(task.signal), /目标窗口/);
  assert.equal(oneshot.mock.callCount(), 0);
  assert.equal(spawnReader.mock.callCount(), 2);
  const [a, b] = spawnReader.mock.calls.map(c => c.result);
  const closed = [a, b].map(p => require("node:events").once(p, "close"));
  first.abort();
  assert.equal(a.killed, true);
  assert.equal(b.killed, false);
  native.closeReaders(second.signal);
  await Promise.all(closed);
  assert.equal(b.killed, true);
});

test("the observation-only entry point rejects focus before native target lookup", windowsOnly, () => {
  const shell = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const script = path.join(__dirname, "../electron/freedive-windows.ps1");
  const input = ["focus", "inspect"].map(op =>
    JSON.stringify({ op, hwnd: "1", title: "Freedive-invalid-fixture-only" }) + "\n").join("");
  const output = require("node:child_process").execFileSync(shell, [
    "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "RemoteSigned",
    "-File", script, "-ReadOnly",
  ], { input, encoding: "utf8", windowsHide: true, timeout: 10000 });
  assert.deepEqual(output.trim().split(/\r?\n/).map(line => JSON.parse(line).error), ["runtime", "window"]);
});

test("reader timeout, cancellation and protocol errors discard the child without replay", windowsOnly, async t => {
  const cp = require("node:child_process");
  const { EventEmitter } = require("node:events");
  const { PassThrough } = require("node:stream");
  const children = [];
  t.mock.method(cp, "spawn", (_, args, options) => {
    assert.ok(args.includes("-ReadOnly"));
    assert.equal(options.windowsHide, true);
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), killed: false,
      kill() { this.killed = true; },
    });
    children.push(child);
    return child;
  });
  const timeout = setTimeout;
  t.mock.method(global, "setTimeout", (fn, ms, ...args) => timeout(fn, ms === 12000 ? 20 : ms, ...args));
  const native = freshNative(t);
  const controller = new AbortController();
  const observe = () => native.execute({ op: "inspect", hwnd: "1", title: "测试" }, controller.signal);
  await assert.rejects(observe(), /超时/);
  const broken = observe();
  children[1].stdout.write("bad JSON\n");
  await assert.rejects(broken, /自动化不可用/);
  const pending = observe();
  controller.abort();
  await assert.rejects(pending, /已停止/);
  assert.equal(children.length, 3);
  for (const child of children) {
    assert.equal(child.killed, true);
    assert.equal(child.stdin.read().toString().trim().split("\n").length, 1);
  }

  const fresh = new AbortController();
  const result = native.execute({ op: "windows" }, fresh.signal);
  const packet = Buffer.from('{"ok":true,"windows":[{"hwnd":"1","title":"中文输入😀"}]}\r\n');
  for (const byte of packet) children[3].stdout.write(Buffer.from([byte]));
  assert.equal((await result).windows[0].title, "中文输入😀");
  native.closeReaders();
  assert.equal(children[3].killed, true);
});

test("cancellation prevents launch and stops an in-flight request", async () => {
  const action = { op: "windows" };
  await assert.rejects(execute(action, AbortSignal.abort()), /已停止/);
  if (!isAvailable()) return;
  const controller = new AbortController();
  const request = execute(action, controller.signal);
  controller.abort();
  await assert.rejects(request, /已停止/);
});

test("Windows adapter returns a bounded window list and refuses invalid handles", windowsOnly, async () => {
  assert.ok(isAvailable());
  const { windows } = await execute({ op: "windows" });
  assert.ok(Array.isArray(windows) && windows.length <= 60);
  assert.ok(windows.every(({ hwnd, title }) => /^[1-9]\d*$/.test(hwnd) && title.length > 0 && title.length <= 160));
  await assert.rejects(execute({ op: "inspect", hwnd: "1" }), /目标窗口/);
});

// Transparent and non-activating unless explicitly testing the foreground fixture.
const fixture = String.raw`
  $ErrorActionPreference = "Stop"
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -WarningAction SilentlyContinue -ReferencedAssemblies System.Windows.Forms -TypeDefinition @"
using System.Windows.Forms;
public class TestForm : Form {
  protected override bool ShowWithoutActivation { get { return true; } }
}
"@
  $interactive = $env:FREEDIVE_TEST_INTERACTIVE -eq "1"
  if ($interactive) {
    $form = New-Object System.Windows.Forms.Form
    $form.Text = "Freedive 自动化测试 $PID"
  } else {
    $form = New-Object TestForm
    $form.Text = "Freedive 窗口"
    $form.Opacity = 0
  }
  $form.ShowInTaskbar = $false
  $button = New-Object System.Windows.Forms.Button
  $button.Text = "测试按钮"
  $form.Controls.Add($button)
  $password = New-Object System.Windows.Forms.TextBox
  $password.Top = 45
  $password.PasswordChar = "*"
  $password.AccessibleName = "hidden-field"
  $password.Text = "hidden-value"
  $form.Controls.Add($password)
  if ($interactive) {
    $box = New-Object System.Windows.Forms.TextBox
    $box.Top = 80
    $box.Width = 240
    $box.AccessibleName = "测试输入"
    $form.Controls.Add($box)
    $button.Add_Click({ $null = $box.Focus(); [Console]::WriteLine('clicked') })
    $box.Add_TextChanged({ if ($box.Text -ceq "你好，世界") { [Console]::WriteLine('typed') } })
    $box.Add_KeyUp({
      param($sender, $eventArgs)
      if ($eventArgs.KeyCode -eq [System.Windows.Forms.Keys]::Left) {
        [Console]::WriteLine('left' + $sender.SelectionStart)
      }
    })
    $list = New-Object System.Windows.Forms.ListBox
    $list.Top = 120
    foreach ($n in 1..30) { $null = $list.Items.Add("Item $n") }
    $form.Controls.Add($list)
    $poll = New-Object System.Windows.Forms.Timer
    $poll.Interval = 80
    $poll.Add_Tick({
      if ($list.TopIndex -gt 0) {
        $poll.Stop()
        [Console]::WriteLine('scrolled')
      }
    })
    $poll.Start()
  }
  $timer = New-Object System.Windows.Forms.Timer
  $timer.Interval = 20000
  $timer.Add_Tick({ $form.Close() })
  $timer.Start()
  $form.Add_Shown({ [Console]::WriteLine($form.Handle) })
  [System.Windows.Forms.Application]::Run($form)
`;

async function openFixture(t, interactive = false) {
  const shell = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const child = spawn(shell, ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", fixture],
    { windowsHide: true, env: { ...process.env, FREEDIVE_TEST_INTERACTIVE: interactive ? "1" : "0" } });
  t.after(() => child.kill());
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const { value: hwnd } = await lines.next();
  assert.match(hwnd, /^[1-9]\d*$/);
  return { hwnd, pid: child.pid, lines };
}

test("UI Automation reads only the requested test window and omits its password field", windowsOnly, async (t) => {
  const { hwnd } = await openFixture(t);
  const other = await openFixture(t);
  const controller = new AbortController();
  t.after(() => controller.abort());
  const inspect = (target, title = "Freedive 窗口") =>
    execute({ op: "inspect", hwnd: target, title }, controller.signal);
  const a = await inspect(hwnd);
  assert.equal(a.title, "Freedive 窗口");
  assert.ok(a.controls.some(c => c.type === "Button" && c.name === "测试按钮" && /^[a-f0-9]{24}$/.test(c.id)));
  assert.doesNotMatch(JSON.stringify(a), /hidden-field|hidden-value/);
  const b = await inspect(other.hwnd);
  assert.equal(b.title, a.title);
  assert.equal(b.hwnd, other.hwnd);
  assert.notEqual(b.controls.find(c => c.name === "测试按钮").id, a.controls.find(c => c.name === "测试按钮").id);
  assert.doesNotMatch(JSON.stringify(b), /hidden-field|hidden-value/);
  await assert.rejects(inspect(hwnd, a.title + "changed"), /目标窗口/);
  assert.deepEqual((await inspect(hwnd)).controls, a.controls);
});

// Opt in to compare both paths on the same hidden fixture, without touching
// the foreground. Timings are diagnostic only; responses must be identical.
test("measure alternating one-shot and shared inspection of a hidden disposable form",
  { ...windowsOnly, skip: windowsOnly.skip || process.env.FREEDIVE_NATIVE_BENCH !== "1" }, async t => {
    const { hwnd } = await openFixture(t);
    const action = { op: "inspect", hwnd, title: "Freedive 窗口" };
    const controller = new AbortController();
    t.after(() => controller.abort());
    const timings = { oneShot: [], shared: [] };
    let baseline;
    for (let i = 0; i < 6; i++) {
      for (const [name, signal] of [["oneShot", undefined], ["shared", controller.signal]]) {
        const start = performance.now();
        const reply = await execute(action, signal);
        timings[name].push(performance.now() - start);
        assert.equal(reply.hwnd, hwnd);
        assert.equal(reply.title, action.title);
        assert.ok(reply.controls.some(c => c.name === "测试按钮"));
        assert.doesNotMatch(JSON.stringify(reply), /hidden-field|hidden-value/);
        baseline ??= reply.controls;
        assert.deepEqual(reply.controls, baseline);
      }
    }
    for (const [name, ms] of Object.entries(timings)) {
      t.diagnostic(JSON.stringify({
        name, totalMs: +ms.reduce((a, b) => a + b, 0).toFixed(2),
        medianAfterFirstMs: +ms.slice(1).sort((a, b) => a - b)[2].toFixed(2),
        samplesMs: ms.map(value => +value.toFixed(2)),
      }));
    }
  });

// Opt in only. Bind all actions to this disposable fixture's handle AND unique title.
test("Freedive can focus, click, enter Chinese text, send an arrow and scroll a disposable form",
  { ...windowsOnly, skip: windowsOnly.skip || process.env.FREEDIVE_LIVE_TEST !== "1" }, async (t) => {
    const { hwnd, pid, lines } = await openFixture(t, true);
    const title = "Freedive 自动化测试 " + pid;
    const run = (op, details = {}) => execute({ op, hwnd, title, ...details });
    const { controls } = await run("inspect");
    const button = controls.find(c => c.name === "测试按钮");
    assert.ok(button);
    await assert.rejects(run("focus", { title: title + "changed" }), /目标窗口/);
    await run("focus");
    await assert.rejects(run("click", { id: "0".repeat(24) }), /控件/);
    await run("click", { id: button.id });
    assert.equal((await lines.next()).value, "clicked");
    await run("type", { text: "你好，世界" });
    assert.equal((await lines.next()).value, "typed");
    await run("key", { key: "left" });
    assert.equal((await lines.next()).value, "left4");
    await run("scroll", { direction: "down" });
    assert.equal((await lines.next()).value, "scrolled");

    // Exercise command parsing, observation, confirmation and the native click.
    // Do not enumerate the user's desktop. Only this fixture can be targeted.
    const { runInstruction } = require("../electron/freedive-engine.cjs");
    const controller = new AbortController();
    t.after(() => controller.abort());
    let approved = false;
    const actions = [];
    await runInstruction({
      text: "在" + title + "点击测试按钮", cfg: { mouseSpeed: "instant" },
      signal: controller.signal, log: () => {},
      confirm: async prompt => {
        assert.ok(prompt.includes(title) && prompt.includes("测试按钮"));
        assert.equal(approved, false);
        approved = true;
        return true;
      },
      execute: (action, signal) => {
        actions.push(action.op);
        if (action.op === "windows") return { windows: [{ hwnd, title }] };
        assert.equal(action.hwnd, hwnd);
        assert.equal(action.title, title);
        if (action.op === "click") {
          assert.ok(approved);
          assert.equal(action.id, button.id);
        } else assert.equal(action.op, "inspect");
        return execute(action, signal);
      },
    });
    assert.deepEqual(actions, ["windows", "inspect", "click"]);
    assert.equal((await lines.next()).value, "clicked");
  });
