const { execFile, spawn } = require("child_process");
const EventEmitter = require("events");
const path = require("path");
const { detectSystemProxyEnv } = require("./acp-bridge.cjs");

const isWindows = process.platform === "win32";
const system32 = path.join(process.env.SystemRoot || "C:\\Windows", "System32");

function startPowerShell(cwd, env) {
  // The UI sends complete lines. Keep one shell per tab for location and variables.
  const shell = path.join(system32, "WindowsPowerShell", "v1.0", "powershell.exe");
  // PowerShell 5.1 treats brackets in its startup path as wildcards and can
  // silently start in $PSHOME. Pass the path as data and require a literal match.
  const init = [
    "$OutputEncoding = [Console]::InputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
    "try { Set-Location -LiteralPath $env:STARK_TERMINAL_CWD -ErrorAction Stop } catch { Write-Error $_; exit 1 }",
    "$env:STARK_TERMINAL_CWD = $null",
  ].join("; ");
  return spawn(shell, [
    "-NoLogo", "-NoProfile", "-NonInteractive", "-NoExit", "-Command", init,
  ], { cwd, env: { ...env, STARK_TERMINAL_CWD: path.resolve(cwd || ".") }, windowsHide: true, stdio: "pipe" });
}

function stopPowerShell(proc) {
  if (!proc.pid || proc.exitCode !== null || proc.signalCode !== null) return;
  // Only stop this tab's process tree, including any running external command.
  execFile(path.join(system32, "taskkill.exe"), ["/PID", String(proc.pid), "/T", "/F"],
    { windowsHide: true, timeout: 3000 }, (error) => {
      if (error && proc.exitCode === null && proc.signalCode === null) proc.kill();
    });
}

const PTY_HELPER_PY = `
import os, pty, select, signal, struct, sys, fcntl, termios

shell = sys.argv[1] if len(sys.argv) > 1 else "/bin/zsh"
cwd = sys.argv[2] if len(sys.argv) > 2 else os.getcwd()

pid, fd = pty.fork()
if pid == 0:
    try:
        os.chdir(cwd)
    except Exception:
        pass
    os.environ["TERM"] = "xterm-256color"
    os.environ["COLORTERM"] = "truecolor"
    os.execvp(shell, [shell, "-i"])
else:
    def set_size(rows, cols):
        try:
            fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
        except Exception:
            pass
    set_size(24, 100)
    stdin_fd = sys.stdin.fileno()
    stdout_fd = sys.stdout.fileno()
    while True:
        try:
            rlist, _, _ = select.select([fd, stdin_fd], [], [], 0.25)
        except Exception:
            break
        if fd in rlist:
            try:
                data = os.read(fd, 4096)
                if not data:
                    break
                os.write(stdout_fd, data)
            except OSError:
                break
        if stdin_fd in rlist:
            try:
                inp = os.read(stdin_fd, 4096)
                if not inp:
                    break
                os.write(fd, inp)
            except OSError:
                break
    try:
        os.kill(pid, signal.SIGTERM)
    except Exception:
        pass
`;

class TerminalService extends EventEmitter {
  constructor() {
    super();
    this.sessions = new Map();
  }

  create(id, cwd) {
    this.kill(id);
    const shell = process.env.SHELL || "/bin/zsh";
    const env = detectSystemProxyEnv();
    env.TERM = "xterm-256color";
    env.COLORTERM = "truecolor";

    const proc = isWindows
      ? startPowerShell(cwd, env)
      : spawn("python3", ["-u", "-c", PTY_HELPER_PY, shell, cwd], {
          cwd,
          env,
          stdio: ["pipe", "pipe", "pipe"],
        });

    this.sessions.set(id, { proc, cwd });
    const isCurrent = () => this.sessions.get(id)?.proc === proc;
    const output = (data) => {
      if (isCurrent()) this.emit("data", { id, data });
    };
    if (isWindows) {
      output("Windows PowerShell · 管道模式，不支持全屏交互。Ctrl+C 会重启当前终端并重置工作目录及变量。\r\n");
    }

    proc.stdout.setEncoding("utf8").on("data", output);
    proc.stderr.setEncoding("utf8").on("data", output);
    const reportError = (error) => output("\n[终端错误] " + error.message + "\n");
    proc.on("error", reportError);
    proc.stdin.on("error", reportError);

    proc.on("close", (code) => {
      // A restart can reuse the tab ID before the previous process closes.
      if (!isCurrent()) return;
      this.sessions.delete(id);
      this.emit("exit", { id, code });
    });

    return { id, cwd };
  }

  write(id, data) {
    const s = this.sessions.get(id);
    if (isWindows && s && data === "\x03") {
      // A pipe cannot deliver a console Ctrl+C event.
      this.create(id, s.cwd);
      return;
    }
    if (s && s.proc.stdin.writable) {
      s.proc.stdin.write(data);
    }
  }

  kill(id) {
    const s = this.sessions.get(id);
    if (s) {
      try {
        if (isWindows) stopPowerShell(s.proc);
        else s.proc.kill("SIGTERM");
      } catch {
        // ignore
      }
      this.sessions.delete(id);
    }
  }

  killAll() {
    for (const id of Array.from(this.sessions.keys())) {
      this.kill(id);
    }
  }
}

module.exports = { TerminalService };
