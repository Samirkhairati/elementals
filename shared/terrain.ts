// Terrain kinds: the map's Terrain node names the tiles painted on it ("tall grass", "ice", "sand"), so every tile of a
// kind is that ground wherever it is painted. The event node On Terrain fires when someone steps on a kind; the exporter
// writes the names onto the terrain tile layer (property `terrainKinds`: gid -> name) for the game. Pure; type-strippable.

import type { EditorTile } from './mapTypes.ts'
import type { SceneNode, TerrainNode } from './sceneTree.ts'
import { isRecord } from './engine/util.ts'

/** The key of a painted tile in a Terrain node's `kinds`: its tileset and its place in it. */
export const terrainTileKey = (tile: Pick<EditorTile, 'tilesetId' | 'x' | 'y'>): string => `${tile.tilesetId}:${tile.x},${tile.y}`

/** Names a kind may have: trimmed, at most 40 characters. */
export function cleanTerrainName(name: unknown): string {
  return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, 40) : ''
}

/** `kinds` as read from data: string names only, empty ones left out. */
export function cleanTerrainKinds(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!isRecord(raw)) return out
  for (const [key, value] of Object.entries(raw)) {
    const name = cleanTerrainName(value)
    if (name) out[key] = name
  }
  return out
}

/** The distinct tiles painted on a Terrain node, most used first (then by key), with how many cells use each. */
export function terrainTilesOf(node: Pick<TerrainNode, 'data'>): { key: string; tile: EditorTile; count: number }[] {
  const seen = new Map<string, { key: string; tile: EditorTile; count: number }>()
  for (const tile of Object.values(node.data ?? {})) {
    if (!isRecord(tile) || typeof tile.tilesetId !== 'string') continue
    const key = terrainTileKey(tile)
    const rec = seen.get(key)
    if (rec) rec.count++
    else seen.set(key, { key, tile, count: 1 })
  }
  return [...seen.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}

/** The kind names a map's Terrain and Vegetation nodes give (sorted, each once): what On Terrain can listen for. */
export function terrainKindNames(nodes: readonly SceneNode[]): string[] {
  const names = new Set<string>()
  const visit = (list: readonly SceneNode[]) => {
    for (const n of list) {
      if (n.type === 'terrain') for (const name of Object.values(cleanTerrainKinds(n.kinds))) names.add(name)
      if (n.type === 'scatter' && cleanTerrainName(n.recipe?.ground)) names.add(cleanTerrainName(n.recipe.ground))
      if ('children' in n && Array.isArray(n.children)) visit(n.children)
    }
  }
  visit(nodes)
  return [...names].sort((a, b) => a.localeCompare(b))
}
