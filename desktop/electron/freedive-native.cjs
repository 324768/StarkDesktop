const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const shell = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const script = path.join(__dirname, "freedive-windows.ps1");
const apps = { calculator: "计算器", notepad: "记事本", explorer: "文件资源管理器", paint: "画图", settings: "设置" };
const keys = new Set(["enter", "tab", "escape", "up", "down", "left", "right", "backspace",
  "ctrl+a", "ctrl+c", "ctrl+v", "ctrl+s", "ctrl+f"]);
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
    case "key": return keys.has(key);
    case "scroll": return direction === "up" || direction === "down";
    default: return false;
  }
}

async function execute(action, signal) {
  if (signal?.aborted) throw new Error("任务已停止。");
  if (!valid(action)) throw new Error("不支持的 Windows 操作或参数。");
  if (!isAvailable()) throw new Error("未找到 Windows PowerShell 或 Freedive 组件。");
  // No user-controlled strings are ever interpreted by a command shell or placed in argv.
  const { op, app, hwnd, title, id, text, key, direction } = action;
  const input = JSON.stringify({ op, app, hwnd, title, id, text, key, direction, hostPid: process.pid });
  if (input.length > 16384) throw new Error("Windows 操作参数过长。");
  const result = await new Promise((resolve, reject) => {
    const child = execFile(shell, [
      "-NoLogo", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
      "-ExecutionPolicy", "RemoteSigned", "-File", script,
    ], { windowsHide: true, encoding: "utf8", timeout: 12000, maxBuffer: 256 * 1024, signal },
    (err, stdout) => {
      if (signal?.aborted) return reject(new Error("任务已停止。"));
      if (err?.killed) return reject(new Error("Windows 操作超时，请确认目标程序可以响应。"));
      if (!err) {
        try {
          const reply = JSON.parse(stdout);
          if (reply.error && Object.hasOwn(failures, reply.error)) return reject(new Error(failures[reply.error]));
          if (reply.ok === true) {
            const { ok, ...payload } = reply;
            return resolve(payload);
          }
        } catch {}
      }
      reject(new Error("Windows 自动化不可用，请检查 PowerShell 和目标窗口的访问权限。"));
    });
    // An abort may close stdin before the short JSON request has drained.
    child.stdin.on("error", () => {});
    child.stdin.end(input, "utf8");
  });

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

module.exports = { isAvailable, execute };
