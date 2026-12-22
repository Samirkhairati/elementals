import { describe, expect, it } from 'vitest'
import type { GroupNode, SceneNode, TileLayerNode } from '../../../shared/sceneTree'
import { layerForCellSize, offeredPatterns, offeredTilesets, withCellSize } from './cellSizeLayers'

const T = { tilesetId: 'a.png', x: 0, y: 0 }
const layer = (id: string, name: string, extra: Partial<TileLayerNode> = {}): TileLayerNode => ({ id, type: 'tile', name, children: [], data: { '0,0': T }, cellAnchor: { x: 16, y: 32 }, ...extra })
const go = (nodes: SceneNode[], active: string | null, size: 32 | 16 | 8) => layerForCellSize(nodes, active, size, () => 'new')

describe('layerForCellSize', () => {
  it('stays on a TileMap of that size, and does nothing off a TileMap', () => {
    const nodes = [layer('g', 'Ground')]
    expect(go(nodes, 'g', 32)).toEqual({ nodes, id: 'g' })
    expect(go(nodes, null, 16)).toEqual({ nodes, id: null })
  })

  it('makes one right above a painted TileMap, on the same grid start and z, inside the same Node', () => {
    const nodes: SceneNode[] = [{ id: 'n', type: 'group', name: 'Ground', children: [layer('g', 'grass', { z: 2 }), layer('t', 'top')] } as GroupNode]
    const { nodes: next, id } = go(nodes, 'g', 16)
    expect(id).toBe('new')
    const children = (next[0] as GroupNode).children
    expect(children.map((c) => c.name)).toEqual(['grass', 'grass (16 px)', 'top'])
    expect(children[1]).toMatchObject({ type: 'tile', cellSize: 16, z: 2, cellAnchor: { x: 16, y: 32 } })
  })

  it('goes back and forth between the two, without making more', () => {
    const nodes = go([layer('g', 'grass')], 'g', 16).nodes
    expect(go(nodes, 'new', 32)).toEqual({ nodes, id: 'g' })
    expect(go(nodes, 'g', 16)).toEqual({ nodes, id: 'new' })
  })

  it('resizes an empty TileMap, dropping the field for 32', () => {
    const nodes = [layer('g', 'Layer 1', { data: {} })]
    const fine = go(nodes, 'g', 8)
    expect(fine).toMatchObject({ id: 'g', nodes: [{ cellSize: 8 }] })
    expect('cellSize' in go(fine.nodes, 'g', 32).nodes[0]).toBe(false)
  })

  it('takes the nearest TileMap of that size beside it, but not a locked or hidden one', () => {
    const nodes = [layer('a', 'paths', { cellSize: 16 }), layer('b', 'x'), layer('g', 'grass'), layer('c', 'trails', { cellSize: 16 })]
    expect(go(nodes, 'g', 16).id).toBe('c')
    expect(go(nodes.map((n) => (n.id === 'c' ? { ...n, locked: true } : n)), 'g', 16).id).toBe('a')
    expect(go(nodes.map((n) => (n.cellSize ? { ...n, visible: false } : n)), 'g', 16).id).toBe('new')
  })
})

describe('withCellSize', () => {
  it('stores 16 and 8, and leaves 32 out', () => {
    expect(withCellSize(layer('a', 'a'), 16).cellSize).toBe(16)
    expect('cellSize' in withCellSize(layer('a', 'a', { cellSize: 16 }), 32)).toBe(false)
  })
})

describe('offeredTilesets', () => {
  const sets = [
    { name: 'grass', folderPath: 'Outside' },
    { name: 'path', folderPath: 'Fine/Paths', cellSizes: [16 as const] },
  ]
  const folders = ['Outside', 'Fine', 'Fine/Paths', 'Empty']

  it('lists the tilesets enabled for the size, and drops the folders that leaves empty', () => {
    expect(offeredTilesets(sets, folders, 32)).toEqual({ tilesets: [sets[0]], folders: ['Outside', 'Empty'] })
    expect(offeredTilesets(sets, folders, 16)).toEqual({ tilesets: sets, folders })
  })

  it('lists all of them while no TileMap is active', () => {
    expect(offeredTilesets(sets, folders, null)).toEqual({ tilesets: sets, folders })
  })
})

describe('offeredPatterns', () => {
  it('leaves out a pattern with a tile of a tileset not enabled for the size', () => {
    const pattern = (id: string, ...ids: string[]) => ({ id, name: id, size: { w: 2, h: 1 }, cells: Object.fromEntries(ids.map((tilesetId, i) => [`${i},0`, { tilesetId, x: 0, y: 0 }])) })
    const patterns = [pattern('a', 'grass.png'), pattern('b', 'grass.png', 'path.png')]
    const tilesets = [{ fileName: 'grass.png' }, { fileName: 'path.png', cellSizes: [16 as const] }]
    expect(offeredPatterns(patterns, tilesets, 32).map((p) => p.id)).toEqual(['a'])
    expect(offeredPatterns(patterns, tilesets, 16)).toBe(patterns)
    expect(offeredPatterns(patterns, tilesets, null)).toBe(patterns)
  })
})
