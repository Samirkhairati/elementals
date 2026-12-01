// The graph debugger (docs/phase5-plan.md E1): every event run tells it which node it is on (EventInterpreter through
// `ctx.debug`); a breakpoint (a node id) holds the run before that node until Continue or Step. What the editor shows comes
// from snapshots (`DebugSnapshot`) sent to a sink at most every `intervalMs` (and at once when a run stops at a breakpoint):
// the runs and the nodes they are on, the nodes entered since the last snapshot (so a node that runs in no time still
// flashes), the run held at a breakpoint and the breakpoints. The game sends them over the dev server's socket
// (debugLink.ts); tests read them directly. No Phaser in here.

import type { DebugRun, RunDebugger, RunOwner } from "./types";

export interface DebugRunInfo {
  run: number;
  owner?: RunOwner;
  /** The common event the run is in right now (null: its own graph). */
  common: string | null;
  nodes: string[];
}

export interface DebugSnapshot {
  type: "state";
  runs: DebugRunInfo[];
  /** Nodes entered since the previous snapshot, in order, each once. */
  recent: string[];
  /** The run held at a breakpoint (the first when several are). */
  paused: { run: number; node: string; owner?: RunOwner; common: string | null } | null;
  breakpoints: string[];
}

/** What the editor can tell the game. */
export type DebugCommand = { type: "breakpoints"; ids: string[] } | { type: "continue" } | { type: "step" } | { type: "hello" };

interface Held {
  run: DebugRun;
  node: string;
  common: string | null;
  resume: () => void;
}

export interface GraphDebuggerOptions {
  /** Where snapshots go. */
  sink?: (snapshot: DebugSnapshot) => void;
  /** Least time between snapshots, ms (default 100). */
  intervalMs?: number;
  /** Clock (ms); default `performance.now`. */
  now?: () => number;
  /** Schedules a late snapshot; default `setTimeout`. */
  later?: (fn: () => void, ms: number) => void;
}

export class GraphDebugger implements RunDebugger {
  public sink: ((snapshot: DebugSnapshot) => void) | null;
  private breakpointIds = new Set<string>();
  private readonly runs = new Map<number, { run: DebugRun; common: string | null }>();
  private recent = new Set<string>();
  private held: Held[] = [];
  /** Runs that stop again at their next node (Step). */
  private readonly stepping = new Set<number>();
  private lastSent = -Infinity;
  private scheduled = false;
  private dirty = false;
  private readonly intervalMs: number;
  private readonly now: () => number;
  private readonly later: (fn: () => void, ms: number) => void;

  constructor(options: GraphDebuggerOptions = {}) {
    this.sink = options.sink ?? null;
    this.intervalMs = options.intervalMs ?? 100;
    this.now = options.now ?? (() => performance.now());
    this.later = options.later ?? ((fn, ms) => void setTimeout(fn, ms));
  }

  // ── what the editor says ──────────────────────────────────────────────────────────────────────

  public get breakpoints(): readonly string[] {
    return [...this.breakpointIds];
  }

  public setBreakpoints(ids: Iterable<string>): void {
    this.breakpointIds = new Set([...ids].filter((id) => typeof id === "string" && id !== ""));
    this.touch(true);
  }

  public toggleBreakpoint(id: string): boolean {
    if (this.breakpointIds.has(id)) this.breakpointIds.delete(id);
    else this.breakpointIds.add(id);
    this.touch(true);
    return this.breakpointIds.has(id);
  }

  /** Lets the held run go on (until the next breakpoint). */
  public continue(): boolean {
    const h = this.held.shift();
    if (!h) return false;
    this.stepping.delete(h.run.id);
    h.resume();
    this.touch(true);
    return true;
  }

  /** Lets the held run do one node and stop again at the next. */
  public step(): boolean {
    const h = this.held.shift();
    if (!h) return false;
    this.stepping.add(h.run.id);
    h.resume();
    this.touch(true);
    return true;
  }

  public command(cmd: DebugCommand): void {
    if (cmd.type === "breakpoints") this.setBreakpoints(cmd.ids);
    else if (cmd.type === "continue") this.continue();
    else if (cmd.type === "step") this.step();
    else this.touch(true);
  }

  public get pausedAt(): { run: number; node: string } | null {
    const h = this.held[0];
    return h ? { run: h.run.id, node: h.node } : null;
  }

  // ── what the runs say (RunDebugger) ───────────────────────────────────────────────────────────

  public begin(run: DebugRun): void {
    this.runs.set(run.id, { run, common: null });
    this.touch();
  }

  public enter(run: DebugRun, nodeId: string, common: string | null): Promise<void> | void {
    const r = this.runs.get(run.id);
    if (r) r.common = common;
    this.recent.add(nodeId);
    const stop = this.breakpointIds.has(nodeId) || this.stepping.has(run.id);
    if (!stop) return this.touch();
    this.stepping.delete(run.id);
    return new Promise<void>((resolve) => {
      this.held.push({ run, node: nodeId, common, resume: resolve });
      this.touch(true);
    });
  }

  public leave(): void {
    this.touch();
  }

  public end(run: DebugRun): void {
    this.runs.delete(run.id);
    this.stepping.delete(run.id);
    // A run cancelled while held (the map was left) is no longer held.
    this.held = this.held.filter((h) => h.run.id !== run.id);
    this.touch();
  }

  // ── snapshots ─────────────────────────────────────────────────────────────────────────────────

  public snapshot(): DebugSnapshot {
    const h = this.held[0];
    return {
      type: "state",
      runs: [...this.runs.values()].map(({ run, common }) => ({ run: run.id, ...(run.owner ? { owner: run.owner } : {}), common, nodes: [...run.activeNodeIds] })),
      recent: [...this.recent],
      paused: h ? { run: h.run.id, node: h.node, ...(h.run.owner ? { owner: h.run.owner } : {}), common: h.common } : null,
      breakpoints: [...this.breakpointIds],
    };
  }

  /** Sends a snapshot now (and starts a new `recent` list). */
  public flush(): void {
    this.scheduled = false;
    this.dirty = false;
    this.lastSent = this.now();
    const snap = this.snapshot();
    this.recent.clear();
    this.sink?.(snap);
  }

  private touch(now = false): void {
    if (!this.sink) {
      // Nobody listens: keep `recent` from growing.
      if (this.recent.size > 256) this.recent.clear();
      return;
    }
    this.dirty = true;
    if (now) return this.flush();
    const wait = this.lastSent + this.intervalMs - this.now();
    if (wait <= 0) return this.flush();
    if (this.scheduled) return;
    this.scheduled = true;
    this.later(() => {
      if (this.scheduled && this.dirty) this.flush();
      this.scheduled = false;
    }, wait);
  }
}
