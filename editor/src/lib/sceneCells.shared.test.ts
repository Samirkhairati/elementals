/* eslint-disable @typescript-eslint/no-explicit-any -- loose fixtures on purpose */
// Tiles in scenes (shared/sceneCells.ts, docs/scripting-v2-plan.md S3): a scene's TileMap and StaticBody cells are offsets from
// their cellAnchor's tile; an instance carries them to its own tile and the export paints them into the map.
import { describe, expect, it } from 'vitest'
import { anchorTile, isOffsetCellKey } from '../../../shared/cellKeys'
import { bakeCells, bakeLayerCells, cellsAsOffsets, layerCells, usedCells } from '../../../shared/sceneCells'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { expandInstance, type SceneResolver } from '../../../shared/sceneInstance'
import { sceneFromNode, type SceneFile } from '../../../shared/scenes'
import { translateSubtree, walk, type InstanceNode, type SceneNode } from '../../../shared/sceneTree'

const tile = (x: number) => ({ tilesetId: 'outside.png', x, y: 0 })
const wall = (group = 'wt') => ({ tilesetId: '__collision__', x: 0, y: 0, group })

/** A hut: floor tiles around the origin and a wall cell one tile right of it. */
const hut = (): SceneNode =>
  ({
    id: 'hut',
    type: 'group',
    name: 'Hut',
    x: 0,
    y: 0,
    children: [
      { id: 'floor', type: 'tile', name: 'Floor', cellAnchor: { x: 0, y: 0 }, data: { '0,0': tile(1), '-1,0': tile(2), '0,-1': tile(3) }, children: [] },
      { id: 'walls', type: 'collision', name: 'StaticBody', cellAnchor: { x: 0, y: 0 }, data: { '1,0': wall() }, children: [{ id: 'wt', type: 'collisionTiles', name: 'Tiles' }] },
    ],
  }) as any

const scenes: Record<string, SceneFile> = {
  'props/hut': { schemaVersion: 12, kind: 'node', root: hut() },
  // a camp: a hut two tiles left of its origin
  'props/camp': { schemaVersion: 12, kind: 'node', root: { id: 'camp', type: 'group', name: 'Camp', x: 0, y: 0, children: [{ id: 'h', type: 'instance', name: 'Hut', scene: 'props/hut', x: -64, y: 0 }] } as any },
}
const resolve: SceneResolver = (id) => scenes[id]
const at = (col: number, row: number) => ({ x: col * 32 + 16, y: (row + 1) * 32 })

describe('cells', () => {
  it('offset keys, the tile of an anchor (the nearest one off the grid)', () => {
    expect(isOffsetCellKey('-1,2')).toBe(true)
    expect(isOffsetCellKey('12')).toBe(false)
    expect(anchorTile(at(3, 4))).toEqual({ col: 3, row: 4 })
    expect(anchorTile({ x: 3 * 32 + 20, y: 5 * 32 + 10 })).toEqual({ col: 3, row: 4 })
    expect(anchorTile({ x: 0, y: 0 })).toEqual({ col: 0, row: -1 })
  })

  it('bakes offsets into map cells from the anchor tile, leaving out what falls off the map', () => {
    const layer = { data: { '0,0': tile(1), '-1,0': tile(2), '0,-1': tile(3), '9,9': tile(4) }, cellAnchor: at(0, 1) }
    expect(bakeLayerCells(layer, 5, 5)).toEqual({ 5: tile(1), 0: tile(3) })
    const plain = { data: { 7: tile(1) } }
    expect(bakeLayerCells(plain, 5, 5)).toBe(plain.data)
    // cached per layer and size
    expect(layerCells(layer, 5, 5)).toBe(layerCells(layer, 5, 5))
    expect(layerCells(plain, 5, 5)).toBe(plain.data)
  })

  it('a moved tree carries its anchor; a map branch saved as a scene gets offsets (and back again)', () => {
    const moved = translateSubtree(hut(), 64, 32)
    const floor = walk([moved]).find((e) => e.node.id === 'floor')!.node as any
    expect(floor.cellAnchor).toEqual({ x: 64, y: 32 })
    expect(floor.data).toEqual((hut() as any).children[0].data)
    // A branch of a 10-wide map at tile (4, 2), its TileMap painted with map cells.
    const branch = { id: 'b', type: 'group', name: 'B', ...at(4, 2), children: [{ id: 'f', type: 'tile', name: 'F', data: { [2 * 10 + 4]: tile(1), [3 * 10 + 5]: tile(2) }, children: [] }] } as any
    const file = sceneFromNode(branch, 'B', {}, 10)
    expect((file.root as any).children[0]).toMatchObject({ cellAnchor: { x: 0, y: 0 }, data: { '0,0': tile(1), '1,1': tile(2) } })
    expect(cellsAsOffsets([branch], at(4, 2), 10)[0]).toMatchObject({ children: [{ cellAnchor: at(4, 2) }] })
    // baked on another map at another spot
    const placed = bakeCells([translateSubtree(file.root, at(1, 1).x, at(1, 1).y)], 6, 6)[0] as any
    expect(placed.children[0].data).toEqual({ [1 * 6 + 1]: tile(1), [2 * 6 + 2]: tile(2) })
    expect(placed.children[0].cellAnchor).toBeUndefined()
  })
})

describe('the painted area of a TileMap (usedCells, Godot\'s get_used_rect)', () => {
  it('reads offset cells from the anchor tile and map cells by index alike', () => {
    const offsets = { data: { '0,0': tile(1), '-1,2': tile(2), '3,-1': tile(3) }, cellAnchor: at(4, 2) }
    expect(usedCells(offsets, 10)).toEqual({ minCol: 3, minRow: 1, maxCol: 7, maxRow: 4, count: 3 })
    const indices = { data: { [1 * 10 + 3]: tile(1), [4 * 10 + 7]: tile(2) } }
    expect(usedCells(indices, 10)).toEqual({ minCol: 3, minRow: 1, maxCol: 7, maxRow: 4, count: 2 })
    expect(usedCells({ data: {} }, 10)).toBeNull()
    expect(usedCells({}, 10)).toBeNull()
  })
})

describe('instances paint their scene\'s cells into the map', () => {
  const mapWith = (nodes: SceneNode[]): any => ({ name: 'town', width: 8, height: 6, schemaVersion: 12, nodes })
  const layerNamed = (tiled: any, name: string) => tiled.layers.find((l: any) => l.name === name)

  it('an instance on tile (3, 2): its TileMap is a tile layer of the map, its walls join the collision', () => {
    const instance: InstanceNode = { id: 'i', type: 'instance', name: 'Hut A', scene: 'props/hut', ...at(3, 2) }
    expect((walk([expandInstance(instance, resolve).node]).find((e) => e.node.id === 'i/floor')!.node as any).cellAnchor).toEqual(at(3, 2))
    const tiled = convertEditorMapToTiled(mapWith([instance]), [{ name: 'outside', fileName: 'outside.png', width: 256, height: 256 }], resolve)
    const floor = layerNamed(tiled, 'Floor')
    expect(floor).toBeDefined()
    const painted = floor.data.flatMap((gid: number, i: number) => (gid ? [i] : []))
    expect(painted).toEqual([1 * 8 + 3, 2 * 8 + 2, 2 * 8 + 3].sort((a, b) => a - b))
    const collision = layerNamed(tiled, 'collision')
    expect(collision.data.flatMap((gid: number, i: number) => (gid ? [i] : []))).toEqual([2 * 8 + 4])
  })

  it('a nested instance keeps its offset inside the outer scene', () => {
    const camp: InstanceNode = { id: 'c', type: 'instance', name: 'Camp', scene: 'props/camp', ...at(5, 3) }
    const tiled = convertEditorMapToTiled(mapWith([camp]), [{ name: 'outside', fileName: 'outside.png', width: 256, height: 256 }], resolve)
    // the hut sits two tiles left of the camp's tile: (3, 3)
    expect(layerNamed(tiled, 'collision').data.flatMap((gid: number, i: number) => (gid ? [i] : []))).toEqual([3 * 8 + 4])
  })
})
