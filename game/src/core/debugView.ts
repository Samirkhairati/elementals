// What the debug mode (`?debug=1`) shows on top of the game, switched while it runs: the key toggles it (InputManager),
// the debug HUD says it, and `window.__game.debug` is this object (e.g. `__game.debug.colliders = true`).

/** The key that switches the collider view while debug is on. */
export const COLLIDERS_KEY = "F2";

export interface DebugView {
  /** Draw the colliders of everything (world/colliderView.ts): walls, bodies, feet boxes, Areas. Off by default. */
  colliders: boolean;
}

export const debugView: DebugView = { colliders: false };
