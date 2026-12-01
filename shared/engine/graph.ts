// Event graphs: pure, immutable helpers (no React, no Phaser). Every function returns new data and
// never mutates its inputs. See docs/event-graph-spec.md.
//
// A graph is `nodes` (a command plus a canvas position and its wiring) and visual `frames`. Flow runs from an entry
// node along `out` wires; a port with no wire ends the run. A state's graph starts from its event nodes ("When ...",
// eventNodes.ts), any number of them; a common event from its single `start` node ("When called").

import type {
  Command,
  EventGraph,
  GraphFrame,
  GraphIssue,
  GraphNode,
  IssueSeverity,
  PortDef,
  ValidationContext,
} from './types.ts';
import { COMMAND_CATALOG, getBranchDefs, getCommandDef, validateCommandParams } from './commands.ts';
import { paramSourcesIn, pinsIn, remapPins } from './paramSources.ts';
import { outputPinsOf } from './dataNodes.ts';
import type { PinDef } from './types.ts';
import { newId, type IdFn } from './ids.ts';
import { AREA_EVENT_TYPES, DEFAULT_EVENT_NODE } from './eventNodes.ts';
import { cloneJson, deepEqual, isRecord } from './util.ts';

// ── node types ──────────────────────────────────────────────────────────────────────────────────

/** Structural node types: handled by the interpreter itself, not by command handlers. */
export const GRAPH_START = 'start';
export const GRAPH_END = 'end';
export const GRAPH_JUNCTION = 'junction';
export const STRUCTURAL_TYPES: readonly string[] = [GRAPH_START, GRAPH_END, GRAPH_JUNCTION];

/** Tree-only flow commands. A loop is a cycle in a graph and `end` replaces `exitEvent`. */
export const TREE_ONLY_TYPES: readonly string[] = ['loop', 'breakLoop', 'exitEvent'];

/**
 * Commands that wait for time or input, so a cycle through one of them cannot freeze the game.
 * A cycle made only of other nodes is rejected by validation (`cycle-without-wait`).
 */
export const YIELDING_TYPES: readonly string[] = Object.values(COMMAND_CATALOG)
  .filter((d) => d.yields === true)
  .map((d) => d.type);

/** Whether a node waits: its catalog `yields` flag, evaluated against the node's params when it is a predicate. */
export function isYieldingNode(node: Pick<GraphNode, 'type' | 'params'>): boolean {
  const yields = getCommandDef(node.type)?.yields;
  if (typeof yields === 'function') return yields(isRecord(node.params) ? node.params : {});
  return yields === true;
}

export const NEXT_PORT = 'next';
const NEXT: PortDef = { id: NEXT_PORT, label: '' };

export function isStructural(type: string): boolean {
  return STRUCTURAL_TYPES.includes(type);
}

/** An event node of the catalog ("When ...", `entry: true`), the engine's or a plugin's. */
export function isEventNodeType(type: string): boolean {
  return getCommandDef(type)?.entry === true;
}

/** A data node (no flow: values for wires, dataNodes.ts). */
export function isDataNode(node: Pick<GraphNode, 'type'>): boolean {
  return getCommandDef(node.type)?.data === true;
}

/**
 * The output pins of a node: a data node's values, what a flow node gives after it ran (a call's result, a loop's item), and
 * for a common event's `start` its declared parameters (`functionParams`).
 */
export function outputPinsOfNode(node: Pick<GraphNode, 'type' | 'params'>, functionParams?: readonly { name: string; type: PinDef['type'] }[]): PinDef[] {
  if (node.type === GRAPH_START) return (functionParams ?? []).map((p) => ({ id: p.name, label: p.name, type: p.type }));
  return outputPinsOf(getCommandDef(node.type), isRecord(node.params) ? node.params : {});
}

/** Where runs start: an event node, or the `start` node of a common event. Nothing may lead into one. */
export function isEntryNode(node: Pick<GraphNode, 'type'>): boolean {
  return node.type === GRAPH_START || isEventNodeType(node.type);
}

/** The entry nodes of a graph (event nodes and `start`), in graph order. */
export function entryNodes(graph: Pick<EventGraph, 'nodes'>): GraphNode[] {
  return graph.nodes.filter(isEntryNode);
}

/** Output ports a node currently exposes (derived from its params for `showChoices`). */
export function getPortDefs(node: Pick<GraphNode, 'type' | 'params'>): PortDef[] {
  switch (node.type) {
    case GRAPH_START:
    case GRAPH_JUNCTION:
      return [{ ...NEXT }];
    case GRAPH_END:
      return [];
  }
  const d = getCommandDef(node.type);
  if (!d || d.data || TREE_ONLY_TYPES.includes(node.type)) return [];
  const branches = getBranchDefs(node);
  // Branching commands (conditional, showChoices) have no `next`: each branch wires onward by itself.
  return branches.length > 0 ? branches.map((b) => ({ ...b })) : [{ ...NEXT }];
}

// ── creation ────────────────────────────────────────────────────────────────────────────────────

export function createGraphNode(
  type: string,
  options: { params?: Record<string, unknown>; x?: number; y?: number; id?: string } = {},
  idFn: IdFn = newId,
): GraphNode {
  const d = getCommandDef(type);
  return {
    id: options.id ?? idFn(),
    type,
    params: { ...(d ? cloneJson(d.defaultParams) : {}), ...(options.params ? cloneJson(options.params) : {}) },
    out: {},
    x: options.x ?? 0,
    y: options.y ?? 0,
  };
}

/** A graph holding only its `start` node (a common event: "When called"). */
export function createGraph(idFn: IdFn = newId): EventGraph {
  return { nodes: [createGraphNode(GRAPH_START, { x: 0, y: 0 }, idFn)], frames: [] };
}

/** A new event state's graph: one event node (`type`, default On Interact) to start from. */
export function createStateGraph(idFn: IdFn = newId, type: string = DEFAULT_EVENT_NODE): EventGraph {
  return { nodes: [createGraphNode(type, { x: 0, y: 0 }, idFn)], frames: [] };
}

/** The command nodes of a graph in authoring order (start / end / junction and event nodes left out). */
export function commandNodes(graph: Pick<EventGraph, 'nodes'>): GraphNode[] {
  return graph.nodes.filter((n) => !isStructural(n.type) && !isEventNodeType(n.type));
}

export function findStart(graph: EventGraph): GraphNode | undefined {
  return graph.nodes.find((n) => n.type === GRAPH_START);
}

export function getNode(graph: EventGraph, id: string): GraphNode | undefined {
  return graph.nodes.find((n) => n.id === id);
}

const DEFAULT_FRAME_COLOR = '#64748b';

const finiteOr = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/**
 * Cleans an untrusted graph (from JSON): keeps well-formed nodes and frames, repairs missing fields and keeps at most
 * one `start` node (the first one wins). With `requireStart` (a common event) a missing `start` is created; a state's
 * graph starts from its event nodes instead. Wires are kept as they are even when they dangle, so `validateGraph` can
 * still report them. Never throws.
 */
export function normalizeGraph(raw: unknown, idFn: IdFn = newId, options: { requireStart?: boolean } = {}): EventGraph {
  const nodes: GraphNode[] = [];
  const seen = new Set<string>();
  let start = false;
  const list = isRecord(raw) && Array.isArray(raw.nodes) ? raw.nodes : [];
  for (const n of list) {
    if (!isRecord(n) || typeof n.id !== 'string' || n.id === '' || typeof n.type !== 'string' || seen.has(n.id)) continue;
    if (n.type === GRAPH_START) {
      if (start) continue;
      start = true;
    }
    seen.add(n.id);
    nodes.push({
      id: n.id,
      type: n.type,
      params: isRecord(n.params) ? cloneJson(n.params) : {},
      out: isRecord(n.out) ? Object.fromEntries(Object.entries(n.out).filter(([, to]) => typeof to === 'string')) as Record<string, string> : {},
      x: finiteOr(n.x, 0),
      y: finiteOr(n.y, 0),
    });
  }
  if (!start && options.requireStart) nodes.unshift(createGraphNode(GRAPH_START, {}, idFn));

  const frames: EventGraph['frames'] = [];
  const frameIds = new Set<string>();
  for (const f of isRecord(raw) && Array.isArray(raw.frames) ? raw.frames : []) {
    if (!isRecord(f) || typeof f.id !== 'string' || f.id === '' || frameIds.has(f.id)) continue;
    frameIds.add(f.id);
    frames.push({
      id: f.id,
      title: typeof f.title === 'string' ? f.title : '',
      color: typeof f.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(f.color) ? f.color : DEFAULT_FRAME_COLOR,
      x: finiteOr(f.x, 0),
      y: finiteOr(f.y, 0),
      w: Math.max(40, finiteOr(f.w, 240)),
      h: Math.max(40, finiteOr(f.h, 160)),
    });
  }
  return { nodes, frames };
}

/** Deep copy. With `freshIds` every node and frame gets a new id and the wires follow. */
export function cloneGraph(graph: EventGraph, freshIds = false, idFn: IdFn = newId): EventGraph {
  const map = new Map(graph.nodes.map((n) => [n.id, freshIds ? idFn() : n.id]));
  return {
    nodes: graph.nodes.map((n) => ({
      id: map.get(n.id) as string,
      type: n.type,
      params: freshIds ? remapPins(cloneJson(n.params), (id) => map.get(id) ?? id) : cloneJson(n.params),
      out: Object.fromEntries(Object.entries(n.out).map(([port, to]) => [port, map.get(to) ?? to])),
      x: n.x,
      y: n.y,
    })),
    frames: graph.frames.map((f) => ({ ...f, id: freshIds ? idFn() : f.id })),
  };
}

// ── edits (immutable) ───────────────────────────────────────────────────────────────────────────

export function addNode(graph: EventGraph, node: GraphNode): EventGraph {
  if (getNode(graph, node.id)) return graph;
  if (node.type === GRAPH_START && findStart(graph)) return graph;
  return { ...graph, nodes: [...graph.nodes, node] };
}

function replaceNode(graph: EventGraph, id: string, fn: (n: GraphNode) => GraphNode): EventGraph {
  let changed = false;
  const nodes = graph.nodes.map((n) => {
    if (n.id !== id) return n;
    const next = fn(n);
    if (next !== n) changed = true;
    return next;
  });
  return changed ? { ...graph, nodes } : graph;
}

/** Removes `out` entries pointing at `targetIds`. */
function unwire(graph: EventGraph, targetIds: ReadonlySet<string>): GraphNode[] {
  return graph.nodes.map((n) => {
    const keys = Object.keys(n.out).filter((p) => targetIds.has(n.out[p]));
    if (keys.length === 0) return n;
    const out = { ...n.out };
    for (const k of keys) delete out[k];
    return { ...n, out };
  });
}

/** Removes nodes and every wire into them. `start` cannot be removed (event nodes can). */
export function removeNodes(graph: EventGraph, ids: readonly string[]): EventGraph {
  const doomed = new Set(ids.filter((id) => getNode(graph, id)?.type !== GRAPH_START && getNode(graph, id)));
  if (doomed.size === 0) return graph;
  const nodes = cutPins(unwire(graph, doomed).filter((n) => !doomed.has(n.id)), doomed);
  return { ...graph, nodes };
}

/** The nodes with every data wire from one of `gone` cut (the param back at its default). */
function cutPins(nodes: GraphNode[], gone: ReadonlySet<string>): GraphNode[] {
  return nodes.map((n) => {
    const params = remapPins(n.params, (id) => (gone.has(id) ? undefined : id), getCommandDef(n.type)?.defaultParams);
    return params === n.params ? n : { ...n, params };
  });
}

export function removeNode(graph: EventGraph, id: string): EventGraph {
  return removeNodes(graph, [id]);
}

/**
 * Removes a node but keeps the flow going: every wire that led into it now leads to its `next` target
 * (only for nodes with exactly one output port; otherwise it is a plain removal).
 */
export function dissolveNode(graph: EventGraph, id: string): EventGraph {
  const node = getNode(graph, id);
  if (!node || node.type === GRAPH_START) return graph;
  const ports = getPortDefs(node);
  const target = ports.length === 1 ? node.out[ports[0].id] : undefined;
  if (!target || target === id) return removeNode(graph, id);
  const nodes = graph.nodes
    .filter((n) => n.id !== id)
    .map((n) => {
      const keys = Object.keys(n.out).filter((p) => n.out[p] === id);
      if (keys.length === 0) return n;
      const out = { ...n.out };
      for (const k of keys) out[k] = target;
      return { ...n, out };
    });
  return { ...graph, nodes: cutPins(nodes, new Set([id])) };
}

/**
 * Wires `from.port` to `to`, replacing any wire already on that port. Refused (graph returned as it
 * is) for unknown nodes, ports the node does not offer, wires into an entry node (`start`, event nodes) and self-loops.
 */
export function connect(graph: EventGraph, from: string, port: string, to: string): EventGraph {
  const source = getNode(graph, from);
  const target = getNode(graph, to);
  if (!source || !target || from === to || isEntryNode(target) || isDataNode(target)) return graph;
  if (!getPortDefs(source).some((p) => p.id === port)) return graph;
  if (source.out[port] === to) return graph;
  return replaceNode(graph, from, (n) => ({ ...n, out: { ...n.out, [port]: to } }));
}

export function disconnect(graph: EventGraph, from: string, port: string): EventGraph {
  return replaceNode(graph, from, (n) => {
    if (!(port in n.out)) return n;
    const out = { ...n.out };
    delete out[port];
    return { ...n, out };
  });
}

export function moveNode(graph: EventGraph, id: string, x: number, y: number): EventGraph {
  return replaceNode(graph, id, (n) => (n.x === x && n.y === y ? n : { ...n, x, y }));
}

/**
 * Merges `patch` into a node's params. Wires on ports the new params no longer offer (a removed
 * choice option) are dropped.
 */
export function updateNodeParams(graph: EventGraph, id: string, patch: Record<string, unknown>): EventGraph {
  return replaceNode(graph, id, (n) => {
    if (Object.entries(patch).every(([k, v]) => deepEqual(n.params[k], v))) return n;
    const params = { ...n.params, ...patch };
    const valid = new Set(getPortDefs({ type: n.type, params }).map((p) => p.id));
    const out = Object.fromEntries(Object.entries(n.out).filter(([port]) => valid.has(port)));
    return { ...n, params, out: Object.keys(out).length === Object.keys(n.out).length ? n.out : out };
  });
}

/**
 * Adds `node` and, when `from` is given, wires `from.nodeId`'s port to it. If that port already led
 * somewhere and the new node has a `next` port, the new node takes over the old target (the node is
 * inserted into the wire instead of cutting it off).
 */
export function addNodeFrom(graph: EventGraph, node: GraphNode, from?: { nodeId: string; port: string }): EventGraph {
  const added = addNode(graph, node);
  if (added === graph || !from) return added;
  const source = getNode(added, from.nodeId);
  if (!source || !getPortDefs(source).some((p) => p.id === from.port)) return added;
  const displaced = source.out[from.port];
  let next = connect(added, from.nodeId, from.port, node.id);
  if (displaced && displaced !== node.id && !node.out[NEXT_PORT] && getPortDefs(node).some((p) => p.id === NEXT_PORT)) {
    next = connect(next, node.id, NEXT_PORT, displaced);
  }
  return next;
}

/** A copy of some nodes (and frames) that can be pasted into any graph: wires between them are kept, the rest dropped. */
export interface GraphFragment {
  /** Positions are relative to the top-left of the selection. */
  nodes: GraphNode[];
  /** Frames copied with the nodes, positioned the same way. */
  frames?: GraphFrame[];
}

/** Copies the given nodes (never `start`) and frames. Wires to nodes outside the selection are dropped. */
export function extractFragment(graph: EventGraph, ids: readonly string[], frameIds: readonly string[] = []): GraphFragment {
  const wanted = new Set(ids);
  const chosen = graph.nodes.filter((n) => wanted.has(n.id) && n.type !== GRAPH_START);
  const frames = graph.frames.filter((f) => frameIds.includes(f.id));
  const inside = new Set(chosen.map((n) => n.id));
  const xs = [...chosen.map((n) => n.x), ...frames.map((f) => f.x)];
  const ys = [...chosen.map((n) => n.y), ...frames.map((f) => f.y)];
  const minX = xs.length ? Math.min(...xs) : 0;
  const minY = ys.length ? Math.min(...ys) : 0;
  const fragment: GraphFragment = {
    nodes: chosen.map((n) => ({
      id: n.id,
      type: n.type,
      params: remapPins(cloneJson(n.params), (id) => (inside.has(id) ? id : undefined), getCommandDef(n.type)?.defaultParams),
      out: Object.fromEntries(Object.entries(n.out).filter(([, to]) => inside.has(to))),
      x: n.x - minX,
      y: n.y - minY,
    })),
  };
  if (frames.length > 0) fragment.frames = frames.map((f) => ({ ...f, x: f.x - minX, y: f.y - minY }));
  return fragment;
}

/** Adds a fragment with fresh ids at `at` (the top-left of the pasted group). Returns the new node and frame ids. */
export function pasteFragment(graph: EventGraph, fragment: GraphFragment, at: { x: number; y: number }, idFn: IdFn = newId): { graph: EventGraph; ids: string[]; frameIds: string[] } {
  const fresh = new Map(fragment.nodes.filter((n) => n.type !== GRAPH_START).map((n) => [n.id, idFn()]));
  const pasted: GraphNode[] = fragment.nodes
    .filter((n) => fresh.has(n.id))
    .map((n) => ({
      id: fresh.get(n.id) as string,
      type: n.type,
      params: remapPins(cloneJson(n.params), (id) => fresh.get(id), getCommandDef(n.type)?.defaultParams),
      out: Object.fromEntries(Object.entries(n.out).filter(([, to]) => fresh.has(to)).map(([port, to]) => [port, fresh.get(to) as string])),
      x: n.x + at.x,
      y: n.y + at.y,
    }));
  const frames: GraphFrame[] = (fragment.frames ?? []).map((f) => ({ ...f, id: idFn(), x: f.x + at.x, y: f.y + at.y }));
  return {
    graph: { ...graph, nodes: [...graph.nodes, ...pasted], frames: [...graph.frames, ...frames] },
    ids: pasted.map((n) => n.id),
    frameIds: frames.map((f) => f.id),
  };
}

// ── queries ─────────────────────────────────────────────────────────────────────────────────────

export interface GraphEdge {
  /** `${from}:${port}`, unique because a port has at most one wire. */
  id: string;
  from: string;
  port: string;
  to: string;
}

export function edgesOf(graph: EventGraph): GraphEdge[] {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const edges: GraphEdge[] = [];
  for (const n of graph.nodes) {
    for (const [port, to] of Object.entries(n.out)) {
      if (ids.has(to)) edges.push({ id: `${n.id}:${port}`, from: n.id, port, to });
    }
  }
  return edges;
}

/** A data wire: param `param` (a path: `a`, `args.amount`) of node `to` takes output `out` of node `from`. */
export interface DataEdge {
  /** `d:${to}:${param}`, unique because a param holds at most one wire. */
  id: string;
  from: string;
  /** The output pin ('' = the node's first). */
  out: string;
  to: string;
  param: string;
}

/** Every data wire of the graph whose ends both exist. */
export function dataEdgesOf(graph: Pick<EventGraph, 'nodes'>): DataEdge[] {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const edges: DataEdge[] = [];
  for (const n of graph.nodes) {
    for (const p of pinsIn(n.params)) if (ids.has(p.node)) edges.push({ id: `d:${n.id}:${p.path}`, from: p.node, out: p.out ?? '', to: n.id, param: p.path });
  }
  return edges;
}

/** The pin a data wire really reads: `out`, or the node's first output when `out` is empty. */
export function resolvedPin(node: Pick<GraphNode, 'type' | 'params'>, out: string | undefined, functionParams?: readonly { name: string; type: PinDef['type'] }[]): PinDef | undefined {
  const pins = outputPinsOfNode(node, functionParams);
  return out ? pins.find((p) => p.id === out) : pins[0];
}

/**
 * The nodes that can run or give a value to one that runs: those reachable from an entry, and the data nodes (and flow nodes'
 * outputs) feeding them through data wires.
 */
export function liveNodes(graph: EventGraph): Set<string> {
  const live = reachableFromEntries(graph);
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const stack = [...live];
  while (stack.length > 0) {
    const n = byId.get(stack.pop() as string);
    if (!n) continue;
    for (const p of pinsIn(n.params)) if (byId.has(p.node) && !live.has(p.node)) {
      live.add(p.node);
      stack.push(p.node);
    }
  }
  return live;
}

/** Ids of the data nodes that read themselves through their wires (a data cycle can never be worked out). */
export function findDataCycles(graph: Pick<EventGraph, 'nodes'>): Set<string> {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const bad = new Set<string>();
  const state = new Map<string, 1 | 2>();
  const path: string[] = [];
  const visit = (id: string): void => {
    state.set(id, 1);
    path.push(id);
    const n = byId.get(id);
    for (const p of n ? pinsIn(n.params) : []) {
      const to = byId.get(p.node);
      if (!to || !isDataNode(to)) continue;
      const s = state.get(p.node);
      if (s === 1) for (const q of path.slice(path.indexOf(p.node))) bad.add(q);
      else if (s === undefined) visit(p.node);
    }
    path.pop();
    state.set(id, 2);
  };
  for (const n of graph.nodes) if (isDataNode(n) && !state.has(n.id)) visit(n.id);
  return bad;
}

/** The flow nodes that run their outputs to their ends (For Each, Repeat, Sequence, Parallel). */
export const SUB_FLOW_TYPES: readonly string[] = ['forEach', 'repeat', 'sequence', 'parallel'];

/** Loop / Sequence / Parallel nodes whose body (a port other than Done) leads back to themselves. */
export function findLoopsIntoThemselves(graph: Pick<EventGraph, 'nodes'>): string[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const out: string[] = [];
  for (const n of graph.nodes) {
    if (!SUB_FLOW_TYPES.includes(n.type)) continue;
    const seen = new Set<string>();
    const stack = Object.entries(n.out).filter(([port]) => port !== 'done').map(([, to]) => to);
    let back = false;
    while (stack.length > 0 && !back) {
      const id = stack.pop() as string;
      if (id === n.id) back = true;
      else if (!seen.has(id)) {
        seen.add(id);
        stack.push(...Object.values(byId.get(id)?.out ?? {}));
      }
    }
    if (back) out.push(n.id);
  }
  return out;
}

/** What starts a state's runs, for lists and headers: its event nodes' labels in graph order ("On Enter + On Bump"); '' without any. */
export function describeEntries(graph: Pick<EventGraph, 'nodes'>): string {
  const labels = graph.nodes.filter((n) => isEventNodeType(n.type)).map((n) => getCommandDef(n.type)?.label ?? n.type);
  return [...new Set(labels)].join(' + ');
}

/**
 * The graph of `commands` (as `commandsToGraph` lays them out) started by an event node instead of `start`: `entry` keeps
 * its id, settings and place and leads into the first command; without one a new event node of `type` does.
 */
export function graphWithEntry(graph: EventGraph, entry: GraphNode | undefined, type: string = DEFAULT_EVENT_NODE, idFn: IdFn = newId): EventGraph {
  const start = graph.nodes.find((n) => n.type === GRAPH_START);
  if (!start) return graph;
  const node: GraphNode = entry
    ? { ...entry, out: { ...start.out } }
    : { id: idFn(), type, params: cloneJson(getCommandDef(type)?.defaultParams ?? {}), out: { ...start.out }, x: start.x, y: start.y };
  return { ...graph, nodes: graph.nodes.map((n) => (n === start ? node : n)) };
}

/** Ids of the nodes reachable from the entry nodes (event nodes, `start`), the entries included. */
export function reachableFromEntries(graph: EventGraph): Set<string> {
  const seen = new Set<string>();
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const stack = entryNodes(graph).map((n) => n.id);
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const to of Object.values(byId.get(id)?.out ?? {})) if (byId.has(to) && !seen.has(to)) stack.push(to);
  }
  return seen;
}

/**
 * Ids of nodes that sit on a cycle containing no yielding node (see isYieldingNode): such a loop would
 * spin without ever waiting. Only nodes reachable from an entry node are considered.
 */
export function findYieldlessCycles(graph: EventGraph): Set<string> {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const live = reachableFromEntries(graph);
  const eligible = (id: string): boolean => {
    const n = byId.get(id);
    return !!n && live.has(id) && !isYieldingNode(n);
  };
  const bad = new Set<string>();
  const state = new Map<string, 1 | 2>(); // 1 = on the DFS stack, 2 = done
  const path: string[] = [];

  const visit = (id: string): void => {
    state.set(id, 1);
    path.push(id);
    for (const to of Object.values(byId.get(id)?.out ?? {})) {
      if (!eligible(to)) continue;
      const s = state.get(to);
      if (s === 1) for (const p of path.slice(path.indexOf(to))) bad.add(p);
      else if (s === undefined) visit(to);
    }
    path.pop();
    state.set(id, 2);
  };

  for (const n of graph.nodes) if (eligible(n.id) && !state.has(n.id)) visit(n.id);
  return bad;
}

// ── validation ──────────────────────────────────────────────────────────────────────────────────

/**
 * Validates a graph. Never throws, accepts untrusted input. `kind`: a state's graph (the default) starts from its event
 * nodes; a common event's from its one `start` node and holds no event nodes.
 */
export function validateGraph(graph: unknown, ctx: ValidationContext = {}, options: { kind?: 'state' | 'common' } = {}): GraphIssue[] {
  const common = options.kind === 'common';
  const issues: GraphIssue[] = [];
  const add = (nodeId: string, severity: IssueSeverity, code: string, message: string, port?: string): void => {
    issues.push(port === undefined ? { nodeId, severity, code, message } : { nodeId, port, severity, code, message });
  };

  if (!isRecord(graph) || !Array.isArray(graph.nodes)) {
    add('', 'error', 'bad-graph', 'Graph must have a list of nodes');
    return issues;
  }

  const nodes = graph.nodes as unknown[];
  const ids = new Set<string>();
  const valid: GraphNode[] = [];
  for (const raw of nodes) {
    if (!isRecord(raw)) {
      add('', 'error', 'bad-node', 'Node is not an object');
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id : '';
    if (!id) add('', 'error', 'missing-id', 'Node has no id');
    else if (ids.has(id)) add(id, 'error', 'duplicate-node-id', `Node id "${id}" is used more than once`);
    else ids.add(id);
    valid.push(raw as unknown as GraphNode);
  }

  const starts = valid.filter((n) => n.type === GRAPH_START);
  const events = valid.filter((n) => typeof n.type === 'string' && isEventNodeType(n.type));
  if (common) {
    if (starts.length === 0) add('', 'error', 'no-start', 'The graph has no Start node');
    for (const extra of starts.slice(1)) add(extra.id, 'error', 'multiple-start', 'The graph has more than one Start node');
    for (const e of events) add(e.id, 'error', 'event-node-in-common', 'A common event starts when it is called: event nodes ("When ...") belong in an entity\'s event');
  } else {
    if (starts.length === 0 && events.length === 0) add('', 'warning', 'no-event-node', 'Nothing starts this graph: add an event node ("When ...") from the palette');
    for (const extra of starts.slice(1)) add(extra.id, 'error', 'multiple-start', 'The graph has more than one Start node');
    if (ctx.hasArea === false) {
      for (const e of events) {
        if (AREA_EVENT_TYPES.includes(e.type)) add(e.id, 'warning', 'needs-area', 'This node has no Area, so this never fires: press Add an Area, or add one with Add Child Node › Area');
      }
    }
    if (ctx.hasSight === false) {
      for (const e of events) if (e.type === 'onSpotted') add(e.id, 'warning', 'needs-sight', 'This node has no Sight, so it never spots anyone: add one with Add Child Node › Sight');
    }
  }

  // `self` can show more than its Sprite: a Change Sprite of this event swaps the character, so its clips count too.
  const swapped = valid.flatMap((n) => (n.type === 'changeSprite' && isRecord(n.params) && (n.params.target ?? 'self') === 'self' && typeof n.params.asset === 'string' && n.params.asset !== '' ? [n.params.asset] : []));
  const nodeCtx: ValidationContext = swapped.length > 0 ? { ...ctx, selfCharacters: [...new Set([...(ctx.selfCharacters ?? []), ...swapped])] } : ctx;

  const hearsSignals = events.some((e) => e.type === 'onSignal');
  for (const node of valid) {
    const params = isRecord(node.params) ? node.params : {};
    if (isStructural(node.type)) {
      // nothing to check in params
    } else if (TREE_ONLY_TYPES.includes(node.type)) {
      add(node.id, 'error', 'legacy-flow-node', `"${node.type}" cannot be used in a graph (use a wire back for loops, End instead of Exit Event)`);
    } else {
      validateCommandParams({ type: node.type, params: node.params }, nodeCtx, (severity, code, message) => add(node.id, severity, code, message));
      if (node.type === 'returnValue' && !common) add(node.id, 'warning', 'return-outside-function', 'Return gives a value back only in a common event (a function); here it just ends the run');
      if (node.type === 'callCommonEvent' && ctx.commonParams && typeof params.id === 'string') {
        const declared = ctx.commonParams[params.id];
        const given = isRecord(params.args) ? Object.keys(params.args) : [];
        if (declared) {
          for (const k of given) if (!declared.includes(k)) add(node.id, 'warning', 'unknown-argument', `"${k}" is not a parameter of this common event (it is ignored)`);
          for (const k of declared) if (!given.includes(k)) add(node.id, 'warning', 'missing-argument', `No value for the parameter "${k}" (it gets nothing)`);
        }
      }
      // Signal data is only there in a run an On Signal node started (a common event gets the data of the run that calls it).
      if (!common && !hearsSignals && paramSourcesIn(params).some(({ source }) => !!source && '$signal' in source)) {
        add(node.id, 'warning', 'signal-data-unheard', 'This takes a value from the signal\'s data, but no On Signal node starts this graph (it gets nothing)');
      }
    }

    for (const pin of pinsIn(params)) {
      const from = valid.find((n) => n.id === pin.node);
      if (!from) add(node.id, 'error', 'pin-missing', `${pin.path}: the wire comes from a node that does not exist`);
      else if (!resolvedPin(from, pin.out, ctx.functionParams)) add(node.id, 'error', 'pin-unknown', `${pin.path}: the node it is wired to has no output "${pin.out ?? ''}"`);
      else if (isEventNodeType(node.type)) add(node.id, 'error', 'pin-into-event', `${pin.path}: an event node takes plain values, not wires`);
    }

    const offered = new Set(getPortDefs({ type: node.type, params }).map((p) => p.id));
    const out = isRecord(node.out) ? node.out : {};
    for (const [port, to] of Object.entries(out)) {
      if (!offered.has(port)) add(node.id, 'error', 'unknown-port', `Output "${port}" does not exist on this node`, port);
      else if (typeof to !== 'string' || !ids.has(to)) add(node.id, 'error', 'dangling-edge', `Output "${port}" leads to a node that does not exist`, port);
      else if (valid.some((n) => n.id === to && isEntryNode(n))) add(node.id, 'error', 'edge-into-start', 'Nothing can lead into Start or an event node', port);
    }
  }

  const typed = { nodes: valid, frames: [] } as EventGraph;
  for (const id of findDataCycles(typed)) add(id, 'error', 'data-cycle', 'This node takes a value from itself through its wires, so it can never be worked out');
  for (const id of findLoopsIntoThemselves(typed)) add(id, 'warning', 'loop-body-back', 'A wire of this loop\'s Body (or a branch) leads back into it: each pass starts it again. End the body where its wires end instead');
  if (starts.length > 0 || events.length > 0) {
    // Nodes nothing leads to are allowed (scratch space, parked ideas): they never run and are not a problem.
    for (const id of findYieldlessCycles(typed)) {
      add(id, 'error', 'cycle-without-wait', 'This loop never waits (add a Wait or Show Text inside it), so it would freeze the game');
    }
  }
  return issues;
}

// ── command tree -> graph ───────────────────────────────────────────────────────────────────────

/**
 * Converts a legacy command tree into a graph (see docs/event-graph-spec.md §9.2). Node ids are the old
 * command ids; the converted flow is identical:
 *   - a list becomes a chain of `next` wires;
 *   - `conditional` / `showChoices` branches become wires from their ports and rejoin at what follows;
 *   - `loop` becomes a `junction` loop head whose body leads back to it, `breakLoop` a wire out of the
 *     cycle, `exitEvent` an `end` node;
 *   - commands that could never run (after a `breakLoop` / `exitEvent`, orphan branches) are kept as
 *     unwired nodes instead of being dropped.
 * Positions are laid out with `layoutGraph` (pass `{ layout: false }` when only the flow matters).
 */
export function commandsToGraph(commands: readonly Command[], idFn: IdFn = newId, options: { layout?: boolean } = {}): EventGraph {
  const made: GraphNode[] = [];

  // `breakTarget`: where a breakLoop leads (null = the end of the flow); undefined = not inside a loop.
  const lower = (list: readonly Command[], after: string | null, breakTarget: string | null | undefined): string | null => {
    let next = after;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      const params = isRecord(c.params) ? cloneJson(c.params) : {};
      const wire = (node: GraphNode, port: string, to: string | null): void => {
        if (to !== null) node.out[port] = to;
      };

      switch (c.type) {
        case 'breakLoop':
          // Outside a loop it does nothing (as in the old interpreter). Inside, it leaves the cycle;
          // commands after it in this list are already lowered and are now unwired.
          if (breakTarget !== undefined) next = breakTarget;
          continue;
        case 'exitEvent': {
          const end: GraphNode = { id: c.id, type: GRAPH_END, params: {}, out: {}, x: 0, y: 0 };
          made.push(end);
          next = end.id;
          continue;
        }
        case 'loop': {
          const head: GraphNode = { id: c.id, type: GRAPH_JUNCTION, params: {}, out: {}, x: 0, y: 0 };
          made.push(head);
          // The body's tail leads back to the head; `break` leaves to what follows the loop.
          wire(head, NEXT_PORT, lower(c.branches?.body ?? [], head.id, next));
          next = head.id;
          continue;
        }
      }

      const node: GraphNode = { id: c.id, type: c.type, params, out: {}, x: 0, y: 0 };
      const ports = getPortDefs(node);
      const branching = getBranchDefs(node).length > 0;
      if (!branching) {
        wire(node, NEXT_PORT, next);
      } else {
        for (const p of ports) wire(node, p.id, lower(c.branches?.[p.id] ?? [], next, breakTarget));
        // Branches the command no longer exposes keep their content, unwired.
        for (const [bid, sub] of Object.entries(c.branches ?? {})) {
          if (!ports.some((p) => p.id === bid) && Array.isArray(sub)) lower(sub, null, breakTarget);
        }
      }
      made.push(node);
      next = node.id;
    }
    return next;
  };

  const start = createGraphNode(GRAPH_START, {}, idFn);
  const first = lower(commands, null, undefined);
  if (first !== null) start.out[NEXT_PORT] = first;
  const graph: EventGraph = { nodes: [start, ...made.reverse()], frames: [] };
  return options.layout === false ? graph : layoutGraph(graph);
}

// ── layout ──────────────────────────────────────────────────────────────────────────────────────

export interface LayoutOptions {
  colWidth?: number;
  rowHeight?: number;
}

/**
 * Deterministic left-to-right layered layout: a node's column is its longest path from an entry node
 * (back wires of cycles are ignored), nodes of one column are stacked in the order they are first
 * reached (ports top to bottom). Unreachable nodes go below, in their own columns. No dependencies.
 */
export function layoutGraph(graph: EventGraph, options: LayoutOptions = {}): EventGraph {
  const colWidth = options.colWidth ?? 260;
  const rowHeight = options.rowHeight ?? 120;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const portOrder = (n: GraphNode): string[] => {
    const offered = getPortDefs(n).map((p) => p.id);
    return [...offered.filter((p) => p in n.out), ...Object.keys(n.out).filter((p) => !offered.includes(p))];
  };
  const successors = (id: string): string[] => {
    const n = byId.get(id);
    return n ? portOrder(n).map((p) => n.out[p]).filter((to) => byId.has(to)) : [];
  };

  // Depth-first from a root: classify back edges, record visit order, collect a topological order.
  const column = new Map<string, number>();
  const order: string[] = [];
  const done = new Set<string>();
  const onStack = new Set<string>();
  const post: string[] = [];
  const back = new Set<string>(); // `${from}>${to}` for wires that lead back to an ancestor (cycles)
  const dfs = (id: string): void => {
    done.add(id);
    onStack.add(id);
    order.push(id);
    for (const to of successors(id)) {
      if (onStack.has(to)) back.add(`${id}>${to}`);
      else if (!done.has(to)) dfs(to);
    }
    onStack.delete(id);
    post.push(id);
  };

  const roots: string[] = entryNodes(graph).map((n) => n.id);
  const columnsFor = (root: string, base: number): number => {
    const before = order.length;
    dfs(root);
    const members = order.slice(before);
    const set = new Set(members);
    // Longest-path layering. Without the cycle back wires the graph is a DAG, and reverse DFS
    // postorder is a topological order of it.
    const topo = post.filter((id) => set.has(id)).reverse();
    for (const id of topo) if (!column.has(id)) column.set(id, base);
    for (const id of topo) {
      for (const to of successors(id)) {
        if (!set.has(to) || back.has(`${id}>${to}`)) continue;
        column.set(to, Math.max(column.get(to) ?? base, (column.get(id) as number) + 1));
      }
    }
    return Math.max(...members.map((id) => column.get(id) as number));
  };

  const rows = new Map<number, number>(); // next free row per column
  const place = new Map<string, { x: number; y: number }>();
  const lay = (ids: string[], rowOffset: number): number => {
    let maxRow = rowOffset;
    for (const id of ids) {
      const c = column.get(id) as number;
      const row = Math.max(rows.get(c) ?? 0, rowOffset);
      rows.set(c, row + 1);
      place.set(id, { x: c * colWidth, y: row * rowHeight });
      maxRow = Math.max(maxRow, row);
    }
    return maxRow + 1;
  };

  let belowRow = 0;
  for (const root of roots) {
    const before = order.length;
    columnsFor(root, 0);
    belowRow = lay(order.slice(before), 0);
  }
  // Unreachable nodes: each connected chain in its own block below, in array order.
  for (const n of graph.nodes) {
    if (done.has(n.id)) continue;
    const before = order.length;
    columnsFor(n.id, 0);
    rows.clear();
    belowRow = lay(order.slice(before), belowRow + 1);
  }

  return {
    ...graph,
    nodes: graph.nodes.map((n) => {
      const p = place.get(n.id);
      return p && (p.x !== n.x || p.y !== n.y) ? { ...n, x: p.x, y: p.y } : n;
    }),
  };
}
