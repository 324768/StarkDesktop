import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/codex.css";
import "./styles/power-slider.css";
import "./styles/profile.css";
import "./styles/stark-bot.css";
import "./styles/windows.css";
import { Menu } from "lucide-react";
import { App } from "./App";
import { MiniCompanionWindow } from "./components/MiniCompanionWindow";
import { SkydiveOverlayWindow } from "./components/SkydiveOverlayWindow";

const params = new URLSearchParams(window.location.search);
const mode = params.get("mode");
const isMiniCompanion = mode === "mini-companion";
const isSkydiveOverlay = mode === "skydive-overlay";
const showWindowsMenu = !isMiniCompanion && !isSkydiveOverlay && !!window.stark?.openApplicationMenu;
document.documentElement.classList.toggle("windows-desktop", showWindowsMenu);

if (isMiniCompanion || isSkydiveOverlay) {
  document.documentElement.classList.add("mini-companion-html");
  document.body.classList.add("mini-companion-body");
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isSkydiveOverlay ? (
      <SkydiveOverlayWindow />
    ) : isMiniCompanion ? (
      <MiniCompanionWindow />
    ) : (
      <App />
    )}
    {showWindowsMenu && (
      <button
        type="button"
        className="windows-app-menu icon-btn no-drag"
        aria-haspopup="menu"
        aria-label="应用菜单"
        title="应用菜单 (F10)"
        onClick={() => void window.stark.openApplicationMenu?.()}
      >
        <Menu size={19} strokeWidth={1.8} />
      </button>
    )}
  </React.StrictMode>
);
