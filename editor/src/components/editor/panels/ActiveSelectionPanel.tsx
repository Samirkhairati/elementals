import { Pin, PinOff } from 'lucide-react'
import { CopiedTile, TileSelection, TilesetData } from '@/types/editor'
import { TILE_SIZE } from '../../../../../shared/engine/constants'
import { IconButton } from '../ui/controls'
import { usePanZoom } from '@/hooks/usePanZoom'
import { TileSwatch } from '../ui/TileSwatch'
import { AUTOTILE_MODE_LABELS, terrainSwatchTile, type AutotileSet } from '../../../../../shared/autotile'

interface ActiveSelectionPanelProps {
  tileSelection: TileSelection | null
  tilesets: TilesetData[]
  /** Pinned: a right-drag on the map samples every selected layer and painting writes back to all of them. */
  pinned?: boolean
  onTogglePin?: () => void
  /** A picked autotile terrain: the paint tools paint it, so the panel shows it instead of the tiles. */
  terrain?: { set: AutotileSet; tilesetId: string; id: string } | null
}

const PIN_TIP =
  'Pin the selection: right-drag samples every selected layer (Ctrl/Cmd+click layers to pick several; image layers are skipped) and painting puts each layer\'s tiles back on its own layer.'
const UNPIN_TIP = 'Unpin: right-drag samples only the active layer again.'

const CELL = TILE_SIZE

/** One cell: the tile from its tileset, or the red collision marker. Layers overlap by being drawn in order. */
function SelectionCell({ tile, dx, dy, tilesets }: { tile: CopiedTile; dx: number; dy: number; tilesets: TilesetData[] }) {
  if (tile.tilesetId === '__collision__') {
    return (
      <div
        className="absolute border border-red-500/50 bg-red-500/20 overflow-hidden"
        style={{ left: dx * CELL, top: dy * CELL, width: CELL, height: CELL }}
      >
        <div className="absolute w-[50px] h-[2px] bg-red-500/50 origin-center left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-45" />
        <div className="absolute w-[50px] h-[2px] bg-red-500/50 origin-center left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-45" />
      </div>
    )
  }
  const tileset = tilesets.find((ts) => ts.fileName === tile.tilesetId)
  if (!tileset) return null
  return (
    <div
      className="absolute"
      style={{
        left: dx * CELL,
        top: dy * CELL,
        width: CELL,
        height: CELL,
        backgroundImage: `url(${tileset.dataUrl})`,
        backgroundPosition: `-${tile.x * CELL}px -${tile.y * CELL}px`,
        imageRendering: 'pixelated',
      }}
    />
  )
}

export function ActiveSelectionPanel({ tileSelection, tilesets, pinned = false, onTogglePin, terrain }: ActiveSelectionPanelProps) {
  const { isPanning, transform, onWheel, onMouseDown } = usePanZoom()
  const picked = terrain?.set.terrains.find((t) => t.id === terrain.id)

  const header = (
    <div className="flex h-row shrink-0 items-center gap-1 border-b border-border/60 px-2" data-testid="selection-header">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        {tileSelection?.layers && tileSelection.layers.length > 1 ? (
          tileSelection.layers.map((part) => (
            <span key={part.layerId} className="ed-badge" title={`Sampled from ${part.name}`} data-testid="selection-part">
              {part.name}
            </span>
          ))
        ) : (
          <span className="ed-hint truncate">{pinned ? 'Pinned: Ctrl/Cmd+click layers, then right-drag' : 'Right-drag on the map to select'}</span>
        )}
      </div>
      <IconButton
        title={pinned ? UNPIN_TIP : PIN_TIP}
        aria-label={pinned ? 'Unpin selection' : 'Pin selection'}
        aria-pressed={pinned}
        active={pinned}
        onClick={onTogglePin}
      >
        {pinned ? <Pin /> : <PinOff />}
      </IconButton>
    </div>
  )

  if (terrain && picked) {
    const swatch = terrainSwatchTile(terrain.set, picked.id)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-2" data-testid="selection-terrain">
        <TileSwatch tileset={tilesets.find((t) => t.fileName === terrain.tilesetId)} x={swatch?.x} y={swatch?.y} size={64} className="border shadow-sm" />
        <span className="flex items-center gap-1.5 text-ed-body text-foreground">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: picked.color }} />
          {picked.name}
        </span>
        <span className="ed-hint">{terrain.set.name} · {AUTOTILE_MODE_LABELS[terrain.set.mode]}</span>
      </div>
    )
  }

  if (!tileSelection) {
    return (
      <>
        {header}
        <div className="ed-empty">No tiles selected</div>
      </>
    )
  }

  // Layers overlap in the preview the way they do on the map: the bottom layer first, the top one last.
  const overlap = tileSelection.layers && tileSelection.layers.length > 1 ? tileSelection.layers.slice().reverse().map((part) => part.tiles) : [tileSelection.tiles]

  return (
    <>
      {header}
      <div
        className={`min-h-0 w-full flex-1 overflow-hidden flex items-center justify-center ${isPanning ? 'cursor-grabbing' : ''}`}
        onWheel={onWheel}
        onMouseDown={onMouseDown}
      >
        <div style={{ transform, transformOrigin: 'center' }}>
          <div
            className="relative border shadow-sm"
            data-testid="selection-preview"
            style={{
              width: tileSelection.width * CELL,
              height: tileSelection.height * CELL,
              backgroundImage: 'linear-gradient(45deg, #808080 25%, transparent 25%), linear-gradient(-45deg, #808080 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #808080 75%), linear-gradient(-45deg, transparent 75%, #808080 75%)',
              backgroundSize: '10px 10px',
              backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0px',
            }}
          >
            {overlap.map((tiles, layerIndex) =>
              tiles.map((t, i) =>
                t ? (
                  <SelectionCell
                    key={`${layerIndex}:${i}`}
                    tile={t}
                    dx={i % tileSelection.width}
                    dy={Math.floor(i / tileSelection.width)}
                    tilesets={tilesets}
                  />
                ) : null
              )
            )}
            <div className="absolute inset-0 pointer-events-none" style={{ backgroundImage: 'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)', backgroundSize: '32px 32px' }}></div>
          </div>
        </div>
      </div>
    </>
  )
}
