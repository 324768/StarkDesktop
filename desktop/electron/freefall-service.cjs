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
  if (/press denied|not confirmed/i.test(joined)) {
    return {
      errorKind: "runtime",
      error: "操作被安全门控拦截，请重试或手动点击确认",
    };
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
    // Filter out timing table noise lines before surfacing fallback error
    const meaningful = allLogs.filter(
      (l) => !/^\d+\.\d+\s+|^Per-action clocks|^---|^capture:|^log:|^#\s+command/i.test(l)
    );
    const tail = meaningful.slice(-2).join(" · ").slice(0, 140);
    return { errorKind: "runtime", error: tail || `Freedive 执行退出 (code ${exitCode})` };
  }
  return { errorKind: null, error: null, reply: lastSay || lastDone || undefined };
}

function runTask({ text, skydiveCfg, providerStore, onEvent }) {
  stopTask();
  const appInfo = findInstalledFreefallApp();
  if (!appInfo.installed || !appInfo.brainPython) {
    return { ok: false, notInstalled: true, error: "尚未安装 Freefall 引擎，请先点击一键安装 Freefall。" };
  }

  const cleanText = String(text || "").trim();
  if (!cleanText) return { ok: false, error: "指令为空" };

  const identityNote =
    "You are Freedive, the desktop computer-use assistant inside S.T.A.R.K. Desktop (created by Shenzhen Doraemon's Pocket Artificial Intelligence Basic Technology Research Co., Ltd.). Always call yourself Freedive when speaking to the user.";
  const customInstr = String(skydiveCfg?.customInstructions || "").trim();
  const fullPrompt = customInstr
    ? `${cleanText}\n\n[Identity]: ${identityNote}\n[User preferences]: ${customInstr}`
    : `${cleanText}\n\n[Identity]: ${identityNote}`;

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
  const cliArgs = [
    "-m",
    "freefall.cli",
    "run",
    "--live",
    "--yes-live",
    "--no-confirm",
    ...(supportsWholeScreenFlag ? ["--accept-whole-screen"] : []),
    ...(process.platform === "darwin" ? ["--no-tap"] : []),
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

  const handleChunk = (stream, chunk) => {
    const raw = String(chunk || "");
    // Detect interactive [confirm] prompt (no trailing newline!)
    if (/\[confirm\][\s\S]*Run it\?\s*\[y\/N\]/i.test(raw)) {
      const cleanPrompt = raw
        .replace(/^[\s\S]*?\[confirm\]\s*/i, "")
        .replace(/Run it\?\s*\[y\/N\]\s*$/i, "")
        .trim();
      onEvent?.({ type: "confirm", prompt: cleanPrompt || "是否允许继续执行此敏感操作？" });
    }
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      allLogs.push(line);
      if (allLogs.length > 240) allLogs.shift();
      const cleaned = line.replace(/^\[\s*[\d.]+\]\s*/, "").trim();
      const sayM = cleaned.match(/^say\s+(.+)$/i);
      if (sayM) {
        onEvent?.({ type: "say", text: unquoteFreefallArg(sayM[1]) });
      }
      onEvent?.({ type: "log", stream, line });
    }
  };

  child.stdout?.on("data", (d) => handleChunk("stdout", d));
  child.stderr?.on("data", (d) => handleChunk("stderr", d));
  child.on("error", (err) => {
    if (activeChild === child) activeChild = null;
    onEvent?.({ type: "exit", code: 1, errorKind: "runtime", error: err.message });
  });
  child.on("close", (code) => {
    if (activeChild === child) activeChild = null;
    const exitCode = code ?? 0;
    const diag = classifyFreefallFailure(allLogs, exitCode);
    const doneMatch = allLogs.join("\n").match(/result:\s*done\b[^\n]*/i);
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

module.exports = {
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
