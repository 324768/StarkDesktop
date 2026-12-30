const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { test } = require("node:test");
const { TerminalService } = require("../electron/terminal-service.cjs");

const options = { skip: process.platform !== "win32", timeout: 15000 };
function fixture(t) {
  const temp = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temp, "stark-terminal-"));
  const cwd = path.join(root, "临时 项目 [1]");
  const service = new TerminalService();
  t.after(async () => {
    const pending = [...service.sessions.values()].map(({ proc }) => once(proc, "close"));
    service.killAll();
    await Promise.all(pending);
    assert.equal(path.dirname(root), temp);
    assert.match(path.basename(root), /^stark-terminal-[\w-]+$/);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  fs.mkdirSync(cwd);
  return { cwd, service };
}

test("PowerShell preserves state, working directory, Unicode and exit status", options, async (t) => {
  const { service, cwd } = fixture(t);
  let output = "";
  service.on("data", (event) => { output += event.data; });
  const exit = once(service, "exit");
  service.create("tab", cwd);
  service.write("tab", '$value = "中文测试"\n');
  service.write("tab", 'Write-Output ("RESULT=" + $value + ":" + $PWD.Path)\n');
  service.write("tab", "exit 7\n");
  assert.deepEqual(await exit, [{ id: "tab", code: 7 }]);
  assert.ok(output.includes("RESULT=中文测试:" + cwd), output);
  assert.equal(service.sessions.size, 0);
});

test("Ctrl+C resets only the current tab and ignores its previous shell's exit", options, async (t) => {
  const { service, cwd } = fixture(t);
  const exits = [];
  service.on("exit", (event) => exits.push(event));
  service.create("first", cwd);
  service.create("other", cwd);
  const old = service.sessions.get("first").proc;
  const stopped = once(old, "close");
  service.write("other", "$result = 4\n");
  const running = new Promise((resolve) => {
    let output = "";
    service.on("data", ({ id, data }) => {
      if (id === "first") output += data;
      if (output.includes("SLEEPING")) resolve();
    });
  });
  service.write("first", "Write-Output ('SLEEP' + 'ING'); Start-Sleep -Seconds 20\n");
  await running;
  service.write("first", "\x03");
  await stopped;
  assert.deepEqual(exits, []);
  const firstExit = once(service, "exit");
  service.write("first", "exit 3\n");
  assert.deepEqual(await firstExit, [{ id: "first", code: 3 }]);
  const otherExit = once(service, "exit");
  service.write("other", "exit $result\n");
  assert.deepEqual(await otherExit, [{ id: "other", code: 4 }]);
});

test("a missing working directory reports the spawn error and cleans up", options, async (t) => {
  const { service, cwd } = fixture(t);
  let output = "";
  service.on("data", (event) => { output += event.data; });
  const exit = once(service, "exit");
  service.create("missing", path.join(cwd, "not-a-directory"));
  await exit;
  assert.match(output, /\[终端错误\]/);
  assert.equal(service.sessions.size, 0);
});

test("Ctrl+C stops an external child and restarts at the original Unicode path", options, async t => {
  const { service, cwd } = fixture(t);
  const nested = path.join(cwd, "子 目录");
  fs.mkdirSync(nested);
  fs.writeFileSync(path.join(nested, "任务.cjs"), [
    "const bytes = Buffer.from('子进程=' + process.pid + '\\n');",
    "process.stdout.write(bytes.subarray(0, 1));",
    "setTimeout(() => process.stdout.write(bytes.subarray(1)), 30);",
    "setTimeout(() => process.exit(0), 20000);",
  ].join("\n"));
  let output = "";
  t.after(() => { if (!t.passed) t.diagnostic(output); });
  const childStarted = new Promise(resolve => {
    service.on("data", ({ data }) => {
      output += data;
      const match = output.match(/子进程=(\d+)\r?\n/);
      if (match) resolve(Number(match[1]));
    });
  });
  service.create("tab", cwd);
  const stopped = once(service.sessions.get("tab").proc, "close");
  // PowerShell 5.1 can double-escape brackets when resolving relative paths.
  service.write("tab", "Set-Location -LiteralPath ([IO.Path]::Combine($PWD.Path, '子 目录'))\n");
  service.write("tab", "& '" + process.execPath.replaceAll("'", "''") + "' '任务.cjs'\n");
  const pid = await childStarted;
  assert.ok(pid > 0);
  service.write("tab", "\x03");
  const exit = once(service, "exit");
  service.write("tab", "Write-Output ('AFTER=' + $PWD.Path)\nexit 0\n");
  await stopped;
  assert.deepEqual(await exit, [{ id: "tab", code: 0 }]);
  assert.ok(output.includes("AFTER=" + cwd), output);
  assert.ok(!output.includes("\uFFFD"), output);
  // Signal 0 only checks whether the PID printed by our fixture is still alive.
  for (let i = 0; i < 25; i++) {
    try {
      process.kill(pid, 0);
    } catch (err) {
      assert.equal(err.code, "ESRCH");
      return;
    }
    await delay(40);
  }
  assert.fail("the fixture child survived Ctrl+C");
});

test("rapid tab reuse and killAll close every shell without stale tab events", options, async t => {
  const { service, cwd } = fixture(t);
  const exits = [];
  service.on("exit", event => exits.push(event));
  const pending = [];
  for (const id of ["first", "first", "second"]) {
    service.create(id, cwd);
    pending.push(once(service.sessions.get(id).proc, "close"));
    service.write(id, "Start-Sleep -Seconds 20\n");
  }
  assert.equal(service.sessions.size, 2);
  service.killAll();
  service.killAll();
  service.write("first", "\x03");
  await Promise.all(pending);
  assert.deepEqual(exits, []);
  assert.equal(service.sessions.size, 0);
});
