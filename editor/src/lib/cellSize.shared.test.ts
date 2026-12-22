// TileMaps with cells smaller than the map's tiles (docs/tilesets.md "Cell size"): keys, baking, drawing, painting, resizing, export.
import { describe, expect, it } from 'vitest'
import { cellAt, cellKey, cellPos, cellSizeOf, cellsPerTile } from '../../../shared/cellKeys'
import { bakeLayerCells, cellsAsOffsets, usedCells, withMapCells, withOffsetCells } from '../../../shared/sceneCells'
import { cleanAutotileSets, paintAutotile } from '../../../shared/autotile'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { validateEditorMap, validateTiledMap } from '../../../shared/mapSchema'
import { mapOfScene, sceneOfMap } from '../../../shared/mapScene'
import { solidCellBoxes } from '../../../shared/tileExport'
import { tileDrawBox } from '../../../shared/tileset'
import type { EditorMap, TilesetInfo } from '../../../shared/mapTypes'
import type { SceneNode, TileLayerNode } from '../../../shared/sceneTree'
import { layerTileGrid, usedTileRect } from './canvasExtent'
import { applyResize, resizeLoss, tileEdges } from './mapResize'
import { brushPaint, bucketFill, layerGrid } from './paintOps'
import { sampledLayers } from './layerSelection'

const T = { tilesetId: 'path.png', x: 1, y: 0 }
const ANCHOR = { x: 16, y: 32 }
const fine = (data: TileLayerNode['data'], extra: Partial<TileLayerNode> = {}): TileLayerNode => ({ id: 'f', type: 'tile', name: 'path', children: [], cellSize: 16, data, ...extra })

describe('cell keys of a finer layer', () => {
  it('counts its own cells; anything that is not 32, 16 or 8 is 32', () => {
    expect([cellSizeOf(fine({})), cellsPerTile(fine({})), cellsPerTile({ cellSize: 8 })]).toEqual([16, 2, 4])
    expect([cellSizeOf({}), cellSizeOf({ cellSize: 12 }), cellSizeOf(null)]).toEqual([32, 32, 32])
  })

  it('map cells run over twice the columns of the map', () => {
    expect(cellPos(fine({}), '21', 10)).toEqual({ col: 1, row: 1 })
    expect(cellKey(fine({}), 19, 1, 10)).toBe('39')
    expect(cellKey(fine({}), 20, 0, 10)).toBeNull()
  })

  it('offsets count from the first cell of the anchor\'s tile, half tiles included', () => {
    const at = (x: number, y: number) => fine({ '1,0': T }, { cellAnchor: { x, y } })
    expect(cellPos(at(2 * 32 + 16, 4 * 32), '1,0', 10)).toEqual({ col: 5, row: 6 })
    expect(cellPos(at(32, 32), '1,0', 10)).toEqual({ col: 2, row: 0 })
    expect(cellAt(at(48, 32), 3, 0, 10)).toBe(T)
  })
})

describe('baking and back', () => {
  it('bakes offsets into the finer grid and leaves out what is off the map', () => {
    const layer = fine({ '3,1': T, '-1,0': T, '8,0': T }, { cellAnchor: ANCHOR })
    expect(bakeLayerCells(layer, 4, 2)).toEqual({ '11': T })
    expect(usedCells(layer, 4)).toMatchObject({ minCol: -1, maxCol: 8, minRow: 0, maxRow: 1, count: 3 })
  })

  it('map cells, offsets and a level scene hold the same cells', () => {
    const nodes: SceneNode[] = [fine({ '11': T })]
    expect((withOffsetCells(nodes, 4)[0] as TileLayerNode).data).toEqual({ '3,1': T })
    expect((cellsAsOffsets(nodes, ANCHOR, 4)[0] as TileLayerNode).data).toEqual({ '3,1': T })
    expect((withMapCells(withOffsetCells(nodes, 4), 4, 2)[0] as TileLayerNode).data).toEqual({ '11': T })
    const file = sceneOfMap({ name: 'm', width: 4, height: 2, nodes })
    expect(mapOfScene('maps/m', file)?.nodes[0]).toMatchObject({ cellSize: 16, data: { '11': T } })
  })
})

describe('in the editor', () => {
  it('the grid to draw is in its own cells', () => {
    expect(layerTileGrid(fine({ '-1,3': T }, { cellAnchor: ANCHOR }), 10, 5)).toMatchObject({ col0: -1, row0: 3, cols: 1, rows: 1, cell: 16 })
    expect(layerTileGrid(fine({ '21': T }), 10, 5)).toMatchObject({ cols: 20, rows: 10, cell: 16 })
    expect(usedTileRect(fine({ '21': T }), 10, 5)).toEqual({ col0: 1, row0: 1, col1: 1, row1: 1 })
  })

  it('a tile fills its cell, its texture origin and size scaled with it', () => {
    expect(tileDrawBox(undefined, 3, 1, 16)).toEqual({ x: 48, y: 16, w: 16, h: 16 })
    expect(tileDrawBox({ size: { w: 1, h: 2 }, origin: { x: 0, y: 32 } }, 0, 0, 16)).toEqual({ x: 0, y: 0, w: 16, h: 32 })
  })

  it('brushes and fills reach every small cell of the map and stop at its edge', () => {
    const one = { width: 1, height: 1, tiles: [T] }
    const offsets = fine({}, { cellAnchor: ANCHOR })
    expect(brushPaint({}, layerGrid({ width: 2, height: 1 }, offsets), 3, 1, one, 'discontinuous', null)).toEqual({ '3,1': expect.objectContaining(T) })
    expect(Object.keys(bucketFill({}, layerGrid({ width: 2, height: 1 }, offsets), 0, 0, one, 'discontinuous', null)!)).toHaveLength(8)
    expect(Object.keys(bucketFill({}, layerGrid({ width: 2, height: 1 }, fine({})), 0, 0, one, 'discontinuous', null)!)).toHaveLength(8)
  })

  it('only layers of the active one\'s cell size are sampled together', () => {
    const coarse: TileLayerNode = { id: 'g', type: 'tile', name: 'ground', children: [] }
    expect(sampledLayers([fine({}), coarse], 'g', ['f']).map((l) => l.id)).toEqual(['g'])
  })

  it('resizing the map moves and crops it by whole tiles', () => {
    const map = { width: 4, height: 2, nodes: [fine({ '2,1': T, '7,0': T }, { cellAnchor: ANCHOR })] as SceneNode[] }
    const cut = tileEdges({ left: -1, top: 0, right: -1, bottom: 0 })
    expect(resizeLoss(map, cut).tiles).toBe(1)
    const [layer] = applyResize(map, cut).nodes as TileLayerNode[]
    expect(Object.keys(layer.data!).map((k) => cellPos(layer, k, 2))).toEqual([{ col: 0, row: 1 }])
  })
})

describe('export', () => {
  const path: TilesetInfo = { name: 'path', fileName: 'path.png', width: 64, height: 32, atlas: { tileSize: { w: 16, h: 16 }, margin: { x: 0, y: 0 }, separation: { x: 0, y: 0 } }, tiles: { '1,0': { collision: 'full' }, '2,0': { ySortOrigin: 8, origin: { x: 0, y: 8 } } } }
  const map = (nodes: SceneNode[]): EditorMap => ({ name: 'm', width: 2, height: 2, schemaVersion: 12, nodes }) as unknown as EditorMap
  const plain = { tilesetId: 'path.png', x: 0, y: 0 }

  it('writes a finer tile layer, and its tileset once per cell size with gids of its own', () => {
    const tiled = convertEditorMapToTiled(map([fine({ '5': plain }), { id: 'g', type: 'tile', name: 'ground', data: { '3': plain }, children: [] } as SceneNode]), [path])
    const [big, small] = tiled.tilesets.filter((t) => t.name.startsWith('path'))
    expect(big).toMatchObject({ name: 'path', firstgid: 1, tilewidth: 32, properties: [{ name: 'scaleX', type: 'float', value: 2 }, { name: 'scaleY', type: 'float', value: 2 }] })
    expect(small).toMatchObject({ name: 'path@16', firstgid: 9, tilewidth: 16, tileheight: 16, imagewidth: 64, properties: [{ name: 'texture', type: 'string', value: 'path' }] })
    const layer = tiled.layers.find((l) => l.name === 'path')!
    expect(layer).toMatchObject({ width: 4, height: 4, properties: expect.arrayContaining([{ name: 'cellSize', type: 'int', value: 16 }]) })
    expect(layer.data!.flatMap((gid, i) => (gid ? [[i, gid]] : []))).toEqual([[5, 9]])
    expect(tiled.layers.find((l) => l.name === 'ground')).toMatchObject({ width: 2, height: 2, data: [0, 0, 0, 1] })
    expect(validateTiledMap(tiled).errors).toEqual([])
  })

  it('solid small tiles become boxes, not whole collision tiles', () => {
    const tiled = convertEditorMapToTiled(map([fine({ '5': T, '6': T })]), [path])
    expect(tiled.layers.find((l) => l.name === 'collision')?.data?.some(Boolean) ?? false).toBe(false)
    const shapes = tiled.layers.find((l) => l.name === 'tile collision')!.objects!
    expect(shapes).toHaveLength(1)
    const [s] = shapes
    const points = (s.polygon ?? []).map((p) => [s.x + p.x, s.y + p.y])
    expect([Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))]).toEqual([16, 16, 48, 32])
  })

  it('a moved small tile is drawn as a picture of the same picture, at its size', () => {
    const tiled = convertEditorMapToTiled(map([fine({ '5': { ...plain, x: 2 } })]), [path])
    const [picture] = tiled.layers.find((l) => l.name === 'path (tiles)')!.objects!
    expect(picture).toMatchObject({ x: 24, y: 36 })
    expect(picture.properties).toEqual(expect.arrayContaining([{ name: 'tileset', type: 'string', value: 'path@16' }, { name: 'cropW', type: 'float', value: 16 }].map((p) => expect.objectContaining({ name: p.name, value: p.value }))))
  })

  it('merges solid cells into few boxes', () => {
    expect(solidCellBoxes(new Set(['0,0', '1,0', '0,1', '1,1', '3,0']), 16)).toEqual([
      [{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 32 }, { x: 0, y: 32 }],
      [{ x: 48, y: 0 }, { x: 64, y: 0 }, { x: 64, y: 16 }, { x: 48, y: 16 }],
    ])
  })

  it('is validated: a wrong size, a cell past the finer grid', () => {
    expect(validateEditorMap(map([fine({ '15': T })])).errors).toEqual([])
    expect(validateEditorMap(map([fine({ '16': T })])).errors.join()).toMatch(/out of range \(map has 16 cells\)/)
    expect(validateEditorMap(map([{ ...fine({}), cellSize: 12 } as unknown as SceneNode])).errors.join()).toMatch(/cellSize must be one of 32, 16, 8/)
  })
})

describe('terrains', () => {
  it('join on the small cells like on tiles (the solver only sees columns and rows)', () => {
    const [set] = cleanAutotileSets([{ id: 's', name: 's', mode: 'sides', terrains: [{ id: 'a', name: 'a', color: '#ffffff' }], tiles: [
      { x: 0, y: 0, center: 'a', bits: {} },
      { x: 1, y: 0, center: 'a', bits: { e: 'a' } },
      { x: 2, y: 0, center: 'a', bits: { w: 'a' } },
    ] }])
    const layer = fine({}, { cellAnchor: ANCHOR })
    const writes = paintAutotile({ set, tilesetId: 'path.png', terrain: 'a', cells: [{ x: 3, y: 0 }, { x: 4, y: 0 }], read: (x, y) => cellAt(layer, x, y, 4), random: () => 0 })
    expect(writes.map((w) => [w.x, w.tile?.x])).toEqual([[3, 1], [4, 2]])
  })
})
