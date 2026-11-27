// Scene files: a saved node tree the author places again and again (an NPC, a sign, a door, a lamp post...) or inherits from.
// A scene is `project/scenes/<id>.json`, its id the path below `project/scenes/` without `.json` (`npcs/villager`), like a
// graphic's id. Its root is one Node (or entity) with its anchor at (0, 0), so placing it is a move; or an Instance of
// another scene: an inherited scene (docs/maps.md "Scenes and instances"). Maps stay in `project/maps/`.
// Pure; no DOM or Node imports; type-strippable.

import type { InstanceNode, SceneNode } from './sceneTree.ts'
import { nodeAnchor, translateSubtree } from './sceneTree.ts'
import { SCHEMA_VERSION } from './engine/types.ts'
import { cloneJson, isRecord } from './engine/util.ts'
import { migrateEntityNodes } from './engine/migrate.ts'
import { typedNodes } from './sceneTreeMigrate.ts'
import { cleanFolder } from './prefabs.ts'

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
  const root = migrateEntityNodes(typedNodes([raw.root], version))[0]
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: 'node',
    root,
    ...(typeof raw.description === 'string' && raw.description ? { description: raw.description } : {}),
    ...(typeof raw.icon === 'string' && raw.icon ? { icon: raw.icon } : {}),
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
 * A node tree as a scene file: a copy moved so its anchor is at (0, 0), without the link to a legacy prefab, its lock and
 * its open / closed state; named `name`.
 */
export function sceneFromNode(node: SceneNode, name: string, extra: { description?: string; icon?: string } = {}): SceneFile {
  const at = nodeAnchor(node) ?? { x: 0, y: 0 }
  const moved = translateSubtree(cloneJson(node), -at.x, -at.y) as SceneNode & { prefab?: string; collapsed?: boolean }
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
