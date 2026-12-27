// Scene files: a saved node tree the author places again and again (an NPC, a sign, a door, a lamp post...) or inherits from.
// A scene is `project/scenes/<id>.json`, its id the path below `project/scenes/` without `.json` (`npcs/villager`), like a
// graphic's id. Its root is one Node (or entity) with its anchor at (0, 0), so placing it is a move; or an Instance of
// another scene: an inherited scene (docs/maps.md "Scenes and instances"). Maps stay in `project/maps/`.
// Pure; no DOM or Node imports; type-strippable.

import type { InstanceNode, SceneNode } from './sceneTree.ts'
import type { EditorMap } from './mapTypes.ts'
import { isBranch, nodeAnchor, translateSubtree, withMapLook } from './sceneTree.ts'
import { SCHEMA_VERSION } from './engine/types.ts'
import { cloneJson, isRecord } from './engine/util.ts'
import { migrateEntityNodes } from './engine/migrate.ts'
import { typedNodes } from './sceneTreeMigrate.ts'
import { cellsAsOffsets } from './sceneCells.ts'
import { cleanMapInfo } from './mapScene.ts'
import { syncTransforms } from './sceneInstance.ts'
import { builtInPrefabs, cleanFolder, cleanPrefabsFile, type NodePrefab } from './prefabs.ts'

export interface SceneFile {
  /** The map schema the tree is written in (`SCHEMA_VERSION`); an older file is migrated when read. */
  schemaVersion: number
  kind: 'node'
  /** The tree, its anchor at (0, 0). */
  root: SceneNode
  /** What the Add Node menu says about it. */
  description?: string
  /** lucide icon name (kebab-case). */
  icon?: string
  /**
   * Set on a **level** (a map scene, shared/mapScene.ts): the scene is a whole map of this size, with these map-level fields.
   * Written as `level`; files saved before it was renamed say `map`, read the same (docs/scenes-and-maps-plan.md phase 4).
   */
  level?: SceneMapInfo
}

/** What makes a scene a map: the map's size (tiles) and the fields a map has besides its nodes. */
export interface SceneMapInfo {
  width: number
  height: number
  pixelWidth?: number
  pixelHeight?: number
  settings?: EditorMap['settings']
  vars?: EditorMap['vars']
  /** The map's group and where it sits in it (docs/map-connections-plan.md). */
  group?: EditorMap['group']
}

/** The folder a scene id is in ("" at the top level) and its name (the last part). */
export function splitSceneId(id: string): { folder: string; name: string } {
  const at = id.lastIndexOf('/')
  return at < 0 ? { folder: '', name: id } : { folder: id.slice(0, at), name: id.slice(at + 1) }
}

/** A usable scene id: parts of letters, digits, `-`, `_`, `.` and spaces, no empty part, no `..`, no leading dot. */
export function isValidSceneId(id: unknown): id is string {
  if (typeof id !== 'string' || id.length === 0 || id.length > 200) return false
  return id.split('/').every((part) => part.length > 0 && part !== '..' && !part.startsWith('.') && /^[\w .()-]+$/.test(part))
}

/** A scene id from a folder and a name: parts made file-safe (lower case, other runs as `-`), free among `taken`. */
export function newSceneId(folder: string | undefined, name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  const dir = (cleanFolder(folder)?.split('/') ?? []).map(slug).filter(Boolean).join('/')
  const base = slug(name) || 'scene'
  const make = (n: number) => [dir, n === 1 ? base : `${base}-${n}`].filter(Boolean).join('/')
  for (let n = 1; ; n++) if (!used.has(make(n))) return make(n)
}

/** A scene file read from disk, cleaned and migrated like a map's tree; null when it is not usable. */
export function cleanSceneFile(raw: unknown): SceneFile | null {
  if (!isRecord(raw) || !isRecord(raw.root) || typeof raw.root.type !== 'string' || typeof raw.root.id !== 'string') return null
  const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : undefined
  // Saved before schema 10 or 12: its entities get event nodes, Areas and groups, its component nodes become fields, as a map's do.
  let root = migrateEntityNodes(typedNodes([raw.root], version))[0]
  const info = raw.level ?? raw.map
  const level = cleanMapInfo(info)
  // Saved before schema 13: the look of its map, now a Look among the root's children.
  if (level && isRecord(info) && isRecord(info.look) && isBranch(root)) root = { ...root, children: withMapLook(root.children, info.look) }
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: 'node',
    root,
    ...(typeof raw.description === 'string' && raw.description ? { description: raw.description } : {}),
    ...(typeof raw.icon === 'string' && raw.icon ? { icon: raw.icon } : {}),
    ...(level ? { level } : {}),
  }
}

/** Problems with a scene file (empty = storable): what the Electron store checks before writing. */
export function validateSceneFile(raw: unknown): string[] {
  if (!isRecord(raw)) return ['a scene must be a JSON object']
  if (raw.kind !== 'node') return ['a scene needs kind "node"']
  if (!isRecord(raw.root) || typeof raw.root.type !== 'string' || typeof raw.root.id !== 'string' || !raw.root.id) return ['a scene needs a root node']
  return []
}

/**
 * A node tree as a scene file: a copy moved so its anchor is at (0, 0) (entities' Transform components with it), without
 * the link to a legacy prefab, its lock and its open / closed state; named `name`.
 */
export function sceneFromNode(node: SceneNode, name: string, extra: { description?: string; icon?: string } = {}, mapWidth?: number): SceneFile {
  const at = nodeAnchor(node) ?? { x: 0, y: 0 }
  // A branch of a map: its painted cells become offsets from its anchor's tile, so they travel with the scene (sceneCells.ts).
  const own = mapWidth !== undefined ? cellsAsOffsets([node], at, mapWidth)[0] : node
  const moved = syncTransforms(translateSubtree(cloneJson(own), -at.x, -at.y)) as SceneNode & { prefab?: string; collapsed?: boolean }
  const { prefab: _link, locked: _locked, collapsed: _collapsed, ...root } = moved
  return { schemaVersion: SCHEMA_VERSION, kind: 'node', root: { ...root, name } as SceneNode, ...extra }
}

/** An Instance node of a scene, at (x, y), named `name`. */
export function instanceOf(sceneId: string, id: string, name: string, x = 0, y = 0): InstanceNode {
  return { id, type: 'instance', name, scene: sceneId, x, y }
}

/** The scene that inherits `sceneId`: its root is an Instance of it (Godot's New Inherited Scene). */
export function inheritedScene(sceneId: string, rootId: string, name: string): SceneFile {
  return { schemaVersion: SCHEMA_VERSION, kind: 'node', root: instanceOf(sceneId, rootId, name) }
}

// ── the library: scene files, legacy prefabs, built-ins ─────────────────────────────────────────────

/** The scene id of a legacy prefab (`project/prefabs.json`, or a built-in one). */
export const legacyPrefabSceneId = (prefabId: string): string => `prefabs/${prefabId}`

/** Where a library scene comes from: a file under project/scenes, an entry of the legacy prefabs.json, or a built-in. */
export type SceneSource = 'file' | 'legacy' | 'builtin'

/** One scene of the library as the menus list it. `id` is the scene id; `node` is its root (what a prefab's was). */
export interface SceneEntry extends NodePrefab {
  source: SceneSource
  file: SceneFile
}

/** A legacy prefab as a scene file (its tree, its description and icon). */
export function sceneFileOfPrefab(p: NodePrefab): SceneFile {
  return { schemaVersion: SCHEMA_VERSION, kind: 'node', root: p.node, ...(p.description ? { description: p.description } : {}), ...(p.icon ? { icon: p.icon } : {}) }
}

/** The library entry of a scene file. */
export function sceneEntryOf(id: string, file: SceneFile): SceneEntry {
  const { folder, name } = splitSceneId(id)
  return { id, name: file.root.name || name, ...(file.description ? { description: file.description } : {}), ...(file.icon ? { icon: file.icon } : {}), ...(folder ? { folder } : {}), node: file.root, source: 'file', file }
}

/**
 * The scene library from what is on disk: `files` (every `project/scenes/**.json`, id -> raw content), then the legacy
 * `prefabs.json` entries as scenes `prefabs/<id>` (null = the project has no such file: the built-in prefabs stand in),
 * all as one list. A scene file wins over a legacy entry of the same id. Unusable files are left out. Pure: the editor and
 * `scripts/export-maps.mjs` both read the library through it.
 */
export function collectScenes(files: ReadonlyArray<{ id: string; raw: unknown }>, prefabsRaw: unknown): SceneEntry[] {
  const fileEntries: SceneEntry[] = []
  for (const { id, raw } of files) {
    const file = cleanSceneFile(raw)
    if (file && isValidSceneId(id)) fileEntries.push(sceneEntryOf(id, file))
  }
  const stored = prefabsRaw !== null && prefabsRaw !== undefined
  return mergeScenes(fileEntries, stored ? cleanPrefabsFile(prefabsRaw).prefabs : null)
}

const legacyEntries = new WeakMap<NodePrefab, SceneEntry>()

/**
 * Scene file entries, then the legacy prefabs as scenes `prefabs/<id>` (null: the project has no prefabs.json, the built-in
 * prefabs stand in). A scene file wins over a legacy entry of the same id. Entries of legacy prefabs are cached per prefab
 * object, so an unchanged one keeps its `SceneFile` (and its instances' caches).
 */
export function mergeScenes(fileEntries: readonly SceneEntry[], legacy: readonly NodePrefab[] | null): SceneEntry[] {
  const out: SceneEntry[] = []
  const seen = new Set<string>()
  for (const e of fileEntries) {
    if (seen.has(e.id)) continue
    seen.add(e.id)
    out.push(e)
  }
  const source: SceneSource = legacy ? 'legacy' : 'builtin'
  for (const prefab of legacy ?? builtInPrefabs()) {
    const id = legacyPrefabSceneId(prefab.id)
    if (seen.has(id)) continue
    seen.add(id)
    let entry = legacyEntries.get(prefab)
    if (!entry || entry.source !== source) {
      entry = { ...prefab, id, source, file: sceneFileOfPrefab(prefab) }
      legacyEntries.set(prefab, entry)
    }
    out.push(entry)
  }
  return out
}

/** A resolver over a list of entries. */
export function resolverOf(entries: readonly SceneEntry[]): (id: string) => SceneFile | undefined {
  const byId = new Map(entries.map((e) => [e.id, e.file] as const))
  return (id) => byId.get(id)
}
