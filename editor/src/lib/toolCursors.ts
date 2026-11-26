// The mouse cursor of each map tool (lib/canvasTools): small icon cursors drawn from lucide paths (a dark outline under a
// white stroke, so they show on any map), with their hot spot where the tool acts, and a CSS cursor as the fallback.

import type { ActiveTool } from '@/types/editor'

/** A CSS cursor from 24 x 24 SVG path data, `hot` = the pixel that acts. */
function iconCursor(paths: readonly string[], hot: [number, number], fallback: string, extra = ''): string {
  const d = paths.map((p) => `<path d="${p}"/>`).join('')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<g stroke="#111" stroke-width="4">${d}${extra}</g><g stroke="#fff" stroke-width="1.75">${d}${extra}</g></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hot[0]} ${hot[1]}, ${fallback}`
}

const PEN = ['M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z']
const BRUSH = ['m11 10 3 3', 'M6.5 21A3.5 3.5 0 1 0 3 17.5a2.62 2.62 0 0 1-.708 1.792A1 1 0 0 0 3 21z', 'M9.969 17.031 21.378 5.624a1 1 0 0 0-3.002-3.002L6.967 14.031']
const ERASER = ['m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21', 'M22 21H7', 'm5 11 9 9']
const BUCKET = ['m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z', 'm5 2 5 5', 'M2 13h15', 'M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z']
const PIPETTE = ['m2 22 1-1h3l9-9', 'M3 21v-3l9-9', 'm15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z']
const POINTER = ['M3 3l7.1 17 2.5-7.4 7.4-2.5z']
const ANCHOR_RING = ['M12 4v3', 'M12 17v3', 'M4 12h3', 'M17 12h3']
const MOVE = ['M12 2v20', 'm15 19-3 3-3-3', 'm19 9 3 3-3 3', 'M2 12h20', 'm5 9-3 3 3 3', 'm9 5 3-3 3 3']
const HAND = [
  'M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2',
  'M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2',
  'M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8',
  'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15',
]
const GRAB = [
  'M18 11.5V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v1.4',
  'M14 10V8a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2',
  'M10 9.9V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v5',
  'M6 14a2 2 0 0 0-2-2a2 2 0 0 0-2 2',
  'M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-4a8 8 0 0 1-8-8 2 2 0 1 1 4 0',
]
// A small cross (where the corner goes) with a square below it: solid for the tile rectangle, dashed for a shape.
const CORNER = ['M5 1v8', 'M1 5h8']
const SQUARE = '<rect x="10" y="10" width="12" height="12" rx="1"/>'
const DASHED_SQUARE = ['M10 12v-1a1 1 0 0 1 1-1h1', 'M15 10h2', 'M20 10h1a1 1 0 0 1 1 1v1', 'M22 15v2', 'M22 20v1a1 1 0 0 1-1 1h-1', 'M17 22h-2', 'M12 22h-1a1 1 0 0 1-1-1v-1', 'M10 17v-2']

/** Four arrows: the Move tool, and what can be dragged with it. */
export const MOVE_CURSOR = iconCursor(MOVE, [12, 12], 'move')
/** An open hand (the Hand tool, a point that can be grabbed) and a closed one while something is dragged. */
export const HAND_CURSOR = iconCursor(HAND, [12, 12], 'grab')
export const GRABBING_CURSOR = iconCursor(GRAB, [12, 12], 'grabbing')

/** What the canvas shows for each tool while the pointer is over nothing in particular. */
export const TOOL_CURSORS: Record<ActiveTool, string> = {
  move: MOVE_CURSOR,
  anchor: iconCursor(ANCHOR_RING, [12, 12], 'crosshair', '<circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
  pen: iconCursor(PEN, [2, 22], 'crosshair'),
  points: iconCursor(POINTER, [3, 3], 'default', '<rect x="15" y="15" width="6" height="6"/>'),
  rectShape: iconCursor([...CORNER, ...DASHED_SQUARE], [5, 5], 'crosshair'),
  brush: iconCursor(BRUSH, [3, 21], 'crosshair'),
  eraser: iconCursor(ERASER, [4, 18], 'crosshair'),
  rectangle: iconCursor(CORNER, [5, 5], 'crosshair', SQUARE),
  bucket: iconCursor(BUCKET, [20, 22], 'crosshair'),
  picker: iconCursor(PIPETTE, [2, 22], 'crosshair'),
  hand: HAND_CURSOR,
}

/** The cursor of the Pen while it would close the shape (the pointer is on its first point). */
export const PEN_CLOSE_CURSOR = iconCursor(PEN, [2, 22], 'crosshair', '<circle cx="19" cy="19" r="3"/>')
