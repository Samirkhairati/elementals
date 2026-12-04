// Map scenes (docs/scripting-v2-plan.md S4, docs/maps.md "Map scenes"). Godot has no maps, only scenes, and any scene can be the
// level; here a scene file with `level` (`map` in older files: the map's size and its map-level fields) is a map: its root is a Node standing on the map's
// first tile, holding the map's top-level nodes, and its TileMaps and StaticBodies key their cells as offsets from that tile like
// any scene's (sceneCells.ts). So it opens in the editor as a map, exports as a game map, and can be instanced into another map
// (a room, a chunk of a level), where what only a map can have (terrain, plugin layers, legacy objects) stays behind.
// Maps and scenes meet in two functions: `sceneOfMap` and `mapOfScene`. Pure.

import type { EditorMap } from './mapTypes.ts'
import type { SceneNode } from './sceneTree.ts'
import { childrenOf, nodeAnchor, translateSubtree, walk } from './sceneTree.ts'
import { syncTransforms } from './sceneInstance.ts'
import { SCHEMA_VERSION } from './engine/types.ts'
import { cloneJson, isRecord } from './engine/util.ts'
import { bakeCells, cellsAsOffsets, withMapCells } from './sceneCells.ts'
import type { SceneFile, SceneMapInfo } from './scenes.ts'
import { cleanGroupRef } from './mapGroups.ts'

const TILE = 32

/** Where a map scene's root stands on its map: the anchor of the first tile (so an instance placed on a tile puts the map's corner there). */
export const MAP_SCENE_ORIGIN = { x: TILE / 2, y: TILE } as const

// What only a map holds (terrain, plugin layers, legacy objects) is a rule of the tree: shared/sceneTree.ts.
export { MAP_ONLY_TYPES, isMapOnlyType, withoutMapOnly } from './sceneTree.ts'

/** Whether a scene file is a whole map. */
export const isMapScene = (file: Pick<SceneFile, 'level'> | null | undefined): boolean => !!file?.level

/** A map scene's map info read from disk; undefined when it is not usable (no whole-tile size): the file is then a plain scene. */
export function cleanMapInfo(raw: unknown): SceneMapInfo | undefined {
  if (!isRecord(raw)) return undefined
  const size = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 4096 ? v : undefined)
  const width = size(raw.width)
  const height = size(raw.height)
  if (width === undefined || height === undefined) return undefined
  const out: SceneMapInfo = { width, height }
  const px = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined)
  if (px(raw.pixelWidth) !== undefined) out.pixelWidth = px(raw.pixelWidth)
  if (px(raw.pixelHeight) !== undefined) out.pixelHeight = px(raw.pixelHeight)
  if (isRecord(raw.settings)) out.settings = cloneJson(raw.settings) as SceneMapInfo['settings']
  if (isRecord(raw.look)) out.look = cloneJson(raw.look) as SceneMapInfo['look']
  if (Array.isArray(raw.vars)) out.vars = cloneJson(raw.vars) as SceneMapInfo['vars']
  const group = cleanGroupRef(raw.group)
  if (group) out.group = group
  return out
}

/** The map-level part of a map: what a map scene keeps in `level`. */
function mapInfoOf(map: Pick<EditorMap, 'width' | 'height' | 'pixelWidth' | 'pixelHeight' | 'settings' | 'look' | 'vars' | 'group'>): SceneMapInfo {
  const info: SceneMapInfo = { width: map.width, height: map.height }
  if (map.pixelWidth !== undefined) info.pixelWidth = map.pixelWidth
  if (map.pixelHeight !== undefined) info.pixelHeight = map.pixelHeight
  if (map.settings && Object.keys(map.settings).length > 0) info.settings = cloneJson(map.settings)
  if (map.look) info.look = cloneJson(map.look)
  if (map.vars && map.vars.length > 0) info.vars = cloneJson(map.vars)
  if (map.group) info.group = { ...map.group }
  return info
}

/** A node id not used in `nodes`, from `base`. */
function freeId(nodes: readonly SceneNode[], base: string): string {
  const used = new Set(walk(nodes).map((e) => e.node.id))
  if (!used.has(base)) return base
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`
}

/**
 * A map as a map scene: its top-level nodes under one root Node at (0, 0) (the first tile's anchor before the move), their painted
 * cells as offsets from that tile, and the map's size, settings, look and variables in `map`. `rootId` keeps the root's id from
 * one save to the next (what instances' overrides of it are keyed by). The map is not changed.
 */
export function sceneOfMap(
  map: Pick<EditorMap, 'name' | 'width' | 'height' | 'pixelWidth' | 'pixelHeight' | 'settings' | 'look' | 'vars' | 'group'> & { nodes: SceneNode[] },
  extra: { description?: string; icon?: string } = {},
  rootId?: string
): SceneFile {
  const nodes = cellsAsOffsets(cloneJson(map.nodes), MAP_SCENE_ORIGIN, map.width)
  const used = rootId !== undefined && walk(nodes).some((e) => e.node.id === rootId)
  const root = { id: rootId !== undefined && rootId !== '' && !used ? rootId : freeId(nodes, 'map'), type: 'group', name: map.name || 'Map', x: MAP_SCENE_ORIGIN.x, y: MAP_SCENE_ORIGIN.y, children: nodes } as SceneNode
  const moved = moveTransforms(translateSubtree(root, -MAP_SCENE_ORIGIN.x, -MAP_SCENE_ORIGIN.y))
  return { schemaVersion: SCHEMA_VERSION, kind: 'node', root: moved, level: mapInfoOf(map), ...extra }
}

/**
 * `syncTransforms` without deriving `Transform.free`: a level's entities keep the flag they have on the map. A level is always read
 * back onto the map's grid (`mapOfScene`), where the flag means what it meant, so a map and the level it becomes export the same.
 */
function moveTransforms(node: SceneNode): SceneNode {
  let out: SceneNode = node
  if (node.type === 'entity') {
    const t = isRecord(node.components?.Transform) ? node.components.Transform : undefined
    if (t && (t.x !== node.x || t.y !== node.y)) out = { ...node, components: { ...node.components, Transform: { ...t, x: node.x, y: node.y } } }
  }
  const kids = childrenOf(out) as SceneNode[]
  if (kids.length === 0) return out
  const next = kids.map(moveTransforms)
  return next.some((c, i) => c !== kids[i]) ? ({ ...out, children: next } as SceneNode) : out
}

/**
 * A map scene as the map it is (what the exporter converts and the editor opens): the root's children back on the map's grid, their
 * cells as map cells where they fit the bounds (offsets kept where they reach past them, as a map file keeps them); an inherited
 * map scene (its root an Instance) is that instance on the first tile. Null for a plain scene.
 */
export function mapOfScene(id: string, file: SceneFile): (EditorMap & { nodes: SceneNode[] }) | null {
  const info = file.level
  if (!info) return null
  const at = nodeAnchor(file.root) ?? { x: 0, y: 0 }
  const placed = syncTransforms(translateSubtree(cloneJson(file.root), MAP_SCENE_ORIGIN.x - at.x, MAP_SCENE_ORIGIN.y - at.y))
  const top = placed.type === 'group' ? (childrenOf(placed) as SceneNode[]) : [placed]
  // Like a map file (sceneCells.ts `withMapCells`): map cells where a layer fits the bounds, its offsets where it reaches past them
  // (the infinite canvas keeps those; the export bakes them away).
  const nodes = withMapCells(top, info.width, info.height)
  const name = file.root.name || id.slice(id.lastIndexOf('/') + 1)
  return { name, ...cloneJson(info), nodes, schemaVersion: SCHEMA_VERSION }
}

// ── a scene on a stage: the editor's scene tab and the game's Play scene (S5) ──────────────────────────────────────

/** The stage a plain scene is shown on: 20 x 15 tiles with the scene's origin on the tile in the middle (10, 7). */
export const SCENE_STAGE = { width: 20, height: 15 } as const

/** Where the scene's origin stands on the stage: the bottom-centre of its middle tile. */
export const SCENE_STAGE_ORIGIN = { x: (SCENE_STAGE.width / 2) * TILE + TILE / 2, y: (Math.floor(SCENE_STAGE.height / 2) + 1) * TILE } as const

/** Where Play scene stands the player on a plain scene's stage: two tiles below the origin's. */
export const SCENE_STAGE_START = { col: SCENE_STAGE.width / 2, row: Math.floor(SCENE_STAGE.height / 2) + 2 } as const

/** The Tiled map property a play map names the player's start tile in (`"col,row"`; missing = the map's centre). */
export const PLAY_START_PROPERTY = 'playStart'

/**
 * The map Play scene runs a scene on: a map scene is its own map; any other scene stands on the blank stage, its origin in the
 * middle, the player starting below it (`start`).
 */
export function playMapOfScene(id: string, file: SceneFile): { map: EditorMap & { nodes: SceneNode[] }; start?: { col: number; row: number } } {
  const asMap = mapOfScene(id, file)
  if (asMap) return { map: asMap }
  const placed = syncTransforms(translateSubtree(cloneJson(file.root), SCENE_STAGE_ORIGIN.x, SCENE_STAGE_ORIGIN.y))
  const nodes = bakeCells([placed], SCENE_STAGE.width, SCENE_STAGE.height)
  const name = file.root.name || id.slice(id.lastIndexOf('/') + 1)
  return { map: { name, width: SCENE_STAGE.width, height: SCENE_STAGE.height, nodes, schemaVersion: SCHEMA_VERSION }, start: { ...SCENE_STAGE_START } }
}

/** The game map id of a map scene: its last part made file-safe like a map file's name (`levels/Cave 2` -> `cave-2`). */
export function mapSceneMapId(sceneId: string): string {
  return sceneId
    .slice(sceneId.lastIndexOf('/') + 1)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
