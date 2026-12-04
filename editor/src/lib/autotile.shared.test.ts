import { describe, it, expect } from 'vitest'
import {
  ALL_BITS,
  CORNER_BITS,
  SIDE_BITS,
  addTerrain,
  cellsOnPath,
  cleanAutotileSets,
  labelTile,
  mainTerrainOf,
  paintAutotile,
  removeTerrain,
  removeTiles,
  setTileWeight,
  terrainSwatchTile,
  type AutotileBit,
  type AutotileSet,
  type AutotileTile,
  type AutotileTileRef,
  type AutotileWrite,
  type Cell,
} from '../../../shared/autotile'

const TS = 'meadow.png'

// ── test sets ────────────────────────────────────────────────────────────────────────────────────

/** `sides`: one road terrain, the tile of side mask m (n=1, e=2, s=4, w=8) at (m % 4, m / 4). */
function sidesSet(): AutotileSet {
  const tiles: AutotileTile[] = []
  for (let m = 0; m < 16; m++) {
    const bits: Partial<Record<AutotileBit, string>> = {}
    SIDE_BITS.forEach((bit, i) => {
      if (m & (1 << i)) bits[bit] = 'road'
    })
    tiles.push({ x: m % 4, y: Math.floor(m / 4), center: 'road', bits })
  }
  return { id: 's', name: 'Roads', mode: 'sides', terrains: [{ id: 'road', name: 'Road', color: '#c8a165' }], tiles }
}
const sidesMask = (t: AutotileTileRef | null | undefined) => (t ? t.y * 4 + t.x : -1)

/** `blob`: the 47 tiles of one grass terrain (a corner only where both its sides join), listed in mask order. */
function blobSet(): AutotileSet {
  const tiles: AutotileTile[] = []
  for (let m = 0; m < 256; m++) {
    const bits: Partial<Record<AutotileBit, string>> = {}
    ALL_BITS.forEach((bit, i) => {
      if (m & (1 << i)) bits[bit] = 'grass'
    })
    const ok = (['ne', 'se', 'sw', 'nw'] as const).every((c) => !bits[c] || (bits[c[0] as AutotileBit] && bits[c[1] as AutotileBit]))
    if (ok) tiles.push({ x: tiles.length % 8, y: Math.floor(tiles.length / 8), center: 'grass', bits })
  }
  return { id: 'b', name: 'Grass', mode: 'blob', terrains: [{ id: 'grass', name: 'Grass', color: '#4caf50' }], tiles }
}

/** `corners`: grass / path, the tile of corner mask m (nw=1, ne=2, se=4, sw=8 are path) at (m % 4, m / 4). */
function cornerSet(): AutotileSet {
  const tiles: AutotileTile[] = []
  for (let m = 0; m < 16; m++) {
    const bits: Partial<Record<AutotileBit, string>> = {}
    CORNER_BITS.forEach((bit, i) => (bits[bit] = m & (1 << i) ? 'path' : 'grass'))
    tiles.push({ x: m % 4, y: Math.floor(m / 4), bits })
  }
  return {
    id: 'c',
    name: 'Meadow',
    mode: 'corners',
    terrains: [
      { id: 'grass', name: 'Grass', color: '#4caf50' },
      { id: 'path', name: 'Path', color: '#c8a165' },
    ],
    tiles,
  }
}
const cornerMask = (t: AutotileTileRef | null | undefined) => (t ? t.y * 4 + t.x : -1)

/** A layer as a plain map of cells, painted through the solver. */
class Layer {
  cells = new Map<string, AutotileTileRef>()
  constructor(readonly set: AutotileSet) {}
  read = (x: number, y: number) => this.cells.get(`${x},${y}`)
  apply(writes: AutotileWrite[]) {
    for (const w of writes) {
      if (w.tile) this.cells.set(`${w.x},${w.y}`, w.tile)
      else this.cells.delete(`${w.x},${w.y}`)
    }
    return writes
  }
  paint(cells: Cell[], terrain: string | null, extra: { path?: boolean; prev?: Cell | null; random?: () => number } = {}) {
    return this.apply(paintAutotile({ set: this.set, tilesetId: TS, read: this.read, cells, terrain, random: extra.random ?? (() => 0), ...extra }))
  }
  at(x: number, y: number) {
    return this.cells.get(`${x},${y}`)
  }
}

const row = (y: number, x0: number, x1: number): Cell[] => Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ x: x0 + i, y }))
const block = (x0: number, y0: number, x1: number, y1: number): Cell[] => {
  const out: Cell[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ x, y })
  return out
}
const N = 1, E = 2, S = 4, W = 8

// ── sides ────────────────────────────────────────────────────────────────────────────────────────

describe('autotiles: sides', () => {
  it('a single cell is the lone tile; a stroke joins its cells', () => {
    const layer = new Layer(sidesSet())
    layer.paint([{ x: 5, y: 5 }], 'road')
    expect(sidesMask(layer.at(5, 5))).toBe(0)
    layer.paint(row(0, 0, 2), 'road')
    expect([0, 1, 2].map((x) => sidesMask(layer.at(x, 0)))).toEqual([E, E | W, W])
  })

  it('Connect joins what it touches; Path keeps a road beside another apart', () => {
    const connect = new Layer(sidesSet())
    connect.paint(row(0, 0, 2), 'road')
    connect.paint(row(1, 0, 2), 'road')
    expect(sidesMask(connect.at(1, 1))).toBe(N | E | W)
    expect(sidesMask(connect.at(1, 0))).toBe(S | E | W)

    const path = new Layer(sidesSet())
    path.paint(row(0, 0, 2), 'road', { path: true })
    path.paint(row(1, 0, 2), 'road', { path: true })
    expect([0, 1, 2].map((x) => sidesMask(path.at(x, 1)))).toEqual([E, E | W, W])
    expect([0, 1, 2].map((x) => sidesMask(path.at(x, 0)))).toEqual([E, E | W, W])
  })

  it('a path stroke joins the cell it came from, and one started on a road stays joined to it', () => {
    const layer = new Layer(sidesSet())
    layer.paint([{ x: 0, y: 0 }], 'road', { path: true })
    // the next mouse move: the cells after the previous one
    layer.paint([{ x: 1, y: 0 }], 'road', { path: true, prev: { x: 0, y: 0 } })
    expect([sidesMask(layer.at(0, 0)), sidesMask(layer.at(1, 0))]).toEqual([E, W])
    // a new stroke from the middle of the road, going down
    layer.paint(row(0, 2, 3), 'road', { path: true, prev: { x: 1, y: 0 } })
    layer.paint([{ x: 1, y: 0 }], 'road', { path: true })
    layer.paint([{ x: 1, y: 1 }], 'road', { path: true, prev: { x: 1, y: 0 } })
    expect(sidesMask(layer.at(1, 0))).toBe(E | W | S)
    expect(sidesMask(layer.at(1, 1))).toBe(N)
  })

  it('clearing a cell repairs the cells around it and leaves other tiles alone', () => {
    const layer = new Layer(sidesSet())
    layer.paint(row(0, 0, 2), 'road')
    layer.cells.set('1,1', { tilesetId: 'other.png', x: 0, y: 0 })
    layer.paint([{ x: 1, y: 0 }], null)
    expect(layer.at(1, 0)).toBeUndefined()
    expect([sidesMask(layer.at(0, 0)), sidesMask(layer.at(2, 0))]).toEqual([0, 0])
    expect(layer.at(1, 1)).toEqual({ tilesetId: 'other.png', x: 0, y: 0 })
  })

  it('cellsOnPath steps one side at a time, both ends included', () => {
    const cells = cellsOnPath({ x: 0, y: 0 }, { x: 2, y: 2 })
    expect(cells[0]).toEqual({ x: 0, y: 0 })
    expect(cells[cells.length - 1]).toEqual({ x: 2, y: 2 })
    expect(cells).toHaveLength(5)
    for (let i = 1; i < cells.length; i++) expect(Math.abs(cells[i].x - cells[i - 1].x) + Math.abs(cells[i].y - cells[i - 1].y)).toBe(1)
    expect(cellsOnPath({ x: 3, y: 1 }, { x: 0, y: 1 }).map((c) => c.x)).toEqual([3, 2, 1, 0])
  })
})

// ── blob ─────────────────────────────────────────────────────────────────────────────────────────

describe('autotiles: corners and sides (blob)', () => {
  const bitsOf = (set: AutotileSet, ref: AutotileTileRef | undefined) => {
    const t = set.tiles.find((x) => ref && x.x === ref.x && x.y === ref.y)
    return t ? ALL_BITS.filter((b) => t.bits[b]).join(' ') : '(none)'
  }

  it('a 3x3 block has a full centre, edges and outer corners', () => {
    const set = blobSet()
    const layer = new Layer(set)
    layer.paint(block(0, 0, 2, 2), 'grass')
    expect(bitsOf(set, layer.at(1, 1))).toBe('n ne e se s sw w nw')
    expect(bitsOf(set, layer.at(0, 0))).toBe('e se s')
    expect(bitsOf(set, layer.at(1, 0))).toBe('e se s sw w')
  })

  it('erasing the centre gives the ring its inner sides', () => {
    const set = blobSet()
    const layer = new Layer(set)
    layer.paint(block(0, 0, 2, 2), 'grass')
    layer.paint([{ x: 1, y: 1 }], null)
    expect(bitsOf(set, layer.at(1, 0))).toBe('e w')
    expect(bitsOf(set, layer.at(0, 0))).toBe('e s')
  })

  it('a corner only joins where the 2x2 block around it does', () => {
    const set = blobSet()
    const layer = new Layer(set)
    layer.paint(block(0, 0, 1, 1), 'grass')
    layer.paint([{ x: 2, y: 2 }], 'grass')
    expect(bitsOf(set, layer.at(0, 0))).toBe('e se s')
    // (1, 1) touches (2, 2) only diagonally: no side joins there, so no corner either
    expect(bitsOf(set, layer.at(1, 1))).toBe('n w nw')
    expect(bitsOf(set, layer.at(2, 2))).toBe('')
  })
})

// ── corners ──────────────────────────────────────────────────────────────────────────────────────

describe('autotiles: corners', () => {
  it('a path cell in a grass field becomes a full path tile with a rim around it', () => {
    const layer = new Layer(cornerSet())
    layer.paint(block(0, 0, 4, 4), 'grass')
    expect(new Set([...layer.cells.values()].map(cornerMask))).toEqual(new Set([0]))
    layer.paint([{ x: 2, y: 2 }], 'path')
    expect(cornerMask(layer.at(2, 2))).toBe(15)
    expect(cornerMask(layer.at(1, 1))).toBe(4) // its se corner
    expect(cornerMask(layer.at(2, 1))).toBe(4 | 8) // se and sw
    expect(cornerMask(layer.at(3, 3))).toBe(1) // its nw
    expect(cornerMask(layer.at(0, 0))).toBe(0)
  })

  it('a rim drawn on empty cells blends into the first terrain (the background); clearing goes back to grass', () => {
    const layer = new Layer(cornerSet())
    layer.paint([{ x: 1, y: 1 }], 'path')
    expect(cornerMask(layer.at(1, 1))).toBe(15)
    expect(cornerMask(layer.at(0, 0))).toBe(4)
    expect(layer.cells.size).toBe(9)

    const field = new Layer(cornerSet())
    field.paint(block(0, 0, 4, 4), 'grass')
    field.paint([{ x: 2, y: 2 }], 'path')
    field.paint([{ x: 2, y: 2 }], null)
    expect(field.at(2, 2)).toBeUndefined()
    expect(cornerMask(field.at(1, 1))).toBe(0)
    expect(cornerMask(field.at(2, 1))).toBe(0)
  })

  it('two path cells side by side share their middle edge', () => {
    const layer = new Layer(cornerSet())
    layer.paint(block(0, 0, 4, 2), 'grass')
    layer.paint([{ x: 1, y: 1 }, { x: 2, y: 1 }], 'path')
    expect([cornerMask(layer.at(1, 1)), cornerMask(layer.at(2, 1))]).toEqual([15, 15])
    expect(cornerMask(layer.at(1, 0))).toBe(4 | 8)
    expect(cornerMask(layer.at(0, 1))).toBe(2 | 4)
  })
})

// ── variants and keeping tiles ───────────────────────────────────────────────────────────────────

describe('autotiles: variants', () => {
  const withVariant = (): AutotileSet => {
    const set = sidesSet()
    // a second lone tile, three times as likely
    return { ...set, tiles: [...set.tiles, { x: 0, y: 4, center: 'road', bits: {}, weight: 3 }] }
  }

  it('picks among equal tiles by weight, and never re-rolls a tile that still fits', () => {
    const layer = new Layer(withVariant())
    layer.paint([{ x: 0, y: 0 }], 'road', { random: () => 0.1 }) // 0.1 * 4 = 0.4: inside the first tile's weight of 1
    expect(layer.at(0, 0)).toEqual({ tilesetId: TS, x: 0, y: 0 })
    layer.paint([{ x: 5, y: 0 }], 'road', { random: () => 0.5 }) // 2 of 4: the variant
    expect(layer.at(5, 0)).toEqual({ tilesetId: TS, x: 0, y: 4 })
    // repainting the variant cell, and a far cell whose neighbourhood did not change: nothing to write for (5, 0)
    expect(layer.paint([{ x: 5, y: 0 }], 'road', { random: () => 0 })).toEqual([])
  })
})

// ── cleaning and editing ─────────────────────────────────────────────────────────────────────────

describe('autotiles: data', () => {
  it('cleans what it reads: unknown terrains, duplicate places, bad modes', () => {
    const sets = cleanAutotileSets([
      {
        id: 'a',
        name: '  Meadow ',
        mode: 'nope',
        terrains: [{ id: 'g', name: 'Grass', color: '#4CAF50' }, { id: 'g', name: 'dup' }, { id: 'p', name: '', color: 'red' }],
        tiles: [
          { x: 0, y: 0, center: 'g', bits: { n: 'g', q: 'g', e: 'zzz' } },
          { x: 0, y: 0, center: 'p', bits: {} },
          { x: 1, y: 0, center: 'zzz', bits: { s: 'zzz' } },
          { x: -1, y: 0, center: 'g', bits: {} },
          { x: 2, y: 0, bits: { nw: 'p' }, weight: 2 },
          { x: 3, y: 0, center: 'g', bits: {}, weight: 1 },
        ],
      },
      { id: 'a', name: 'dup set' },
      'junk',
    ])
    expect(sets).toHaveLength(1)
    const [s] = sets
    expect(s.name).toBe('Meadow')
    expect(s.mode).toBe('blob')
    expect(s.terrains.map((t) => [t.id, t.name, t.color])).toEqual([
      ['g', 'Grass', '#4caf50'],
      ['p', 'p', '#c8a165'],
    ])
    expect(s.tiles).toEqual([
      { x: 0, y: 0, center: 'g', bits: { n: 'g' } },
      { x: 2, y: 0, bits: { nw: 'p' }, weight: 2 },
      { x: 3, y: 0, center: 'g', bits: {} },
    ])
  })

  it('labels parts, adds and removes terrains and tiles, sets weights', () => {
    let set: AutotileSet = { id: 's', name: 'S', mode: 'sides', terrains: [], tiles: [] }
    const grass = addTerrain(set, 'Grass')
    set = grass.set
    const water = addTerrain(set, 'Grass')
    set = water.set
    expect(set.terrains.map((t) => [t.id, t.name])).toEqual([['grass', 'Grass'], ['grass-2', 'Grass 2']])
    expect(set.terrains[0].color).not.toBe(set.terrains[1].color)

    set = labelTile(set, 2, 3, 'center', grass.id)
    set = labelTile(set, 2, 3, 'n', water.id)
    set = labelTile(set, 1, 1, 'e', grass.id)
    expect(set.tiles).toEqual([
      { x: 2, y: 3, center: 'grass', bits: { n: 'grass-2' } },
      { x: 1, y: 1, bits: { e: 'grass' } },
    ])
    expect(labelTile(set, 1, 1, 'e', null).tiles).toHaveLength(1) // its last label: the tile leaves the set
    expect(labelTile(set, 0, 0, 'e', 'nope')).toBe(set) // an unknown terrain changes nothing

    set = setTileWeight(set, [{ x: 2, y: 3 }], 4)
    expect(set.tiles[0].weight).toBe(4)
    expect(setTileWeight(set, [{ x: 2, y: 3 }], 1).tiles[0].weight).toBeUndefined()

    const noWater = removeTerrain(set, water.id)
    expect(noWater.tiles[0].bits).toEqual({})
    expect(removeTerrain(set, grass.id).tiles).toEqual([{ x: 2, y: 3, bits: { n: 'grass-2' }, weight: 4 }])
    expect(removeTiles(set, [{ x: 1, y: 1 }]).tiles).toHaveLength(1)
  })

  it('names a tile by its main terrain and finds a swatch for each terrain', () => {
    const set = cornerSet()
    expect(mainTerrainOf(set.tiles[0])).toBe('grass')
    expect(mainTerrainOf(set.tiles[7])).toBe('path')
    expect(terrainSwatchTile(set, 'path')).toMatchObject({ x: 3, y: 3 })
    expect(terrainSwatchTile(set, 'grass')).toMatchObject({ x: 0, y: 0 })
    expect(terrainSwatchTile(sidesSet(), 'road')).toMatchObject({ x: 3, y: 3 })
  })
})
