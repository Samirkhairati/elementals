// Keys and actions by name (the Input Map of Game Settings › Controls, shared/inputMap.ts). The InputManager notes which
// keys are down and sends `INPUT_KEY` with the name of each key pressed. A key's name is `KeyboardEvent.key` in upper case,
// with ' ' = SPACE and the arrows UP / DOWN / LEFT / RIGHT. Scripts (`game.input.on(name)` / `held(name)`) and On Input
// name an action of the map (up, action, run, or one the author added: jump...) or, when there is no such action, a key.

import { settingsStore } from "@/core/SettingsStore";
import { actionKeysOf, actionsOfKey, keyName } from "@shared/inputMap.ts";

export { keyName };

/** The keyboard keys an action of the Input Map, or a key's own name, stands for. */
export function keysOf(name: string): string[] {
  return actionKeysOf(settingsStore.controls.actions, name) ?? [keyName(name)];
}

/** The actions of the Input Map a key presses. */
export function actionsOf(key: string): string[] {
  return actionsOfKey(settingsStore.controls.actions, key);
}

/** The keys held down now, in the order they were pressed. */
export class HeldKeys {
  private readonly down = new Map<string, { order: number; since: number }>();
  private order = 0;

  public press(name: string, now: number = performance.now()): void {
    if (!this.down.has(name)) this.down.set(name, { order: ++this.order, since: now });
  }

  public release(name: string): void {
    this.down.delete(name);
  }

  public clear(): void {
    this.down.clear();
  }

  /** The keys held, the first pressed first. */
  public names(): string[] {
    return [...this.down.keys()];
  }

  public has(name: string): boolean {
    return this.down.has(name);
  }

  /** Whether any of these keys is held. */
  public any(names: readonly string[]): boolean {
    return names.some((n) => this.down.has(n));
  }

  /** Of these keys, the one held that was pressed last. */
  public latest(names: readonly string[]): string | null {
    let best: string | null = null;
    let at = -1;
    for (const n of names) {
      const t = this.down.get(n)?.order;
      if (t !== undefined && t > at) {
        best = n;
        at = t;
      }
    }
    return best;
  }

  /** When a held key went down (the `now` of its press); null when it is up. */
  public since(name: string): number | null {
    return this.down.get(name)?.since ?? null;
  }
}

/** The game's keyboard (one per page). */
export const heldKeys = new HeldKeys();
