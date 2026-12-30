import { useEffect, useState } from "react";

type Syntax = typeof import("./syntax");
let loaded: Syntax | undefined;
let pending: Promise<Syntax> | undefined;

/** Ordinary prose and non-code tabs never need the syntax grammars. */
export function useSyntax(enabled: boolean) {
  const [syntax, setSyntax] = useState(loaded);
  useEffect(() => {
    if (!enabled || syntax) return;
    let active = true;
    pending ??= import("./syntax");
    pending.then(mod => {
      loaded = mod;
      if (active) setSyntax(mod);
    }).catch(() => { pending = undefined; }); // Leave readable plain text on failure.
    return () => { active = false; };
  }, [enabled, syntax]);
  return syntax;
}
