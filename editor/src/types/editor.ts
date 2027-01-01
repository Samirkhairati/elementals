import type { SunOverride } from '../../../shared/script/types'
import type { ComponentSchema, ComponentType as EngineComponentType, FieldKind } from '../../../shared/engine/types'
import type { MapAudio } from '../../../shared/audio'
import type { LookSet } from '../../../shared/look/types'
import type { EditorImageCrop, EditorMap } from '../../../shared/mapTypes'
import type { EntityNode, LayerNode, PictureNode, SceneNode } from '../../../shared/sceneTree'
import type { VarDecl } from '../../../shared/engine/variables'
import type { AutotileSet } from '../../../shared/autotile'
import type { TileAtlas, TileData } from '../../../shared/tileset'
import type { CellSize } from '../../../shared/cellKeys'
export type { CollisionShape, ShapePoint } from '../../../shared/collisionShapes'
export type { CollisionTileGroup } from '../../../shared/collisionLayers'
export type { EntityNode, GroupNode, LayerNode, PictureNode, SceneNode, SceneNodeType } from '../../../shared/sceneTree'

/** The kinds of layer a map can hold (a collision layer holds painted tiles and shapes; old `polygons` layers are migrated to it on load). */
export type LayerType = LayerNode['type']

/** A rectangle of a picture in its own pixels. */
export type ImageCrop = EditorImageCrop

/**
 * One freely placed picture of an `image` layer: a `picture` node of the scene tree (shared/sceneTree.ts). It is either a
 * sprite asset (`assetId`) or a plain picture from the graphics library (`graphicId`), never both.
 */
export type ImageItem = PictureNode

/** A layer node of the scene tree: tile, image, collision, terrain, encounters or objects. Groups are `GroupNode`s. */
export type Layer = LayerNode

export interface CopiedTile {
  tilesetId: string
  x: number
  y: number
  /** An alternative tile (flipped, turned, tinted; shared/tileset.ts); absent = the tile itself. */
  alt?: number
}

/** The cells one source layer contributed to a multi-layer selection. */
export interface SelectionLayerPart {
  layerId: string
  layerType: LayerType
  name: string
  tiles: (CopiedTile | null)[]
}

export interface TileSelection {
  width: number
  height: number
  /** Flat cells; for a multi-layer selection this is the composite of all parts (topmost visible tile per cell). */
  tiles: (CopiedTile | null)[]
  /** Set when sampled with the selection pinned over several layers: one part per layer, topmost layer first. */
  layers?: SelectionLayerPart[]
  /** A pattern (Godot's TileMap patterns): its empty cells keep what is under them instead of erasing it. */
  sparse?: boolean
}

// Component model comes from the shared engine (shared/engine); the editor-facing shapes below are thin
// views over it so UI code keeps working with loose `PropBag` props.
export type ComponentType = EngineComponentType

/** Form field as the (schema-driven) inspector renders it; derived from the shared `FieldDef`. */
export interface ComponentFieldDef {
  key: string
  label: string
  /** Shared `FieldKind`s are mapped onto the primitive editors: text -> string, facing -> select, ... */
  type: 'number' | 'string' | 'boolean' | 'select' | 'textarea' | 'flags' | 'sound'
  /** The original shared kind (sprite, color, facing ...) for editors that want to specialise. */
  kind: FieldKind
  options?: { label: string; value: string }[]
  min?: number
  max?: number
  step?: number
  placeholder?: string
  help?: string
  unit?: string
  visibleWhen?: { key: string; in: (string | number | boolean)[] }
}

export interface ComponentSchemaEntry {
  label: string
  singleton?: boolean
  defaultProps: PropBag
  fields: ComponentFieldDef[]
  description: string
  /** lucide icon name (kebab-case), e.g. 'footprints' */
  icon: string
  accent: string
  category: ComponentSchema['category']
  required?: boolean
}

/** An entity node with its components typed by the editor's component registry. */
export type EntityData = Omit<EntityNode, 'components'> & { components: Partial<Record<ComponentType, PropBag>> }

export interface MapData {
  name: string
  fileName: string
  folderPath: string | null
  /** Tiles (32 px) across: the grid tile layers paint on. */
  width: number
  height: number
  /** The map's real size in pixels when it is not a whole number of tiles (shared/mapSize.ts). */
  pixelWidth?: number
  pixelHeight?: number
  /** Map settings (right-click a map › Settings…). */
  settings?: MapSettings
  /** The whole map's look (colour grading, masks, shaders), per profile (docs/looks.md). */
  look?: LookSet
  /** The map's variables (Map scope): name, type, initial value. */
  vars?: VarDecl[]
  /** The map group it is in and where (docs/map-connections-plan.md); a level keeps it in `level.group`. */
  group?: EditorMap['group']
  /** The scene tree: the children of the map root, in draw order (the first one draws first). Schema 6. */
  nodes: SceneNode[]
  /** 6 = one tree of nodes. Set when the map is loaded/migrated. */
  schemaVersion?: number
  /**
   * Set on a **scene document**: a scene opened in its own tab (`lib/sceneDocument.ts`). Such a map is never written to
   * project/maps: it saves back to its scene file. `nodes` holds the scene's root alone.
   */
  scene?: {
    id: string
    description?: string
    icon?: string
    /** A map scene (shared/mapScene.ts): edited as the map it is; `nodes` are the map's, the root's id and name are kept here. */
    map?: { rootId: string; name: string }
  }
}

/** Per-map settings, exported as map properties for the game. */
export interface MapSettings {
  /** Draw depth of the player (and of the y-sorted pictures, which sort among the characters). Default 20. */
  playerZ?: number
  /** Older maps: a light of the map's own; the editor makes it a Sun node on load (shared/ownSun.ts). */
  sun?: SunOverride
  /** Its music and ambience (per time profile) and its echo (Properties › Level). */
  audio?: MapAudio
}

export interface TilesetData {
  name: string
  fileName: string
  folderPath: string | null
  dataUrl: string
  /** Pixel size from the PNG header; missing or 0 when unknown. */
  width?: number
  height?: number
  /** Its autotile sets (docs/tilesets.md), read from its metadata and cleaned. */
  autotiles?: AutotileSet[]
  /** How its picture is cut (absent = 32 px tiles, no margins) and its tiles' data (docs/tilesets.md), cleaned. */
  atlas?: TileAtlas
  tiles?: Record<string, TileData>
  /** The TileMap cell sizes it is offered for while painting (absent = every size), cleaned. */
  cellSizes?: CellSize[]
}

/**
 * What a left click / drag on the map does (lib/canvasTools.ts says which tools each kind of selected node offers):
 * paint tools (`brush`, `eraser`, `rectangle`, `bucket`), `picker` (take the tile under the pointer), `move` (pick and drag
 * nodes, shapes or collision tiles), `anchor` (drag a Node's anchor only), `pen` (draw a collision shape), `points`
 * (edit a shape's points) and `hand` (pan the view).
 */
export type ActiveTool = 'brush' | 'line' | 'eraser' | 'rectangle' | 'bucket' | 'picker' | 'move' | 'anchor' | 'pen' | 'resize' | 'points' | 'rectShape' | 'hand'
export type PaintMode = 'discontinuous' | 'continuous' | 'random'

export interface DebugInfo {
  action: string
  x?: number
  y?: number
  error?: string
  time: number
}

export interface Pos {
  x: number
  y: number
}

/** Loosely typed props of one component (editor forms work with schema-driven, untyped values). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PropBag = Record<string, any>
