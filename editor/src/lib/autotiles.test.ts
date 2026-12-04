import { describe, expect, it } from 'vitest'
import { brushSet, offersPath, withAutotiles } from './autotiles'

const raw = [{ id: 'm', name: 'Meadow', mode: 'sides', terrains: [{ id: 'road', name: 'Road', color: '#fff' }], tiles: [] }]

describe('autotiles in the editor', () => {
  it('reads and cleans the sets of listed tilesets; a tileset with none has no autotiles key', () => {
    const [withSets, without] = withAutotiles([
      { fileName: 'a.png', autotiles: [...raw, 'junk'] },
      { fileName: 'b.png', autotiles: 'not a list' },
    ])
    expect(withSets.autotiles).toHaveLength(1)
    expect(withSets.autotiles?.[0].mode).toBe('sides')
    expect('autotiles' in without).toBe(false)
  })

  it('finds the set a brush paints with only while its tileset, set and terrain exist', () => {
    const tilesets = withAutotiles([{ fileName: 'a.png', autotiles: raw }])
    expect(brushSet(tilesets, { tilesetId: 'a.png', setId: 'm', terrain: 'road' })?.name).toBe('Meadow')
    expect(brushSet(tilesets, { tilesetId: 'a.png', setId: 'm', terrain: 'gone' })).toBeNull()
    expect(brushSet(tilesets, { tilesetId: 'b.png', setId: 'm', terrain: 'road' })).toBeNull()
    expect(brushSet(tilesets, null)).toBeNull()
    expect(offersPath(brushSet(tilesets, { tilesetId: 'a.png', setId: 'm', terrain: 'road' }))).toBe(true)
    expect(offersPath(null)).toBe(false)
  })
})
