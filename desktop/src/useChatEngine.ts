import { useEffect, useState } from "react";
import type { ChatEngine, EngineInfo, ModelOption } from "./types";
import { effortCatalog } from "./components/effort/levels";

export const engineNames: Record<ChatEngine, string> = { grok: "Grok Build", codex: "Codex CLI" };
export const sessionEngine = (id?: string | null): ChatEngine => id?.startsWith("codex:") ? "codex" : "grok";

const defaultKey = "stark.chatEngine";
function readDefaultEngine(): ChatEngine {
  try {
    return localStorage.getItem(defaultKey) === "codex" ? "codex" : "grok";
  } catch {
    return "grok";
  }
}

function useModelPicker() {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [reasoningEffort, setReasoningEffort] = useState("");
  const select = (model?: ModelOption, effort = "") => {
    setSelectedModel(model?.modelId || "");
    setReasoningEffort(effortCatalog(model, effort, true).selected?.id ?? "");
  };
  return { models, setModels, selectedModel, setSelectedModel, reasoningEffort, setReasoningEffort, select };
}

// Opening a previous thread selects its engine without changing the default for new chats.
export function useChatEngine(sessionId: string | null) {
  const [preferred, setPreferred] = useState(readDefaultEngine);
  const engine = sessionId ? sessionEngine(sessionId) : preferred;
  const choose = (value: ChatEngine) => {
    setPreferred(value);
    try {
      localStorage.setItem(defaultKey, value);
    } catch {
      // The in-memory preference works even when storage has been disabled.
    }
  };

  const grok = useModelPicker();
  const codex = useModelPicker();
  const [info, setInfo] = useState<EngineInfo | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);

  useEffect(() => {
    setInfo(null);
    if (engine !== "codex") return;
    let active = true;
    window.stark.engineInfo(engine).then((result) => {
      if (!active) return;
      setInfo(result);
      codex.setModels(result.models);
    }).catch((error) => {
      if (active) setInfo({ running: false, binaryPath: "", models: [], error: String(error.message || error) });
    });
    return () => { active = false; };
  }, [engine, attempt]);

  const statusError = info && (info.error || (!info.running ? "Codex CLI 未连接" : ""));
  return { engine, choose, grok, codex, info, statusError, retry };
}
