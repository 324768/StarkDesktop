import type { EffortLevel, EffortSliderSettings } from "./settings";

export interface PersistentEvents {
  start(): void;
  paint(index: number, on: boolean, preview: boolean, text: string): void;
  commit(index: number, on: boolean, wheel: boolean): void;
  t?(key: string): string;
}

export interface PersistentController {
  sync(settings: EffortSliderSettings, index: number, on: boolean, lock?: boolean, pending?: boolean): void;
  cancel(): void;
  dispose(): void;
}

/** Mount once per level list. Call dispose on unmount or before replacing the list. */
export function mountPersistent(
  pad: HTMLElement,
  levels: readonly EffortLevel[],
  index: number,
  on: boolean,
  settings: EffortSliderSettings,
  api: PersistentEvents,
): PersistentController;
