import { describe, it, expect } from 'vitest'
import {
  DEFAULT_ATLAS,
  animationFrame,
  atlasCellAt,
  atlasGrid,
  atlasRect,
  atlasScale,
  cleanAtlas,
  cleanTileData,
  cleanTiles,
  betterCellSize,
  cleanTilesetMeta,
  paintsAt,
  cleanTilesetSettings,
  dataLayersOf,
  mergeTiles,
  nextAlternativeId,
  patchTileData,
  tileDataValue,
  tileDrawBox,
  tileOwnerAt,
} from '../../../shared/tileset'

describe('tileset metadata', () => {
  it('reads old metadata as the defaults: a 32 px grid, no tile data', () => {
    expect(cleanTilesetMeta({ name: 'grass', autotiles: [] })).toEqual({ atlas: DEFAULT_ATLAS, tiles: {} })
    expect(cleanAtlas({ tileSize: { w: 16, h: 16 }, margin: { x: 1, y: -2 }, separation: { x: 2, y: 2 } })).toEqual({
      tileSize: { w: 16, h: 16 },
      margin: { x: 1, y: 0 },
      separation: { x: 2, y: 2 },
    })
  })

  it('keeps only what differs from the defaults in a tile', () => {
    expect(cleanTileData({ size: { w: 1, h: 1 }, probability: 1, modulate: '#FFFFFF', z: 0 })).toBeUndefined()
    expect(
      cleanTileData({
        size: { w: 2, h: 3 },
        origin: { x: 0, y: 32 },
        modulate: '#FF0000',
        probability: 0.25,
        collision: { polygons: [[{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 16, y: 32 }], [{ x: 1, y: 1 }]] },
        animation: { frames: 4, fps: 8 },
        data: { ground: 'sand', slow: true, '': 'x' },
        alternatives: [{ id: 2, flipH: true }, { id: 1, transpose: true, modulate: '#00ff00' }, { id: 2 }, { id: 0 }],
      }),
    ).toEqual({
      size: { w: 2, h: 3 },
      origin: { x: 0, y: 32 },
      modulate: '#ff0000',
      probability: 0.25,
      collision: { polygons: [[{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 16, y: 32 }]] },
      animation: { frames: 4, columns: 0, fps: 8, mode: 'loop' },
      data: { ground: 'sand', slow: true },
      alternatives: [{ id: 1, transpose: true, modulate: '#00ff00' }, { id: 2, flipH: true }],
    })
    expect(cleanTileData({ collision: 'full' })).toEqual({ collision: 'full' })
  })

  it('never lets tiles overlap: covered cells are dropped, a later big tile loses its size', () => {
    // a cell inside a footprint is no tile of its own
    expect(cleanTiles({ '0,0': { size: { w: 2, h: 2 } }, '1,1': { z: 2 }, bad: { z: 1 } })).toEqual({ '0,0': { size: { w: 2, h: 2 } } })
    // (1,0) covers (1,1); (0,1) would cover it too
    expect(cleanTiles({ '1,0': { size: { w: 1, h: 2 } }, '0,1': { size: { w: 2, h: 1 }, z: 2 } })).toEqual({ '1,0': { size: { w: 1, h: 2 } }, '0,1': { z: 2 } })
  })
})

describe('atlas geometry', () => {
  const atlas = cleanAtlas({ tileSize: { w: 16, h: 16 }, margin: { x: 1, y: 1 }, separation: { x: 1, y: 1 } })

  it('cuts the picture by tile size, margin and separation', () => {
    expect(atlasGrid(atlas, 1 + 16 * 4 + 3, 1 + 16 * 2 + 1)).toEqual({ cols: 4, rows: 2 })
    expect(atlasRect(atlas, 2, 1)).toEqual({ x: 35, y: 18, w: 16, h: 16 })
    expect(atlasRect(atlas, 0, 0, { w: 2, h: 2 })).toEqual({ x: 1, y: 1, w: 33, h: 33 })
    expect(atlasCellAt(atlas, 35, 18)).toEqual({ x: 2, y: 1 })
    expect(atlasCellAt(atlas, 17, 5)).toBeNull()
    expect(atlasScale(atlas)).toEqual({ x: 2, y: 2 })
  })

  it('draws a big tile up from the painted cell, moved by its texture origin', () => {
    expect(tileDrawBox(undefined, 3, 4)).toEqual({ x: 96, y: 128, w: 32, h: 32 })
    expect(tileDrawBox({ size: { w: 2, h: 2 } }, 3, 4)).toEqual({ x: 96, y: 96, w: 64, h: 64 })
    // a tall cliff edge whose wall face hangs one cell below
    expect(tileDrawBox({ size: { w: 1, h: 2 }, origin: { x: 0, y: 32 } }, 0, 0)).toEqual({ x: 0, y: 0, w: 32, h: 64 })
  })

  it('finds the big tile a covered cell belongs to', () => {
    const tiles = { '1,1': { size: { w: 2, h: 2 } } }
    expect(tileOwnerAt(tiles, 2, 2)).toMatchObject({ x: 1, y: 1 })
    expect(tileOwnerAt(tiles, 3, 2)).toEqual({ x: 3, y: 2, data: undefined })
  })

  it('steps an animation through its frames, wrapping by columns', () => {
    const data = { animation: { frames: 4, columns: 2, fps: 2, mode: 'loop' as const } }
    expect(animationFrame(data, 0, 0, 0)).toEqual({ x: 0, y: 0 })
    expect(animationFrame(data, 0, 0, 500)).toEqual({ x: 1, y: 0 })
    expect(animationFrame(data, 0, 0, 1000)).toEqual({ x: 0, y: 1 })
    expect(animationFrame(data, 0, 0, 2000)).toEqual({ x: 0, y: 0 })
    expect(animationFrame({ animation: { ...data.animation, mode: 'random' } }, 0, 0, 0, 3)).toEqual({ x: 1, y: 1 })
  })
})

describe('editing tiles', () => {
  it('merges cells into one tile and drops what was inside', () => {
    const tiles = { '0,0': { z: 1 }, '1,0': { z: 2 }, '3,3': { z: 3 } }
    expect(mergeTiles(tiles, 0, 0, 2, 2)).toEqual({ '0,0': { z: 1, size: { w: 2, h: 2 } }, '3,3': { z: 3 } })
    expect(mergeTiles(mergeTiles(tiles, 0, 0, 2, 2), 0, 0, 1, 1)).toEqual({ '0,0': { z: 1 }, '3,3': { z: 3 } })
  })

  it('patches the owner of a covered cell and removes cleared fields', () => {
    const tiles = { '0,0': { size: { w: 2, h: 1 }, z: 4 } }
    expect(patchTileData(tiles, 1, 0, { z: undefined, modulate: '#112233' })).toEqual({ '0,0': { size: { w: 2, h: 1 }, modulate: '#112233' } })
    expect(patchTileData({ '0,0': { z: 4 } }, 0, 0, { z: undefined })).toEqual({})
  })

  it('reads custom data, an alternative overriding its tile', () => {
    const data = { data: { ground: 'grass' }, alternatives: [{ id: 1, data: { ground: 'flowers' } }, { id: 3 }] }
    expect(tileDataValue(data, undefined, 'ground')).toBe('grass')
    expect(tileDataValue(data, 1, 'ground')).toBe('flowers')
    expect(tileDataValue(data, 3, 'ground')).toBe('grass')
    expect(nextAlternativeId(data)).toBe(4)
    expect(nextAlternativeId(undefined)).toBe(1)
  })
})

describe('tileset settings', () => {
  it('keeps the built-in ground layer first and cleans layers and patterns', () => {
    const settings = cleanTilesetSettings({
      customData: [{ name: 'slow', type: 'bool' }, { name: 'ground', type: 'int' }, { name: 'slow', type: 'int' }, { name: 'cost', type: 'nope' }],
      patterns: [
        { id: 'p1', name: 'Hut', size: { w: 2, h: 1 }, cells: { '0,0': { tilesetId: 'a.png', x: 1, y: 2, alt: 1 }, '5,0': { tilesetId: 'a.png', x: 0, y: 0 } } },
        { id: 'p2', size: { w: 1, h: 1 }, cells: {} },
      ],
    })
    expect(dataLayersOf(settings).map((l) => `${l.name}:${l.type}`)).toEqual(['ground:string', 'slow:bool', 'cost:string'])
    expect(settings.patterns).toEqual([{ id: 'p1', name: 'Hut', size: { w: 2, h: 1 }, cells: { '0,0': { tilesetId: 'a.png', x: 1, y: 2, alt: 1 } } }])
  })
})

describe('cell sizes of a tileset', () => {
  it('are read biggest first; all, none or nonsense = every size', () => {
    expect(cleanTilesetMeta({ cellSizes: [8, 16, 12, 'x'] }).cellSizes).toEqual([16, 8])
    for (const cellSizes of [undefined, [], [32, 16, 8], [12], 'x']) expect('cellSizes' in cleanTilesetMeta({ cellSizes })).toBe(false)
    expect([paintsAt({}, 8), paintsAt({ cellSizes: [16] }, 16), paintsAt({ cellSizes: [16] }, 32)]).toEqual([true, true, false])
  })

  it('betterCellSize: an enabled size (the tiles\' own first), or the tiles\' own while none is picked', () => {
    const atlas = { ...DEFAULT_ATLAS, tileSize: { w: 8, h: 8 } }
    expect(betterCellSize({ atlas }, 32)).toBe(8)
    expect(betterCellSize({ atlas, cellSizes: [16, 8] }, 32)).toBe(8)
    expect(betterCellSize({ cellSizes: [16, 8] }, 32)).toBe(16)
    expect(betterCellSize({ atlas, cellSizes: [32] }, 32)).toBeNull()
  })
})
