import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { Check, CornerDownLeft, X } from "lucide-react";
import type { ChatMessage } from "../types";
import { useI18n } from "../i18n";
import { UserEditInfo } from "./UserEditInfo";
import { UserMessageActions } from "./UserMessageActions";
import "./UserMessageBody.css";

interface Props {
  message: ChatMessage;
  isRunning: boolean;
  laterTurns: number;
  highlighted?: boolean;
  onRevise?: (message: ChatMessage, editedText?: string) => Promise<void>;
}

interface UndoDialogProps {
  laterTurns: number;
  busy: boolean;
  disabled: boolean;
  error?: string;
  onDismiss: () => void;
  onConfirm: () => void;
}

function UndoDialog({ laterTurns, busy, disabled, error, onDismiss, onConfirm }: UndoDialogProps) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const title = useId();
  const description = useId();

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    confirmButton.current?.focus({ preventScroll: true });
    return () => el.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="user-undo-dialog"
      aria-labelledby={title}
      aria-describedby={description}
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onDismiss(); }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229 || event.repeat)) event.preventDefault();
      }}
    >
      <div className="user-undo-panel">
        <header>
          <h2 id={title}>{t("确认撤销")}</h2>
          <button type="button" className="user-undo-close" aria-label={t("关闭弹窗")} disabled={busy} onClick={onDismiss}>
            <X size={14} strokeWidth={1.7} />
          </button>
        </header>
        <div id={description} className="user-undo-notice">
          {laterTurns > 0 && <div>{t("将撤回这条消息及其回复，并移除后续 {count} 轮对话。", { count: laterTurns })}</div>}
          {t("此撤销操作不会进行任何代码更改。")}
        </div>
        {/* Conversation-only rewind keeps files. This is a status, not a file restore switch. */}
        <div className="user-undo-files">
          <Check size={16} strokeWidth={3} aria-hidden="true" />
          {t("保留文件更改")}
        </div>
        {error && <div role="alert">{error}</div>}
        <footer>
          <button type="button" className="btn-secondary" disabled={busy} onClick={onDismiss}>{t("取消")}</button>
          <button type="button" className="btn-primary" disabled={disabled} ref={confirmButton} onClick={onConfirm}>
            {busy ? t("处理中…") : t("确认")}
            <CornerDownLeft size={13} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </footer>
      </div>
    </dialog>
  );
}

export function UserMessageBody({ message, isRunning, laterTurns, highlighted, onRevise }: Props) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"undo" | "edit" | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const editing = mode === "edit";
  const disabledReason = isRunning && !busy ? t("请等待本轮回复结束，或先停止生成。") : undefined;

  useLayoutEffect(() => {
    if (!editing || !field.current) return;
    const input = field.current;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }, [editing]);

  useLayoutEffect(() => {
    const input = field.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  }, [draft, editing]);

  const dismiss = () => {
    if (busy) return;
    setMode(null);
    setError("");
    setDraft("");
  };
  const canSubmit = !busy && !isRunning && (!editing || (!!draft.trim() && draft.trim() !== message.text.trim()));
  const confirm = async () => {
    if (!onRevise || !canSubmit) return;
    setBusy(true);
    setError("");
    try {
      await onRevise(message, editing ? draft.trim() : undefined);
      setMode(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("无法撤回这条消息，请重新打开对话后重试。"));
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <>
        {message.text && (
          <div className={`msg-user-bubble${highlighted ? " msg-jump-highlight" : ""}`}>{message.text}</div>
        )}
        <UserMessageActions
          message={message}
          onUndo={onRevise && (() => setMode("undo"))}
          onEdit={onRevise && (() => { setDraft(message.text); setMode("edit"); })}
          disabledReason={disabledReason}
        />
        {mode === "undo" && (
          <UndoDialog
            laterTurns={laterTurns}
            busy={busy}
            disabled={!canSubmit}
            error={error || disabledReason}
            onDismiss={dismiss}
            onConfirm={confirm}
          />
        )}
      </>
    );
  }

  return (
    <div
      className="user-revision"
      role="group"
      aria-label={t("编辑消息")}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape") {
          event.stopPropagation();
          dismiss();
        } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void confirm();
        }
      }}
    >
      <textarea
        ref={field}
        aria-label={t("编辑消息")}
        value={draft}
        rows={2}
        readOnly={busy}
        onChange={(event) => setDraft(event.target.value)}
      />
      {(error || disabledReason) && <div role="alert">{error || disabledReason}</div>}
      <div className="user-revision-footer">
        <div className="user-revision-notice">{t("发送后将替换原回复，并移除此对话中的后续消息。")}</div>
        <div className="user-revision-buttons">
          <UserEditInfo
            label={t("编辑说明")}
            text={t("S.T.A.R.K. 会从这条消息继续，仍使用当前工作区。文件更改和已执行命令的结果都会保留。")}
          />
          <button type="button" className="btn-secondary" disabled={busy} onClick={dismiss}>{t("取消")}</button>
          <button type="button" className="btn-primary" disabled={!canSubmit} onClick={confirm}>
            {busy ? t("处理中…") : t("发送")}
          </button>
        </div>
      </div>
    </div>
  );
}
