// npm uses cmd.exe on Windows, which cannot prefix commands with VAR=value.
// Keep Electron's own argument forwarding and signal handling on every OS.
process.env.ELECTRON_DEV = "1";
require("electron/cli.js");
