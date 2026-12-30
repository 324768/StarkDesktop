/**
 * S.T.A.R.K. Powertools Backend Service
 * Adapted from WhiteBr1ck/agy-powertools (MIT License) for S.T.A.R.K. Desktop.
 * Supports:
 * - Persistent Powertools settings & custom CSS themes (~/.stark/powertools/)
 * - Syncing upstream WhiteBr1ck/agy-powertools skills & CSS presets
 * - Live GitHub Releases checking & 1-click Stable/Beta updates with automatic rollback
 */
const { execFile } = require("child_process");
const { randomUUID } = require("node:crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { detectSystemProxyEnv } = require("./acp-bridge.cjs");

const STARK_DIR = path.join(os.homedir(), ".stark");
const GROK_SKILLS_DIR = path.join(os.homedir(), ".grok", "skills");
const PT_DIR = path.join(STARK_DIR, "powertools");
const PT_CONFIG_FILE = path.join(PT_DIR, "config.json");
const PT_CUSTOM_CSS_FILE = path.join(PT_DIR, "custom.css");
const PT_UPSTREAM_DIR = path.join(PT_DIR, "upstream");
const PT_META_FILE = path.join(PT_DIR, "upstream-meta.json");
const PT_PASTES_DIR = path.join(PT_DIR, "pastes");

const UPSTREAM_REPO = "WhiteBr1ck/agy-powertools";
const LOCAL_SEED_DIR = path.join(os.homedir(), "Downloads", "agy-powertools-main");

const DEFAULT_POWERTOOLS_CONFIG = {
  // 外观与主题 (adapted from agy-powertools)
  cssTheme: "default", // "default" | "warm-paper" | "morandi" | "pixel-mascots" | "custom"
  compactLayout: false,
  userBubbleTint: "default", // "default" | "terracotta" | "emerald" | "violet" | "amber"
  customFontFamily: "",
  codeFontFamily: "",
  // 动效与侧栏
  composerBeam: true,
  composerBeamTheme: "aurora", // "aurora" | "cyber" | "emerald" | "lava" | "sakura" | "mono"
  composerBeamSpeed: 1.0,
  sidebarBeam: true,
  progressOrb: true,
  composerGitBar: false,
  sidebarDatePrefix: false,
  unreadTitleBadge: true,
  defaultExpandThought: false,
  // 统计与输入辅助
  composerTelemetry: true,
  longPasteToFile: false,
  longPasteThreshold: 4000,
  // 上游更新渠道
  updateChannel: "stable", // "stable" | "beta"
  autoCheckUpdates: true,
};

function ensureDirs() {
  fs.mkdirSync(PT_DIR, { recursive: true });
  fs.mkdirSync(PT_PASTES_DIR, { recursive: true });
}

function readConfig() {
  ensureDirs();
  try {
    if (fs.existsSync(PT_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PT_CONFIG_FILE, "utf8"));
      return { ...DEFAULT_POWERTOOLS_CONFIG, ...(parsed || {}) };
    }
  } catch {
    // ignore corrupt config
  }
  return { ...DEFAULT_POWERTOOLS_CONFIG };
}

function saveConfig(patch) {
  ensureDirs();
  const next = { ...readConfig(), ...(patch || {}) };
  fs.writeFileSync(PT_CONFIG_FILE, JSON.stringify(next, null, 2), "utf8");
  return next;
}

function readCustomCss() {
  ensureDirs();
  try {
    if (fs.existsSync(PT_CUSTOM_CSS_FILE)) {
      return fs.readFileSync(PT_CUSTOM_CSS_FILE, "utf8");
    }
  } catch {
    // ignore
  }
  return "";
}

function saveCustomCss(css) {
  ensureDirs();
  const clean = String(css || "").slice(0, 256 * 1024);
  fs.writeFileSync(PT_CUSTOM_CSS_FILE, clean, "utf8");
  return { ok: true, path: PT_CUSTOM_CSS_FILE, css: clean };
}

function saveLongPasteAsFile(text) {
  ensureDirs();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const fp = path.join(PT_PASTES_DIR, `pasted-${stamp}-${randomUUID()}.txt`);
  fs.writeFileSync(fp, String(text || ""), { encoding: "utf8", flag: "wx" });
  return { ok: true, path: fp };
}

function parseSemver(v) {
  const clean = String(v || "").trim().replace(/^v/i, "");
  const [core, pre = ""] = clean.split("-", 2);
  const parts = core.split(".").map((n) => parseInt(n, 10) || 0);
  return {
    major: parts[0] || 0,
    minor: parts[1] || 0,
    patch: parts[2] || 0,
    pre,
    raw: clean,
  };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre, undefined, { numeric: true });
}

function readVersionFromDir(dirPath) {
  for (const name of ["plugin.json", "package.json"]) {
    const fp = path.join(dirPath, name);
    if (fs.existsSync(fp)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(fp, "utf8"));
        if (parsed?.version) return String(parsed.version);
      } catch {
        // ignore
      }
    }
  }
  return null;
}

function syncUpstreamSkillsFrom(sourceDir) {
  const skillsRoot = path.join(sourceDir, "skills");
  if (!fs.existsSync(skillsRoot)) return [];
  fs.mkdirSync(GROK_SKILLS_DIR, { recursive: true });
  const synced = [];
  try {
    for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const srcMd = path.join(skillsRoot, entry.name, "SKILL.md");
      if (!fs.existsSync(srcMd)) continue;
      const targetDir = path.join(GROK_SKILLS_DIR, `stark-powertools-${entry.name}`);
      fs.mkdirSync(targetDir, { recursive: true });
      // Adapt skill text cleanly for S.T.A.R.K. Desktop while preserving upstream instructions
      const raw = fs.readFileSync(srcMd, "utf8");
      fs.writeFileSync(path.join(targetDir, "SKILL.md"), raw, "utf8");
      synced.push(entry.name);
    }
  } catch {
    // ignore
  }
  return synced;
}

function readUpstreamMeta() {
  ensureDirs();
  // One-time seed from local downloaded agy-powertools-main if upstream meta doesn't exist yet
  if (!fs.existsSync(PT_META_FILE)) {
    let seedVersion = "2.20.27";
    let syncedSkills = [];
    if (fs.existsSync(LOCAL_SEED_DIR)) {
      seedVersion = readVersionFromDir(LOCAL_SEED_DIR) || seedVersion;
      syncedSkills = syncUpstreamSkillsFrom(LOCAL_SEED_DIR);
    }
    const initial = {
      repo: UPSTREAM_REPO,
      installedVersion: seedVersion,
      installedAt: new Date().toISOString(),
      syncedSkills,
      lastCheckedAt: null,
      latestRelease: null,
    };
    fs.writeFileSync(PT_META_FILE, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  try {
    return JSON.parse(fs.readFileSync(PT_META_FILE, "utf8"));
  } catch {
    return {
      repo: UPSTREAM_REPO,
      installedVersion: "2.20.27",
      installedAt: new Date().toISOString(),
      syncedSkills: [],
      lastCheckedAt: null,
      latestRelease: null,
    };
  }
}

function writeUpstreamMeta(meta) {
  ensureDirs();
  fs.writeFileSync(PT_META_FILE, JSON.stringify(meta, null, 2), "utf8");
  return meta;
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&");
}

function htmlReleaseNotesToText(html) {
  return decodeXmlEntities(html)
    .replace(/<h[1-3][^>]*>(.*?)<\/h[1-3]>/gi, "\n## $1\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<\/li>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/?(strong|b)[^>]*>/gi, "**")
    .replace(/<code[^>]*>(.*?)<\/code>/gi, "`$1`")
    .replace(/<[^>]+>/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function curlText(url, headers = [], timeoutSec = 15) {
  return new Promise((resolve) => {
    const env = detectSystemProxyEnv();
    const args = [
      "-sSL",
      "--max-time",
      String(timeoutSec),
      "-H",
      "User-Agent: S.T.A.R.K.-Powertools/1.0",
    ];
    for (const h of headers) {
      args.push("-H", h);
    }
    args.push("-w", "\n__HTTP_CODE__:%{http_code}", url);

    execFile("curl", args, { env, maxBuffer: 6 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        return resolve({ ok: false, status: 0, body: "", error: (stderr || err.message || "网络请求失败").trim() });
      }
      const raw = String(stdout || "");
      const idx = raw.lastIndexOf("\n__HTTP_CODE__:");
      const body = idx >= 0 ? raw.slice(0, idx).trim() : raw.trim();
      const status = idx >= 0 ? parseInt(raw.slice(idx + "\n__HTTP_CODE__:".length).trim(), 10) : 0;
      if (status < 200 || status >= 300) {
        return resolve({ ok: false, status, body, error: `HTTP ${status}` });
      }
      resolve({ ok: true, status, body });
    });
  });
}

async function curlJson(url, timeoutSec = 15) {
  const headers = ["Accept: application/vnd.github+json"];
  const ghToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (ghToken) {
    headers.push(`Authorization: Bearer ${ghToken}`);
  }
  const res = await curlText(url, headers, timeoutSec);
  if (!res.ok) {
    const rateLimited =
      (res.status === 403 || res.status === 429) && /rate limit/i.test(res.body || "");
    return {
      ok: false,
      status: res.status,
      rateLimited,
      error: rateLimited
        ? "GitHub API 触发匿名 IP 限流 (HTTP 403)"
        : `GitHub API 返回 HTTP ${res.status || 0}`,
    };
  }
  try {
    return { ok: true, status: res.status, json: JSON.parse(res.body) };
  } catch {
    return { ok: false, status: res.status, error: "解析 GitHub Release JSON 失败" };
  }
}

function parseReleasesAtom(xml) {
  const entries = [];
  const entryRe = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  let m;
  while ((m = entryRe.exec(xml)) !== null) {
    const block = m[1];
    const linkMatch = block.match(/<link[^>]*href="([^"]*\/releases\/tag\/([^"]+))"/i);
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const updatedMatch = block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i);
    const contentMatch = block.match(/<content[^>]*>([\s\S]*?)<\/content>/i);

    let tagName = "";
    let htmlUrl = `https://github.com/${UPSTREAM_REPO}/releases`;
    if (linkMatch) {
      htmlUrl = decodeXmlEntities(linkMatch[1]);
      try {
        tagName = decodeURIComponent(decodeXmlEntities(linkMatch[2]));
      } catch {
        tagName = decodeXmlEntities(linkMatch[2]);
      }
    } else if (titleMatch) {
      tagName = decodeXmlEntities(titleMatch[1]).trim();
    }
    if (!tagName) continue;

    const title = titleMatch ? decodeXmlEntities(titleMatch[1]).trim() : tagName;
    const publishedAt = updatedMatch ? updatedMatch[1].trim() : null;
    const body = contentMatch ? htmlReleaseNotesToText(contentMatch[1]).slice(0, 4000) : "";
    const parsedVer = parseSemver(tagName);
    const isPrerelease =
      Boolean(parsedVer.pre) || /-(alpha|beta|rc|pre|canary|dev)\b/i.test(tagName);

    entries.push({
      tag_name: tagName,
      name: title || tagName,
      draft: false,
      prerelease: isPrerelease,
      published_at: publishedAt,
      html_url: htmlUrl,
      tarball_url: `https://codeload.github.com/${UPSTREAM_REPO}/tar.gz/refs/tags/${encodeURIComponent(tagName)}`,
      body,
    });
  }
  return entries;
}

function fetchLatestStableRedirectRelease(timeoutSec = 15) {
  return new Promise((resolve) => {
    const env = detectSystemProxyEnv();
    execFile(
      "curl",
      [
        "-sI",
        "--max-time",
        String(timeoutSec),
        "-H",
        "User-Agent: S.T.A.R.K.-Powertools/1.0",
        `https://github.com/${UPSTREAM_REPO}/releases/latest`,
      ],
      { env, maxBuffer: 512 * 1024 },
      (err, stdout) => {
        if (err) return resolve(null);
        const locMatch = String(stdout || "").match(/^location:\s*(.+)$/im);
        if (!locMatch) return resolve(null);
        const loc = locMatch[1].trim();
        const tagMatch = loc.match(/\/releases\/tag\/([^?\s#]+)/i);
        if (!tagMatch) return resolve(null);
        let tagName = tagMatch[1];
        try {
          tagName = decodeURIComponent(tagName);
        } catch {}
        resolve({
          tag_name: tagName,
          name: tagName,
          draft: false,
          prerelease: false,
          published_at: null,
          html_url: loc,
          tarball_url: `https://codeload.github.com/${UPSTREAM_REPO}/tar.gz/refs/tags/${encodeURIComponent(tagName)}`,
          body: "",
        });
      }
    );
  });
}

async function fetchReleasesWithFallback(channel) {
  // 1. Try GitHub REST API (works best when authenticated or under quota)
  const apiRes = await curlJson(
    `https://api.github.com/repos/${UPSTREAM_REPO}/releases?per_page=15`,
    12
  );
  if (apiRes.ok && Array.isArray(apiRes.json)) {
    return { ok: true, source: "github-api", releases: apiRes.json };
  }

  // 2. Automatic fallback to GitHub public Releases Atom feed (exempt from 60 req/hr API rate limit)
  const atomRes = await curlText(
    `https://github.com/${UPSTREAM_REPO}/releases.atom`,
    ["Accept: application/atom+xml, application/xml, text/xml"],
    15
  );
  if (atomRes.ok && atomRes.body) {
    const parsed = parseReleasesAtom(atomRes.body);
    const hasMatching = parsed.some((r) => (channel === "stable" ? !r.prerelease : true));
    if (hasMatching) {
      return { ok: true, source: "releases-atom", releases: parsed };
    }
    // If stable channel wasn't in the latest Atom window (e.g. many consecutive betas), resolve /releases/latest 302
    if (channel === "stable") {
      const latestStable = await fetchLatestStableRedirectRelease(12);
      if (latestStable) {
        return { ok: true, source: "releases-latest-redirect", releases: [latestStable, ...parsed] };
      }
    }
    if (parsed.length > 0) {
      return { ok: true, source: "releases-atom", releases: parsed };
    }
  }

  // 3. Final fallback for stable channel: /releases/latest 302 redirect
  if (channel === "stable") {
    const latestStable = await fetchLatestStableRedirectRelease(12);
    if (latestStable) {
      return { ok: true, source: "releases-latest-redirect", releases: [latestStable] };
    }
  }

  return {
    ok: false,
    error: apiRes.error || atomRes.error || "无法连接 GitHub 检查更新",
  };
}

async function checkUpstreamUpdate(channelOverride) {
  const cfg = readConfig();
  const channel = channelOverride || cfg.updateChannel || "stable";
  const meta = readUpstreamMeta();
  const currentVersion = meta.installedVersion || "2.20.27";

  const res = await fetchReleasesWithFallback(channel);
  if (!res.ok || !Array.isArray(res.releases)) {
    return {
      ok: false,
      repo: UPSTREAM_REPO,
      channel,
      currentVersion,
      hasUpdate: false,
      error: res.error || "无法连接 GitHub 检查更新",
      meta,
    };
  }

  const candidates = res.releases.filter((r) => {
    if (!r || r.draft) return false;
    if (channel === "stable") return !r.prerelease;
    return true; // beta channel accepts both prereleases and newer stable releases
  });

  // Sort by SemVer descending so highest version always wins
  candidates.sort((a, b) => compareSemver(b.tag_name || b.name, a.tag_name || a.name));
  const latest = candidates[0];
  if (!latest) {
    return {
      ok: true,
      repo: UPSTREAM_REPO,
      channel,
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      meta,
    };
  }

  const latestVersion = String(latest.tag_name || latest.name || "").replace(/^v/i, "");
  const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
  const tagName = latest.tag_name || `v${latestVersion}`;

  const latestInfo = {
    version: latestVersion,
    tagName,
    name: latest.name || tagName,
    prerelease: Boolean(latest.prerelease),
    publishedAt: latest.published_at || null,
    htmlUrl: latest.html_url || `https://github.com/${UPSTREAM_REPO}/releases`,
    // Always use codeload.github.com instead of api.github.com tarball_url to avoid 60 req/hr API rate limits
    tarballUrl: `https://codeload.github.com/${UPSTREAM_REPO}/tar.gz/refs/tags/${encodeURIComponent(tagName)}`,
    body: String(latest.body || "").slice(0, 4000),
  };

  const updatedMeta = writeUpstreamMeta({
    ...meta,
    lastCheckedAt: new Date().toISOString(),
    latestRelease: latestInfo,
  });

  return {
    ok: true,
    repo: UPSTREAM_REPO,
    channel,
    currentVersion,
    latestVersion,
    hasUpdate,
    release: latestInfo,
    meta: updatedMeta,
  };
}

function downloadAndExtractTarball(tarballUrl, destDir) {
  return new Promise((resolve) => {
    const env = detectSystemProxyEnv();
    const tmpTar = path.join(os.tmpdir(), `stark-pt-${Date.now().toString(36)}.tar.gz`);
    execFile(
      "curl",
      [
        "-fsSL",
        "--max-time",
        "120",
        "-H",
        "User-Agent: S.T.A.R.K.-Powertools/1.0",
        "-o",
        tmpTar,
        tarballUrl,
      ],
      { env, maxBuffer: 4 * 1024 * 1024 },
      (dlErr, _out, dlStderr) => {
        if (dlErr) {
          try { fs.unlinkSync(tmpTar); } catch {}
          return resolve({ ok: false, error: `下载更新包失败：${(dlStderr || dlErr.message).trim()}` });
        }
        fs.mkdirSync(destDir, { recursive: true });
        execFile(
          "tar",
          ["-xzf", tmpTar, "-C", destDir, "--strip-components=1"],
          { env, timeout: 45000 },
          (tarErr, _tOut, tarStderr) => {
            try { fs.unlinkSync(tmpTar); } catch {}
            if (tarErr) {
              return resolve({ ok: false, error: `解压更新包失败：${(tarStderr || tarErr.message).trim()}` });
            }
            resolve({ ok: true });
          }
        );
      }
    );
  });
}

async function applyUpstreamUpdate(channelOverride) {
  const check = await checkUpstreamUpdate(channelOverride);
  if (!check.ok || !check.release) {
    return { ok: false, error: check.error || "未找到可用的上游发布版本" };
  }

  const stagingDir = path.join(PT_DIR, `staging-${Date.now().toString(36)}`);
  const backupDir = path.join(PT_DIR, `backup-${Date.now().toString(36)}`);

  try {
    const dl = await downloadAndExtractTarball(check.release.tarballUrl, stagingDir);
    if (!dl.ok) {
      try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch {}
      return { ok: false, error: dl.error };
    }

    const extractedVer = readVersionFromDir(stagingDir) || check.release.version;

    // Atomic swap with rollback protection
    if (fs.existsSync(PT_UPSTREAM_DIR)) {
      fs.renameSync(PT_UPSTREAM_DIR, backupDir);
    }
    try {
      fs.renameSync(stagingDir, PT_UPSTREAM_DIR);
      const syncedSkills = syncUpstreamSkillsFrom(PT_UPSTREAM_DIR);
      const nextMeta = writeUpstreamMeta({
        ...check.meta,
        installedVersion: extractedVer,
        installedAt: new Date().toISOString(),
        syncedSkills,
        lastCheckedAt: new Date().toISOString(),
        latestRelease: check.release,
      });
      if (fs.existsSync(backupDir)) {
        fs.rmSync(backupDir, { recursive: true, force: true });
      }
      return {
        ok: true,
        installedVersion: extractedVer,
        syncedSkills,
        release: check.release,
        meta: nextMeta,
      };
    } catch (swapErr) {
      // Roll back cleanly
      if (fs.existsSync(backupDir)) {
        try { fs.rmSync(PT_UPSTREAM_DIR, { recursive: true, force: true }); } catch {}
        fs.renameSync(backupDir, PT_UPSTREAM_DIR);
      }
      return { ok: false, error: `应用更新失败并已自动回滚：${swapErr.message}` };
    }
  } finally {
    if (fs.existsSync(stagingDir)) {
      try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch {}
    }
  }
}

function getFullState() {
  return {
    config: readConfig(),
    customCss: readCustomCss(),
    customCssPath: PT_CUSTOM_CSS_FILE,
    meta: readUpstreamMeta(),
  };
}

module.exports = {
  UPSTREAM_REPO,
  DEFAULT_POWERTOOLS_CONFIG,
  getFullState,
  readConfig,
  saveConfig,
  readCustomCss,
  saveCustomCss,
  saveLongPasteAsFile,
  checkUpstreamUpdate,
  applyUpstreamUpdate,
  downloadAndExtractTarball,
};
