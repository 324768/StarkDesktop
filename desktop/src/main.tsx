import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/codex.css";
import "./styles/power-slider.css";
import "./styles/profile.css";
import "./styles/stark-bot.css";
import { App } from "./App";
import { MiniCompanionWindow } from "./components/MiniCompanionWindow";
import { SkydiveOverlayWindow } from "./components/SkydiveOverlayWindow";

const params = new URLSearchParams(window.location.search);
const mode = params.get("mode");
const isMiniCompanion = mode === "mini-companion";
const isSkydiveOverlay = mode === "skydive-overlay";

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
  </React.StrictMode>
);
