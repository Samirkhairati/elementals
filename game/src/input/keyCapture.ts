/**
 * Who has the keyboard instead of the game: while a window has captured the keys, it gets every key press (the key's name, the
 * Input Map's actions of that key, the DOM event) and the game, its scripts and the player's movement get none. Windows stack:
 * the one opened last has the keys until it is closed.
 */
import { actionsOf, heldKeys, keyName } from "./keys";

export type KeyCaptureHandler = (key: string, actions: readonly string[], event: KeyboardEvent) => void;

const stack: KeyCaptureHandler[] = [];

export const keyCapture = {
  /** The window that has the keys; null = the game has them. */
  get handler(): KeyCaptureHandler | null {
    return stack.at(-1) ?? null;
  },
  /** Gives `handler` the keys; the returned function gives them back. */
  push(handler: KeyCaptureHandler): () => void {
    stack.push(handler);
    return () => {
      const at = stack.lastIndexOf(handler);
      if (at >= 0) stack.splice(at, 1);
    };
  },
};

/**
 * Hands keys to the window on top while the map's scene is paused, when the InputManager hears nothing (a plugin's scene is
 * running). A key let go meanwhile is noted, so the player does not walk on afterwards. The returned function ends it.
 */
export function captureWhilePaused(target: Pick<Window, "addEventListener" | "removeEventListener"> = window): () => void {
  const down = (event: KeyboardEvent) => {
    const key = keyName(event.key);
    keyCapture.handler?.(key, actionsOf(key), event);
  };
  const up = (event: KeyboardEvent) => heldKeys.release(keyName(event.key));
  target.addEventListener("keydown", down);
  target.addEventListener("keyup", up);
  return () => {
    target.removeEventListener("keydown", down);
    target.removeEventListener("keyup", up);
  };
}
