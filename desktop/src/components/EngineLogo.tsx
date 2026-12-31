import type { ChatEngine } from "../types";
import { engineNames } from "../useChatEngine";
import grok from "../assets/engines/grok.svg";
import grokWordmark from "../assets/engines/grok-wordmark.svg";
import openai from "../assets/engines/openai.svg";
import openaiWordmark from "../assets/engines/openai-wordmark.svg";
import "../styles/chat-engine.css";

const logos = {
  grok: { icon: grok, wordmark: grokWordmark },
  codex: { icon: openai, wordmark: openaiWordmark },
};

interface EngineLogoProps {
  engine: ChatEngine;
  wordmark?: boolean;
  standalone?: boolean;
}

export function EngineLogo({ engine, wordmark, standalone }: EngineLogoProps) {
  const label = standalone ? engineNames[engine] : "";
  return (
    <img
      className={wordmark ? "engine-wordmark" : "engine-icon"}
      src={wordmark ? logos[engine].wordmark : logos[engine].icon}
      alt={label}
      title={label || undefined}
      draggable={false}
    />
  );
}
