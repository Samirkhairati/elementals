import { describe, expect, it } from 'vitest'
import { entityLabel, tileText } from './eventEnv'

describe('entity names in the pickers', () => {
  it('a tile is (col, row) of the anchor', () => {
    expect(tileText(12 * 32 + 16, 6 * 32)).toBe('(12, 5)')
  })

  it('a name shared with another node gets its tile; a unique one stays plain; no name = the id', () => {
    const all = [
      { id: 'a', name: 'Sign', at: '(1, 2)' },
      { id: 'b', name: 'Sign', at: '(4, 2)' },
      { id: 'c', name: 'Chest', at: '(0, 0)' },
      { id: 'd', name: '' },
    ]
    expect(all.map((e) => entityLabel(e, all))).toEqual(['Sign (1, 2)', 'Sign (4, 2)', 'Chest', 'd'])
  })
})
