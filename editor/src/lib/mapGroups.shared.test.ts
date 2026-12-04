// shared/mapGroups.ts: map groups, where maps of a group touch, and the game's group file.
import { describe, expect, it } from 'vitest'
import {
  cleanGroupRef,
  connectedViewBox,
  mapsNear,
  reachableMaps,
  connectionAt,
  connectionsOf,
  gameMapGroups,
  newMapGroupId,
  normalizeMapGroups,
  overlappingMaps,
  readGameMapGroups,
  type PlacedMap,
} from '../../../shared/mapGroups'

const town: PlacedMap = { map: 'town', group: 'world', x: 0, y: 0, width: 20, height: 15 }
// east of the town, shifted 5 rows down: shares rows 5..14 of the town's right edge
const route: PlacedMap = { map: 'route', group: 'world', x: 20, y: 5, width: 10, height: 30 }
// north of the town, over columns 4..9
const lake: PlacedMap = { map: 'lake', group: 'world', x: 4, y: -6, width: 6, height: 6 }
// touches the town's corner only
const corner: PlacedMap = { map: 'corner', group: 'world', x: 20, y: -3, width: 3, height: 3 }
// another group, right beside the town
const cave: PlacedMap = { map: 'cave', group: 'caves', x: -10, y: 0, width: 10, height: 10 }
const all = [town, route, lake, corner, cave]

describe('map groups', () => {
  it('cleans a map\'s group and the groups file', () => {
    expect(cleanGroupRef({ id: 'world', x: 3, y: -2 })).toEqual({ id: 'world', x: 3, y: -2 })
    expect(cleanGroupRef({ id: 'world', x: 1.5 })).toEqual({ id: 'world', x: 0, y: 0 })
    expect(cleanGroupRef({ id: 'Bad Id' })).toBeUndefined()
    expect(cleanGroupRef(null)).toBeUndefined()
    expect(normalizeMapGroups({ groups: [{ id: 'a', name: ' A ' }, { id: 'a', name: 'again' }, { id: 'b' }, { id: '!' }] })).toEqual({
      version: 1,
      groups: [{ id: 'a', name: 'A' }, { id: 'b', name: 'b' }],
    })
    expect(newMapGroupId('Ice Cave', ['ice-cave'])).toBe('ice-cave-2')
    expect(newMapGroupId('!!!', [])).toBe('group')
  })

  it('connects maps of a group along the edges they share, not at a corner or across groups', () => {
    expect(connectionsOf(all, 'town')).toEqual([
      { from: 'town', to: 'route', side: 'right', start: 5, end: 15, dx: 20, dy: 5 },
      { from: 'town', to: 'lake', side: 'up', start: 4, end: 10, dx: 4, dy: -6 },
    ])
    // seen from the route: its left edge, its rows 0..9
    expect(connectionsOf(all, 'route')).toEqual([{ from: 'route', to: 'town', side: 'left', start: 0, end: 10, dx: -20, dy: -5 }])
    expect(connectionsOf(all, 'cave')).toEqual([])
  })

  it('finds the connection a tile past the edge leads into', () => {
    const c = connectionsOf(all, 'town')
    expect(connectionAt(c, 20, 7, 20, 15)?.to).toBe('route')
    expect(connectionAt(c, 20, 2, 20, 15)).toBeNull()
    expect(connectionAt(c, 5, -1, 20, 15)?.to).toBe('lake')
    expect(connectionAt(c, 12, -1, 20, 15)).toBeNull()
    expect(connectionAt(c, 5, 3, 20, 15)).toBeNull()
  })

  it('finds the maps reachable through connections, and the one camera box of them', () => {
    expect(reachableMaps(all, 'route').map((m) => m.map)).toEqual(['route', 'town', 'lake'])
    expect(reachableMaps(all, 'corner').map((m) => m.map)).toEqual(['corner'])
    const box = { x: 0, y: -6 * 32, width: 30 * 32, height: (35 + 6) * 32 }
    expect(connectedViewBox(reachableMaps(all, 'town'), town, 32)).toEqual(box)
    // the same box from the lake, which does not touch the route
    const fromLake = connectedViewBox(reachableMaps(all, 'lake'), lake, 32)
    expect({ ...fromLake, x: fromLake.x + 4 * 32, y: fromLake.y - 6 * 32 }).toEqual(box)
  })

  it('finds the maps near enough to be on screen with one', () => {
    const reach = reachableMaps(all, 'lake')
    expect(mapsNear(reach, lake, { x: 0, y: 0 }).map((m) => m.map)).toEqual(['town'])
    expect(mapsNear(reach, lake, { x: 10, y: 5 }).map((m) => m.map)).toEqual(['town', 'route'])
  })

  it('reports overlapping maps of a group', () => {
    expect(overlappingMaps(all)).toEqual([])
    expect(overlappingMaps([town, { ...route, x: 19 }])).toEqual([['town', 'route']])
    expect(overlappingMaps([town, { ...cave, x: 0 }])).toEqual([])
  })

  it('writes and reads the game file', () => {
    const file = gameMapGroups(all, [{ id: 'world', name: 'World' }])
    expect(file.groups.map((g) => [g.id, g.name, g.maps.map((m) => m.id)])).toEqual([
      ['caves', 'caves', ['cave']],
      ['world', 'World', ['corner', 'lake', 'route', 'town']],
    ])
    const back = readGameMapGroups(JSON.parse(JSON.stringify(file)))
    expect(back.maps).toHaveLength(5)
    expect(back.maps.find((m) => m.map === 'route')).toEqual(route)
    expect(readGameMapGroups({ groups: [{ id: 'x', maps: [{ id: 'a', x: 0, y: 0, width: 0, height: 3 }] }] }).maps).toEqual([])
  })
})
