import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { Users } from "lucide-react";
import type { BotProfile } from "../types";
import type { BotPromptAction } from "../botSuggestions";
import { parseBotMentions } from "../botMentions.mjs";
import { desktopModifier } from "../desktopShortcuts";
import { BotAvatar } from "./BotCharacter";

interface Props {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  placeholder: string;
  members: BotProfile[];
  suggestion: string;
  alternatives: BotPromptAction[];
  onChange: (text: string) => void;
  onSend: () => void;
  onCancelEdit?: () => void;
  onRecall?: () => void;
}

// Keep the caret and composition state local to the selected conversation.
export function BotComposerInput({
  inputRef, value, placeholder, members, suggestion, alternatives, onChange, onSend, onCancelEdit, onRecall,
}: Props) {
  const listId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const [composing, setComposing] = useState(false);
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const before = caret === null ? "" : value.slice(0, caret);
  const start = Math.max(before.lastIndexOf("@"), before.lastIndexOf("＠"));
  const query = start < 0 ? "" : before.slice(start + 1).toLowerCase();
  // Use a known alias to check the unfinished token's position against the
  // same code block and email rules the dispatcher uses.
  const canMention = !composing && !dismissed && members.length && start >= 0 && !/[\r\n]/.test(query) &&
    parseBotMentions(before.slice(0, start) + "@所有人", members).matches.some((m) => m.start === start);
  const options = canMention ? [
    ...members.filter((m) => m.name.toLowerCase().includes(query)).map((member) => ({ name: member.name, member })),
    ...(["所有人", "全体", "all", "everyone"].some((word) => word.startsWith(query))
      ? [{ name: "所有人", member: null }] : []),
  ] : [];
  const selected = Math.min(highlight, options.length - 1);
  const showSuggestion = !composing && options.length === 0 && !!suggestion && suggestion !== value;

  useLayoutEffect(() => {
    menu.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected, query]);

  // Programmatic insertion from the @ toolbar button moves the native
  // selection even when the textarea already has focus.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const onSelect = () => {
      if (input === document.activeElement) setCaret(input.selectionStart === input.selectionEnd ? input.selectionStart : null);
    };
    input.addEventListener("select", onSelect);
    return () => input.removeEventListener("select", onSelect);
  }, [inputRef]);

  const track = (input: HTMLTextAreaElement, changed = false) => {
    const next = input.selectionStart === input.selectionEnd ? input.selectionStart : null;
    if (changed || next !== caret) {
      setHighlight(0);
      setDismissed(false);
    }
    setCaret(next);
  };

  // Restore the caret in the same React commit. A delayed animation frame
  // can override a selection the user has already made for the next edit.
  const pendingSelection = useRef<number | null>(null);
  useLayoutEffect(() => {
    const position = pendingSelection.current;
    if (position === null) return;
    pendingSelection.current = null;
    const input = inputRef.current;
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(position, position);
  });

  const fill = (text: string, cursor = text.length) => {
    pendingSelection.current = cursor;
    onChange(text);
    setCaret(null);
  };

  const pick = (name: string) => {
    if (caret === null) return;
    const existing = parseBotMentions(value, members).matches.find((m) => m.start === start);
    const end = Math.max(caret, existing?.end ?? 0);
    const head = value.slice(0, start) + "@" + name + " ";
    fill(head + value.slice(end).replace(/^[ \t]/, ""), head.length);
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (composing || e.nativeEvent.isComposing || e.keyCode === 229 || e.shiftKey || e.altKey) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key === "ArrowUp" && onRecall && desktopModifier(e.nativeEvent)) {
        e.preventDefault();
        e.stopPropagation();
        onRecall();
      }
      return;
    }
    if (options.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setHighlight((selected + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    } else if (options.length && (e.key === "Enter" || e.key === "Tab")) {
      e.preventDefault();
      pick(options[selected].name);
    } else if (e.key === "Escape" && (options.length || onCancelEdit)) {
      e.preventDefault();
      e.stopPropagation();
      if (options.length) setDismissed(true);
      else onCancelEdit?.();
    } else if (e.key === "Tab" && showSuggestion && e.currentTarget.selectionStart === value.length) {
      e.preventDefault();
      fill(suggestion);
    } else if (e.key === "Enter") {
      e.preventDefault();
      onSend();
    }
  };

  return (
    <>
      {options.length > 0 && (
        <div ref={menu} id={listId} className="sbot-mention-menu popover-menu above" role="listbox" aria-label="点名成员">
          {options.map(({ name, member }, i) => (
            <button
              type="button" role="option" key={member?.id ?? "everyone"} id={listId + "-" + i}
              aria-selected={i === selected} tabIndex={-1} className="menu-item"
              onMouseDown={(e) => e.preventDefault()} onClick={() => pick(name)}
            >
              {member
                ? <BotAvatar character={member.character} color={member.color} size={21} />
                : <Users size={18} />}
              <span>@{name}</span>
              {member && <small>{member.role}</small>}
            </button>
          ))}
        </div>
      )}
      <textarea
        ref={inputRef} className="sbot-composer-textarea" aria-label="输入消息"
        aria-autocomplete="list" aria-controls={options.length ? listId : undefined}
        aria-activedescendant={options.length ? listId + "-" + selected : undefined}
        placeholder={placeholder} value={value}
        onChange={(e) => { onChange(e.currentTarget.value); track(e.currentTarget, true); }}
        onSelect={(e) => track(e.currentTarget)}
        onClick={(e) => track(e.currentTarget, true)}
        onFocus={(e) => track(e.currentTarget, true)}
        onBlur={() => setCaret(null)}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={(e) => { setComposing(false); track(e.currentTarget); }}
        onKeyDown={handleKey}
      />
      {showSuggestion && (
        <div className="sbot-suggestions">
          <button type="button" className="sbot-suggestion" aria-keyshortcuts="Tab" title={suggestion}
            onClick={() => fill(suggestion)}>
            <span>猜我想问</span>
            <span>{suggestion}</span>
            <kbd>Tab</kbd>
          </button>
          {!!alternatives.length && (
            <div className="sbot-quick-prompts">
              {alternatives.map((option) => (
                <button key={option.label} type="button" className="sbot-chip-btn" title={option.text}
                  onClick={() => fill(option.text)}>
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
