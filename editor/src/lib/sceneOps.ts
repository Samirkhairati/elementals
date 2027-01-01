// The editing operations of the scene tree that the managers and panels share, as pure functions over `SceneNode[]`: making
// nodes (names, where a new one goes), copies (copy, paste, duplicate), grouping, deleting, flags, and the pictures' draw
// order. Each returns the very same array when it changes nothing, so a caller can skip the history step.
// The primitives (insert, move, remove, update, the placement rules) are in shared/sceneTree.ts.

import type { PropBag } from '@/types/editor'
import type { CellSize } from '../../../shared/cellKeys'
import {
  canHold,
  canPlace,
  childrenOf,
  cloneWithNewIds,
  drawOrderPictures,
  findNode,
  findPath,
  insertNode,
  isBranch,
  isContainer,
  locate,
  NODE_TYPES,
  moveNode,
  removeNodes,
  updateNode,
  walk,
  collisionLayerLike,
  isModifier,
  mapTree,
  nodeAnchor,
  rotateSubtree,
  translateSubtree,
  type CollisionLayerNode,
  type ContainerNode,
  type EntityNode,
  type PictureNode,
  type SceneNode,
  type SceneNodeType,
} from '../../../shared/sceneTree'
import { pluginNodeType } from '../../../shared/plugins/pluginNodes'
import { ENTITIES_GROUP_ID } from '../../../shared/sceneTreeMigrate'
import { assignNewCells, hasNewCells, nextTileGroupName, shiftCells } from '../../../shared/collisionLayers'
import { cloneEntity, createDefaultComponent } from '../../../shared/engine/components'
import { engineEntityOf, entityWithComponents, type ComponentBag } from '../../../shared/sceneEntity'
import { withDerivedFree } from '../../../shared/engine/placement'
import { isRecord } from '../../../shared/engine/util'
import { DEFAULT_RECIPE } from '../../../shared/scatter/recipe'
import type { EngineEntity } from '../../../shared/engine/types'
import { imagePickName } from './graphicAssets'
import { nextImageName } from './imageItems'
import { editCollisionTarget } from './areaView'

// ── names ──────────────────────────────────────────────────────────────────────────────────────────

/** `base`, else `base 2`, `base 3`...: the first one not in `taken`. */
export function uniqueName(base: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  if (!used.has(base)) return base
  const stem = base.replace(/ \d+$/, '')
  for (let n = 2; ; n++) if (!used.has(`${stem} ${n}`)) return `${stem} ${n}`
}

/** The names of the nodes beside a new one: the children of `parentId` (null = the top of the tree). */
export function siblingNames(nodes: readonly SceneNode[], parentId: string | null): Set<string> {
  const parent = parentId === null ? undefined : findNode(nodes as SceneNode[], parentId)
  const list = parentId === null ? nodes : parent ? childrenOf(parent) : []
  return new Set(list.map((n) => n.name))
}

/**
 * The name a new node of `type` gets: "Layer 1", "Collision", "Node", "Entity 3"... Names only need to be free among
 * the nodes beside it (`siblings`, see `siblingNames`), like Godot: a Look in every Node is just "Look".
 */
export function newNodeName(siblings: Iterable<string>, type: SceneNodeType, label?: string): string {
  const taken = new Set(siblings)
  if (type === 'tile') {
    let n = 1
    while (taken.has(`Layer ${n}`)) n++
    return `Layer ${n}`
  }
  if (type === 'entity') {
    let n = 1
    while (taken.has(`Entity ${n}`)) n++
    return `Entity ${n}`
  }
  const base: Partial<Record<SceneNodeType, string>> = {
    collision: 'Collision',
    terrain: 'Terrain',
    objects: 'Objects',
    group: 'Node',
    collisionTiles: 'Tiles',
    collisionShape: 'Shape',
    picture: 'Sprite',
    look: 'Look',
  }
  // Component nodes keep their type's name (an entity has one of each): AnimatedSprite, StaticBody...
  if (isComponentType(type)) return NODE_TYPES[type].label
  return uniqueName(label ?? base[type] ?? NODE_TYPES[type]?.label ?? 'Node', taken)
}

/** `name` + " Copy", " Copy 2"...: free among `taken` (the names are added to it). */
export function copyName(name: string, taken: Set<string>): string {
  let out = `${name} Copy`
  for (let n = 2; taken.has(out); n++) out = `${name} Copy ${n}`
  taken.add(out)
  return out
}

// ── making layers and groups ───────────────────────────────────────────────────────────────────────

/** Every type the Add Node menu makes with `makeNode` (an entity is made by the entity manager, a sprite by placing it). */
export type NewNodeType = Exclude<SceneNodeType, 'entity' | 'instance'>

/** What a new node may be made with, besides its type. */
export interface NewNodeOptions {
  /** The kind of a plugin's layer or node. */
  kind?: string
  /** The cell size of a TileMap (32 px when absent). */
  cellSize?: CellSize
  /** What a new Node carries (a Light), and the name it starts from. */
  components?: Record<string, PropBag>
  label?: string
}

const isComponentType = (type: SceneNodeType) => NODE_TYPES[type]?.category === 'component'

/**
 * An empty node of a type (no id clash is checked here). `parentType` is the type of the node it goes into: a
 * CollisionShape of an entity's StaticBody is a one-tile box; one of an Area or of the map's StaticBody is an empty
 * polygon, drawn with the Pen or the Rectangle shape tool. A new StaticBody or Area holds nothing.
 */
export function makeNode(type: NewNodeType, id: string, name: string, parentType?: SceneNodeType, kind?: string): SceneNode {
  switch (type) {
    case 'group':
    case 'tile':
      return { id, type, name, children: [] }
    case 'picture':
      return { id, type, name, x: 0, y: 0, children: [] }
    case 'look':
      return { id, type, name, look: {} }
    case 'collision':
      return { id, type, name, data: {}, children: [] }
    case 'scatter':
      return { id, type, name, data: {}, recipe: { ...DEFAULT_RECIPE }, children: [] }
    case 'collisionShape':
      return parentType === 'body'
        ? { id, type, name: '', points: [], closed: true, box: { width: 32, height: 32, offsetX: 0, offsetY: 0 } }
        : { id, type, name: '', points: [], closed: true }
    case 'body':
    case 'area':
      // Empty, like Godot's: the node has no box until a CollisionShape is added to it.
      return { id, type, name, children: [] }
    case 'animatedSprite': {
      const { visible: _v, ...props } = createDefaultComponent('Sprite') as unknown as Record<string, unknown>
      return { id, type, name, props }
    }
    case 'pluginLayer':
      // A plugin's map layer (Encounters of the Creatures plugin...): painted tiles of one kind.
      return { id, type, name, kind: kind ?? '' }
    case 'pluginNode': {
      // A node of a plugin's type : its box from the type, its values its defaults.
      const def = pluginNodeType(kind ?? '')
      const size = def?.size ?? { width: 1, height: 1 }
      return { id, type, name, kind: kind ?? '', x: 0, y: 0, width: size.width * 32, height: size.height * 32, props: {} }
    }
    case 'collisionTiles':
    case 'terrain':
    case 'objects':
      return { id, type, name } as SceneNode
  }
}

const SPECIAL_LAYERS: readonly SceneNodeType[] = ['collision', 'terrain', 'pluginLayer']

/**
 * Where a new node goes among the children of `parent`: the top (last), except that a TileMap, Node goes below
 * the special layers (collision, terrain, plugin layers) that sit at the top, which stay on top by default.
 */
export function defaultIndex(children: readonly SceneNode[], type: SceneNodeType): number {
  // At the back a Look reaches everything it is in.
  if (type === 'look') return 0
  if (type !== 'tile' && type !== 'group') return children.length
  let at = children.length
  while (at > 0 && SPECIAL_LAYERS.includes(children[at - 1].type)) at--
  return at
}

/**
 * The container a new node of `type` goes into when made next to / from `anchorId`: the anchor itself when it holds that
 * type, else the nearest container above it that does (up to the map root, the empty path).
 */
export function parentPathFor(nodes: readonly SceneNode[], type: SceneNodeType, anchorId?: string | null, kind?: string): readonly SceneNode[] {
  const path = anchorId ? findPath(nodes as SceneNode[], anchorId) : undefined
  if (path) {
    const anchor = path[path.length - 1]
    if (isContainer(anchor) && canHold(path, type, nodes, undefined, kind)) return path
    for (let i = path.length - 1; i >= 0; i--) if (canHold(path.slice(0, i), type, nodes, undefined, kind)) return path.slice(0, i)
  }
  return []
}

/** `node` made at the default place next to `anchorId` (see `parentPathFor`); the same tree and null when it is refused (one terrain per map, one layer of each plugin kind). */
export function addNode(nodes: SceneNode[], node: SceneNode, anchorId?: string | null): { nodes: SceneNode[]; node: SceneNode | null } {
  const path = parentPathFor(nodes, node.type, anchorId, node.type === 'pluginLayer' ? node.kind : undefined)
  const parent = path[path.length - 1] as ContainerNode | undefined
  const children = parent ? parent.children : nodes
  const next = insertNode(nodes, parent?.id ?? null, node, defaultIndex(children, node.type))
  if (next === nodes) return { nodes, node: null }
  return { nodes: next, node }
}

/**
 * Puts a new entity where the selection points: inside the selected group that can hold it, right after the selected
 * entity, otherwise in the "Entities" group when the map has it, else next to the selection or on top of the root.
 */
export function addEntity(nodes: SceneNode[], entity: EntityNode, anchorId?: string | null): SceneNode[] {
  const anchor = anchorId ? findNode(nodes, anchorId) : undefined
  const path = anchor ? findPath(nodes, anchor.id) : undefined
  if (anchor && path) {
    if (isBranch(anchor) && canHold(path, 'entity', nodes)) return insertNode(nodes, anchor.id, entity)
    if (anchor.type === 'entity') {
      const at = locate(nodes, anchor.id)
      if (at) return insertNode(nodes, at.parent?.id ?? null, entity, at.index + 1)
    }
  }
  const home = findNode(nodes, ENTITIES_GROUP_ID)
  const homePath = home ? findPath(nodes, home.id) : undefined
  if (home && homePath && canHold(homePath, 'entity', nodes)) return insertNode(nodes, home.id, entity)
  const parent = parentPathFor(nodes, 'entity', anchorId)
  return insertNode(nodes, parent[parent.length - 1]?.id ?? null, entity)
}

// ── flags and fields ───────────────────────────────────────────────────────────────────────────────

/** The node with `key` set, or without it when `value` is `undefined` or the default (`visible: true`, `locked: false`). */
function withField<T extends SceneNode>(node: T, key: string, value: unknown, dropWhen?: unknown): T {
  const current = (node as unknown as Record<string, unknown>)[key]
  if (value === undefined || value === dropWhen) {
    if (current === undefined) return node
    const { [key]: _gone, ...rest } = node as unknown as Record<string, unknown>
    return rest as unknown as T
  }
  return current === value ? node : ({ ...node, [key]: value } as T)
}

/** Shows or hides a node (the node's own flag; what its ancestors say is counted when reading, see `shown`). */
export const setVisible = (nodes: SceneNode[], id: string, visible: boolean): SceneNode[] => updateNode(nodes, id, (n) => withField(n, 'visible', visible, true))
/** Locks or unlocks a node. */
export const setLocked = (nodes: SceneNode[], id: string, locked: boolean): SceneNode[] => updateNode(nodes, id, (n) => withField(n, 'locked', locked, false))
/** Y-sort of a Node (or entity) on (its `ySort` field is set) or off (the field goes); anything that is not a Node is left alone. */
export const setYSort = (nodes: SceneNode[], id: string, value: boolean | undefined): SceneNode[] =>
  updateNode(nodes, id, (n) => {
    if (!isBranch(n)) return n
    if (value === true) return n.ySort === true ? n : { ...n, ySort: true }
    if (n.ySort === undefined) return n
    const { ySort: _y, ...rest } = n
    return rest as SceneNode
  })

/** Renames a node (a blank name is ignored). */
export function renameNode(nodes: SceneNode[], id: string, name: string): SceneNode[] {
  const clean = name.trim()
  if (!clean) return nodes
  return updateNode(nodes, id, (n) => (n.name === clean ? n : { ...n, name: clean }))
}

/** Applies a patch of fields to a node; the same tree when none of them differs. */
export function patchNode(nodes: SceneNode[], id: string, patch: Record<string, unknown>): SceneNode[] {
  return updateNode(nodes, id, (n) => {
    const cur = n as unknown as Record<string, unknown>
    if (!Object.keys(patch).some((k) => cur[k] !== patch[k])) return n
    // An undefined value removes the field.
    const out: Record<string, unknown> = { ...n, ...patch }
    for (const k of Object.keys(patch)) if (patch[k] === undefined) delete out[k]
    return out as unknown as SceneNode
  })
}

// ── transforms (one kind of Node: moving or turning one carries what is below it) ───────────────────

// An entity whose anchor changed keeps its Transform component in step (and its derived `free`).
export function syncEntityTransforms(node: SceneNode): SceneNode {
  return mapTree([node], (n) => {
    if (n.type !== 'entity') return n
    const t = isRecord(n.components?.Transform) ? n.components.Transform : undefined
    const synced = t && (t.x !== n.x || t.y !== n.y) ? { ...n, components: { ...n.components, Transform: { ...t, x: n.x, y: n.y } } } : n
    return withDerivedFree(synced)
  })[0]
}

/** The map's size in tiles: what moving painted collision cells needs. */
export interface MapGrid {
  width: number
  height: number
}

/**
 * Everything on a StaticBody (or an entity's Area) moved by (dx, dy) pixels: its shapes by that much, its painted cells with their
 * `cellAnchor` (drawn on the tile it is nearest to); map cells by the nearest whole tiles (cells pushed off the map are dropped). The same array comes back for no move.
 */
export function moveCollisionLayer(nodes: SceneNode[], id: string, dx: number, dy: number, grid: MapGrid): SceneNode[] {
  if (dx === 0 && dy === 0) return nodes
  // An entity's Area moves through its collision-layer view (its tiles and shapes move away from the anchor).
  return editCollisionTarget(nodes, id, grid.width, (n) => {
    const children = n.children.map((c) => (c.type === 'collisionShape' ? { ...c, points: c.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) } : c))
    // Offset cells (every layer the editor holds, shared/cellKeys.ts) go with their anchor; map cells shift by whole tiles.
    if (n.cellAnchor) return { ...n, children, cellAnchor: { x: n.cellAnchor.x + dx, y: n.cellAnchor.y + dy } }
    const data = n.data ? shiftCells(n.data, dx / 32, dy / 32, grid.width, grid.height) : n.data
    return { ...n, children, ...(data ? { data } : {}) }
  })
}

/**
 * The node `id` with its anchor at (x, y). With `carry` (the default) what is below it moves along, like a Godot
 * Node2D; without it only the anchor moves (setting a Node's origin). Sprites, Nodes and entities have anchors; the same
 * array comes back for anything else or no move.
 */
export function placeNode(nodes: SceneNode[], id: string, x: number, y: number, carry = true, grid?: MapGrid): SceneNode[] {
  return updateNode(nodes, id, (n) => {
    const at = nodeAnchor(n)
    if (!at || (at.x === x && at.y === y)) return n
    const moved = carry ? translateSubtree(n, x - at.x, y - at.y, grid) : ({ ...n, x, y } as SceneNode)
    return syncEntityTransforms(moved)
  })
}

/** Moves every node of `ids` (the top-level ones: a node carries what is below it) by (dx, dy). */
export function translateNodes(nodes: SceneNode[], ids: readonly string[], dx: number, dy: number, grid?: MapGrid): SceneNode[] {
  if (dx === 0 && dy === 0) return nodes
  return topLevelIds(nodes, ids).reduce((tree, id) => updateNode(tree, id, (n) => (nodeAnchor(n) ? syncEntityTransforms(translateSubtree(n, dx, dy, grid)) : n)), nodes)
}

/**
 * The node `id` turned to `degrees` (absolute, clockwise). With `carry` (the default) the anchors of what is below it
 * turn around its anchor and their rotations follow; a sprite only turns itself.
 */
export function rotateNode(nodes: SceneNode[], id: string, degrees: number, carry = true): SceneNode[] {
  return updateNode(nodes, id, (n) => {
    if (n.type !== 'group' && n.type !== 'entity' && n.type !== 'picture') return n
    const current = n.rotation ?? 0
    if (current === degrees) return n
    if (carry && n.type !== 'picture') return syncEntityTransforms(rotateSubtree(n, degrees - current))
    const next = { ...n, rotation: degrees } as typeof n
    if (!degrees) delete next.rotation
    return next
  })
}

/** A list of group names as stored: trimmed, without empties and repeats, in the order given. */
export function cleanGroups(groups: readonly string[]): string[] {
  return [...new Set(groups.map((g) => g.trim()).filter(Boolean))]
}

/**
 * The groups a node is in (Godot's groups; any node may have them, an entity's go to the game). An empty list removes the
 * field. The same array comes back when nothing changed.
 */
export function setNodeGroups(nodes: SceneNode[], id: string, groups: readonly string[]): SceneNode[] {
  const next = cleanGroups(groups)
  return updateNode(nodes, id, (n) => {
    const before = n.groups ?? []
    if (before.length === next.length && before.every((g, i) => g === next[i])) return n
    const { groups: _old, ...rest } = n
    return (next.length > 0 ? { ...rest, groups: next } : rest) as SceneNode
  })
}

/** Every group used by the nodes of a tree, sorted. */
export function groupsInTree(nodes: readonly SceneNode[]): string[] {
  const out = new Set<string>()
  for (const { node } of walk(nodes)) for (const g of node.groups ?? []) out.add(g)
  return [...out].sort((a, b) => a.localeCompare(b))
}

/**
 * Gives an entity an Area that works at once (the Fix of an event node that needs one): a new Area child holding a
 * CollisionShape the size of its StaticBody's shape, else one tile. Unchanged for anything that is not an entity.
 */
export function addAreaTo(nodes: SceneNode[], entityId: string, newId: () => string): { nodes: SceneNode[]; id: string | null } {
  const entity = findNode(nodes, entityId)
  if (!entity || entity.type !== 'entity') return { nodes, id: null }
  const kids = childrenOf(entity)
  const bodyShape = kids.find((c) => c.type === 'body')
  const shape = bodyShape ? childrenOf(bodyShape).find((c): c is Extract<SceneNode, { type: 'collisionShape' }> => c.type === 'collisionShape') : undefined
  const id = newId()
  const names = new Set(kids.map((c) => c.name))
  let name = 'Area'
  for (let k = 2; names.has(name); k++) name = `Area${k}`
  const area: SceneNode = {
    id,
    type: 'area',
    name,
    children: [
      shape
        ? { ...shape, id: newId(), name: '' }
        : { id: newId(), type: 'collisionShape', name: '', points: [], closed: true, box: { width: 32, height: 32, offsetX: 0, offsetY: 0 } },
    ],
  } as SceneNode
  return { nodes: updateNode(nodes, entityId, (n) => ({ ...n, children: [...childrenOf(n), area] }) as SceneNode), id }
}

// ── locks ──────────────────────────────────────────────────────────────────────────────────────────

/** Whether a place (the path from the root to a container) is locked: it, or something above it, has its lock on. */
export function isLockedPlace(path: readonly SceneNode[]): boolean {
  return path.some((n) => n.locked === true)
}

// ── groups, deleting ───────────────────────────────────────────────────────────────────────────────

/** Ids of `ids` that are not inside another id of the list (copying or deleting a group already takes what is inside it). */
export function topLevelIds(nodes: readonly SceneNode[], ids: readonly string[]): string[] {
  const wanted = new Set(ids)
  return walk(nodes)
    .filter((e) => wanted.has(e.node.id) && !e.ancestors.some((a) => wanted.has(a.id)))
    .map((e) => e.node.id)
}

/**
 * The nodes `ids` put into one new group, which sits where the highest of them was. They must share a parent that can
 * hold a group (and the nodes inside it); returns the same tree and null otherwise.
 */
export function groupNodes(nodes: SceneNode[], ids: readonly string[], groupId: string, name: string): { nodes: SceneNode[]; group: SceneNode | null } {
  const tops = topLevelIds(nodes, ids)
  if (tops.length === 0) return { nodes, group: null }
  const places = tops.map((id) => locate(nodes, id)).filter((at): at is NonNullable<typeof at> => !!at)
  const parentId = places[0].parent?.id ?? null
  if (places.some((at) => (at.parent?.id ?? null) !== parentId)) return { nodes, group: null }
  const parentPath = places[0].ancestors
  if (isLockedPlace(parentPath)) return { nodes, group: null }
  const group: SceneNode = { id: groupId, type: 'group', name, children: places.sort((a, b) => a.index - b.index).map((at) => at.node) }
  if (!canPlace(parentPath, group)) return { nodes, group: null }
  const at = Math.max(...places.map((p) => p.index))
  const without = removeNodes(nodes, tops)
  // The group takes the place of the highest member (its index among what is left).
  const index = at - (places.length - 1)
  const next = insertNode(without, parentId, group, index)
  return next === without ? { nodes, group: null } : { nodes: next, group }
}

/** A group dissolved: what it held takes its place, in the same order. The same tree when a child cannot go where the group is. */
export function ungroupNode(nodes: SceneNode[], groupId: string): SceneNode[] {
  const at = locate(nodes, groupId)
  if (!at || at.node.type !== 'group') return nodes
  const group = at.node
  if (isLockedPlace(at.ancestors)) return nodes
  if (!group.children.every((c) => canPlace(at.ancestors, c, nodes, groupId))) return nodes
  const parentId = at.parent?.id ?? null
  const without = removeNodes(nodes, [groupId])
  let next = without
  group.children.forEach((child, i) => {
    next = insertNode(next, parentId, child, at.index + i)
  })
  return next
}

/** The tree without these nodes and what is inside them (a tiles item takes its cells with it). */
export const deleteNodes = (nodes: SceneNode[], ids: readonly string[]): SceneNode[] => removeNodes(nodes, topLevelIds(nodes, ids))

/** How many nodes would go with `ids` (they included). */
export function countWithin(nodes: readonly SceneNode[], ids: readonly string[]): number {
  return topLevelIds(nodes, ids).reduce((n, id) => {
    const node = findNode(nodes as SceneNode[], id)
    return n + (node ? walk([node]).length : 0)
  }, 0)
}

// ── copies ─────────────────────────────────────────────────────────────────────────────────────────

/** What copying `ids` takes: the nodes that are not inside another picked one, in tree order, each with what is inside it. Tiles items are not copied alone (their cells belong to the layer). */
export function copiesOf(nodes: readonly SceneNode[], ids: readonly string[]): SceneNode[] {
  const tops = new Set(topLevelIds(nodes, ids))
  return walk(nodes)
    .filter((e) => tops.has(e.node.id) && e.node.type !== 'collisionTiles')
    .map((e) => JSON.parse(JSON.stringify(e.node)) as SceneNode)
}

const COPY_OFFSET = 32

/** A copy of a subtree with every entity in it given fresh event ids (states and commands). */
export function withFreshEventIds(node: SceneNode): SceneNode {
  return mapTree([node], (n) => {
    if (n.type !== 'entity') return n
    const cloned = cloneEntity(engineEntityOf(n) as unknown as EngineEntity, true) as unknown as { components: ComponentBag }
    return entityWithComponents(n, { ...cloned.components })
  })[0]
}

/** A copy with every entity in it given fresh event ids and the whole subtree moved (Nodes, sprites, shapes of the map's StaticBody). */
function movedCopy(node: SceneNode, dx: number, dy: number): SceneNode {
  return syncEntityTransforms(translateSubtree(withFreshEventIds(node), dx, dy))
}

/** Where `node` goes when put next to `targetId`: inside it (a container that can hold it) or beside it (below layers / groups, above the rest). */
function destinationFor(
  nodes: SceneNode[],
  node: SceneNode,
  targetId: string | null,
  mode: 'inside' | 'beside'
): { parentId: string | null; index?: number } | null {
  const at = targetId ? locate(nodes, targetId) : undefined
  if (at) {
    const path = [...at.ancestors, at.node]
    if (mode === 'inside' && isContainer(at.node) && !isLockedPlace(path) && canPlace(path, node, nodes)) return { parentId: at.node.id, ...backOf(node) }
    // Beside: climb until a container can take it, putting it right next to the node we came from.
    let child: SceneNode = at.node
    for (let i = path.length - 2; i >= -1; i--) {
      const parentPath = path.slice(0, i + 1)
      if (!isLockedPlace(parentPath) && canPlace(parentPath, node, nodes)) {
        const parent = parentPath[parentPath.length - 1] as ContainerNode | undefined
        const siblings = parent ? parent.children : nodes
        const idx = siblings.indexOf(child)
        // Layers and groups go below, pictures (and groups of pictures), entities and shapes above.
        const below = node.type !== 'entity' && node.type !== 'picture' && node.type !== 'collisionShape' && !isComponentType(node.type)
        return { parentId: parent?.id ?? null, index: below ? idx : idx + 1 }
      }
      child = parentPath[parentPath.length - 1]
    }
    return null
  }
  // No target: entities go to the "Entities" group when there is one, everything else on top of the root.
  if (node.type === 'entity') {
    const home = findNode(nodes, ENTITIES_GROUP_ID)
    if (home && canPlace(findPath(nodes, home.id) ?? [], node, nodes)) return { parentId: home.id }
  }
  return canPlace([], node, nodes) ? { parentId: null, ...backOf(node) } : null
}

/** Put into a container, a Look goes to the back, where it reaches everything in it; the rest goes on top. */
const backOf = (node: SceneNode): { index?: number } => (isModifier(node) ? { index: 0 } : {})

export interface PasteOptions {
  /** Pictures: the first one lands here (the cursor); without it copies are put a tile down-right of the originals. */
  at?: { x: number; y: number } | null
  /** `inside` puts copies into the target container (paste); `beside` always puts them next to it (duplicate). */
  mode?: 'inside' | 'beside'
  /** Copies are moved a tile down-right (default: yes for pictures, entities and shapes). */
  offset?: boolean
}

/**
 * Copies put into the tree next to `targetId` (see `destinationFor`): new ids, names made free ("Wall Copy", pictures
 * "Tree 2"), pictures, entities and shapes moved. A copy that fits nowhere is dropped. Returns the new tree and the ids made.
 */
export function pasteCopies(nodes: SceneNode[], copies: readonly SceneNode[], targetId: string | null, newId: () => string, options: PasteOptions = {}): { nodes: SceneNode[]; ids: string[] } {
  const { at = null, mode = 'inside', offset = true } = options
  let tree = nodes
  const ids: string[] = []
  const firstPicture = copies.map((c) => walk([c]).find((e) => e.node.type === 'picture')?.node as PictureNode | undefined).find((p) => !!p)
  // Copies of the same kind that fit in the same place stay together, in order.
  let last: { parentId: string | null; index: number } | null = null
  for (const copy of copies) {
    const dx = firstPicture && at ? at.x - firstPicture.x : offset ? COPY_OFFSET : 0
    const dy = firstPicture && at ? at.y - firstPicture.y : offset ? COPY_OFFSET : 0
    let fresh = cloneWithNewIds(copy, newId)
    fresh = movedCopy(fresh, dx, dy)
    let dest = destinationFor(tree, fresh, targetId, mode)
    if (last && dest && (dest.parentId ?? null) === last.parentId) dest = { parentId: last.parentId, index: last.index + 1 }
    if (!dest) continue
    // Names: a picture takes a free "Name 2" among the pictures of its layer; the rest keep theirs unless a node beside
    // them has it, then take a free "Name Copy".
    if (fresh.type === 'picture') {
      const layer = dest.parentId ? findNode(tree, dest.parentId) : undefined
      const names = (layer ? drawOrderPictures(layer) : []).map((p) => p.name || imagePickName(p))
      fresh = { ...fresh, name: nextImageName(fresh.name || imagePickName(fresh), names) }
    } else {
      const taken = siblingNames(tree, dest.parentId ?? null)
      if (taken.has(fresh.name)) fresh = { ...fresh, name: copyName(fresh.name, taken) }
    }
    const next = insertNode(tree, dest.parentId, fresh, dest.index)
    if (next === tree) continue
    tree = next
    ids.push(fresh.id)
    const placed = locate(tree, fresh.id)
    last = placed ? { parentId: placed.parent?.id ?? null, index: placed.index } : null
  }
  return { nodes: tree, ids }
}

/** Duplicates `ids`: copies go next to the originals (layers and groups below the lowest one, the rest above the last one). */
export function duplicateNodes(nodes: SceneNode[], ids: readonly string[], newId: () => string): { nodes: SceneNode[]; ids: string[] } {
  const copies = copiesOf(nodes, ids)
  if (copies.length === 0) return { nodes, ids: [] }
  const order = walk(nodes)
  const originals = copies.map((c) => order.find((e) => e.node.id === c.id)).filter((e): e is NonNullable<typeof e> => !!e)
  const layerLike = originals.every(({ node }) => node.type !== 'entity' && node.type !== 'picture' && node.type !== 'collisionShape' && !isComponentType(node.type))
  const anchor = layerLike ? originals[0] : originals[originals.length - 1]
  return pasteCopies(nodes, copies, anchor.node.id, newId, { mode: 'beside' })
}

// ── dragging nodes in the list ─────────────────────────────────────────────────────────────────────

/** Where dropped nodes land relative to the row they were dropped on: above it in the list, below it, or inside it (a container). */
export type DropWhere = 'above' | 'below' | 'inside'

/**
 * Where a Look being dragged over a row goes: near the row's edges beside it (it reaches the rows above it), over its middle inside
 * it when the row can take it, also trading places with the Look it has. `open`: rows of its own are listed under it.
 */
export function lookDropWhere(nodes: readonly SceneNode[], ids: readonly string[], targetId: string, fraction: number, open = false): DropWhere {
  const beside: DropWhere = fraction < 0.5 ? 'above' : 'below'
  const edge = fraction < 0.3 || (fraction > 0.7 && !open)
  if (edge && canDrop(nodes, ids, targetId, beside)) return beside
  return canDrop(nodes, ids, targetId, 'inside') ? 'inside' : beside
}

/** The id the Scene panel's root row (the map itself) stands for in drops: dropped inside it = onto the map root. */
export const SCENE_ROOT_ID = '__scene_root__'

/** The place a node dropped `where` on `targetId` would take: its parent path, and (for a drop beside) the index among the parent's children. */
export function dropPlace(nodes: readonly SceneNode[], targetId: string, where: DropWhere): { parentPath: readonly SceneNode[]; index?: number } | null {
  if (targetId === SCENE_ROOT_ID) return where === 'inside' ? { parentPath: [] } : null
  const at = locate(nodes as SceneNode[], targetId)
  if (!at) return null
  if (where === 'inside') return isContainer(at.node) ? { parentPath: [...at.ancestors, at.node] } : null
  // The list shows the last child first: above a row is later in the draw order, below it earlier.
  return { parentPath: at.ancestors, index: where === 'above' ? at.index + 1 : at.index }
}

/**
 * The two Looks that trade places when one Look is dropped inside a node that already has its own (a node holds one
 * Look): `[dragged, theirs]`, or null when that is not the case.
 */
export function lookSwap(nodes: readonly SceneNode[], ids: readonly string[], targetId: string, where: DropWhere): [string, string] | null {
  if (where !== 'inside' || ids.length !== 1) return null
  const from = locate(nodes as SceneNode[], ids[0])
  if (!from || from.node.type !== 'look') return null
  const owner = targetId === SCENE_ROOT_ID ? null : locate(nodes as SceneNode[], targetId)
  if (targetId !== SCENE_ROOT_ID && !owner) return null
  if ((from.parent?.id ?? null) === (owner?.node.id ?? null)) return null
  const theirs = (owner ? childrenOf(owner.node) : nodes).find((c) => c.type === 'look')
  if (!theirs) return null
  const fromPath = [...from.ancestors]
  const toPath = owner ? [...owner.ancestors, owner.node] : []
  if (isLockedPlace(fromPath) || isLockedPlace(toPath) || from.node.locked || theirs.locked) return null
  return [from.node.id, theirs.id]
}

/** Whether every one of `ids` (and what is inside them) may be dropped `where` on `targetId`. */
export function canDrop(nodes: readonly SceneNode[], ids: readonly string[], targetId: string, where: DropWhere): boolean {
  if (lookSwap(nodes, ids, targetId, where)) return true
  const place = dropPlace(nodes, targetId, where)
  if (!place) return false
  const tops = topLevelIds(nodes, ids)
  if (tops.length === 0 || tops.includes(targetId)) return false
  return tops.every((id) => {
    const at = locate(nodes as SceneNode[], id)
    if (!at) return false
    // Not into itself, nor into something it holds.
    if (place.parentPath.some((n) => n.id === id)) return false
    // A tiles item is only reordered inside its own layer.
    if (at.node.type === 'collisionTiles' && (at.parent?.id ?? null) !== (place.parentPath[place.parentPath.length - 1]?.id ?? null)) return false
    return !isLockedPlace(place.parentPath) && canPlace(place.parentPath, at.node, nodes as SceneNode[], id)
  })
}

/**
 * The nodes `ids` moved to where they are dropped on `targetId`, keeping their order among themselves; pictures settle
 * their `z` on the picture they land next to; a Look dropped on a node that has one trades places with it (`lookSwap`).
 * The same tree when it is refused.
 */
export function moveNodesTo(nodes: SceneNode[], ids: readonly string[], targetId: string, where: DropWhere): SceneNode[] {
  const swap = lookSwap(nodes, ids, targetId, where)
  if (swap) {
    // Each Look takes the other's place: the dragged one in the target, the target's where the dragged one was.
    const [a, b] = swap
    const nodeA = findNode(nodes, a)!
    const nodeB = findNode(nodes, b)!
    return mapTree(nodes, (n) => (n.id === a ? nodeB : n.id === b ? nodeA : n))
  }
  if (!canDrop(nodes, ids, targetId, where)) return nodes
  const tops = topLevelIds(nodes, ids)
  let next = nodes
  let previous: string | null = null
  for (const id of tops) {
    const target = targetId === SCENE_ROOT_ID ? null : locate(next, targetId)
    if (!target && targetId !== SCENE_ROOT_ID) break
    let parentId: string | null
    let index: number | undefined
    if (where === 'inside') {
      parentId = target ? target.node.id : null
      const node = findNode(next, id)
      index = node && backOf(node).index
    } else if (!target) {
      break
    } else {
      const anchor = previous ? locate(next, previous) : target
      if (!anchor) break
      parentId = anchor.parent?.id ?? null
      index = previous || where === 'above' ? anchor.index + 1 : anchor.index
      // `moveNode` counts the index once the node has left its place: one less when it leaves from before the anchor.
      const from = locate(next, id)
      if (from && (from.parent?.id ?? null) === parentId && from.index < anchor.index) index -= 1
    }
    const moved = moveNode(next, id, parentId, index)
    if (moved === next) continue
    next = settlePictureZ(moved, id)
    previous = id
  }
  return next
}

// ── collision items ────────────────────────────────────────────────────────────────────────────────

/**
 * The collision layer with newly painted cells (`data`): they join the tiles item `pickedId` when it is one of the layer's;
 * with none picked (or a shape picked) a new tiles item is made first. Returns the layer and the tiles item the cells joined.
 */
export function paintCollision(layer: CollisionLayerNode, data: NonNullable<CollisionLayerNode['data']>, pickedId: string | null, newId: () => string): { layer: CollisionLayerNode; tilesId: string | null; created: boolean } {
  if (!hasNewCells(layer, data)) return { layer: { ...layer, data }, tilesId: null, created: false }
  const like = collisionLayerLike(layer)
  const tiles = like.tileGroups ?? []
  let tilesId = pickedId && tiles.some((g) => g.id === pickedId) ? pickedId : null
  let children = layer.children
  let created = false
  if (!tilesId) {
    const id = newId()
    children = [...layer.children, { id, type: 'collisionTiles', name: nextTileGroupName(like) }]
    tilesId = id
    created = true
  }
  return { layer: { ...layer, children, data: assignNewCells(layer, data, tilesId) }, tilesId, created }
}

// ── pictures: draw order ───────────────────────────────────────────────────────────────────────────

/**
 * One step toward the front (+1) or back (-1) in the draw order of an image layer. Neighbours with different `z` trade
 * their `z`; neighbours with the same `z` trade places in the tree (or, from different groups, the mover takes a `z` just
 * beyond the neighbour's).
 */
export function movePictureStep(nodes: SceneNode[], layerId: string, pictureId: string, direction: 1 | -1): SceneNode[] {
  const layer = findNode(nodes, layerId)
  if (!layer || !isBranch(layer)) return nodes
  const sorted = drawOrderPictures(layer)
  const from = sorted.findIndex((p) => p.id === pictureId)
  const to = from + direction
  if (from === -1 || to < 0 || to >= sorted.length) return nodes
  const a = sorted[from]
  const b = sorted[to]
  if ((a.z ?? 0) !== (b.z ?? 0)) {
    const az = a.z ?? 0
    const bz = b.z ?? 0
    return updateNode(updateNode(nodes, a.id, (n) => ({ ...n, z: bz }) as SceneNode), b.id, (n) => ({ ...n, z: az }) as SceneNode)
  }
  const pa = locate(nodes, a.id)
  const pb = locate(nodes, b.id)
  if (!pa || !pb) return nodes
  if ((pa.parent?.id ?? null) === (pb.parent?.id ?? null)) {
    // Same container: the two swap places.
    const swap = (children: SceneNode[]) => {
      const next = children.slice()
      next[pa.index] = pb.node
      next[pb.index] = pa.node
      return next
    }
    return pa.parent ? updateNode(nodes, pa.parent.id, (n) => (isContainer(n) ? { ...n, children: swap(n.children) } : n)) : swap(nodes)
  }
  return updateNode(nodes, a.id, (n) => ({ ...n, z: (b.z ?? 0) + direction }) as SceneNode)
}

/**
 * After a picture (or a group of pictures) was moved in the tree: its pictures take the `z` of the picture they now draw
 * next to, so the new tree order decides (pictures with the same `z` draw in tree order).
 */
export function settlePictureZ(nodes: SceneNode[], id: string): SceneNode[] {
  const at = locate(nodes, id)
  if (!at) return nodes
  const layer = [...at.ancestors].reverse().find(isBranch)
  if (!layer || (at.node.type !== 'picture' && !isBranch(at.node))) return nodes
  const moving = new Set(at.node.type === 'picture' ? [id] : pictureIdsBelow(at.node))
  if (moving.size === 0) return nodes
  const flat = walk([layer]).filter((e) => e.node.type === 'picture').map((e) => e.node as PictureNode)
  const first = flat.findIndex((p) => moving.has(p.id))
  const last = flat.length - 1 - [...flat].reverse().findIndex((p) => moving.has(p.id))
  const neighbour = flat[first - 1] ?? flat[last + 1]
  if (!neighbour) return nodes
  const z = neighbour.z ?? 0
  return flat.filter((p) => moving.has(p.id) && (p.z ?? 0) !== z).reduce((acc, p) => updateNode(acc, p.id, (n) => ({ ...n, z }) as SceneNode), nodes)
}

/** Every container is walked to find where pictures are in a group: all pictures below a node. */
export const pictureIdsBelow = (node: SceneNode): string[] => walk(childrenOf(node)).filter((e) => e.node.type === 'picture').map((e) => e.node.id)
