// The relay between the game and the editors (docs/phase5-plan.md E2), without the server around it (vite-plugin-debug-relay.ts
// wires it to the dev server): snapshots from the game go to every editor listening, the last one is kept for an editor that
// connects later; editors' commands go to the game, and their breakpoints are kept for a game that starts (or reloads) later.
// Pure, so it is tested here.

export interface DebugRelay {
  /** A message from the game (a snapshot, or `hello` when it starts). */
  fromGame(data: unknown): void;
  /** A command from an editor (JSON already parsed); false when it is not one. */
  fromEditor(cmd: unknown): boolean;
  /** An editor starts listening: it gets the last snapshot at once. Returns how to stop. */
  listen(write: (data: unknown) => void): () => void;
  readonly listeners: number;
}

const COMMANDS = ["breakpoints", "continue", "step", "hello"];

export function createDebugRelay(toGame: (cmd: unknown) => void): DebugRelay {
  const editors = new Set<(data: unknown) => void>();
  let last: unknown = null;
  let breakpoints: string[] = [];
  const broadcast = (data: unknown) => {
    for (const write of editors) write(data);
  };
  return {
    fromGame(data) {
      if (data && typeof data === "object" && (data as { type?: unknown }).type === "hello") {
        toGame({ type: "breakpoints", ids: breakpoints });
        broadcast({ type: "hello" });
        return;
      }
      last = data;
      broadcast(data);
    },
    fromEditor(cmd) {
      if (!cmd || typeof cmd !== "object" || !COMMANDS.includes((cmd as { type?: string }).type ?? "")) return false;
      const c = cmd as { type: string; ids?: unknown };
      if (c.type === "breakpoints") {
        breakpoints = Array.isArray(c.ids) ? c.ids.filter((x): x is string => typeof x === "string") : [];
        toGame({ type: "breakpoints", ids: breakpoints });
      } else toGame({ type: c.type });
      return true;
    },
    listen(write) {
      editors.add(write);
      if (last !== null) write(last);
      return () => editors.delete(write);
    },
    get listeners() {
      return editors.size;
    },
  };
}
