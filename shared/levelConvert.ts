// Convert maps to scenes (docs/scenes-and-maps-plan.md phase 4, decision 1): every map of project/maps becomes a level scene,
// `project/scenes/maps/<path>.json` (a scene file with `level`, shared/mapScene.ts), and the old file goes. The game id is kept: a
// map's is its file name made file-safe, a level's the last part of its scene id made file-safe the same way, so a map
// `maps/Town Hall.json` becomes the scene `maps/Town Hall` and is still the game map `town-hall`. Never run on load: the editor's
// command and `npm run maps:convert` plan it first (a dry run) and write only when asked. Pure.

import type { SceneNode } from './sceneTree.ts'
import { mapSceneMapId, sceneOfMap } from './mapScene.ts'
import { isValidSceneId, newSceneId, type SceneFile } from './scenes.ts'
import { migrateMap } from './engine/migrate.ts'
import { isRecord } from './engine/util.ts'
import { newId } from './engine/ids.ts'

/** The folder of project/scenes the levels go to. */
export const LEVELS_FOLDER = 'maps'

/** One map of project/maps: its path below that folder (`town.json`, `caves/deep.json`) and its content as read. */
export interface MapToConvert {
  path: string
  map: unknown
}

export interface LevelConversion {
  /** The map's path below project/maps. */
  from: string
  /** The scene it becomes (below project/scenes, without `.json`). */
  sceneId: string
  /** The game map id, the same before and after. */
  gameId: string
  /** The scene file to write; missing when the map cannot be converted (`problem`). */
  file?: SceneFile
  /** Why this map is left as it is. */
  problem?: string
}

/** The game id of a map file (`scripts/lib/maps.mjs` `slugify`): its name without `.json`, made file-safe. */
export const mapFileGameId = (mapPath: string): string => mapSceneMapId(mapPath.replace(/\.json$/i, ''))

/** A scene id part made usable (`isValidSceneId`): kept when it already is, else the game id's slug (which keeps the game id). */
const usablePart = (part: string): string => (isValidSceneId(part) ? part : mapSceneMapId(part) || 'map')

/**
 * What converting `maps` would write: one level scene per map under `maps/`, keeping the map's folders. A map is left alone (with a
 * `problem`) when it cannot be read, or when its scene id is taken by a scene that is not one of the levels being written.
 */
export function planLevelConversion(maps: readonly MapToConvert[], takenSceneIds: Iterable<string>): LevelConversion[] {
  const taken = new Set(takenSceneIds)
  const planned = new Set<string>()
  return [...maps]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(({ path, map }) => {
      const parts = path.replace(/\.json$/i, '').split('/').filter(Boolean)
      const sceneId = [LEVELS_FOLDER, ...parts.map(usablePart)].join('/')
      const gameId = mapFileGameId(path)
      const base = { from: path, sceneId, gameId }
      if (taken.has(sceneId)) return { ...base, problem: `The scene "${sceneId}" already exists.` }
      if (planned.has(sceneId)) return { ...base, problem: `Another map becomes "${sceneId}" too.` }
      if (!isRecord(map)) return { ...base, problem: 'The map file is not a JSON object.' }
      const migrated = migrateMap(map).value as Record<string, unknown>
      const width = migrated.width
      const height = migrated.height
      if (typeof width !== 'number' || typeof height !== 'number' || !Array.isArray(migrated.nodes)) return { ...base, problem: 'The map has no size or no node tree.' }
      planned.add(sceneId)
      const name = typeof migrated.name === 'string' && migrated.name ? migrated.name : parts[parts.length - 1] ?? 'Map'
      const file = sceneOfMap({ ...(migrated as object), name, width, height, nodes: migrated.nodes as SceneNode[] }, { icon: 'map' })
      return { ...base, file }
    })
}

/** "3 maps become level scenes, 1 is left as it is" for the dialog and the CLI. */
export function describeConversion(plan: readonly LevelConversion[]): string {
  const ok = plan.filter((p) => p.file).length
  const left = plan.length - ok
  const maps = (n: number) => `${n} ${n === 1 ? 'map' : 'maps'}`
  return [`${maps(ok)} ${ok === 1 ? 'becomes a level scene' : 'become level scenes'}`, ...(left ? [`${maps(left)} ${left === 1 ? 'is' : 'are'} left as ${left === 1 ? 'it is' : 'they are'}`] : [])].join(', ')
}

/** What New Map asks for: a name (a folder path may come first, `caves/Deep Cave`), a size in tiles, and a resolution if made by one. */
export interface NewLevel {
  name: string
  width: number
  height: number
  pixelWidth?: number
  pixelHeight?: number
}

/**
 * A new level (New Map, docs/scenes-and-maps-plan.md phase 5): the scene id under `maps/` (below `folder`, then the folders typed
 * before the name), free among `takenSceneIds`, and its file: the empty layers every new map gets (the StaticBody, terrain,
 * decorations, building, ground) at the given size.
 */
export function newLevel(level: NewLevel, takenSceneIds: Iterable<string>, folder: string | null = null): { id: string; file: SceneFile } {
  const parts = level.name.split('/').map((p) => p.trim()).filter(Boolean)
  const name = parts.pop() ?? 'Map'
  const id = newSceneId([LEVELS_FOLDER, folder, ...parts].filter(Boolean).join('/'), name, takenSceneIds)
  const layer = (layerName: string, type: string, extra: Record<string, unknown> = {}) => ({ id: newId(), name: layerName, type, visible: true, locked: false, ...extra, data: {} })
  const pixels = level.pixelWidth && level.pixelHeight && (level.pixelWidth !== level.width * 32 || level.pixelHeight !== level.height * 32) ? { pixelWidth: level.pixelWidth, pixelHeight: level.pixelHeight } : {}
  const raw = {
    name,
    width: level.width,
    height: level.height,
    ...pixels,
    layers: [layer('collisions', 'collision'), layer('terrain', 'terrain'), layer('decorations', 'tile', { z: 20 }), layer('building', 'tile', { z: 10 }), layer('ground', 'tile', { z: 1 })],
    entities: [],
  }
  const map = migrateMap(raw).value as Record<string, unknown>
  return { id, file: sceneOfMap({ ...(map as object), name, width: level.width, height: level.height, nodes: map.nodes as SceneNode[] }, { icon: 'map' }) }
}
