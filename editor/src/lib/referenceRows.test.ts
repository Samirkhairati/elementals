import { describe, expect, it } from 'vitest'
import type { Reference, RefSource, RefWhere } from '../../../shared/engine/references'
import { referenceRows, referenceSummary, searchReferenceRows, textUseRows } from './referenceRows'

const ref = (source: RefSource, where: RefWhere, label: string): Reference => ({ target: { table: 'tileset', id: 'a.png' }, source, where, label })
const inMap = (mapName: string, rest: Partial<Extract<RefSource, { table: 'map' }>>, label: string, where: RefWhere = 'tileset-layer') =>
  ref({ table: 'map', mapFile: mapName.toLowerCase(), mapName, entityId: '', entityName: '', ...rest }, where, `${mapName} › ${label}`)

const refs = [
  inMap('House (scene)', { layer: 'walls' }, 'layer walls'),
  inMap('Town', { layer: 'ground' }, 'layer ground'),
  inMap('Town', { layer: 'trees', entityId: 'i1', entityName: 'image in trees' }, 'layer trees › image', 'image-layer'),
  inMap('Town', { layer: 'trees', entityId: 'i2', entityName: 'image in trees' }, 'layer trees › image', 'image-layer'),
  inMap('Town', { entityId: 'e1', entityName: 'Old man' }, 'Old man › Talk › Change Sprite node', 'node'),
  ref({ table: 'character', id: 'hero', sheet: 'walk' }, 'sheet', 'Hero › sheet walk'),
  ref({ table: 'prefab', id: 'npc' }, 'sprite', 'Prefab npc › Sprite'),
]

describe('referenceRows', () => {
  it('groups by map, maps before scenes, and counts the same place once', () => {
    const { groups, others } = referenceRows(refs)
    expect(groups.map((g) => [g.name, g.kind])).toEqual([['Town', 'map'], ['House', 'scene']])
    expect(groups[0].rows.map((r) => [r.name, r.detail, r.kind, r.count])).toEqual([
      ['ground', '', 'tiles', 1],
      ['trees', '', 'pictures', 2],
      ['Old man', 'Talk › Change Sprite node', 'entity', 1],
    ])
    expect(others.map((r) => [r.name, r.detail, r.kind, r.id])).toEqual([['Hero', 'sheet walk', 'sprite', 'hero'], ['npc', 'Sprite', 'builtin', undefined]])
  })

  it('says what there is in one line', () => {
    expect(referenceSummary(referenceRows(refs))).toBe('1 map, 1 scene, 1 sprite, 1 built-in scene')
  })

  it('knows the common events and the game settings a sound is used in', () => {
    const rows = referenceRows([
      ref({ table: 'prefab', id: 'common:e1' }, 'node', 'Common event Heal'),
      ref({ table: 'prefab', id: 'settings' }, 'node', 'Game Settings › Audio › Menu sound'),
    ])
    expect(rows.others.map((r) => [r.name, r.detail, r.kind])).toEqual([['Common event Heal', '', 'commonEvent'], ['Game Settings', 'Audio › Menu sound', 'settings']])
    expect(referenceSummary(rows)).toBe('1 common event, the game settings')
  })

  it('groups where a dialogue or a speaker is used the same way', () => {
    const rows = textUseRows(
      [
        { label: 'shop/Hello', dialogue: 'd1' },
        { label: 'Inn › Cook', scene: 'rooms/Inn' },
        { label: 'Town › Old man', scene: 'maps/Town' },
        { label: 'Town › Bell', scene: 'maps/Town' },
        { label: 'Common event Heal' },
      ],
      (id) => id.startsWith('maps/'),
    )
    expect(rows.groups.map((g) => [g.name, g.kind, g.rows.map((r) => r.name)])).toEqual([['Town', 'map', ['Old man', 'Bell']], ['Inn', 'scene', ['Cook']]])
    expect(rows.others.map((r) => [r.name, r.kind, r.id])).toEqual([['Common event Heal', 'commonEvent', 'Common event Heal'], ['shop/Hello', 'dialogue', 'd1']])
    expect(referenceSummary(rows)).toBe('1 map, 1 scene, 1 dialogue, 1 common event')
  })

  it('a search keeps the whole map it names, else the rows that match', () => {
    const rows = referenceRows(refs)
    expect(searchReferenceRows(rows, 'town').groups[0].rows).toHaveLength(3)
    const old = searchReferenceRows(rows, 'old man')
    expect(old.groups.map((g) => g.rows.map((r) => r.name))).toEqual([['Old man']])
    expect(old.others).toEqual([])
  })
})
