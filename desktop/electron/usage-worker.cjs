const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const os = require("node:os");
const path = require("node:path");

if (!isMainThread) {
  if (!path.isAbsolute(workerData.root)) throw Error("Missing profile path");
  const { collectUsageStatistics } = require("./usage-quota-service.cjs");
  parentPort.on("message", range => {
    try {
      parentPort.postMessage({ range, result: collectUsageStatistics(range, workerData.root) });
    } catch {
      parentPort.postMessage({ range, error: "用量统计读取失败，请重试。" });
    }
  });
} else {
  // One reader per app, shared by all windows. Concurrent requests for the
  // same range wait for the same scan. No credentials or remote queries here.
  const pending = new Map();
  let reader, idle;
  function reset(instance, message) {
    if (instance !== reader) return;
    clearTimeout(idle);
    reader = undefined;
    for (const entry of pending.values()) entry.reject(Error(message));
    pending.clear();
  }
  function start() {
    const instance = new Worker(__filename, {
      // The Windows dev profile is set up by Electron before IPC is registered.
      // Worker OS helpers may still return the system home, so pass that root explicitly.
      workerData: { root: path.join(os.homedir(), ".grok") },
    });
    instance.on("message", ({ range, result, error }) => {
      if (reader !== instance) return;
      const task = pending.get(range);
      pending.delete(range);
      if (error) task?.reject(Error(error));
      else task?.resolve(result);
      if (!pending.size) {
        idle = setTimeout(shutdown, 90_000);
        idle.unref();
      }
    });
    instance.once("error", () => reset(instance, "用量统计启动失败，请重试。"));
    instance.once("exit", () => reset(instance, "用量统计进程已退出，请重试。"));
    return instance;
  }
  function scan(range) {
    if (!["1d", "7d", "30d", "all"].includes(range)) range = "30d";
    if (pending.has(range)) return pending.get(range).promise;
    clearTimeout(idle);
    reader ??= start();
    const task = Promise.withResolvers();
    pending.set(range, task);
    reader.postMessage(range);
    return task.promise;
  }
  function shutdown() {
    if (!reader) return;
    const instance = reader;
    reset(instance, "用量统计已停止。");
    return instance.terminate();
  }
  module.exports = { scan, shutdown };
}
