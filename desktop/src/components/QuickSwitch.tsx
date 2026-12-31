import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Bot, Search, Users } from "lucide-react";
import { sessionEngine } from "../useChatEngine";
import { EngineLogo } from "./EngineLogo";
import type { BotTeamState, ThreadSummary } from "../types";
import { shortcut } from "../desktopShortcuts";
import "../styles/quick-switch.css";

interface Props {
  threads: ThreadSummary[];
  team: BotTeamState;
  onClose: () => void;
  onThread: (thread: ThreadSummary) => void;
  onTarget: (target: {scope: "bot" | "group"; id: string}) => void;
}

export function QuickSwitch({ threads, team, onClose, onThread, onTarget }: Props) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const rows = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const terms = keyword.split(/\s+/);
    const candidates = [
      ...team.bots.filter(b => !b.isPrivate).map(b => ({type:"bot" as const, id:b.id, title:b.name, detail:b.role})),
      ...team.groups.map(g => ({type:"group" as const, id:g.id, title:g.name, detail:"群聊"})),
      ...threads.filter(t => !t.archived).map(t => ({
        type:"thread" as const, id:t.sessionId, title:t.title, detail:t.cwd, thread:t,
      })),
    ];
    const rank = (title: string) => title === keyword ? 0 : title.startsWith(keyword) ? 1 : title.includes(keyword) ? 2 : 3;
    return candidates.filter(row => {
      const label = (row.title + " " + row.detail).toLowerCase();
      return terms.every(term => label.includes(term));
    }).sort((a,b) => rank(a.title.toLowerCase()) - rank(b.title.toLowerCase()));
  }, [threads, team, query]);
  const selected = Math.min(index, rows.length - 1);
  const activate = (i: number) => {
    const row = rows[i];
    if (!row) return;
    onClose();
    if (row.type === "thread") onThread(row.thread);
    else onTarget({ scope:row.type, id:row.id });
  };
  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    modal.querySelector("input")?.focus();
    return () => modal.close();
  }, []);
  useLayoutEffect(() => {
    dialog.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:"nearest"});
  }, [selected,query]);
  return (
    <dialog ref={dialog} className="quick-switch" aria-label="快速切换" onCancel={onClose}
      onClick={e => { if (e.target === dialog.current) onClose(); }}>
      <div>
        <label>
          <Search size={18} />
          <input autoComplete="off" placeholder="搜索聊天、路径、成员或群聊" value={query}
            role="combobox" aria-label="快速切换" aria-controls="quick-options" aria-expanded
            aria-activedescendant={selected >= 0 ? "quick-row-" + selected : undefined}
            onChange={e => { setQuery(e.target.value); setIndex(0); }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter") {
                e.preventDefault();
                activate(selected);
              } else if (rows.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                e.preventDefault();
                setIndex((selected + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length);
              }
            }} />
          <button type="button" onClick={onClose} aria-label="关闭快速切换">Esc</button>
        </label>
        <div id="quick-options" role="listbox" aria-label="可切换的对话">
          {!rows.length && <p>没有找到匹配的对话</p>}
          {rows.map((row,i) => {
            const Icon = row.type === "bot" ? Bot : Users;
            return (
              <button type="button" tabIndex={-1} key={row.type + row.id} role="option" id={"quick-row-" + i}
                aria-selected={i === selected} onClick={() => activate(i)}>
                {row.type === "thread" ? <EngineLogo engine={sessionEngine(row.id)} standalone /> : <Icon size={16} />}
                <span>{row.title}</span>
                <small>{row.detail}</small>
              </button>
            );
          })}
        </div>
        <footer><ArrowUp size={13} /><ArrowDown size={13} />选择　Enter 打开 <span>{shortcut("⌘K")}</span></footer>
      </div>
    </dialog>
  );
}
