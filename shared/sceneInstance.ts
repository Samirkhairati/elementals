// Instances: a node that stands for a whole scene (shared/scenes.ts), Godot's "instanced scene". `expandInstance` builds the
// subtree an Instance stands for; the editor draws, validates and exports that, never the Instance itself (docs/maps.md
// "Scenes and instances"). Pure; no DOM or Node imports; type-strippable.
//
// Ids: the expansion's root has the instance's id; every other node `<instance id>/<scene node id>` (a nested instance
// nests the prefix: `a/b/c`), so an expanded id is stable for as long as the instance and the scene node are. A reference
// to a scene node inside the scene's own nodes (event targets, On Signal senders, a collision cell's tiles item...) is an
// exact-string match of a scene node id and is mapped to the new id.
//
// `overrides` is a sparse deep patch per scene node id (the id as the scene's expansion has it: a node of a nested
// instance is `<inner id>/<its scene node id>`): only the properties that differ. A value of `null` removes a property.
// `added` holds nodes the author put under the scene's nodes: scene node id -> nodes; they keep their own (the map's) ids
// and are not remapped.

import type { InstanceNode, SceneNode } from './sceneTree.ts'
import { childrenOf, isContainer, isModifier, nodeAnchor, rotateSubtree, translateSubtree, walk, withoutMapOnly } from './sceneTree.ts'
import type { SceneFile } from './scenes.ts'
import { isRecord } from './engine/util.ts'
import { withDerivedFree } from './engine/placement.ts'

/** Finds a scene by id (undefined: there is none). The same object must come back while the scene is unchanged (caches). */
export type SceneResolver = (sceneId: string) => SceneFile | undefined

export type InstanceProblemCode = 'missing-scene' | 'scene-cycle'

export interface InstanceProblem {
  code: InstanceProblemCode
  /** The id (in the expanded tree) of the instance with the problem. */
  nodeId: string
  /** The scene it points at. */
  scene: string
  message: string
}

export interface Expansion {
  /** The instance's subtree: the scene's root with the anchor, the overrides and the added nodes applied. */
  node: SceneNode
  problems: InstanceProblem[]
}

/** A sparse patch of a node's properties (`null` removes one). */
export type NodePatch = Record<string, unknown>

/** The fields of an Instance node itself (the others of an expanded root are the scene root's or overrides). */
export const INSTANCE_FIELDS: readonly string[] = ['name', 'visible', 'locked', 'groups', 'x', 'y', 'rotation']
const NOT_PATCHABLE: ReadonlySet<string> = new Set(['id', 'type', 'children'])

const NO_NODES: readonly SceneNode[] = []

// ── scene resolution with dependency tracking ───────────────────────────────────────────────────────

interface Ctx {
  resolve: SceneResolver
  /** Every scene looked up, with what the resolver answered (a cache entry is valid while it still answers the same). */
  deps: Map<string, SceneFile | undefined>
  problems: InstanceProblem[]
}

const lookup = (ctx: Ctx, id: string): SceneFile | undefined => {
  const file = ctx.resolve(id)
  ctx.deps.set(id, file)
  return file
}

const emptyNode = (instance: InstanceNode): SceneNode => ({
  id: instance.id,
  type: 'group',
  name: instance.name,
  x: instance.x ?? 0,
  y: instance.y ?? 0,
  ...(instance.visible === false ? { visible: false } : {}),
  ...(instance.locked ? { locked: true } : {}),
  children: [],
})

// ── patches ─────────────────────────────────────────────────────────────────────────────────────────

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b)

/** `node` with `patch` applied: records merge deeply, anything else (arrays too) is replaced, `null` removes. Same node for an empty patch. */
export function applyPatch<T extends SceneNode>(node: T, patch: NodePatch | undefined): T {
  if (!patch) return node
  const out: Record<string, unknown> = { ...node }
  let changed = false
  for (const [key, value] of Object.entries(patch)) {
    if (NOT_PATCHABLE.has(key)) continue
    const merged = mergeValue(out[key], value)
    if (merged === undefined) {
      if (key in out) {
        delete out[key]
        changed = true
      }
    } else if (!same(merged, out[key])) {
      out[key] = merged
      changed = true
    }
  }
  return changed ? (out as unknown as T) : node
}

// The patched value; undefined = removed.
function mergeValue(base: unknown, patch: unknown): unknown {
  if (patch === null) return undefined
  if (isRecord(patch) && !Array.isArray(patch) && isRecord(base) && !Array.isArray(base)) {
    const out: Record<string, unknown> = { ...base }
    for (const [k, v] of Object.entries(patch)) {
      const merged = mergeValue(out[k], v)
      if (merged === undefined) delete out[k]
      else out[k] = merged
    }
    return out
  }
  return patch
}

/** The sparse patch that turns `base` into `edited` (own fields only, not `id`, `type` or `children`); undefined when they are the same. */
export function diffOverride(base: SceneNode, edited: SceneNode): NodePatch | undefined {
  const patch = diffRecords(base as unknown as Record<string, unknown>, edited as unknown as Record<string, unknown>, true)
  return patch && Object.keys(patch).length > 0 ? patch : undefined
}

function diffRecords(a: Record<string, unknown>, b: Record<string, unknown>, top: boolean): NodePatch | undefined {
  const patch: NodePatch = {}
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (top && NOT_PATCHABLE.has(key)) continue
    const av = a[key]
    const bv = b[key]
    if (bv === undefined) {
      if (av !== undefined) patch[key] = null
      continue
    }
    if (av === undefined) {
      patch[key] = bv
      continue
    }
    if (isRecord(av) && !Array.isArray(av) && isRecord(bv) && !Array.isArray(bv)) {
      const inner = diffRecords(av, bv, false)
      if (inner && Object.keys(inner).length > 0) patch[key] = inner
    } else if (!same(av, bv)) patch[key] = bv
  }
  return patch
}

// ── ids and references ──────────────────────────────────────────────────────────────────────────────

// A copy of the node whose id and every exact-string reference of a local id is mapped (children recursed; `name` is text).
function remapNode(node: SceneNode, ids: ReadonlyMap<string, string>): SceneNode {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node)) {
    if (key === 'id') out.id = ids.get(node.id) ?? node.id
    else if (key === 'children') out.children = (value as SceneNode[]).map((c) => remapNode(c, ids))
    else if (key === 'type' || key === 'name') out[key] = value
    else out[key] = remapValue(value, ids)
  }
  return out as unknown as SceneNode
}

function remapValue(value: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') return ids.get(value) ?? value
  if (Array.isArray(value)) {
    let changed = false
    const out = value.map((v) => {
      const m = remapValue(v, ids)
      if (m !== v) changed = true
      return m
    })
    return changed ? out : value
  }
  if (isRecord(value)) {
    let changed = false
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      const m = remapValue(v, ids)
      if (m !== v) changed = true
      out[k] = m
    }
    return changed ? out : value
  }
  return value
}

/** An entity moved by the anchor keeps its Transform component in step (and its derived `free`), as moving one in the editor does. */
export function syncTransforms(node: SceneNode): SceneNode {
  let out: SceneNode = node
  if (node.type === 'entity') {
    const t = isRecord(node.components?.Transform) ? node.components.Transform : undefined
    const synced = t && (t.x !== node.x || t.y !== node.y) ? { ...node, components: { ...node.components, Transform: { ...t, x: node.x, y: node.y } } } : node
    out = withDerivedFree(synced)
  }
  if (!isContainer(out)) return out
  const children = childrenOf(out).map(syncTransforms)
  return children.some((c, i) => c !== childrenOf(out)[i]) ? ({ ...out, children } as SceneNode) : out
}

// ── expansion ───────────────────────────────────────────────────────────────────────────────────────

// Replaces every Instance in a list by its expansion (children of containers too); the same list when there is none.
function expandList(list: readonly SceneNode[], ctx: Ctx, stack: readonly string[], idPrefix: string): SceneNode[] {
  let changed = false
  const out = list.map((node) => {
    if (node.type === 'instance') {
      changed = true
      return expandOne(node, ctx, stack, idPrefix)
    }
    if (!isContainer(node)) return node
    const kids = childrenOf(node)
    const inner = expandList(kids, ctx, stack, idPrefix)
    if (inner === (kids as SceneNode[])) return node
    changed = true
    return { ...node, children: inner } as SceneNode
  })
  return changed ? out : (list as SceneNode[])
}

// The scene's tree in the scene's own ids, its nested instances expanded (ids `<inner id>/...`). A map scene leaves what only a
// map has (its terrain, plugin layers) behind (shared/mapScene.ts).
function sceneLocalTree(sceneId: string, file: SceneFile, ctx: Ctx, stack: readonly string[]): SceneNode {
  const nextStack = [...stack, sceneId]
  return expandList(file.level ? withoutMapOnly([withoutOwnLook(file.root)]) : [file.root], ctx, nextStack, '')[0]
}

function expandOne(instance: InstanceNode, ctx: Ctx, stack: readonly string[], idPrefix: string): SceneNode {
  const shown = `${idPrefix}${instance.id}`
  const file = lookup(ctx, instance.scene)
  if (!file) {
    ctx.problems.push({ code: 'missing-scene', nodeId: shown, scene: instance.scene, message: `Scene "${instance.scene}" does not exist` })
    return emptyNode(instance)
  }
  if (stack.includes(instance.scene)) {
    ctx.problems.push({ code: 'scene-cycle', nodeId: shown, scene: instance.scene, message: `Scene "${instance.scene}" instances itself (${[...stack, instance.scene].join(' > ')})` })
    return emptyNode(instance)
  }
  // Problems of the scene's own nested instances name them by their id inside this instance.
  const inner: Ctx = { resolve: ctx.resolve, deps: ctx.deps, problems: [] }
  const local = sceneLocalTree(instance.scene, file, inner, stack)
  for (const p of inner.problems) ctx.problems.push({ ...p, nodeId: p.nodeId === local.id ? shown : `${shown}/${p.nodeId}` })
  return build(instance, local, ctx, stack)
}

// The scene's local tree with the instance's overrides, anchor and added nodes: what the instance stands for.
function build(instance: InstanceNode, local: SceneNode, ctx: Ctx, stack: readonly string[]): SceneNode {
  // 1. Overrides, in the scene's ids.
  const overrides = instance.overrides ?? {}
  const patched = Object.keys(overrides).length > 0 ? patchTree(local, overrides) : local
  // 2. Ids: the root is the instance, the rest `<instance id>/<scene id>`; references follow.
  const ids = new Map<string, string>()
  for (const { node } of walk([patched])) ids.set(node.id, node.id === patched.id ? instance.id : `${instance.id}/${node.id}`)
  let root = remapNode(patched, ids)
  // 3. The anchor: the scene is built around (0, 0); turn it, then move it.
  if (instance.rotation && nodeAnchor(root)) root = rotateSubtree(root, instance.rotation)
  const dx = instance.x ?? 0
  const dy = instance.y ?? 0
  if ((dx !== 0 || dy !== 0) && nodeAnchor(root)) root = translateSubtree(root, dx, dy)
  root = syncTransforms(root)
  // 4. The instance's own name, eye, lock and groups.
  const extra: Record<string, unknown> = { name: instance.name }
  if (instance.visible === false) extra.visible = false
  if (instance.locked) extra.locked = true
  const groups = [...new Set([...(root.groups ?? []), ...(instance.groups ?? [])])]
  if (groups.length > 0) extra.groups = groups
  root = { ...root, ...extra } as SceneNode
  // 5. Added nodes (the map's own ids; their instances expand too), appended under the node they were added to.
  const added = instance.added
  if (added && Object.keys(added).length > 0) root = withAdded(root, added, ids, ctx, stack)
  return root
}

/** A map placed into another one leaves its own look behind. */
const withoutOwnLook = (root: SceneNode): SceneNode => (childrenOf(root).some(isModifier) ? ({ ...root, children: childrenOf(root).filter((c) => !isModifier(c)) } as SceneNode) : root)

function patchTree(node: SceneNode, overrides: Record<string, NodePatch>): SceneNode {
  const patched = applyPatch(node, overrides[node.id])
  if (!isContainer(patched)) return patched
  const kids = childrenOf(patched)
  const children = kids.map((c) => patchTree(c, overrides))
  return children.some((c, i) => c !== kids[i]) ? ({ ...patched, children } as SceneNode) : patched
}

function withAdded(root: SceneNode, added: Record<string, SceneNode[]>, ids: ReadonlyMap<string, string>, ctx: Ctx, stack: readonly string[]): SceneNode {
  const byNew = new Map<string, SceneNode[]>()
  for (const [local, nodes] of Object.entries(added)) {
    const id = ids.get(local)
    if (id !== undefined && nodes.length > 0) byNew.set(id, nodes)
  }
  const go = (node: SceneNode): SceneNode => {
    const extra = byNew.get(node.id)
    if (!isContainer(node)) return node
    const kids = childrenOf(node).map(go)
    const more = extra ? expandList(extra, ctx, stack, '') : NO_NODES
    // a Look reaches what comes after it: one that was added goes first
    return { ...node, children: [...more.filter(isModifier), ...kids, ...more.filter((n) => !isModifier(n))] } as SceneNode
  }
  return byNew.size > 0 ? go(root) : root
}

// ── caches ──────────────────────────────────────────────────────────────────────────────────────────

interface Cached<T> {
  deps: Map<string, SceneFile | undefined>
  value: T
}
const depsHold = (deps: ReadonlyMap<string, SceneFile | undefined>, resolve: SceneResolver): boolean => {
  for (const [id, file] of deps) if (resolve(id) !== file) return false
  return true
}

const instanceCache = new WeakMap<InstanceNode, Cached<Expansion>>()

/**
 * The subtree an instance stands for (see the top of this file). Cached per instance object: the same `Expansion` comes back
 * while the instance object and every scene it (transitively) uses are the same objects.
 */
export function expandInstance(instance: InstanceNode, resolve: SceneResolver): Expansion {
  const hit = instanceCache.get(instance)
  if (hit && depsHold(hit.deps, resolve)) return hit.value
  const ctx: Ctx = { resolve, deps: new Map(), problems: [] }
  const node = expandOne(instance, ctx, [], '')
  const value: Expansion = { node, problems: ctx.problems }
  instanceCache.set(instance, { deps: ctx.deps, value })
  return value
}

/** What the tree is once every instance is expanded. */
export interface ExpandedTree {
  /** The tree with each instance replaced by its expansion (the same array when there is no instance). */
  nodes: SceneNode[]
  /** Expanded id -> id of the stored instance that owns it (the instance's own nodes and what was added under them). */
  owners: ReadonlyMap<string, string>
  /** Instance id -> its expansion's root. */
  expansions: ReadonlyMap<string, SceneNode>
  /** The stored instances, by id. */
  instances: ReadonlyMap<string, InstanceNode>
  problems: InstanceProblem[]
}

const NONE_OWNERS: ReadonlyMap<string, string> = new Map()
const NONE_EXPANSIONS: ReadonlyMap<string, SceneNode> = new Map()
const NONE_INSTANCES: ReadonlyMap<string, InstanceNode> = new Map()
const treeCache = new WeakMap<readonly SceneNode[], Cached<ExpandedTree>>()

/** Whether any node of the tree is an instance. */
export const hasInstances = (nodes: readonly SceneNode[]): boolean => walk(nodes).some((e) => e.node.type === 'instance')

/**
 * The tree with every instance expanded (instances in an instance's `added` nodes too), plus who owns what. Cached per tree
 * array: while the scenes it uses are unchanged the same `ExpandedTree` object comes back (so callers can key on it).
 */
export function expandTree(nodes: readonly SceneNode[], resolve: SceneResolver): ExpandedTree {
  const hit = treeCache.get(nodes)
  if (hit && depsHold(hit.deps, resolve)) return hit.value
  const deps = new Map<string, SceneFile | undefined>()
  const owners = new Map<string, string>()
  const expansions = new Map<string, SceneNode>()
  const instances = new Map<string, InstanceNode>()
  const problems: InstanceProblem[] = []
  let any = false
  const go = (list: readonly SceneNode[]): SceneNode[] => {
    let changed = false
    const out = list.map((node) => {
      if (node.type === 'instance') {
        any = true
        changed = true
        const e = expandInstance(node, resolve)
        for (const [id, file] of lastDeps(node)) deps.set(id, file)
        problems.push(...e.problems)
        instances.set(node.id, node)
        expansions.set(node.id, e.node)
        for (const entry of walk([e.node])) owners.set(entry.node.id, node.id)
        return e.node
      }
      if (!isContainer(node)) return node
      const kids = childrenOf(node)
      const inner = go(kids)
      if (inner === (kids as SceneNode[])) return node
      changed = true
      return { ...node, children: inner } as SceneNode
    })
    return changed ? out : (list as SceneNode[])
  }
  const expanded = go(nodes)
  const value: ExpandedTree = any
    ? { nodes: expanded, owners, expansions, instances, problems }
    : { nodes: nodes as SceneNode[], owners: NONE_OWNERS, expansions: NONE_EXPANSIONS, instances: NONE_INSTANCES, problems: [] }
  treeCache.set(nodes, { deps, value })
  return value
}

const lastDeps = (instance: InstanceNode): ReadonlyMap<string, SceneFile | undefined> => instanceCache.get(instance)?.deps ?? new Map()

/** The tree with every instance expanded (`expandTree(...).nodes`). */
export const expandedNodes = (nodes: readonly SceneNode[], resolve: SceneResolver): SceneNode[] => expandTree(nodes, resolve).nodes

/** The problems of a tree's instances (`missing-scene`, `scene-cycle`). */
export const instanceProblems = (nodes: readonly SceneNode[], resolve: SceneResolver): InstanceProblem[] => expandTree(nodes, resolve).problems

// ── overrides ───────────────────────────────────────────────────────────────────────────────────────

/** The scene node id (as the scene's expansion has it) an expanded id stands for, or undefined when it is not one of this instance's. */
export function sceneNodeIdOf(instance: InstanceNode, expandedId: string, resolve: SceneResolver): string | undefined {
  if (expandedId === instance.id) return localRootId(instance, resolve)
  const prefix = `${instance.id}/`
  return expandedId.startsWith(prefix) ? expandedId.slice(prefix.length) : undefined
}

function localRootId(instance: InstanceNode, resolve: SceneResolver): string | undefined {
  const file = resolve(instance.scene)
  return file ? file.root.id : undefined
}

/** The expansion as the scene alone makes it: no overrides, no added nodes (what a property reverts to). */
export function baseExpansion(instance: InstanceNode, resolve: SceneResolver): Expansion {
  const { overrides: _o, added: _a, ...bare } = instance
  return expandInstance(bare as InstanceNode, resolve)
}

/**
 * The instance with the override of one of its scene nodes recomputed from `edited`, that node as it should now look in the
 * expanded tree (its expanded id). Only what differs from the scene becomes an override; an edit that restores the scene's
 * values removes it. The same instance comes back when nothing changes or the id is not one of its nodes.
 */
export function setOverride(instance: InstanceNode, edited: SceneNode, resolve: SceneResolver): InstanceNode {
  const local = sceneNodeIdOf(instance, edited.id, resolve)
  if (local === undefined) return instance
  const base = walk([baseExpansion(instance, resolve).node]).find((e) => e.node.id === edited.id)?.node
  if (!base) return instance
  const patch = localPatch(instance, base, edited, edited.id === instance.id)
  const overrides = { ...(instance.overrides ?? {}) }
  if (patch) overrides[local] = patch
  else delete overrides[local]
  if (same(overrides, instance.overrides ?? {})) return instance
  const { overrides: _old, ...rest } = instance
  return Object.keys(overrides).length > 0 ? { ...rest, overrides } : (rest as InstanceNode)
}

// The patch of an edit made in the expanded tree, in the scene's own space: a position or turn is un-done by the instance's
// anchor (overrides apply before it), the Transform component follows the node's position by itself, and the root's own
// instance fields (name, eye, lock, groups, anchor) are the instance's, not overrides.
function localPatch(instance: InstanceNode, base: SceneNode, edited: SceneNode, isRoot: boolean): NodePatch | undefined {
  let target = edited
  if (isRoot) {
    const keep: Record<string, unknown> = {}
    for (const k of INSTANCE_FIELDS) keep[k] = (base as unknown as Record<string, unknown>)[k]
    const t = (base as unknown as { components?: Record<string, unknown> }).components?.Transform
    const e = edited as unknown as { components?: Record<string, unknown> }
    target = { ...edited, ...keep, ...(t !== undefined && e.components ? { components: { ...e.components, Transform: t } } : {}) } as SceneNode
    for (const k of INSTANCE_FIELDS) if (keep[k] === undefined) delete (target as unknown as Record<string, unknown>)[k]
  }
  const patch = diffOverride(base, target)
  if (!patch || isRoot) return patch
  const anchor = nodeAnchor(target)
  const baseAnchor = nodeAnchor(base)
  if (anchor && baseAnchor && ('x' in patch || 'y' in patch)) {
    const a = toLocal(instance, anchor.x, anchor.y)
    const b = toLocal(instance, baseAnchor.x, baseAnchor.y)
    if (a.x !== b.x) patch.x = a.x
    else delete patch.x
    if (a.y !== b.y) patch.y = a.y
    else delete patch.y
    const tr = patch.components
    if (isRecord(tr) && isRecord(tr.Transform)) {
      const { x: _x, y: _y, free: _f, ...rest } = tr.Transform
      const components = { ...tr }
      if (Object.keys(rest).length > 0) components.Transform = rest
      else delete components.Transform
      if (Object.keys(components).length > 0) patch.components = components
      else delete patch.components
    }
  }
  if (typeof patch.rotation === 'number') patch.rotation = Math.round((patch.rotation - (instance.rotation ?? 0)) * 1000) / 1000
  return Object.keys(patch).length > 0 ? patch : undefined
}

function toLocal(instance: InstanceNode, x: number, y: number): { x: number; y: number } {
  const dx = x - (instance.x ?? 0)
  const dy = y - (instance.y ?? 0)
  const rad = (-(instance.rotation ?? 0) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const r = (v: number) => Math.round(v * 1000) / 1000
  return { x: r(dx * cos - dy * sin), y: r(dx * sin + dy * cos) }
}

/**
 * The instance without the override of a node (`expandedId`), or of one property of it (`path`, dot separated: `x`,
 * `components.Movement.speed`; emptied parents go too). The same instance when there is nothing to remove.
 */
export function revertOverride(instance: InstanceNode, expandedId: string, resolve: SceneResolver, path?: string): InstanceNode {
  const local = sceneNodeIdOf(instance, expandedId, resolve)
  if (local === undefined || !instance.overrides || !(local in instance.overrides)) return instance
  const overrides = { ...instance.overrides }
  if (path) {
    const next = withoutPath(overrides[local], path.split('.'))
    if (next === overrides[local]) return instance
    if (Object.keys(next).length > 0) overrides[local] = next
    else delete overrides[local]
  } else delete overrides[local]
  const { overrides: _old, ...rest } = instance
  return Object.keys(overrides).length > 0 ? { ...rest, overrides } : (rest as InstanceNode)
}

function withoutPath(patch: NodePatch, path: readonly string[]): NodePatch {
  const [head, ...tail] = path
  if (!(head in patch)) return patch
  const out = { ...patch }
  if (tail.length === 0) delete out[head]
  else {
    const inner = patch[head]
    if (!isRecord(inner)) return patch
    const next = withoutPath(inner, tail)
    if (next === inner) return patch
    if (Object.keys(next).length > 0) out[head] = next
    else delete out[head]
  }
  return out
}

/** The properties a node of an instance overrides, as dot paths (`x`, `components.Movement.speed`); empty when none. */
export function overriddenPaths(instance: InstanceNode, expandedId: string, resolve: SceneResolver): string[] {
  const local = sceneNodeIdOf(instance, expandedId, resolve)
  const patch = local !== undefined ? instance.overrides?.[local] : undefined
  return patch ? pathsOf(patch, '') : []
}

function pathsOf(patch: NodePatch, prefix: string): string[] {
  return Object.entries(patch).flatMap(([key, value]) => (isRecord(value) && !Array.isArray(value) ? pathsOf(value, `${prefix}${key}.`) : [`${prefix}${key}`]))
}

/** Whether an instance changes anything about its scene. */
export const hasOverrides = (instance: InstanceNode): boolean => Object.keys(instance.overrides ?? {}).length > 0 || Object.keys(instance.added ?? {}).length > 0

/**
 * The instance's expansion as plain nodes ("Make Local"): the expanded tree with overrides and added nodes baked in. The
 * root keeps the instance's id (so the selection and events pointing at it stay), name, eye and anchor; the other ids are
 * made fresh with `newId` (also inside references to them).
 */
export function makeLocal(instance: InstanceNode, resolve: SceneResolver, newId: () => string): SceneNode {
  const { node } = expandInstance(instance, resolve)
  const ids = new Map<string, string>()
  for (const e of walk([node])) ids.set(e.node.id, e.node.id === node.id ? instance.id : newId())
  return remapNode(node, ids)
}
