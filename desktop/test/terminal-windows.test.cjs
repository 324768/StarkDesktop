const assert = require("node:assert/strict");
const { once } = require("node:events");
const path = require("node:path");
const { test } = require("node:test");
const { TerminalService } = require("../electron/terminal-service.cjs");

const options = { skip: process.platform !== "win32", timeout: 15000 };
const cwd = path.resolve(__dirname, "..");

test("PowerShell preserves state, working directory, Unicode and exit status", options, async (t) => {
  const service = new TerminalService();
  t.after(() => service.killAll());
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
  const service = new TerminalService();
  t.after(() => service.killAll());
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

test("a missing working directory reports the spawn error and cleans up", options, async () => {
  const service = new TerminalService();
  let output = "";
  service.on("data", (event) => { output += event.data; });
  const exit = once(service, "exit");
  service.create("missing", path.join(__filename, "not-a-directory"));
  await exit;
  assert.match(output, /\[终端错误\]/);
  assert.equal(service.sessions.size, 0);
});
