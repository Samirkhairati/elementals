import { describe, expect, it } from 'vitest'
import { keptWidths, sideColumns } from './dockResize'

const col = (left: number, right: number) => ({ left, right })

describe('sideColumns', () => {
  it('finds one column on each side, whatever is stacked in it or under the canvas', () => {
    expect(sideColumns(col(300, 900), [col(0, 300), col(0, 300), col(300, 900), col(900, 1200), col(900, 1200)])).toEqual({ left: 0, right: 3 })
  })

  it('knows a dock with a column on one side only', () => {
    expect(sideColumns(col(0, 900), [col(0, 900), col(900, 1200)])).toEqual({ left: null, right: 1 })
  })

  it('leaves other arrangements to Dockview', () => {
    expect(sideColumns(col(0, 600), [col(0, 600), col(600, 900), col(900, 1200)])).toBeNull()
    expect(sideColumns(col(0, 1200), [col(0, 1200)])).toBeNull()
    expect(sideColumns(col(0, 0), [col(0, 300)])).toBeNull()
  })

  it('skips hidden groups', () => {
    expect(sideColumns(col(300, 900), [col(0, 0), col(0, 300)])).toEqual({ left: 1, right: null })
  })
})

describe('keptWidths', () => {
  it('keeps the widths while there is room', () => {
    expect(keptWidths([300, 320], 1200, 0.4)).toEqual([300, 320])
  })

  it('shrinks both in a small window and gives them back in a big one', () => {
    const [l, r] = keptWidths([300, 300], 500, 0.4)
    expect(l + r).toBe(300)
    expect(keptWidths([300, 300], 600, 0.6)).toEqual([180, 180])
    expect(keptWidths([300, 300], 1600, 0.6)).toEqual([300, 300])
  })

  it('does not squeeze columns the author made wide', () => {
    expect(keptWidths([700, 700], 1600, 0.875)).toEqual([700, 700])
  })
})
