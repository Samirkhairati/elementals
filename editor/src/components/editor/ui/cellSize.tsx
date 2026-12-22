// Everything the editor shows about cell sizes (docs/tilesets.md "Cell size"), in one look: the switch of the top toolbar and
// the TileMap card, the boxes of a tileset's sizes (Database), the label on a TileMap's row, and the lines above the paint panels.

import { CELL_SIZES, type CellSize } from '../../../../../shared/cellKeys'
import { betterCellSize, type TileAtlas } from '../../../../../shared/tileset'
import { CELL_SIZE_TITLES, cellSizeLabel } from '@/lib/cellSizeLayers'
import { Badge, EdButton, FieldRow, InfoTip, Segmented } from './controls'
import { Checkbox } from './fields'

/** One of the sizes, as 32 | 16 | 8. */
export function CellSizePicker({ value, onChange, disabled, ...rest }: { value: CellSize; onChange: (size: CellSize) => void; disabled?: boolean; 'aria-label': string }) {
  return (
    <Segmented
      aria-label={rest['aria-label']}
      className={disabled ? 'pointer-events-none opacity-50' : undefined}
      value={String(value)}
      onChange={(v) => !disabled && onChange(Number(v) as CellSize)}
      options={CELL_SIZES.map((size) => ({ value: String(size), label: String(size), ariaLabel: cellSizeLabel(size), title: CELL_SIZE_TITLES[size] }))}
    />
  )
}

/** Any of the sizes, one at least (undefined = all of them). */
export function CellSizeChecks({ value, onChange }: { value: readonly CellSize[] | undefined; onChange: (sizes: CellSize[]) => void }) {
  const on = value ?? CELL_SIZES
  return (
    <FieldRow>
      {CELL_SIZES.map((size) => {
        const checked = on.includes(size)
        const last = checked && on.length === 1
        return (
          <Checkbox
            key={size}
            aria-label={`${cellSizeLabel(size)} cells`}
            label={size}
            checked={checked}
            disabled={last}
            title={last ? 'A tileset needs one size at least' : CELL_SIZE_TITLES[size]}
            onChange={(now) => onChange(CELL_SIZES.filter((s) => (s === size ? now : on.includes(s))))}
          />
        )
      })}
    </FieldRow>
  )
}

/** The label of a TileMap's row in the Scene panel. */
export function CellSizeBadge({ size }: { size: CellSize }) {
  return (
    <span className="contents" data-testid="cell-size-badge">
      <Badge title={`Painted on ${CELL_SIZE_TITLES[size]}. Change it in Properties › TileMap › Cell size`}>
        {size}
        <span className="ed-narrow-hide"> px</span>
      </Badge>
    </span>
  )
}

/** Said when the brush's tiles suit another cell size than the active TileMap's (they would draw bigger or smaller than their art). */
export function CellSizeHint({ tileset, cellSize, onUse }: { tileset: { atlas?: TileAtlas; cellSizes?: readonly CellSize[] }; cellSize: CellSize; onUse: (size: CellSize) => void }) {
  const better = betterCellSize(tileset, cellSize)
  if (!better) return null
  return (
    <div className="flex shrink-0 items-center gap-2 px-[var(--side-panel-pad)] pt-2 text-ed-label text-muted-foreground" data-testid="cell-size-hint">
      <span className="min-w-0 flex-1">{tileset.cellSizes ? `Tileset not enabled for ${cellSizeLabel(cellSize)} cells` : `${cellSizeLabel(better)} tiles drawn at ${cellSizeLabel(cellSize)}`}</span>
      <EdButton size="sm" title={`Paint them on ${cellSizeLabel(better)} cells, on a TileMap of their own`} onClick={() => onUse(better)}>
        Use {cellSizeLabel(better)} cells
      </EdButton>
    </div>
  )
}

/** Says how many tilesets (or patterns made with them) a paint panel leaves out, as they are not enabled for the cell size. */
export function LeftOutNote({ count, what, size }: { count: number; what: 'tileset' | 'pattern'; size: CellSize | null }) {
  if (size === null || count === 0) return null
  return (
    <div className="flex shrink-0 items-center gap-1 text-ed-label text-muted-foreground" data-testid="left-out-note">
      {count} {what}
      {count === 1 ? '' : 's'} not enabled for {cellSizeLabel(size)}
      <InfoTip label={`About ${what}s left out`}>
        Each tileset says which cell sizes it is for, and only those are listed while you paint on a TileMap of that size. Change it in Database › Tilesets › a tileset › Setup › Cell sizes.
      </InfoTip>
    </div>
  )
}
