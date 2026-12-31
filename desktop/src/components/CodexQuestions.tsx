import { useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import type { PermissionBarProps } from "./PermissionBar";
import { useI18n } from "../i18n";
import "../styles/codex-questions.css";

export function CodexQuestions({ request, source, onRespond }: PermissionBarProps) {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  const questions = request.questions ?? [];

  // Keep replies in this form, outside the chat's persisted draft and history.
  // Use field indices for input names, since question IDs come from the model.
  function read(form: HTMLFormElement) {
    const data = new FormData(form);
    const entries = questions.map((q, index) => {
      const option = String(data.get(`choice-${index}`) ?? "");
      const input = String(data.get(`text-${index}`) ?? "");
      const text = q.isSecret ? input : input.trim();
      const values = option ? [option] : [];
      if (text.trim()) values.push(option ? `user_note: ${text}` : text);
      return [q.id, values] as const;
    });
    return entries.every(([, values]) => values.length) ? Object.fromEntries(entries) : null;
  }

  return (
    <form className="permission-banner codex-questions"
      autoComplete="off"
      onChange={(event) => setReady(Boolean(read(event.currentTarget)))}
      onSubmit={(event) => {
        event.preventDefault();
        const answers = read(event.currentTarget);
        if (!answers) return;
        event.currentTarget.reset();
        setReady(false);
        onRespond(request.rpcId, "answer", false, answers);
      }}
    >
      <div className="permission-header">
        <MessageCircleQuestion size={16} />
        <span>Codex CLI{source && ` · ${source}`}</span>
      </div>
      <div className="codex-questions-list">
        {questions.map((q, index) => (
          <fieldset key={q.id}>
            <legend>
              {q.header && <small>{q.header}</small>}
              {q.question}
            </legend>
            {q.options?.map((option, i) => (
              <label key={i}>
                <input type="radio" name={`choice-${index}`} value={option.label} />
                <span>{option.label}{option.description && <small>{option.description}</small>}</span>
              </label>
            ))}
            {q.isOther && !!q.options?.length && (
              <label>
                <input type="radio" name={`choice-${index}`} value="None of the above" />
                <span>{t("其他")}</span>
              </label>
            )}
            <input
              className="text-input"
              name={`text-${index}`}
              aria-label={q.question}
              placeholder={t(q.options?.length ? "添加可选评论..." : "输入")}
              type={q.isSecret ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
            />
          </fieldset>
        ))}
      </div>
      <div className="permission-actions">
        <button type="submit" className="btn-primary" disabled={!ready}>{t("发送")}</button>
        <button type="button" className="btn-secondary" onClick={() => onRespond(request.rpcId, undefined, true)}>
          {t("取消")}
        </button>
      </div>
    </form>
  );
}
