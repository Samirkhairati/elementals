// The Database page's data model: the table registry (the extensibility point, docs/database-and-characters-spec.md §7.2)
// and the pure helpers its tables use (graphic tree, usage, map summaries, counters). No React, no IPC.

import { expandedNodes } from '@/lib/sceneIndex'
import { characterGraphics, isValidGraphicId, validateCharacterSet, type CharacterInfo, type GraphicInfo } from '../../../shared/engine/graphics'
import { TILE_SIZE } from '../../../shared/engine/constants'
import { allEntities, isDataLayer, layerNodes, type SceneNode } from '../../../shared/sceneTree'
import { componentsOfEntity } from '../../../shared/sceneEntity'
import { nodesOfMap } from '../../../shared/sceneTreeMigrate'
import { collectionKey, type PluginManifest } from '../../../shared/plugins'

export type TableGroup = 'visual' | 'sound' | 'design' | 'world' | 'text' | 'game'

export interface DatabaseTable {
  id: string
  label: string
  group: TableGroup
  /** Lucide icon name (the shell maps it to a component). */
  icon: string
  access: 'readonly' | 'editable'
  status: 'ready' | 'planned'
  /** Shown by the lock badge / planned badge. */
  info: string
  /** Set on a plugin collection's table (its id is then `<pluginId>.<collectionId>`). */
  plugin?: string
}

export const GROUP_LABELS: Record<TableGroup, string> = { visual: 'Visual', sound: 'Sound', design: 'Design', world: 'World', text: 'Text', game: 'Game' }

export const LIBRARY_INFO = 'Import, rename, move into folders and delete here. Every sprite and map that uses a picture is updated for you; the map editor only lets you pick them.'

/**
 * The engine's own tables. A core table = one entry here and one component in the shell's table map; a game system's
 * tables (creature species, moves, ...) come from its plugin's collections instead (`databaseTables`).
 */
export const DATABASE_TABLES: readonly DatabaseTable[] = [
  { id: 'graphics', label: 'Graphics', group: 'visual', icon: 'Image', access: 'editable', status: 'ready', info: LIBRARY_INFO },
  { id: 'tilesets', label: 'Tilesets', group: 'visual', icon: 'Grid3x3', access: 'editable', status: 'ready', info: LIBRARY_INFO },
  { id: 'audio', label: 'Audio', group: 'sound', icon: 'Volume2', access: 'editable', status: 'ready', info: 'The project\'s music and sounds (project/audio): import, hear, set volume and loop, and choose the footsteps. Rename or move one and everything that plays it follows.' },
  { id: 'shaders', label: 'Shaders', group: 'visual', icon: 'Sparkles', access: 'editable', status: 'ready', info: 'Your own GLSL effects (project/shaders). Looks and layers can use them; the preview shows the draft over a test picture.' },
  { id: 'characters', label: 'Sprites', group: 'design', icon: 'PersonStanding', access: 'editable', status: 'ready', info: 'Anything drawn that can animate: a person, a flower, a chest, a door.' },
  { id: 'flags', label: 'Flags', group: 'design', icon: 'ToggleLeft', access: 'editable', status: 'ready', info: 'Switches, variables, stages and common events used by events.' },
  { id: 'maps', label: 'Maps', group: 'world', icon: 'Map', access: 'readonly', status: 'ready', info: 'A read-only overview. Open a map in the Map Editor to change it.' },
  { id: 'dialogues', label: 'Dialogues', group: 'text', icon: 'MessageSquareText', access: 'editable', status: 'ready', info: 'Conversations by name. An event plays one with Show Dialogue, a script with game.dialogue(id); the same one can be used in many places.' },
  { id: 'speakers', label: 'Speakers', group: 'text', icon: 'Speech', access: 'editable', status: 'ready', info: 'Who says something: the name, its colour and a portrait. Changing one here changes every line they say. A name typed into a line works without a speaker too.' },
  { id: 'translations', label: 'Translations', group: 'text', icon: 'Languages', access: 'editable', status: 'ready', info: 'Every text of the game with its translations, gathered by itself: dialogues, texts and choices of events, speakers, plugin tables, the game menu. A text without one shows as you wrote it. The languages are in Game Settings.' },
  { id: 'items', label: 'Items', group: 'game', icon: 'Package', access: 'editable', status: 'planned', info: 'Planned.' },
]

/** The tables of the given (enabled) plugins' collections. */
export function pluginTables(plugins: readonly PluginManifest[]): DatabaseTable[] {
  return plugins.flatMap((p) =>
    (p.collections ?? []).map((c) => ({ id: collectionKey(p.id, c.id), label: c.label, group: c.group ?? 'game', icon: c.icon, access: 'editable' as const, status: 'ready' as const, info: p.name ? `${c.info} (${p.name} plugin)` : c.info, plugin: p.id })),
  )
}

/** Every table of the Database page: the engine's, then those of the enabled plugins. */
export function databaseTables(plugins: readonly PluginManifest[] = []): DatabaseTable[] {
  return [...DATABASE_TABLES, ...pluginTables(plugins)]
}

export function getTable(id: string | undefined, tables: readonly DatabaseTable[] = DATABASE_TABLES): DatabaseTable | undefined {
  return tables.find((t) => t.id === id)
}

// ── graphics ────────────────────────────────────────────────────────────────────────────────────

export interface GraphicTreeNode {
  kind: 'folder' | 'file'
  name: string
  /** Folder path or graphic id. */
  path: string
  children: GraphicTreeNode[]
  graphic?: GraphicInfo
}

/** Folder tree of the graphics matching `query` (id substring, case-insensitive); folders and files sorted, folders first. */
export function buildGraphicTree(graphics: readonly GraphicInfo[], query = ''): GraphicTreeNode {
  const q = query.trim().toLowerCase()
  const root: GraphicTreeNode = { kind: 'folder', name: '', path: '', children: [] }
  for (const g of graphics) {
    if (q && !g.id.toLowerCase().includes(q)) continue
    const parts = g.id.split('/')
    let node = root
    parts.slice(0, -1).forEach((name, i) => {
      const path = parts.slice(0, i + 1).join('/')
      let next = node.children.find((c) => c.kind === 'folder' && c.name === name)
      if (!next) {
        next = { kind: 'folder', name, path, children: [] }
        node.children.push(next)
      }
      node = next
    })
    node.children.push({ kind: 'file', name: parts[parts.length - 1], path: g.id, children: [], graphic: g })
  }
  const sort = (n: GraphicTreeNode) => {
    n.children.sort((a, b) => (a.kind !== b.kind ? (a.kind === 'folder' ? -1 : 1) : a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    n.children.forEach(sort)
  }
  sort(root)
  return root
}

export interface GraphicUse {
  characterId: string
  characterName: string
  sheet: string
}

/** Which characters use which graphic (and through which sheet). */
export function graphicUsage(characters: Record<string, CharacterInfo>): Record<string, GraphicUse[]> {
  const out: Record<string, GraphicUse[]> = {}
  for (const c of Object.values(characters)) {
    for (const [sheet, s] of Object.entries(c.def.sheets ?? {})) {
      ;(out[s.image] ??= []).push({ characterId: c.id, characterName: c.def.name, sheet })
    }
  }
  for (const list of Object.values(out)) list.sort((a, b) => (a.characterId < b.characterId ? -1 : 1))
  return out
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

// ── tilesets and maps ───────────────────────────────────────────────────────────────────────────

export interface TilesetUse {
  mapFile: string
  mapName: string
  layers: string[]
}

/** A map as the database pages read it: its scene tree and size. */
export interface MapLike {
  fileName: string
  name: string
  width: number
  height: number
  nodes?: readonly SceneNode[]
  /** An old map (schema 5): its layers and entities are read through the tree they migrate to. */
  layers?: readonly unknown[]
  entities?: readonly unknown[]
}

/** Maps (and layers) that paint with each tileset, keyed by tileset id (the tileset's file name as maps store it). */
export function tilesetUsage(maps: readonly MapLike[]): Record<string, TilesetUse[]> {
  const out: Record<string, TilesetUse[]> = {}
  for (const m of maps) {
    const byTileset = new Map<string, Set<string>>()
    for (const layer of layerNodes(expandedNodes(nodesOfMap(m) as SceneNode[]))) {
      if (!isDataLayer(layer)) continue
      for (const t of Object.values(layer.data ?? {})) {
        if (!byTileset.has(t.tilesetId)) byTileset.set(t.tilesetId, new Set())
        byTileset.get(t.tilesetId)?.add(layer.name)
      }
    }
    for (const [id, layers] of byTileset) (out[id] ??= []).push({ mapFile: m.fileName, mapName: m.name, layers: [...layers].sort() })
  }
  return out
}

/** Columns × rows and tile count of a tileset image at the project's tile size. */
export function tilesetGrid(width: number, height: number, tile = TILE_SIZE): { columns: number; rows: number; count: number } {
  const columns = Math.floor(width / tile)
  const rows = Math.floor(height / tile)
  return { columns, rows, count: columns * rows }
}

export interface MapSummary {
  fileName: string
  name: string
  width: number
  height: number
  layers: number
  entities: number
  tilesets: string[]
  characters: string[]
}

export function summarizeMap(map: MapLike): MapSummary {
  // (markers such as the collision layers' `__collision__` tile are not tilesets)
  const tilesets = new Set<string>()
  const nodes = expandedNodes(nodesOfMap(map) as SceneNode[])
  const layers = layerNodes(nodes)
  const entities = allEntities(nodes)
  for (const layer of layers) if (isDataLayer(layer)) for (const t of Object.values(layer.data ?? {})) if (!t.tilesetId.startsWith('__')) tilesets.add(t.tilesetId)
  const characters = new Set<string>()
  for (const e of entities) {
    const sprite = componentsOfEntity(e).Sprite as { asset?: unknown } | undefined
    if (sprite && typeof sprite.asset === 'string' && sprite.asset) characters.add(sprite.asset)
  }
  return {
    fileName: map.fileName,
    name: map.name,
    width: map.width,
    height: map.height,
    layers: layers.length,
    entities: entities.length,
    tilesets: [...tilesets].sort(),
    characters: [...characters].sort(),
  }
}

// ── counters ────────────────────────────────────────────────────────────────────────────────────

export interface IssueCounts {
  errors: number
  warnings: number
}

/** Red/amber counters of the Characters table (every character validated against the known graphics). */
export function characterCounts(characters: Record<string, CharacterInfo>, graphics: readonly GraphicInfo[]): Record<string, IssueCounts> {
  const sizes = Object.fromEntries(graphics.map((g) => [g.id, { width: g.width, height: g.height }]))
  const out: Record<string, IssueCounts> = {}
  for (const c of Object.values(characters)) out[c.id] = { errors: 0, warnings: 0 }
  for (const issue of validateCharacterSet(Object.values(characters).map((c) => ({ id: c.id, def: c.def })), sizes)) {
    const counts = out[issue.id]
    if (counts && issue.severity === 'error') counts.errors++
    else if (counts && issue.severity === 'warning') counts.warnings++
  }
  return out
}

/** Graphics no character uses (the Graphics table badges them "unused"). */
export function unusedGraphics(graphics: readonly GraphicInfo[], characters: Record<string, CharacterInfo>): string[] {
  const used = new Set(Object.values(characters).flatMap((c) => (c.def.sheets ? characterGraphics(c.def) : [])))
  return graphics.filter((g) => !used.has(g.id)).map((g) => g.id)
}

/** A graphic id to import under: `sprites/<characterId>/<file>` style default from a character id and a file name. */
export function defaultGraphicId(characterId: string, fileName: string): string | null {
  const stem = fileName.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'image'
  const id = `sprites/${characterId}/${stem}.${/\.gif$/i.test(fileName) ? 'gif' : 'png'}`
  return isValidGraphicId(id) ? id : null
}
