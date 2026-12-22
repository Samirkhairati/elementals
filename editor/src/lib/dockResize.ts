// What happens to the dock's columns when the window (or the main sidebar) changes size: the columns left and right of the
// canvas keep their width and the canvas takes the difference, like a code editor. Dockview itself scales every column.

export interface ColumnRect {
  left: number
  right: number
}

/** The index of the group standing for the column left / right of the canvas (null: none, or the canvas is the edge). */
export interface SideColumns {
  left: number | null
  right: number | null
}

const SLACK = 2

/**
 * The columns beside the canvas. Null when the dock is not one canvas with at most one column on each side (a layout the
 * author built): then the columns scale as Dockview does it.
 */
export function sideColumns(canvas: ColumnRect, groups: readonly ColumnRect[]): SideColumns | null {
  const out: SideColumns = { left: null, right: null }
  if (canvas.right - canvas.left <= 0) return null
  for (const [i, g] of groups.entries()) {
    if (g.right - g.left <= 0) continue
    const side = g.right <= canvas.left + SLACK ? 'left' : g.left >= canvas.right - SLACK ? 'right' : null
    if (!side) continue
    const seen = out[side]
    if (seen === null) out[side] = i
    else if (Math.abs(groups[seen].left - g.left) > SLACK || Math.abs(groups[seen].right - g.right) > SLACK) return null
  }
  return out.left === null && out.right === null ? null : out
}

/** The most of the dock's width both side columns may take together before they shrink (more when they already do). */
const MAX_SIDES = 0.6

/**
 * The widths the side columns get in a dock `total` wide. `wanted` is what the author last set, so a window made small and
 * wide again gives the columns their width back; `share` is the part of the dock they take now (0..1).
 */
export function keptWidths(wanted: readonly [number, number], total: number, share: number): [number, number] {
  const sum = wanted[0] + wanted[1]
  const most = total * Math.max(MAX_SIDES, Math.min(0.95, share))
  const scale = sum > most ? most / sum : 1
  return [Math.round(wanted[0] * scale), Math.round(wanted[1] * scale)]
}
