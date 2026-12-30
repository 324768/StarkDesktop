const { spawn } = require("child_process");
const EventEmitter = require("events");
const { detectSystemProxyEnv } = require("./acp-bridge.cjs");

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

    const proc = spawn("python3", ["-u", "-c", PTY_HELPER_PY, shell, cwd], {
      cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    proc.stdout.on("data", (chunk) => {
      this.emit("data", { id, data: chunk.toString("utf8") });
    });

    proc.stderr.on("data", (chunk) => {
      this.emit("data", { id, data: chunk.toString("utf8") });
    });

    proc.on("exit", (code) => {
      this.sessions.delete(id);
      this.emit("exit", { id, code });
    });

    this.sessions.set(id, { proc, cwd });
    return { id, cwd };
  }

  write(id, data) {
    const s = this.sessions.get(id);
    if (s && s.proc.stdin.writable) {
      s.proc.stdin.write(data);
    }
  }

  kill(id) {
    const s = this.sessions.get(id);
    if (s) {
      try {
        s.proc.kill("SIGTERM");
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
