// Pure helpers behind the graph canvas: where new nodes go, deleting/duplicating a selection, the
// copy/paste clipboard and comment frames. They sit on top of the shared graph helpers
// (shared/engine/graph.ts). No React in here, and every function returns new data.

import type { EventGraph, FieldDef, GraphFrame, GraphNode, PinType } from '../../../../../shared/engine/types'
import { getCommandDef, isFieldVisible, summarizeCommand } from '../../../../../shared/engine/commands'
import { canBindField, isPinSource, paramAt, pinSource, setParamAt } from '../../../../../shared/engine/paramSources'
import { fieldOfParam, type FunctionParam } from '../../../../../shared/engine/common'
import {
  GRAPH_END,
  GRAPH_JUNCTION,
  GRAPH_START,
  addNodeFrom,
  createGraphNode,
  dataEdgesOf,
  findDataCycles,
  outputPinsOfNode,
  disconnect,
  dissolveNode,
  edgesOf,
  extractFragment,
  getNode,
  getPortDefs,
  isStructural,
  pasteFragment,
  removeNodes,
  type GraphFragment,
} from '../../../../../shared/engine/graph'
import { newId, type IdFn } from '../../../../../shared/engine/ids'
import { isRecord } from '../../../../../shared/engine/util'
import { numberRepeats } from '@/lib/listNames'

/** Horizontal / vertical distance between nodes placed automatically. */
export const NODE_STEP_X = 260
export const NODE_STEP_Y = 120
/** Approximate size of a node on the canvas, used for overlap and frame membership checks. */
export const NODE_WIDTH = 220
export const NODE_HEIGHT = 84
const GRID = 16

export const snapToGrid = (v: number): number => Math.round(v / GRID) * GRID

// ── placing nodes ────────────────────────────────────────────────────────────────────────────────

function overlaps(graph: EventGraph, x: number, y: number): boolean {
  return graph.nodes.some((n) => Math.abs(n.x - x) < NODE_WIDTH * 0.9 && Math.abs(n.y - y) < NODE_HEIGHT * 0.9)
}

/** The first free spot at or below (x, y). */
export function findFreeSpot(graph: EventGraph, x: number, y: number): { x: number; y: number } {
  let yy = y
  for (let i = 0; i < 200 && overlaps(graph, x, yy); i++) yy += NODE_STEP_Y
  return { x, y: yy }
}

/**
 * Where a node created from a port goes: one step to the right of its source, level with the port's
 * row (branches fan out downwards), moved down until it is free.
 */
export function positionForNewNode(graph: EventGraph, from?: { nodeId: string; port: string }, at?: { x: number; y: number }): { x: number; y: number } {
  if (at) return findFreeSpot(graph, snapToGrid(at.x), snapToGrid(at.y))
  const source = from ? getNode(graph, from.nodeId) : undefined
  if (source) {
    const row = Math.max(0, getPortDefs(source).findIndex((p) => p.id === from!.port))
    return findFreeSpot(graph, snapToGrid(source.x + NODE_STEP_X), snapToGrid(source.y + row * NODE_STEP_Y))
  }
  const rightmost = graph.nodes.reduce((best, n) => (n.x > best.x ? n : best), graph.nodes[0] ?? { x: -NODE_STEP_X, y: 0 })
  return findFreeSpot(graph, snapToGrid(rightmost.x + NODE_STEP_X), snapToGrid(rightmost.y))
}

export interface AddNodeOptions {
  /** Wire the new node from this port (inserting into the wire when it already leads somewhere). */
  from?: { nodeId: string; port: string }
  /** Drop position; default: next to `from`. */
  at?: { x: number; y: number }
  params?: Record<string, unknown>
}

/** Creates a node of a catalog type (or `end` / `junction`) and adds it. Unknown types leave the graph alone. */
export function addCommandNode(graph: EventGraph, type: string, options: AddNodeOptions = {}, idFn: IdFn = newId): { graph: EventGraph; id: string | null } {
  if (type === GRAPH_START || (!isStructural(type) && !getCommandDef(type))) return { graph, id: null }
  // Nothing leads into an event node: it is never wired after another node.
  const from = getCommandDef(type)?.entry ? undefined : options.from
  const pos = positionForNewNode(graph, from, options.at)
  const node = createGraphNode(type, { params: options.params, x: pos.x, y: pos.y }, idFn)
  const next = addNodeFrom(graph, node, from)
  return next === graph ? { graph, id: null } : { graph: next, id: node.id }
}

// ── deleting / duplicating ───────────────────────────────────────────────────────────────────────

/**
 * Deletes nodes with their wires. With `dissolve` each node with a single output is cut out of its wire
 * instead (flow that went through it now skips it). `start` is never deleted.
 */
export function deleteNodes(graph: EventGraph, ids: readonly string[], dissolve = false): EventGraph {
  if (!dissolve) return removeNodes(graph, ids)
  return ids.reduce((g, id) => dissolveNode(g, id), graph)
}

/** Removes every wire into or out of the given nodes, the data wires too; the nodes stay where they are. */
export function disconnectNodes(graph: EventGraph, ids: readonly string[]): EventGraph {
  const set = new Set(ids)
  let changed = false
  const nodes = graph.nodes.map((n) => {
    const out = Object.fromEntries(Object.entries(n.out).filter(([, to]) => !set.has(n.id) && !set.has(to)))
    if (Object.keys(out).length === Object.keys(n.out).length) return n
    changed = true
    return { ...n, out }
  })
  let next = changed ? { ...graph, nodes } : graph
  for (const e of dataEdgesOf(next)) if (set.has(e.from) || set.has(e.to)) next = unwireData(next, e.to, e.param)
  return next
}

/** Copies the nodes and frames (and the wires between the nodes) 48px down-right; returns the ids of the copies. */
export function duplicateNodes(graph: EventGraph, ids: readonly string[], idFn: IdFn = newId, frameIds: readonly string[] = []): { graph: EventGraph; ids: string[]; frameIds: string[] } {
  const fragment = extractFragment(graph, ids, frameIds)
  if (fragment.nodes.length === 0 && !fragment.frames?.length) return { graph, ids: [], frameIds: [] }
  const xs = [...graph.nodes.filter((n) => fragment.nodes.some((f) => f.id === n.id)).map((n) => n.x), ...graph.frames.filter((f) => frameIds.includes(f.id)).map((f) => f.x)]
  const ys = [...graph.nodes.filter((n) => fragment.nodes.some((f) => f.id === n.id)).map((n) => n.y), ...graph.frames.filter((f) => frameIds.includes(f.id)).map((f) => f.y)]
  return pasteFragment(graph, fragment, { x: snapToGrid(Math.min(...xs) + 48), y: snapToGrid(Math.min(...ys) + 48) }, idFn)
}

// ── clipboard ────────────────────────────────────────────────────────────────────────────────────

const CLIPBOARD_FORMAT = 'elementals/graph-fragment'
let memoryClipboard: GraphFragment | null = null

export function serializeFragment(fragment: GraphFragment): string {
  return JSON.stringify({ format: CLIPBOARD_FORMAT, version: 1, nodes: fragment.nodes, ...(fragment.frames?.length ? { frames: fragment.frames } : {}) })
}

function isKnownNode(n: unknown): n is GraphNode {
  if (!isRecord(n) || typeof n.id !== 'string' || typeof n.type !== 'string') return false
  if (n.type === GRAPH_START) return false
  if (!isStructural(n.type) && !getCommandDef(n.type)) return false
  return isRecord(n.params) && isRecord(n.out) && typeof n.x === 'number' && typeof n.y === 'number'
}

function isKnownFrame(f: unknown): f is GraphFrame {
  return isRecord(f) && typeof f.title === 'string' && typeof f.color === 'string' && ['x', 'y', 'w', 'h'].every((k) => typeof f[k] === 'number')
}

/** Parses clipboard text; null when it is not a list of known nodes (frames may come with them). */
export function parseFragment(text: string): GraphFragment | null {
  try {
    const data = JSON.parse(text) as { format?: unknown; nodes?: unknown; frames?: unknown }
    if (data?.format !== CLIPBOARD_FORMAT || !Array.isArray(data.nodes)) return null
    const frames = Array.isArray(data.frames) ? data.frames : []
    if (data.nodes.length === 0 && frames.length === 0) return null
    if (!data.nodes.every(isKnownNode) || !frames.every(isKnownFrame)) return null
    return frames.length > 0 ? { nodes: data.nodes, frames: frames.map((f) => ({ ...f, id: typeof f.id === 'string' ? f.id : '' })) } : { nodes: data.nodes }
  } catch {
    return null
  }
}

export function setMemoryClipboard(fragment: GraphFragment | null): void {
  memoryClipboard = fragment ? structuredClone(fragment) : null
}

export function getMemoryClipboard(): GraphFragment | null {
  return memoryClipboard ? structuredClone(memoryClipboard) : null
}

/** Writes to the system clipboard (best effort) and always to the in-memory fallback. */
export async function writeFragmentClipboard(fragment: GraphFragment): Promise<void> {
  setMemoryClipboard(fragment)
  try {
    await navigator.clipboard?.writeText(serializeFragment(fragment))
  } catch {
    /* the in-memory copy is enough */
  }
}

/** Reads from the system clipboard, falling back to the in-memory copy. */
export async function readFragmentClipboard(): Promise<GraphFragment | null> {
  try {
    const text = await navigator.clipboard?.readText()
    const parsed = text ? parseFragment(text) : null
    if (parsed) return parsed
  } catch {
    /* permission denied or unsupported */
  }
  return getMemoryClipboard()
}

// ── frames ───────────────────────────────────────────────────────────────────────────────────────

export const FRAME_COLORS = ['#64748b', '#0ea5e9', '#22c55e', '#f59e0b', '#ef4444', '#a855f7']

/** Is the node's box inside the frame? Frame membership is geometric, never stored. */
export function nodeInFrame(node: Pick<GraphNode, 'x' | 'y'>, frame: GraphFrame): boolean {
  const cx = node.x + NODE_WIDTH / 2
  const cy = node.y + NODE_HEIGHT / 2
  return cx >= frame.x && cx <= frame.x + frame.w && cy >= frame.y && cy <= frame.y + frame.h
}

export function nodesInFrame(graph: EventGraph, frameId: string): GraphNode[] {
  const frame = graph.frames.find((f) => f.id === frameId)
  return frame ? graph.nodes.filter((n) => n.type !== GRAPH_START && nodeInFrame(n, frame)) : []
}

/** Wraps the nodes in a new frame (with some padding). */
export function addFrameAround(graph: EventGraph, ids: readonly string[], title = 'Group', idFn: IdFn = newId): { graph: EventGraph; id: string | null } {
  const chosen = graph.nodes.filter((n) => ids.includes(n.id))
  if (chosen.length === 0) return { graph, id: null }
  const pad = 32
  const x = Math.min(...chosen.map((n) => n.x)) - pad
  const y = Math.min(...chosen.map((n) => n.y)) - pad - 24
  const frame: GraphFrame = {
    id: idFn(),
    title,
    color: FRAME_COLORS[graph.frames.length % FRAME_COLORS.length],
    x: snapToGrid(x),
    y: snapToGrid(y),
    w: snapToGrid(Math.max(...chosen.map((n) => n.x + NODE_WIDTH)) + pad - x),
    h: snapToGrid(Math.max(...chosen.map((n) => n.y + NODE_HEIGHT)) + pad - y),
  }
  return { graph: { ...graph, frames: [...graph.frames, frame] }, id: frame.id }
}

export function updateFrame(graph: EventGraph, id: string, patch: Partial<Omit<GraphFrame, 'id'>>): EventGraph {
  if (!graph.frames.some((f) => f.id === id)) return graph
  return { ...graph, frames: graph.frames.map((f) => (f.id === id ? { ...f, ...patch } : f)) }
}

export function removeFrame(graph: EventGraph, id: string): EventGraph {
  return graph.frames.some((f) => f.id === id) ? { ...graph, frames: graph.frames.filter((f) => f.id !== id) } : graph
}

/** Moves a frame and every node inside it by (dx, dy). */
export function moveFrame(graph: EventGraph, id: string, dx: number, dy: number): EventGraph {
  const frame = graph.frames.find((f) => f.id === id)
  if (!frame || (dx === 0 && dy === 0)) return graph
  const inside = new Set(nodesInFrame(graph, id).map((n) => n.id))
  return {
    frames: graph.frames.map((f) => (f.id === id ? { ...f, x: f.x + dx, y: f.y + dy } : f)),
    nodes: graph.nodes.map((n) => (inside.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
  }
}

/** Is the node one the user may delete or copy (everything but `start`)? */
export const isEditableNode = (node: Pick<GraphNode, 'type'>): boolean => node.type !== GRAPH_START

/** Types offered in the palette besides the catalog commands. */
export const STRUCTURAL_PALETTE = [
  { type: GRAPH_END, label: 'End', description: 'Stop the event here.' },
  { type: GRAPH_JUNCTION, label: 'Reroute', description: 'A point to bend a wire around, or the start of a loop.' },
] as const

// ── data wires (docs/phase5-plan.md B4) ──────────────────────────────────────────────────────────

/** Handle ids on the canvas: a data input is `p:<param path>`, a data output `o:<pin id>`. */
export const DATA_IN = 'p:'
export const DATA_OUT = 'o:'

/** One data input of a node: a param that can take a wire. */
export interface DataInput {
  /** Where the value is stored (`text`, `args.amount`). */
  path: string
  label: string
  kind: FieldDef['kind']
}

/**
 * The data inputs of a node: every visible param of one plain value (what `canBindField` allows), and for Call Common Event
 * one per parameter of the called function (`args.<name>`). Event nodes take none (they start runs, nothing resolves there).
 */
export function dataInputsOf(node: Pick<GraphNode, 'type' | 'params'>, calledParams?: readonly FunctionParam[]): DataInput[] {
  const def = getCommandDef(node.type)
  if (!def || def.entry) return []
  const out: DataInput[] = []
  for (const f of def.params) {
    if (f.kind === 'functionArgs') {
      for (const p of calledParams ?? []) out.push({ path: `${f.key}.${p.name}`, label: p.name, kind: fieldOfParam(p).kind })
      continue
    }
    if (!canBindField(f) || !isFieldVisible(f, node.params, def.defaultParams)) continue
    out.push({ path: f.key, label: f.label, kind: f.kind })
  }
  return out
}

/** The pin type a data input reads (for colours and fits). */
export function pinTypeOfField(kind: FieldDef['kind']): PinType {
  switch (kind) {
    case 'number':
      return 'number'
    case 'boolean':
      return 'bool'
    case 'position':
      return 'position'
    case 'target':
      return 'node'
    case 'listValue':
      return 'list'
    case 'anyValue':
    case 'varValue':
      return 'any'
    default:
      return 'text'
  }
}

/**
 * Wires output `out` of node `from` into param `path` of node `to` (replacing what the param held). Refused (graph returned
 * as it is) for unknown nodes, a node wired to itself, an output the source does not have, a param that cannot take a wire,
 * and a wire that would make data nodes read themselves.
 */
export function wireData(graph: EventGraph, from: string, out: string, to: string, path: string, functionParams?: readonly FunctionParam[], calledParams?: readonly FunctionParam[]): EventGraph {
  const source = getNode(graph, from)
  const target = getNode(graph, to)
  if (!source || !target || from === to) return graph
  if (!outputPinsOfNode(source, functionParams).some((p) => p.id === out)) return graph
  if (!dataInputsOf(target, calledParams).some((i) => i.path === path)) return graph
  const first = outputPinsOfNode(source, functionParams)[0]?.id
  const params = setParamAt(target.params, path, pinSource(from, out === first ? undefined : out))
  const next: EventGraph = { ...graph, nodes: graph.nodes.map((n) => (n.id === to ? { ...n, params } : n)) }
  return findDataCycles(next).size > findDataCycles(graph).size ? graph : next
}

/** Cuts the data wire into param `path` of node `to`: a top-level param goes back to its default, a nested one is removed. */
export function unwireData(graph: EventGraph, to: string, path: string): EventGraph {
  const target = getNode(graph, to)
  if (!target || !isPinSource(paramAt(target.params, path))) return graph
  const top = !path.includes('.')
  const fallback = top ? getCommandDef(target.type)?.defaultParams[path] : undefined
  const params = setParamAt(target.params, path, fallback === undefined ? undefined : JSON.parse(JSON.stringify(fallback)))
  return { ...graph, nodes: graph.nodes.map((n) => (n.id === to ? { ...n, params } : n)) }
}

/** The data edge with this canvas id (`d:<to>:<path>`). */
export const findDataEdge = (graph: EventGraph, id: string) => dataEdgesOf(graph).find((e) => e.id === id)

/** What a wired param shows in the form: `Math · Result`. */
export function pinLabel(graph: Pick<EventGraph, 'nodes'>, source: { $pin: string; out?: string }, functionParams?: readonly FunctionParam[]): string {
  const node = graph.nodes.find((n) => n.id === source.$pin)
  if (!node) return '(a node that is gone)'
  const label = node.type === GRAPH_START ? 'On Called' : (getCommandDef(node.type)?.label ?? node.type)
  const pins = outputPinsOfNode(node, functionParams)
  const pin = source.out ? pins.find((p) => p.id === source.out) : pins[0]
  const named = pins.length > 1 || node.type === GRAPH_START ? `${label} · ${pin?.label ?? source.out}` : label
  // What the node holds tells two of a kind apart: "Number 5", "Math • + 2", "Format Text "Hi {name}"".
  const detail = node.type === GRAPH_START ? '' : nodeDetail(node)
  return detail ? `${named} ${detail}` : named
}

const DETAIL_MAX = 32

/** A node's summary when it says more than its label (shortened). */
function nodeDetail(node: GraphNode): string {
  const def = getCommandDef(node.type)
  if (!def) return ''
  const text = summarizeCommand({ id: node.id, type: node.type, params: node.params } as never).trim()
  if (!text || text === def.label) return ''
  return text.length > DETAIL_MAX ? `${text.slice(0, DETAIL_MAX - 1)}…` : text
}

/**
 * Every output a param could be wired to in this graph (the form's "A wire" list): node, pin, label. Labels name the node and
 * what it holds; two that still read the same are numbered in graph order ("Number 5", "Number 5 #2").
 */
export function wireableOutputs(graph: Pick<EventGraph, 'nodes'>, except: string, functionParams?: readonly FunctionParam[]): Array<{ node: string; out: string; label: string; type: PinType }> {
  const outs = graph.nodes.flatMap((n) =>
    n.id === except
      ? []
      : outputPinsOfNode(n, functionParams).map((p, i) => ({ node: n.id, out: i === 0 ? '' : p.id, label: pinLabel(graph, { $pin: n.id, out: i === 0 ? undefined : p.id }, functionParams), type: p.type })),
  )
  return numberRepeats(outs, (o) => o.label, (o, label) => ({ ...o, label }))
}

/** Removes one wire by its canvas id: a flow wire (`from:port`) or a data wire (`d:<to>:<path>`). */
export function removeWire(graph: EventGraph, edgeId: string): EventGraph {
  const data = findDataEdge(graph, edgeId)
  if (data) return unwireData(graph, data.to, data.param)
  const edge = edgesOf(graph).find((e) => e.id === edgeId)
  return edge ? disconnect(graph, edge.from, edge.port) : graph
}
