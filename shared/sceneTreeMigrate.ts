// Maps as one tree of nodes (schema 6): `migrateToNodeTree` turns the layers, folders, picture groups, entity folders,
// collision items and the Entities row of schema 5 and older into `map.nodes`. See docs/node-tree-plan.md
// ("Implementation decisions") and docs/maps.md.
//
// It is pure and idempotent, never mutate their input and keep the very same object when there is nothing to do.
// Ids the migration makes are deterministic (`deterministicId`), so migrating the same map twice gives the same tree.
// Nothing is written back to disk until the author edits.
//
// Rules of `migrateToNodeTree` (the layer list is top first, the tree is in draw order, so the order is reversed):
//  * a layer becomes a root node (tile / image / collision / terrain / encounters / objects) with its own fields;
//  * a `folder` layer becomes a group holding the layers that point at it (`folderId`); only tile, image and collision
//    layers can sit in a folder; a folder that is hidden while one of its layers is shown stays shown (the layer's own
//    eye was set after the folder's, and the canvas always drew it), so nothing changes on screen;
//  * an image layer's `images` become `picture` children, in draw order (`z`, then array order), and its `groups` become
//    groups holding their pictures: a group sits where its first picture is, empty groups go to the front;
//  * a collision layer's `tileGroups` become `collisionTiles` children (the cells keep their `group`) and its `shapes`
//    become `collisionShape` children; old `polygons` layers are collision layers first (`migrateCollisionLayers`);
//  * all entities go into one group named "Entities" (`ENTITIES_GROUP_ID`) placed so that `entitiesIndex` layers are
//    above it (missing = on top); entity folders become groups inside it (`expanded: false` = collapsed), each where its
//    first entity is, empty ones in front; the editor-only entity field `folder` is dropped;
//  * ids are the old ids; an id that is already taken (two collision layers each with a tiles item "tiles") gets a new
//    deterministic one, and the cells of a renamed tiles item follow it.

import type { MigrateResult } from './engine/migrate.ts'
import { SCHEMA_VERSION } from './engine/types.ts'
import { deterministicId } from './engine/ids.ts'
import { isRecord } from './engine/util.ts'
import { migrateCollisionLayers } from './collisionLayers.ts'
import type {
  CollisionLayerNode,
  CollisionShapeNode,
  CollisionTilesNode,
  EntityNode,
  GroupNode as TypedGroupNode,
  NodeCells,
  PictureNode,
  SceneNode,
} from './sceneTree.ts'
import { allEntities, allPictures, entityFromGroup, isBranch, isCellLayer, isContainer, walk } from './sceneTree.ts'
import { recipeOf } from './scatter/recipe.ts'
import { NODE_COMPONENTS, componentsOfEntity, engineEntityOf, entityWithComponents } from './sceneEntity.ts'

// The schema 6 shapes the v5 -> v6 step builds (`typedNodes` then makes them schema 7).
// (its `ySort` is still the old boolean here; `typedNodes` reads it as the schema 6 one: `layersToNodes` passes version 6)
type GroupNode = TypedGroupNode
type ImageLayerNode = { id: string; type: 'image'; name: string; children: SceneNode[] } & Rec

/** The id of the group that holds the entities of a migrated map (the old Entities row). */
export const ENTITIES_GROUP_ID = deterministicId('node-tree/entities-group')
export const ENTITIES_GROUP_NAME = 'Entities'
/** The last schema version of maps made of `layers` and `entities` (before the node tree). */
export const FLAT_SCHEMA_VERSION = 5

type Rec = Record<string, unknown>

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)

/** The properties of `source` named by `keys` that are set, in that order. */
function copyDefined(source: Rec, keys: readonly string[]): Rec {
  const out: Rec = {}
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key]
  return out
}

/** `visible: false` and `locked: true` of a legacy row (the defaults are left out). */
const flagsOf = (row: Rec): Rec => ({ ...(row.visible === false ? { visible: false } : {}), ...(row.locked === true ? { locked: true } : {}) })

/** Hands out ids: the wanted one when it is free, else a deterministic replacement. */
class IdPool {
  private used = new Set<string>([ENTITIES_GROUP_ID])
  take(wanted: unknown, seed: string): string {
    if (typeof wanted === 'string' && wanted !== '' && !this.used.has(wanted)) {
      this.used.add(wanted)
      return wanted
    }
    const base = typeof wanted === 'string' && wanted !== '' ? `${seed}/${wanted}` : seed
    for (let n = 0; ; n++) {
      const id = deterministicId(`${base}#${n}`)
      if (!this.used.has(id)) {
        this.used.add(id)
        return id
      }
    }
  }
}

const CELL_LAYER_TYPES = ['tile', 'terrain', 'encounters', 'objects'] as const
const FOLDER_MEMBER_TYPES = ['tile', 'image', 'collision']

// ── v5 -> v6 ───────────────────────────────────────────────────────────────────────────────────────

function pictureNode(item: Rec, pool: IdPool, seed: string): PictureNode {
  return {
    id: pool.take(item.id, `${seed}/picture`),
    type: 'picture',
    name: str(item.name),
    ...copyDefined(item, ['assetId', 'graphicId', 'crop', 'x', 'y', 'z', 'scale', 'flipX', 'flipY', 'opacity', 'ySort', 'look']),
  } as PictureNode
}

function imageLayerNode(layer: Rec, id: string, pool: IdPool): ImageLayerNode {
  const items = (Array.isArray(layer.images) ? layer.images : []).filter(isRecord).map((item, index) => ({ item, index }))
  // Draw order inside the layer: z first, array order for ties.
  items.sort((a, b) => (typeof a.item.z === 'number' ? a.item.z : 0) - (typeof b.item.z === 'number' ? b.item.z : 0) || a.index - b.index)

  const groups = new Map<string, Rec>()
  for (const g of Array.isArray(layer.groups) ? layer.groups : []) if (isRecord(g) && typeof g.id === 'string' && g.id !== '' && !groups.has(g.id)) groups.set(g.id, g)

  const nodes = new Map<string, GroupNode>()
  const groupNode = (g: Rec): GroupNode => {
    const made: GroupNode = {
      id: pool.take(g.id, `${id}/group`),
      type: 'group',
      name: str(g.name, 'Group'),
      ...(g.locked === true ? { locked: true } : {}),
      ...(typeof g.ySort === 'boolean' ? { ySort: g.ySort as true } : {}),
      children: [],
    }
    nodes.set(str(g.id), made)
    return made
  }
  // Empty groups go to the front; the others sit where their first picture is.
  const used = new Set(items.map(({ item }) => item.groupId))
  const children: SceneNode[] = []
  for (const g of groups.values()) if (!used.has(g.id)) children.push(groupNode(g))
  for (const { item } of items) {
    const g = typeof item.groupId === 'string' ? groups.get(item.groupId) : undefined
    if (!g) {
      children.push(pictureNode(item, pool, id))
      continue
    }
    let node = nodes.get(str(g.id))
    if (!node) {
      node = groupNode(g)
      children.push(node)
    }
    node.children.push(pictureNode(item, pool, id))
  }

  return {
    id,
    type: 'image',
    name: str(layer.name),
    ...flagsOf(layer),
    ...copyDefined(layer, ['z', 'ySort', 'look']),
    children,
  } as ImageLayerNode
}

function collisionLayerNode(layer: Rec, id: string, pool: IdPool): CollisionLayerNode {
  const children: SceneNode[] = []
  const remap = new Map<string, string>()
  const seen = new Set<string>()
  for (const g of Array.isArray(layer.tileGroups) ? layer.tileGroups : []) {
    if (!isRecord(g)) continue
    const tilesId = pool.take(g.id, `${id}/tiles`)
    // The cells of a tiles item whose id was taken follow its new id (only the first item with an id owns the cells).
    if (typeof g.id === 'string' && tilesId !== g.id && !seen.has(g.id)) remap.set(g.id, tilesId)
    if (typeof g.id === 'string') seen.add(g.id)
    children.push({ id: tilesId, type: 'collisionTiles', name: str(g.name) } satisfies CollisionTilesNode)
  }
  for (const s of Array.isArray(layer.shapes) ? layer.shapes : []) {
    if (!isRecord(s)) continue
    children.push({
      id: pool.take(s.id, `${id}/shape`),
      type: 'collisionShape',
      name: str(s.name),
      points: Array.isArray(s.points) ? (s.points as CollisionShapeNode['points']) : [],
      closed: s.closed !== false,
    } satisfies CollisionShapeNode)
  }
  let data = layer.data as NodeCells | undefined
  if (remap.size > 0 && isRecord(data)) {
    const next: NodeCells = {}
    for (const [key, cell] of Object.entries(data)) next[key] = isRecord(cell) && typeof cell.group === 'string' && remap.has(cell.group) ? { ...cell, group: remap.get(cell.group) as string } : cell
    data = next
  }
  return {
    id,
    type: 'collision',
    name: str(layer.name),
    ...flagsOf(layer),
    ...(layer.z !== undefined ? { z: layer.z } : {}),
    ...(data !== undefined ? { data } : {}),
    children,
  } as CollisionLayerNode
}

/** One legacy layer (not a folder) as a node; null for anything that is not a layer kind. */
function layerNode(layer: Rec, pool: IdPool): SceneNode | null {
  const type = layer.type
  if (type === 'image' || type === 'collision' || (CELL_LAYER_TYPES as readonly unknown[]).includes(type)) {
    const id = pool.take(layer.id, 'layer')
    if (type === 'image') return imageLayerNode(layer, id, pool) as unknown as SceneNode
    if (type === 'collision') return collisionLayerNode(layer, id, pool)
    return {
      id,
      type,
      name: str(layer.name),
      ...flagsOf(layer),
      ...copyDefined(layer, ['z', 'data', ...(type === 'tile' ? ['look'] : [])]),
    } as SceneNode
  }
  return null
}

function entityNode(entity: Rec, pool: IdPool, index: number): EntityNode {
  const { folder: _folder, ...rest } = entity
  const id = pool.take(entity.id, `entity/${index}`)
  return { type: 'entity', ...rest, id, name: str(entity.name), components: isRecord(entity.components) ? entity.components : {} } as unknown as EntityNode
}

function entitiesGroup(entities: unknown, folders: unknown, pool: IdPool): GroupNode {
  const folderRecs = new Map<string, Rec>()
  for (const f of Array.isArray(folders) ? folders : []) if (isRecord(f) && typeof f.id === 'string' && f.id !== '' && !folderRecs.has(f.id)) folderRecs.set(f.id, f)
  const records = (Array.isArray(entities) ? entities : []).filter(isRecord)

  const made = new Map<string, GroupNode>()
  const folderNode = (f: Rec): GroupNode => {
    const g: GroupNode = {
      id: pool.take(f.id, 'entity-folder'),
      type: 'group',
      name: str(f.name, 'Folder'),
      ...(f.visible === false ? { visible: false } : {}),
      ...(f.expanded === false ? { collapsed: true } : {}),
      children: [],
    }
    made.set(str(f.id), g)
    return g
  }
  const used = new Set(records.map((e) => e.folder))
  const children: SceneNode[] = []
  for (const f of folderRecs.values()) if (!used.has(f.id)) children.push(folderNode(f))
  records.forEach((entity, index) => {
    const f = typeof entity.folder === 'string' ? folderRecs.get(entity.folder) : undefined
    if (!f) {
      children.push(entityNode(entity, pool, index))
      return
    }
    let g = made.get(str(f.id))
    if (!g) {
      g = folderNode(f)
      children.push(g)
    }
    g.children.push(entityNode(entity, pool, index))
  })
  return { id: ENTITIES_GROUP_ID, type: 'group', name: ENTITIES_GROUP_NAME, children }
}

/** The node tree of a map made of `layers` (top first), `entities`, `entityFolders` and `entitiesIndex`. */
export function layersToNodes(input: { layers?: unknown; entities?: unknown; entityFolders?: unknown; entitiesIndex?: unknown }): SceneNode[] {
  const pool = new IdPool()
  const layers = migrateCollisionLayers(Array.isArray(input.layers) ? input.layers : []).value.filter(isRecord)

  const folderIds = new Set(layers.filter((l) => l.type === 'folder' && typeof l.id === 'string').map((l) => l.id as string))
  const holds = (l: Rec) => typeof l.folderId === 'string' && folderIds.has(l.folderId) && FOLDER_MEMBER_TYPES.includes(str(l.type))
  const members = new Map<string, Rec[]>()
  for (const l of layers) if (holds(l)) members.set(l.folderId as string, [...(members.get(l.folderId as string) ?? []), l])

  // The units of the list that are not inside a folder (a folder is one unit with its layers), top first.
  const units = layers.map((layer, index) => ({ layer, index })).filter(({ layer }) => !holds(layer))
  const at = typeof input.entitiesIndex === 'number' && Number.isFinite(input.entitiesIndex) ? Math.max(0, Math.min(layers.length, Math.floor(input.entitiesIndex))) : 0
  const above = units.filter((u) => u.index < at)
  const below = units.filter((u) => u.index >= at)

  const topFirst: (SceneNode | null)[] = []
  const convert = (unit: { layer: Rec }): SceneNode | null => {
    const layer = unit.layer
    if (layer.type !== 'folder') return layerNode(layer, pool)
    const id = pool.take(layer.id, 'folder')
    const held = (members.get(str(layer.id)) ?? []).map((m) => layerNode(m, pool)).filter((n): n is SceneNode => n !== null)
    const anyShown = (members.get(str(layer.id)) ?? []).some((m) => m.visible !== false)
    return {
      id,
      type: 'group',
      name: str(layer.name),
      ...(layer.visible === false && !anyShown ? { visible: false } : {}),
      ...(layer.locked === true ? { locked: true } : {}),
      ...(layer.collapsed === true ? { collapsed: true } : {}),
      ...(typeof layer.ySort === 'boolean' ? { ySort: layer.ySort as true } : {}),
      children: held.reverse(),
    } as GroupNode
  }
  for (const u of above) topFirst.push(convert(u))
  topFirst.push(entitiesGroup(input.entities, input.entityFolders, pool))
  for (const u of below) topFirst.push(convert(u))
  return typedNodes(topFirst.filter((n): n is SceneNode => n !== null).reverse(), 6)
}

/** Whether a map is already a tree (schema 6 or later). */
export const hasNodeTree = (map: unknown): boolean => isRecord(map) && Array.isArray(map.nodes)

/**
 * Schema 5 and older -> 6: `layers`, `entities`, `entityFolders` and `entitiesIndex` become `nodes` (the rules are at the
 * top of this file) and `schemaVersion` is stamped. A map that already has `nodes` comes back as it is.
 */
export function migrateToNodeTree<T extends object>(map: T): MigrateResult<T> {
  if (!isRecord(map) || hasNodeTree(map)) return { value: map, changed: false }
  const { layers, entities, entityFolders, entitiesIndex, ...rest } = map
  const nodes = layersToNodes({ layers, entities, entityFolders, entitiesIndex })
  const version = typeof rest.schemaVersion === 'number' && rest.schemaVersion > SCHEMA_VERSION ? rest.schemaVersion : SCHEMA_VERSION
  return { value: { ...rest, schemaVersion: version, nodes } as unknown as T, changed: true }
}

// ── reading a map either way ───────────────────────────────────────────────────────────────────────

/** The tree of a map of any schema: its `nodes`, or the tree its layers and entities migrate to (nothing is changed). */
export function nodesOfMap(map: unknown): SceneNode[] {
  if (!isRecord(map)) return []
  if (Array.isArray(map.nodes)) return typedNodes(map.nodes, typeof map.schemaVersion === 'number' ? map.schemaVersion : undefined)
  return layersToNodes(map)
}

/** Every picture of the graphics library a map draws, each once: its Sprites and the plants of its Vegetation. */
export function graphicIdsOfMap(map: unknown): string[] {
  const nodes = nodesOfMap(map)
  const plants = walk(nodes).flatMap(({ node }) => (node.type === 'scatter' ? recipeOf(node.recipe).plants : []))
  return [...new Set([...allPictures(nodes), ...plants].flatMap((p) => (typeof p.graphicId === 'string' ? [p.graphicId] : [])))]
}

/** Every entity of a map of any schema, in tree order, as the engine reads it: its node with all its components (sceneEntity.ts). */
export const entitiesOfMap = (map: unknown): ReturnType<typeof engineEntityOf>[] => allEntities(nodesOfMap(map)).map(engineEntityOf)

// ── v6 -> v7 ───────────────────────────────────────────────────────────────────────────────────────
//
// Schema 7 types the nodes (see shared/sceneTree.ts), and schema 8 makes YSort a modifier:
//  * an image layer becomes a Node (holding a YSort when it was y-sorted) holding its pictures (Sprite) and groups; its
//    `z` stays on it (the depth of the sprites inside);
//  * a locked group of pictures (inside an image layer) becomes an unlocked Node with `pickAsOne`;
//  * a group that was y-sorted gets a YSort child (`<group id>:ysort`; below it everything is y-sorted), unless
//    something below it turned y-sort off: then its children that were y-sorted get one; a y-sorted picture outside a
//    y-sorted Node is wrapped in a Node (`<picture id>:ysort`) holding it and a YSort;
//  * a schema 7 YSort (a container) becomes a Node holding a YSort;
//  * a `look` field (tile layers, image layers, pictures) becomes a Look child (`<owner id>:look`);
//  * an entity's Sprite, Collider, Area, Movement and Event components become its child nodes (shared/sceneEntity.ts);
//  * tile layers and pictures get `children` (they may hold a Look).

// The types whose `look` field becomes a Look child.
const TAKES_LOOK = new Set(['tile', 'picture', 'image', 'group', 'ySort'])

const CONTAINERS_NEEDING_CHILDREN = new Set(['group', 'tile', 'picture', 'collision', 'entity', 'body', 'area'])

// `ySort: true` on a Node or entity is the schema 12 field, and a TileMapLayer's `ySort` (true or false) is its own Y Sort
// (Godot's y_sort_enabled); the schema 6 / 7 boolean of any node (`legacy`: the map is older than schema 8) or of anything
// else is the old one.
const isOldYSort = (n: Rec, legacy: boolean): boolean =>
  typeof n.ySort === 'boolean' && (legacy || (n.type === 'tile' ? false : n.ySort === false || (n.type !== 'group' && n.type !== 'entity')))

function needsTyping(list: readonly unknown[], legacy: boolean): boolean {
  return list.some((n) => {
    if (!isRecord(n)) return false
    if (n.type === 'image' || isOldYSort(n, legacy) || ('look' in n && TAKES_LOOK.has(str(n.type)))) return true
    // A schema 7 YSort held nodes; a schema 8 one is a modifier with no children.
    if (n.type === 'ySort' && 'children' in n) return true
    if (CONTAINERS_NEEDING_CHILDREN.has(str(n.type)) && !Array.isArray(n.children)) return true
    if (n.type === 'entity' && isRecord(n.components) && NODE_COMPONENTS.some((c) => c in (n.components as Rec))) return true
    return Array.isArray(n.children) && needsTyping(n.children, legacy)
  })
}

const lookChildren = (owner: Rec, look: unknown): SceneNode[] =>
  isRecord(look) ? [{ id: `${str(owner.id)}:look`, type: 'look', name: 'Look', look } as SceneNode] : []
const ySortChild = (ownerId: string): SceneNode => ({ id: `${ownerId}:ysort`, type: 'ySort', name: 'YSort' }) as unknown as SceneNode

// Where a node sits for y-sort: `sorted` = the nearest y-sort value set above it said on; `inYSort` = it is already
// below a YSort node made here (everything there sorts).
interface SortPlace {
  sorted: boolean
  inYSort: boolean
  /** The map is older than schema 8: a boolean `ySort` of any node is the old field. */
  legacy: boolean
}

const top = (legacy: boolean): SortPlace => ({ sorted: false, inYSort: false, legacy })

// Some node below opts out of y-sort (`ySort: false`): a YSort above it would sort it anyway.
const optsOut = (list: readonly unknown[]): boolean =>
  list.some((n) => isRecord(n) && (n.ySort === false || (Array.isArray(n.children) && optsOut(n.children))))

// Something that is not a node (or a node with a `children` that is not a list, or a `ySort` that is not a boolean) is
// kept as it is, for the validator to report.
function typedList(list: readonly unknown[], place: SortPlace, inImage = false): SceneNode[] {
  return list.map((n) => (isRecord(n) ? typedNode(n, place, inImage) : (n as SceneNode)))
}

function typedNode(node: Rec, place: SortPlace, inImage: boolean): SceneNode {
  const { ySort: rawYSort, look, ...rest } = node
  // `ySort: true` on a Node or entity of a schema 8+ map is the new field, kept as it is; the old boolean is read below.
  const old = isOldYSort(node, place.legacy)
  const ySort = old ? rawYSort : undefined
  if (rawYSort !== undefined && !old) rest.ySort = rawYSort
  // A locked group of pictures was picked as one; locking a Node now freezes it, so it becomes `pickAsOne`.
  if (node.type === 'group' && inImage && node.locked === true) {
    delete rest.locked
    rest.pickAsOne = true
  }
  if (node.children !== undefined && !Array.isArray(node.children)) return { ...rest } as unknown as SceneNode
  const children = Array.isArray(node.children) ? node.children : []
  const here = node.type === 'ySort' ? true : typeof ySort === 'boolean' ? ySort : place.sorted
  const below: SortPlace = { sorted: here, inYSort: place.inYSort, legacy: place.legacy }
  switch (node.type) {
    case 'image':
    case 'group':
    case 'ySort': {
      // A YSort sorts everything below it, so a branch with something below that opts out stays a Node (and its
      // children that sort become YSorts themselves).
      const ySorted = !place.inYSort && here && !optsOut(children)
      const inner: SortPlace = { sorted: here, inYSort: place.inYSort || ySorted, legacy: place.legacy }
      const typed = typedList(children, inner, inImage || node.type === 'image')
      // A schema 8 tree may already hold a YSort here (a schema 7 YSort holding one is not possible).
      const sort = ySorted && !typed.some((c) => (c.type as string) === 'ySort') ? [ySortChild(str(node.id))] : []
      return { ...rest, type: 'group', children: [...lookChildren(node, look), ...typed, ...sort] } as SceneNode
    }
    case 'picture': {
      const picture = { ...rest, children: [...typedList(children, below), ...lookChildren(node, look)] } as SceneNode
      if (!here || place.inYSort) return picture
      const id = `${str(node.id)}:ysort`
      return { id, type: 'group', name: `${str(node.name) || 'Sprite'} (y-sort)`, children: [picture, ySortChild(id)] } as SceneNode
    }
    case 'tile':
      return { ...rest, children: [...typedList(children, below), ...lookChildren(node, look)] } as SceneNode
    case 'entity': {
      const entity = { ...rest, children: typedList(children, below) } as unknown as EntityNode
      return entityWithComponents(entity, componentsOfEntity(entity))
    }
    default: {
      // A Look node keeps its look; a look where none is drawn (a terrain layer's, say) is kept for the validator to warn about.
      const out = look !== undefined ? { ...rest, look } : rest
      if (isContainer(node as unknown as SceneNode)) return { ...out, children: typedList(children, below) } as SceneNode
      return out as unknown as SceneNode
    }
  }
}

const typedCache = new WeakMap<readonly unknown[], SceneNode[]>()

/**
 * A tree of schema 6 to 12 as schema 13 (the rules above, `componentNodesToFields` and `looksToBack`). The same array when it already
 * is; cached per array. `version` is the map's `schemaVersion` (a boolean `ySort` of a Node means the old field below
 * schema 8, a Look reaches everything it is in below schema 13; without one they are the new ones): pass it when a map is at hand.
 */
export function typedNodes(nodes: readonly unknown[], version?: number): SceneNode[] {
  const hit = typedCache.get(nodes)
  if (hit) return hit
  const legacy = typeof version === 'number' && version < 8
  const typed = needsTyping(nodes, legacy) ? typedList(nodes, top(legacy)) : (nodes as SceneNode[])
  const fields = hasComponentNodes(typed) ? componentNodesToFields(typed) : typed
  const layers = hasEncountersNodes(fields) ? encountersToPluginLayers(fields) : fields
  const out = typeof version === 'number' && version < LOOK_ORDER_SCHEMA_VERSION ? looksToBack(layers) : layers
  typedCache.set(nodes, out)
  return out
}

// ── schema 12 -> 13 ────────────────────────────────────────────────────────────────────────────────

/** A Look reaches what lies above it (what is drawn after it) from this version on; before, it reached everything it was in. */
export const LOOK_ORDER_SCHEMA_VERSION = 13

/** Schema 12 -> 13: every Look first in what it is in, so it goes on reaching all of it. The same array when nothing moves. */
export function looksToBack(nodes: SceneNode[]): SceneNode[] {
  let changed = false
  const inner = nodes.map((node) => {
    const children = (node as { children?: unknown } | null)?.children
    if (!Array.isArray(children)) return node
    const next = looksToBack(children as SceneNode[])
    if (next === children) return node
    changed = true
    return { ...node, children: next } as SceneNode
  })
  const isLook = (n: SceneNode) => n?.type === 'look'
  const at = inner.findLastIndex(isLook)
  if (at > 0 && !inner.slice(0, at + 1).every(isLook)) return [...inner.filter(isLook), ...inner.filter((n) => !isLook(n))]
  return changed ? inner : nodes
}

// ── schema 11 -> 12 ────────────────────────────────────────────────────────────────────────────────
//
// Only what draws or has a shape stays a node. The nodes that stood for components leave the tree:
//  * Wander / PlayerController / Mover / Patrol / Follow / Platform (the first one) -> `components.Movement` of the entity
//    (`{ controller, ...props }`: wander / player / none / patrol / follow / platform), Sight -> `components.Sight`,
//    Event -> `components.Event` (the same props, so play does not change; a Node holding one becomes an entity);
//  * a YSort -> `ySort: true` on its Node or entity (a hidden YSort was switched off: no field);
//  * a plugin node (`{ type: 'plugin', kind: 'creatures.trainerTeam', props }`, briefly made by the editor) -> the
//    component named after its kind (shared/plugins/components.ts).
// Ids of the removed nodes are gone; nothing refers to them (event graphs name entities, not their component nodes).

/** The movement node types of schema 11 and the Movement `controller` each one stood for. */
export const LEGACY_MOVEMENT_CONTROLLERS: Readonly<Record<string, string>> = {
  wander: 'wander',
  playerController: 'player',
  mover: 'none',
  patrol: 'patrol',
  follow: 'follow',
  platform: 'platform',
}

// A schema 7 YSort held nodes; only the childless one is the schema 8 modifier.
const isLegacyComponentChild = (c: unknown): boolean =>
  isRecord(c) &&
  typeof c.type === 'string' &&
  (c.type in LEGACY_MOVEMENT_CONTROLLERS || c.type === 'sight' || c.type === 'event' || (c.type === 'ySort' && !Array.isArray(c.children)) || isPluginNode(c))

const isPluginNode = (c: Rec): boolean => c.type === 'plugin' && typeof c.kind === 'string' && c.kind.indexOf('.') > 0

/** Whether a tree still holds a node that schema 12 turned into a component or a field. */
export function hasComponentNodes(list: readonly unknown[]): boolean {
  return list.some((n) => isRecord(n) && Array.isArray(n.children) && (n.children.some(isLegacyComponentChild) || hasComponentNodes(n.children)))
}

const propsOf = (n: Rec): Rec => (isRecord(n.props) ? n.props : {})

/**
 * Schema 11 -> 12: the component nodes of every Node and entity become fields (the rules above). Pure and idempotent; the
 * same array comes back when there is nothing to convert.
 */
export function componentNodesToFields(nodes: SceneNode[]): SceneNode[] {
  let changed = false
  const out = nodes.map((node) => {
    const children = (node as { children?: unknown }).children
    if (!Array.isArray(children)) return node
    const inner = componentNodesToFields(children as SceneNode[])
    let next: SceneNode = inner !== children ? ({ ...node, children: inner } as SceneNode) : node
    if ((next.type === 'group' || next.type === 'entity') && inner.some(isLegacyComponentChild)) next = withComponentFields(next)
    if (next !== node) changed = true
    return next
  })
  return changed ? out : nodes
}

function withComponentFields(node: TypedGroupNode | EntityNode): SceneNode {
  const list = (node.children ?? []) as unknown as Rec[]
  const movement = list.find((c) => typeof c.type === 'string' && c.type in LEGACY_MOVEMENT_CONTROLLERS)
  const sight = list.find((c) => c.type === 'sight')
  const event = list.find((c) => c.type === 'event')
  const ySort = list.some((c) => c.type === 'ySort' && c.visible !== false)
  const rest = list.filter((c) => !isLegacyComponentChild(c)) as unknown as SceneNode[]
  const fields: Record<string, Record<string, unknown>> = {}
  if (movement) fields.Movement = { controller: LEGACY_MOVEMENT_CONTROLLERS[str(movement.type)], ...propsOf(movement) }
  if (sight) fields.Sight = propsOf(sight)
  if (event) fields.Event = propsOf(event)
  // The first plugin node of a kind wins; one the entity already has as a component keeps that.
  for (const c of list) if (isPluginNode(c) && fields[str(c.kind)] === undefined && !(node.type === 'entity' && isRecord(node.components) && str(c.kind) in node.components)) fields[str(c.kind)] = propsOf(c)
  const base = { ...node, children: rest }
  if (ySort) base.ySort = true
  if (base.type === 'entity') return { ...base, components: { ...base.components, ...fields } } as EntityNode
  return Object.keys(fields).length > 0 ? entityFromGroup(base as TypedGroupNode, fields) : (base as SceneNode)
}

/** The schema whose z is relative (Godot's z_index): maps older than it go through `relativeZ`. */
export const RELATIVE_Z_SCHEMA_VERSION = 9

/**
 * Schema 8 -> 9: z adds up down the tree, like Godot's relative z_index. Before, the nearest z replaced the ones above
 * it (sprites took the nearest Node z, a TileMap only its own), so every z becomes its difference from the nearest z
 * above it, and a TileMap-like layer without z inside a Node with one gets minus that z: every layer keeps the depth it
 * had. A Sprite's z (its order in its run) and a StaticBody's (never drawn) are not part of it. Pure; the same array
 * comes back when nothing changes. Run it once per map: `migrateMap` only does so for maps older than schema 9.
 */
export function relativeZ(nodes: SceneNode[]): SceneNode[] {
  const visit = (list: SceneNode[], near: number): SceneNode[] => {
    let changed = false
    const out = list.map((node) => {
      let next = node
      let below = near
      if (isBranch(node) || isCellLayer(node)) {
        const z = node.z
        if (z !== undefined) {
          below = z
          if (near !== 0) next = { ...node, z: z - near } as SceneNode
        } else if (isCellLayer(node) && near !== 0) {
          next = { ...node, z: -near } as SceneNode
        }
      }
      const children = (next as { children?: SceneNode[] }).children
      if (Array.isArray(children)) {
        const kids = visit(children, below)
        if (kids !== children) next = { ...next, children: kids } as SceneNode
      }
      if (next !== node) changed = true
      return next
    })
    return changed ? out : list
  }
  return visit(nodes, 0)
}

// ── the core Encounters layer -> the Creatures plugin's layer ────────────────────────────────────────
//
// Up to schema 12 the map had a core `encounters` layer (where wild encounters happen). It belongs to the Creatures plugin:
// it is read as that plugin's map layer, a `pluginLayer` of kind `creatures.encounters` (the same cells; shared/plugins/layers.ts).

/** The kind the old core `encounters` layer is read as. */
export const LEGACY_ENCOUNTERS_KIND = 'creatures.encounters'

/** Whether a tree still holds an old core `encounters` node. */
export function hasEncountersNodes(list: readonly unknown[]): boolean {
  return list.some((n) => isRecord(n) && (n.type === 'encounters' || (Array.isArray(n.children) && hasEncountersNodes(n.children))))
}

/** Every `encounters` node as the Creatures plugin's layer. Pure; the same array when there is none. */
export function encountersToPluginLayers(nodes: SceneNode[]): SceneNode[] {
  let changed = false
  const out = nodes.map((node) => {
    const raw = node as unknown as Rec
    if (raw.type === 'encounters') {
      changed = true
      return { ...raw, type: 'pluginLayer', kind: LEGACY_ENCOUNTERS_KIND } as unknown as SceneNode
    }
    if (!Array.isArray(raw.children)) return node
    const inner = encountersToPluginLayers(raw.children as SceneNode[])
    if (inner === raw.children) return node
    changed = true
    return { ...raw, children: inner } as unknown as SceneNode
  })
  return changed ? out : nodes
}
