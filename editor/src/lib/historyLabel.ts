// What a step of the open map is called in the History panel: the difference between two of its trees, said in a few words
// ("Paint Ground", "Move Pine", "Delete 3 nodes"). Worked out only when somebody looks. Pure.

import { NODE_TYPES } from '../../../shared/nodeTypes'
import { walk, type SceneNode } from '../../../shared/sceneTree'
import type { HistorySnapshot } from './history'

interface Placed {
  node: SceneNode
  parent: string
}

const placesOf = (nodes: readonly SceneNode[]): Map<string, Placed> => new Map(walk(nodes).map(({ node, ancestors }) => [node.id, { node, parent: ancestors[ancestors.length - 1]?.id ?? '' }]))

/** A node without what it holds: what a change of itself is. */
const own = (node: SceneNode): Record<string, unknown> => {
  const { children: _c, collapsed: _o, ...rest } = node as SceneNode & { children?: unknown; collapsed?: unknown }
  return rest
}
const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b)
const nameOf = (node: SceneNode): string => node.name || NODE_TYPES[node.type].label

/** What a changed field of a node is called. */
const FIELDS: Record<string, string> = {
  z: 'z-index',
  ySort: 'Y Sort',
  flipX: 'flip',
  flipY: 'flip',
  originX: 'origin',
  originY: 'origin',
  cellSize: 'cell size',
  recipe: 'plants',
  vars: 'variables',
  pickAsOne: 'Pick as one',
  graphicId: 'picture',
  assetId: 'picture',
  mapLook: 'look',
}

function changeOf(a: SceneNode, b: SceneNode): string {
  const from = own(a)
  const to = own(b)
  const keys = [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((k) => !same(from[k], to[k]))
  const name = nameOf(b)
  if (keys.length === 0) return ''
  if (keys.includes('name')) return `Rename ${nameOf(a)} to ${name}`
  if (keys.includes('data')) {
    const count = (n: Record<string, unknown>) => Object.keys((n.data as object | undefined) ?? {}).length
    return `${count(to) < count(from) ? 'Erase on' : 'Paint'} ${name}`
  }
  if (keys.every((k) => k === 'x' || k === 'y' || k === 'cellAnchor')) return `Move ${name}`
  if (keys.includes('points')) return `Edit the shape ${name}`
  if (keys[0] === 'visible') return `${to.visible === false ? 'Hide' : 'Show'} ${name}`
  if (keys[0] === 'locked') return `${to.locked ? 'Lock' : 'Unlock'} ${name}`
  if (keys[0] === 'rotation') return `Turn ${name}`
  if (keys.includes('scale')) return `Scale ${name}`
  if (keys[0] === 'components') {
    const had = (from.components ?? {}) as Record<string, unknown>
    const has = (to.components ?? {}) as Record<string, unknown>
    const kinds = [...new Set([...Object.keys(had), ...Object.keys(has)])].filter((k) => !same(had[k], has[k]))
    const kind = kinds.find((k) => k !== 'Transform') ?? kinds[0] ?? 'components'
    if (kind in has && !(kind in had)) return `Add ${kind} to ${name}`
    if (kind in had && !(kind in has)) return `Remove ${kind} from ${name}`
    return `Change ${kind} of ${name}`
  }
  return `Change ${FIELDS[keys[0]] ?? keys[0]} of ${name}`
}

const some = (verb: string, nodes: readonly SceneNode[]): string => (nodes.length === 1 ? `${verb} ${nameOf(nodes[0])}` : `${verb} ${nodes.length} nodes`)

/** The step from `before` to `after`. */
export function describeStep(before: HistorySnapshot, after: HistorySnapshot): string {
  if (before.size?.width !== after.size?.width || before.size?.height !== after.size?.height) return `Resize to ${after.size?.width} × ${after.size?.height} tiles`
  const a = placesOf(before.nodes)
  const b = placesOf(after.nodes)
  // (only the topmost of a branch that came or went is named)
  const made = [...b.values()].filter(({ node, parent }) => !a.has(node.id) && (!parent || a.has(parent))).map((p) => p.node)
  const gone = [...a.values()].filter(({ node, parent }) => !b.has(node.id) && (!parent || b.has(parent))).map((p) => p.node)
  const changed: [SceneNode, SceneNode][] = []
  const moved: SceneNode[] = []
  for (const [id, { node, parent }] of b) {
    const old = a.get(id)
    if (!old) continue
    if (old.parent !== parent) moved.push(node)
    if (old.node !== node && !same(own(old.node), own(node))) changed.push([old.node, node])
  }
  if (made.length > 0 && gone.length === 0) {
    if (made.length === 1 && made[0].type === 'group' && moved.length > 0) return `Group ${moved.length} nodes`
    return some('Add', made)
  }
  if (gone.length > 0 && made.length === 0) return moved.length > 0 ? `Ungroup ${nameOf(gone[0])}` : some('Delete', gone)
  if (made.length > 0) return some('Replace', gone)
  if (moved.length > 0) return some('Move in the tree:', moved)
  if (changed.length === 1) return changeOf(...changed[0])
  if (changed.length > 1) {
    // A Node that moves carries what it holds: the outermost one names the step.
    const first = changeOf(...changed[0])
    if (changed.every((c) => changeOf(...c).startsWith('Move '))) {
      const ids = new Set(changed.map(([, n]) => n.id))
      const tops = changed.filter(([, n]) => !ids.has(b.get(n.id)?.parent ?? '')).map(([, n]) => n)
      return some('Move', tops)
    }
    return `${first} and ${changed.length - 1} more`
  }
  if (!same(before.doc, after.doc)) return 'Change the map settings'
  return 'Reorder nodes'
}
