import type { ModelOption } from "../types";

type ContextModel = Pick<ModelOption, "modelId" | "providerId" | "contextWindow">;

function tokens(value: unknown): number | null {
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
}

// session/info reports the active context. session/usage is cumulative across turns,
// so it cannot stand in for occupancy (especially after a compaction).
export function readContextWindow(info: any, sessionId: string | null, model: ContextModel) {
  const result = info?.result ?? info;
  const data = result?.data ?? result;
  const sid = result?.sessionId ?? data?.sessionId;
  const id = data?.modelId ?? data?.model;
  const matchesModel = !id || id === model.modelId ||
    (model.providerId && model.modelId === model.providerId + "/" + id);
  const ctx = (!sid || sid === sessionId) && matchesModel ? data?.context : null;
  const fallback = model.providerId && model.providerId !== "builtin-xai" ? 200000 : 256000;
  return {
    used: tokens(ctx?.used) ?? tokens(ctx?.currentTokens) ?? tokens(ctx?.usedTokens),
    total: tokens(ctx?.total) || tokens(ctx?.maxTokens) || tokens(ctx?.contextWindow) ||
      tokens(model.contextWindow) || fallback,
  };
}
