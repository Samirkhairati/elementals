import { describe, expect, it } from 'vitest'
import { walk } from '../../../shared/sceneTree'
import { makeEntity, makeGroup, makeLayer } from '@/test/helpers'
import { typesInTree, visibleEntries } from './sceneTreeView'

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
