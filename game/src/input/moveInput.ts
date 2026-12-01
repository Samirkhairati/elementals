// The player's movement from the held keys and the Input Map: the direction is the action of up / down / left / right whose key
// was pressed last, the vector adds up every held direction (free movement), run is held while any key of run is.
// Pure (no Phaser): the InputManager calls it every frame, scripts read `direction` from it too.

import type { InputAction } from "@shared/inputMap.ts";
import { Direction } from "@/utils/Direction";
import type { InputSnapshot } from "./InputSnapshot";
import type { HeldKeys } from "./keys";

const DIRECTIONS: [string, Direction][] = [
  ["up", Direction.UP],
  ["down", Direction.DOWN],
  ["left", Direction.LEFT],
  ["right", Direction.RIGHT],
];

const keysOfAction = (map: readonly InputAction[], name: string): string[] => map.find((a) => a.name === name)?.keys ?? [];

/** The direction action held that was pressed last, with the key that holds it; null when none is. */
export function heldDirection(held: HeldKeys, map: readonly InputAction[]): { direction: Direction; key: string } | null {
  // A key bound to two directions counts for the first of them.
  const owner = new Map<string, Direction>();
  for (const [name, direction] of DIRECTIONS) for (const k of keysOfAction(map, name)) if (!owner.has(k)) owner.set(k, direction);
  const key = held.latest([...owner.keys()]);
  return key === null ? null : { direction: owner.get(key)!, key };
}

export function readMoveInput(held: HeldKeys, map: readonly InputAction[], now: number): InputSnapshot {
  const on = (name: string) => held.any(keysOfAction(map, name));
  const latest = heldDirection(held, map);
  const since = latest ? held.since(latest.key) : null;
  return {
    direction: latest ? latest.direction : null,
    vector: { x: (on("right") ? 1 : 0) - (on("left") ? 1 : 0), y: (on("down") ? 1 : 0) - (on("up") ? 1 : 0) },
    isRunning: on("run"),
    holdDuration: since === null ? 0 : Math.max(0, now - since),
  };
}
