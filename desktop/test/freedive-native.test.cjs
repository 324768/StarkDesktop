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
  const a = await execute({ op: "inspect", hwnd });
  assert.equal(a.title, "Freedive 窗口");
  assert.ok(a.controls.some(c => c.type === "Button" && c.name === "测试按钮" && /^[a-f0-9]{24}$/.test(c.id)));
  assert.doesNotMatch(JSON.stringify(a), /hidden-field|hidden-value/);
  const b = await execute({ op: "inspect", hwnd, title: a.title });
  assert.deepEqual(a.controls, b.controls);
  await assert.rejects(execute({ op: "inspect", hwnd, title: a.title + "changed" }), /目标窗口/);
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
  });
