import { describe, it, expect } from 'vitest'
import { applyPixelLabels, isClear, labelFromPixels, partAt, partRect, rgbaHex, twoColours, type PixelImage, type Rgba } from './autotileLabel'
import { CORNER_BITS, SIDE_BITS, type AutotileSet } from '../../../shared/autotile'

const T = 32
const GREEN: Rgba = [60, 160, 70, 255]
const SAND: Rgba = [200, 170, 110, 255]
const CLEAR: Rgba = [0, 0, 0, 0]

/** A picture of `cols` x `rows` tiles, each pixel coloured by `paint(tileX, tileY, px, py)`. */
function picture(cols: number, rows: number, paint: (tx: number, ty: number, px: number, py: number) => Rgba): PixelImage {
  const width = cols * T
  const height = rows * T
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data.set(paint(Math.floor(x / T), Math.floor(y / T), x % T, y % T), (y * width + x) * 4)
  return { width, height, data }
}

const cellsOf = (cols: number, rows: number) => Array.from({ length: cols * rows }, (_, i) => ({ x: i % cols, y: Math.floor(i / cols) }))

describe('autotile parts', () => {
  it('finds the part under a point: thirds, quarters for corners, none where the mode has no label', () => {
    expect(partAt('blob', 2, 2, T)).toBe('nw')
    expect(partAt('blob', 16, 16, T)).toBe('center')
    expect(partAt('blob', 31, 16, T)).toBe('e')
    expect(partAt('sides', 2, 2, T)).toBeNull()
    expect(partAt('sides', 16, 2, T)).toBe('n')
    expect(partAt('corners', 20, 20, T)).toBe('se')
    expect(partAt('corners', 40, 2, T)).toBeNull()
    expect(partRect('corners', 'ne', T)).toEqual({ x: 16, y: 0, w: 16, h: 16 })
    expect(partRect('blob', 's', 30)).toEqual({ x: 10, y: 20, w: 10, h: 10 })
  })
})

describe('Label from pixels', () => {
  it('labels a corner sheet drawn in two colours exactly', () => {
    // mask m: nw=1, ne=2, se=4, sw=8 are sand; the quadrant of a tile is sand when its bit is set
    const image = picture(4, 4, (tx, ty, px, py) => {
      const m = ty * 4 + tx
      const bit = py < 16 ? (px < 16 ? 1 : 2) : px < 16 ? 8 : 4
      return m & bit ? SAND : GREEN
    })
    const labels = labelFromPixels(image, cellsOf(4, 4), 'corners', T)
    // more parts are green? no: equal counts; either way the colours are the two used
    const hexes = labels.colours.map(rgbaHex).sort()
    expect(hexes).toEqual([rgbaHex(GREEN), rgbaHex(SAND)].sort())
    const sandIs = rgbaHex(labels.colours[0]) === rgbaHex(SAND) ? 0 : 1
    const terrains: [string | null, string | null] = sandIs === 0 ? ['path', 'grass'] : ['grass', 'path']
    const empty: AutotileSet = { id: 's', name: 'S', mode: 'corners', terrains: [{ id: 'grass', name: 'Grass', color: '#4caf50' }, { id: 'path', name: 'Path', color: '#c8a165' }], tiles: [] }
    const set = applyPixelLabels(empty, labels, terrains)
    expect(set.tiles).toHaveLength(16)
    for (const t of set.tiles) {
      const m = t.y * 4 + t.x
      const want = Object.fromEntries(CORNER_BITS.map((b, i) => [b, m & [1, 2, 4, 8][i] ? 'path' : 'grass']))
      expect(t.bits).toEqual(want)
    }
  })

  it('puts the centres\' colour first, and a see-through colour reads as clear (labelled nothing)', () => {
    // a sides sheet: grass in the middle, the arms of mask m reach the edges; the rest is transparent
    const image = picture(4, 4, (tx, ty, px, py) => {
      const m = ty * 4 + tx
      const mid = px >= 10 && px < 22 && py >= 10 && py < 22
      const arm = (m & 1 && py < 22 && px >= 10 && px < 22) || (m & 2 && px >= 10 && py >= 10 && py < 22) || (m & 4 && py >= 10 && px >= 10 && px < 22) || (m & 8 && px < 22 && py >= 10 && py < 22)
      return mid || arm ? GREEN : CLEAR
    })
    const labels = labelFromPixels(image, cellsOf(4, 4), 'sides', T)
    expect(rgbaHex(labels.colours[0])).toBe(rgbaHex(GREEN))
    expect(isClear(labels.colours[1])).toBe(true)
    const empty: AutotileSet = { id: 's', name: 'S', mode: 'sides', terrains: [{ id: 'grass', name: 'Grass', color: '#4caf50' }], tiles: [] }
    const set = applyPixelLabels(empty, labels, ['grass', null])
    expect(set.tiles).toHaveLength(16)
    for (const t of set.tiles) {
      const m = t.y * 4 + t.x
      expect(t.center).toBe('grass')
      expect(SIDE_BITS.filter((b) => t.bits[b] === 'grass')).toEqual(SIDE_BITS.filter((_, i) => m & (1 << i)))
    }
  })

  it('two colours of one colour give the same centre twice', () => {
    const { centres, cluster } = twoColours([GREEN, GREEN, GREEN])
    expect(centres[0]).toEqual(centres[1])
    expect(cluster).toHaveLength(3)
  })
})
