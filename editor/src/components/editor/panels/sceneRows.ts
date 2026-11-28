// The Scene panel's rows: what each row shows besides its node (connector lines, inherited state), and keeping the
// row objects that did not change so their (memoised) rows skip rendering.

import type { InstanceNode, SceneNode } from '../../../../../shared/sceneTree'

export interface RowInfo {
  node: SceneNode
  /** Depth in the panel: the root row is 0, the map's own nodes 1. */
  depth: number
  /** The last row listed among its siblings (its connector line stops at it). */
  last: boolean
  /** Per level above its parent's: whether that ancestor's line runs on past this row (it has siblings listed below). */
  through: boolean[]
  /** A group above it is hidden. */
  hiddenAbove: boolean
  /** A group or layer above it is locked. */
  lockedAbove: boolean
  /** It y-sorts and from where (own YSort, or followed from above). */
  ySort: false | 'own' | 'inherited'
  /** A Node whose sprites a click on the map picks as one (`pickAsOne`). */
  pictureGroup: boolean
  /** A tiles item or shape of an entity's Area (tinted light blue, like the Area on the map). */
  inArea?: boolean
  /** The z of the Nodes above it, which its own z adds to (schema 9). */
  zAbove?: number
  /** The row is an instance of a scene. */
  instance?: InstanceNode
  /** The row is a node of a scene an instance stands for (dimmed; edits become overrides). */
  owned?: boolean
  /** missing-scene / scene-cycle. */
  problem?: string
}

/** A row's info is the same as before (the row can skip rendering). Nodes keep their identity while unchanged. */
function sameRowInfo(a: RowInfo, b: RowInfo): boolean {
  return (
    a.node === b.node &&
    a.depth === b.depth &&
    a.last === b.last &&
    a.hiddenAbove === b.hiddenAbove &&
    a.lockedAbove === b.lockedAbove &&
    a.ySort === b.ySort &&
    a.pictureGroup === b.pictureGroup &&
    a.inArea === b.inArea &&
    a.zAbove === b.zAbove &&
    a.instance === b.instance &&
    a.owned === b.owned &&
    a.problem === b.problem &&
    a.through.length === b.through.length &&
    a.through.every((t, i) => t === b.through[i])
  )
}

/**
 * The new rows, keeping the previous object of every row whose info did not change: rowInfos makes new objects for
 * every row on any change of the tree, which re-rendered every row (and its context menu) for a one-row edit.
 */
export function reuseRowInfos(prev: readonly RowInfo[], next: RowInfo[]): RowInfo[] {
  if (prev.length === 0) return next
  const byId = new Map(prev.map((r) => [r.node.id, r]))
  let changed = prev.length !== next.length
  const out = next.map((r, i) => {
    const old = byId.get(r.node.id)
    const keep = old && sameRowInfo(old, r) ? old : r
    if (keep !== prev[i]) changed = true
    return keep
  })
  return changed ? out : (prev as RowInfo[])
}
