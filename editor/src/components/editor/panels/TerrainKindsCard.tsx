// The Properties panel's Terrain kinds card (a map's Terrain node): one row per tile painted on it, with the kind of
// ground it is ("tall grass", "ice"). Every cell of that tile is that kind wherever it is painted; On Terrain nodes listen
// for a kind by name (shared/terrain.ts).

import React from 'react'
import type { TerrainNode } from '../../../../../shared/sceneTree'
import { cleanTerrainKinds, cleanTerrainName, terrainTilesOf } from '../../../../../shared/terrain'
import type { TilesetData } from '@/types/editor'
import { Card, TextField } from '../ui/controls'

const TILE = 32

function TileThumb({ tileset, x, y }: { tileset: TilesetData | undefined; x: number; y: number }) {
  return (
    <div
      className="h-8 w-8 shrink-0 rounded-sm border border-border bg-background/40 [image-rendering:pixelated]"
      style={tileset ? { backgroundImage: `url(${tileset.dataUrl})`, backgroundPosition: `-${x * TILE}px -${y * TILE}px`, backgroundRepeat: 'no-repeat' } : undefined}
      title={tileset ? `${tileset.name} (${x}, ${y})` : 'tileset not found'}
    />
  )
}

export function TerrainKindsCard({
  node,
  tilesets,
  disabled,
  onChange,
}: {
  node: TerrainNode
  tilesets: readonly TilesetData[]
  disabled?: boolean
  onChange: (kinds: Record<string, string> | undefined) => void
}) {
  const kinds = cleanTerrainKinds(node.kinds)
  const tiles = terrainTilesOf(node)
  const setKind = (key: string, name: string) => {
    const next = { ...kinds }
    const clean = cleanTerrainName(name)
    if (clean) next[key] = clean
    else delete next[key]
    onChange(Object.keys(next).length > 0 ? next : undefined)
  }
  const named = tiles.filter((t) => kinds[t.key]).length
  return (
    <Card
      caps
      collapsible
      openKey="props.card.TerrainKinds"
      title="Terrain kinds"
      summary={tiles.length > 0 ? `${named}/${tiles.length} named` : undefined}
      info="The kind of ground each tile painted on this layer is (tall grass, ice, sand...). Every cell of a tile is that kind wherever it is painted. An On Terrain event node, in any node of the map, fires when someone steps on a kind; give several tiles the same name to make them one kind. Unnamed tiles are plain ground."
      data-testid="terrain-kinds"
    >
      {tiles.length === 0 ? (
        <p className="text-ed-label text-muted-foreground">Nothing painted on this layer yet.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {tiles.map(({ key, tile, count }) => (
            <div key={key} className="flex items-center gap-2" data-testid="terrain-kind-row">
              <TileThumb tileset={tilesets.find((t) => t.fileName === tile.tilesetId)} x={tile.x} y={tile.y} />
              <TextField value={kinds[key] ?? ''} placeholder="plain ground" disabled={disabled} aria-label={`Kind of tile ${tile.x}, ${tile.y} of ${tile.tilesetId}`} onCommit={(name) => setKind(key, name)} />
              <span className="w-12 shrink-0 text-right text-ed-label text-muted-foreground">{count} cell{count === 1 ? '' : 's'}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
