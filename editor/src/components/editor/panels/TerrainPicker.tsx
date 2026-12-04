// The terrains of the shown tileset's autotile sets (docs/autotiles.md) as chips above the Tileset Preview: a click picks one
// and the paint tools paint it (a second click, or picking tiles, goes back to tiles).

import { useNavigate } from '@tanstack/react-router'
import { Settings2 } from 'lucide-react'
import type { TilesetData } from '@/types/editor'
import type { AutotileBrush } from '@/lib/autotiles'
import { AUTOTILE_MODE_LABELS, terrainSwatchTile } from '../../../../../shared/autotile'
import { IconButton, InfoTip } from '../ui/controls'
import { TileSwatch } from '../ui/TileSwatch'
import { cn } from '@/lib/utils'

interface TerrainPickerProps {
  tileset: TilesetData
  brush: AutotileBrush | null
  onPick: (brush: AutotileBrush | null) => void
}

export function TerrainPicker({ tileset, brush, onPick }: TerrainPickerProps) {
  const navigate = useNavigate()
  const sets = tileset.autotiles ?? []
  const setUp = () => void navigate({ to: '/database', search: { table: 'tilesets', id: tileset.fileName, tab: 'autotiles' } as never })

  return (
    <div className="flex shrink-0 flex-col gap-1 border-b border-border/60 px-2 py-1.5" data-testid="terrain-picker">
      <div className="flex items-center gap-1">
        <span className="ed-section-title">Terrains</span>
        <InfoTip>
          Pick a terrain and the brush, rectangle and bucket paint it: the editor chooses every tile from its neighbours, so edges and corners come out right. The eraser repairs the edges around what it clears while a terrain is picked. Click the terrain again, or pick tiles, to paint tiles. Terrains are set up per tileset in Database › Tilesets › Autotiles.
        </InfoTip>
        <IconButton className="ml-auto" title="Set up this tileset's autotiles (Database › Tilesets)" aria-label="Set up autotiles" onClick={setUp}>
          <Settings2 />
        </IconButton>
      </div>
      {sets.length === 0 && <span className="ed-hint">No autotiles in this tileset.</span>}
      {sets.map((set) => (
        <div key={set.id} className="flex flex-col gap-1" role="group" aria-label={set.name}>
          {sets.length > 1 && (
            <span className="text-ed-label text-muted-foreground" title={AUTOTILE_MODE_LABELS[set.mode]}>
              {set.name}
            </span>
          )}
          <div className="flex flex-wrap gap-1">
            {set.terrains.length === 0 && <span className="ed-hint">No terrains in {set.name}.</span>}
            {set.terrains.map((terrain) => {
              const picked = brush?.tilesetId === tileset.fileName && brush.setId === set.id && brush.terrain === terrain.id
              const swatch = terrainSwatchTile(set, terrain.id)
              return (
                <button
                  key={terrain.id}
                  type="button"
                  aria-pressed={picked}
                  title={`${terrain.name} (${set.name}, ${AUTOTILE_MODE_LABELS[set.mode].toLowerCase()})${picked ? ': click to paint tiles again' : ''}`}
                  className={cn(
                    'flex h-control items-center gap-1.5 rounded-md border px-1.5 text-ed-body',
                    picked ? 'border-primary bg-primary/20 text-foreground' : 'border-sidebar-border bg-muted/40 text-muted-foreground hover:text-foreground'
                  )}
                  onClick={() => onPick(picked ? null : { tilesetId: tileset.fileName, setId: set.id, terrain: terrain.id })}
                >
                  <TileSwatch tileset={tileset} x={swatch?.x} y={swatch?.y} size={18} />
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: terrain.color }} />
                  <span className="max-w-[110px] truncate">{terrain.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
