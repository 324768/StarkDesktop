import type { BotProfile } from "./types";
export function wantsChiefReview(text: string): boolean;
export function parseBotMentions(text: string, members: BotProfile[]): {
  targets: BotProfile[];
  all: boolean;
  cleanText: string;
  matches: Array<{ start: number; end: number; ids: string[] }>;
  error?: string;
};
