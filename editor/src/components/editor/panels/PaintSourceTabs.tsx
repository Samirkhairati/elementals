// The tabs of the TileMap panel (Godot's TileMap bottom panel: Tiles | Patterns | Terrains), on top of whichever paint panel
// the right sidebar shows. They say what the brush, line, rectangle and bucket paint on a TileMap.

import { Blend, Grid3X3, Stamp } from 'lucide-react'
import type { PaintSource } from '@/lib/autotiles'
import { isCellSize, type CellSize } from '../../../../../shared/cellKeys'
import { EdButton, Segmented } from '../ui/controls'

export function PaintSourceTabs({ value, onChange }: { value: PaintSource; onChange: (source: PaintSource) => void }) {
  return (
    <div className="shrink-0 px-[var(--side-panel-pad)] pt-3" data-testid="paint-source-tabs">
      <Segmented<PaintSource>
        aria-label="Paint with"
        className="w-full min-w-0 [&>button]:min-w-0 [&>button]:flex-1 [&>button]:justify-center"
        value={value}
        onChange={onChange}
        options={[
          { value: 'tiles', icon: <Grid3X3 className="h-3.5 w-3.5" />, label: <span className="min-w-0 truncate">Tiles</span>, ariaLabel: 'Tiles', title: 'Tiles: paint the tiles picked in a tileset' },
          { value: 'patterns', icon: <Stamp className="h-3.5 w-3.5" />, label: <span className="min-w-0 truncate">Patterns</span>, ariaLabel: 'Patterns', title: 'Patterns: paint a saved arrangement of tiles' },
          { value: 'terrains', icon: <Blend className="h-3.5 w-3.5" />, label: <span className="min-w-0 truncate">Terrains</span>, ariaLabel: 'Terrains', title: 'Terrains: paint a terrain; each tile is chosen from its neighbours' },
        ]}
      />
    </div>
  )
}

/** Said when the brush's tiles are not the size of the active TileMap's cells: they would draw bigger or smaller than their art. */
export function CellSizeHint({ tileSize, cellSize, onUse }: { tileSize: { w: number; h: number }; cellSize: CellSize; onUse: (size: CellSize) => void }) {
  const size = tileSize.w
  if (size !== tileSize.h || size === cellSize || !isCellSize(size)) return null
  return (
    <div className="flex shrink-0 items-center gap-2 px-2 pt-1 text-ed-label text-muted-foreground" data-testid="cell-size-hint">
      <span className="min-w-0 flex-1">
        {size} px tiles drawn at {cellSize} px
      </span>
      <EdButton size="sm" title={`Paint them on ${size} px cells, on a TileMap of their own`} onClick={() => onUse(size)}>
        Use {size} px cells
      </EdButton>
    </div>
  )
}
