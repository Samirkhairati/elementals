// Map scenes (docs/scripting-v2-plan.md S4, docs/maps.md "Map scenes"). Godot has no maps, only scenes, and any scene can be the
// level; here a scene file with `map` (the map's size and its map-level fields) is a map: its root is a Node standing on the map's
// first tile, holding the map's top-level nodes, and its TileMaps and StaticBodies key their cells as offsets from that tile like
// any scene's (sceneCells.ts). So it opens in the editor as a map, exports as a game map, and can be instanced into another map
// (a room, a chunk of a level), where what only a map can have (terrain, plugin layers, legacy objects) stays behind.
// Maps and scenes meet in two functions: `sceneOfMap` and `mapOfScene`. Pure.

import type { EditorMap } from './mapTypes.ts'
import type { SceneNode, SceneNodeType } from './sceneTree.ts'
import { childrenOf, isContainer, nodeAnchor, translateSubtree, walk } from './sceneTree.ts'
import { SCHEMA_VERSION } from './engine/types.ts'
import { cloneJson, isRecord } from './engine/util.ts'
import { bakeCells, cellsAsOffsets } from './sceneCells.ts'
import type { SceneFile, SceneMapInfo } from './scenes.ts'

const TILE = 32

/** Where a map scene's root stands on its map: the anchor of the first tile (so an instance placed on a tile puts the map's corner there). */
export const MAP_SCENE_ORIGIN = { x: TILE / 2, y: TILE } as const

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

/** Whether a scene file is a whole map. */
export const isMapScene = (file: Pick<SceneFile, 'map'> | null | undefined): boolean => !!file?.map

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
  return out
}

/** The map-level part of a map: what a map scene keeps in `map`. */
function mapInfoOf(map: Pick<EditorMap, 'width' | 'height' | 'pixelWidth' | 'pixelHeight' | 'settings' | 'look' | 'vars'>): SceneMapInfo {
  const info: SceneMapInfo = { width: map.width, height: map.height }
  if (map.pixelWidth !== undefined) info.pixelWidth = map.pixelWidth
  if (map.pixelHeight !== undefined) info.pixelHeight = map.pixelHeight
  if (map.settings && Object.keys(map.settings).length > 0) info.settings = cloneJson(map.settings)
  if (map.look) info.look = cloneJson(map.look)
  if (map.vars && map.vars.length > 0) info.vars = cloneJson(map.vars)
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
  map: Pick<EditorMap, 'name' | 'width' | 'height' | 'pixelWidth' | 'pixelHeight' | 'settings' | 'look' | 'vars'> & { nodes: SceneNode[] },
  extra: { description?: string; icon?: string } = {},
  rootId?: string
): SceneFile {
  const nodes = cellsAsOffsets(cloneJson(map.nodes), MAP_SCENE_ORIGIN, map.width)
  const used = rootId !== undefined && walk(nodes).some((e) => e.node.id === rootId)
  const root = { id: rootId !== undefined && rootId !== '' && !used ? rootId : freeId(nodes, 'map'), type: 'group', name: map.name || 'Map', x: MAP_SCENE_ORIGIN.x, y: MAP_SCENE_ORIGIN.y, children: nodes } as SceneNode
  const moved = translateSubtree(root, -MAP_SCENE_ORIGIN.x, -MAP_SCENE_ORIGIN.y)
  return { schemaVersion: SCHEMA_VERSION, kind: 'node', root: moved, map: mapInfoOf(map), ...extra }
}

/**
 * A map scene as the map it is (what the exporter converts and the editor opens): the root's children back on the map's grid, their
 * cells as map cells; an inherited map scene (its root an Instance) is that instance on the first tile. Null for a plain scene.
 */
export function mapOfScene(id: string, file: SceneFile): (EditorMap & { nodes: SceneNode[] }) | null {
  const info = file.map
  if (!info) return null
  const at = nodeAnchor(file.root) ?? { x: 0, y: 0 }
  const placed = translateSubtree(cloneJson(file.root), MAP_SCENE_ORIGIN.x - at.x, MAP_SCENE_ORIGIN.y - at.y)
  const top = placed.type === 'group' ? (childrenOf(placed) as SceneNode[]) : [placed]
  const nodes = bakeCells(top, info.width, info.height)
  const name = file.root.name || id.slice(id.lastIndexOf('/') + 1)
  return { name, ...cloneJson(info), nodes, schemaVersion: SCHEMA_VERSION }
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
