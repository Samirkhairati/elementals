// A scene opened in its own tab (phase 3, docs/maps.md "Scenes and instances"). The editor edits it as a small map: a blank
// 20 x 15 tiles canvas whose only top-level node is the scene's root, its anchor in the middle (`sceneAsMap`); saving puts the root
// back at (0, 0) and writes the scene file (`mapAsScene`), never project/maps. Everything else (one root, no map-only nodes, no
// instance of the scene in itself) is a rule of this document, kept by pure functions the editor calls on every change.
// TileMaps and StaticBodies travel with a scene (S3, shared/sceneCells.ts): the file keys their cells as offsets from the origin's
// tile; the document paints them as the canvas's cells (`bakeCells` on open, `cellsAsOffsets` on save).

import type { MapData } from '@/types/editor'
import { canPlace, childrenOf, isContainer, translateSubtree, walk, type SceneNode, type SceneNodeType } from '../../../shared/sceneTree'
import { SCHEMA_VERSION } from '../../../shared/engine/types'
import { sceneFromNode, splitSceneId, type SceneFile } from '../../../shared/scenes'
import { bakeCells, cellsAsOffsets } from '../../../shared/sceneCells'
import type { SceneResolver } from '../../../shared/sceneInstance'

/** The `folderPath` of a scene document: it never names a folder of project/maps. */
export const SCENE_DOC_FOLDER = '::scenes'

/** The canvas of a scene document, in tiles. */
export const SCENE_DOC_WIDTH = 20
export const SCENE_DOC_HEIGHT = 15

/** Where the root's anchor sits on the canvas: the bottom-centre of the tile in the middle. */
export const SCENE_DOC_ORIGIN = { x: (SCENE_DOC_WIDTH / 2) * 32 + 16, y: (Math.floor(SCENE_DOC_HEIGHT / 2) + 1) * 32 } as const

/** Whether a map is a scene document (a scene opened in a tab) and not a map of the project. */
export const isSceneDoc = (map: Pick<MapData, 'scene'> | null | undefined): boolean => !!map?.scene

/** The id of the scene a document holds. */
export const sceneDocId = (map: Pick<MapData, 'scene'>): string | undefined => map.scene?.id

/** The node types that only make sense in a map: the map's ground kinds, plugin layers and legacy objects (TileMaps and StaticBodies travel). */
export const MAP_ONLY_TYPES: readonly SceneNodeType[] = ['terrain', 'pluginLayer', 'objects']

export const isMapOnlyType = (type: SceneNodeType): boolean => MAP_ONLY_TYPES.includes(type)

/** What a scene document says about the map-only things (shown as an InfoTip / title where they are hidden or disabled). */
export const MAP_ONLY_REASON = 'Terrain, plugin layers (Encounters...) and legacy Objects belong to maps. TileMaps and StaticBodies travel with a scene: where an instance stands, its tiles and collision are painted into the map.'

/** The scene as a document: the root with its anchor in the middle of a blank map. */
export function sceneAsMap(id: string, file: SceneFile): MapData {
  const [root] = bakeCells([translateSubtree(file.root, SCENE_DOC_ORIGIN.x, SCENE_DOC_ORIGIN.y)], SCENE_DOC_WIDTH, SCENE_DOC_HEIGHT)
  return {
    name: id,
    fileName: id,
    folderPath: SCENE_DOC_FOLDER,
    width: SCENE_DOC_WIDTH,
    height: SCENE_DOC_HEIGHT,
    nodes: [root],
    schemaVersion: SCHEMA_VERSION,
    scene: { id, ...(file.description ? { description: file.description } : {}), ...(file.icon ? { icon: file.icon } : {}) },
  }
}

/** The document as the scene file to write: its root moved back so its anchor is at (0, 0). */
export function mapAsScene(map: MapData): SceneFile {
  const top: SceneNode = map.nodes[0] ?? { id: 'root', type: 'group', name: splitSceneId(map.scene?.id ?? '').name || 'Scene', children: [] }
  // Painted cells become offsets from the origin's tile, then the root goes back to (0, 0) (sceneFromNode), their anchor with it.
  const [root] = cellsAsOffsets([top], SCENE_DOC_ORIGIN, map.width)
  const extra: { description?: string; icon?: string } = {}
  if (map.scene?.description) extra.description = map.scene.description
  if (map.scene?.icon) extra.icon = map.scene.icon
  return sceneFromNode(root, root.name, extra)
}

/** `nodes` without any map-only node (the same array when there is none). */
export function withoutMapOnly(nodes: SceneNode[]): SceneNode[] {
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
  return changed ? out : nodes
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
  return [{ ...root, children: [...kids, ...taken] } as SceneNode]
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
