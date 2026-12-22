// The size of a TileMap's cells (docs/tilesets.md "Cell size"), as 32 / 16 / 8: the top toolbar's switch and the TileMap card's field.

import { CELL_SIZES, type CellSize } from '../../../../../shared/cellKeys'
import { Segmented } from './controls'

const TITLES: Record<CellSize, string> = {
  32: '32 px cells: one per map tile',
  16: '16 px cells: four to a map tile (half the grid)',
  8: '8 px cells: sixteen to a map tile (a quarter of the grid)',
}

export function CellSizePicker({ value, onChange, disabled, title, ...rest }: { value: CellSize; onChange: (size: CellSize) => void; disabled?: boolean; /** Ends each button's tooltip. */ title?: string; 'aria-label': string }) {
  return (
    <Segmented
      aria-label={rest['aria-label']}
      className={disabled ? 'pointer-events-none opacity-50' : undefined}
      value={String(value)}
      onChange={(v) => !disabled && onChange(Number(v) as CellSize)}
      options={CELL_SIZES.map((size) => ({ value: String(size), label: String(size), ariaLabel: `${size} px`, title: `${TITLES[size]}${title ? `. ${title}` : ''}` }))}
    />
  )
}
