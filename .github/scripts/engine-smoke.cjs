"use strict";

const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { AcpBridge } = require("../../desktop/electron/acp-bridge.cjs");

async function check() {
  const file = path.resolve(process.argv[2]);
  const commit = process.argv[3];
  assert.match(commit, /^[a-f0-9]{40}$/);
  const env = process.env;
  env.GROK_DISABLE_AUTOUPDATER = "1";
  env.STARK_BACKEND_BIN = file;
  env.GROK_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "stark-engine-"));
  const bridge = new AcpBridge(process.cwd(), { grokHome: env.GROK_HOME });
  const timeout = setTimeout(() => {
    bridge.shutdown();
    console.error("ACP initialize timed out");
    process.exit(1);
  }, 60000);
  try {
    const version = JSON.parse(execFileSync(file, ["version", "--json"], { encoding: "utf8", timeout: 30000 }));
    assert.ok(version.currentVersion.endsWith("(" + commit.slice(0, 12) + ")"), "Engine commit mismatch");
    const result = await bridge.ensureStarted();
    assert.equal(result.protocolVersion, 1, "Unexpected ACP version");
    assert.equal(bridge.binaryPath, file, "ACP did not start the newly built engine");
    console.log("Stark ACP initialized on " + version.currentVersion);
  } finally {
    bridge.shutdown();
    clearTimeout(timeout);
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
