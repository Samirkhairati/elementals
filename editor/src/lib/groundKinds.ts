// The kinds of ground a map can name (On Terrain, encounters): what its nodes name (the old Terrain node, Scatter) and the
// `ground` custom data of the tilesets' tiles (docs/tilesets.md).

import type { SceneNode } from '../../../shared/sceneTree'
import { terrainKindNames } from '../../../shared/terrain'
import type { TilesetData } from '@/types/editor'

/** The values the tilesets' tiles (and their alternatives) give the `ground` custom data layer. */
export function groundValues(tilesets: readonly TilesetData[] | undefined): string[] {
  const out = new Set<string>()
  for (const ts of tilesets ?? []) {
    for (const t of Object.values(ts.tiles ?? {})) {
      for (const d of [t.data, ...(t.alternatives ?? []).map((a) => a.data)]) if (typeof d?.ground === 'string' && d.ground) out.add(d.ground)
    }
  }
  return [...out]
}

export const groundKinds = (nodes: readonly SceneNode[] | undefined, tilesets: readonly TilesetData[] | undefined): string[] =>
  [...new Set([...(nodes ? terrainKindNames(nodes) : []), ...groundValues(tilesets)])].sort((a, b) => a.localeCompare(b))
