const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const shell = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const script = path.join(__dirname, "freedive-windows.ps1");
const args = ["-NoLogo", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
  "-ExecutionPolicy", "RemoteSigned", "-File", script];
const maxBuffer = 256 * 1024;
const timeout = 12000;
const unavailable = "Windows 自动化不可用，请检查 PowerShell 和目标窗口的访问权限。";
const timedOut = "Windows 操作超时，请确认目标程序可以响应。";
const stopped = "任务已停止。";
const apps = { calculator: "计算器", notepad: "记事本", explorer: "文件资源管理器", paint: "画图", settings: "设置" };
const keys = new Set(["enter", "tab", "escape", "up", "down", "left", "right", "backspace",
  "ctrl+a", "ctrl+c", "ctrl+v", "ctrl+s", "ctrl+f"]);
const validKey = key => keys.has(key);
const failures = {
  window: "目标窗口已变更、关闭或不可用，请重新查看窗口列表。",
  focus: "无法切换到目标窗口，请先手动激活该窗口。",
  control: "控件已变化、被禁用或无法操作，请重新查看窗口控件。",
  input: "请在目标窗口中选中普通文本输入框，密码框不支持自动输入。",
  busy: "请先松开键盘上的 Ctrl、Alt、Shift 和 Windows 键。",
  scroll: "窗口中未找到可滚动区域。",
  launch: "Windows 未能启动该应用，请检查系统应用是否可正常打开。",
  blocked: "Windows 未能发送输入，请检查窗口权限和焦点。",
};

function isAvailable() {
  return process.platform === "win32" && fs.existsSync(shell) && fs.existsSync(script);
}

function valid(action) {
  if (!action || typeof action !== "object") return false;
  const { op, app, hwnd, id, text, key, direction } = action;
  if (op === "windows") return true;
  if (op === "open") return typeof app === "string" && Object.hasOwn(apps, app);
  if (typeof hwnd !== "string" || !/^[1-9]\d{0,9}$/.test(hwnd) || Number(hwnd) > 0xffffffff) return false;
  if (action.title !== undefined && (typeof action.title !== "string" || !action.title.trim() || action.title.length > 160)) return false;
  switch (op) {
    case "focus":
    case "inspect": return true;
    case "click": return typeof id === "string" && /^[0-9a-f]{24}$/.test(id);
    case "type": return typeof text === "string" && text.length > 0 && text.length <= 2048 && !/[\x00-\x1f\x7f]/.test(text);
    case "key": return validKey(key);
    case "scroll": return direction === "up" || direction === "down";
    default: return false;
  }
}

function runOnce(input, signal) {
  return new Promise((resolve, reject) => {
    const child = execFile(shell, args, { windowsHide: true, encoding: "utf8", timeout, maxBuffer, signal },
      (err, stdout) => {
        if (signal?.aborted) return reject(new Error(stopped));
        if (err) return reject(new Error(err.killed ? timedOut : unavailable));
        resolve(stdout);
      });
    // An abort may close stdin before the short JSON request has drained.
    child.stdin.on("error", () => {});
    child.stdin.end(input, "utf8");
  });
}

// Only observations within a single task share an interpreter. The PowerShell
// worker independently rejects all writes. Never replay a failed request.
const readers = new Map();
function closeReaders(signal) {
  if (signal) readers.get(signal)?.close(stopped);
  else for (const reader of readers.values()) reader.close(stopped);
}

function startReader(signal) {
  const child = spawn(shell, [...args, "-ReadOnly"], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  let timer, output = "";
  const abort = () => close(stopped);
  const fail = () => close(unavailable);
  function close(reason) {
    if (readers.get(signal) !== reader) return;
    readers.delete(signal);
    signal.removeEventListener("abort", abort);
    clearTimeout(timer);
    child.kill();
    reader.pending?.reject(new Error(reason));
  }
  const reader = {
    close,
    read(input) {
      return new Promise((resolve, reject) => {
        reader.pending = { resolve, reject };
        clearTimeout(timer);
        timer = setTimeout(() => close(timedOut), timeout);
        child.stdin.write(input + "\n", "utf8");
      });
    },
  };
  readers.set(signal, reader);
  signal.addEventListener("abort", abort, { once: true });
  child.on("error", fail);
  child.on("close", fail);
  child.stdin.on("error", fail);
  child.stdout.on("error", fail);
  child.stdout.setEncoding("utf8").on("data", chunk => {
    output += chunk;
    if (!reader.pending || Buffer.byteLength(output) > maxBuffer) return fail();
    if (!output.endsWith("\n")) return;
    clearTimeout(timer);
    timer = setTimeout(() => close(stopped), 15000);
    reader.pending.resolve(output);
    reader.pending = null;
    output = "";
  });
  return reader;
}

async function execute(action, signal) {
  if (signal?.aborted) throw new Error(stopped);
  if (!valid(action)) throw new Error("不支持的 Windows 操作或参数。");
  if (!isAvailable()) throw new Error("未找到 Windows PowerShell 或 Freedive 组件。");
  // No user-controlled strings are ever interpreted by a command shell or placed in argv.
  const { op, app, hwnd, title, id, text, key, direction } = action;
  const input = JSON.stringify({ op, app, hwnd, title, id, text, key, direction, hostPid: process.pid });
  if (input.length > 16384) throw new Error("Windows 操作参数过长。");
  const reader = signal && (op === "windows" || op === "inspect") && (readers.get(signal) || startReader(signal));
  const reusable = reader && !reader.pending;
  const stdout = await (reusable ? reader.read(input) : runOnce(input, signal));
  if (signal?.aborted) throw new Error(stopped);
  let reply;
  try { reply = JSON.parse(stdout); } catch { /* malformed worker reply */ }
  if (reply?.error && Object.hasOwn(failures, reply.error)) throw new Error(failures[reply.error]);
  if (reply?.ok !== true || (op === "windows" && !Array.isArray(reply.windows)) ||
      (op === "inspect" && !Array.isArray(reply.controls))) {
    if (reusable) reader.close(unavailable);
    throw new Error(unavailable);
  }
  const { ok, ...result } = reply;

  switch (op) {
    case "windows": result.text = "找到 " + result.windows.length + " 个窗口。"; break;
    case "open": result.text = "已请求打开" + apps[app] + "。"; break;
    case "inspect": result.text = "找到 " + result.controls.length + " 个可见控件。"; break;
    case "focus": result.text = "已切换至目标窗口。"; break;
    case "click": result.text = "已操作目标控件。"; break;
    case "type": result.text = "已发送文本。"; break;
    case "key": result.text = "已发送按键。"; break;
    case "scroll": result.text = "已滚动。"; break;
  }
  return result;
}

module.exports = { isAvailable, execute, valid, validKey, closeReaders };
