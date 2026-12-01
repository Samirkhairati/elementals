import { describe, expect, it } from 'vitest'
import type { MapData } from '@/types/editor'
import type { SceneNode } from '../../../shared/sceneTree'
import { contentRect, gridCell, layerTileGrid, usedTileRect } from './canvasExtent'

const T = { tilesetId: 'outside.png', x: 1, y: 2 }
const ANCHOR = { x: 16, y: 32 }

describe('layerTileGrid', () => {
  it('is the map itself for map cells', () => {
    const grid = layerTileGrid({ data: { '3': T } }, 10, 5)
    expect(grid).toMatchObject({ col0: 0, row0: 0, cols: 10, rows: 5 })
    expect(gridCell(grid, 3, 0)).toBe(T)
  })

  it('covers offset cells wherever they are, left of and above the map too', () => {
    const grid = layerTileGrid({ data: { '-4,-2': T, '12,3': T }, cellAnchor: ANCHOR }, 10, 5)
    expect(grid).toMatchObject({ col0: -4, row0: -2, cols: 17, rows: 6 })
    expect(gridCell(grid, -4, -2)).toBe(T)
    expect(gridCell(grid, 12, 3)).toBe(T)
    expect(gridCell(grid, 0, 0)).toBeUndefined()
    expect(gridCell(grid, 13, 3)).toBeUndefined()
  })

  it('reads offsets from the tile the anchor stands on', () => {
    const grid = layerTileGrid({ data: { '0,0': T }, cellAnchor: { x: 2 * 32 + 16, y: 3 * 32 } }, 10, 5)
    expect(grid).toMatchObject({ col0: 2, row0: 2, cols: 1, rows: 1 })
  })

  it('is cached per cells object and anchor', () => {
    const layer = { data: { '1,1': T }, cellAnchor: ANCHOR }
    expect(layerTileGrid(layer, 10, 5)).toBe(layerTileGrid(layer, 10, 5))
    expect(layerTileGrid({ ...layer, cellAnchor: { x: 48, y: 32 } }, 10, 5).col0).toBe(2)
  })
})

describe('usedTileRect', () => {
  it('is the box of the painted cells, or null', () => {
    expect(usedTileRect({ data: {} }, 10, 5)).toBeNull()
    expect(usedTileRect({ data: { '12': T, '35': T } }, 10, 5)).toEqual({ col0: 2, row0: 1, col1: 5, row1: 3 })
    expect(usedTileRect({ data: { '-3,1': T, '0,4': T }, cellAnchor: ANCHOR }, 10, 5)).toEqual({ col0: -3, row0: 1, col1: 0, row1: 4 })
  })
})

describe('contentRect', () => {
  const map = (nodes: SceneNode[]): Pick<MapData, 'width' | 'height' | 'nodes'> => ({ width: 10, height: 5, nodes })

  it('is the bounds when everything is inside', () => {
    expect(contentRect(map([{ id: 't', type: 'tile', name: 't', data: { '0': T }, children: [] } as SceneNode]))).toEqual({ x: 0, y: 0, width: 320, height: 160 })
  })

  it('reaches out to cells and nodes past the bounds', () => {
    const rect = contentRect(
      map([
        { id: 't', type: 'tile', name: 't', data: { '-2,-1': T }, cellAnchor: ANCHOR, children: [] } as SceneNode,
        { id: 'p', type: 'picture', name: 'p', x: 400, y: 100 } as unknown as SceneNode,
      ]),
    )
    expect(rect).toEqual({ x: -64, y: -32, width: 400 + 16 + 64, height: 160 + 32 })
  })

  it('leaves out a shape inside an entity body (relative to the entity)', () => {
    const shape = { id: 's', type: 'collisionShape', name: 's', points: [{ x: -900, y: -900 }, { x: 0, y: 0 }], closed: true }
    const entity = { id: 'e', type: 'entity', name: 'e', x: 48, y: 64, components: {}, children: [{ id: 'b', type: 'body', name: 'b', children: [shape] }] }
    expect(contentRect(map([entity as unknown as SceneNode]))).toEqual({ x: 0, y: 0, width: 320, height: 160 })
  })
})
