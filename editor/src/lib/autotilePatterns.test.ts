import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { applyPattern, autotilePatterns } from './autotilePatterns'
import { partShape } from './autotileLabel'
import { cleanAutotileSets, type AutotileSet } from '../../../shared/autotile'

const set = (mode: AutotileSet['mode'], terrains: string[], tiles: AutotileSet['tiles'] = []): AutotileSet => ({
  id: 's',
  name: 'S',
  mode,
  terrains: terrains.map((id) => ({ id, name: id, color: '#000000' })),
  tiles,
})

describe('autotile patterns', () => {
  it('asks for 47 tiles per terrain of a Corners and sides set, 16 of a Sides set, all missing at first', () => {
    const [blob] = autotilePatterns(set('blob', ['tall']))
    expect(blob.patterns).toHaveLength(47)
    expect(blob.missing).toBe(47)
    expect(autotilePatterns(set('sides', ['trail', 'river'])).map((g) => [g.terrains[0], g.patterns.length])).toEqual([['trail', 16], ['river', 16]])
  })

  it('asks a Corners set for every pair with the background: 16 for the first, 15 after (the all-background tile once)', () => {
    const groups = autotilePatterns(set('corners', ['grass', 'path', 'water']))
    expect(groups.map((g) => [g.terrains, g.patterns.length])).toEqual([[['grass', 'path'], 16], [['grass', 'water'], 15]])
    expect(groups[0].patterns[0].bits).toEqual({ nw: 'grass', ne: 'grass', se: 'grass', sw: 'grass' })
    expect(autotilePatterns(set('corners', ['grass']))[0].patterns).toHaveLength(1)
  })

  it('finds the tiles that fit, variants included; a corner only matters where both sides beside it join', () => {
    const s = set('blob', ['tall'], [
      { x: 0, y: 0, center: 'tall', bits: {} },
      { x: 1, y: 0, center: 'tall', bits: {}, weight: 0.5 },
      // the north side joins; its north-east corner is labelled but the east side does not join, so it does not matter
      { x: 2, y: 0, center: 'tall', bits: { n: 'tall', ne: 'tall' } },
    ])
    const [group] = autotilePatterns(s)
    const lone = group.patterns.find((p) => Object.keys(p.bits).length === 0)!
    expect(lone.tiles.map((t) => t.x)).toEqual([0, 1])
    const north = group.patterns.find((p) => Object.keys(p.bits).join() === 'n')!
    expect(north.tiles.map((t) => t.x)).toEqual([2])
    expect(group.missing).toBe(45)
  })

  it('labels a tile exactly as a pattern, keeping its weight', () => {
    const s = set('sides', ['trail'], [{ x: 3, y: 1, center: 'trail', bits: { n: 'trail', e: 'trail' }, weight: 0.25 }])
    const next = applyPattern(s, 3, 1, { center: 'trail', bits: { s: 'trail' } })
    expect(next.tiles).toEqual([{ x: 3, y: 1, center: 'trail', bits: { s: 'trail' }, weight: 0.25 }])
    expect(applyPattern(s, 0, 0, { center: 'trail', bits: {} }).tiles).toHaveLength(2)
  })

  it('the demo meadow tileset is complete: no pattern missing', () => {
    const raw = JSON.parse(readFileSync(resolve(process.cwd(), '../project/tilesets/Outside/meadow.json'), 'utf8'))
    for (const s of cleanAutotileSets(raw.autotiles)) for (const g of autotilePatterns(s)) expect([s.name, g.missing]).toEqual([s.name, 0])
  })
})

describe('part shapes', () => {
  it('draws the middle as a square, the corners of a joined set as quarter discs, a Corners set as rounded quarters', () => {
    expect(partShape('blob', 'center', 30)).toBe('M10,10 h10 v10 h-10 Z')
    expect(partShape('blob', 'nw', 30)).toBe('M0,0 L10,0 A10,10 0 0 1 0,10 Z')
    expect(partShape('blob', 'se', 30)).toBe('M30,30 L20,30 A10,10 0 0 1 30,20 Z')
    expect(partShape('corners', 'nw', 32)).toBe('M0,0 L16,0 L16,8.8 A7.2,7.2 0 0 1 8.8,16 L0,16 Z')
    expect(partShape('corners', 'se', 32)).toBe('M32,32 L16,32 L16,23.2 A7.2,7.2 0 0 1 23.2,16 L32,16 Z')
  })
})
