import { describe, expect, it } from 'vitest'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import type { EditorMap, TilesetInfo } from '../../../shared/mapTypes'
import { cleanTileData } from '../../../shared/tileset'
import { cleanTileMovement, slopeY, turnTileMovement, type MovementAt, type TileMovement } from '../../../shared/tileMovement'

const slope = (up: 'left' | 'right', rise = 32): TileMovement => ({ kind: 'slope', up, rise })

describe('a tile\'s movement', () => {
  it('is cleaned with the tile\'s data', () => {
    expect(cleanTileData({ movement: { kind: 'slope', up: 'left', rise: 500, speed: 0.8, x: 1 } })).toEqual({ movement: { kind: 'slope', up: 'left', rise: 96, speed: 0.8 } })
    expect(cleanTileMovement({ kind: 'slope' })).toEqual(slope('right'))
    expect(cleanTileMovement({ kind: 'ledge', hop: 'sideways' })).toEqual({ kind: 'ledge', hop: 'down' })
    expect(cleanTileMovement({ kind: 'climb', speed: 1 })).toEqual({ kind: 'climb' })
    expect(cleanTileMovement({ kind: 'fly' })).toBeUndefined()
  })

  it('turns with a flipped or turned copy of the tile', () => {
    expect(turnTileMovement(slope('left'), { flipH: true })).toEqual(slope('right'))
    expect(turnTileMovement(slope('left'), { flipH: true, flipV: true })).toEqual(slope('left'))
    expect(turnTileMovement(slope('left', 16), { transpose: true })).toEqual(slope('left', 64))
    // turned 90° clockwise: hopping down becomes hopping left
    expect(turnTileMovement({ kind: 'ledge', hop: 'down' }, { transpose: true, flipH: true })).toEqual({ kind: 'ledge', hop: 'left' })
    expect(turnTileMovement({ kind: 'ledge', hop: 'right' }, { flipH: true })).toEqual({ kind: 'ledge', hop: 'left' })
  })
})

describe('the way over slopes', () => {
  // a staircase going down to the right: the high ground's row 1 ends at x 64, then cells (2,2) (3,3)
  const stairs: MovementAt = (x, y) => (['2,2', '3,3'].includes(`${Math.floor(x / 32)},${Math.floor(y / 32)}`) ? slope('left') : undefined)

  it('goes down the stairs and ends on the low ground', () => {
    expect(slopeY(stairs, 40, 64, 64)).toBe(64)
    expect(slopeY(stairs, 40, 64, 80)).toBe(80)
    expect(slopeY(stairs, 40, 64, 200)).toBe(128)
  })

  it('back up ends exactly where it began, whatever the steps', () => {
    for (const step of [0.7, 2.6, 5, 33]) {
      let x = 40
      let y = 64
      while (x < 150) [x, y] = [x + step, slopeY(stairs, x, y, x + step)]
      expect(y).toBeCloseTo(128, 3)
      while (x > 40) [x, y] = [x - step, slopeY(stairs, x, y, x - step)]
      expect(y).toBeCloseTo(64, 2)
    }
  })

  it('a gentle slope rises half as much', () => {
    expect(slopeY(() => slope('right', 16), 0, 100, 32)).toBe(84)
  })
})

describe('movement in an exported map', () => {
  const ts: TilesetInfo = {
    name: 't',
    fileName: 't.png',
    width: 128,
    height: 64,
    tiles: {
      '0,0': { movement: { kind: 'slope', up: 'left', rise: 32 }, alternatives: [{ id: 1, flipH: true }] },
      '1,0': { movement: { kind: 'ledge', hop: 'down' } },
      '2,0': { size: { w: 2, h: 2 }, movement: { kind: 'climb' } },
      '0,1': { origin: { x: 0, y: 32 }, movement: { kind: 'climb' } },
    },
  }
  const exported = (cells: Record<string, { x: number; y: number; alt?: number }>, layer: Record<string, unknown> = {}) => {
    const map = { name: 'm', width: 4, height: 3, schemaVersion: 12, nodes: [{ id: 't', type: 'tile', name: 'ground', children: [], data: Object.fromEntries(Object.entries(cells).map(([k, c]) => [k, { tilesetId: 't.png', ...c }])), ...layer }] } as unknown as EditorMap
    const tiled = convertEditorMapToTiled(map, [ts])
    const moves = tiled.layers.find((l) => l.name === 'ground')?.properties?.find((p) => p.name === 'moves')?.value
    return { tiled, moves: moves === undefined ? undefined : JSON.parse(String(moves)) }
  }

  it('is a value per cell, flipped with the tile', () => {
    expect(exported({ 0: { x: 0, y: 0 }, 1: { x: 0, y: 0, alt: 1 }, 5: { x: 0, y: 0 } }).moves).toEqual({ kinds: [slope('left'), slope('right')], cells: { 0: 0, 1: 1, 5: 0 } })
  })

  it('covers every cell of a big tile, and where a shifted one is drawn', () => {
    // 2x2 painted at (0, 2): cells of rows 1 and 2; the shifted one at (3, 0) is drawn on (3, 1)
    expect(Object.keys(exported({ 8: { x: 2, y: 0 }, 3: { x: 0, y: 1 } }).moves.cells).map(Number).sort((a, b) => a - b)).toEqual([4, 5, 7, 8, 9])
  })

  it('a ledge is solid by itself; a TileMap with Collision off moves nobody', () => {
    const ledge = exported({ 6: { x: 1, y: 0 } })
    expect(ledge.tiled.layers.find((l) => l.name === 'collision')!.data!.map((g, i) => (g ? i : -1)).filter((i) => i >= 0)).toEqual([6])
    const off = exported({ 6: { x: 1, y: 0 } }, { collisionEnabled: false })
    expect(off.moves).toBeUndefined()
    expect(off.tiled.layers.some((l) => l.name === 'collision')).toBe(false)
  })
})
