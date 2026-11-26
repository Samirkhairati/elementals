import { describe, expect, it } from 'vitest'
import { rememberViewSearch, viewSearch } from './viewMemory'

describe('viewMemory', () => {
  it('gives back the search a view was last shown with, and nothing for a view not seen yet', () => {
    expect(viewSearch('/plugins')).toEqual({})
    rememberViewSearch('/database', { table: 'graphics', id: 'a.png' })
    rememberViewSearch('/database', { table: 'tilesets' })
    expect(viewSearch('/database')).toEqual({ table: 'tilesets' })
  })
})
