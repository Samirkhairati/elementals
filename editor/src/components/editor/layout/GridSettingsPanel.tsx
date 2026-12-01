import { useRef, type RefObject } from 'react'
import { useDismiss } from '@/hooks/useDismiss'
import { RotateCcw } from 'lucide-react'
import { EdButton, InfoTip, NumberField } from '@/components/editor/ui/controls'
import { GRID_MAX, GRID_MIN, isDefaultGrid } from '@/lib/grid'
import { useGridStore } from '@/store/gridStore'

/**
 * The picture grid's size and offset, opened by the arrow beside the grid snapping button (or a right-click on it). Pictures snap to these lines
 * (an edge of the picture lands on one); the grid drawn in accent colour is this one whenever it is not the 32 px tile grid.
 */
export function GridSettingsPanel({ at, onClose, trigger }: { at: { left: number; top: number }; onClose: () => void; /** The button that opens and closes it (a press on it is not outside). */ trigger?: RefObject<Element | null> }) {
  const grid = useGridStore((s) => s.grid)
  const { setGrid, resetGrid } = useGridStore.getState()
  const box = useRef<HTMLDivElement>(null)

  useDismiss(true, trigger ? [box, trigger] : [box], onClose)

  return (
    <div
      ref={box}
      role="dialog"
      aria-label="Picture grid settings"
      className="fixed z-50 w-64 rounded-md border bg-popover p-3 text-popover-foreground shadow-lg"
      style={{ left: at.left, top: at.top }}
    >
      <div className="mb-2 flex items-center gap-1.5">
        <span className="ed-section-title flex-1">Picture grid</span>
        <InfoTip>
          Pictures snap by an edge or corner: whichever edge is nearest to a grid line moves onto it. Size is the distance
          between lines; offset moves all the lines. Changing these does not move anything that is already placed, and
          entities keep snapping to the 32 px tiles.
        </InfoTip>
        <EdButton size="sm" aria-label="Reset the picture grid" title="Back to 32 px, no offset" disabled={isDefaultGrid(grid)} onClick={resetGrid}>
          <RotateCcw />
        </EdButton>
      </div>
      {/* A small table: one row per setting, X and Y side by side. */}
      <div className="grid grid-cols-[auto_1fr_1fr] items-center gap-x-2 gap-y-1.5">
        <span />
        <span className="ed-label text-center">X</span>
        <span className="ed-label text-center">Y</span>
        <span className="ed-label">Size</span>
        <NumberField aria-label="Grid size X" value={grid.sizeX} min={GRID_MIN} max={GRID_MAX} unit="px" onCommit={(v) => setGrid({ sizeX: v })} />
        <NumberField aria-label="Grid size Y" value={grid.sizeY} min={GRID_MIN} max={GRID_MAX} unit="px" onCommit={(v) => setGrid({ sizeY: v })} />
        <span className="ed-label">Offset</span>
        <NumberField aria-label="Grid offset X" value={grid.offsetX} min={0} max={GRID_MAX} unit="px" onCommit={(v) => setGrid({ offsetX: v })} />
        <NumberField aria-label="Grid offset Y" value={grid.offsetY} min={0} max={GRID_MAX} unit="px" onCommit={(v) => setGrid({ offsetY: v })} />
      </div>
    </div>
  )
}
