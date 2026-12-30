import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, LockKeyhole, TriangleAlert } from "lucide-react";
import { useI18n } from "../i18n";
import type { ProvidersStore, QuickProviderId } from "../types";
import "../styles/quick-providers.css";

const providers = [
  { id: "deepseek", name: "DeepSeek", host: "api.deepseek.com" },
  { id: "openai", name: "OpenAI (GPT)", host: "api.openai.com" },
  { id: "gemini", name: "Gemini", host: "generativelanguage.googleapis.com" },
] as const;

type Fields = Partial<Record<QuickProviderId, string>>;
type QuickResponse = Awaited<ReturnType<typeof window.stark.quickConfigureProviders>>;
type OpenAIEndpoint = Awaited<ReturnType<typeof window.stark.getQuickOpenAIEndpoint>>;
const officialOpenAI = "https://api.openai.com/v1";

interface QuickProvidersProps {
  store: ProvidersStore;
  saving: boolean;
  onSavingChange: (saving: boolean) => void;
  onConfigured: (response: QuickResponse) => void;
}

export function focusQuickProvider(id: QuickProviderId) {
  const input = document.getElementById(`quick-provider-${id}`);
  input?.scrollIntoView({ block: "center" });
  input?.focus({ preventScroll: true });
}

export function QuickProviders({ store, saving, onSavingChange, onConfigured }: QuickProvidersProps) {
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<Fields>({});
  const [preferred, setPreferred] = useState<QuickProviderId | "">("");
  const [errors, setErrors] = useState<Fields>({});
  const [notice, setNotice] = useState("");
  const [endpoint, setEndpoint] = useState<OpenAIEndpoint | null>(null);
  const [endpointFailed, setEndpointFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [useOfficial, setUseOfficial] = useState(false);
  const hasGateway = !!endpoint && endpoint.baseUrl.replace(/\/+$/, "") !== officialOpenAI;
  const usingGateway = hasGateway && !useOfficial;
  const openaiBaseUrl = endpoint ? (usingGateway ? endpoint.baseUrl : officialOpenAI) : "";
  const openaiBackend = usingGateway && endpoint ? endpoint.apiBackend : "responses";
  const filled = providers.filter(({ id }) => drafts[id]?.trim());
  const selected = preferred && drafts[preferred]?.trim() ? preferred : "";
  const canSubmit = !saving && filled.length > 0 && (!drafts.openai?.trim() || !!openaiBaseUrl);

  useEffect(() => {
    let active = true;
    setEndpointFailed(false);
    window.stark.getQuickOpenAIEndpoint().then((recommended) => {
      const url = new URL(recommended.baseUrl);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        throw new Error("Invalid GPT endpoint");
      }
      if (active) setEndpoint(recommended);
    }).catch(() => {
      if (active) setEndpointFailed(true);
    });
    return () => { active = false; };
  }, [retry]);

  const switchEndpoint = (official: boolean) => {
    setUseOfficial(official);
    setDrafts((prev) => ({ ...prev, openai: "" }));
    setErrors((prev) => ({ ...prev, openai: undefined }));
    if (preferred === "openai") setPreferred("");
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    const keys: Fields = {};
    for (const { id } of filled) keys[id] = drafts[id]!.trim();
    onSavingChange(true);
    setNotice("");
    setErrors({});
    try {
      const response = await window.stark.quickConfigureProviders({
        keys,
        preferred: selected || undefined,
        ...(keys.openai && { openaiBaseUrl, openaiBackend }),
      });
      const remaining = { ...drafts };
      const failures: Fields = {};
      for (const result of response.results) {
        if (result.ok) {
          delete remaining[result.id];
        } else {
          failures[result.id] = result.error || t("验证失败，请检查密钥后重试。");
        }
      }
      setDrafts(remaining);
      setErrors(failures);
      if (!selected || !remaining[selected]) setPreferred("");
      if (response.restartError) {
        setNotice(t(response.restartError));
      }
      onConfigured(response);
    } catch (error) {
      setNotice(String(error).includes("系统加密存储不可用")
        ? t("系统加密存储不可用，未保存密钥。")
        : t("无法完成配置，请检查网络和本地设置后重试。"));
    } finally {
      onSavingChange(false);
    }
  };

  return (
    <form className="quick-providers" onSubmit={submit} aria-busy={saving}>
      <div className="quick-providers-heading">
        <h2 className="settings-subhead">{t("快速配置")}</h2>
        <span><LockKeyhole size={13} />{t("使用当前系统账户加密保存")}</span>
      </div>
      <p className="settings-row-desc">{t("填写一个或多个 API 密钥，自动获取模型列表。留空的提供商保持原配置。")}</p>
      {providers.map(({ id, name, host }) => {
        const saved = store.providers.find((p) => p.quickId === id);
        const isGPT = id === "openai";
        const differentTarget = isGPT && saved && saved.baseUrl.replace(/\/+$/, "") !== openaiBaseUrl.replace(/\/+$/, "");
        const manual = store.providers.some((p) => !p.quickId &&
          (isGPT ? p.baseUrl?.replace(/\/+$/, "") === openaiBaseUrl.replace(/\/+$/, "")
            : (id === "deepseek" && p.kind === "deepseek") || p.baseUrl?.split("/")[2] === host));
        const inputId = `quick-provider-${id}`;
        const error = errors[id];
        return (
          <div className="quick-provider-row" key={id}>
            <label htmlFor={inputId} className="settings-row-label">
              {name}
              {!differentTarget && saved?.id === store.activeProviderId && <span className="provider-active-tag">{t("当前")}</span>}
            </label>
            <input
              className="text-input"
              id={inputId}
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              aria-invalid={!!error}
              aria-describedby={`${inputId}-${error ? "error" : "status"}${isGPT ? " quick-gpt-endpoint" : ""}`}
              placeholder={differentTarget ? t("输入新密钥可更换地址") : saved ? t("输入新密钥可更新") : `${name} API Key`}
              value={drafts[id] ?? ""}
              disabled={saving || (isGPT && !openaiBaseUrl)}
              onChange={(event) => {
                const value = event.target.value;
                setDrafts((prev) => ({ ...prev, [id]: value }));
                if (error) setErrors((prev) => ({ ...prev, [id]: undefined }));
                if (!value.trim() && preferred === id) setPreferred("");
              }}
            />
            <div className="quick-provider-status" id={`${inputId}-status`} aria-live="polite">
              {saving && drafts[id]?.trim() ? (
                <><Loader2 className="spin" size={13} />{t("正在验证")}</>
              ) : isGPT && !openaiBaseUrl ? null : differentTarget ? t("已保存其他地址") : saved ? (
                <><CheckCircle2 size={13} />{t("已保存 · {n} 个模型", { n: saved.models.length })}</>
              ) : manual ? t("已有手动配置") : t("未配置")}
            </div>
            {isGPT && (
              <div id="quick-gpt-endpoint" aria-live="polite">
                {!endpoint ? (
                  endpointFailed ? (
                    <div className="quick-gpt-controls">
                      <span>{t("无法加载 GPT 地址")}</span>
                      <button type="button" className="btn-secondary" onClick={() => setRetry((n) => n + 1)}>
                        {t("重试")}
                      </button>
                    </div>
                  ) : t("正在加载 GPT 地址…")
                ) : (
                  <>
                    <div className="quick-gpt-controls">
                      {hasGateway ? (
                        <select className="pill-select" aria-label={t("GPT 接入方式")} disabled={saving}
                          value={usingGateway ? "gateway" : "official"}
                          onChange={(event) => switchEndpoint(event.target.value === "official")}>
                          <option value="gateway">{t("本机指定网关")}</option>
                          <option value="official">{t("OpenAI 官方")}</option>
                        </select>
                      ) : <span>{t("OpenAI 官方")}</span>}
                      <code dir="ltr">{openaiBaseUrl}</code>
                    </div>
                    {usingGateway && (
                      <div className="quick-gpt-controls">
                        <label>
                          {t("协议")}
                          <select className="pill-select" value={openaiBackend} disabled={saving}
                            onChange={(event) => setEndpoint({ ...endpoint, apiBackend: event.target.value as OpenAIEndpoint["apiBackend"] })}>
                            <option value="chat_completions">Chat Completions</option>
                            <option value="responses">Responses</option>
                          </select>
                        </label>
                        {/^http:\/\//i.test(openaiBaseUrl) && (
                          <span className="quick-gpt-warning"><TriangleAlert size={13} />{t("HTTP 将明文传输密钥和对话")}</span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            {error && <div className="quick-provider-error" id={`${inputId}-error`} role="alert">{error}</div>}
          </div>
        );
      })}
      <div className="quick-providers-footer">
        <label className="settings-row-desc">
          {t("默认使用")}
          <select
            className="pill-select"
            value={selected}
            disabled={saving || !filled.length}
            onChange={(event) => setPreferred(event.target.value as QuickProviderId | "")}
          >
            <option value="">{t("首个验证成功的提供商")}</option>
            {filled.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <button type="submit" className="btn-primary" disabled={!canSubmit}>
          {saving ? t("正在配置…") : t("一键配置")}
        </button>
      </div>
      {notice && <div className="quick-provider-error" role="alert">{notice}</div>}
    </form>
  );
}
