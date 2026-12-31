import React from "react";
import ReactDOM from "react-dom/client";
import "../styles/codex.css";
import "../styles/power-slider.css";
import "./mobile.css";
import { MobileApp } from "./MobileApp";

// Lightweight web shim so shared Desktop components (MessageStream, CodexMarkdown, etc.)
// work 100% natively in iOS Safari / Android Chrome without Electron IPC.
if (typeof window !== "undefined" && !(window as any).stark) {
  const fallbackCopy = (text: string) => {
    const previous = document.activeElement;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.pointerEvents = "none";
    document.body.appendChild(ta);
    try {
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      ta.remove();
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    }
  };

  (window as any).stark = {
    copyText: async (text: string) => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(String(text || ""));
          return { ok: true };
        }
      } catch {
        // fall through to execCommand fallback (e.g. HTTP LAN on iOS Safari)
      }
      return { ok: fallbackCopy(String(text || "")) };
    },
  };
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MobileApp />
  </React.StrictMode>
);
