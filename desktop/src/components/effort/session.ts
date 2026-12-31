type ConfigWriter = (sessionId: string, configId: "model" | "reasoning_effort", value: string) => Promise<unknown>;
type Selection = { modelId: string; effort: string };
type ConfigOption = { id: string; currentValue?: string };

// A cached conversation can be revisited without another session/load. Retain
// acknowledged choices separately from the slider's optimistic display.
const confirmed = new Map<string, Selection>();
export const selectionFor = (sessionId: string) => confirmed.get(sessionId);

export function rememberSelection(sessionId: string, options: ConfigOption[] = [], fallback: Partial<Selection> = {}) {
  const previous = confirmed.get(sessionId);
  const modelId = options.find((o) => o.id === "model")?.currentValue || fallback.modelId || previous?.modelId || "";
  const effort = options.find((o) => o.id === "reasoning_effort")?.currentValue ?? fallback.effort
    ?? (modelId === previous?.modelId ? previous.effort : "");
  const next = { modelId, effort };
  if (sessionId) confirmed.set(sessionId, next);
  return next;
}

const writeDesktop: ConfigWriter = async (sessionId, configId, value) => {
  const result = await window.stark.setConfigOption({ sessionId, configId, value: { value } });
  rememberSelection(sessionId, result?.configOptions, configId === "model" ? { modelId: value } : { effort: value });
};

// ACP validates a selector against the current model. A new drag while the model
// switch is in flight must win over the effort that accompanied the switch.
const pending = new Map<string, Promise<void>>();

export function applySelection(sessionId: string, modelId: string | null, effort: string, write = writeDesktop) {
  const previous = pending.get(sessionId) ?? Promise.resolve();
  const task = previous.catch(() => {}).then(async () => {
    if (modelId) await write(sessionId, "model", modelId);
    if (effort) await write(sessionId, "reasoning_effort", effort);
  }).finally(() => {
    if (pending.get(sessionId) === task) pending.delete(sessionId);
  });
  pending.set(sessionId, task);
  return task;
}

export const pendingSelection = (sessionId: string) => pending.get(sessionId);
