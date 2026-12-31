// The map tools (like a paint program's tool bar): which tools make sense for the selected node, which one is in use for
// each kind of node, and what each tool is. The tool in use is remembered per kind of node, so picking a tile layer brings
// back the brush and picking a Node brings back Move. The choice lives in a small store outside React (the Scene and
// Collision panels pick tools without going through the editor context).

import { useSyncExternalStore } from 'react'
import type { ActiveTool } from '@/types/editor'
import { isCellLayer } from '../../../shared/sceneTree'
import { entityOf, nodeOf, type SceneIndex } from './sceneIndex'

/**
 * The kind of thing the tools work on: a tile layer, a collision layer (or an entity's Area), an entity's StaticBody (one
 * shape, no tiles), an entity's polygon collider, a Vegetation's area, or nodes.
 */
export type ToolContext = 'tiles' | 'collision' | 'body' | 'shape' | 'scatter' | 'node'

/** The tools each context offers, in toolbar order. */
export const CONTEXT_TOOLS: Record<ToolContext, readonly ActiveTool[]> = {
  tiles: ['brush', 'line', 'eraser', 'rectangle', 'bucket', 'picker', 'hand'],
  collision: ['move', 'resize', 'points', 'pen', 'rectShape', 'brush', 'line', 'eraser', 'rectangle', 'bucket', 'hand'],
  body: ['move', 'resize', 'points', 'pen', 'rectShape', 'hand'],
  shape: ['move', 'points', 'pen', 'hand'],
  scatter: ['move', 'resize', 'points', 'pen', 'rectShape', 'brush', 'line', 'eraser', 'rectangle', 'bucket', 'hand'],
  node: ['move', 'anchor', 'hand'],
}

/** The tool a context starts with: selecting a collision layer never starts painting by itself; a new Vegetation is there to be painted. */
export const DEFAULT_TOOLS: Readonly<Record<ToolContext, ActiveTool>> = { tiles: 'brush', collision: 'move', body: 'move', shape: 'pen', scatter: 'brush', node: 'move' }

/** What the toolbar says about each context (the label of its tool group). */
export const CONTEXT_LABELS: Record<ToolContext, string> = {
  tiles: 'Tile tools',
  collision: 'Collision tools',
  body: 'StaticBody tools',
  shape: 'Collider tools',
  scatter: 'Vegetation tools',
  node: 'Node tools',
}

const PAINT_TOOLS: ReadonlySet<ActiveTool> = new Set(['brush', 'line', 'eraser', 'rectangle', 'bucket'])
const SHAPE_TOOLS: ReadonlySet<ActiveTool> = new Set(['move', 'resize', 'points', 'pen', 'rectShape'])

/** Tools that write tiles into the active layer. */
export const isPaintTool = (tool: ActiveTool): boolean => PAINT_TOOLS.has(tool)
/** Tools the collision shape editor answers to (with a collision layer active or a collider drawn on the map). */
export const isShapeTool = (tool: ActiveTool): boolean => SHAPE_TOOLS.has(tool)
/** Paint modes (stamp / continuous / random) change what these tools put down. */
export const usesPaintMode = (tool: ActiveTool): boolean => tool === 'brush' || tool === 'line' || tool === 'rectangle' || tool === 'bucket'

/**
 * The context of the selection: a polygon collider being drawn on the map wins, then the node the inspectors show (an
 * entity, a Look, a Node, a sprite → nodes), then the active layer (a tile layer → tiles, a collision layer or one of its
 * items → collision, and so is an entity's Area). Nothing selected is the map: nodes.
 */
export function toolContextOf(index: SceneIndex, primaryId: string | null, activeLayerId: string | null, colliderEditing: boolean): ToolContext {
  if (colliderEditing) return 'shape'
  // An entity's Area is edited with the collision tools, like the map's StaticBody; its own StaticBody with the shape ones.
  const target = nodeOf(index, activeLayerId)?.type
  if (target === 'area') return 'collision'
  if (target === 'body') return 'body'
  const primary = nodeOf(index, primaryId)
  if (primary && (primary.type === 'look' || entityOf(index, primary.id))) return 'node'
  const layer = nodeOf(index, activeLayerId)
  if (!layer) return 'node'
  if (layer.type === 'collision') return 'collision'
  if (layer.type === 'scatter') return 'scatter'
  if (isCellLayer(layer)) return 'tiles'
  return 'node'
}

/** The tool for a context: the remembered one when that context offers it, else its default. */
export function toolIn(tools: Readonly<Record<ToolContext, ActiveTool>>, context: ToolContext): ActiveTool {
  const tool = tools[context]
  return CONTEXT_TOOLS[context].includes(tool) ? tool : DEFAULT_TOOLS[context]
}

// ── the store ────────────────────────────────────────────────────────────────────────────────────

let tools: Readonly<Record<ToolContext, ActiveTool>> = DEFAULT_TOOLS
const listeners = new Set<() => void>()

export const canvasToolStore = {
  get: (): Readonly<Record<ToolContext, ActiveTool>> => tools,
  /** Uses `tool` in `context` from now on; a tool the context does not offer is ignored. */
  set(context: ToolContext, tool: ActiveTool) {
    if (!CONTEXT_TOOLS[context].includes(tool) || tools[context] === tool) return
    tools = { ...tools, [context]: tool }
    listeners.forEach((l) => l())
  },
  /** Back to the defaults (tests). */
  reset() {
    tools = DEFAULT_TOOLS
    listeners.forEach((l) => l())
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

/** The tool remembered for each context; re-renders when one changes. */
export function useCanvasTools(): Readonly<Record<ToolContext, ActiveTool>> {
  return useSyncExternalStore(canvasToolStore.subscribe, canvasToolStore.get, canvasToolStore.get)
}

// ── what the toolbar shows for each tool ─────────────────────────────────────────────────────────

export interface ToolInfo {
  label: string
  /** The shortcut action that picks it (lib/shortcuts). */
  shortcut: string
  /** One line on what a click / drag does with it (the button's tooltip). */
  hint: string
}

export const TOOL_INFO: Record<ActiveTool, ToolInfo> = {
  move: { label: 'Move', shortcut: 'tool.move', hint: 'Pick and drag what you click (Shift: keep to one axis); arrow keys move the picked thing (Shift: further)' },
  anchor: { label: 'Move anchor', shortcut: 'tool.anchor', hint: 'Drag a Node or entity anchor without moving what it holds (the same as Alt + drag)' },
  pen: { label: 'Pen', shortcut: 'tool.pen', hint: 'Draw a shape: click to add points, click the first point to close it, double-click or Enter to end a line' },
  resize: { label: 'Resize', shortcut: 'tool.resize', hint: 'Drag a handle of the picked rectangle shape to move its edges (the magnet puts them on grid lines); other shapes only show their box' },
  points: { label: 'Edit points', shortcut: 'tool.points', hint: 'Drag a point to move it, Alt+click a point to remove it, double-click an edge to add one' },
  rectShape: { label: 'Rectangle shape', shortcut: 'tool.rectShape', hint: 'Drag to draw a rectangle shape (Shift: a square; the magnet puts its corners on grid lines)' },
  brush: { label: 'Brush', shortcut: 'tool.brush', hint: 'Paint the picked tiles' },
  line: { label: 'Line', shortcut: 'tool.line', hint: 'Drag a straight line of the picked tiles (a pattern repeats along it; a terrain joins along it)' },
  eraser: { label: 'Eraser', shortcut: 'tool.eraser', hint: 'Erase tiles' },
  rectangle: { label: 'Rectangle fill', shortcut: 'tool.rectangle', hint: 'Drag a rectangle to fill it' },
  bucket: { label: 'Paint bucket', shortcut: 'tool.bucket', hint: 'Fill the connected area' },
  picker: { label: 'Tile picker', shortcut: 'tool.picker', hint: 'Click a tile to pick it for the brush (a right-drag picks an area)' },
  hand: { label: 'Hand', shortcut: 'tool.hand', hint: 'Drag to pan the view (Space + drag does it with any tool)' },
}
