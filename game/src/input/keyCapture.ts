/**
 * Who has the keyboard instead of the game: while a handler is set, the InputManager hands it every key press (the key's
 * name, the Input Map's actions of that key, the DOM event) and the game, its scripts and the player's movement get none.
 * The game menu sets it while it is open.
 */
export type KeyCaptureHandler = (key: string, actions: readonly string[], event: KeyboardEvent) => void;

export const keyCapture: { handler: KeyCaptureHandler | null } = { handler: null };
