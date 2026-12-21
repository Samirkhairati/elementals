import { describe, expect, it } from 'vitest'
import type { AutotileSet } from '../../../shared/autotile'
import { tileDrawBox, type TileData } from '../../../shared/tileset'
import { hangWalls, wallsDrawnUp } from './autotileWalls'

const G = 'grass'
const set: AutotileSet = {
  id: 's', name: 'Cliff', mode: 'blob', terrains: [{ id: G, name: 'Grass', color: '#4caf50' }],
  tiles: [
    { x: 0, y: 0, center: G, bits: { n: G, e: G, w: G } }, // a bottom edge
    { x: 1, y: 0, center: G, bits: { n: G, e: G, w: G } }, // another, already hung
    { x: 2, y: 0, center: G, bits: { s: G } }, // a top edge that stands up (a bush)
    { x: 3, y: 0, center: G, bits: { n: G } }, // one cell
  ],
}
const tall: TileData = { size: { w: 1, h: 2 } }
const tiles: Record<string, TileData> = { '0,0': { ...tall, origin: { x: 3, y: -8 }, z: 1 }, '1,0': { ...tall, origin: { x: 0, y: 32 } }, '2,0': tall }

describe('walls of a terrain set', () => {
  it('finds the tall bottom edges that cover the row above', () => {
    expect(wallsDrawnUp(set, tiles)).toEqual(['0,0'])
    expect(wallsDrawnUp({ ...set, mode: 'corners', tiles: [{ x: 0, y: 0, bits: { nw: G, ne: G } }, { x: 2, y: 0, bits: { nw: G, ne: G, sw: G, se: G } }] }, tiles)).toEqual(['0,0'])
  })

  it('hangs them: the top cell on the painted cell, everything else of the tile kept', () => {
    const next = hangWalls(tiles, ['0,0'])
    expect(next['0,0']).toEqual({ ...tall, origin: { x: 3, y: 32 }, z: 1 })
    expect(tileDrawBox(next['0,0'], 5, 5).y).toBe(5 * 32)
    expect(next['2,0']).toBe(tiles['2,0'])
    expect(wallsDrawnUp(set, next)).toEqual([])
  })
})
