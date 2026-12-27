// Prefabs: saved node trees the author places again and again (an NPC, a sign, a door...). A prefab is a Node (with or
// without components) and everything inside it, stored with its anchor at (0, 0) so placing it is a move. The project's
// prefabs live in project/prefabs.json (the editor's Save as Prefab); a project without that file starts from the
// built-in ones (shared/engine/prefabs.ts and the installed plugins' `prefabs`, turned into node trees here). Pure; no DOM
// or Node imports; type-strippable.

import type { EntityNode, SceneNode } from './sceneTree.ts'
import { cloneWithNewIds, isBranch, nodeAnchor, translateSubtree } from './sceneTree.ts'
import { entityNodeFrom, type ComponentBag } from './sceneEntity.ts'
import { PREFABS as ENGINE_PREFABS } from './engine/prefabs.ts'
import type { Prefab } from './engine/types.ts'
import { INSTALLED_PLUGINS } from './plugins/installed.ts'
import type { PluginManifest, PrefabKit } from './plugins/types.ts'
import { alsoOn, prefabBuilder } from './engine/prefabBuilder.ts'
import { createDefaultComponent } from './engine/components.ts'
import { deterministicId } from './engine/ids.ts'
import { selfSwitchRef } from './engine/variables.ts'
import { cloneJson, isRecord } from './engine/util.ts'
import { migrateEntityNodes } from './engine/migrate.ts'
import { typedNodes } from './sceneTreeMigrate.ts'

export interface NodePrefab {
  id: string
  name: string
  /** What the Add Node menu says about it. */
  description?: string
  /** lucide icon name (kebab-case). */
  icon?: string
  /** Where it is listed: a folder path such as "Buildings/Poke" (none: the top level). */
  folder?: string
  /** The tree, its anchor at (0, 0). */
  node: SceneNode
  /** A built-in prefab a plugin adds: its id (the menus offer it only while the plugin is on). */
  plugin?: string
}

export interface PrefabsFile {
  prefabs: NodePrefab[]
}

/** The folder the built-in prefabs are listed in. */
export const BUILT_IN_FOLDER = 'Entities'

/** The helpers a plugin's `prefabs` builds with. */
export const PREFAB_KIT: PrefabKit = {
  builder: prefabBuilder,
  alsoOn,
  defaultComponent: createDefaultComponent,
  selfSwitchRef,
  deterministicId,
}

/**
 * The built-in prefabs as node trees (an entity whose collider became a StaticBody or Area with a CollisionShape): the
 * core ones, then the ones of the installed plugins (every installed one, so a placed one keeps resolving while its plugin
 * is off; the menus hide those).
 */
export function builtInPrefabs(manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): NodePrefab[] {
  const plugins = new Map<Prefab, string>()
  for (const m of manifests) for (const p of m.prefabs?.(PREFAB_KIT) ?? []) plugins.set(p, m.id)
  return [...ENGINE_PREFABS, ...plugins.keys()].map((p) => {
    const components = cloneJson(p.components) as ComponentBag
    if (isRecord(components.Transform)) components.Transform = { ...components.Transform, x: 0, y: 0 }
    const fields = { id: `prefab-${p.id}`, name: p.name, x: 0, y: 0, ...(p.groups && p.groups.length > 0 ? { groups: [...p.groups] } : {}) }
    const node: EntityNode = entityNodeFrom(fields, components)
    const plugin = plugins.get(p)
    return { id: p.id, name: p.name, description: p.description, icon: p.icon, folder: BUILT_IN_FOLDER, node, ...(plugin ? { plugin } : {}) }
  }).flatMap((p) => (p.id === 'trigger' ? [p, tileEventPrefab(p)] : [p]))
}

/**
 * Tile Event: the Trigger Zone with an Area of one painted tile (the anchor's own) instead of a box: its event runs
 * when the player steps onto that tile. Paint more tiles into the Area to make it bigger.
 */
function tileEventPrefab(trigger: NodePrefab): NodePrefab {
  const base = trigger.node as EntityNode
  const tilesId = 'prefab-tile-event-tiles'
  const children: SceneNode[] = base.children.map((c) =>
    c.type === 'area'
      ? { id: 'prefab-tile-event-area', type: 'area', name: c.name, cells: { '0,0': { group: tilesId } }, children: [{ id: tilesId, type: 'collisionTiles', name: 'Tiles' }] }
      : { ...c, id: `prefab-tile-event-${c.type}` }
  )
  const node: EntityNode = { ...base, id: 'prefab-tile-event', name: 'Tile Event', groups: ['tile-event'], children }
  return { id: 'tile-event', name: 'Tile Event', description: 'One painted tile that runs its event when the player steps on it (paint more tiles into its Area).', icon: 'square-dot', folder: BUILT_IN_FOLDER, node }
}

/** A prefabs file read from disk, cleaned: unusable entries are left out. */
export function cleanPrefabsFile(raw: unknown): PrefabsFile {
  const list = isRecord(raw) && Array.isArray(raw.prefabs) ? raw.prefabs : []
  const seen = new Set<string>()
  const prefabs: NodePrefab[] = []
  for (const p of list) {
    if (!isRecord(p) || typeof p.id !== 'string' || !p.id || seen.has(p.id) || !isRecord(p.node) || typeof p.node.type !== 'string') continue
    seen.add(p.id)
    prefabs.push({
      id: p.id,
      name: typeof p.name === 'string' && p.name ? p.name : p.id,
      ...(typeof p.description === 'string' ? { description: p.description } : {}),
      ...(typeof p.icon === 'string' ? { icon: p.icon } : {}),
      ...(cleanFolder(p.folder) ? { folder: cleanFolder(p.folder) } : {}),
      // Saved before schema 10 or 12: its entities get event nodes, Areas and groups, its component nodes become fields, as a map's do.
      node: migrateEntityNodes(typedNodes([p.node], 12))[0],
    })
  }
  return { prefabs }
}

/** A prefab id from a name: lower case, runs of other characters as `-`, made free among `taken`. */
export function prefabId(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'prefab'
  if (!used.has(base)) return base
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`
}

/**
 * A node tree as a prefab: a copy moved so its anchor is at (0, 0), without the link to the prefab it was placed from
 * and without its lock or open / closed state.
 */
export function prefabFromNode(node: SceneNode, id: string, name: string, extra: { description?: string; icon?: string; folder?: string } = {}): NodePrefab {
  const at = nodeAnchor(node) ?? { x: 0, y: 0 }
  const moved = translateSubtree(cloneJson(node), -at.x, -at.y) as SceneNode & { prefab?: string }
  const { prefab: _link, locked: _locked, collapsed: _collapsed, ...root } = moved as SceneNode & { prefab?: string; collapsed?: boolean }
  const { folder, ...rest } = extra
  const clean = cleanFolder(folder)
  return { id, name, ...rest, ...(clean ? { folder: clean } : {}), node: { ...root, name } as SceneNode }
}

/** A folder path cleaned: parts trimmed, empty parts dropped, joined by "/" (undefined: the top level). */
export function cleanFolder(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const path = raw
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean)
    .join('/')
  return path || undefined
}

/** A folder of the prefab list: its sub-folders and prefabs, both sorted by name. */
export interface PrefabFolder {
  /** Last part of the path ("" for the top level). */
  name: string
  /** Full path ("" for the top level). */
  path: string
  folders: PrefabFolder[]
  prefabs: NodePrefab[]
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })

/** The prefabs as a tree of folders (from their `folder` paths). */
export function prefabTree(prefabs: readonly NodePrefab[]): PrefabFolder {
  const root: PrefabFolder = { name: '', path: '', folders: [], prefabs: [] }
  const folderAt = (path: string | undefined): PrefabFolder => {
    let at = root
    for (const part of path ? path.split('/') : []) {
      const sub = at.path ? `${at.path}/${part}` : part
      let next = at.folders.find((f) => f.path === sub)
      if (!next) {
        next = { name: part, path: sub, folders: [], prefabs: [] }
        at.folders.push(next)
      }
      at = next
    }
    return at
  }
  for (const p of prefabs) folderAt(cleanFolder(p.folder)).prefabs.push(p)
  const sort = (f: PrefabFolder) => {
    f.folders.sort(byName)
    f.prefabs.sort(byName)
    f.folders.forEach(sort)
  }
  sort(root)
  return root
}

/** Every folder path in use, parents included, sorted. */
export function prefabFolders(prefabs: readonly NodePrefab[]): string[] {
  const all = new Set<string>()
  for (const p of prefabs) {
    const parts = cleanFolder(p.folder)?.split('/') ?? []
    for (let i = 1; i <= parts.length; i++) all.add(parts.slice(0, i).join('/'))
  }
  return [...all].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
}

/** The prefabs matching every word of `query` in their name, folder or description (any case), best first: name hits, then by name. */
export function searchPrefabs(prefabs: readonly NodePrefab[], query: string): NodePrefab[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...prefabs].sort(byName)
  const hits = prefabs.filter((p) => {
    const text = `${p.name} ${p.folder ?? ''} ${p.description ?? ''}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
  const inName = (p: NodePrefab) => words.every((w) => p.name.toLowerCase().includes(w))
  return hits.sort((a, b) => Number(inName(b)) - Number(inName(a)) || byName(a, b))
}

/** Moves the folder `from` (and what is below it) to `to` ("" = the top level). */
export function movePrefabFolder(prefabs: readonly NodePrefab[], from: string, to: string): NodePrefab[] {
  const src = cleanFolder(from)
  if (!src) return [...prefabs]
  const dest = cleanFolder(to)
  return prefabs.map((p) => {
    const f = cleanFolder(p.folder)
    if (!f || (f !== src && !f.startsWith(`${src}/`))) return p
    const moved = cleanFolder([dest, f.slice(src.length)].filter(Boolean).join('/'))
    const { folder: _old, ...rest } = p
    return moved ? { ...rest, folder: moved } : rest
  })
}

/**
 * A copy of a prefab's tree placed with its anchor at (x, y): new ids everywhere (`newId` is injected), named after the
 * prefab, and remembering which prefab it came from (`prefab`) so Save as Prefab can update it.
 */
export function placePrefab(prefab: NodePrefab, x: number, y: number, newId: () => string, name?: string): SceneNode {
  const copy = translateSubtree(cloneWithNewIds(cloneJson(prefab.node), newId), x, y)
  const out = { ...copy, name: name ?? prefab.name } as SceneNode
  if (isBranch(out)) (out as SceneNode & { prefab?: string }).prefab = prefab.id
  return out
}
