const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { listWorkspaceFiles, readDirEntries, readTextFileSafe } = require("../electron/file-service.cjs");

function fixture(t) {
  const temp = path.resolve(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temp, "stark-files-"));
  t.after(() => {
    assert.equal(path.dirname(root), temp);
    assert.match(path.basename(root), /^stark-files-[\w-]+$/);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const cwd = path.join(root, "演示 项目 [1]");
  fs.mkdirSync(cwd);
  function write(name, body) {
    const file = path.join(cwd, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
    return file;
  }
  return { cwd, write };
}

test("explorer and @ search round-trip Unicode, spaces, brackets and mixed Windows separators", t => {
  const { cwd, write } = fixture(t);
  const rel = path.join("文档 目录", "Hello [1].md");
  const content = "示例 👋\r\n";
  const file = write(rel, content);
  write("README.md", "");
  write(".git/HEAD", "");
  write("node_modules/hidden.txt", "");
  assert.deepEqual(readDirEntries(cwd).map(e => [e.name, e.isDir]), [["文档 目录", true], ["README.md", false]]);
  assert.deepEqual(readDirEntries(path.dirname(file)), [{ name: "Hello [1].md", path: file, isDir: false }]);
  assert.deepEqual(listWorkspaceFiles(cwd).sort(), [rel, "README.md"].sort());
  assert.deepEqual(listWorkspaceFiles(cwd, "目录/hello"), [rel]);
  assert.deepEqual(listWorkspaceFiles(cwd, path.join("目录", "HELLO")), [rel]);
  assert.deepEqual(readTextFileSafe(file), { path: file, size: Buffer.byteLength(content), truncated: false, content });
});

test("previews Windows PowerShell UTF-16 text and BOM-marked UTF-8 without stray markers", t => {
  const { write } = fixture(t);
  const text = "说明 📁\r\n第二行";
  const le = Buffer.from("\uFEFF" + text, "utf16le");
  for (const data of [le, Buffer.from(le).swap16(), Buffer.from("\uFEFF" + text)]) {
    const file = write("日志.txt", data);
    assert.equal(readTextFileSafe(file).content, text);
  }
  assert.equal(readTextFileSafe(write("empty.txt", "")).content, "");
});

test("large preview reads a bounded prefix, handles short reads and never splits a surrogate pair", t => {
  const { write } = fixture(t);
  const prefix = "中".repeat(199999);
  const file = write("超大 日志.txt", prefix + "📁" + "x".repeat(2 * 1024 * 1024));
  const fullRead = t.mock.method(fs, "readFileSync");
  const read = fs.readSync;
  let bytes = 0;
  t.mock.method(fs, "readSync", (fd, buffer, offset, length, position) => {
    const n = read(fd, buffer, offset, Math.min(length, 30001), position);
    bytes += n;
    return n;
  });
  const result = readTextFileSafe(file);
  assert.equal(fullRead.mock.callCount(), 0);
  assert.ok(bytes > 0 && bytes <= 610000, String(bytes));
  assert.equal(result.truncated, true);
  assert.equal(result.size, fs.statSync(file).size);
  assert.equal(result.content.length, prefix.length);
  assert.ok(result.content === prefix);
});

test("workspace listing is capped and missing or unreadable files fail without leaking a descriptor", t => {
  const { cwd, write } = fixture(t);
  for (let i = 0; i < 110; i++) write("文档/" + i + ".txt", "");
  assert.equal(listWorkspaceFiles(cwd).length, 100);
  assert.equal(readTextFileSafe(cwd).error, "Not a file");
  const missing = path.join(cwd, "missing");
  assert.deepEqual(listWorkspaceFiles(missing), []);
  assert.deepEqual(readDirEntries(missing), []);
  assert.match(readTextFileSafe(missing).error, /ENOENT/);
  const file = write("读取异常.txt", "test");
  const close = t.mock.method(fs, "closeSync");
  t.mock.method(fs, "readSync", () => { throw new Error("I/O error"); });
  assert.match(readTextFileSafe(file).error, /I\/O error/);
  assert.equal(close.mock.callCount(), 1);
});
