import { describe, expect, it } from 'vitest'
import { walk } from '../../../shared/sceneTree'
import { makeEntity, makeGroup, makeLayer } from '@/test/helpers'
import { searchedEntries, typesInTree, visibleEntries } from './sceneTreeView'

describe('visibleEntries', () => {
  const nodes = [makeLayer('a'), makeGroup('g', [makeEntity('e', { components: { Transform: { x: 0, y: 0 }, Sprite: { asset: 'characters/elder' } } })]), makeLayer('b')]

  it('keeps everything when nothing is hidden (the same array)', () => {
    const all = walk(nodes)
    expect(visibleEntries(all, [])).toBe(all)
  })

  it('leaves out a hidden type and what it holds, and renumbers the siblings that stay', () => {
    const shown = visibleEntries(walk(nodes), ['group'])
    expect(shown.map((e) => e.node.id)).toEqual(['a', 'b'])
    // b was index 2 and is now the second of two siblings; a stays first.
    expect(shown.map((e) => e.index)).toEqual([0, 1])
    expect(visibleEntries(walk(nodes), ['animatedSprite']).some((e) => e.node.type === 'animatedSprite')).toBe(false)
  })

  it('lists the types a tree holds', () => {
    expect(typesInTree(walk(nodes))).toEqual(expect.arrayContaining(['tile', 'group', 'entity', 'animatedSprite']))
  })
})

describe('searchedEntries', () => {
  const nodes = [makeLayer('a', { name: 'Ground' }), makeGroup('g', [makeEntity('e', { name: 'Old Elder', components: { Transform: { x: 0, y: 0 }, Event: { states: [] } } }), makeLayer('r', { name: 'Roofs' })], { name: 'Town' })]
  const found = (query: string) => searchedEntries(walk(nodes), query).map((e) => e.node.id)

  it('keeps what matches by name, in any order of words, with what it sits in', () => {
    expect(found('elder old')).toEqual(['g', 'e'])
    expect(found('ground')).toEqual(['a'])
    expect(found('nothing')).toEqual([])
  })

  it('finds nodes by their type and their components too', () => {
    expect(found('tilemap')).toEqual(['a', 'g', 'r'])
    expect(found('event')).toEqual(['g', 'e'])
  })

  it('renumbers the siblings that stay', () => {
    expect(searchedEntries(walk(nodes), 'roofs').map((e) => e.index)).toEqual([0, 0])
  })
})
