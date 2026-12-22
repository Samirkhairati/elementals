import { describe, expect, it } from 'vitest'
import type { GroupNode, SceneNode, TileLayerNode } from '../../../shared/sceneTree'
import { layerForCellSize } from './cellSizeLayers'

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
