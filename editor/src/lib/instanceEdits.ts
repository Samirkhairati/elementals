// Editing a tree that holds scene instances. The editor draws and selects the EXPANDED tree (`sceneIndex`), but only the stored
// tree is saved. `routeInstanceEdits` runs any tree edit on both: the stored tree takes it where the nodes are the map's own,
// and what the edit did to nodes an instance owns becomes overrides (`setOverride`) or added nodes of that instance.
// The instance operations of the Scene panel (Make Local, Editable Children, Revert All Overrides, Save Branch as Scene's
// replace-by-instance) are here too. Pure functions over `SceneNode[]`.

import {
  childrenOf,
  insertNode,
  isContainer,
  locate,
  mapTree,
  removeNodes,
  NODE_TYPES,
  updateNode,
  walk,
  type InstanceNode,
  type SceneNode,
} from '../../../shared/sceneTree'
import { expandTree, INSTANCE_FIELDS, makeLocal, overriddenPaths, revertOverride, sceneNodeIdOf, setOverride, type SceneResolver } from '../../../shared/sceneInstance'
import { instanceOf } from '../../../shared/scenes'
import { currentSceneResolver, sceneIndex } from './sceneIndex'

const KEEP = new Set(['id', 'type', 'scene', 'overrides', 'editable', 'added', ...INSTANCE_FIELDS])

// An instance node that an edit written node fields into (a Properties edit of its expanded root): only its own fields stay.
function sanitizeInstances(prev: SceneNode[], next: SceneNode[]): SceneNode[] {
  if (next === prev) return next
  return mapTree(next, (n) => {
    if (n.type !== 'instance') return n
    const extra = Object.keys(n).filter((k) => !KEEP.has(k))
    if (extra.length === 0) return n
    const out: Record<string, unknown> = { ...n }
    for (const k of extra) delete out[k]
    return out as unknown as SceneNode
  })
}

const isSceneOwned = (inst: InstanceNode, id: string) => id === inst.id || id.startsWith(`${inst.id}/`)

/** An edit that tried to remove nodes a scene instance owns (`names`: the topmost ones), which an instance cannot store. */
export interface RefusedRemoval {
  instance: InstanceNode
  names: string[]
}
type RefusalListener = (refused: RefusedRemoval) => void
const refusalListeners = new Set<RefusalListener>()

/**
 * Called whenever an edit tried to remove nodes of a scene instance: like Godot, an instance keeps every node of its
 * scene (only their properties are overridden), so the removal is not kept. The editor shows it as a notice.
 */
export function onInstanceRemovalRefused(listener: RefusalListener): () => void {
  refusalListeners.add(listener)
  return () => refusalListeners.delete(listener)
}

/** A short message for a refused removal. */
export function refusedRemovalText({ instance, names }: RefusedRemoval): string {
  const what = names.length === 1 ? `"${names[0]}"` : `${names.length} of its nodes`
  return `"${instance.name}" is an instance of the scene "${instance.scene}": ${what} cannot be removed here. Change the scene, or Make Local first.`
}

/**
 * `edit` applied to the stored tree `prev` and, for the nodes instances own, to the expanded tree: those changes are kept as
 * overrides and added nodes of the owning instance. Without instances it is just `edit(prev)`.
 */
export function routeInstanceEdits(prev: SceneNode[], edit: (nodes: SceneNode[]) => SceneNode[], resolve: SceneResolver = currentSceneResolver): SceneNode[] {
  const index = sceneIndex(prev)
  if (index.instances.size === 0) return edit(prev)
  const expanded = index.nodes as SceneNode[]
  // The stored tree last: an edit that notes what it made (the ids of copies, a new node to select) notes the stored ones.
  const edited = edit(expanded)
  const raw = edit(prev)
  let result = sanitizeInstances(prev, raw)
  if (edited === expanded) return result
  const before = new Map(walk(expanded).map((e) => [e.node.id, e.node] as const))
  const after = new Map(walk(edited).map((e) => [e.node.id, e.node] as const))
  for (const [instanceId] of index.instances) {
    const stored = locate(result, instanceId)?.node
    if (!stored || stored.type !== 'instance') continue
    let inst: InstanceNode = stored
    const storedAdded = new Map<string, SceneNode>()
    for (const list of Object.values(inst.added ?? {})) for (const e of walk(list)) storedAdded.set(e.node.id, e.node)
    const restore = (n: SceneNode): SceneNode => {
      const kept = storedAdded.get(n.id)
      if (kept && kept.type === 'instance') return kept
      if (!isContainer(n)) return n
      return { ...n, children: childrenOf(n).map(restore) } as SceneNode
    }
    // Scene nodes the edit removed (the topmost of them): an instance cannot store that, the edit keeps them.
    const lost: string[] = []
    for (const [id, node0] of before) {
      if (index.owners.get(id) !== instanceId || !isSceneOwned(inst, id) || after.has(id)) continue
      const parent = locate(expanded, id)?.parent
      if (!parent || after.has(parent.id)) lost.push(node0.name || NODE_TYPES[node0.type]?.label || node0.type)
    }
    if (lost.length > 0) for (const listener of refusalListeners) listener({ instance: stored, names: lost })
    const added: Record<string, SceneNode[]> = { ...(inst.added ?? {}) }
    let addedChanged = false
    for (const [id, node0] of before) {
      if (index.owners.get(id) !== instanceId || !isSceneOwned(inst, id)) continue
      const node1 = after.get(id)
      if (!node1 || node1 === node0) continue
      inst = setOverride(inst, node1, resolve)
      if (isContainer(node1) && childrenOf(node1) !== childrenOf(node0)) {
        const key = sceneNodeIdOf(inst, id, resolve)
        if (key === undefined) continue
        const mine = childrenOf(node1).filter((c) => !isSceneOwned(inst, c.id)).map(restore)
        const had = added[key] ?? []
        if (JSON.stringify(mine) !== JSON.stringify(had)) {
          if (mine.length > 0) added[key] = mine
          else delete added[key]
          addedChanged = true
        }
      }
    }
    if (addedChanged) {
      const { added: _old, ...rest } = inst
      inst = Object.keys(added).length > 0 ? { ...rest, added } : (rest as InstanceNode)
    }
    if (inst !== stored) {
      const final = inst
      result = updateNode(result, instanceId, () => final)
    }
  }
  return result
}

// ── instance operations ─────────────────────────────────────────────────────────────────────────

/** Editable Children on or off for an instance. */
export const setEditable = (nodes: SceneNode[], id: string, editable: boolean): SceneNode[] =>
  updateNode(nodes, id, (n) => {
    if (n.type !== 'instance' || (n.editable === true) === editable) return n
    const { editable: _e, ...rest } = n
    return editable ? { ...rest, editable: true } : (rest as InstanceNode)
  })

/**
 * The instance that owns the (expanded) node `id` with its override of these properties removed (`paths`, dot separated:
 * `x`, `components.Movement.speed`; none = every override of the node), so they show the scene's values again. Run it on
 * the stored tree: where `id` is not an instance's node (an expanded tree, a plain node) the same tree comes back.
 */
export function revertNodeOverrides(nodes: SceneNode[], id: string, paths?: readonly string[], resolve: SceneResolver = currentSceneResolver): SceneNode[] {
  const index = sceneIndex(nodes)
  const instanceId = index.owners.get(id)
  const instance = instanceId ? index.instances.get(instanceId) : undefined
  if (!instance) return nodes
  let next = instance
  for (const path of paths && paths.length > 0 ? paths : [undefined]) next = revertOverride(next, id, resolve, path)
  return next === instance ? nodes : updateNode(nodes, instance.id, () => next)
}

/** What the Properties panel needs of the overrides of a node of an instance: its overridden property paths. */
export function overriddenPathsOf(nodes: readonly SceneNode[], id: string, resolve: SceneResolver = currentSceneResolver): string[] {
  const index = sceneIndex(nodes as SceneNode[])
  const instanceId = index.owners.get(id)
  const instance = instanceId ? index.instances.get(instanceId) : undefined
  return instance ? overriddenPaths(instance, id, resolve) : []
}

/** The instance without any override or added node. */
export const revertAllOverrides = (nodes: SceneNode[], id: string): SceneNode[] =>
  updateNode(nodes, id, (n) => {
    if (n.type !== 'instance' || (!n.overrides && !n.added)) return n
    const { overrides: _o, added: _a, ...rest } = n
    return rest as InstanceNode
  })

/**
 * An instance turned into plain nodes (Make Local): its expansion with the overrides baked in, fresh ids, in the instance's place.
 * The copy remembers the scene (`prefab`) so Update Scene can write it back.
 */
export function makeInstanceLocal(nodes: SceneNode[], id: string, newId: () => string, resolve: SceneResolver = currentSceneResolver): SceneNode[] {
  const at = locate(nodes, id)
  if (!at || at.node.type !== 'instance') return nodes
  const local = makeLocal(at.node, resolve, newId)
  const linked = (local.type === 'group' || local.type === 'entity' ? { ...local, prefab: at.node.scene } : local) as SceneNode
  return replaceNode(nodes, id, linked)
}

/** `id` replaced by `node` (same parent, same place); the same tree when the placement rules refuse it. */
export function replaceNode(nodes: SceneNode[], id: string, node: SceneNode): SceneNode[] {
  const at = locate(nodes, id)
  if (!at) return nodes
  const without = removeNodes(nodes, [id])
  const next = insertNode(without, at.parent?.id ?? null, node, at.index)
  return next === without ? nodes : next
}

/** The branch `id` replaced by an instance of `sceneId` standing where the branch's anchor was (Save Branch as Scene). */
export function replaceWithInstance(nodes: SceneNode[], id: string, sceneId: string, newId: () => string): SceneNode[] {
  const at = locate(nodes, id)
  if (!at) return nodes
  const anchor = 'x' in at.node && typeof at.node.x === 'number' ? { x: at.node.x, y: (at.node as { y?: number }).y ?? 0 } : { x: 0, y: 0 }
  const rotation = (at.node as { rotation?: number }).rotation
  const instance: InstanceNode = { ...instanceOf(sceneId, newId(), at.node.name, anchor.x, anchor.y), ...(rotation ? { rotation } : {}), }
  return replaceNode(nodes, id, instance)
}

/** Every instance of the scene (any depth of the stored tree). */
export const instancesOfScene = (nodes: readonly SceneNode[], sceneId: string): InstanceNode[] =>
  walk(nodes).flatMap((e) => (e.node.type === 'instance' && e.node.scene === sceneId ? [e.node] : []))

/** Whether the stored tree's instances have problems (missing scene, cycle). */
export const treeInstanceProblems = (nodes: readonly SceneNode[], resolve: SceneResolver = currentSceneResolver) => expandTree(nodes, resolve).problems
