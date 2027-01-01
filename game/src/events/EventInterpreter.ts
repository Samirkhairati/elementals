import {
  COMMAND_CATALOG,
  GRAPH_END,
  GRAPH_JUNCTION,
  COMMON_EVENT_NODE,
  GRAPH_START,
  MAX_REPEAT,
  TILE_SIZE,
  coerceVarValue,
  evaluateDataNode,
  isEntryNode,
  MAX_COMMON_DEPTH,
  NEXT_PORT,
  normalizeVarRef,
  outputPinsOfNode,
  readSignalData,
  resolveParamSources,
  valueForParam,
  varRefLabel,
  type CommandTarget,
  type DataEnv,
  type EventGraph,
  type FunctionParam,
  type GraphNode,
  type ParamSourceReader,
} from "@shared/engine/index.ts";
import { CancelledError, type CommandRuntime, type DebugRun, type EventContext, type NodeResult } from "./types";
import { COMMAND_HANDLERS } from "./commands";

export type RunResult = "completed" | "cancelled" | "error";

/** After this many nodes without a real frame boundary the interpreter yields one frame. */
export const YIELD_EVERY_COMMANDS = 2000;

/**
 * Runs one event graph (see docs/event-graph-spec.md): a single cursor walks from an entry node (the event node that
 * fired, or a common event's `start`) along the wires; a node's handler decides which output port to follow, a port
 * with no wire ends the run.
 *
 *  - async: commands that wait (text, choices, wait, routes, fades) just `await`; time and input come
 *    from the injected services, so the interpreter itself has no Phaser or timer dependency;
 *  - structural nodes (`start`, `junction`, `end`) and event nodes are handled here, everything else by its command handler;
 *  - `callCommonEvent` runs the common graph (`ctx.getCommonEvent`) recursively with the same context; its
 *    `end` returns to the caller, nesting deeper than MAX_COMMON_DEPTH stops the run with an error;
 *  - cancellable: `cancel()` aborts the signal handed to every service, rejects every pending wait and
 *    stops before the next node. `run()` never rejects; it resolves with how the run ended;
 *  - robust: a handler that throws is logged and the run follows `next`, planned/unknown commands warn
 *    once and are skipped, and long streaks of nodes yield a frame so a cycle that never waits (which
 *    validation rejects) cannot freeze the page;
 *  - observable: `currentNodeId` is the node being run (null before the start and after the end), `activeNodeIds` every node
 *    it is on (several while a Parallel runs); `ctx.debug` is told each node and may hold the run at a breakpoint;
 *  - data (docs/phase5-plan.md): params wired to another node (`{ $pin }`) take that node's output when the command runs: a
 *    data node is worked out then (dataNodes.ts), a flow node gives what it set with `rt.output` the last time it ran, a common
 *    event's `start` its arguments; For Each / Repeat / Sequence / Parallel run their outputs as sub-runs (to where the wires end).
 */
/** One graph being walked: the event's own, or a common event while it is called (a function, with its arguments). */
interface Frame {
  graph: EventGraph;
  nodes: Map<string, GraphNode>;
  /** What each flow node gave the last time it ran (`rt.output`), by node id. */
  outputs: Map<string, Record<string, unknown>>;
  /** A function's arguments by parameter name, and its parameters (the pins of its `start`). */
  args: Record<string, unknown>;
  params: readonly FunctionParam[];
  depth: number;
  /** The common event this frame runs (null: the event's own graph). */
  common: string | null;
  /** Set by a Return node. */
  returned?: { value: unknown };
}

/** One cursor walking a chain of wires (a run has one, plus one per Parallel branch and loop body). */
interface Thread {
  node: string | null;
}

/** How deep wired data nodes may read each other (a guard against cycles that validation reports). */
const MAX_DATA_DEPTH = 32;

let nextRunId = 1;

export class EventInterpreter implements DebugRun {
  private readonly controller = new AbortController();
  private sinceYield = 0;
  private startedAt: Promise<RunResult> | null = null;
  private result: RunResult | null = null;
  private current: string | null = null;
  private readonly threads = new Set<Thread>();

  private readonly rt: CommandRuntime;
  public readonly graph: EventGraph;
  public readonly ctx: EventContext;
  /** The entry node the run starts from (absent: the graph's `start` node). */
  public readonly entryId: string | undefined;
  public readonly id = nextRunId++;

  constructor(graph: EventGraph, ctx: EventContext, entryId?: string) {
    this.graph = graph;
    this.ctx = ctx;
    this.entryId = entryId;
    this.rt = {
      ctx,
      signal: this.controller.signal,
      guard: (promise) => this.guard(promise),
    };
  }

  public get owner() {
    return this.ctx.owner;
  }

  public get signal(): AbortSignal {
    return this.controller.signal;
  }

  public get finished(): boolean {
    return this.result !== null;
  }

  public get outcome(): RunResult | null {
    return this.result;
  }

  /** Id of the node being run right now (the one entered last), null before the run starts and after it ends. */
  public get currentNodeId(): string | null {
    return this.current;
  }

  /** Every node the run is on now: one, or several while a Parallel's branches run. */
  public get activeNodeIds(): string[] {
    const out: string[] = [];
    for (const t of this.threads) if (t.node !== null && !out.includes(t.node)) out.push(t.node);
    return out;
  }

  /** Starts the run (once; later calls return the same promise). */
  public run(): Promise<RunResult> {
    if (!this.startedAt) this.startedAt = this.execute();
    return this.startedAt;
  }

  public cancel(): void {
    if (!this.controller.signal.aborted) this.controller.abort();
  }

  private async execute(): Promise<RunResult> {
    this.ctx.debug?.begin(this);
    try {
      await this.walk(this.frame(this.graph, 0, null, {}, []), this.entryId);
      this.result = "completed";
    } catch (err) {
      if (err instanceof CancelledError || this.controller.signal.aborted) this.result = "cancelled";
      else {
        this.ctx.warn(`[Event] event stopped by an error: ${err instanceof Error ? err.message : String(err)}`);
        this.result = "error";
      }
    }
    this.current = null;
    this.threads.clear();
    this.ctx.debug?.end(this);
    return this.result;
  }

  private frame(graph: EventGraph, depth: number, common: string | null, args: Record<string, unknown>, params: readonly FunctionParam[]): Frame {
    return { graph, nodes: new Map(graph.nodes.map((n) => [n.id, n])), outputs: new Map(), args, params, depth, common };
  }

  private guard<T>(promise: Promise<T>): Promise<T> {
    const signal = this.controller.signal;
    if (signal.aborted) {
      promise.catch(() => {});
      return Promise.reject(new CancelledError());
    }
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => reject(new CancelledError());
      signal.addEventListener("abort", onAbort, { once: true });
      promise.then(
        (v) => {
          signal.removeEventListener("abort", onAbort);
          resolve(v);
        },
        (e) => {
          signal.removeEventListener("abort", onAbort);
          reject(e);
        },
      );
    });
  }

  private async walk(frame: Frame, entryId?: string): Promise<void> {
    const graph = frame.graph;
    // No entry named: the `start` node (a common event), else the graph's first event node.
    const start = entryId !== undefined ? graph.nodes.find((n) => n.id === entryId) : (graph.nodes.find((n) => n.type === GRAPH_START) ?? graph.nodes.find(isEntryNode));
    if (!start) {
      this.ctx.warnOnce(`graph:no-entry:${entryId ?? "start"}`, `[Event] graph has no ${entryId !== undefined ? `entry node "${entryId}"` : "start node"}; nothing to run`);
      return;
    }
    await this.chain(frame, start.out[NEXT_PORT]);
  }

  /** Walks from `cursor` until a port has no wire (undefined) or an End / Return ("end"). */
  private async chain(frame: Frame, cursor: string | undefined): Promise<"end" | undefined> {
    const thread: Thread = { node: null };
    this.threads.add(thread);
    try {
      while (cursor !== undefined) {
        if (this.controller.signal.aborted) throw new CancelledError();

        const node = frame.nodes.get(cursor);
        if (!node) {
          this.ctx.warnOnce(`graph:missing:${cursor}`, `[Event] wire leads to missing node "${cursor}"; run ended`);
          return undefined;
        }
        this.current = node.id;
        thread.node = node.id;
        await this.tick();
        const held = this.ctx.debug?.enter(this, node.id, frame.common);
        if (held) await this.guard(held);

        const result = await this.step(frame, node);
        this.ctx.debug?.leave(this, node.id);
        if (result === "end") return "end";
        cursor = node.out[result ? result.port : NEXT_PORT];
      }
      return undefined;
    } finally {
      this.threads.delete(thread);
    }
  }

  private async step(frame: Frame, node: GraphNode): Promise<NodeResult> {
    switch (node.type) {
      case COMMON_EVENT_NODE:
        return this.callCommon(node, frame);
      case "forEach":
      case "repeat":
        return this.loop(node, frame);
      case "sequence": {
        const count = Math.max(2, Math.min(6, Math.trunc(Number(node.params.count) || 2)));
        for (let i = 1; i <= count; i++) if ((await this.chain(frame, node.out[`then${i}`])) === "end") return "end";
        // Every output ran to its end: nothing to follow.
        return { port: "" };
      }
      case "parallel": {
        const count = Math.max(2, Math.min(4, Math.trunc(Number(node.params.count) || 2)));
        await Promise.all(Array.from({ length: count }, (_, i) => this.chain(frame, node.out[`branch${i + 1}`])));
        return { port: "done" };
      }
      case "returnValue": {
        const params = this.withSources(node, frame).params;
        frame.returned = { value: params.value };
        return "end";
      }
      default:
        return this.runNode(node, frame);
    }
  }

  /** For Each / Repeat: Body once per item (to where its wires end), the item and index on the node's pins, then Done. */
  private async loop(node: GraphNode, frame: Frame): Promise<NodeResult> {
    const p = this.withSources(node, frame).params;
    let items: unknown[];
    if (node.type === "repeat") {
      const n = Math.max(0, Math.min(MAX_REPEAT, Math.trunc(typeof p.count === "number" && Number.isFinite(p.count) ? p.count : 0)));
      items = Array.from({ length: n }, (_, i) => i);
    } else if (p.over === "list") {
      items = Array.isArray(p.list) ? [...p.list] : p.list === undefined || p.list === "" ? [] : [p.list];
    } else {
      const group = typeof p.group === "string" ? p.group.trim() : "";
      const ops = this.ctx.ops;
      items = group && ops.inGroup && ops.editorIdOf ? ops.inGroup(group).map((e) => ops.editorIdOf!(e)).filter(Boolean) : [];
      if (group && !ops.inGroup) this.ctx.warnOnce("forEach:no-groups", "[Event] For Each: groups cannot be listed here");
    }
    for (let i = 0; i < items.length; i++) {
      frame.outputs.set(node.id, node.type === "repeat" ? { index: i } : { item: items[i], index: i });
      if ((await this.chain(frame, node.out.body)) === "end") return "end";
      await this.tick();
    }
    return { port: "done" };
  }

  private async callCommon(node: GraphNode, frame: Frame): Promise<NodeResult> {
    const params = this.withSources(node, frame).params;
    const id = typeof params.id === "string" ? params.id : "";
    const common = id ? this.ctx.getCommonEvent?.(id) : undefined;
    if (!common) {
      this.ctx.warnOnce(`common:missing:${id}`, `[Event] common event "${id}" does not exist; skipped`);
      return;
    }
    if (frame.depth + 1 > MAX_COMMON_DEPTH) throw new Error(`common events are nested more than ${MAX_COMMON_DEPTH} deep (at "${id}")`);
    const given = params.args !== null && typeof params.args === "object" && !Array.isArray(params.args) ? (params.args as Record<string, unknown>) : {};
    const declared = common.params ?? [];
    const args: Record<string, unknown> = {};
    for (const d of declared) {
      let raw = given[d.name];
      // A Node parameter given as a target (this event, the player, Other) gets that node's editor id.
      if (d.type === "node" && (raw === "self" || raw === "player" || raw === "other")) {
        const entity = this.ctx.ops.resolve(raw, this.ctx.entity, this.ctx.other);
        raw = entity === undefined ? undefined : this.ctx.ops.editorIdOf?.(entity);
      }
      const v = valueForParam(d.type, raw);
      if (v !== undefined) args[d.name] = v;
    }
    const inner = this.frame(common.graph, frame.depth + 1, id, args, declared);
    await this.walk(inner);
    const value = inner.returned?.value;
    frame.outputs.set(node.id, { result: value });
    const ref = normalizeVarRef(params.result);
    if (ref && value !== undefined) {
      if (!this.ctx.flags.setVar(ref, this.ctx.getMapId(), this.ctx.entityId, coerceVarValue(ref.type, value))) {
        this.ctx.warn(`[Event] Call Common Event ${id}: the result does not fit ${varRefLabel(ref)}; not stored`);
      }
    }
    return;
  }

  /** Counts a node; after too many in a row the interpreter waits for the next frame. */
  private async tick(): Promise<void> {
    if (this.controller.signal.aborted) throw new CancelledError();
    if (++this.sinceYield > YIELD_EVERY_COMMANDS) {
      this.sinceYield = 0;
      await this.guard(this.ctx.clock.nextFrame(this.controller.signal));
    }
  }

  // ── data ────────────────────────────────────────────────────────────────────────────────────

  /** Where params that take their value when the command runs read it: the variables now, the signal's data, data wires. */
  private reader(frame: Frame, depth: number): ParamSourceReader {
    return {
      variable: (ref) => this.ctx.flags.getVar(ref, this.ctx.getMapId(), this.ctx.entityId),
      signal: (key) => readSignalData(this.ctx.signalData, key),
      pin: (id, out) => this.pinValue(frame, id, out, depth),
    };
  }

  /** The value of output `out` of node `id` now (a data node is worked out, a flow node gives what it set). */
  private pinValue(frame: Frame, id: string, out: string | undefined, depth: number): unknown {
    const node = frame.nodes.get(id);
    if (!node) return undefined;
    const pins = outputPinsOfNode(node, frame.params);
    const key = out || pins[0]?.id;
    if (key === undefined) return undefined;
    if (node.type === GRAPH_START) return frame.args[key];
    const def = COMMAND_CATALOG[node.type];
    if (!def?.data) return frame.outputs.get(id)?.[key];
    if (depth >= MAX_DATA_DEPTH) {
      this.ctx.warnOnce(`data:deep:${id}`, "[Event] data wires read each other too deep (a cycle?); the value is left out");
      return undefined;
    }
    const params = resolveParamSources(node.params, this.reader(frame, depth + 1), def.params);
    try {
      return evaluateDataNode({ type: node.type, params }, this.dataEnv(frame))[key];
    } catch (err) {
      this.ctx.warnOnce(`data:fail:${id}`, `[Event] data node "${node.type}" failed: ${err instanceof Error ? err.message : String(err)}`);
      return undefined;
    }
  }

  private dataEnv(frame: Frame): DataEnv {
    const { ctx } = this;
    return {
      variable: (ref) => ctx.flags.getVar(ref, ctx.getMapId(), ctx.entityId),
      positionOf: (target: CommandTarget) => {
        const entity = ctx.ops.resolve(target, ctx.entity, ctx.other);
        const at = entity === undefined ? undefined : ctx.ops.anchorOf?.(entity);
        // The anchor is the bottom-centre of its tile: (col * 32 + 16, (row + 1) * 32).
        return at ? { x: (at.x - TILE_SIZE / 2) / TILE_SIZE, y: at.y / TILE_SIZE - 1 } : undefined;
      },
      group: (name) => (ctx.ops.inGroup && ctx.ops.editorIdOf ? ctx.ops.inGroup(name).map((e) => ctx.ops.editorIdOf!(e)).filter(Boolean) : []),
      random: () => ctx.random(),
      input: (name) => frame.args[name],
      tileData: (col, row, name) => ctx.maps.tileData?.(col, row, name),
      translate: (text) => ctx.texts.inline(text),
    };
  }

  /** The node with its `{ $var }` / `{ $signal }` / `{ $pin }` params replaced by their values (itself when it has none). */
  private withSources(node: GraphNode, frame: Frame): GraphNode {
    const params = resolveParamSources(node.params, this.reader(frame, 0), COMMAND_CATALOG[node.type]?.params);
    return params === node.params ? node : { ...node, params };
  }

  private async runNode(node: GraphNode, frame: Frame): Promise<NodeResult> {
    switch (node.type) {
      case GRAPH_END:
        return "end";
      case GRAPH_JUNCTION:
      case GRAPH_START:
        return;
    }

    // An event node only starts runs, a data node only gives values; met on the way (a wire into it, from data edited by hand) it does nothing.
    const def = COMMAND_CATALOG[node.type];
    if (def?.entry || def?.data) return;
    const handler = COMMAND_HANDLERS.get(node.type);
    if (!handler) {
      if (def?.plugin && def.status !== "planned") {
        this.ctx.warnOnce(`plugin-off:${node.type}`, `[Event] "${node.type}" needs the "${def.plugin}" plugin, which is off; skipped`);
      } else if (def?.status === "planned") {
        this.ctx.warnOnce(`planned:${node.type}`, `[Event] "${node.type}" is not implemented yet; skipped`);
      } else {
        this.ctx.warnOnce(`unknown:${node.type}`, `[Event] unknown command "${node.type}"; skipped`);
      }
      return;
    }

    try {
      const rt: CommandRuntime = def?.outputs ? { ...this.rt, output: (values) => frame.outputs.set(node.id, { ...frame.outputs.get(node.id), ...values }) } : this.rt;
      return await handler(this.withSources(node, frame), rt);
    } catch (err) {
      if (err instanceof CancelledError || this.controller.signal.aborted) throw err;
      this.ctx.warn(`[Event] command "${node.type}" failed: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
  }
}


