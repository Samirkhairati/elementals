import { describe, expect, it } from 'vitest'
import { sceneEntryOf, type SceneFile } from '../../../shared/scenes'
import type { PlacedMap } from '../../../shared/mapGroups'
import { connectionBars, freeSpot, groupBounds, groupParts, groupsView, isolatedIds, levelsOf, mapsInRect, movedBy, overlappingIds, placedOf, snapMove, snapSelection, withLevelGroup } from './mapGroupLayout'

const level = (name: string, width: number, height: number, group?: { id: string; x: number; y: number }): SceneFile => ({
  schemaVersion: 12,
  kind: 'node',
  root: { id: name, type: 'group', name, children: [] },
  level: { width, height, ...(group ? { group } : {}) },
})

const entries = [
  sceneEntryOf('maps/town', level('Town', 20, 15, { id: 'world', x: 0, y: 0 })),
  sceneEntryOf('maps/route', level('Route', 10, 30, { id: 'world', x: 20, y: 5 })),
  sceneEntryOf('maps/cave', level('Cave', 8, 8, { id: 'lost', x: 0, y: 0 })),
  sceneEntryOf('maps/house', level('House', 6, 6)),
  sceneEntryOf('props/tree', { schemaVersion: 12, kind: 'node', root: { id: 't', type: 'group', name: 'Tree', children: [] } }),
]

describe('map group layout', () => {
  it('lists the levels, the placed ones and the groups (known first, then the ones only a level names)', () => {
    const levels = levelsOf(entries)
    expect(levels.map((l) => l.id)).toEqual(['maps/cave', 'maps/house', 'maps/route', 'maps/town'])
    expect(placedOf(levels).map((m) => m.map)).toEqual(['maps/cave', 'maps/route', 'maps/town'])
    const groups = groupsView([{ id: 'world', name: 'World' }, { id: 'empty', name: 'Empty' }], levels)
    expect(groups.map((g) => [g.id, g.name, g.known, g.maps.map((m) => m.name)])).toEqual([
      ['world', 'World', true, ['Route', 'Town']],
      ['empty', 'Empty', true, []],
      ['lost', 'lost', false, ['Cave']],
    ])
  })

  it('sets and takes away a level\'s group', () => {
    const file = level('A', 4, 4)
    const grouped = withLevelGroup(file, { id: 'g', x: 3, y: -2 })
    expect(grouped.level).toEqual({ width: 4, height: 4, group: { id: 'g', x: 3, y: -2 } })
    expect(withLevelGroup(grouped, undefined).level).toEqual({ width: 4, height: 4 })
  })

  it('puts a new map right of the group, and snaps a dragged one onto its neighbours\' edges', () => {
    const placed = placedOf(levelsOf(entries))
    expect(freeSpot(placed, 'world')).toEqual({ x: 30, y: 0 })
    expect(freeSpot(placed, 'none')).toEqual({ x: 0, y: 0 })
    const house: PlacedMap = { map: 'maps/house', group: 'world', x: 0, y: 0, width: 6, height: 6 }
    // one tile short of the town's bottom edge, and one tile left of its left edge: both snap
    expect(snapMove(house, 3, 14, placed)).toEqual({ x: 3, y: 15 })
    expect(snapMove(house, -5, 3, placed)).toEqual({ x: -6, y: 3 })
    // far from everything: stays
    expect(snapMove(house, 40, 40, placed)).toEqual({ x: 40, y: 40 })
  })

  it('draws a bar where two maps connect, and finds overlaps and the bounds', () => {
    const placed = placedOf(levelsOf(entries))
    expect(connectionBars(placed, 'world')).toEqual([{ a: 'maps/town', b: 'maps/route', vertical: true, x: 20, y: 5, length: 10 }])
    expect(overlappingIds(placed, 'world').size).toBe(0)
    expect([...overlappingIds([...placed, { map: 'x', group: 'world', x: 19, y: 0, width: 2, height: 2 }], 'world')].sort()).toEqual(['maps/town', 'x'])
    expect(groupBounds(placed, 'world')).toEqual({ x: 0, y: 0, width: 30, height: 35 })
    expect(groupBounds(placed, 'none')).toBeNull()
  })

  it('picks the maps a box touches, moves several at once and snaps their box onto a neighbour', () => {
    const placed = placedOf(levelsOf(entries))
    expect(mapsInRect(placed, 'world', { x: 18, y: 10, width: 4, height: 2 }).sort()).toEqual(['maps/route', 'maps/town'])
    expect(mapsInRect(placed, 'world', { x: 40, y: 0, width: 4, height: 4 })).toEqual([])
    const moved = movedBy(placed, new Set(['maps/route']), 2, -1)
    expect(moved.find((m) => m.map === 'maps/route')).toMatchObject({ x: 22, y: 4 })
    expect(moved.find((m) => m.map === 'maps/town')).toMatchObject({ x: 0, y: 0 })
    // the route dragged one tile too far right snaps back onto the town's edge
    expect(snapSelection(placed, new Set(['maps/route']), 1, 0)).toEqual({ dx: 0, dy: 0 })
    expect(snapSelection(placed, new Set(['maps/route']), 5, 0)).toEqual({ dx: 5, dy: 0 })
  })

  it('finds the maps that connect to nothing and how many parts a group falls into', () => {
    const placed = placedOf(levelsOf(entries))
    expect(isolatedIds(placed, 'world').size).toBe(0)
    expect(groupParts(placed, 'world')).toBe(1)
    const apart: PlacedMap[] = [...placed, { map: 'maps/far', group: 'world', x: 50, y: 50, width: 4, height: 4 }]
    expect([...isolatedIds(apart, 'world')]).toEqual(['maps/far'])
    expect(groupParts(apart, 'world')).toBe(2)
    // a group of one map is not "alone"
    expect(isolatedIds(placed, 'lost').size).toBe(0)
  })
})
