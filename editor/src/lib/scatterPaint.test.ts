import { describe, expect, it } from 'vitest'
import { fillScatterArea, paintScatterArea, withFinerCells } from './scatterPaint'
import { scatterAreaOf } from '../../../shared/scatter/node'
import { inArea, tileInArea } from '../../../shared/scatter/place'
import { MAP_CELL_ANCHOR } from '../../../shared/sceneCells'
import type { ScatterNode } from '../../../shared/sceneTree'

const map = { width: 8, height: 8 }
const empty = (extra: Partial<ScatterNode> = {}) => ({ id: 's', type: 'scatter', name: 'S', recipe: {}, children: [], cellAnchor: { ...MAP_CELL_ANCHOR }, data: {}, ...extra }) as unknown as ScatterNode
const count = (n: ScatterNode) => Object.keys(n.data ?? {}).length
const covers = (n: ScatterNode, x: number, y: number) => inArea(scatterAreaOf(n, map.width), x, y)

describe('painting the area of a Scatter node', () => {
  it('a 32 px brush on a fresh node keeps one cell per tile', () => {
    const n = paintScatterArea(empty(), map, 32, true, [{ x: 1, y: 2 }])
    expect(n.cellSize).toBeUndefined()
    expect(Object.keys(n.data!)).toEqual(['1,2'])
  })

  it('a finer brush splits the cells there are and keeps what they cover', () => {
    const coarse = paintScatterArea(empty(), map, 32, true, [{ x: 1, y: 2 }])
    const n = paintScatterArea(coarse, map, 8, true, [{ x: 8, y: 8 }])
    expect(n.cellSize).toBe(8)
    expect(count(n)).toBe(17)
    expect(covers(n, 33, 65)).toBe(true)
    expect(covers(n, 63, 95)).toBe(true)
    expect(covers(n, 66, 66)).toBe(true)
    expect(covers(n, 73, 66)).toBe(false)
  })

  it('a coarse brush on fine cells covers and clears whole tiles', () => {
    const fine = paintScatterArea(empty(), map, 8, true, [{ x: 0, y: 0 }])
    const n = paintScatterArea(fine, map, 32, true, [{ x: 0, y: 0 }])
    expect(count(n)).toBe(16)
    expect(count(paintScatterArea(n, map, 32, false, [{ x: 0, y: 0 }]))).toBe(0)
    expect(count(paintScatterArea(n, map, 16, false, [{ x: 0, y: 0 }]))).toBe(12)
  })

  it('a stroke that changes nothing gives the same node, without splitting it', () => {
    const coarse = paintScatterArea(empty(), map, 32, true, [{ x: 1, y: 1 }])
    expect(paintScatterArea(coarse, map, 8, true, [{ x: 4, y: 4 }])).toBe(coarse)
    expect(paintScatterArea(coarse, map, 8, false, [{ x: 0, y: 0 }])).toBe(coarse)
    expect(withFinerCells(coarse, 32, 8)).toBe(coarse)
  })

  it('map cells stay on the map', () => {
    const n = paintScatterArea(empty({ cellAnchor: undefined }), map, 16, true, [{ x: -1, y: 0 }, { x: 15, y: 15 }, { x: 16, y: 0 }])
    expect(Object.keys(n.data!)).toEqual([String(15 * 16 + 15)])
  })

  it('the bucket fills the empty part around the click only', () => {
    const wall = Array.from({ length: 8 }, (_, y) => ({ x: 3, y }))
    const n = fillScatterArea(paintScatterArea(empty(), map, 32, true, wall), map, 32, { x: 0, y: 0 })
    expect(covers(n, 1, 1)).toBe(true)
    expect(covers(n, 5 * 32, 1)).toBe(false)
  })

  it('a tile counts as its ground from half of it on', () => {
    const quarter = paintScatterArea(empty(), map, 16, true, [{ x: 0, y: 0 }])
    expect(tileInArea(scatterAreaOf(quarter, 8), 0, 0)).toBe(false)
    expect(tileInArea(scatterAreaOf(paintScatterArea(quarter, map, 16, true, [{ x: 1, y: 1 }]), 8), 0, 0)).toBe(true)
  })
})
