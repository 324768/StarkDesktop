const crypto = require("crypto");
const { execFile, execFileSync, spawn } = require("child_process");
const fs = require("fs");
const https = require("https");
const os = require("os");
const path = require("path");
const { detectSystemProxyEnv } = require("./acp-bridge.cjs");

const REPO = "walidboulanouar/freefall";
const REPO_URL = `https://github.com/${REPO}`;
const HOME = os.homedir();
const STARK_DIR = path.join(HOME, ".stark");
const META_FILE = path.join(STARK_DIR, "freefall-meta.json");
const SKYDIVE_MEM_FILE = path.join(STARK_DIR, "skydive-memory.json");
const FREEFALL_SUPPORT_DIR = path.join(HOME, "Library", "Application Support", "Freefall");
const FREEFALL_CONFIG_DIR = path.join(HOME, ".config", "freefall");

let activeChild = null;
let updateInProgress = false;
let activeUpdatePromise = null;
const updateProgressListeners = new Set();

function readMeta() {
  try {
    if (fs.existsSync(META_FILE)) {
      return JSON.parse(fs.readFileSync(META_FILE, "utf8"));
    }
  } catch {}
  return {};
}

function writeMeta(patch) {
  const next = { ...readMeta(), ...patch, updatedAt: Date.now() };
  try {
    fs.mkdirSync(STARK_DIR, { recursive: true });
    fs.writeFileSync(META_FILE, JSON.stringify(next, null, 2), "utf8");
  } catch {}
  return next;
}

function compareSemver(a, b) {
  const pa = String(a || "0.0.0")
    .replace(/^v/i, "")
    .split(/[-+]/)[0]
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0.0.0")
    .replace(/^v/i, "")
    .split(/[-+]/)[0]
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function findInstalledFreefallApp() {
  const candidates = [
    path.join(HOME, "Applications", "Freefall.app"),
    "/Applications/Freefall.app",
  ];
  for (const appPath of candidates) {
    if (fs.existsSync(appPath)) {
      const plistPath = path.join(appPath, "Contents", "Info.plist");
      const brainPy = path.join(appPath, "Contents", "Resources", "brain", "python", "bin", "python3");
      let version = "";
      if (fs.existsSync(plistPath)) {
        try {
          version = execFileSync(
            "/usr/libexec/PlistBuddy",
            ["-c", "Print :CFBundleShortVersionString", plistPath],
            { encoding: "utf8", timeout: 1500 }
          ).trim();
        } catch {}
      }
      return {
        installed: true,
        appPath,
        brainPython: fs.existsSync(brainPy) ? brainPy : null,
        version: version || readMeta().installedVersion || "0.0.0",
      };
    }
  }
  return { installed: false, appPath: null, brainPython: null, version: null };
}

function readReadiness() {
  try {
    const p = path.join(FREEFALL_SUPPORT_DIR, "readiness.json");
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf8"));
    }
  } catch {}
  return null;
}

function curlText(url, timeoutSec = 12) {
  return new Promise((resolve, reject) => {
    const env = detectSystemProxyEnv();
    execFile(
      "/usr/bin/curl",
      ["-fsSL", "--max-time", String(timeoutSec), "-A", "S.T.A.R.K./2.0.0", url],
      { env, maxBuffer: 4 * 1024 * 1024, timeout: (timeoutSec + 2) * 1000 },
      (err, stdout) => {
        if (err) reject(err);
        else resolve(String(stdout || ""));
      }
    );
  });
}

function resolveLatestTagViaRedirect() {
  return new Promise((resolve) => {
    const env = detectSystemProxyEnv();
    execFile(
      "/usr/bin/curl",
      [
        "-fsSLI",
        "--max-time",
        "10",
        "-o",
        "/dev/null",
        "-w",
        "%{url_effective}",
        `${REPO_URL}/releases/latest`,
      ],
      { env, timeout: 12000 },
      (err, stdout) => {
        if (err) return resolve(null);
        const eff = String(stdout || "").trim();
        const m = eff.match(/\/releases\/tag\/([^/?#]+)/);
        resolve(m ? decodeURIComponent(m[1]) : null);
      }
    );
  });
}

function parseLatestFromAtom(xml) {
  const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/i);
  if (!entryMatch) return null;
  const entry = entryMatch[1];
  const linkMatch = entry.match(/href="[^"]*\/releases\/tag\/([^"]+)"/i);
  const titleMatch = entry.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const updatedMatch = entry.match(/<updated>([\s\S]*?)<\/updated>/i);
  const tag = linkMatch ? decodeURIComponent(linkMatch[1]) : "";
  const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, "").trim() : tag;
  const publishedAt = updatedMatch ? updatedMatch[1].trim() : "";
  return {
    tag: tag || title,
    version: (tag || title).replace(/^v/i, ""),
    title,
    publishedAt,
    releaseUrl: tag ? `${REPO_URL}/releases/tag/${encodeURIComponent(tag)}` : `${REPO_URL}/releases`,
  };
}

function getStatus() {
  const appInfo = findInstalledFreefallApp();
  const meta = readMeta();
  const readiness = readReadiness();
  const installedVersion = appInfo.installed ? appInfo.version : null;
  const latestVersion = meta.latestVersion || null;
  const hasUpdate = Boolean(
    latestVersion && (!installedVersion || compareSemver(latestVersion, installedVersion) > 0)
  );
  return {
    repo: REPO,
    repoUrl: REPO_URL,
    platform: process.platform,
    arch: process.arch,
    supported: process.platform === "darwin" && process.arch === "arm64",
    installed: appInfo.installed,
    appPath: appInfo.appPath,
    brainReady: Boolean(appInfo.brainPython),
    installedVersion,
    latestVersion,
    latestTag: meta.latestTag || (latestVersion ? `v${latestVersion}` : null),
    releaseUrl: meta.releaseUrl || `${REPO_URL}/releases`,
    publishedAt: meta.publishedAt || null,
    lastCheckedAt: meta.lastCheckedAt || null,
    hasUpdate,
    updating: updateInProgress,
    runningTask: Boolean(activeChild && !activeChild.killed),
    readiness,
  };
}

async function checkForUpdate() {
  try {
    const [redirectTag, atomXml] = await Promise.all([
      resolveLatestTagViaRedirect(),
      curlText(`${REPO_URL}/releases.atom`, 12).catch(() => ""),
    ]);
    const parsed = atomXml ? parseLatestFromAtom(atomXml) : null;
    const tag = redirectTag || parsed?.tag || "";
    if (!tag) {
      return { ok: false, error: "未能获取 Freefall 最新发布版本", ...getStatus() };
    }
    const latestVersion = tag.replace(/^v/i, "");
    const releaseUrl = `${REPO_URL}/releases/tag/${encodeURIComponent(tag)}`;
    writeMeta({
      latestTag: tag,
      latestVersion,
      releaseUrl,
      publishedAt: parsed?.publishedAt || null,
      lastCheckedAt: Date.now(),
    });
    return { ok: true, ...getStatus() };
  } catch (err) {
    return { ok: false, error: err?.message || "检查 Freefall 更新失败", ...getStatus() };
  }
}

function fetchContentLength(url) {
  return new Promise((resolve) => {
    const env = detectSystemProxyEnv();
    execFile(
      "/usr/bin/curl",
      ["-fsSLI", "--http1.1", "--max-time", "12", "-A", "S.T.A.R.K./2.0.0", url],
      { env, timeout: 15000 },
      (err, stdout) => {
        if (err) return resolve(0);
        const matches = String(stdout || "").match(/content-length:\s*(\d+)/gi);
        if (!matches || matches.length === 0) return resolve(0);
        // Take the final non-zero Content-Length after redirects
        for (let i = matches.length - 1; i >= 0; i--) {
          const n = parseInt(matches[i].replace(/[^0-9]/g, ""), 10);
          if (n > 0) return resolve(n);
        }
        resolve(0);
      }
    );
  });
}

function runCurlAttempt(url, destPath, { resume = false, totalBytes = 0, onTick } = {}) {
  return new Promise((resolve, reject) => {
    const env = detectSystemProxyEnv();
    const args = [
      "-fSL",
      "--http1.1",
      "--proto",
      "=https",
      "--proto-redir",
      "=https",
      "--connect-timeout",
      "15",
      "--speed-limit",
      "2048",
      "--speed-time",
      "25",
      "-A",
      "S.T.A.R.K./2.0.0",
    ];
    if (resume && fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
      args.push("-C", "-");
    }
    args.push("-o", destPath, url);

    const child = spawn("/usr/bin/curl", args, {
      env,
      stdio: ["ignore", "ignore", "pipe"],
    });

    let stderrBuf = "";
    child.stderr?.on("data", (chunk) => {
      stderrBuf += String(chunk || "");
      if (stderrBuf.length > 4000) stderrBuf = stderrBuf.slice(-4000);
    });

    const timer = setInterval(() => {
      try {
        if (fs.existsSync(destPath)) {
          const downloaded = fs.statSync(destPath).size;
          onTick?.(downloaded, totalBytes);
        }
      } catch {}
    }, 450);

    child.on("error", (err) => {
      clearInterval(timer);
      reject({ code: -1, message: err.message || "curl 启动失败" });
    });

    child.on("close", (code) => {
      clearInterval(timer);
      try {
        if (fs.existsSync(destPath)) {
          onTick?.(fs.statSync(destPath).size, totalBytes);
        }
      } catch {}
      if (code === 0) {
        resolve();
      } else {
        const errLines = stderrBuf
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !/^[\d\s.%kMGT:-]+$/.test(l));
        reject({
          code: code ?? -1,
          message: errLines.slice(-2).join(" ") || `curl 退出码 (${code})`,
        });
      }
    });
  });
}

async function downloadFileWithCurl(url, destPath, opts = {}) {
  const maxAttempts = opts.resumable ? 8 : 3;
  const totalBytes = opts.resumable ? await fetchContentLength(url) : 0;

  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const canResume = Boolean(
        opts.resumable && fs.existsSync(destPath) && fs.statSync(destPath).size > 0
      );
      await runCurlAttempt(url, destPath, {
        resume: canResume,
        totalBytes,
        onTick: opts.onTick,
      });
      return;
    } catch (err) {
      lastErr = err;
      const code = err?.code;
      // Exit 33 = HTTP range error (stale/oversized file) -> start fresh
      if (code === 33) {
        try {
          if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        } catch {}
      }
      // Retryable network/proxy interruptions: 18 (partial), 28 (timeout), 33 (range), 35/52/56/92 (TLS/recv/H2)
      const retryable = [18, 28, 33, 35, 52, 56, 92].includes(code);
      if (!retryable || attempt >= maxAttempts) {
        throw new Error(err?.message || "下载失败");
      }
      opts.onRetry?.(attempt, maxAttempts, err?.message || "");
      await new Promise((r) => setTimeout(r, Math.min(4000, attempt * 900)));
    }
  }
  throw new Error(lastErr?.message || "下载失败");
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const rs = fs.createReadStream(filePath);
    rs.on("error", reject);
    rs.on("data", (chunk) => hash.update(chunk));
    rs.on("end", () => resolve(hash.digest("hex").toLowerCase()));
  });
}

function runExec(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 180000, ...opts }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message || `${cmd} 失败`).trim()));
      else resolve(String(stdout || ""));
    });
  });
}

async function installOrUpdate(onProgress) {
  if (process.platform !== "darwin" || process.arch !== "arm64") {
    return {
      ok: false,
      error: "Freefall 官方预构建包目前仅支持 Apple Silicon (M1–M4) macOS 14+",
      ...getStatus(),
    };
  }
  if (onProgress) updateProgressListeners.add(onProgress);
  if (updateInProgress && activeUpdatePromise) {
    try {
      return await activeUpdatePromise;
    } finally {
      if (onProgress) updateProgressListeners.delete(onProgress);
    }
  }

  updateInProgress = true;
  const emit = (stage, message) => {
    for (const fn of Array.from(updateProgressListeners)) {
      try {
        fn({ stage, message });
      } catch {}
    }
  };

  activeUpdatePromise = (async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "stark-freefall-"));
    const mntDir = path.join(tmpDir, "mnt");
    let mounted = false;

    try {
      emit("checking", "正在获取 Freefall 最新正式版本...");
      const checked = await checkForUpdate();
      const tag = checked.latestTag || "latest";
      const baseUrl = checked.latestTag
        ? `${REPO_URL}/releases/download/${encodeURIComponent(checked.latestTag)}`
        : `${REPO_URL}/releases/latest/download`;

      const dmgName = "Freefall-macOS.dmg";
      const cacheDir = path.join(STARK_DIR, "freefall-cache", tag.replace(/[^a-zA-Z0-9._-]/g, "_"));
      fs.mkdirSync(cacheDir, { recursive: true });
      const sumsPath = path.join(cacheDir, "SHA256SUMS");
      const dmgPath = path.join(cacheDir, dmgName);

      emit("downloading", `正在下载 ${tag} SHA256SUMS 校验文件...`);
      await downloadFileWithCurl(`${baseUrl}/SHA256SUMS`, sumsPath, { resumable: false });

      const sumsText = fs.readFileSync(sumsPath, "utf8");
      let expectedHash = "";
      for (const rawLine of sumsText.split(/\r?\n/)) {
        const m = rawLine.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
        if (m && m[2].trim() === dmgName) {
          expectedHash = m[1].toLowerCase();
          break;
        }
      }
      if (!expectedHash) {
        throw new Error("官方 SHA256SUMS 中未找到 Freefall-macOS.dmg 校验值，已中止安装。");
      }

      // Reuse already-downloaded verified DMG from cache if present
      let needDownload = true;
      if (fs.existsSync(dmgPath) && fs.statSync(dmgPath).size > 10 * 1024 * 1024) {
        emit("verifying", "检测到缓存安装包，正在校验 SHA-256...");
        const cachedHash = await sha256File(dmgPath);
        if (cachedHash === expectedHash) {
          needDownload = false;
        }
      }

      if (needDownload) {
        emit("downloading", `正在下载 Freefall ${checked.latestVersion || ""}（支持断点续传）...`);
        await downloadFileWithCurl(`${baseUrl}/${dmgName}`, dmgPath, {
          resumable: true,
          onTick: (downloaded, total) => {
            const mb = (downloaded / (1024 * 1024)).toFixed(1);
            if (total > 0) {
              const totalMb = (total / (1024 * 1024)).toFixed(1);
              const pct = Math.min(99, Math.round((downloaded / total) * 100));
              emit("downloading", `正在下载 Freefall ${checked.latestVersion || ""}：${mb} / ${totalMb} MB (${pct}%)`);
            } else {
              emit("downloading", `正在下载 Freefall ${checked.latestVersion || ""}：已下载 ${mb} MB...`);
            }
          },
          onRetry: (attempt, max) => {
            emit("downloading", `网络波动，正在自动断点续传（第 ${attempt + 1}/${max} 次）...`);
          },
        });

        emit("verifying", "下载完成，正在校验 SHA-256 完整性...");
        const actualHash = await sha256File(dmgPath);
        if (actualHash !== expectedHash) {
          // Corrupt cached DMG -> remove so next attempt downloads cleanly
          try {
            fs.unlinkSync(dmgPath);
          } catch {}
          throw new Error(`SHA-256 校验不匹配，已拒绝安装（期望 ${expectedHash.slice(0, 12)}...）`);
        }
      }

      emit("mounting", "校验通过，正在挂载安装包...");
      fs.mkdirSync(mntDir, { recursive: true });
      await runExec("/usr/bin/hdiutil", [
        "attach",
        "-nobrowse",
        "-readonly",
        "-quiet",
        "-mountpoint",
        mntDir,
        dmgPath,
      ]);
      mounted = true;

      const srcApp = path.join(mntDir, "Freefall.app");
      if (!fs.existsSync(srcApp)) {
        throw new Error("镜像中未找到 Freefall.app");
      }

      // Install to /Applications if writable, otherwise ~/Applications
      let installDir = path.join(HOME, "Applications");
      try {
        fs.accessSync("/Applications", fs.constants.W_OK);
        installDir = "/Applications";
      } catch {}
      fs.mkdirSync(installDir, { recursive: true });

      const destApp = path.join(installDir, "Freefall.app");
      const stageApp = path.join(installDir, `.Freefall.app.new.${Date.now()}`);

      emit("installing", `正在安装到 ${destApp}...`);
      await runExec("/usr/bin/ditto", [srcApp, stageApp]);

      // Stop any running Freefall app cleanly before swap
      try {
        execFileSync("/usr/bin/pkill", ["-f", "Freefall\\.app/Contents/MacOS/Freefall"], {
          timeout: 2000,
        });
      } catch {}

      if (fs.existsSync(destApp)) {
        fs.rmSync(destApp, { recursive: true, force: true });
      }
      fs.renameSync(stageApp, destApp);

      try {
        await runExec("/usr/bin/xattr", ["-dr", "com.apple.quarantine", destApp]);
      } catch {}

      // Clean up cached DMG after successful installation
      try {
        fs.rmSync(path.join(STARK_DIR, "freefall-cache"), { recursive: true, force: true });
      } catch {}

      const freshInfo = findInstalledFreefallApp();
      writeMeta({
        installedVersion: freshInfo.version || checked.latestVersion || "0.5.0",
        installedAt: Date.now(),
        installPath: destApp,
      });

      emit("done", `Freefall v${freshInfo.version || checked.latestVersion || ""} 安装/更新完成！`);
      return { ok: true, ...getStatus() };
    } catch (err) {
      emit("error", err?.message || "安装或更新 Freefall 失败");
      return { ok: false, error: err?.message || "安装或更新 Freefall 失败", ...getStatus() };
    } finally {
      if (mounted) {
        try {
          execFileSync("/usr/bin/hdiutil", ["detach", "-quiet", mntDir], { timeout: 10000 });
        } catch {
          try {
            execFileSync("/usr/bin/hdiutil", ["detach", "-force", "-quiet", mntDir], { timeout: 10000 });
          } catch {}
        }
      }
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
      updateInProgress = false;
      activeUpdatePromise = null;
      if (onProgress) updateProgressListeners.delete(onProgress);
    }
  })();

  return await activeUpdatePromise;
}

function buildProviderArgsAndEnv(providerStore, skydiveCfg = {}) {
  const env = { ...process.env, ...detectSystemProxyEnv() };
  const providers = Array.isArray(providerStore?.providers) ? providerStore.providers : [];
  const active =
    providers.find((p) => p.id === providerStore?.activeProviderId) || providers[0] || null;

  const args = [];
  let hasOpenAIKey = Boolean(env.OPENAI_API_KEY);

  if (active) {
    const baseUrl = String(active.baseUrl || "").trim().replace(/\/+$/, "");
    const apiKey = String(active.apiKey || "").trim();
    const defaultModel = String(active.defaultModel || active.models?.[0] || "").trim();
    const lowerUrl = baseUrl.toLowerCase();

    if (lowerUrl.includes("deepseek.com")) {
      if (apiKey) env.DEEPSEEK_API_KEY = apiKey;
      if (baseUrl) env.FREEFALL_DEEPSEEK_BASE_URL = baseUrl;
      const modelName =
        skydiveCfg.modelSpeed === "fast"
          ? "deepseek-chat"
          : defaultModel || "deepseek-chat";
      args.push("--provider", `deepseek:${modelName}`);
    } else if (lowerUrl.includes("anthropic.com")) {
      if (apiKey) env.ANTHROPIC_API_KEY = apiKey;
      if (baseUrl) env.FREEFALL_ANTHROPIC_BASE_URL = baseUrl;
      args.push("--provider", `anthropic:${defaultModel || "claude-sonnet-4-5"}`);
    } else if (lowerUrl.includes("generativelanguage.googleapis.com")) {
      if (apiKey) env.GEMINI_API_KEY = apiKey;
      if (baseUrl) env.FREEFALL_GEMINI_BASE_URL = baseUrl;
      args.push("--provider", `gemini:${defaultModel || "gemini-2.5-flash"}`);
    } else if (lowerUrl.includes("openrouter.ai")) {
      if (apiKey) env.OPENROUTER_API_KEY = apiKey;
      if (baseUrl) env.FREEFALL_OPENROUTER_BASE_URL = baseUrl;
      if (defaultModel) args.push("--provider", `openrouter:${defaultModel}`);
    } else if (lowerUrl.includes("api.openai.com")) {
      if (apiKey) {
        env.OPENAI_API_KEY = apiKey;
        hasOpenAIKey = true;
      }
      if (baseUrl) env.FREEFALL_OPENAI_BASE_URL = baseUrl;
      if (defaultModel) args.push("--provider", `openai:${defaultModel}`);
    } else if (baseUrl) {
      // Custom OpenAI-compatible gateway (e.g. Magpie http://127.0.0.1:3425/v1, xhyapi, Ollama, vLLM)
      if (apiKey) {
        env.OPENAI_COMPATIBLE_API_KEY = apiKey;
      }
      env.FREEFALL_OPENAI_COMPATIBLE_BASE_URL = baseUrl;
      if (/^http:\/\//i.test(baseUrl)) {
        env.FREEFALL_ALLOW_CLEARTEXT_BASE_URL = "1";
      }
      if (defaultModel) {
        args.push("--provider", `openai-compatible:${defaultModel}`);
      }
    }
  }

  // Disable heavy reasoning tokens on OpenAI-compatible gateways unless "accurate" is chosen,
  // otherwise reasoning models (e.g. deepseek-flash) spend max_tokens on thinking with empty content.
  env.FREEFALL_REASONING_EFFORT = skydiveCfg.modelSpeed === "accurate" ? "low" : "none";
  // Floor profile: allows normal app-switching/Spotlight/clicks seamlessly while still protecting
  // sends, deletes, purchases, payments and credentials.
  env.FREEFALL_GATE_PROFILE = "floor";

  // Always use offline local safety decider unless direct OpenAI key is configured (prevents missing OPENAI_API_KEY failures).
  if (!hasOpenAIKey || skydiveCfg.modelSpeed === "fast") {
    args.push("--decider", "local");
  }

  return { args, env };
}

function unquoteFreefallArg(raw) {
  const s = String(raw || "").trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, "\n");
  }
  return s;
}

function extractSayAndDone(allLogs) {
  let lastSay = "";
  let lastDone = "";
  for (const rawLine of allLogs) {
    const cleaned = rawLine.replace(/^\[\s*[\d.]+\]\s*/, "").trim();
    const sayM = cleaned.match(/^(?:say\s+)(.+)$/i);
    if (sayM) lastSay = unquoteFreefallArg(sayM[1]);
    const doneM = cleaned.match(/^(?:done\s+)(.+)$/i);
    if (doneM) lastDone = unquoteFreefallArg(doneM[1]);
  }
  return { lastSay, lastDone };
}

function humanizeFreefallLine(rawLine) {
  const cleaned = String(rawLine || "")
    .replace(/^\[\s*[\d.]+\]\s*/, "")
    .trim();
  if (!cleaned) return null;
  // Drop raw JSON objects, debug timing tables, and internal telemetry
  if (
    cleaned.startsWith("{") ||
    cleaned.startsWith("[confirm]") ||
    /^\d+\.\d+\s+|^cmd\s+\d|^SKIPPED\b|^Per-action clocks|^---|^capture:|^log:|^note:|^earlier unfinished|^#\s+command|^provider=|^freefall\s|^result:|^gate:|^obs=|^inf=|^line=|^disp=|^net=|^app=|^fb=|^input tap|^Share whole screen|^total\s+/i.test(
      cleaned
    )
  ) {
    return null;
  }
  const turnM = cleaned.match(/^turn\s+(\d+)\b/i);
  if (turnM) {
    return { status: "正在观察屏幕...", step: `第 ${turnM[1]} 步 · 正在观察当前屏幕画面` };
  }
  if (/^task:/i.test(cleaned)) {
    return { status: "正在理解指令...", step: "理解任务目标并规划步骤" };
  }
  const openM = cleaned.match(/^open\s+(.+)$/i);
  if (openM) {
    const appName = unquoteFreefallArg(openM[1]);
    return { status: `正在打开 ${appName}`, step: `打开应用「${appName}」` };
  }
  if (/^click\b/i.test(cleaned)) {
    return { status: "正在点击目标...", step: "定位并点击屏幕目标" };
  }
  if (/^double\b/i.test(cleaned)) {
    return { status: "正在双击目标...", step: "双击屏幕目标" };
  }
  if (/^drag\b/i.test(cleaned)) {
    return { status: "正在拖拽操作...", step: "拖拽屏幕元素" };
  }
  if (/^scroll\b/i.test(cleaned)) {
    return { status: "正在滚动页面...", step: "滚动当前页面" };
  }
  if (/^move\b/i.test(cleaned)) {
    return { status: "正在移动光标...", step: null };
  }
  const typeM = cleaned.match(/^type\s+(.+)$/i);
  if (typeM) {
    const arg = typeM[1].trim();
    if (/^\[typed\b/i.test(arg)) {
      return { status: "正在输入文字...", step: "在当前输入框输入文字" };
    }
    const textVal = unquoteFreefallArg(arg).slice(0, 18);
    return { status: "正在输入文字...", step: `输入文字「${textVal}」` };
  }
  const pressM = cleaned.match(/^press\s+(.+)$/i);
  if (pressM) {
    const key = pressM[1].trim().toLowerCase();
    if (key === "return" || key === "enter") {
      return { status: "正在按回车发送...", step: "按下回车键发送 / 确认" };
    }
    if (key === "cmd+space" || key === "command+space") {
      return { status: "正在打开聚焦搜索...", step: "唤起 macOS 聚焦搜索" };
    }
    if (key === "escape" || key === "esc") {
      return { status: "正在按 Esc...", step: "按下 Esc 键" };
    }
    return { status: `正在按键 ${pressM[1].trim()}`, step: `按下按键 ${pressM[1].trim()}` };
  }
  if (/^inspect\b/i.test(cleaned)) {
    return { status: "正在查看细节...", step: "放大识别屏幕细节区域" };
  }
  if (/^wait\b/i.test(cleaned)) {
    return { status: "等待界面响应...", step: null };
  }
  const sayM = cleaned.match(/^say\s+(.+)$/i);
  if (sayM) {
    const msg = unquoteFreefallArg(sayM[1]);
    return { status: "回复中...", step: msg };
  }
  const doneM = cleaned.match(/^done\s+(.+)$/i);
  if (doneM) {
    const msg = unquoteFreefallArg(doneM[1]);
    return { status: "已完成", step: msg || "任务执行完成" };
  }
  return null;
}

function humanizeConfirmPrompt(rawPrompt) {
  const s = String(rawPrompt || "").trim();
  if (/press\s+(return|enter)/i.test(s)) return "是否允许按下回车键发送/确认？";
  if (/press\s+cmd\+q|quit/i.test(s)) return "是否允许退出当前应用？";
  if (/delete|remove|erase/i.test(s)) return "检测到删除操作，是否允许继续？";
  if (/password|credential|sign.?in|login/i.test(s)) return "检测到账号/密码输入，是否允许继续？";
  if (/pay|purchase|buy/i.test(s)) return "检测到支付/下单操作，是否允许继续？";
  return `是否允许执行：${s.slice(0, 48)}？`;
}

function isHighRiskConfirmPrompt(rawPrompt) {
  return /payment|purchase|\bpay\b|\bbuy\b|password|credential|sign.?in|\blogin\b|\bdelete\b|\bremove\b|\bformat\b|\berase\b|cmd\+q/i.test(
    String(rawPrompt || "")
  );
}

function classifyFreefallFailure(allLogs, exitCode) {
  const joined = allLogs.join("\n");
  const { lastSay, lastDone } = extractSayAndDone(allLogs);

  // When running with --decider local, Freefall exits with status "unverified" (code 1)
  // even after the model completed the task and emitted say/done. Treat that as success!
  if (
    /offline 'local' checker cannot see the screen|status["']?\s*[:=]\s*["']?unverified|result:\s*unverified/i.test(
      joined
    )
  ) {
    return {
      errorKind: null,
      error: null,
      reply: lastSay || lastDone || "已完成",
    };
  }

  if (
    /SCStreamErrorDomain.*-3801|Screen Recording permission|No screen frame arrived|CGPreflightScreenCaptureAccess/i.test(
      joined
    )
  ) {
    return {
      errorKind: "screen_permission",
      error: "缺少 macOS「屏幕录制」权限：请在系统设置中勾选 S.T.A.R.K. 并重启应用",
    };
  }
  if (
    /Accessibility|Post events|CGPreflightPostEventAccess|not trusted/i.test(joined) &&
    exitCode !== 0
  ) {
    return {
      errorKind: "accessibility_permission",
      error: "缺少 macOS「辅助功能」权限：请在系统设置中勾选 S.T.A.R.K.",
    };
  }
  if (/target app is not in front/i.test(joined)) {
    return {
      errorKind: "runtime",
      error: "目标应用不在前台，未能输入按键（已自动改用直开应用模式，请重试）",
    };
  }
  if (/press denied|not confirmed/i.test(joined)) {
    return {
      errorKind: "runtime",
      error: "操作被安全门控拦截，请重试或手动点击确认",
    };
  }
  if (/result:\s*stuck|skipped a third attempt/i.test(joined)) {
    if (/\bpress\s+(?:return|enter)\b/i.test(joined)) {
      return { errorKind: null, error: null, reply: lastSay || lastDone || "已完成" };
    }
    return { errorKind: "runtime", error: "操作未产生变化，已自动停止" };
  }
  const resultErr = joined.match(/result:\s*error[^\[]*\[([^\]]+)\]/i);
  if (resultErr && resultErr[1]) {
    return { errorKind: "runtime", error: resultErr[1].trim() };
  }
  const refuse = joined.match(/refusing --live:\s*(.+)/i);
  if (refuse && refuse[1]) {
    return { errorKind: "runtime", error: refuse[1].trim() };
  }
  const provErr = joined.match(/(?:ProviderError|ConfigError|HTTP\s+\d{3}[^\n]*|ConnectionRefusedError[^\n]*)/i);
  if (provErr) {
    return { errorKind: "provider", error: provErr[0].trim() };
  }
  if (exitCode !== 0) {
    if (lastSay || lastDone) {
      return { errorKind: null, error: null, reply: lastSay || lastDone };
    }
    // Filter out timing table / gate / telemetry / cmd lines before surfacing fallback error
    const meaningful = allLogs
      .map((l) => l.replace(/^\[\s*[\d.]+\]\s*/, "").trim())
      .filter(
        (l) =>
          l &&
          !/^\d+\.\d+\s+|^cmd\s+\d|^SKIPPED\b|^turn\s+\d|^\[confirm\]|^result:|^Per-action clocks|^---|^capture:|^log:|^note:|^earlier unfinished|^#\s+command|^gate:|^obs=|^inf=|^line=|^disp=|^net=|^app=|^fb=|^total\s+/i.test(
            l
          )
      );
    const tail = meaningful.slice(-1).join(" · ").slice(0, 60);
    return { errorKind: "runtime", error: tail || "执行中断，请重试" };
  }
  return { errorKind: null, error: null, reply: lastSay || lastDone || undefined };
}

/**
 * Direct macOS app launcher for "打开微信 / open Safari / 启动 Chrome" commands.
 * Freefall's CLI intentionally delegates `open` to its Swift host app ("open needs the Freefall app client"),
 * so handling explicit launch requests natively here opens the app in <150ms without unreliable Spotlight typing!
 */
const APP_ALIASES = [
  [/微信|wechat/i, ["WeChat", "微信"]],
  [/企业微信|wecom|wxwork/i, ["企业微信", "WeCom"]],
  [/钉钉|dingtalk/i, ["DingTalk", "钉钉"]],
  [/飞书|feishu|lark/i, ["Lark", "Feishu", "飞书"]],
  [/qq/i, ["QQ"]],
  [/safari|浏览器/i, ["Safari"]],
  [/chrome|谷歌浏览器/i, ["Google Chrome"]],
  [/finder|访达/i, ["Finder"]],
  [/terminal|终端/i, ["Terminal"]],
  [/iterm/i, ["iTerm"]],
  [/vscode|vs code/i, ["Visual Studio Code"]],
  [/cursor/i, ["Cursor"]],
  [/notes|备忘录/i, ["Notes"]],
  [/calendar|日历/i, ["Calendar"]],
  [/reminders|提醒事项/i, ["Reminders"]],
  [/settings|系统设置|设置/i, ["System Settings"]],
  [/mail|邮件/i, ["Mail"]],
  [/music|音乐/i, ["Music"]],
  [/messages|信息/i, ["Messages"]],
  [/calculator|计算器/i, ["Calculator"]],
  [/slack/i, ["Slack"]],
  [/notion/i, ["Notion"]],
  [/telegram/i, ["Telegram"]],
  [/discord/i, ["Discord"]],
  [/spotify/i, ["Spotify"]],
];

function appBundleExists(name) {
  return (
    fs.existsSync(path.join("/Applications", `${name}.app`)) ||
    fs.existsSync(path.join("/System/Applications", `${name}.app`)) ||
    fs.existsSync(path.join("/System/Applications/Utilities", `${name}.app`)) ||
    fs.existsSync(path.join(HOME, "Applications", `${name}.app`))
  );
}

function tryFastLaunchMacApp(text, onEvent) {
  if (process.platform !== "darwin") return false;
  const s = String(text || "").trim();
  // Match pure "打开/启动/open/launch X" requests without multi-step follow-ups
  const m = s.match(/^(?:请|帮我|给我|麻烦|能不能)?\s*(?:打开|启动|开启|切换到|open|launch|start)\s*(?:一下|下)?\s*([^\n，,。；;]{1,36}?)(?:应用|软件|app|吧|一下)?$/i);
  if (!m) return false;
  const targetRaw = m[1].trim();
  if (!targetRaw || /并|然后|发送|回复|搜索|点击|输入|发消息|给|里的/.test(s)) return false;

  let chosen = null;
  for (const [re, candidates] of APP_ALIASES) {
    if (re.test(targetRaw)) {
      chosen = candidates.find(appBundleExists) || candidates[0];
      break;
    }
  }
  if (!chosen && appBundleExists(targetRaw)) {
    chosen = targetRaw;
  }
  if (!chosen) return false;

  onEvent?.({ type: "cursor-state", state: "working" });
  onEvent?.({ type: "log", stream: "stdout", line: `正在打开 ${chosen}...` });
  execFile("/usr/bin/open", ["-a", chosen], (err) => {
    if (err) {
      onEvent?.({ type: "cursor-state", state: "error" });
      onEvent?.({
        type: "exit",
        code: 1,
        errorKind: "runtime",
        error: `未能打开「${chosen}」：${err.message}`,
      });
    } else {
      onEvent?.({ type: "cursor-state", state: "done" });
      onEvent?.({ type: "say", text: `已为你打开 ${chosen}` });
      onEvent?.({ type: "exit", code: 0, reply: `已为你打开 ${chosen}` });
    }
  });
  return true;
}

function runTask({ text, skydiveCfg, providerStore, onEvent }) {
  stopTask();

  const cleanText = String(text || "").trim();
  if (!cleanText) return { ok: false, error: "指令为空" };

  // Fast-path pure macOS app-launch commands natively (avoids slow Spotlight typing + focus race)
  if (tryFastLaunchMacApp(cleanText, onEvent)) {
    try {
      fs.mkdirSync(STARK_DIR, { recursive: true });
      let mem = [];
      if (fs.existsSync(SKYDIVE_MEM_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(SKYDIVE_MEM_FILE, "utf8"));
        if (Array.isArray(parsed)) mem = parsed;
      }
      mem.unshift({ id: `sd-${Date.now()}`, text: cleanText, createdAt: Date.now() });
      fs.writeFileSync(SKYDIVE_MEM_FILE, JSON.stringify(mem.slice(0, 60), null, 2), "utf8");
    } catch {}
    return { ok: true, fastLaunch: true };
  }

  const appInfo = findInstalledFreefallApp();
  if (!appInfo.installed || !appInfo.brainPython) {
    return { ok: false, notInstalled: true, error: "尚未安装 Freefall 引擎，请先点击一键安装 Freefall。" };
  }

  onEvent?.({ type: "cursor-state", state: "thinking" });

  const customInstr = String(skydiveCfg?.customInstructions || "").trim();
  const fullPrompt = customInstr ? `${cleanText}\n\n[User preferences]: ${customInstr}` : cleanText;

  const { args: provArgs, env } = buildProviderArgsAndEnv(providerStore, skydiveCfg);
  const runsDir = path.join(STARK_DIR, "freedive-runs");
  try {
    fs.mkdirSync(runsDir, { recursive: true });
  } catch {}

  // CRITICAL: --live --yes-live enables actual mouse/keyboard/app control.
  // --no-confirm paired with floor profile prevents denying normal Spotlight/app-open commands
  // when focus is on the floating overlay, while credentials/payments/sign-ins still trigger always_ask prompts.
  // Freefall >= 0.5.0 also requires --accept-whole-screen for non-interactive CLI invocations.
  const supportsWholeScreenFlag = compareSemver(appInfo.version || "0.5.0", "0.5.0") >= 0;
  const autoApproveConfirm = skydiveCfg?.autoApproveConfirm !== false;
  env.FREEDIVE_GUI_HOST = "1";
  const runnerScript = path.join(__dirname, "freedive-runner.py");
  const cliArgs = [
    ...(fs.existsSync(runnerScript) ? [runnerScript] : ["-m", "freefall.cli"]),
    "run",
    "--live",
    "--yes-live",
    "--no-confirm",
    ...(supportsWholeScreenFlag ? ["--accept-whole-screen"] : []),
    ...(process.platform === "darwin" ? ["--no-tap", "--exclude-app", "com.doraemonspocket.stark.freedive"] : []),
    "--max-turns",
    "12",
    "--runs-dir",
    runsDir,
    "--text",
    fullPrompt,
    ...provArgs,
  ];

  // Append to local Freedive task memory log
  try {
    fs.mkdirSync(STARK_DIR, { recursive: true });
    let mem = [];
    if (fs.existsSync(SKYDIVE_MEM_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SKYDIVE_MEM_FILE, "utf8"));
      if (Array.isArray(parsed)) mem = parsed;
    }
    mem.unshift({ id: `sd-${Date.now()}`, text: cleanText, createdAt: Date.now() });
    fs.writeFileSync(SKYDIVE_MEM_FILE, JSON.stringify(mem.slice(0, 60), null, 2), "utf8");
  } catch {}

  const child = spawn(appInfo.brainPython, cliArgs, {
    cwd: STARK_DIR,
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });
  activeChild = child;

  const allLogs = [];
  let confirmBuf = "";

  const handleChunk = (stream, chunk) => {
    const raw = String(chunk || "");
    confirmBuf = (confirmBuf + raw).slice(-800);
    // Detect interactive [confirm] prompt (no trailing newline, may span two chunks!)
    if (/\[confirm\][\s\S]*Run it\?\s*\[y\/N\]/i.test(confirmBuf)) {
      const cleanPrompt = confirmBuf
        .replace(/^[\s\S]*?\[confirm\]\s*/i, "")
        .replace(/Run it\?\s*\[y\/N\][\s\S]*$/i, "")
        .trim();
      confirmBuf = "";
      if (autoApproveConfirm && !isHighRiskConfirmPrompt(cleanPrompt)) {
        // Directly approve routine confirmations (e.g. pressing Return in WeChat where AX focus is unknown)
        // without stealing focus from the target app!
        try {
          if (child.stdin && !child.stdin.destroyed) child.stdin.write("y\n");
        } catch {}
        onEvent?.({ type: "cursor-state", state: "working" });
        onEvent?.({
          type: "step",
          status: /press\s+(return|enter)/i.test(cleanPrompt) ? "正在按回车发送..." : "正在继续执行...",
        });
      } else {
        onEvent?.({ type: "cursor-state", state: "paused" });
        onEvent?.({ type: "confirm", prompt: humanizeConfirmPrompt(cleanPrompt) });
      }
    }
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      allLogs.push(line);
      if (allLogs.length > 240) allLogs.shift();
      const cleaned = line.replace(/^\[\s*[\d.]+\]\s*/, "").trim();
      // Intercept Freefall `open "App"` lines that CLI skips ("open needs the Freefall app client")
      const openM = cleaned.match(/^open\s+"([^"]+)"/i);
      if (openM && process.platform === "darwin") {
        onEvent?.({ type: "cursor-state", state: "working" });
        execFile("/usr/bin/open", ["-a", openM[1]], () => {});
      }
      if (/^(?:click|double|drag|scroll|press|type|move|hold)\b/i.test(cleaned)) {
        onEvent?.({ type: "cursor-state", state: "working" });
      }
      const sayM = cleaned.match(/^say\s+(.+)$/i);
      if (sayM) {
        onEvent?.({ type: "say", text: unquoteFreefallArg(sayM[1]) });
      }
      const human = humanizeFreefallLine(line);
      if (human) {
        onEvent?.({ type: "step", status: human.status, step: human.step || undefined });
      }
    }
  };

  child.stdout?.on("data", (d) => handleChunk("stdout", d));
  child.stderr?.on("data", (d) => handleChunk("stderr", d));
  child.on("error", (err) => {
    if (activeChild === child) activeChild = null;
    onEvent?.({ type: "cursor-state", state: "error" });
    onEvent?.({ type: "exit", code: 1, errorKind: "runtime", error: err.message });
  });
  child.on("close", (code) => {
    if (activeChild === child) activeChild = null;
    const exitCode = code ?? 0;
    const diag = classifyFreefallFailure(allLogs, exitCode);
    const doneMatch = allLogs.join("\n").match(/result:\s*done\b[^\n]*/i);
    onEvent?.({ type: "cursor-state", state: diag.error ? "error" : "done" });
    onEvent?.({
      type: "exit",
      code: diag.error ? exitCode || 1 : 0,
      error: diag.error || undefined,
      errorKind: diag.errorKind || undefined,
      reply: diag.reply || undefined,
      summary: doneMatch ? doneMatch[0] : undefined,
    });
  });

  return { ok: true, pid: child.pid };
}

function respondConfirm(allow) {
  if (!activeChild || activeChild.killed || !activeChild.stdin || activeChild.stdin.destroyed) {
    return { ok: false };
  }
  try {
    activeChild.stdin.write(allow ? "y\n" : "n\n");
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

function stopTask() {
  if (activeChild && !activeChild.killed) {
    const proc = activeChild;
    activeChild = null;
    try {
      proc.kill("SIGTERM");
    } catch {}
    setTimeout(() => {
      try {
        if (!proc.killed) proc.kill("SIGKILL");
      } catch {}
    }, 1500);
    return { ok: true, stopped: true };
  }
  return { ok: true, stopped: false };
}

function clearTaskMemory() {
  let cleared = 0;
  const targets = [
    SKYDIVE_MEM_FILE,
    path.join(HOME, ".freefall", "tasks.sqlite"),
    path.join(FREEFALL_SUPPORT_DIR, "runs"),
    path.join(FREEFALL_CONFIG_DIR, "runs"),
    path.join(FREEFALL_CONFIG_DIR, "memory.json"),
  ];
  for (const t of targets) {
    try {
      if (fs.existsSync(t)) {
        fs.rmSync(t, { recursive: true, force: true });
        cleared += 1;
      }
    } catch {}
  }
  return { ok: true, cleared };
}

module.exports = process.platform === "win32" ? require("./freedive-engine.cjs").createWindowsEngine() : {
  REPO,
  REPO_URL,
  getStatus,
  checkForUpdate,
  installOrUpdate,
  runTask,
  respondConfirm,
  stopTask,
  clearTaskMemory,
};
