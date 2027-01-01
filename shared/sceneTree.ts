// The scene tree of a map: one tree of nodes for everything a map holds (groups, tile / image / collision / terrain /
// plugin / objects layers, pictures, collision items, entities), the way Godot's scene tree works. See
// docs/node-tree-plan.md ("Implementation decisions") for the model and docs/maps.md for the file format (schema 6).
//
// A map's `nodes` are the children of the map root. Children are stored in DRAW ORDER: the first child draws first, at
// the back. The editor's panel lists a container's children last-first, so the top row is the one drawn on top.
//
// Everything here is pure and immutable: an operation that changes nothing (or is refused) returns the very same array
// or object it was given; a change copies only the path down to what changed. No DOM, Node or editor imports; keep the
// syntax type-strippable (no enums, namespaces or parameter properties).

import type { ShapePoint } from './collisionShapes.ts'
import type { VarDecl } from './engine/variables.ts'
import type { LookSet } from './look/types.ts'
import type { EditorImageCrop, EditorTile } from './mapTypes.ts'
import { cellGroupId, collisionItems, shiftCells } from './collisionLayers.ts'
import type { ScatterRecipe } from './scatter/recipe.ts'
import type { CollisionItem, CollisionLayerLike } from './collisionLayers.ts'
import { cloneJson } from './engine/util.ts'
import type { CellSize } from './cellKeys.ts'
import { isOffGrid } from './engine/placement.ts'
import { NODE_TYPES } from './nodeTypes.ts'

// ── node types ─────────────────────────────────────────────────────────────────────────────────────
//
// Scene nodes sit in the map root or a Node (`group`): Node, TileMap (`tile`), Terrain, Encounters, Objects, StaticBody
// (`collision`, the map's collision: painted tiles and shapes) and Entity; a Sprite (`picture`) sits in a Node.
// A Look is a modifier node that grades its parent. Only what draws or has a shape is a node (schema 12): an entity's
// AnimatedSprite (Sprite), StaticBody (`body`: a solid Collider) and Area (`area`: where its events trigger), each with a
// CollisionShape. What works like a component (Movement, Sight, Event) is stored in the entity's own `components`, and
// y-sorting is the `ySort` field of a Node; see shared/sceneEntity.ts. `canHold` says what may sit where.

export type SceneNodeType =
  | 'group'
  | 'tile'
  | 'terrain'
  | 'pluginLayer'
  | 'pluginNode'
  | 'objects'
  | 'picture'
  | 'look'
  | 'scatter'
  | 'collision'
  | 'collisionTiles'
  | 'collisionShape'
  | 'entity'
  | 'animatedSprite'
  | 'body'
  | 'area'
  | 'instance'

/** Cells of a layer node: the map cell index -> the tile (a collision layer's cells are `__collision__` markers). */
export type NodeCells = Record<number | string, EditorTile>

interface NodeBase {
  id: string
  type: SceneNodeType
  name: string
  /** Absent = shown. */
  visible?: boolean
  /** Absent = unlocked. */
  locked?: boolean
  /** Groups it is in (Godot's groups): event nodes and commands find nodes by them. Absent = none. */
  groups?: string[]
}

interface ContainerFields {
  /** In draw order (the first child draws first). */
  children: SceneNode[]
  /** Shown closed in the list (view state, not an undo step). */
  collapsed?: boolean
}

/** Drawing settings of a Node, passed down to what is below it. */
interface CanvasFields {
  /** Game depth of the sprites below it that have no nearer setting (nearest set value wins). */
  z?: number
  /** Multiplies the opacity of the sprites below it (1 = opaque). */
  opacity?: number
  /** A click on a sprite below it on the canvas picks every sprite below it (until it is opened from the list). */
  pickAsOne?: boolean
  /** The sprites below it draw sorted by their feet among the characters (schema 12; before, a YSort child node). Absent = off. */
  ySort?: true
}

/**
 * The transform of a Node, like Godot's Node2D: its anchor (`x`, `y`, map pixels; absent = the map's origin) and its
 * rotation in degrees. Children are stored at their own map positions; moving or rotating a Node in the editor carries
 * what is below it along (`translateSubtree`, `rotateSubtree`).
 */
interface TransformFields {
  x?: number
  y?: number
  /** Degrees, clockwise (absent = 0). */
  rotation?: number
  /** The id of the prefab it was placed from (Save as Prefab offers to update that one). */
  prefab?: string
}

/**
 * Node: holds any scene node (the folders, picture groups, image layers and entity folders of old maps). A Node that is
 * given a component (AnimatedSprite, StaticBody, Area, Movement, Sight, Event) becomes an Entity (`promoteNodes`): the
 * editor shows both as one kind of node.
 */
export interface GroupNode extends NodeBase, ContainerFields, CanvasFields, TransformFields {
  type: 'group'
}

/** TileMap: painted tiles. May hold a Look. */
export interface TileLayerNode extends NodeBase, ContainerFields {
  type: 'tile'
  data?: NodeCells
  /** A scene's layer (shared/sceneCells.ts): `data` keys are `"col,row"` offsets from the tile whose anchor this is. */
  cellAnchor?: { x: number; y: number }
  /**
   * Its cells in pixels: 16 or 8 for finer tiles than the map's 32 px (absent = 32; shared/cellKeys.ts, docs/tilesets.md "Cell
   * size"). `data` then counts these cells. The game still moves on 32 px tiles.
   */
  cellSize?: CellSize
  z?: number
  /** Multiplies with the opacity of the Nodes above it (1 = opaque, absent = 1); Godot's modulate alpha. */
  opacity?: number
  /** Godot's TileMapLayer y_sort_enabled: its tiles sort with the characters by their y-sort origin (tall trees, houses). */
  ySort?: boolean
  /** Godot's collision_enabled: false = the collision of its tiles (TileData) is left out. Absent = on. */
  collisionEnabled?: boolean
}

/**
 * Sprite: one freely placed picture, drawn at a pixel position (its anchor: bottom-centre of the picture). It is either
 * a sprite asset (`assetId`, its first frame) or a plain picture from the graphics library (`graphicId`), never both. May
 * hold a Look.
 */
export interface PictureNode extends NodeBase, ContainerFields {
  type: 'picture'
  /** Sprite (character) id, e.g. `objects/chest`. */
  assetId?: string
  /** Graphic id (a picture under project/graphics), e.g. `scenery/clouds.png`. */
  graphicId?: string
  crop?: EditorImageCrop
  x: number
  y: number
  /** Draw order among the sprites next to it (ties keep tree order). */
  z?: number
  scale?: number
  flipX?: boolean
  flipY?: boolean
  opacity?: number
  /** Degrees, clockwise, around the origin (absent = 0). */
  rotation?: number
  /** Where the anchor sits on the picture, as fractions of its size (absent = 0.5, 1: the bottom centre). */
  originX?: number
  originY?: number
}

/** Look: the colour grading (and drop shadow) of the TileMap or Sprite it is in; in a Node, or at the top of the map, of what comes after it (the rows above it in the Scene panel). */
export interface LookNode extends NodeBase {
  type: 'look'
  look: LookSet
}

/** StaticBody of the map: its collision, as sets of painted tiles and single shapes. The painted cells are this node's `data`. */
export interface CollisionLayerNode extends NodeBase, ContainerFields {
  type: 'collision'
  /** Cells; `group` = the id of a `collisionTiles` child (a cell with no or an unknown group belongs to the first one). */
  data?: NodeCells
  /** A scene's layer (shared/sceneCells.ts): `data` keys are `"col,row"` offsets from the tile whose anchor this is. */
  cellAnchor?: { x: number; y: number }
  z?: number
}

/**
 * Scatter: an area plants grow in (docs/scatter.md): painted tiles (`data`, `__collision__` markers like a StaticBody's) and
 * closed CollisionShapes in map pixels, with the `recipe` of what grows there. The plants are not nodes: they are worked out from
 * the recipe and the place (shared/scatter/place.ts), the same ones everywhere.
 */
export interface ScatterNode extends NodeBase, ContainerFields {
  type: 'scatter'
  data?: NodeCells
  /** The size of its cells in pixels (16 or 8; absent = 32): the finest brush it was painted with. */
  cellSize?: CellSize
  /** As on a TileMap: `data` keys are `"col,row"` offsets from the tile whose anchor this is. */
  cellAnchor?: { x: number; y: number }
  z?: number
  opacity?: number
  recipe: ScatterRecipe
}

/** A named set of the painted cells of its collision layer (the cells whose `group` is its id). */
export interface CollisionTilesNode extends NodeBase {
  type: 'collisionTiles'
}

/** A box bottom-centred on an entity's anchor, then shifted (the Collider box). */
export interface ShapeBox {
  width: number
  height: number
  offsetX: number
  offsetY: number
}

/**
 * CollisionShape: a closed polygon or an open line (`points`, in map pixels in the map's StaticBody, relative to the
 * anchor in an entity), or, in an entity, a `box`. `name` is '' when it has none.
 */
export interface CollisionShapeNode extends NodeBase {
  type: 'collisionShape'
  points: ShapePoint[]
  closed: boolean
  /** In an entity's body or area: a box instead of the points. */
  box?: ShapeBox
}

/**
 * An entity: a Node with components (shown as a Node in the editor). The node id is the entity id. Its own `components`
 * are its Transform (and any component this engine does not know); the others are its children, next to any scene node a
 * Node may hold.
 */
export interface EntityNode extends NodeBase, ContainerFields, CanvasFields {
  type: 'entity'
  x: number
  y: number
  /** Degrees, clockwise: turns its AnimatedSprite (absent = 0). */
  rotation?: number
  /** The id of the prefab it was placed from. */
  prefab?: string
  /** Its variables (Node scope; a self switch is a bool here), Godot's exported vars. Absent = none. */
  vars?: VarDecl[]
  components: Record<string, Record<string, unknown> | undefined>
}

/** AnimatedSprite: the entity's Sprite component (`props`, without `visible`: that is the node's eye). */
export interface AnimatedSpriteNode extends NodeBase {
  type: 'animatedSprite'
  props: Record<string, unknown>
}

/** StaticBody of an entity: its solid Collider, the shape of its CollisionShape (a one-tile box without one). */
export interface BodyNode extends NodeBase, ContainerFields {
  type: 'body'
}

/**
 * Area of an entity: where its events trigger (non-solid) and its body signals come from. Like the map's StaticBody it
 * holds painted tiles (`collisionTiles` items; the cells are its `cells`) and any number of CollisionShapes (relative to
 * the entity's anchor). An entity may have several Areas.
 */
export interface AreaNode extends NodeBase, ContainerFields {
  type: 'area'
  /** Painted tiles: "dc,dr" offsets from the tile of the entity's anchor; `group` = the id of a `collisionTiles` child. */
  cells?: AreaCells
}

/** The painted tiles of an Area, keyed "column offset,row offset" from the tile of its entity's anchor. */
export type AreaCells = Record<string, { group?: string }>

/**
 * Instance (schema 13): a placed copy of a scene (`project/scenes/<scene>.json`), Godot's "instanced scene". It stores only
 * what differs from the scene: its anchor, `overrides` (a sparse deep patch per scene node id) and the nodes `added`
 * under the scene's nodes. It holds no children of its own: `expandInstance` (shared/sceneInstance.ts) builds the subtree
 * the map draws, validates and exports.
 */
export interface InstanceNode extends NodeBase {
  type: 'instance'
  /** The scene's id: its path under project/scenes without `.json` (`npcs/villager`). */
  scene: string
  x?: number
  y?: number
  /** Degrees, clockwise (absent = 0). */
  rotation?: number
  /** Scene node id -> the properties that differ from the scene (`null` = the property is removed). */
  overrides?: Record<string, Record<string, unknown>>
  /** The scene's nodes are shown under it and editable (each edit becomes an override). */
  editable?: true
  /** Scene node id -> nodes the author added under that node (in the expanded namespace: their ids are the map's own). */
  added?: Record<string, SceneNode[]>
}

export type SceneNode =
  | GroupNode
  | TileLayerNode
  | PictureNode
  | LookNode
  | ScatterNode
  | CollisionLayerNode
  | CollisionTilesNode
  | CollisionShapeNode
  | TerrainNode
  | PluginLayerNode
  | PluginNodeNode
  | ObjectsLayerNode
  | EntityNode
  | AnimatedSpriteNode
  | BodyNode
  | AreaNode
  | InstanceNode

export interface TerrainNode extends NodeBase {
  type: 'terrain'
  data?: NodeCells
  z?: number
  /** The terrain kind of each tile painted on it (`terrainTileKey` -> a name: "tall grass", "ice"); On Terrain reads them. */
  kinds?: Record<string, string>
}

/**
 * A map layer a plugin adds (`kind`: `<pluginId>.<name>`, declared in its manifest's `layers`, shared/plugins/layers.ts):
 * painted cells the plugin reads, like the Creatures plugin's Encounters (`creatures.encounters`). One of each kind per map.
 * The core `encounters` layer of schema 12 and before is read as `creatures.encounters` (`typedNodes`).
 */
export interface PluginLayerNode extends NodeBase {
  type: 'pluginLayer'
  kind: string
  data?: NodeCells
  z?: number
}

/**
 * A node of a type a plugin adds (`kind`: `<pluginId>.<name>`, declared in its manifest's `nodeTypes`,
 * shared/plugins/pluginNodes.ts): a box on the map, bottom-centred on its anchor (`x`, `y`, map pixels), with props of its
 * own. A leaf; it sits in the map, a Node or an entity (moved with it). The game part of its plugin makes what it is in the game.
 */
export interface PluginNodeNode extends NodeBase {
  type: 'pluginNode'
  kind: string
  x: number
  y: number
  /** Its box in pixels. */
  width: number
  height: number
  /** Its values (only the ones that differ from the type's defaults need to be stored). */
  props: Record<string, unknown>
}

/** Kept for old maps. */
export interface ObjectsLayerNode extends NodeBase {
  type: 'objects'
  data?: NodeCells
  z?: number
}

export type ContainerNode = GroupNode | TileLayerNode | PictureNode | ScatterNode | CollisionLayerNode | EntityNode | BodyNode | AreaNode
/** Node: what holds scene nodes (and the map root): a plain Node or one with components (an entity). */
export type BranchNode = GroupNode | EntityNode
/** The nodes that are layers of the exported map: a tile layer, the map's static body or one of the gameplay layers. */
export type LayerNode = TileLayerNode | ScatterNode | CollisionLayerNode | TerrainNode | PluginLayerNode | ObjectsLayerNode
/** Layers that hold painted cells of a tileset (everything but the static body). */
export type CellLayerNode = TileLayerNode | TerrainNode | PluginLayerNode | ObjectsLayerNode
/** Layers that hold painted cells (`data`): the cell layers, the static body and the areas of Scatter nodes. */
export type DataLayerNode = CellLayerNode | CollisionLayerNode | ScatterNode
/** The nodes that are components of an entity. */
export type ComponentNode = AnimatedSpriteNode | BodyNode | AreaNode

// ── the type table ─────────────────────────────────────────────────────────────────────────────────
// The table itself (labels, icons, property schemas) is the node type registry, shared/nodeTypes.ts.

export { NODE_TYPES, nodeTypeInfo, nodeInfoOf } from './nodeTypes.ts'
export type { NodeCategory, NodeTypeInfo, NodeProp } from './nodeTypes.ts'

/** Every node type, in the order the Add Node menu lists them. */
export const NODE_TYPE_LIST: readonly SceneNodeType[] = [
  'group',
  'tile',
  'picture',
  'scatter',
  'look',
  'terrain',
  'pluginLayer',
  'pluginNode',
  'objects',
  'collision',
  'collisionTiles',
  'collisionShape',
  'entity',
  'animatedSprite',
  'body',
  'area',
  'instance',
]

// ── type guards ────────────────────────────────────────────────────────────────────────────────────

const CONTAINER_TYPES: ReadonlySet<SceneNodeType> = new Set(Object.values(NODE_TYPES).filter((t) => t.container).map((t) => t.type))
const COMPONENT_TYPES: readonly SceneNodeType[] = ['animatedSprite', 'body', 'area']

export const isContainer = (node: SceneNode): node is ContainerNode => CONTAINER_TYPES.has(node.type)
export const isBranch = (node: SceneNode): node is BranchNode => node.type === 'group' || node.type === 'entity'
/** A Node of the scene (with or without components): what the editor shows as "Node". */
export const isSceneNode = isBranch
export const isLayerNode = (node: SceneNode): node is LayerNode =>
  node.type === 'tile' || node.type === 'scatter' || node.type === 'collision' || node.type === 'terrain' || node.type === 'pluginLayer' || node.type === 'objects'
export const isDataLayer = (node: SceneNode): node is DataLayerNode => isCellLayer(node) || node.type === 'collision' || node.type === 'scatter'
export const isCellLayer = (node: SceneNode): node is CellLayerNode => node.type === 'tile' || node.type === 'terrain' || node.type === 'pluginLayer' || node.type === 'objects'
export const isEntityNode = (node: SceneNode): node is EntityNode => node.type === 'entity'
export const isInstanceNode = (node: SceneNode): node is InstanceNode => node.type === 'instance'
export const isPictureNode = (node: SceneNode): node is PictureNode => node.type === 'picture'
export const isComponentNode = (node: SceneNode): node is ComponentNode => COMPONENT_TYPES.includes(node.type)

/** The children of a node, in draw order (none for a leaf). */
export function childrenOf(node: SceneNode): readonly SceneNode[] {
  return isContainer(node) ? (node.children ?? NO_NODES) : NO_NODES
}
const NO_NODES: readonly SceneNode[] = []

/** The children of a node as the panel lists them: last first, so the top row is drawn on top. */
export function panelChildren(node: SceneNode): SceneNode[] {
  return childrenOf(node).slice().reverse()
}

// ── walking and finding ────────────────────────────────────────────────────────────────────────────

export interface WalkEntry {
  node: SceneNode
  /** From the root down to the node's parent (empty at the root). */
  ancestors: readonly SceneNode[]
  /** Position among its siblings (draw order). */
  index: number
  depth: number
}

/**
 * Every node, depth first in draw order: a node, then its children (first child first). `ancestors` is the path above a
 * node. Pass `ancestors` to walk a subtree whose own ancestors are known.
 */
export function walk(nodes: readonly SceneNode[], ancestors: readonly SceneNode[] = NO_NODES): WalkEntry[] {
  const out: WalkEntry[] = []
  const visit = (list: readonly SceneNode[], above: readonly SceneNode[]) => {
    list.forEach((node, index) => {
      out.push({ node, ancestors: above, index, depth: above.length })
      if (isContainer(node)) visit(childrenOf(node), [...above, node])
    })
  }
  visit(nodes, ancestors)
  return out
}

/**
 * Every node in the order the panel lists them: a container's children last first (a node, then its children). With
 * `open` (the ids of the open nodes: the panel's own view state), the children of every other container are left out;
 * with `closed`, those of a container whose saved `collapsed` flag is set (old maps).
 */
export function walkPanel(nodes: readonly SceneNode[], options: { closed?: boolean; open?: ReadonlySet<string> } = {}): WalkEntry[] {
  const out: WalkEntry[] = []
  const visit = (list: readonly SceneNode[], above: readonly SceneNode[]) => {
    for (let index = list.length - 1; index >= 0; index--) {
      const node = list[index]
      out.push({ node, ancestors: above, index, depth: above.length })
      if (isContainer(node) && !(options.closed && node.collapsed) && (!options.open || options.open.has(node.id))) visit(childrenOf(node), [...above, node])
    }
  }
  visit(nodes, NO_NODES)
  return out
}

/** Where a node is: its parent (null = the map root), its index among the parent's children and the path above it. */
export interface NodeLocation {
  node: SceneNode
  parent: ContainerNode | null
  index: number
  ancestors: readonly SceneNode[]
}

export function locate(nodes: readonly SceneNode[], id: string): NodeLocation | undefined {
  const search = (list: readonly SceneNode[], above: readonly SceneNode[]): NodeLocation | undefined => {
    for (let index = 0; index < list.length; index++) {
      const node = list[index]
      if (node.id === id) return { node, parent: (above[above.length - 1] as ContainerNode | undefined) ?? null, index, ancestors: above }
      if (isContainer(node)) {
        const found = search(childrenOf(node), [...above, node])
        if (found) return found
      }
    }
    return undefined
  }
  return search(nodes, NO_NODES)
}

export function findNode(nodes: readonly SceneNode[], id: string): SceneNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node
    if (isContainer(node)) {
      const found = findNode(childrenOf(node), id)
      if (found) return found
    }
  }
  return undefined
}

/** The path from the root to the node, the node last; undefined when there is no such node. */
export function findPath(nodes: readonly SceneNode[], id: string): SceneNode[] | undefined {
  const at = locate(nodes, id)
  return at ? [...at.ancestors, at.node] : undefined
}

/** The nodes above a node, from the root down (empty for a root node; undefined when there is no such node). */
export function ancestorsOf(nodes: readonly SceneNode[], id: string): readonly SceneNode[] | undefined {
  return locate(nodes, id)?.ancestors
}

/** The container a node sits in: null for a root node, undefined when there is no such node. */
export function parentOf(nodes: readonly SceneNode[], id: string): ContainerNode | null | undefined {
  const at = locate(nodes, id)
  return at ? at.parent : undefined
}

/** Whether `id` is `ancestorId` or one of its descendants. */
export function isWithin(nodes: readonly SceneNode[], id: string, ancestorId: string): boolean {
  const path = findPath(nodes, id)
  return path !== undefined && path.some((n) => n.id === ancestorId)
}

/** Every id in the tree. */
export function nodeIds(nodes: readonly SceneNode[]): Set<string> {
  return new Set(walk(nodes).map((e) => e.node.id))
}

// ── placement rules ────────────────────────────────────────────────────────────────────────────────

const ROOT_CHILDREN: readonly SceneNodeType[] = ['group', 'tile', 'scatter', 'terrain', 'pluginLayer', 'objects', 'collision', 'entity', 'instance', 'pluginNode', 'look']
const BRANCH_CHILDREN: readonly SceneNodeType[] = [...ROOT_CHILDREN, 'picture', ...COMPONENT_TYPES]
const HOLDS: Partial<Record<SceneNodeType, readonly SceneNodeType[]>> = {
  group: BRANCH_CHILDREN,
  tile: ['look'],
  picture: ['look'],
  scatter: ['collisionShape'],
  collision: ['collisionTiles', 'collisionShape'],
  entity: BRANCH_CHILDREN,
  body: ['collisionShape'],
  area: ['collisionTiles', 'collisionShape'],
}
const SINGLETON_TYPES: readonly SceneNodeType[] = ['terrain']

/** What a map holds at most one of: its type, and for a plugin layer its kind too. */
const singletonKey = (type: SceneNodeType, kind?: string): string | null => (SINGLETON_TYPES.includes(type) ? type : type === 'pluginLayer' ? `pluginLayer:${kind ?? ''}` : null)
const singletonKeyOf = (node: SceneNode): string | null => singletonKey(node.type, node.type === 'pluginLayer' ? node.kind : undefined)

/** The slot a child takes in its parent when a parent holds at most one of it (one look, one sprite, one movement...). */
function slotOf(parent: SceneNode | undefined, type: SceneNodeType): string | null {
  if (type === 'look') return type
  if (!parent) return null
  // Every component once per entity, except Areas: a Node may have several.
  if (isBranch(parent) && COMPONENT_TYPES.includes(type) && type !== 'area') return type
  if (parent.type === 'body' && type === 'collisionShape') return 'shape'
  return null
}

/** The types a node at the end of `parentPath` may hold at all (the map root when it is empty), in Add Node menu order. */
export function childTypesOf(parentPath: readonly SceneNode[]): SceneNodeType[] {
  const parent = parentPath[parentPath.length - 1]
  const allowed = parent ? (HOLDS[parent.type] ?? NO_TYPES) : ROOT_CHILDREN
  return NODE_TYPE_LIST.filter((t) => allowed.includes(t))
}

/**
 * Whether a node of `childType` may sit directly under the node at the end of `parentPath` (the path from the root; empty
 * = the map root):
 *
 *  - the root holds the scene nodes (Node, TileMap, Terrain, a plugin's layer, Objects, the map's StaticBody,
 *    Entity) and the map's Look; a Node hold them too, and Sprites (every sprite sits in one: its z, look and y-sort come
 *    from there);
 *  - a TileMap and a Sprite hold only a Look (a sprite inside a sprite makes no sense);
 *  - the map's StaticBody holds collision tiles and shapes, a Scatter node the shapes of its area;
 *  - a Node (with or without components) also holds components: AnimatedSprite, StaticBody and Area (a Node given
 *    one becomes an entity, see `promoteNodes`);
 *  - an entity's StaticBody holds a CollisionShape, an Area collision tiles and shapes like the map's StaticBody;
 *  - every other node holds nothing.
 *
 * A parent holds at most one Look, an entity at most one of each component but Area and its body
 * one shape (an Area holds any number of shapes and tiles items). With `nodes` given, a map also has at most one `terrain` and one plugin layer of each `kind`. `movingId` is a node
 * that is being moved: it (and what is below it) does not count against itself.
 */
export function canHold(parentPath: readonly SceneNode[], childType: SceneNodeType, nodes?: readonly SceneNode[], movingId?: string, kind?: string): boolean {
  return holds(parentPath, childType, nodes, movingId, true, kind)
}

function holds(parentPath: readonly SceneNode[], childType: SceneNodeType, nodes: readonly SceneNode[] | undefined, movingId: string | undefined, checkSlot: boolean, kind?: string): boolean {
  if (!childTypesOf(parentPath).includes(childType)) return false
  const parent = parentPath[parentPath.length - 1]
  const slot = checkSlot ? slotOf(parent, childType) : null
  if (slot !== null) {
    const siblings = parent ? childrenOf(parent) : (nodes ?? NO_NODES)
    if (siblings.some((c) => c.id !== movingId && slotOf(parent, c.type) === slot)) return false
  }
  const key = singletonKey(childType, kind)
  if (nodes && key !== null) {
    // The moving node (and everything below it) is leaving its place, so it does not count against itself.
    return !walk(nodes).some((e) => singletonKeyOf(e.node) === key && e.node.id !== movingId && !e.ancestors.some((a) => a.id === movingId))
  }
  return true
}
const NO_TYPES: readonly SceneNodeType[] = []

/** The types that may be added under the node at the end of `parentPath` right now (the slots and singletons counted). */
export function addableChildTypes(parentPath: readonly SceneNode[], nodes: readonly SceneNode[]): SceneNodeType[] {
  return childTypesOf(parentPath).filter((t) => canHold(parentPath, t, nodes))
}

/** Whether a whole subtree (the node and everything below it) may be placed under `parentPath`. */
export function canPlace(parentPath: readonly SceneNode[], node: SceneNode, nodes?: readonly SceneNode[], movingId?: string): boolean {
  return placesUnder(parentPath, node, nodes, movingId, true)
}

function placesUnder(parentPath: readonly SceneNode[], node: SceneNode, nodes: readonly SceneNode[] | undefined, movingId: string | undefined, checkSlot: boolean): boolean {
  if (!holds(parentPath, node.type, nodes, movingId, checkSlot, node.type === 'pluginLayer' ? node.kind : undefined)) return false
  if (!isContainer(node)) return true
  const here = [...parentPath, node]
  // The singleton rule counts the whole map; inside a subtree it is the subtree's own count that must stay within one.
  // Inside the subtree the slot rule is checked among the children as they are.
  return childrenOf(node).every((child) => placesUnder(here, child, nodes, movingId, false) && slotFree(node, child))
}

// No other child of `parent` takes the slot `child` takes.
function slotFree(parent: SceneNode, child: SceneNode): boolean {
  const slot = slotOf(parent, child.type)
  return slot === null || !childrenOf(parent).some((c) => c !== child && slotOf(parent, c.type) === slot)
}

// Two nodes of the subtree that a map holds only one of (two Terrains, two plugin layers of a kind).
function subtreeHasTwo(node: SceneNode): boolean {
  const keys = walk([node]).map((e) => singletonKeyOf(e.node)).filter((k): k is string => k !== null)
  return new Set(keys).size < keys.length
}

function placeable(nodes: readonly SceneNode[], parentPath: readonly SceneNode[], node: SceneNode, movingId?: string): boolean {
  if (!canPlace(parentPath, node, nodes, movingId)) return false
  return !subtreeHasTwo(node)
}

// ── changing the tree ──────────────────────────────────────────────────────────────────────────────

function withChildren<T extends ContainerNode>(node: T, children: SceneNode[]): T {
  return { ...node, children }
}

const NO_CHILDREN: SceneNode[] = []
// The children list of a container, an empty one (always the same array) when a hand-made node has none.
const kids = (node: ContainerNode): SceneNode[] => node.children ?? NO_CHILDREN

/** Rewrites the children list of the container `parentId` (null = the root); undefined from `fn` = no change. */
function editChildren(nodes: SceneNode[], parentId: string | null, fn: (children: SceneNode[]) => SceneNode[]): SceneNode[] {
  if (parentId === null) return fn(nodes)
  const go = (list: SceneNode[]): SceneNode[] => {
    let changed = false
    const next = list.map((node) => {
      if (!isContainer(node)) return node
      const children = node.id === parentId ? fn(kids(node)) : go(kids(node))
      if (children === kids(node)) return node
      changed = true
      return withChildren(node, children)
    })
    return changed ? next : list
  }
  return go(nodes)
}

const clampIndex = (index: number | undefined, length: number) => (index === undefined || !Number.isFinite(index) ? length : Math.max(0, Math.min(length, Math.floor(index))))

/**
 * `node` put under the container `parentId` (null = the map root) at `index` (default: last = on top). Refused (the
 * same array comes back) when the parent is missing, the placement rules forbid it or the id is already in the tree.
 */
export function insertNode(nodes: SceneNode[], parentId: string | null, node: SceneNode, index?: number): SceneNode[] {
  const parentPath = parentId === null ? NO_NODES : findPath(nodes, parentId)
  if (!parentPath) return nodes
  if (walk([node]).some((e) => nodeIdTaken(nodes, e.node.id))) return nodes
  if (!placeable(nodes, parentPath, node)) return nodes
  return editChildren(nodes, parentId, (children) => {
    const next = children.slice()
    next.splice(clampIndex(index, children.length), 0, node)
    return next
  })
}

function nodeIdTaken(nodes: readonly SceneNode[], id: string): boolean {
  return findNode(nodes, id) !== undefined
}

/** The tiles item a cell belongs to in a collision layer node: its own group when the layer has it, else the first one. */
export function cellGroupOf(layer: CollisionLayerNode, cell: Pick<EditorTile, 'group'>): string | null {
  return cellGroupId({ tileGroups: collisionTileNodes(layer).map((t) => ({ id: t.id, name: t.name })) }, cell)
}

/** The tiles items of a collision layer, in list order. */
export const collisionTileNodes = (layer: CollisionLayerNode): CollisionTilesNode[] => kids(layer).filter((c): c is CollisionTilesNode => c.type === 'collisionTiles')
/** The shapes of a collision layer, in list order. */
export const collisionShapeNodes = (layer: CollisionLayerNode): CollisionShapeNode[] => kids(layer).filter((c): c is CollisionShapeNode => c.type === 'collisionShape')

/** A collision layer node as the layer shape the cell helpers of collisionLayers.ts work on (`tileGroups`, `shapes`). */
export function collisionLayerLike(layer: CollisionLayerNode): CollisionLayerLike & { id: string } {
  return { id: layer.id, type: 'collision', data: layer.data, ...(layer.cellAnchor ? { cellAnchor: layer.cellAnchor } : {}), tileGroups: collisionTileNodes(layer).map((t) => ({ id: t.id, name: t.name })), shapes: collisionShapeNodes(layer) }
}

const shownCellsCache = new WeakMap<CollisionLayerNode, NodeCells | undefined>()

/**
 * The cells of a collision layer the editor draws: without those of a hidden tiles item (hiding an item is a view
 * setting, like Godot's: the game still collides with it). The layer's own `data` when no item is hidden; cached per node.
 */
export function shownCollisionCells(layer: CollisionLayerNode): NodeCells | undefined {
  if (shownCellsCache.has(layer)) return shownCellsCache.get(layer)
  const hidden = new Set(collisionTileNodes(layer).filter((t) => t.visible === false).map((t) => t.id))
  let out = layer.data
  if (hidden.size > 0 && layer.data) {
    const data: NodeCells = {}
    for (const [key, cell] of Object.entries(layer.data)) {
      const owner = cellGroupOf(layer, cell)
      if (owner === null || !hidden.has(owner)) data[key] = cell
    }
    out = data
  }
  shownCellsCache.set(layer, out)
  return out
}

/** The item list of a collision layer node: the tiles items (with their cell counts), then the shapes. */
export const collisionItemsOf = (layer: CollisionLayerNode): CollisionItem[] => collisionItems(collisionLayerLike(layer))

/**
 * The tree without the nodes `ids` (and everything below them). A `collisionTiles` node takes its cells with it. Ids
 * that are not in the tree are ignored; the same array comes back when nothing was removed.
 */
export function removeNodes(nodes: SceneNode[], ids: readonly string[]): SceneNode[] {
  const gone = new Set(ids)
  if (gone.size === 0) return nodes
  const go = (list: SceneNode[]): SceneNode[] => {
    let changed = false
    const out: SceneNode[] = []
    for (const node of list) {
      if (gone.has(node.id)) {
        changed = true
        continue
      }
      if (!isContainer(node)) {
        out.push(node)
        continue
      }
      const children = go(kids(node))
      let next: SceneNode = children === kids(node) ? node : withChildren(node, children)
      // Cells go with the tiles item they belonged to (judged against the layer as it was, as removeCollisionItem does).
      if (node.type === 'collision') next = withoutCellsOfRemoved(node, next as CollisionLayerNode, gone)
      else if (node.type === 'area') next = withoutAreaCellsOfRemoved(node, next as AreaNode, gone)
      if (next !== node) changed = true
      out.push(next)
    }
    return changed ? out : list
  }
  return go(nodes)
}

// The same for an Area's cells.
function withoutAreaCellsOfRemoved(before: AreaNode, after: AreaNode, gone: ReadonlySet<string>): AreaNode {
  const tiles = kids(before).filter((c) => c.type === 'collisionTiles')
  if (!tiles.some((t) => gone.has(t.id)) || !before.cells) return after
  const first = tiles[0]?.id ?? null
  const cells: AreaCells = {}
  for (const [key, cell] of Object.entries(before.cells)) {
    const owner = cell.group && tiles.some((t) => t.id === cell.group) ? cell.group : first
    if (owner === null || !gone.has(owner)) cells[key] = cell
  }
  return { ...after, cells }
}

// `after` without the cells that belonged (in `before`) to a tiles item that is gone.
function withoutCellsOfRemoved(before: CollisionLayerNode, after: CollisionLayerNode, gone: ReadonlySet<string>): CollisionLayerNode {
  const goneTiles = collisionTileNodes(before).filter((t) => gone.has(t.id))
  if (goneTiles.length === 0 || !before.data) return after
  const data: NodeCells = {}
  let dropped = false
  for (const [key, cell] of Object.entries(before.data)) {
    const owner = cellGroupOf(before, cell)
    if (owner !== null && gone.has(owner)) dropped = true
    else data[key] = cell
  }
  if (!dropped) return after
  return { ...after, data }
}

/** Replaces the node `id` with `fn(node)`; the same array comes back when `fn` returns the same node (or `id` is unknown). */
export function updateNode(nodes: SceneNode[], id: string, fn: (node: SceneNode) => SceneNode): SceneNode[] {
  const go = (list: SceneNode[]): SceneNode[] => {
    let changed = false
    const next = list.map((node) => {
      if (node.id === id) {
        const updated = fn(node)
        if (updated !== node) changed = true
        return updated
      }
      if (!isContainer(node)) return node
      const children = go(kids(node))
      if (children === kids(node)) return node
      changed = true
      return withChildren(node, children)
    })
    return changed ? next : list
  }
  return go(nodes)
}

/** Every node (children first) through `fn`; the same tree comes back when `fn` changes nothing. */
export function mapTree(nodes: SceneNode[], fn: (node: SceneNode) => SceneNode): SceneNode[] {
  let changed = false
  const next = nodes.map((node) => {
    let current = node
    if (isContainer(node)) {
      const children = mapTree(kids(node), fn)
      if (children !== kids(node)) current = withChildren(node, children)
    }
    const out = fn(current)
    if (out !== node) changed = true
    return out
  })
  return changed ? next : nodes
}

/**
 * The node `id` moved under `parentId` (null = the map root) at `index` among that container's children as they are once
 * the node has left its old place (default: last = on top). Refused (the same array comes back) when the move makes a
 * node a descendant of itself, the placement rules forbid it, or the node or the parent is unknown (a `collisionTiles` node only moves within its own layer). Moving a node to where
 * it already is changes nothing.
 */
export function moveNode(nodes: SceneNode[], id: string, parentId: string | null, index?: number): SceneNode[] {
  const from = locate(nodes, id)
  if (!from) return nodes
  const parentPath = parentId === null ? NO_NODES : findPath(nodes, parentId)
  if (!parentPath) return nodes
  if (parentPath.some((n) => n.id === id)) return nodes
  // A tiles item can be reordered but not taken to another layer: its cells are the layer's data and would stay behind.
  if (from.node.type === 'collisionTiles' && (from.parent?.id ?? null) !== parentId) return nodes
  if (!placeable(nodes, parentPath, from.node, id)) return nodes

  const without = removeNodesKeepCells(nodes, id)
  let siblings: readonly SceneNode[] | undefined = without
  if (parentId !== null) {
    const target = findNode(without, parentId)
    siblings = target && isContainer(target) ? kids(target) : undefined
  }
  if (!siblings) return nodes
  const at = clampIndex(index, siblings.length)
  const sameParent = (from.parent?.id ?? null) === parentId
  if (sameParent && at === from.index) return nodes
  return editChildren(without, parentId, (children) => {
    const next = children.slice()
    next.splice(at, 0, from.node)
    return next
  })
}

// A node leaves its place without its cells being touched (moving a collision item between layers is not allowed anyway).
function removeNodesKeepCells(nodes: SceneNode[], id: string): SceneNode[] {
  const go = (list: SceneNode[]): SceneNode[] => {
    let changed = false
    const out: SceneNode[] = []
    for (const node of list) {
      if (node.id === id) {
        changed = true
        continue
      }
      if (!isContainer(node)) {
        out.push(node)
        continue
      }
      const children = go(kids(node))
      if (children !== kids(node)) changed = true
      out.push(children === kids(node) ? node : withChildren(node, children))
    }
    return changed ? out : list
  }
  return go(nodes)
}

// ── copies ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * A deep copy of a node with a new id for it and for everything below it (`newId()` is injected: tests make it
 * predictable). The `group` of a collision layer's (or an Area's) cells follows the cloned `collisionTiles` ids.
 */
export function cloneWithNewIds<T extends SceneNode>(node: T, newId: () => string): T {
  const ids = new Map<string, string>()
  const copy = (n: SceneNode): SceneNode => {
    const id = newId()
    ids.set(n.id, id)
    if (!isContainer(n)) return cloneJson({ ...n, id })
    const children = kids(n).map(copy)
    const cloned: SceneNode = { ...cloneJson({ ...n, children: [] as SceneNode[] }), id, children }
    if (cloned.type === 'collision' && cloned.data) {
      const data: NodeCells = {}
      for (const [key, cell] of Object.entries(cloned.data)) {
        const mapped = cell.group !== undefined ? ids.get(cell.group) : undefined
        data[key] = mapped !== undefined ? { ...cell, group: mapped } : cell
      }
      cloned.data = data
    }
    if (cloned.type === 'area' && cloned.cells) {
      const cells: AreaCells = {}
      for (const [key, cell] of Object.entries(cloned.cells)) {
        const mapped = cell.group !== undefined ? ids.get(cell.group) : undefined
        cells[key] = mapped !== undefined ? { ...cell, group: mapped } : cell
      }
      cloned.cells = cells
    }
    return cloned
  }
  return copy(node) as T
}


/**
 * A copy of the node `id` (new ids, `rename` applied to the copy's name when given) put right after the original, in the
 * same parent. Returns the new tree and the copy; the same tree and null when the node is unknown or the copy is refused.
 */
export function duplicateNode(nodes: SceneNode[], id: string, newId: () => string, rename?: (name: string) => string): { nodes: SceneNode[]; copy: SceneNode | null } {
  const at = locate(nodes, id)
  if (!at) return { nodes, copy: null }
  const base = cloneWithNewIds(at.node, newId)
  const copy = rename ? { ...base, name: rename(base.name) } : base
  const next = insertNode(nodes, at.parent?.id ?? null, copy, at.index + 1)
  return next === nodes ? { nodes, copy: null } : { nodes: next, copy }
}

// ── flat views ─────────────────────────────────────────────────────────────────────────────────────

/** Every entity, in tree order (draw order: the first one draws first among the entities). */
/** The entity a node sits in (its nearest entity ancestor), or undefined. What the game attaches it to. */
export function owningEntity(ancestors: readonly SceneNode[]): EntityNode | undefined {
  for (let i = ancestors.length - 1; i >= 0; i--) if (ancestors[i].type === 'entity') return ancestors[i] as EntityNode
  return undefined
}

export function allEntities(nodes: readonly SceneNode[]): EntityNode[] {
  return walk(nodes).filter((e): e is WalkEntry & { node: EntityNode } => e.node.type === 'entity').map((e) => e.node)
}

/** Every layer node, in draw order (the first one is at the back). */
export function layerNodes(nodes: readonly SceneNode[]): LayerNode[] {
  return walk(nodes).filter((e) => isLayerNode(e.node)).map((e) => e.node as LayerNode)
}

/** Every layer node as the list shows them, top first. */
export function layerNodesInListOrder(nodes: readonly SceneNode[]): LayerNode[] {
  return walkPanel(nodes).filter((e) => isLayerNode(e.node)).map((e) => e.node as LayerNode)
}

/** The pictures of an image layer (or of a group of pictures), in tree order, groups looked into. */
export function picturesOf(node: SceneNode): PictureNode[] {
  return walk(childrenOf(node)).filter((e): e is WalkEntry & { node: PictureNode } => e.node.type === 'picture').map((e) => e.node)
}

/**
 * The pictures of an image layer in the order they draw: `z` first, tree order for ties (the order the exporter writes
 * them in). Groups are looked into.
 */
export function drawOrderPictures(node: SceneNode): PictureNode[] {
  return picturesOf(node)
    .map((picture, index) => ({ picture, index }))
    .sort((a, b) => (a.picture.z ?? 0) - (b.picture.z ?? 0) || a.index - b.index)
    .map((entry) => entry.picture)
}

/** Every picture of every image layer, in tree order. */
export function allPictures(nodes: readonly SceneNode[]): PictureNode[] {
  return walk(nodes).filter((e): e is WalkEntry & { node: PictureNode } => e.node.type === 'picture').map((e) => e.node)
}

/** Whether any node of the tree matches. */
export function someNode(nodes: readonly SceneNode[], test: (node: SceneNode) => boolean): boolean {
  return walk(nodes).some((e) => test(e.node))
}

// ── inherited properties ───────────────────────────────────────────────────────────────────────────

/** The nearest value `pick` gives, looking at the node first, then its parent, up to the root; undefined when none sets it. */
export function inheritedValue<T>(node: SceneNode | undefined, ancestors: readonly SceneNode[], pick: (node: SceneNode) => T | undefined): T | undefined {
  if (node) {
    const own = pick(node)
    if (own !== undefined) return own
  }
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const v = pick(ancestors[i])
    if (v !== undefined) return v
  }
  return undefined
}

/** Shown: the node and every ancestor are not hidden. */
export function isVisible(node: SceneNode, ancestors: readonly SceneNode[]): boolean {
  return node.visible !== false && ancestors.every((a) => a.visible !== false)
}

/** Locked: the node or any ancestor is locked. */
export function isLocked(node: SceneNode, ancestors: readonly SceneNode[]): boolean {
  return node.locked === true || ancestors.some((a) => a.locked === true)
}

/** A Node that y-sorts what is below it: its `ySort` is on. */
export function sortsBelow(node: SceneNode): boolean {
  return isBranch(node) && node.ySort === true
}

/** Whether a node draws y-sorted among the characters: it is a Node with y-sort on, or sits below one. */
export function effectiveYSort(node: SceneNode, ancestors: readonly SceneNode[]): boolean {
  return sortsBelow(node) || inheritedYSort(ancestors)
}

/** Whether what sits below `ancestors` is y-sorted (one of them has y-sort on). */
export function inheritedYSort(ancestors: readonly SceneNode[]): boolean {
  return ancestors.some(sortsBelow)
}

/** Modifier nodes change their parent instead of drawing: Look. */
export const isModifier = (node: SceneNode): boolean => node.type === 'look'

const opacityOf = (node: SceneNode): number => ((node.type === 'picture' || node.type === 'group' || node.type === 'tile' || node.type === 'scatter') && node.opacity !== undefined ? node.opacity : 1)

/** The node's opacity multiplied by every ancestor's (1 = opaque). */
export function effectiveOpacity(node: SceneNode, ancestors: readonly SceneNode[]): number {
  return ancestors.reduce((product, a) => product * opacityOf(a), opacityOf(node))
}

/** The Look node a node holds (its first one), if any. */
export function lookNodeOf(node: SceneNode | undefined): LookNode | undefined {
  return node ? (childrenOf(node).find((c) => c.type === 'look') as LookNode | undefined) : undefined
}

/** The look a node's own Look child gives (a hidden Look gives none). */
export function ownLook(node: SceneNode | undefined): LookSet | undefined {
  const look = lookNodeOf(node)
  return look && look.visible !== false ? look.look : undefined
}

/**
 * The look a node gets from the Nodes it is in: the nearest one's whose Look lies below it (a Look reaches what is drawn after it:
 * the rows above it in the Scene panel). The map's own Look is not one of these: it grades the finished picture.
 */
export function inheritedLook(node: SceneNode, ancestors: readonly SceneNode[]): LookSet | undefined {
  let child = node
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const parent = ancestors[i]
    if (isBranch(parent)) {
      const look = lookNodeOf(parent)
      if (look && look.visible !== false) {
        const kids = childrenOf(parent)
        if (kids.findIndex((c) => c.id === look.id) < kids.findIndex((c) => c.id === child.id)) return look.look
      }
    }
    child = parent
  }
  return undefined
}

/** The look that grades a TileMap: its own Look, else the one it gets from the Nodes it is in. */
export const effectiveLook = (node: SceneNode, ancestors: readonly SceneNode[]): LookSet | undefined => ownLook(node) ?? inheritedLook(node, ancestors)

/** The map's own Look: the one at the top of the tree. */
export const mapLookNode = (nodes: readonly SceneNode[]): LookNode | undefined => nodes.find((n) => n.type === 'look') as LookNode | undefined

/** The look of the map (a hidden Look gives none). */
export function mapLookOf(nodes: readonly SceneNode[]): LookSet | undefined {
  const node = mapLookNode(nodes)
  return node && node.visible !== false ? node.look : undefined
}

const NO_IDS: ReadonlySet<string> = new Set()

/** The top-level nodes the map's Look leaves alone: those below it in the Scene panel (none while the map has no look). */
export function outsideMapLook(nodes: readonly SceneNode[]): ReadonlySet<string> {
  const at = nodes.findIndex((n) => n.type === 'look')
  return at > 0 && nodes[at].visible !== false ? new Set(nodes.slice(0, at).map((n) => n.id)) : NO_IDS
}

/** `nodes` with a Look of the map at the back, reaching everything; the same array when they have one or there is no look. */
export function withMapLook(nodes: SceneNode[], look: LookSet | undefined): SceneNode[] {
  if (!look || mapLookNode(nodes)) return nodes
  const used = nodeIds(nodes)
  let id = 'map:look'
  for (let n = 2; used.has(id); n++) id = `map:look-${n}`
  return [{ id, type: 'look', name: 'Look', look }, ...nodes]
}

/** The z a node adds to what it holds: a Node's or a TileMap-like layer's own (a Sprite's z only orders its run). */
export const zOf = (node: SceneNode): number | undefined => (isBranch(node) || isCellLayer(node) || node.type === 'scatter' ? node.z : undefined)

/**
 * The game depth of `node` (path `ancestors` above it): its z added to the z of every Node above it, like Godot's
 * relative z_index (schema 9). For a run of sprites pass their parent as `node`. undefined when no z is set on the path.
 */
export function effectiveZ(node: SceneNode | undefined, ancestors: readonly SceneNode[]): number | undefined {
  let sum: number | undefined
  for (const n of node ? [...ancestors, node] : ancestors) {
    const z = zOf(n)
    if (z !== undefined) sum = (sum ?? 0) + z
  }
  return sum
}

// ── one kind of Node: promotion and transforms ─────────────────────────────────────────────────────

/**
 * The tree with every plain Node that holds a component node turned into an entity (same id, name, children, anchor;
 * empty own components), so a Node given an AnimatedSprite, StaticBody or Area is an entity of the
 * game. The same array comes back when there is nothing to promote. Pure and idempotent; the editor runs it on every
 * change of the tree.
 */
export function promoteNodes(nodes: SceneNode[]): SceneNode[] {
  return mapTree(nodes, (node) => {
    if (node.type !== 'group' || !kids(node).some(isComponentNode)) return node
    return entityFromGroup(node)
  })
}

/** A plain Node as an entity (same id, name, children, anchor; its own components are the Transform), the step promotion takes. */
export function entityFromGroup(node: GroupNode, components: EntityNode['components'] = {}): EntityNode {
  const { type: _t, x, y, rotation, ...rest } = node
  // Its anchor is where the entity stands: the Transform says so (depth: the default one).
  const at = { x: x ?? 0, y: y ?? 0 }
  const entity: EntityNode = { ...rest, type: 'entity', ...at, components: { Transform: { ...at, depth: 20, ...(isOffGrid(at.x, at.y) ? { free: true } : {}) }, ...components } }
  if (rotation) entity.rotation = rotation
  return entity
}

/** Where a node's anchor is: a Node's or entity's position (a Node without one is at the map's origin), a sprite's anchor. */
export function nodeAnchor(node: SceneNode): { x: number; y: number } | null {
  if (node.type === 'entity' || node.type === 'picture' || node.type === 'pluginNode') return { x: node.x, y: node.y }
  if (node.type === 'group' || node.type === 'instance') return { x: node.x ?? 0, y: node.y ?? 0 }
  return null
}

// ── what only a map holds (shared/mapScene.ts: a scene placed into a map leaves it behind) ──
/** The node types only a map holds: its ground kinds, plugin layers (Encounters...) and legacy objects. Scenes leave them behind. */
export const MAP_ONLY_TYPES: readonly SceneNodeType[] = ['terrain', 'pluginLayer', 'objects']

export const isMapOnlyType = (type: SceneNodeType): boolean => MAP_ONLY_TYPES.includes(type)

/** `nodes` without any map-only node, at any depth (the same array when there is none). */
export function withoutMapOnly(nodes: readonly SceneNode[]): SceneNode[] {
  let changed = false
  const out: SceneNode[] = []
  for (const node of nodes) {
    if (isMapOnlyType(node.type)) {
      changed = true
      continue
    }
    if (!isContainer(node)) {
      out.push(node)
      continue
    }
    const kids = childrenOf(node) as SceneNode[]
    const inner = withoutMapOnly(kids)
    if (inner === kids) out.push(node)
    else {
      changed = true
      out.push({ ...node, children: inner } as SceneNode)
    }
  }
  return changed ? out : (nodes as SceneNode[])
}

/** Whether a node has an anchor that can be placed (a Node, an entity, a sprite). */
export const hasAnchor = (node: SceneNode): boolean => nodeAnchor(node) !== null

const round3 = (v: number) => Math.round(v * 1000) / 1000

/**
 * A node and everything below it moved by (dx, dy): Nodes, entities and sprites move their anchors, the shapes of the
 * map's StaticBody their points and, given the map's `grid` size, its painted cells (by whole tiles); a TileMap or
 * StaticBody keeping offset cells moves its `cellAnchor` (its cells land on the nearest whole tiles); an entity's own
 * shapes are already relative to it. The same node comes back for a zero move.
 */
export function translateSubtree<T extends SceneNode>(node: T, dx: number, dy: number, grid?: { width: number; height: number }): T {
  if (dx === 0 && dy === 0) return node
  const go = (n: SceneNode, inBody: boolean): SceneNode => {
    let out: SceneNode = n
    if (n.type === 'entity' || n.type === 'picture' || n.type === 'pluginNode') out = { ...n, x: round3(n.x + dx), y: round3(n.y + dy) }
    else if (n.type === 'group' || n.type === 'instance') out = { ...n, x: round3((n.x ?? 0) + dx), y: round3((n.y ?? 0) + dy) }
    else if (n.type === 'collisionShape' && !inBody) out = { ...n, points: n.points.map((p) => ({ ...p, x: round3(p.x + dx), y: round3(p.y + dy) })) }
    // A scene's painted cells are offsets from their anchor: it moves, the cells go with it (shared/sceneCells.ts).
    if ((out.type === 'tile' || out.type === 'collision' || out.type === 'scatter') && out.cellAnchor) out = { ...out, cellAnchor: { x: round3(out.cellAnchor.x + dx), y: round3(out.cellAnchor.y + dy) } }
    // The painted cells of a StaticBody go along by the nearest whole number of tiles (they need the map's size).
    else if (out.type === 'collision' && grid && out.data && Object.keys(out.data).length > 0) {
      const data = shiftCells(out.data, dx / 32, dy / 32, grid.width, grid.height)
      if (data !== out.data) out = { ...out, data }
    }
    if (!isContainer(out)) return out
    const body = inBody || n.type === 'body' || n.type === 'area'
    const children = kids(out).map((c) => go(c, body))
    return children.some((c, i) => c !== kids(out as ContainerNode)[i]) ? withChildren(out as ContainerNode, children) : out
  }
  return go(node, false) as T
}

/**
 * A Node (or entity) and everything below it turned by `degrees` around its anchor: the anchors of what is below it
 * turn around it and every Node, entity and sprite adds the angle to its own rotation. Painted layers and shapes stay
 * as they are. The same node comes back for a zero turn.
 */
export function rotateSubtree<T extends SceneNode>(node: T, degrees: number): T {
  const anchor = nodeAnchor(node)
  if (!anchor || !degrees) return node
  const rad = (degrees * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const turnPoint = (x: number, y: number) => ({ x: round3(anchor.x + (x - anchor.x) * cos - (y - anchor.y) * sin), y: round3(anchor.y + (x - anchor.x) * sin + (y - anchor.y) * cos) })
  const angle = (r: number | undefined) => {
    const v = round3((((r ?? 0) + degrees) % 360 + 360) % 360)
    return v === 0 ? undefined : v > 180 ? round3(v - 360) : v
  }
  const go = (n: SceneNode, top: boolean): SceneNode => {
    let out: SceneNode = n
    if (n.type === 'entity' || n.type === 'picture' || n.type === 'group' || n.type === 'instance') {
      const a = nodeAnchor(n)!
      const p = top ? a : turnPoint(a.x, a.y)
      const r = angle(n.rotation)
      const next = { ...n, x: p.x, y: p.y } as typeof n
      if (r === undefined) delete next.rotation
      else next.rotation = r
      out = next
    } else if (n.type === 'pluginNode' && !top) {
      // A plugin's box has no rotation of its own: its anchor goes around, the box stays upright.
      out = { ...n, ...turnPoint(n.x, n.y) }
    }
    if (!isContainer(out) || out.type === 'body' || out.type === 'area' || out.type === 'collision' || out.type === 'tile' || out.type === 'scatter') return out
    const children = kids(out).map((c) => go(c, false))
    return children.some((c, i) => c !== kids(out as ContainerNode)[i]) ? withChildren(out as ContainerNode, children) : out
  }
  return go(node, true) as T
}
