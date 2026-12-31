import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Cpu,
  Eye,
  KeyRound,
  Loader2,
  Maximize2,
  MoreHorizontal,
  RefreshCw,
  Server,
  Trash2,
  X,
} from "lucide-react";
import type {
  BackendStatus,
  CustomModelProvider,
  ModelOption,
  ModelProviderKind,
  ProviderApiBackend,
  ProviderAuthMode,
  ProvidersStore,
  ProviderTestResult,
} from "../types";
import { StarkIcon } from "./StarkLogo";
import { focusQuickProvider, QuickProviders } from "./QuickProviders";
import { useI18n } from "../i18n";

interface ProvidersSectionProps {
  models: ModelOption[];
  backendStatus: BackendStatus | null;
  onModelsUpdated: (nextModels: ModelOption[], preferredModelId?: string) => void;
  onSelectModelAndBack?: (model: ModelOption) => void;
}

interface ProviderPreset {
  id: string;
  label: string;
  name: string;
  kind: ModelProviderKind;
  baseUrl: string;
  apiBackend: ProviderApiBackend;
  envKey: string;
  defaultModels: string[];
  contextWindow: number;
}

const PRESETS: ProviderPreset[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    name: "DeepSeek",
    kind: "deepseek",
    baseUrl: "https://api.deepseek.com/v1",
    apiBackend: "chat_completions",
    envKey: "DEEPSEEK_API_KEY",
    defaultModels: ["deepseek-chat", "deepseek-reasoner"],
    contextWindow: 128000,
  },
  {
    id: "openai",
    label: "OpenAI",
    name: "OpenAI",
    kind: "custom",
    baseUrl: "https://api.openai.com/v1",
    apiBackend: "chat_completions",
    envKey: "OPENAI_API_KEY",
    defaultModels: ["gpt-4o", "o3-mini"],
    contextWindow: 128000,
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    name: "Anthropic",
    kind: "custom",
    baseUrl: "https://api.anthropic.com/v1",
    apiBackend: "messages",
    envKey: "ANTHROPIC_API_KEY",
    defaultModels: ["claude-sonnet-4-5", "claude-opus-4-6"],
    contextWindow: 200000,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    name: "OpenRouter",
    kind: "custom",
    baseUrl: "https://openrouter.ai/api/v1",
    apiBackend: "chat_completions",
    envKey: "OPENROUTER_API_KEY",
    defaultModels: ["deepseek/deepseek-chat", "deepseek/deepseek-r1"],
    contextWindow: 128000,
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    name: "SiliconFlow",
    kind: "custom",
    baseUrl: "https://api.siliconflow.cn/v1",
    apiBackend: "chat_completions",
    envKey: "SILICONFLOW_API_KEY",
    defaultModels: ["deepseek-ai/DeepSeek-V3", "deepseek-ai/DeepSeek-R1"],
    contextWindow: 128000,
  },
  {
    id: "qwen",
    label: "通义千问",
    name: "DashScope",
    kind: "custom",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    apiBackend: "chat_completions",
    envKey: "DASHSCOPE_API_KEY",
    defaultModels: ["qwen-max", "qwen3-coder-plus"],
    contextWindow: 128000,
  },
  {
    id: "kimi",
    label: "Kimi",
    name: "Moonshot",
    kind: "custom",
    baseUrl: "https://api.moonshot.cn/v1",
    apiBackend: "chat_completions",
    envKey: "MOONSHOT_API_KEY",
    defaultModels: ["moonshot-v1-128k", "kimi-k2-0711-preview"],
    contextWindow: 128000,
  },
  {
    id: "zhipu",
    label: "智谱 GLM",
    name: "Zhipu",
    kind: "custom",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    apiBackend: "chat_completions",
    envKey: "ZHIPU_API_KEY",
    defaultModels: ["glm-4-plus", "glm-4.5"],
    contextWindow: 128000,
  },
  {
    id: "ollama",
    label: "Ollama 本地",
    name: "Ollama",
    kind: "custom",
    baseUrl: "http://127.0.0.1:11434/v1",
    apiBackend: "chat_completions",
    envKey: "",
    defaultModels: ["deepseek-r1:latest", "qwen2.5-coder:latest"],
    contextWindow: 65536,
  },
];

function ProviderKindIcon({ kind }: { kind: ModelProviderKind | "builtin" }) {
  if (kind === "builtin") {
    return (
      <span className="stark-avatar-circle" style={{ width: 28, height: 28 }}>
        <StarkIcon size={16} />
      </span>
    );
  }
  if (kind === "bedrock-runtime" || kind === "bedrock-mantle") {
    return (
      <span
        style={{
          fontWeight: 700,
          fontSize: 11,
          letterSpacing: "-0.03em",
          color: "#ea580c",
        }}
      >
        aws
      </span>
    );
  }
  if (kind === "google-cloud") {
    return <Cloud size={18} style={{ color: "#2563eb" }} />;
  }
  if (kind === "deepseek") {
    return <Cpu size={18} style={{ color: "#4f46e5" }} />;
  }
  return <Server size={18} strokeWidth={1.7} />;
}

function QuickContextDialog({ provider, onSaved, onDismiss }: {
  provider: CustomModelProvider;
  onSaved: (updated: ProvidersStore, modelId: string, value: number | null) => void;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const overrides = provider.modelContextWindows;
  const [modelId, setModelId] = useState(() =>
    provider.models.find(id => Object.hasOwn(overrides ?? {}, id))
      ?? provider.models.find(id => id === "gpt-6.3-astra")
      ?? provider.models[0]
  );
  const [draft, setDraft] = useState(() => String(overrides?.[modelId] ?? ""));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const value = Number(draft);
  const valid = /^\d+$/.test(draft) && Number.isInteger(value) && value >= 1024 && value <= 10000000;

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  async function save(contextWindow: number | null) {
    if (saving || (contextWindow !== null && !valid)) return;
    setSaving(true);
    setFailed(false);
    try {
      const next = await window.stark.setQuickContextWindow({ providerId: provider.id, modelId, contextWindow });
      onSaved(next, modelId, contextWindow);
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="quick-context-title"
      style={{ margin: "auto", border: 0, padding: 0, borderRadius: 18, color: "var(--text-primary)" }}
      onCancel={e => { e.preventDefault(); if (!saving) onDismiss(); }}
    >
      <form className="provider-modal-card" style={{ width: 400 }}
        onSubmit={e => { e.preventDefault(); void save(value); }}>
        <strong id="quick-context-title">{t("上下文窗口")}</strong>
        <div>
          <label className="provider-field-label" htmlFor="quick-context-model">{t("模型")}</label>
          <select id="quick-context-model" className="pill-select" style={{ width: "100%" }}
            value={modelId} disabled={saving}
            onChange={e => {
              setModelId(e.target.value);
              setDraft(String(overrides?.[e.target.value] ?? ""));
              setFailed(false);
            }}>
            {provider.models.map(id => <option key={id} value={id}>{id}</option>)}
          </select>
        </div>
        <div>
          <label className="provider-field-label" htmlFor="quick-context-tokens">{t("上下文窗口 (Tokens)")}</label>
          <input id="quick-context-tokens" className="text-input" style={{ width: "100%" }}
            inputMode="numeric" placeholder="512000" value={draft} autoFocus disabled={saving}
            aria-invalid={!!draft && !valid}
            onChange={e => { setDraft(e.target.value); setFailed(false); }} />
          {draft && !valid && <div role="alert" style={{ color: "var(--danger-fg)" }}>{t("请输入 1024 到 10000000 之间的整数。")}</div>}
        </div>
        <div className="settings-row-desc">{t("重启 Stark 后生效。实际可用长度仍受网关限制。")}</div>
        {failed && <div role="alert" style={{ color: "var(--danger-fg)" }}>{t("无法保存上下文窗口，请重试。")}</div>}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button type="button" className="btn-secondary" style={{ marginRight: "auto" }}
            disabled={saving || !Object.hasOwn(overrides ?? {}, modelId)} onClick={() => void save(null)}>
            {t("恢复默认")}
          </button>
          <button type="button" className="btn-secondary" disabled={saving} onClick={onDismiss}>{t("取消")}</button>
          <button type="submit" className="btn-primary" disabled={saving || !valid}>{t("保存")}</button>
        </div>
      </form>
    </dialog>
  );
}

export const ProvidersSection: React.FC<ProvidersSectionProps> = ({
  models,
  backendStatus,
  onModelsUpdated,
  onSelectModelAndBack,
}) => {
  const { t } = useI18n();
  const [store, setStore] = useState<ProvidersStore>({
    activeProviderId: "builtin-xai",
    providers: [],
  });
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [quickSaving, setQuickSaving] = useState(false);
  const [rowMenuId, setRowMenuId] = useState<string | null>(null);
  const [contextProvider, setContextProvider] = useState<CustomModelProvider | null>(null);
  const [contextSaved, setContextSaved] = useState<{ id: string; text: string } | null>(null);
  const [statusById, setStatusById] = useState<
    Record<string, { state: "checking" | "ok" | "error"; detail?: string }>
  >({});

  // Add / Edit Modal state (Screenshot 5)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formKind, setFormKind] = useState<ModelProviderKind>("custom");
  const [formName, setFormName] = useState("");
  const [formBaseUrl, setFormBaseUrl] = useState("");
  const [formBackend, setFormBackend] = useState<ProviderApiBackend>("chat_completions");
  const [formAuthMode, setFormAuthMode] = useState<ProviderAuthMode>("api_key");
  const [formApiKey, setFormApiKey] = useState("");
  const [formEnvKey, setFormEnvKey] = useState("");
  const [formModelsText, setFormModelsText] = useState("");
  const [formContextWindow, setFormContextWindow] = useState("128000");
  const [formSetActive, setFormSetActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<ProviderTestResult | null>(null);

  const addMenuRef = useRef<HTMLDivElement>(null);
  const rowMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.stark
      .listProviders()
      .then((res) => {
        if (res) setStore(res);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (addMenuRef.current && !addMenuRef.current.contains(t)) setAddMenuOpen(false);
      if (rowMenuRef.current && !rowMenuRef.current.contains(t)) setRowMenuId(null);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const applyPreset = (preset: ProviderPreset) => {
    setFormKind(preset.kind);
    setFormName(preset.name);
    setFormBaseUrl(preset.baseUrl);
    setFormBackend(preset.apiBackend);
    setFormAuthMode(preset.id === "ollama" ? "none" : "api_key");
    setFormEnvKey(preset.envKey);
    setFormModelsText(preset.defaultModels.join(", "));
    setFormContextWindow(String(preset.contextWindow));
    setProbeResult(null);
  };

  const openAddModal = (kind: ModelProviderKind) => {
    setAddMenuOpen(false);
    setEditingId(null);
    setProbeResult(null);
    setFormApiKey("");
    setFormSetActive(true);

    if (kind === "deepseek") {
      applyPreset(PRESETS[0]);
    } else if (kind === "bedrock-runtime") {
      setFormKind("bedrock-runtime");
      setFormName("Amazon Bedrock Runtime");
      setFormBaseUrl("https://bedrock-runtime.us-west-2.amazonaws.com/openai/v1");
      setFormBackend("chat_completions");
      setFormAuthMode("env_key");
      setFormEnvKey("AWS_BEARER_TOKEN_BEDROCK");
      setFormModelsText("");
      setFormContextWindow("200000");
    } else if (kind === "bedrock-mantle") {
      setFormKind("bedrock-mantle");
      setFormName("Amazon Bedrock Mantle");
      setFormBaseUrl("https://bedrock-mantle.us-west-2.api.aws/openai/v1");
      setFormBackend("responses");
      setFormAuthMode("env_key");
      setFormEnvKey("AWS_BEARER_TOKEN_BEDROCK");
      setFormModelsText("");
      setFormContextWindow("200000");
    } else if (kind === "google-cloud") {
      setFormKind("google-cloud");
      setFormName("Google Cloud Vertex");
      setFormBaseUrl(
        "https://us-central1-aiplatform.googleapis.com/v1beta1/projects/YOUR_PROJECT/locations/us-central1/endpoints/openapi"
      );
      setFormBackend("chat_completions");
      setFormAuthMode("env_key");
      setFormEnvKey("GOOGLE_CLOUD_ACCESS_TOKEN");
      setFormModelsText("");
      setFormContextWindow("200000");
    } else {
      setFormKind("custom");
      setFormName("");
      setFormBaseUrl("");
      setFormBackend("chat_completions");
      setFormAuthMode("api_key");
      setFormEnvKey("API_KEY");
      setFormModelsText("");
      setFormContextWindow("128000");
    }
    setModalOpen(true);
  };

  const openEditModal = (p: CustomModelProvider) => {
    setRowMenuId(null);
    if (p.quickId) {
      focusQuickProvider(p.quickId);
      return;
    }
    setEditingId(p.id);
    setFormKind(p.kind || "custom");
    setFormName(p.name);
    setFormBaseUrl(p.baseUrl);
    setFormBackend(p.apiBackend || "chat_completions");
    setFormAuthMode(p.authMode || "api_key");
    setFormApiKey(p.apiKey || "");
    setFormEnvKey(p.envKey || "");
    setFormModelsText((p.models || []).join(", "));
    setFormContextWindow(String(p.contextWindow || 128000));
    setFormSetActive(store.activeProviderId === p.id);
    setProbeResult(null);
    setModalOpen(true);
  };

  const handleTestRow = async (p: CustomModelProvider) => {
    setRowMenuId(null);
    setStatusById((prev) => ({ ...prev, [p.id]: { state: "checking" } }));
    const test = p.quickId
      ? window.stark.testQuickProvider(p.quickId)
      : window.stark.testProvider({
          baseUrl: p.baseUrl,
          apiBackend: p.apiBackend,
          authMode: p.authMode,
          apiKey: p.apiKey,
          envKey: p.envKey,
        });
    const res = await test.catch((): ProviderTestResult => ({
      ok: false, models: [], error: t("无法完成连接测试，请稍后重试。"),
    }));
    if (res.ok) {
      setStatusById((prev) => ({
        ...prev,
        [p.id]: {
          state: "ok",
          detail: `${res.latencyMs ? `${res.latencyMs}ms` : ""}${
            res.models.length ? ` · ${res.models.length} 个模型` : ""
          }`,
        },
      }));
    } else {
      setStatusById((prev) => ({
        ...prev,
        [p.id]: { state: "error", detail: res.error || "连接失败" },
      }));
    }
  };

  const handleProbeInModal = async () => {
    if (!formBaseUrl.trim()) return;
    setProbing(true);
    setProbeResult(null);
    try {
      const res = await window.stark.testProvider({
        baseUrl: formBaseUrl.trim(),
        apiBackend: formBackend,
        authMode: formAuthMode,
        apiKey: formApiKey.trim(),
        envKey: formEnvKey.trim(),
      });
      setProbeResult(res);
      if (res.ok && res.models.length > 0 && !formModelsText.trim()) {
        setFormModelsText(res.models.slice(0, 6).join(", "));
      }
    } finally {
      setProbing(false);
    }
  };

  const parseModelsField = (): string[] =>
    Array.from(
      new Set(
        formModelsText
          .split(/[\n,，]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

  const handleSaveModal = async () => {
    if (!formName.trim() || !formBaseUrl.trim()) return;
    const parsedModels = parseModelsField();
    if (parsedModels.length === 0) {
      setProbeResult({
        ok: false,
        error: "请至少填写一个模型 ID（或点击「拉取模型列表」自动获取）",
        models: [],
      });
      return;
    }

    setSaving(true);
    try {
      const res = await window.stark.saveProvider({
        id: editingId || undefined,
        name: formName.trim(),
        kind: formKind,
        baseUrl: formBaseUrl.trim(),
        apiBackend: formBackend,
        authMode: formAuthMode,
        apiKey: formAuthMode === "api_key" ? formApiKey.trim() : "",
        envKey: formAuthMode === "env_key" ? formEnvKey.trim() : "",
        models: parsedModels,
        contextWindow: Number(formContextWindow) || 128000,
        setAsActive: formSetActive,
      });
      setStore(res.store);
      setStatusById((prev) => {
        const next = { ...prev };
        delete next[res.provider.id];
        return next;
      });
      const preferred = formSetActive
        ? res.models.find((m) => m.providerId === res.provider.id)?.modelId
        : undefined;
      onModelsUpdated(res.models, preferred);
      setModalOpen(false);
    } catch (e: any) {
      setProbeResult({
        ok: false,
        error: `保存失败：${e?.message || String(e)}`,
        models: [],
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSetActive = async (id: string, _label: string) => {
    setRowMenuId(null);
    const res = await window.stark.setActiveProvider(id);
    setStore(res.store);
    const preferred = res.models.find((m) => m.providerId === id)?.modelId || res.models[0]?.modelId;
    onModelsUpdated(res.models, preferred);
    return res.models;
  };

  const handleDelete = async (p: CustomModelProvider) => {
    setRowMenuId(null);
    const res = await window.stark.deleteProvider(p.id);
    setStore(res.store);
    onModelsUpdated(res.models, res.models[0]?.modelId);
  };

  const builtinModels = models.filter((m) => !m.providerId || m.providerId === "builtin-xai");

  return (
    <>
      <h1 className="settings-page-title">{t("模型提供商与网关")}</h1>
      <p className="settings-page-subtitle">
        {t("选择提供商下的模型即可切换并返回聊天。自定义网关和本地服务可通过「添加」配置。")}
      </p>

      <QuickProviders
        store={store}
        saving={quickSaving}
        onSavingChange={setQuickSaving}
        onConfigured={({ store: updated, models: available, results }) => {
          setStore(updated);
          if (!results.some((result) => result.ok)) return;
          setStatusById((prev) => {
            const next = { ...prev };
            for (const provider of updated.providers) {
              if (provider.quickId && results.some((r) => r.ok && r.id === provider.quickId)) {
                next[provider.id] = { state: "ok", detail: t("已获取模型列表") };
              }
            }
            return next;
          });
          const activeModel = available.find((m) => m.providerId === updated.activeProviderId);
          onModelsUpdated(available, activeModel?.modelId || available[0]?.modelId);
        }}
      />

      {/* Header + 添加 Dropdown (Screenshots 3 & 4) */}
      <div className="providers-section-head" ref={addMenuRef} inert={quickSaving}>
        <div className="settings-subhead" style={{ margin: 0 }}>
          {t("提供商与网关")}
        </div>
        <button className="provider-add-btn" onClick={() => setAddMenuOpen((v) => !v)}>
          {t("添加")}
        </button>

        {addMenuOpen && (
          <div className="provider-add-menu">
            <button className="provider-add-option" onClick={() => openAddModal("deepseek")}>
              <div className="provider-icon-box">
                <ProviderKindIcon kind="deepseek" />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 500 }}>DeepSeek</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {t("连接 DeepSeek V3 / Reasoner (R1) 官方 API")}
                </div>
              </div>
            </button>

            <button className="provider-add-option" onClick={() => openAddModal("bedrock-runtime")}>
              <div className="provider-icon-box">
                <ProviderKindIcon kind="bedrock-runtime" />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 500 }}>Amazon Bedrock Runtime</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("在 AWS 上进行跨区域推理")}</div>
              </div>
            </button>

            <button className="provider-add-option" onClick={() => openAddModal("bedrock-mantle")}>
              <div className="provider-icon-box">
                <ProviderKindIcon kind="bedrock-mantle" />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 500 }}>Amazon Bedrock Mantle</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("在 AWS 上进行单区域推理")}</div>
              </div>
            </button>

            <button className="provider-add-option" onClick={() => openAddModal("google-cloud")}>
              <div className="provider-icon-box">
                <ProviderKindIcon kind="google-cloud" />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 500 }}>Google Cloud</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {t("通过你的 Google Cloud 项目进行推理")}
                </div>
              </div>
            </button>

            <button className="provider-add-option" onClick={() => openAddModal("custom")}>
              <div className="provider-icon-box">
                <ProviderKindIcon kind="custom" />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 500 }}>{t("网关或自定义提供商")}</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {t("兼容 OpenAI / Anthropic 的模型端点")}
                </div>
              </div>
            </button>
          </div>
        )}
      </div>

      {/* Providers List (Screenshots 3 & 6) */}
      <div inert={quickSaving}>
        <div className="provider-row">
          <div className="provider-row-left">
            <div className="provider-icon-box">
              <ProviderKindIcon kind="builtin" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="settings-row-label">S.T.A.R.K.</span>
                {store.activeProviderId === "builtin-xai" && <span className="provider-active-tag">{t("当前")}</span>}
              </div>
              <div className="settings-row-desc">{t("内置提供商")}</div>
              {store.activeProviderId === "builtin-xai" && builtinModels.length > 0 && (
                <div className="provider-model-chips">
                  {builtinModels.map((m) => (
                    <button
                      key={m.modelId}
                      type="button"
                      className="provider-model-chip"
                      style={{ cursor: "pointer" }}
                      title={t("点击切换到此模型")}
                      onClick={() => onSelectModelAndBack?.(m)}
                    >
                      {m.name || m.modelId}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="provider-row-right" ref={rowMenuId === "builtin-xai" ? rowMenuRef : undefined}>
            {store.activeProviderId === "builtin-xai" && backendStatus?.running === false && (
              <span className="provider-status-pill">
                <span className="status-dot offline" />
                <span>{t("引擎离线")}</span>
              </span>
            )}

            {store.activeProviderId !== "builtin-xai" && (
              <button
                className="icon-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => setRowMenuId((cur) => (cur === "builtin-xai" ? null : "builtin-xai"))}
                title={t("操作")}
              >
                <MoreHorizontal size={15} />
              </button>
            )}

            {rowMenuId === "builtin-xai" && (
              <div className="popover-menu" style={{ right: 0, top: "calc(100% + 6px)", width: 172 }}>
                {store.activeProviderId !== "builtin-xai" && (
                  <button
                    className="menu-item"
                    onClick={() => handleSetActive("builtin-xai", "S.T.A.R.K.")}
                  >
                    <span className="menu-item-left">
                      <CheckCircle2 size={14} />
                      <span>{t("设为当前提供商")}</span>
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* User-Configured Custom Providers & Gateways */}
        {store.providers.map((p) => {
          const st = statusById[p.id];
          const isActive = store.activeProviderId === p.id;
          return (
            <div key={p.id} className="provider-row">
              <div className="provider-row-left">
                <div className="provider-icon-box">
                  <ProviderKindIcon kind={p.kind} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="settings-row-label">{p.name}</span>
                    {isActive && <span className="provider-active-tag">{t("当前")}</span>}
                  </div>
                  <div
                    className="settings-row-desc"
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {p.baseUrl}
                  </div>
                  {contextSaved?.id === p.id && (
                    <div className="settings-row-desc" role="status">{contextSaved.text}</div>
                  )}
                  {p.models.length > 0 && (
                    <div className="provider-model-chips">
                      {p.models.map((mId) => {
                        return (
                          <button
                            key={mId}
                            type="button"
                            className="provider-model-chip"
                            style={{ cursor: "pointer" }}
                            title={t("点击切换到此模型并开始使用")}
                            onClick={async () => {
                              const available = isActive ? models : await handleSetActive(p.id, p.name);
                              const catalogMatch = available.find((m) =>
                                m.providerId === p.id && (m.modelId === mId || m.modelId === `${p.id}/${mId}`)
                              );
                              if (catalogMatch) onSelectModelAndBack?.(catalogMatch);
                            }}
                          >
                            {mId}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="provider-row-right" ref={rowMenuId === p.id ? rowMenuRef : undefined}>
                {st?.state === "checking" && (
                  <span className="provider-status-pill">
                    <Loader2 size={13} className="spin" />
                    <span>{t("正在检查...")}</span>
                  </span>
                )}
                {st?.state === "ok" && (
                  <span className="provider-status-pill" title={st.detail}>
                    <span className="status-dot online" />
                    <span>{t("验证通过")}</span>
                  </span>
                )}
                {st?.state === "error" && (
                  <span className="provider-status-pill" title={st.detail} style={{ color: "var(--danger-fg)" }}>
                    <span className="status-dot offline" />
                    <span>{t("连接失败")}</span>
                  </span>
                )}

                <button
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => setRowMenuId((cur) => (cur === p.id ? null : p.id))}
                  title="Menu"
                >
                  <MoreHorizontal size={15} />
                </button>

                {rowMenuId === p.id && (
                  <div className="popover-menu" style={{ right: 0, top: "calc(100% + 6px)", width: 176 }}>
                    <button className="menu-item" disabled={st?.state === "checking"} onClick={() => handleTestRow(p)}>
                      <span className="menu-item-left">
                        <RefreshCw size={14} />
                        <span>{t("测试连接")}</span>
                      </span>
                    </button>
                    {!isActive && (
                      <button className="menu-item" onClick={() => handleSetActive(p.id, p.name)}>
                        <span className="menu-item-left">
                          <Check size={14} />
                          <span>{t("设为当前提供商")}</span>
                        </span>
                      </button>
                    )}
                    {p.quickId === "openai" && p.models.length > 0 && (
                      <button className="menu-item" data-action="context-window" onClick={() => {
                        setRowMenuId(null);
                        setContextProvider(p);
                      }}>
                        <span className="menu-item-left">
                          <Maximize2 size={14} />
                          <span>{t("上下文窗口")}</span>
                        </span>
                      </button>
                    )}
                    <button className="menu-item" onClick={() => openEditModal(p)}>
                      <span className="menu-item-left">
                        {p.quickId ? <KeyRound size={14} /> : <Eye size={14} />}
                        <span>{p.quickId ? t("更新密钥") : t("查看与编辑配置")}</span>
                      </span>
                    </button>
                    <div className="menu-divider" />
                    <button className="menu-item danger" onClick={() => handleDelete(p)}>
                      <span className="menu-item-left">
                        <Trash2 size={14} />
                        <span>{t("删除提供商")}</span>
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {contextProvider && (
        <QuickContextDialog
          provider={contextProvider}
          onDismiss={() => setContextProvider(null)}
          onSaved={(next, id, value) => {
            setStore(next);
            setContextSaved({
              id: contextProvider.id,
              text: `${id} · ${value === null ? t("已恢复默认") : value + " tokens"} · ${t("重启 Stark 后生效")}`,
            });
            setContextProvider(null);
          }}
        />
      )}

      {/* Add / Edit Gateway or Custom Provider Modal (Screenshot 5) */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => !saving && setModalOpen(false)}>
          <div className="provider-modal-card" onClick={(e) => e.stopPropagation()}>
            <button
              className="profile-modal-close"
              style={{ position: "absolute", top: 14, right: 14 }}
              onClick={() => !saving && setModalOpen(false)}
              aria-label="关闭"
            >
              <X size={16} />
            </button>

            <div className="provider-modal-hero">
              <div className="provider-modal-icon-tile">
                <ProviderKindIcon kind={formKind} />
              </div>
              <div style={{ fontSize: 18, fontWeight: 600 }}>
                {editingId ? t("编辑网关或自定义提供商") : t("添加网关或自定义提供商")}
              </div>
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                {t("兼容 OpenAI / Anthropic 的模型端点")}
              </div>
            </div>

            {!editingId && (
              <div className="provider-preset-strip">
                {PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    className={`provider-preset-chip ${
                      formBaseUrl === pr.baseUrl ? "active" : ""
                    }`}
                    onClick={() => applyPreset(pr)}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            )}

            <div>
              <label className="provider-field-label">{t("名称")}</label>
              <input
                autoFocus
                className="provider-input-lg"
                placeholder="DeepSeek / OpenRouter / Gateway"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
              />
            </div>

            <div>
              <label className="provider-field-label">{t("基础 URL")}</label>
              <input
                className="provider-input-lg"
                placeholder="https://api.deepseek.com/v1"
                value={formBaseUrl}
                onChange={(e) => setFormBaseUrl(e.target.value)}
              />
            </div>

            {/* 身份验证 Card */}
            <div className="provider-form-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t("身份验证")}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                    {t("选择应用向此网关发送请求时使用的身份验证方式")}
                  </div>
                </div>
                <select
                  className="pill-select"
                  value={formAuthMode}
                  onChange={(e) => setFormAuthMode(e.target.value as ProviderAuthMode)}
                >
                  <option value="api_key">{t("API 密钥")}</option>
                  <option value="env_key">{t("环境变量")}</option>
                  <option value="none">{t("无认证")}</option>
                </select>
              </div>

              {formAuthMode === "api_key" && (
                <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 10 }}>
                  <label className="provider-field-label">{t("API 密钥")}</label>
                  <input
                    type="password"
                    className="provider-input-lg"
                    placeholder="sk-..."
                    value={formApiKey}
                    onChange={(e) => setFormApiKey(e.target.value)}
                  />
                </div>
              )}

              {formAuthMode === "env_key" && (
                <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 10 }}>
                  <label className="provider-field-label">{t("API 密钥环境变量")}</label>
                  <input
                    className="provider-input-lg"
                    placeholder="DEEPSEEK_API_KEY"
                    value={formEnvKey}
                    onChange={(e) => setFormEnvKey(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* 模型列表 + 协议 Card */}
            <div className="provider-form-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t("可用模型与协议")}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                    {t("多个模型 ID 用逗号分隔，或点击右侧自动拉取")}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!formBaseUrl.trim() || probing}
                  onClick={handleProbeInModal}
                  style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                >
                  {probing ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
                  <span>{t("拉取模型列表")}</span>
                </button>
              </div>

              <input
                className="provider-input-lg"
                placeholder="例如：deepseek-chat, deepseek-reasoner"
                value={formModelsText}
                onChange={(e) => setFormModelsText(e.target.value)}
              />

              {probeResult && (
                <div
                  style={{
                    fontSize: 12,
                    padding: "7px 10px",
                    borderRadius: 9,
                    background: probeResult.ok ? "rgba(22, 163, 74, 0.08)" : "var(--danger-bg)",
                    color: probeResult.ok ? "#15803d" : "var(--danger-fg)",
                  }}
                >
                  {probeResult.ok ? (
                    <>
                      连接成功（{probeResult.latencyMs}ms）
                      {probeResult.models.length > 0 && (
                        <div className="provider-model-chips" style={{ marginTop: 6 }}>
                          {probeResult.models.slice(0, 14).map((mId) => {
                            const selected = parseModelsField().includes(mId);
                            return (
                              <button
                                key={mId}
                                type="button"
                                className="provider-model-chip"
                                style={{
                                  cursor: "pointer",
                                  borderColor: selected ? "var(--accent-blue)" : undefined,
                                  color: selected ? "var(--accent-blue)" : undefined,
                                }}
                                onClick={() => {
                                  const cur = parseModelsField();
                                  const next = selected
                                    ? cur.filter((x) => x !== mId)
                                    : [...cur, mId];
                                  setFormModelsText(next.join(", "));
                                }}
                              >
                                {selected ? "✓ " : "+ "}
                                {mId}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <span>连接测试失败：{probeResult.error}</span>
                  )}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label className="provider-field-label" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {t("API 协议")}
                  </label>
                  <select
                    className="pill-select"
                    style={{ width: "100%" }}
                    value={formBackend}
                    onChange={(e) => setFormBackend(e.target.value as ProviderApiBackend)}
                  >
                    <option value="chat_completions">OpenAI Chat Completions</option>
                    <option value="responses">OpenAI Responses API</option>
                    <option value="messages">Anthropic Messages API</option>
                  </select>
                </div>
                <div>
                  <label className="provider-field-label" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {t("上下文窗口 (Tokens)")}
                  </label>
                  <input
                    className="text-input"
                    style={{ width: "100%" }}
                    value={formContextWindow}
                    onChange={(e) => setFormContextWindow(e.target.value.replace(/[^0-9]/g, ""))}
                  />
                </div>
              </div>
            </div>

            {/* 设为当前服务提供商 Card (Screenshot 5) */}
            <div
              className="provider-form-card"
              style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
            >
              <span style={{ fontSize: 13.5, fontWeight: 500 }}>{t("设为当前服务提供商")}</span>
              <button
                type="button"
                role="switch"
                aria-checked={formSetActive}
                className={`ios-switch ${formSetActive ? "on" : ""}`}
                onClick={() => setFormSetActive((v) => !v)}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            <div className="profile-modal-footer">
              <button
                className="btn-secondary"
                style={{ borderRadius: 10, padding: "7px 16px" }}
                disabled={saving}
                onClick={() => setModalOpen(false)}
              >
                {t("取消")}
              </button>
              <button
                className="btn-primary"
                style={{ borderRadius: 10, padding: "7px 18px", display: "inline-flex", alignItems: "center", gap: 6 }}
                disabled={saving || !formName.trim() || !formBaseUrl.trim()}
                onClick={handleSaveModal}
              >
                {saving && <Loader2 size={13.5} className="spin" />}
                <span>{saving ? t("保存并重载...") : t("保存")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
