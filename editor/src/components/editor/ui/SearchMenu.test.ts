import { describe, expect, it } from 'vitest'
import { searchItems } from './SearchMenu'

const items = [
  { id: 'a', label: 'God rays', group: 'samples', description: 'Shafts of light' },
  { id: 'b', label: 'Rain', group: 'samples' },
  { id: 'c', label: 'Light rain', group: 'forest' },
]

describe('searchItems', () => {
  it('finds by name, group and description, every word', () => {
    expect(searchItems(items, 'light shafts').map((i) => i.id)).toEqual(['a'])
    expect(searchItems(items, 'forest rain').map((i) => i.id)).toEqual(['c'])
  })
  it('names that start with the query come first', () => {
    expect(searchItems(items, 'rain').map((i) => i.id)).toEqual(['b', 'c'])
    expect(searchItems(items, 'light').map((i) => i.id)).toEqual(['c', 'a'])
  })
})
