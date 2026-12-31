import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_SLIDER_SETTINGS as defaults, normalizeSliderSettings, studioColor, wheelStep,
} from "../src/components/effort/settings.ts";
import { effortCatalog, effortAfterSwitch } from "../src/components/effort/levels.ts";
import { applySelection, pendingSelection, rememberSelection, selectionFor } from "../src/components/effort/session.ts";

const model = (...values) => ({ reasoningEfforts: values.map(value => ({ id: value, value, label: value })) });
const ids = catalog => catalog.manual.map(level => level.id);

test("saved settings round-trip, reject invalid values and clamp controls", () => {
  assert.deepEqual(normalizeSliderSettings(null), defaults);
  assert.deepEqual(normalizeSliderSettings({
    motion: "unknown", goalLink: true, wheelTrack: "false", endColor: "red", starSize: NaN, extra: 1,
  }), defaults);
  const saved = normalizeSliderSettings({
    persistent: true, goalLink: true, motion: "quick", particleStyle: "ring", particleGlyph: " 👩‍🚀abc",
    endColor: "#AaBCC0", holdMs: 20, starDensity: 100,
  });
  assert.deepEqual(saved, {
    ...defaults, persistent: true, goalLink: true, motion: "quick", particleStyle: "ring",
    particleGlyph: "👩‍🚀", endColor: "#aabcc0", holdMs: 500, starDensity: 1.3,
  });
  assert.deepEqual(normalizeSliderSettings(JSON.parse(JSON.stringify(saved))), saved);
});

test("fixed ticks stay hidden for earlier settings without losing their chosen style", () => {
  const saved = normalizeSliderSettings({ reachedTicks: "highlight" });
  assert.equal(saved.showTicks, false);
  assert.equal(saved.reachedTicks, "highlight");
  assert.equal(normalizeSliderSettings({ ...saved, showTicks: true }).showTicks, true);
});

test("High retains the default violet and Off does not shift the custom gradient", () => {
  const { manual } = effortCatalog(model("off", "low", "medium", "high", "max"), "low", true);
  assert.equal(studioColor(manual, 3, defaults), defaults.midColor);
  const palette = { ...defaults, startColor: "#000000", midColor: "#606060", endColor: "#c0c0c0" };
  assert.deepEqual(manual.map((_, i) => studioColor(manual, i, palette)),
    ["", "#000000", "#404040", "#808080", "#c0c0c0"]);
});

test("wheel detents respond individually, touchpad inertia counts once, zoom passes through", () => {
  const gesture = {};
  let consumed = 0;
  const step = (now, deltaY, options) => wheelStep({
    deltaY, deltaX: 0, preventDefault() { consumed++; }, stopPropagation() {}, ...options,
  }, gesture, now);
  assert.equal(step(0, -100, { ctrlKey: true }), 0);
  assert.equal(step(1, 10, { deltaX: 20 }), 0);
  assert.equal(consumed, 0);
  assert.deepEqual([step(2, -4), step(12, -6), step(22, -100)], [0, 1, 0]);
  assert.deepEqual([step(300, 100), step(310, 100), step(320, -1, { deltaMode: 1 })], [-1, -1, 1]);
  assert.equal(consumed, 6);
});

test("catalog orders tiers, preserves provider-specific slots and retains selected or default Off", () => {
  const m = model("max", "vendor", "off", "high", "low", "low", "auto");
  assert.deepEqual(ids(effortCatalog(m, "high", true)), ["off", "vendor", "low", "high", "max"]);
  assert.deepEqual(ids(effortCatalog(m, "auto", false)), ["vendor", "low", "high", "max"]);
  assert.equal(ids(effortCatalog(m, "off", false))[0], "off");
  assert.equal(ids(effortCatalog({ ...m, defaultReasoningEffort: "off" }, "high", false))[0], "off");
  assert.deepEqual(ids(effortCatalog({ supportsReasoningEffort: false }, "", true)), []);
});

test("wire values resolve to ACP selector ids even with localized labels", () => {
  const m = { reasoningEfforts: [
    { id: "choice-a", value: "auto", label: "自动" },
    { id: "choice-h", value: "high", label: "High" },
    { id: "choice-o", value: "off", label: "关闭思考" },
    { id: "choice-l", value: "low", label: "Low" },
  ] };
  const catalog = effortCatalog(m, "auto", false);
  assert.equal(catalog.auto?.id, "choice-a");
  assert.equal(catalog.selected, catalog.auto);
  assert.deepEqual(ids(catalog), ["choice-l", "choice-h"]);
  assert.equal(catalog.manual[catalog.index].id, "choice-h");
  assert.equal(effortCatalog({ ...m, defaultReasoningEffort: "low" }, "", false).defaultLevel.id, "choice-l");
  assert.equal(effortCatalog(m, "choice-l", false).selected.id, "choice-l");
  assert.equal(effortAfterSwitch(effortCatalog(model("low", "high"), "low", false), m, true, false), "choice-l");
  const localized = { reasoningEfforts: [
    { id: "alt-h", value: "high", label: "高" },
    { id: "alt-m", value: "max", label: "最高" },
  ] };
  assert.equal(effortAfterSwitch(effortCatalog(m, "choice-h", false), localized, true, false), "alt-h");
});

test("model switches carry matching levels or approximate strength without selecting Off", () => {
  const previous = current => effortCatalog(model("auto", "minimal", "low", "high", "ultra"), current, false);
  const target = model("off", "low", "high", "max");
  assert.equal(effortAfterSwitch(previous("low"), target, true, true), "low");
  assert.equal(effortAfterSwitch(previous("low"), target, false, true), "high");
  assert.equal(effortAfterSwitch(previous("auto"), target, true, true), "high");
  assert.equal(effortAfterSwitch(previous("minimal"), target, true, true), "low");
  assert.equal(effortAfterSwitch(previous("ultra"), target, true, true), "max");
});

test("background config events stay scoped and a rejected effort retains the acknowledged model", async t => {
  const model = currentValue => ({ id: "model", currentValue });
  const effort = currentValue => ({ id: "reasoning_effort", currentValue });
  rememberSelection("first", [model("A"), effort("low")]);
  rememberSelection("second", [model("B"), effort("max")]);
  rememberSelection("second", [effort("medium")]);
  assert.deepEqual(selectionFor("first"), { modelId: "A", effort: "low" });
  assert.deepEqual(selectionFor("second"), { modelId: "B", effort: "medium" });
  globalThis.window = { stark: { setConfigOption: async ({ configId }) => {
    if (configId === "model") return { configOptions: [model("C"), effort("high")] };
    throw new Error("unsupported effort");
  } } };
  t.after(() => { delete globalThis.window; });
  await assert.rejects(applySelection("first", "C", "max"), /unsupported effort/);
  assert.deepEqual(selectionFor("first"), { modelId: "C", effort: "high" });
  rememberSelection("first", [model("no-reasoning")]);
  assert.equal(selectionFor("first").effort, "");
});

test("writes serialize per session while another session proceeds independently", async () => {
  const gate = Promise.withResolvers();
  const calls = [];
  const write = async (id, key, value) => {
    calls.push([id, key, value]);
    if (key === "model") await gate.promise;
  };
  const first = applySelection("a", "new", "low", write);
  const latest = applySelection("a", null, "max", write);
  assert.equal(pendingSelection("a"), latest);
  await applySelection("b", null, "high", write);
  assert.deepEqual(calls, [["a", "model", "new"], ["b", "reasoning_effort", "high"]]);
  gate.resolve();
  await Promise.all([first, latest]);
  assert.deepEqual(calls.slice(2), [["a", "reasoning_effort", "low"], ["a", "reasoning_effort", "max"]]);
  assert.equal(pendingSelection("a"), undefined);
});

test("a cancelled model switch skips its effort and releases subsequent writes", async () => {
  const values = [];
  const write = async (_, key, value) => {
    values.push(value);
    if (key === "model") throw new DOMException("cancelled", "AbortError");
  };
  const failed = applySelection("c", "bad", "low", write);
  const retry = applySelection("c", null, "high", write);
  await assert.rejects(failed, { name: "AbortError" });
  await retry;
  assert.deepEqual(values, ["bad", "high"]);
  assert.equal(pendingSelection("c"), undefined);
});

test("DeepSeek chat-completions selectors agree with generated ACP configuration", t => {
  const home = mkdtempSync(join(tmpdir(), "stark-effort-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  // The service binds paths at require time. Isolate it from both the user's home and the test module cache.
  const output = execFileSync(process.execPath, ["-e", `
    require("node:assert/strict").equal(require("node:os").homedir(), process.env.HOME);
    const service = require("./electron/provider-service.cjs");
    const { store } = service.saveProvider({
      name: "Fixture", baseUrl: "https://example.invalid", apiBackend: "chat_completions",
      models: ["deepseek-flash", "deepseek-v4-flash", "vendor/deepseek-v4-pro", "other"],
    });
    process.stdout.write(JSON.stringify(service.buildCustomModelOptions(store)));
  `], { cwd: new URL("../", import.meta.url), env: { HOME: home, USERPROFILE: home }, encoding: "utf8" });
  const sections = readFileSync(join(home, ".grok", "config.toml"), "utf8").split(/\n(?=\[)/);
  const options = JSON.parse(output);
  assert.equal(options.length, 4);
  for (const option of options) {
    const block = sections.find(s => s.startsWith(`[model."${option.modelId}"]`));
    assert.ok(block, option.modelId);
    const catalog = effortCatalog(option, "", true);
    if (option.modelId.endsWith("/other")) {
      assert.deepEqual(ids(catalog), []);
      assert.doesNotMatch(block, /reasoning_effort/);
    } else {
      assert.deepEqual(ids(catalog), ["low", "high", "max"]);
      assert.equal(catalog.defaultLevel.id, "high");
      assert.match(block, /^reasoning_efforts = \["low", "high", "max"\]$/m);
      assert.match(block, /^reasoning_effort = "high"$/m);
    }
  }
});
