import { useCallback, useMemo, useState, type SetStateAction } from "react";
import type { QuoteComment } from "./types";

interface Draft {
  text: string;
  attachments: string[];
  quotes: QuoteComment[];
}
const blank: Draft = { text:"", attachments:[], quotes:[] };
const draftKey = (project: string | null, friday: boolean) => JSON.stringify(["new", friday, project]);
const sessionKey = (session: string) => "session:" + session;
function write(map: Map<string, Draft>, key: string, draft: Draft) {
  const next = new Map(map);
  if (!draft.text && !draft.attachments.length && !draft.quotes.length) next.delete(key);
  else next.set(key, draft);
  return next;
}

// Keys are captured by handlers. An async file picker or send completing after
// a switch may update only the conversation in which the action originated.
export function useWorkspaceDraft(session: string | null, project: string | null, friday: boolean) {
  const [drafts, setDrafts] = useState(new Map<string, Draft>());
  const key = session ? sessionKey(session) : draftKey(project, friday);
  const draft = drafts.get(key) ?? blank;
  const controls = useMemo(() => {
    function field<K extends keyof Draft>(name: K) {
      return (value: SetStateAction<Draft[K]>) => setDrafts(current => {
        const item = current.get(key) ?? blank;
        const updated = typeof value === "function" ? value(item[name]) : value;
        if (updated === item[name]) return current;
        return write(current, key, { ...item, [name]: updated });
      });
    }
    return {
      setComposerText: field("text"),
      setPendingQuotes: field("quotes"),
      setPendingAttachments: field("attachments"),
      attachDraft: (id: string) => setDrafts(current => {
        const item = current.get(key);
        if (!item || key === sessionKey(id)) return current;
        const next = write(current, sessionKey(id), item);
        next.delete(key);
        return next;
      }),
    };
  }, [key]);
  const consumeDraft = useCallback((id:string, sentText:string | undefined, quotes:QuoteComment[], files:string[]) => {
    setDrafts(current => {
      const target = sessionKey(id);
      const item = current.get(target);
      if (!item) return current;
      return write(current, target, {
        text: item.text === sentText ? "" : item.text,
        quotes: item.quotes.filter(q => !quotes.includes(q)),
        attachments: item.attachments.filter(file => !files.includes(file)),
      });
    });
  }, []);
  const prepareFork = (target: string, text: string) => {
    const dest = draftKey(target || null, friday);
    if (drafts.has(dest)) return false;
    if (text) setDrafts(current => write(current, dest, { ...blank, text }));
    return true;
  };
  return { composerText:draft.text, pendingQuotes:draft.quotes, pendingAttachments:draft.attachments,
    ...controls, consumeDraft, prepareFork };
}
