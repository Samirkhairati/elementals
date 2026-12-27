// A scene opened in its own tab (phase 3, docs/maps.md "Scenes and instances"). The editor edits it as a small map: a blank
// 20 x 15 tiles canvas whose only top-level node is the scene's root, its anchor in the middle (`sceneAsMap`); saving puts the root
// back at (0, 0) and writes the scene file (`mapAsScene`), never project/maps. Everything else (one root, no map-only nodes, no
// instance of the scene in itself) is a rule of this document, kept by pure functions the editor calls on every change.
// TileMaps and StaticBodies travel with a scene (S3, shared/sceneCells.ts): the file keys their cells as offsets from the origin's
// tile; the document keeps them so, like an open map (docs/scenes-and-maps-plan.md phase 2), and `cellsAsOffsets` on save
// makes them relative to the root's anchor again.

import type { MapData } from '@/types/editor'
import { canPlace, childrenOf, isContainer, isMapOnlyType, isModifier, translateSubtree, walk, type SceneNode } from '../../../shared/sceneTree'
import { SCHEMA_VERSION } from '../../../shared/engine/types'
import { newSceneId, sceneFromNode, splitSceneId, type SceneFile } from '../../../shared/scenes'
import { cellsAsOffsets, withOffsetCells } from '../../../shared/sceneCells'
import { mapOfScene, SCENE_STAGE, SCENE_STAGE_ORIGIN, sceneOfMap, withoutMapOnly } from '../../../shared/mapScene'
import { withSunNode } from '../../../shared/ownSun'
import type { SceneResolver } from '../../../shared/sceneInstance'
import { TILE_SIZE } from '../../../shared/engine/constants'
import { contentRect } from './canvasExtent'

/** The `folderPath` of a scene document: it never names a folder of project/maps. */
export const SCENE_DOC_FOLDER = '::scenes'

/** The canvas of a scene document, in tiles: the stage Play scene runs it on too (shared/mapScene.ts). */
export const SCENE_DOC_WIDTH = SCENE_STAGE.width
export const SCENE_DOC_HEIGHT = SCENE_STAGE.height

/** Where the root's anchor sits on the canvas: the bottom-centre of the tile in the middle. */
export const SCENE_DOC_ORIGIN = SCENE_STAGE_ORIGIN

/** Whether a map is a scene document (a scene opened in a tab) and not a map of the project. */
export const isSceneDoc = (map: Pick<MapData, 'scene'> | null | undefined): boolean => !!map?.scene

/** Whether a document is a scene with one root (not a map scene, which is edited as the map it is: shared/mapScene.ts). */
export const isRootedSceneDoc = (map: Pick<MapData, 'scene'> | null | undefined): boolean => !!map?.scene && !map.scene.map

/** The id of the scene a document holds. */
export const sceneDocId = (map: Pick<MapData, 'scene'>): string | undefined => map.scene?.id

export { MAP_ONLY_TYPES, isMapOnlyType, withoutMapOnly } from '../../../shared/mapScene'

/** What a scene document says about the map-only things (shown as an InfoTip / title where they are hidden or disabled). */
export const MAP_ONLY_REASON = 'Terrain, plugin layers (Encounters...) and legacy Objects belong to maps. TileMaps and StaticBodies travel with a scene: where an instance stands, its tiles and collision are painted into the map.'

/** The scene as a document: the root with its anchor in the middle of a blank map; a map scene as the map it is. */
export function sceneAsMap(id: string, file: SceneFile): MapData {
  const scene = { id, ...(file.description ? { description: file.description } : {}), ...(file.icon ? { icon: file.icon } : {}) }
  const asMap = mapOfScene(id, file)
  if (asMap) {
    const { fileName: _f, folderPath: _p, ...rest } = asMap
    // Edited like an open map: offset cells (shared/sceneCells.ts `withOffsetCells`).
    return { ...withSunNode({ ...rest, nodes: withOffsetCells(rest.nodes, rest.width) }), name: id, fileName: id, folderPath: SCENE_DOC_FOLDER, scene: { ...scene, map: { rootId: file.root.id, name: asMap.name } } }
  }
  // The scene's cells are offsets already: they move with the root to the middle of the canvas.
  const [root] = withOffsetCells([translateSubtree(file.root, SCENE_DOC_ORIGIN.x, SCENE_DOC_ORIGIN.y)], SCENE_DOC_WIDTH)
  return {
    name: id,
    fileName: id,
    folderPath: SCENE_DOC_FOLDER,
    width: SCENE_DOC_WIDTH,
    height: SCENE_DOC_HEIGHT,
    nodes: [root],
    schemaVersion: SCHEMA_VERSION,
    scene,
  }
}

/** The document as the scene file to write: its root moved back so its anchor is at (0, 0); a map scene's map wrapped again. */
export function mapAsScene(map: MapData): SceneFile {
  const extra: { description?: string; icon?: string } = {}
  if (map.scene?.description) extra.description = map.scene.description
  if (map.scene?.icon) extra.icon = map.scene.icon
  if (map.scene?.map) return sceneOfMap({ ...map, name: map.scene.map.name }, extra, map.scene.map.rootId)
  const top: SceneNode = map.nodes[0] ?? { id: 'root', type: 'group', name: splitSceneId(map.scene?.id ?? '').name || 'Scene', children: [] }
  // Painted cells become offsets from the origin's tile, then the root goes back to (0, 0) (sceneFromNode), their anchor with it.
  const [root] = cellsAsOffsets([top], SCENE_DOC_ORIGIN, map.width)
  return sceneFromNode(root, root.name, extra)
}

/** Save as Map Scene: the map as a new map scene under `maps/` of project/scenes (its id free among `taken`). */
export function newMapScene(map: MapData, taken: Iterable<string>): { id: string; file: SceneFile } {
  const id = newSceneId('maps', map.name || map.fileName.replace(/\.json$/i, ''), taken)
  return { id, file: sceneOfMap(map, { icon: 'map' }) }
}

/**
 * The tree a scene document may become: exactly one top-level node, the root. A node added at the top level goes under the
 * root; the root cannot be deleted or cut (the old tree stays); map-only nodes (a pasted TileMap) are dropped. An inherited
 * scene (its root an Instance) holds nothing of its own at the top, so what would go there is refused.
 */
export function keepSceneRoot(prev: SceneNode[], next: SceneNode[]): SceneNode[] {
  const rootId = prev[0]?.id
  if (!rootId) return next
  const cleaned = withoutMapOnly(next)
  if (cleaned.length === 1 && cleaned[0].id === rootId) return cleaned
  const root = cleaned.find((n) => n.id === rootId)
  if (!root) return prev
  const extra = cleaned.filter((n) => n !== root)
  if (extra.length === 0) return [root]
  if (!isContainer(root)) return prev
  const taken = extra.filter((n) => canPlace([root], n))
  const kids = childrenOf(root) as SceneNode[]
  // A Look goes to the back, where it reaches all of the scene.
  return [{ ...root, children: [...taken.filter(isModifier), ...kids, ...taken.filter((n) => !isModifier(n))] } as SceneNode]
}

/**
 * Why `target` may not be instanced inside the scene `host` (null = it may): `host` itself, or a scene that instances `host`
 * somewhere down its own instances, would make the scene hold itself.
 */
export function placementProblem(host: string, target: string, resolve: SceneResolver): string | null {
  if (target === host) return `A scene cannot hold an instance of itself ("${host}").`
  const seen = new Set<string>()
  const path: string[] = []
  const reaches = (id: string): boolean => {
    if (id === host) return true
    if (seen.has(id)) return false
    seen.add(id)
    const file = resolve(id)
    if (!file) return false
    path.push(id)
    for (const { node } of walk([file.root])) {
      if (node.type !== 'instance') continue
      if (reaches(node.scene)) return true
      for (const list of Object.values(node.added ?? {})) {
        for (const e of walk(list)) if (e.node.type === 'instance' && reaches(e.node.scene)) return true
      }
    }
    path.pop()
    return false
  }
  if (!reaches(target)) return null
  return `"${target}" already holds an instance of "${host}" (${[...path, host].join(' > ')}): placing it here would make the scene hold itself.`
}

/** How many instances of a scene the loaded maps hold, and how many the other scenes of the library hold (what deleting it would orphan). */
export function countSceneInstances(
  sceneId: string,
  documents: ReadonlyArray<Pick<MapData, 'nodes' | 'scene'>>,
  scenes: ReadonlyArray<{ id: string; file: Pick<SceneFile, 'root'> }>
): { inMaps: number; inScenes: number } {
  const count = (nodes: readonly SceneNode[]) => walk(nodes).filter((e) => e.node.type === 'instance' && e.node.scene === sceneId).length
  return {
    inMaps: documents.filter((d) => !d.scene).reduce((sum, d) => sum + count(d.nodes), 0),
    inScenes: scenes.filter((s) => s.id !== sceneId).reduce((sum, s) => sum + count([s.file.root]), 0),
  }
}

/**
 * The first problem of an instance a change added to the scene `host` (null = none): only instances that were not in `prev`
 * count, so a scene that is open and fine is never refused for what it held before.
 */
export function newInstanceProblem(host: string, prev: readonly SceneNode[], next: readonly SceneNode[], resolve: SceneResolver): string | null {
  const before = new Set(walk(prev).flatMap((e) => (e.node.type === 'instance' ? [`${e.node.id}|${e.node.scene}`] : [])))
  for (const { node } of walk(next)) {
    if (node.type !== 'instance' || before.has(`${node.id}|${node.scene}`)) continue
    const problem = placementProblem(host, node.scene, resolve)
    if (problem) return problem
  }
  return null
}

// ── Add / Remove level (docs/scenes-and-maps-plan.md phase 4: the Level card) ──────────────────────────────────────

/** Why a scene cannot become a level (null = it can): a level's root is the map's own Node, so the scene's root must be a Node. */
export function addLevelProblem(file: SceneFile): string | null {
  if (file.level) return 'This scene is a level already.'
  if (file.root.type !== 'group') return 'Only a scene whose root is a Node can be a level (this one is rooted at a ' + (file.root.type === 'instance' ? 'scene instance' : file.root.type) + ').'
  return null
}

/** Why a level cannot become a plain scene (null = it can): what only a map holds would be lost. */
export function removeLevelProblem(file: SceneFile): string | null {
  if (!file.level) return 'This scene is not a level.'
  const mapOnly = walk([file.root]).filter((e) => isMapOnlyType(e.node.type))
  if (mapOnly.length) return `It holds what only a map can (${[...new Set(mapOnly.map((e) => e.node.name || e.node.type))].join(', ')}): remove that first.`
  return null
}

/**
 * The size a scene gets as a level: its origin stands on the map's first tile, so the bounds reach from there to the right and
 * bottom of what it holds (at least one tile). What lies left of or above the origin is kept past the bounds (the infinite canvas).
 */
export function levelSizeOf(id: string, file: SceneFile): { width: number; height: number } {
  const asMap = mapOfScene(id, { ...file, level: { width: 1, height: 1 } })
  if (!asMap) return { width: 1, height: 1 }
  const box = contentRect(asMap)
  return { width: Math.max(1, Math.ceil((box.x + box.width) / TILE_SIZE)), height: Math.max(1, Math.ceil((box.y + box.height) / TILE_SIZE)) }
}

/** Add level: the scene as a level of `size` tiles (its tree as it is). */
export function withLevel(file: SceneFile, size: { width: number; height: number }): SceneFile {
  return { ...file, level: { width: size.width, height: size.height } }
}

/** Remove level: the level as a plain scene (its size, settings and variables go; its tree stays). */
export function withoutLevel(file: SceneFile): SceneFile {
  const { level: _level, ...rest } = file
  return rest
}
