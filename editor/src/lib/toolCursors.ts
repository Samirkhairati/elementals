// The mouse cursor of each map tool (lib/canvasTools): the system's own cursors, at the system's size. The canvas sets
// them on the stage's container; `.konvajs-content` inherits them (index.css keeps that rule outside Tailwind's layers).

import type { ActiveTool } from '@/types/editor'

/** Move, and what can be dragged with it. */
export const MOVE_CURSOR = 'move'
/** The Hand tool (and a point that can be grabbed), and the closed hand while something is dragged. */
export const HAND_CURSOR = 'grab'
export const GRABBING_CURSOR = 'grabbing'

/** What the canvas shows for each tool while the pointer is over nothing in particular. */
export const TOOL_CURSORS: Record<ActiveTool, string> = {
  move: MOVE_CURSOR,
  anchor: 'crosshair',
  pen: 'crosshair',
  resize: 'default',
  points: 'default',
  rectShape: 'crosshair',
  brush: 'crosshair',
  eraser: 'crosshair',
  rectangle: 'crosshair',
  bucket: 'crosshair',
  picker: 'crosshair',
  hand: HAND_CURSOR,
}

/** The cursor of the Pen while it would close the shape (the pointer is on its first point). */
export const PEN_CLOSE_CURSOR = 'pointer'
