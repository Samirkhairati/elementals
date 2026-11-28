// Keys by name for scripts (`game.input.on(key)` / `held(key)`): the InputManager notes which keys are down and sends
// `INPUT_KEY` with the name of each key pressed. A name is `KeyboardEvent.key` in upper case, with ' ' = SPACE and the
// arrows UP / DOWN / LEFT / RIGHT; scripts also use the game's own names (action, cancel, menu, run, a direction).

import { settingsStore } from "@/core/SettingsStore";

const ALIASES: Record<string, string> = {
  " ": "SPACE",
  SPACEBAR: "SPACE",
  ARROWUP: "UP",
  ARROWDOWN: "DOWN",
  ARROWLEFT: "LEFT",
  ARROWRIGHT: "RIGHT",
  RETURN: "ENTER",
  ESC: "ESCAPE",
};

/** The name of a key (`KeyboardEvent.key`, or a name a script wrote). */
export function keyName(key: string): string {
  const k = key.toUpperCase();
  return ALIASES[k] ?? k;
}

/** The keys that are the action key (the setting's and the usual ones). */
export function actionKeys(): string[] {
  return [keyName(settingsStore.controls.action), "SPACE", "ENTER", "E", "Z"];
}

export const CANCEL_KEYS = ["ESCAPE", "BACKSPACE"];

/** The keyboard keys a script's key name stands for. */
export function keysOf(name: string): string[] {
  switch (name.toLowerCase()) {
    case "action":
      return actionKeys();
    case "cancel":
      return CANCEL_KEYS;
    case "menu":
      return [keyName(settingsStore.controls.menu)];
    case "run":
      return [keyName(String(settingsStore.controls.run))];
    default:
      return [keyName(name)];
  }
}

/** The keys held down now, in the order they were pressed. */
export class HeldKeys {
  private readonly down = new Map<string, number>();
  private order = 0;

  public press(name: string): void {
    if (!this.down.has(name)) this.down.set(name, ++this.order);
  }

  public release(name: string): void {
    this.down.delete(name);
  }

  public clear(): void {
    this.down.clear();
  }

  public has(name: string): boolean {
    return this.down.has(name);
  }

  /** Of these keys, the one held that was pressed last. */
  public latest(names: readonly string[]): string | null {
    let best: string | null = null;
    let at = -1;
    for (const n of names) {
      const t = this.down.get(n);
      if (t !== undefined && t > at) {
        best = n;
        at = t;
      }
    }
    return best;
  }
}

/** The game's keyboard (one per page). */
export const heldKeys = new HeldKeys();
