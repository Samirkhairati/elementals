import { describe, it, expect, vi, afterEach } from 'vitest'
import type { CopiedTile, TileSelection } from '@/types/editor'
import { anchoredTile, autotilePaint, brushPaint, bucketFill, cellsOnLine, erase, fillCells, floodRegion, layerGrid, lineFill, rectCells, rectangleFill, scatterPaint, terrainKeyOf, type AutotileStroke, type TileMap } from './paintOps'
import type { AutotileSet } from '../../../shared/autotile'

const size = { width: 5, height: 4 }
const idx = (x: number, y: number) => y * size.width + x
const t = (x: number, y = 0, tilesetId = 'ts'): CopiedTile => ({ tilesetId, x, y })
const single = (tile: CopiedTile | null): TileSelection => ({ width: 1, height: 1, tiles: [tile] })
// 2x2 stamp: A B / C D
const stamp: TileSelection = { width: 2, height: 2, tiles: [t(0, 0), t(1, 0), t(0, 1), t(1, 1)] }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('brushPaint', () => {
  it('paints a single tile', () => {
    const out = brushPaint(undefined, size, 2, 1, single(t(7, 3)), 'discontinuous', null)
    expect(out).toEqual({ [idx(2, 1)]: t(7, 3) })
  })

  it('does not mutate the input data', () => {
    const data: TileMap = { [idx(0, 0)]: t(1) }
    const copy = JSON.parse(JSON.stringify(data))
    brushPaint(data, size, 1, 1, single(t(2)), 'discontinuous', null)
    expect(data).toEqual(copy)
  })

  it('stamps a multi-tile selection relative to the stamp corner (discontinuous)', () => {
    const out = brushPaint({}, size, 1, 1, stamp, 'discontinuous', { x: 4, y: 4 })!
    expect(out[idx(1, 1)]).toEqual(t(0, 0))
    expect(out[idx(2, 1)]).toEqual(t(1, 0))
    expect(out[idx(1, 2)]).toEqual(t(0, 1))
    expect(out[idx(2, 2)]).toEqual(t(1, 1))
    expect(Object.keys(out)).toHaveLength(4)
  })

  it('clips a stamp that hangs over the map edge', () => {
    const out = brushPaint({}, size, 4, 3, stamp, 'discontinuous', null)!
    expect(Object.keys(out)).toEqual([String(idx(4, 3))])
    expect(out[idx(4, 3)]).toEqual(t(0, 0))
  })

  it('skips negative origin cells but paints the in-bounds part', () => {
    const out = brushPaint({}, size, -1, 0, stamp, 'discontinuous', null)!
    expect(out[idx(0, 0)]).toEqual(t(1, 0))
    expect(out[idx(0, 1)]).toEqual(t(1, 1))
    expect(Object.keys(out)).toHaveLength(2)
  })

  it('null cells in the stamp erase existing tiles', () => {
    const sel: TileSelection = { width: 2, height: 1, tiles: [null, t(3)] }
    const out = brushPaint({ [idx(1, 0)]: t(9), [idx(2, 0)]: t(9) }, size, 1, 0, sel, 'discontinuous', null)!
    expect(out[idx(1, 0)]).toBeUndefined()
    expect(out[idx(2, 0)]).toEqual(t(3))
  })

  it('returns null when nothing would change', () => {
    const data: TileMap = { [idx(1, 1)]: t(5) }
    expect(brushPaint(data, size, 1, 1, single(t(5)), 'discontinuous', null)).toBeNull()
    expect(brushPaint({}, size, 1, 1, single(null), 'discontinuous', null)).toBeNull()
  })

  it('continuous mode tiles the selection from the stroke anchor', () => {
    // Stroke started at (0,0); painting a 2x2 stamp at (1,1) must continue the pattern, not restart it.
    const out = brushPaint({}, size, 1, 1, stamp, 'continuous', { x: 0, y: 0 })!
    expect(out[idx(1, 1)]).toEqual(t(1, 1)) // offset (1,1)
    expect(out[idx(2, 1)]).toEqual(t(0, 1)) // offset (0,1)
    expect(out[idx(1, 2)]).toEqual(t(1, 0)) // offset (1,0)
    expect(out[idx(2, 2)]).toEqual(t(0, 0)) // offset (0,0)
  })

  it('continuous mode without an anchor behaves like discontinuous', () => {
    const a = brushPaint({}, size, 1, 1, stamp, 'continuous', null)
    const b = brushPaint({}, size, 1, 1, stamp, 'discontinuous', null)
    expect(a).toEqual(b)
  })

  it('continuous mode wraps negative offsets', () => {
    const out = brushPaint({}, size, 0, 0, single(t(9)), 'continuous', { x: 3, y: 3 })!
    expect(out[idx(0, 0)]).toEqual(t(9))
    const two: TileSelection = { width: 2, height: 1, tiles: [t(0), t(1)] }
    const out2 = brushPaint({}, size, 0, 0, two, 'continuous', { x: 1, y: 0 })!
    // x=0, anchor 1 -> offset -1 -> wraps to index 1
    expect(out2[idx(0, 0)]).toEqual(t(1))
    expect(out2[idx(1, 0)]).toEqual(t(0))
  })

  it('random mode picks tiles via Math.random', () => {
    const spy = vi.spyOn(Math, 'random')
    spy.mockReturnValueOnce(0).mockReturnValueOnce(0.99).mockReturnValueOnce(0.5).mockReturnValueOnce(0.26)
    const out = brushPaint({}, size, 0, 0, stamp, 'random', null)!
    // order: (0,0) (1,0) (0,1) (1,1) -> indexes 0, 3, 2, 1
    expect(out[idx(0, 0)]).toEqual(stamp.tiles[0])
    expect(out[idx(1, 0)]).toEqual(stamp.tiles[3])
    expect(out[idx(0, 1)]).toEqual(stamp.tiles[2])
    expect(out[idx(1, 1)]).toEqual(stamp.tiles[1])
    expect(spy).toHaveBeenCalledTimes(4)
  })

  it('collision layer: paints the virtual collision tile', () => {
    const collision = single({ tilesetId: '__collision__', x: 0, y: 0 })
    const out = brushPaint({}, size, 3, 2, collision, 'discontinuous', null)!
    expect(out[idx(3, 2)]).toEqual({ tilesetId: '__collision__', x: 0, y: 0 })
  })

  it('stores copies of the tile objects, not the selection tiles themselves', () => {
    const sel = single(t(1))
    const out = brushPaint({}, size, 0, 0, sel, 'discontinuous', null)!
    expect(out[0]).not.toBe(sel.tiles[0])
  })
})

describe('erase', () => {
  it('removes a painted cell', () => {
    const data: TileMap = { [idx(1, 1)]: t(1), [idx(2, 2)]: t(2) }
    const out = erase(data, size, 1, 1)!
    expect(out).toEqual({ [idx(2, 2)]: t(2) })
    expect(data[idx(1, 1)]).toBeDefined()
  })

  it('returns null for an empty cell, empty data or out of bounds', () => {
    expect(erase({ [idx(0, 0)]: t(1) }, size, 3, 3)).toBeNull()
    expect(erase(undefined, size, 0, 0)).toBeNull()
    expect(erase({ 0: t(1) }, size, -1, 0)).toBeNull()
    expect(erase({ 0: t(1) }, size, 0, 4)).toBeNull()
  })
})

describe('bucketFill', () => {
  it('fills an entire empty map', () => {
    const out = bucketFill({}, size, 2, 2, single(t(4)), 'discontinuous', null)!
    expect(Object.keys(out)).toHaveLength(size.width * size.height)
    expect(out[idx(0, 0)]).toEqual(t(4))
  })

  it('stops at tiles that differ (enclosed region)', () => {
    // wall column at x=2 splits the map
    const data: TileMap = {}
    for (let y = 0; y < size.height; y++) data[idx(2, y)] = t(9)
    const out = bucketFill(data, size, 0, 0, single(t(1)), 'discontinuous', null)!
    for (let y = 0; y < size.height; y++) {
      expect(out[idx(0, y)]).toEqual(t(1))
      expect(out[idx(1, y)]).toEqual(t(1))
      expect(out[idx(2, y)]).toEqual(t(9))
      expect(out[idx(3, y)]).toBeUndefined()
      expect(out[idx(4, y)]).toBeUndefined()
    }
  })

  it('fills only the 4-connected region (diagonals do not leak)', () => {
    // checker around (0,0): (1,0) and (0,1) walls, (1,1) empty but only diagonal
    const data: TileMap = { [idx(1, 0)]: t(9), [idx(0, 1)]: t(9) }
    const out = bucketFill(data, size, 0, 0, single(t(1)), 'discontinuous', null)!
    expect(out[idx(0, 0)]).toEqual(t(1))
    expect(out[idx(1, 1)]).toBeUndefined()
  })

  it('replaces a region of identical painted tiles', () => {
    const data: TileMap = { [idx(0, 0)]: t(2), [idx(1, 0)]: t(2), [idx(2, 0)]: t(3) }
    const out = bucketFill(data, size, 0, 0, single(t(7)), 'discontinuous', null)!
    expect(out[idx(0, 0)]).toEqual(t(7))
    expect(out[idx(1, 0)]).toEqual(t(7))
    expect(out[idx(2, 0)]).toEqual(t(3))
  })

  it('returns null when the fill would not change anything', () => {
    const data: TileMap = {}
    for (let i = 0; i < size.width * size.height; i++) data[i] = t(4)
    expect(bucketFill(data, size, 1, 1, single(t(4)), 'discontinuous', null)).toBeNull()
  })

  it('returns null for an out-of-bounds start', () => {
    expect(bucketFill({}, size, -1, 0, single(t(1)), 'discontinuous', null)).toBeNull()
    expect(bucketFill({}, size, 5, 0, single(t(1)), 'discontinuous', null)).toBeNull()
  })

  it('tiles a multi-tile selection anchored at the click position', () => {
    const out = bucketFill({}, size, 2, 1, stamp, 'discontinuous', null)!
    expect(out[idx(2, 1)]).toEqual(t(0, 0))
    expect(out[idx(3, 1)]).toEqual(t(1, 0))
    expect(out[idx(4, 1)]).toEqual(t(0, 0))
    expect(out[idx(2, 2)]).toEqual(t(0, 1))
    expect(out[idx(1, 1)]).toEqual(t(1, 0)) // offset -1 wraps
  })

  it('prefers the stroke anchor over the click position when one exists', () => {
    const out = bucketFill({}, size, 2, 1, stamp, 'continuous', { x: 0, y: 0 })!
    expect(out[idx(0, 0)]).toEqual(t(0, 0))
    expect(out[idx(1, 0)]).toEqual(t(1, 0))
    expect(out[idx(2, 1)]).toEqual(t(0, 1))
  })

  it('random mode draws per cell from Math.random', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const sel: TileSelection = { width: 2, height: 1, tiles: [t(0), t(1)] }
    const out = bucketFill({}, size, 0, 0, sel, 'random', null)!
    expect(Object.values(out).every(tile => tile.x === 1)).toBe(true)
  })

  it('handles a large empty region without blowing up', () => {
    const big = { width: 200, height: 200 }
    const out = bucketFill({}, big, 0, 0, single(t(1)), 'discontinuous', null)!
    expect(Object.keys(out)).toHaveLength(40000)
  })
})

describe('lineFill (the Line tool)', () => {
  it('paints the straight line between the two cells, both ends included', () => {
    const out = lineFill({}, size, { x: 0, y: 0 }, { x: 4, y: 2 }, single(t(6)), 'discontinuous')!
    const cells = cellsOnLine(0, 0, 4, 2)
    expect(cells).toHaveLength(5)
    expect(Object.keys(out).map(Number).sort((a, b) => a - b)).toEqual(cells.map((c) => idx(c.x, c.y)).sort((a, b) => a - b))
    expect(out[idx(0, 0)]).toEqual(t(6))
    expect(out[idx(4, 2)]).toEqual(t(6))
  })

  it('repeats a bigger brush along the line, tiled from the start', () => {
    const out = lineFill({}, size, { x: 0, y: 0 }, { x: 3, y: 0 }, stamp, 'discontinuous')!
    expect([out[idx(0, 0)], out[idx(1, 0)], out[idx(2, 0)], out[idx(3, 0)]]).toEqual([t(0, 0), t(1, 0), t(0, 0), t(1, 0)])
  })
})

describe('sparse brushes (patterns)', () => {
  const holey: TileSelection = { width: 2, height: 1, tiles: [t(5), null], sparse: true }
  it('an empty cell of a pattern keeps the tile under it; of a plain selection it erases', () => {
    const data: TileMap = { [idx(1, 0)]: t(9) }
    expect(brushPaint(data, size, 0, 0, holey, 'discontinuous', null)).toEqual({ [idx(0, 0)]: t(5), [idx(1, 0)]: t(9) })
    expect(brushPaint(data, size, 0, 0, { ...holey, sparse: undefined }, 'discontinuous', null)).toEqual({ [idx(0, 0)]: t(5) })
    expect(rectangleFill(data, size, { x: 0, y: 0 }, { x: 1, y: 0 }, holey, 'discontinuous')).toEqual({ [idx(0, 0)]: t(5), [idx(1, 0)]: t(9) })
  })
})

describe('rectangleFill', () => {
  it('fills the inclusive rectangle between two corners', () => {
    const out = rectangleFill({}, size, { x: 1, y: 1 }, { x: 3, y: 2 }, single(t(6)), 'discontinuous')!
    expect(Object.keys(out)).toHaveLength(6)
    expect(out[idx(1, 1)]).toEqual(t(6))
    expect(out[idx(3, 2)]).toEqual(t(6))
    expect(out[idx(0, 0)]).toBeUndefined()
  })

  it('accepts reversed corners and anchors the pattern at the start corner', () => {
    // drag from (3,2) to (1,1): pattern anchored at (3,2)
    const out = rectangleFill({}, size, { x: 3, y: 2 }, { x: 1, y: 1 }, stamp, 'discontinuous')!
    expect(Object.keys(out)).toHaveLength(6)
    expect(out[idx(3, 2)]).toEqual(t(0, 0))
    expect(out[idx(2, 2)]).toEqual(t(1, 0)) // offset -1 wraps
    expect(out[idx(3, 1)]).toEqual(t(0, 1))
  })

  it('continuous and discontinuous are identical', () => {
    const a = rectangleFill({}, size, { x: 0, y: 0 }, { x: 4, y: 3 }, stamp, 'continuous')
    const b = rectangleFill({}, size, { x: 0, y: 0 }, { x: 4, y: 3 }, stamp, 'discontinuous')
    expect(a).toEqual(b)
  })

  it('clamps to the map bounds', () => {
    const out = rectangleFill({}, size, { x: -3, y: -3 }, { x: 99, y: 99 }, single(t(1)), 'discontinuous')!
    expect(Object.keys(out)).toHaveLength(size.width * size.height)
  })

  it('a rectangle fully outside the map changes nothing', () => {
    expect(rectangleFill({}, size, { x: 10, y: 10 }, { x: 12, y: 12 }, single(t(1)), 'discontinuous')).toBeNull()
  })

  it('overwrites existing tiles and leaves others untouched', () => {
    const data: TileMap = { [idx(1, 1)]: t(9), [idx(4, 3)]: t(8) }
    const out = rectangleFill(data, size, { x: 0, y: 0 }, { x: 1, y: 1 }, single(t(2)), 'discontinuous')!
    expect(out[idx(1, 1)]).toEqual(t(2))
    expect(out[idx(4, 3)]).toEqual(t(8))
  })

  it('returns null if every cell already matches', () => {
    const data: TileMap = { [idx(0, 0)]: t(2), [idx(1, 0)]: t(2) }
    expect(rectangleFill(data, size, { x: 0, y: 0 }, { x: 1, y: 0 }, single(t(2)), 'discontinuous')).toBeNull()
  })

  it('random mode uses Math.random for each cell', () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0)
    const sel: TileSelection = { width: 2, height: 1, tiles: [t(0), t(1)] }
    const out = rectangleFill({}, size, { x: 0, y: 0 }, { x: 1, y: 1 }, sel, 'random')!
    expect(spy).toHaveBeenCalledTimes(4)
    expect(Object.values(out).every(tile => tile.x === 0)).toBe(true)
  })

  it('collision layer fill', () => {
    const collision = single({ tilesetId: '__collision__', x: 0, y: 0 })
    const out = rectangleFill({}, size, { x: 0, y: 0 }, { x: 1, y: 0 }, collision, 'discontinuous')!
    expect(out[0].tilesetId).toBe('__collision__')
    expect(out[1].tilesetId).toBe('__collision__')
  })
})

describe('anchoredTile', () => {
  it('wraps positive and negative offsets', () => {
    expect(anchoredTile(stamp, 2, 0, { x: 0, y: 0 })).toEqual(t(0, 0))
    expect(anchoredTile(stamp, -1, 0, { x: 0, y: 0 })).toEqual(t(1, 0))
    expect(anchoredTile(stamp, 0, -1, { x: 0, y: 0 })).toEqual(t(0, 1))
  })
})

describe('floodRegion / fillCells', () => {
  it('finds the 4-connected region of equal cells', () => {
    // wall at x=2 splits the 5x4 map; the region of (0,0) is the left part only
    const data: TileMap = {}
    for (let y = 0; y < size.height; y++) data[idx(2, y)] = t(9)
    const region = floodRegion(data, size, 0, 0)!
    expect(region).toHaveLength(2 * size.height)
    expect(region.every((p) => p.x < 2)).toBe(true)
  })

  it('is null outside the map', () => {
    expect(floodRegion({}, size, -1, 0)).toBeNull()
  })

  it('fillCells writes the selection into exactly the given cells', () => {
    const out = fillCells({}, size, [{ x: 0, y: 0 }, { x: 1, y: 0 }], single(t(4)), 'discontinuous', { x: 0, y: 0 })!
    expect(out).toEqual({ [idx(0, 0)]: t(4), [idx(1, 0)]: t(4) })
  })

  it('a region found on one layer can be filled on another (multi-layer bucket)', () => {
    const primary: TileMap = { [idx(0, 0)]: t(1) } // a one-cell island on the primary layer
    const region = floodRegion(primary, size, 0, 0)!
    expect(region).toEqual([{ x: 0, y: 0 }])
    const other = fillCells({ [idx(3, 3)]: t(8) }, size, region, single(t(2)), 'discontinuous', { x: 0, y: 0 })!
    expect(other).toEqual({ [idx(3, 3)]: t(8), [idx(0, 0)]: t(2) })
  })
})

describe('offset cells (a layer with a cellAnchor)', () => {
  const grid = { ...size, cellAnchor: { x: 16, y: 32 } }
  const moved = { ...size, cellAnchor: { x: 16 + 64, y: 32 } } // its offset (0, 0) is the map tile (2, 0)

  it('paints, erases and fills by "col,row" keys', () => {
    expect(brushPaint({}, grid, 1, 2, single(t(1)), 'discontinuous', null)).toEqual({ '1,2': t(1) })
    expect(erase({ '1,2': t(1) }, grid, 1, 2)).toEqual({})
    expect(rectangleFill({}, grid, { x: 0, y: 0 }, { x: 1, y: 0 }, single(t(3)), 'discontinuous')).toEqual({ '0,0': t(3), '1,0': t(3) })
  })

  it('keys a cell relative to the anchor tile, and paints past the map (the canvas has no edge)', () => {
    expect(brushPaint({}, moved, 3, 1, single(t(1)), 'discontinuous', null)).toEqual({ '1,1': t(1) })
    expect(brushPaint({}, moved, size.width, 0, single(t(1)), 'discontinuous', null)).toEqual({ [`${size.width - 2},0`]: t(1) })
    expect(brushPaint({}, grid, -3, -1, single(t(1)), 'discontinuous', null)).toEqual({ '-3,-1': t(1) })
    expect(rectangleFill({}, grid, { x: -1, y: 0 }, { x: 0, y: 0 }, single(t(3)), 'discontinuous')).toEqual({ '-1,0': t(3), '0,0': t(3) })
  })

  it('a fill on offset cells spreads over the map and what is painted already, never into endless space', () => {
    const area = layerGrid(size, { cellAnchor: { x: 16, y: 32 }, data: { '-2,0': t(9) } })
    expect(area.fillArea).toEqual({ col0: -2, row0: 0, col1: size.width - 1, row1: size.height - 1 })
    const filled = bucketFill({ '-2,0': t(9) }, area, 0, 0, single(t(4)), 'discontinuous', null)!
    // every empty cell of the area: the map and the column strip to its left, not the painted cell
    expect(Object.keys(filled)).toHaveLength((size.width + 2) * size.height)
    expect(filled['-2,0']).toEqual(t(9))
    expect(filled['-1,0']).toEqual(t(4))
    expect(bucketFill({}, area, size.width + 5, 0, single(t(4)), 'discontinuous', null)).toBeNull()
  })

  it('a region found on an offset layer fills a map-cell layer at the same tiles', () => {
    const region = floodRegion({ '0,0': t(1) }, grid, 0, 0)!
    expect(region).toEqual([{ x: 0, y: 0 }])
    expect(fillCells({}, size, region, single(t(2)), 'discontinuous', { x: 0, y: 0 })).toEqual({ [idx(0, 0)]: t(2) })
  })
})

describe('rectCells', () => {
  it('lists the rectangle row by row in any corner order, clamped to the map', () => {
    expect(rectCells(size, { x: 1, y: 1 }, { x: 0, y: 0 })).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }])
    expect(rectCells(size, { x: 3, y: 2 }, { x: 9, y: 9 })).toHaveLength(2 * 2)
  })
})

describe('autotile painting', () => {
  // a Sides set: mask n=1, e=2, s=4, w=8 at (m % 4, m / 4) of tileset 'auto'
  const SIDES = ['n', 'e', 's', 'w'] as const
  const set: AutotileSet = {
    id: 'road',
    name: 'Road',
    mode: 'sides',
    terrains: [{ id: 'road', name: 'Road', color: '#c8a165' }],
    tiles: Array.from({ length: 16 }, (_, m) => ({ x: m % 4, y: Math.floor(m / 4), center: 'road', bits: Object.fromEntries(SIDES.filter((_, i) => m & (1 << i)).map((b) => [b, 'road'])) })),
  }
  const road = (m: number): CopiedTile => ({ tilesetId: 'auto', x: m % 4, y: Math.floor(m / 4) })
  const stroke = (terrain: string | null, extra: Partial<AutotileStroke> = {}): AutotileStroke => ({ set, tilesetId: 'auto', terrain, ...extra })

  it('picks each tile from its neighbours and repairs the cells around the painted ones', () => {
    const out = autotilePaint(undefined, size, [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }], stroke('road'))!
    expect(out[idx(1, 1)]).toEqual(road(2))
    expect(out[idx(2, 1)]).toEqual(road(2 | 8))
    expect(out[idx(3, 1)]).toEqual(road(8))
    // a cell painted below the middle one turns it into a T
    const next = autotilePaint(out, size, [{ x: 2, y: 2 }], stroke('road'))!
    expect(next[idx(2, 1)]).toEqual(road(2 | 4 | 8))
    expect(next[idx(2, 2)]).toEqual(road(1))
  })

  it('clears with no terrain and mends the neighbours; leaves out cells off the map', () => {
    const line = autotilePaint(undefined, size, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }], stroke('road'))!
    const cut = autotilePaint(line, size, [{ x: 1, y: 0 }], stroke(null))!
    expect(cut[idx(1, 0)]).toBeUndefined()
    expect(cut[idx(0, 0)]).toEqual(road(0))
    expect(cut[idx(2, 0)]).toEqual(road(0))
    expect(autotilePaint(line, size, [{ x: -1, y: 0 }, { x: 9, y: 9 }], stroke('road'))).toBeNull()
  })

  it('joins only along the stroke with Path', () => {
    const top = autotilePaint(undefined, size, [{ x: 0, y: 0 }, { x: 1, y: 0 }], stroke('road', { path: true }))!
    const both = autotilePaint(top, size, [{ x: 0, y: 1 }, { x: 1, y: 1 }], stroke('road', { path: true }))!
    expect(both[idx(0, 0)]).toEqual(road(2))
    expect(both[idx(0, 1)]).toEqual(road(2))
    expect(both[idx(1, 1)]).toEqual(road(8))
  })
})

describe('scatterPaint', () => {
  it('paints only a share of the stamp with random tiles and skips the empty ones', () => {
    const rolls = [0.1, 0, 0.9, 0.1, 0.99]
    let i = 0
    const random = () => rolls[i++ % rolls.length]
    const sel: TileSelection = { width: 3, height: 1, tiles: [t(1), null, t(2)] }
    const out = scatterPaint({ [idx(1, 0)]: t(9) }, size, 0, 0, sel, 0.5, random)!
    // (0,0): roll 0.1 < 0.5, tile roll 0 -> t(1); (1,0): roll 0.9 -> kept; (2,0): roll 0.1, tile roll 0.99 -> t(2)
    expect(out[idx(0, 0)]).toEqual(t(1))
    expect(out[idx(1, 0)]).toEqual(t(9))
    expect(out[idx(2, 0)]).toEqual(t(2))
    expect(scatterPaint({}, size, 0, 0, single(null), 1)).toBeNull()
  })
})

describe('terrainKeyOf', () => {
  it('reads a tile of one terrain as that terrain (variants alike), a mixed or foreign tile as itself', () => {
    const corners: AutotileSet = {
      id: 'c',
      name: 'C',
      mode: 'corners',
      terrains: [{ id: 'grass', name: 'Grass', color: '#0f0' }, { id: 'path', name: 'Path', color: '#fc0' }],
      tiles: [
        { x: 0, y: 0, bits: { nw: 'grass', ne: 'grass', se: 'grass', sw: 'grass' } },
        { x: 1, y: 0, bits: { nw: 'grass', ne: 'grass', se: 'grass', sw: 'grass' }, weight: 0.2 },
        { x: 2, y: 0, bits: { nw: 'grass', ne: 'path', se: 'path', sw: 'grass' } },
      ],
    }
    const key = terrainKeyOf(corners, 'auto')
    const at = (x: number, tilesetId = 'auto'): CopiedTile => ({ tilesetId, x, y: 0 })
    expect(key(at(0))).toBe(key(at(1)))
    expect(key(at(2))).not.toBe(key(at(0)))
    expect(key(at(0, 'other'))).toBe('other_0_0')
    expect(key(undefined)).toBe('empty')
    // a bucket on grass fills the grass and its variants, and stops at the edge tile
    const data: TileMap = { [idx(0, 0)]: at(0), [idx(1, 0)]: at(1), [idx(2, 0)]: at(2), [idx(3, 0)]: at(0) }
    expect(floodRegion(data, { width: 4, height: 1 }, 0, 0, key)).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }])
  })
})
