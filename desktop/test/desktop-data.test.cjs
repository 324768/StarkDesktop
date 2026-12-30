const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// Electron services resolve their data directories at import time.
function isolated(t, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stark-data-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  t.mock.method(os, "homedir", () => dir);
  const file = require.resolve("../electron/" + name + ".cjs");
  delete require.cache[file];
  return { dir, service: require(file) };
}

test("rapid long pastes keep every attachment and its original content", t => {
  const { dir, service } = isolated(t, "powertools-service");
  const contents = Array.from({ length: 20 }, (_, i) => "第" + i + "份\n" + "长文本 🌊".repeat(2000));
  const files = contents.map(s => service.saveLongPasteAsFile(s).path);
  assert.equal(new Set(files).size, contents.length);
  for (const [i, name] of files.entries()) {
    assert.ok(name.startsWith(dir + path.sep));
    assert.equal(fs.readFileSync(name, "utf8"), contents[i]);
  }
});

test("late webview titles update the same entry while independent visits stay separate", t => {
  const { service: { BrowserBridge } } = isolated(t, "browser-bridge");
  const browser = new BrowserBridge();
  const url = "http://127.0.0.1:32123/test";
  browser.recordHistory(url);
  browser.recordHistory(url, "测试页");
  browser.recordHistory(url, "三条新消息");
  browser.recordHistory(url, "");
  assert.deepEqual(browser.listHistory().map(x => x.title), ["三条新消息"]);
  browser.recordHistory(url + "/two", "第二页");
  browser.recordHistory(url, "返回首页");
  assert.deepEqual(browser.listHistory().map(x => x.title), ["返回首页", "第二页", "三条新消息"]);
  const id = browser.listHistory()[1].id;
  assert.equal(browser.deleteHistoryItem(id).length, 2);
  assert.deepEqual(browser.clearHistory(), []);
  assert.deepEqual(browser.listHistory(), []);
});

test("late title events stay with their tab and cannot restore deleted browser history", t => {
  const { service: { BrowserBridge } } = isolated(t, "browser-bridge");
  const browser = new BrowserBridge();
  const webview = (id, url) => {
    const wc = Object.assign(new (require("node:events").EventEmitter)(), {
      id, getTitle: () => "", getURL: () => url, isDestroyed: () => false, setWindowOpenHandler() {},
    });
    browser.attachWebContents(wc);
    wc.emit("did-navigate", {}, url);
    return wc;
  };
  const first = webview(11, "http://127.0.0.1:8000/a");
  const second = webview(12, "http://127.0.0.1:8000/b");
  first.emit("page-title-updated", {}, "第一页");
  second.emit("page-title-updated", {}, "第二页");
  assert.deepEqual(browser.listHistory().map(x => x.title), ["第二页", "第一页"]);
  browser.clearHistory();
  first.emit("page-title-updated", {}, "晚到消息");
  assert.deepEqual(browser.listHistory(), []);
});

test("project plugin memory survives reopening and stays isolated from other scopes", t => {
  const { service, dir } = isolated(t, "plugin-service");
  const project = path.join(dir, "中文 项目");
  const other = path.join(dir, "other");
  service.writePluginMemory("project", project, "project-only");
  service.appendPluginMemory("project", project, "保留原文");
  const stored = service.readPluginMemory("project", project);
  assert.match(stored.content, /^project-only[\s\S]*保留原文/);
  assert.ok(stored.path.startsWith(dir + path.sep));
  assert.doesNotMatch(service.readPluginMemory("project", other).content, /project-only|保留原文/);
  assert.doesNotMatch(service.readPluginMemory("mind", project).content, /project-only|保留原文/);
});
