import { describe, expect, it } from 'vitest'
import type { TilesetData } from '@/types/editor'
import type { TerrainNode } from '../../../shared/sceneTree'
import { planKindsToTiles, terrainAsTileLayer } from './terrainToTiles'

const ts = (fileName: string, tiles?: TilesetData['tiles']): TilesetData => ({ name: fileName, fileName, folderPath: 'Outside', dataUrl: 'data:,', tiles })

describe('move kinds to the tiles', () => {
  it('writes each kind into its tile\'s ground data, keeping the tile\'s other data', () => {
    const plan = planKindsToTiles(
      { kinds: { 'meadow.png:1,0': 'tall grass', 'meadow.png:2,3': 'water', 'cave.png:0,0': 'ice' } },
      [ts('meadow.png', { '1,0': { probability: 2 } }), ts('cave.png')],
    )
    expect(plan.moved).toBe(3)
    expect(plan.tilesets.map((t) => [t.tileset.fileName, t.tiles])).toEqual([
      ['meadow.png', { '1,0': { probability: 2, data: { ground: 'tall grass' } }, '2,3': { data: { ground: 'water' } } }],
      ['cave.png', { '0,0': { data: { ground: 'ice' } } }],
    ])
  })

  it('keeps a ground a tile already has, says so, and skips kinds of missing tilesets', () => {
    const plan = planKindsToTiles(
      { kinds: { 'meadow.png:1,0': 'tall grass', 'meadow.png:2,0': 'sand', 'gone.png:0,0': 'lava' } },
      [ts('meadow.png', { '1,0': { data: { ground: 'grass' } }, '2,0': { data: { ground: 'sand' } } })],
    )
    expect(plan).toMatchObject({ moved: 0, tilesets: [], conflicts: [{ key: 'meadow.png:1,0', kept: 'grass', dropped: 'tall grass' }], missing: ['gone.png:0,0'] })
  })

  it('makes the node an ordinary TileMapLayer with the same tiles', () => {
    const node: TerrainNode = { id: 't', name: 'Terrain', type: 'terrain', data: { '0': { tilesetId: 'meadow.png', x: 1, y: 0 } }, kinds: { 'meadow.png:1,0': 'tall grass' }, z: 2 }
    expect(terrainAsTileLayer(node)).toEqual({ id: 't', name: 'Terrain', type: 'tile', data: { '0': { tilesetId: 'meadow.png', x: 1, y: 0 } }, z: 2 })
  })
})
