const fs = require("fs");
const path = require("path");

function listWorkspaceFiles(cwd, query = "") {
  const results = [];
  const skip = new Set([".git", "node_modules", "target", "dist", ".next", ".turbo", ".cache"]);
  const q = (query || "").replaceAll("/", path.sep).toLowerCase();

  function walk(dir, depth) {
    if (depth > 4 || results.length >= 100) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= 100) break;
      if (skip.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(cwd, full);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (!q || rel.toLowerCase().includes(q)) {
        results.push(rel);
      }
    }
  }
  walk(cwd, 0);
  return results;
}

function readDirEntries(dirPath) {
  const skip = new Set([".git", "node_modules", "target", ".DS_Store"]);
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    return entries
      .filter((e) => !skip.has(e.name))
      .map((e) => ({
        name: e.name,
        path: path.join(dirPath, e.name),
        isDir: e.isDirectory(),
      }))
      .sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  } catch {
    return [];
  }
}

function readTextFileSafe(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { error: "Not a file" };
    const truncated = stat.size > 512 * 1024;
    const previewLength = 200000;
    // A UTF-16 code unit needs at most three UTF-8 bytes. Allow for a BOM.
    const buffer = Buffer.allocUnsafe(Math.min(stat.size, previewLength * 3 + 3));
    const fd = fs.openSync(filePath, "r");
    let size = 0;
    try {
      while (size < buffer.length) {
        const count = fs.readSync(fd, buffer, size, buffer.length - size, size);
        if (!count) break;
        size += count;
      }
    } finally {
      fs.closeSync(fd);
    }
    // Windows PowerShell redirects text to BOM-marked UTF-16 by default.
    const bom = size >= 2 ? buffer.readUInt16BE() : 0;
    const encoding = bom === 0xfffe ? "utf-16le" : bom === 0xfeff ? "utf-16be" : "utf-8";
    let content = new TextDecoder(encoding).decode(buffer.subarray(0, size));
    if (truncated) {
      content = content.slice(0, previewLength).replace(/[\uD800-\uDBFF]$/, "");
    }
    return { path: filePath, size: stat.size, truncated, content };
  } catch (e) {
    return { error: e.message };
  }
}

module.exports = { listWorkspaceFiles, readDirEntries, readTextFileSafe };
