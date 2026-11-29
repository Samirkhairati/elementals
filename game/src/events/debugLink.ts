// The game end of the graph debugger's link to the editor (docs/phase5-plan.md E2): snapshots go to the dev server over
// Vite's HMR socket (`elementals:debug`), the relay (vite-plugin-debug-relay.ts) passes them to the editors listening and
// sends their commands back (`elementals:debug-cmd`). Without a dev server (a built game) there is no link; the debugger
// still works from the console (`window.__game.debugger`).

import type { DebugCommand, GraphDebugger } from "./debugger";

/** What `import.meta.hot` offers that the link uses (typed here so tests can fake it). */
export interface HotChannel {
  send(event: string, data?: unknown): void;
  on(event: string, cb: (data: unknown) => void): void;
}

export const DEBUG_EVENT = "elementals:debug";
export const DEBUG_COMMAND_EVENT = "elementals:debug-cmd";

/** Links the debugger to the dev server: its snapshots go out, the editors' commands come in. Returns false without a channel. */
export function linkDebugger(dbg: GraphDebugger, hot: HotChannel | undefined): boolean {
  if (!hot) return false;
  dbg.sink = (snapshot) => hot.send(DEBUG_EVENT, snapshot);
  hot.on(DEBUG_COMMAND_EVENT, (data) => {
    const cmd = data as DebugCommand | null;
    if (cmd && typeof cmd === "object" && typeof cmd.type === "string") dbg.command(cmd);
  });
  // Asks the relay for the breakpoints an editor set before this game started.
  hot.send(DEBUG_EVENT, { type: "hello" });
  return true;
}
