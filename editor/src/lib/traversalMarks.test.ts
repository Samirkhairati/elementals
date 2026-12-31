import { describe, expect, it } from 'vitest'
import { traversalBox } from '../../../shared/engine/traversal'
import type { SceneNode } from '../../../shared/sceneTree'
import { sceneIndex } from './sceneIndex'
import { groundBlocks } from './solidCells'
import { badgeAt, edgeLine, landings, nextEdge } from './traversalMarks'

describe('the marks of climbable walls and bridges', () => {
  // two tiles wide, three high, its foot on the anchor of the tile (2, 5)
  const box = traversalBox({ width: 64, height: 96, offsetX: 16, offsetY: 0 }, { x: 80, y: 192 })

  it('a wall is got off on the tiles past each way it is climbed', () => {
    expect(landings(box, { way: 'up' })).toEqual([{ x: 80, y: 96 }, { x: 112, y: 96 }])
    expect(landings(box, { way: 'down' })).toEqual([{ x: 80, y: 224 }, { x: 112, y: 224 }])
    expect(landings(box, { way: 'both' })).toHaveLength(4)
  })

  it("an edge's badge is outside the middle of its edge, as far on screen at any zoom", () => {
    expect(edgeLine(box, 'top')).toEqual([64, 96, 128, 96])
    expect(badgeAt(box, 'top', 1)).toEqual({ x: 96, y: 64 })
    expect(badgeAt(box, 'right', 2)).toEqual({ x: 138, y: 144 })
  })

  it('a click goes through what an edge can be', () => {
    expect([nextEdge('end'), nextEdge('rail'), nextEdge('drop')]).toEqual(['rail', 'drop', 'end'])
  })
})

describe('groundBlocks', () => {
  const body = (id: string) => ({ id, type: 'collision', name: id, children: [], data: { 5: { tilesetId: '__collision__', x: 0, y: 0 } } })
  const map = { width: 4, height: 4 }

  it('a painted StaticBody blocks at its tile, and so does the edge of the map', () => {
    const index = sceneIndex([body('walls')] as unknown as SceneNode[])
    expect(groundBlocks(index, map, 48, 64)).toBe(true) // the tile (1, 1)
    expect(groundBlocks(index, map, 80, 64)).toBe(false)
    expect(groundBlocks(index, map, 48, 0)).toBe(true)
    expect(groundBlocks(index, map, 200, 64)).toBe(true)
  })

  it('what is inside a bridge does not block on the ground', () => {
    const bridge = { id: 'b', type: 'entity', name: 'Bridge', x: 48, y: 64, components: { Transform: { x: 48, y: 64 }, Bridge: {} }, children: [body('rocks')] }
    expect(groundBlocks(sceneIndex([bridge] as unknown as SceneNode[]), map, 48, 64)).toBe(false)
  })
})
