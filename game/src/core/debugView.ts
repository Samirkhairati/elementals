// What the debug mode (`?debug=1` or the game menu's Debug page) shows on top of the game, switched while it runs: the key
// toggles it (InputManager), the Debug page too, and `window.__game.debug` is this object (e.g. `__game.debug.colliders = true`).

import { bootParams } from "./bootParams";

/** The key that switches the collider view while debug is on. */
export const COLLIDERS_KEY = "F2";

/** Whether the game menu has its Debug page: on the dev server, or with `?debug=1` anywhere. */
export const debugAvailable = (): boolean => import.meta.env.DEV || bootParams.debug;

export interface DebugView {
  /** Draw the colliders of everything (world/colliderView.ts): walls, bodies, feet boxes, Areas. Off by default. */
  colliders: boolean;
}

export const debugView: DebugView = { colliders: false };
