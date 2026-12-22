// The tabs of the TileMap panel (Godot's TileMap bottom panel: Tiles | Patterns | Terrains), on top of whichever paint panel
// the right sidebar shows. They say what the brush, line, rectangle and bucket paint on a TileMap.

import { Blend, Grid3X3, Stamp } from 'lucide-react'
import type { PaintSource } from '@/lib/autotiles'
import { Segmented } from '../ui/controls'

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
