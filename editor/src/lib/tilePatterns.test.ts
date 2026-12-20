import { describe, expect, it } from 'vitest'
import type { TileSelection } from '@/types/editor'
import { newPatternId, patternTileCount, patternToSelection, selectionToPattern } from './tilePatterns'

const t = (x: number, y = 0, alt?: number) => ({ tilesetId: 'garden.png', x, y, ...(alt ? { alt } : {}) })

describe('tile patterns', () => {
  it('saves the brush cut to its tiles, keeps alternatives and leaves collision markers out', () => {
    const sel: TileSelection = { width: 3, height: 3, tiles: [null, null, null, null, t(1), t(2, 0, 3), null, { tilesetId: '__collision__', x: 0, y: 0 }, t(4)] }
    const p = selectionToPattern(sel, 'p1', 'Fence')!
    expect(p).toEqual({ id: 'p1', name: 'Fence', size: { w: 2, h: 2 }, cells: { '0,0': t(1), '1,0': t(2, 0, 3), '1,1': t(4) } })
    expect(patternTileCount(p)).toBe(3)
    expect(selectionToPattern({ width: 1, height: 1, tiles: [null] }, 'p', 'x')).toBeNull()
  })

  it('paints back as a sparse brush with holes where it has no tile', () => {
    const sel = patternToSelection({ id: 'p1', name: 'Fence', size: { w: 2, h: 2 }, cells: { '0,0': t(1), '1,1': t(4, 0, 2) } })
    expect(sel).toEqual({ width: 2, height: 2, tiles: [t(1), null, null, t(4, 0, 2)], sparse: true })
  })

  it('makes free ids', () => {
    expect(newPatternId([])).toBe('pattern-1')
    expect(newPatternId([{ id: 'pattern-2', name: '', size: { w: 1, h: 1 }, cells: {} }])).toBe('pattern-3')
  })
})
