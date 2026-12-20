import { describe, expect, it } from 'vitest'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import type { EditorMap, TilesetInfo } from '../../../shared/mapTypes'
import { FLIP_D, FLIP_H, FLIP_V, exportTileset, gidOf } from '../../../shared/tileExport'
import { validateTiledMap } from '../../../shared/mapSchema'

// 4 x 2 tiles of 32 px
const garden: TilesetInfo = {
  name: 'garden',
  fileName: 'garden.png',
  width: 128,
  height: 64,
  tiles: {
    '0,0': { alternatives: [{ id: 1, flipH: true }, { id: 2, flipV: true, transpose: true, modulate: '#ff0000' }], modulate: '#00ff00' },
    '1,0': { collision: 'full', data: { ground: 'sand', slow: true } },
    '2,0': { size: { w: 2, h: 2 }, collision: { polygons: [[{ x: 0, y: 32 }, { x: 64, y: 32 }, { x: 64, y: 64 }]] } },
    '0,1': { animation: { frames: 2, columns: 0, fps: 4, mode: 'random' } },
    '1,1': { origin: { x: 0, y: 32 }, ySortOrigin: 8 },
  },
}

const map = (cells: Record<string, { x: number; y: number; alt?: number }>, layer: Record<string, unknown> = {}): EditorMap =>
  ({
    name: 'm',
    width: 4,
    height: 3,
    schemaVersion: 12,
    nodes: [{ id: 't', type: 'tile', name: 'ground', data: Object.fromEntries(Object.entries(cells).map(([k, c]) => [k, { tilesetId: 'garden.png', ...c }])), children: [], ...layer }],
  }) as unknown as EditorMap

const layerNamed = (tiled: ReturnType<typeof convertEditorMapToTiled>, name: string) => tiled.layers.find((l) => l.name === name)
const prop = (props: { name: string; value: unknown }[] | undefined, name: string) => props?.find((p) => p.name === name)?.value

describe('exportTileset', () => {
  it('writes a 16 px atlas as 32 px tiles the game scales, with margins and separations scaled too', () => {
    const t = exportTileset({ name: 'small', fileName: 'small.png', width: 66, height: 33, atlas: { tileSize: { w: 16, h: 16 }, margin: { x: 1, y: 1 }, separation: { x: 0, y: 0 } } }, 5)
    expect(t).toMatchObject({ firstgid: 5, columns: 4, tilecount: 8, tilewidth: 32, tileheight: 32, imagewidth: 132, imageheight: 66, margin: 2, spacing: 0 })
    expect(t.properties).toEqual([{ name: 'scaleX', type: 'float', value: 2 }, { name: 'scaleY', type: 'float', value: 2 }])
  })

  it('writes animations (frames to the right) and custom data as Tiled tiles', () => {
    const t = exportTileset(garden, 1)
    expect(t.tiles).toEqual([
      { id: 1, properties: [{ name: 'ground', type: 'string', value: 'sand' }, { name: 'slow', type: 'bool', value: true }] },
      { id: 4, animation: [{ tileid: 4, duration: 250 }, { tileid: 5, duration: 250 }], properties: [{ name: 'animationMode', type: 'string', value: 'random' }] },
    ])
    expect(t.properties).toBeUndefined()
  })
})

describe('tiles in an exported map', () => {
  it('alternatives are flip bits, tints a layer property', () => {
    const tiled = convertEditorMapToTiled(map({ 0: { x: 0, y: 0 }, 1: { x: 0, y: 0, alt: 1 }, 2: { x: 0, y: 0, alt: 2 } }), [garden])
    const data = layerNamed(tiled, 'ground')!.data!
    expect(data.slice(0, 3)).toEqual([1, (1 | FLIP_H) >>> 0, (1 | FLIP_V | FLIP_D) >>> 0])
    expect(data.slice(0, 3).map(gidOf)).toEqual([1, 1, 1])
    expect(JSON.parse(String(prop(layerNamed(tiled, 'ground')!.properties, 'tileTints')))).toEqual({ 0: '#00ff00', 1: '#00ff00', 2: '#ff0000' })
    expect(validateTiledMap(tiled).ok).toBe(true)
  })

  it('a big tile is a picture above its layer, its gid kept for its data; its polygon is collision; a solid tile makes the collision layer', () => {
    // the 2x2 tile painted at (0, 2): drawn up from its cell; the solid tile at (3, 0)
    const tiled = convertEditorMapToTiled(map({ 8: { x: 2, y: 0 }, 3: { x: 1, y: 0 } }), [garden])
    const names = tiled.layers.map((l) => l.name)
    expect(names).toEqual(['ground (tiles)', 'ground', 'collision', 'tile collision'])
    const ground = layerNamed(tiled, 'ground')!
    expect(ground.data![8]).toBe(0)
    expect(JSON.parse(String(prop(ground.properties, 'hiddenGids')))).toEqual({ 8: 3 })
    const [picture] = layerNamed(tiled, 'ground (tiles)')!.objects!
    expect(picture).toMatchObject({ type: 'image', x: 32, y: 96 })
    expect(Object.fromEntries(picture.properties!.map((p) => [p.name, p.value]))).toEqual({ tileset: 'garden', cropX: 64, cropY: 0, cropW: 64, cropH: 64, originY: 1 })
    expect(prop(layerNamed(tiled, 'ground (tiles)')!.properties, 'kind')).toBe('image')
    const collision = layerNamed(tiled, 'collision')!
    expect(collision.data![3]).toBeGreaterThan(0)
    expect(collision.data!.filter(Boolean)).toHaveLength(1)
    expect(layerNamed(tiled, 'tile collision')!.objects![0]).toMatchObject({ x: 0, y: 64, polygon: [{ x: 0, y: 0 }, { x: 64, y: 0 }, { x: 64, y: 32 }] })
    expect(validateTiledMap(tiled).ok).toBe(true)
  })

  it('a polygon turns with the alternative painted (transpose, then the flips)', () => {
    const fence: TilesetInfo = { ...garden, tiles: { '0,0': { collision: { polygons: [[{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 8 }]] }, alternatives: [{ id: 1, transpose: true, flipH: true }] } } }
    const tiled = convertEditorMapToTiled(map({ 0: { x: 0, y: 0, alt: 1 } }), [fence])
    // turned 90° clockwise: the strip along the top becomes one along the right side
    expect(layerNamed(tiled, 'tile collision')!.objects![0]).toMatchObject({ x: 32, y: 0, polygon: [{ x: 0, y: 0 }, { x: 0, y: 32 }, { x: -8, y: 32 }] })
  })

  it('a layer with Collision off leaves its tiles\' collision out', () => {
    const tiled = convertEditorMapToTiled(map({ 3: { x: 1, y: 0 } }, { collisionEnabled: false }), [garden])
    expect(tiled.layers.map((l) => l.name)).toEqual(['ground'])
  })

  it('a y-sorted layer draws every tile as a picture that sorts by its cell bottom plus its y-sort origin', () => {
    const tiled = convertEditorMapToTiled(map({ 0: { x: 0, y: 0 }, 5: { x: 1, y: 1 } }, { ySort: true }), [garden])
    const pictures = layerNamed(tiled, 'ground (tiles)')!.objects!
    expect(pictures).toHaveLength(2)
    expect(layerNamed(tiled, 'ground')!.data!.filter(Boolean)).toEqual([])
    // (1, 1) with the texture origin y + 32: drawn from y 64 to 96, sorting at 64 + 8
    const shifted = pictures.find((p) => p.name === 'garden 1,1')!
    expect(shifted).toMatchObject({ x: 48, y: 72 })
    expect(prop(shifted.properties, 'originY')).toBe(0.25)
    expect(pictures.every((p) => prop(p.properties, 'ySort') === true)).toBe(true)
  })
})

describe('a TileMapLayer\'s own Y Sort', () => {
  it('survives loading a schema 12 map (it is not the old y-sort boolean)', async () => {
    const { typedNodes } = await import('../../../shared/sceneTreeMigrate')
    const nodes = typedNodes([{ id: 't', type: 'tile', name: 'trees', ySort: true, data: {}, children: [] }], 12)
    expect(nodes[0]).toMatchObject({ type: 'tile', ySort: true })
  })

  it('is a valid map (and its Collision switch too)', async () => {
    const { validateEditorMap } = await import('../../../shared/mapSchema')
    expect(validateEditorMap(map({ 0: { x: 0, y: 0 } }, { ySort: true, collisionEnabled: false }), { tilesets: [garden] }).errors).toEqual([])
    expect(validateEditorMap(map({ 0: { x: 0, y: 0 } }, { ySort: 'yes' }), { tilesets: [garden] }).errors).toEqual([expect.stringContaining('ySort must be true or false')])
  })
})
