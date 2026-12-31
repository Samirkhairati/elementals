// The kinds of ground there are: what the tiles' `ground` data says (docs/tilesets.md).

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
