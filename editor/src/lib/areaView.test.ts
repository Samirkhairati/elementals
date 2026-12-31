import { describe, expect, it } from 'vitest'
import type { AreaNode, EntityNode, SceneNode } from '../../../shared/sceneTree'
import { findNode } from '../../../shared/sceneTree'
import { areaFromView, areaView, collisionTargetOf, editCollisionTarget, shownAreas } from './areaView'
import { moveCollisionLayer } from './sceneOps'
import { sceneIndex, shown } from './sceneIndex'

const MAP_W = 10

const area = (extra: Partial<AreaNode> = {}): AreaNode => ({
  id: 'a1',
  type: 'area',
  name: 'Area',
  children: [
    { id: 't1', type: 'collisionTiles', name: 'Tiles' },
    { id: 's1', type: 'collisionShape', name: '', points: [], closed: true, box: { width: 32, height: 32, offsetX: 0, offsetY: 0 } },
  ],
  cells: { '0,0': { group: 't1' }, '1,0': { group: 't1' } },
  ...extra,
})

// Anchored at the bottom centre of tile (2, 3).
const entity = (a: AreaNode = area()): EntityNode => ({ id: 'e1', type: 'entity', name: 'Sign', x: 2 * 32 + 16, y: 4 * 32, components: {}, children: [a] }) as EntityNode
const tree = (a?: AreaNode): SceneNode[] => [{ id: 'g', type: 'group', name: 'Entities', children: [entity(a)] }]

describe('areaView', () => {
  it('shows the tiles as offsets from the anchor tile and the shapes in map pixels', () => {
    const v = areaView(area(), { x: 80, y: 128 }, MAP_W)
    expect(v.type).toBe('collision')
    expect(Object.keys(v.data ?? {}).sort()).toEqual(['0,0', '1,0'])
    expect(v.cellAnchor).toEqual({ x: 80, y: 128 })
    expect(v.data?.['0,0']).toMatchObject({ tilesetId: '__collision__', group: 't1' })
    const shape = v.children.find((c) => c.id === 's1')
    expect(shape).toMatchObject({ points: [{ x: 64, y: 96 }, { x: 96, y: 96 }, { x: 96, y: 128 }, { x: 64, y: 128 }], closed: true })
    expect(shape && 'box' in shape).toBe(false)
  })

  it('gives back the same Area for an unchanged view, and keeps tiles off the map', () => {
    const a = area({ cells: { '0,0': { group: 't1' }, '-5,0': { group: 't1' } } })
    const anchor = { x: 80, y: 128 }
    const v = areaView(a, anchor, MAP_W)
    const back = areaFromView(v, a, anchor, MAP_W)
    expect(back.cells).toEqual(a.cells)
    expect(back.children[1]).toBe(a.children[1])
  })

  it('writes painted cells back as offsets and a moved box as a box', () => {
    const a = area()
    const anchor = { x: 80, y: 128 }
    const v = areaView(a, anchor, MAP_W)
    const shape = v.children[1]
    const edited = {
      ...v,
      data: { ...v.data, [4 * MAP_W + 2]: { tilesetId: '__collision__', x: 0, y: 0, group: 't1' } },
      children: [v.children[0], shape.type === 'collisionShape' ? { ...shape, points: shape.points.map((p) => ({ x: p.x + 32, y: p.y })) } : shape],
    }
    const back = areaFromView(edited, a, anchor, MAP_W)
    expect(Object.keys(back.cells ?? {}).sort()).toEqual(['0,0', '0,1', '1,0'])
    const s = back.children[1]
    expect(s.type === 'collisionShape' && s.box).toEqual({ width: 32, height: 32, offsetX: 32, offsetY: 0 })
    expect(s.type === 'collisionShape' && s.points).toEqual([])
  })

  it('turns a box into its points once it is no longer a rectangle', () => {
    const a = area()
    const anchor = { x: 80, y: 128 }
    const v = areaView(a, anchor, MAP_W)
    const shape = v.children[1]
    const edited = { ...v, children: [v.children[0], shape.type === 'collisionShape' ? { ...shape, points: shape.points.map((p, i) => (i === 0 ? { x: p.x - 8, y: p.y } : p)) } : shape] }
    const s = areaFromView(edited, a, anchor, MAP_W).children[1]
    expect(s.type === 'collisionShape' && s.box).toBeFalsy()
    expect(s.type === 'collisionShape' && s.points[0]).toEqual({ x: -24, y: -32 })
  })
})

describe('editing an Area through the collision tools', () => {
  it('finds an Area as a collision target', () => {
    const t = collisionTargetOf(sceneIndex(tree()), 'a1', MAP_W)
    expect(t?.id).toBe('a1')
    expect(t?.type).toBe('collision')
  })

  it('leaves the tree alone for no change', () => {
    const nodes = tree()
    expect(editCollisionTarget(nodes, 'a1', MAP_W, (l) => l)).toBe(nodes)
  })

  it('moves the whole Area away from its anchor (tiles by whole tiles)', () => {
    const next = moveCollisionLayer(tree(), 'a1', 32, 64, { width: MAP_W, height: 10 })
    const a = findNode(next, 'a1') as AreaNode
    expect(Object.keys(a.cells ?? {}).sort()).toEqual(['1,2', '2,2'])
    const s = a.children[1]
    expect(s.type === 'collisionShape' && s.box).toEqual({ width: 32, height: 32, offsetX: 32, offsetY: 64 })
    // The entity itself stays where it is.
    expect((findNode(next, 'e1') as EntityNode).x).toBe(80)
  })

  it('edits an entity StaticBody the same way (one shape, never tiles)', () => {
    const body = { id: 'b1', type: 'body' as const, name: 'StaticBody', children: [{ id: 'bs', type: 'collisionShape' as const, name: '', points: [], closed: true, box: { width: 32, height: 32, offsetX: 0, offsetY: 0 } }] }
    const nodes: SceneNode[] = [{ id: 'e2', type: 'entity', name: 'Door', x: 80, y: 128, components: {}, children: [body] } as EntityNode]
    const t = collisionTargetOf(sceneIndex(nodes), 'b1', MAP_W)
    expect(t?.type).toBe('collision')
    const next = moveCollisionLayer(nodes, 'b1', 2, 0, { width: MAP_W, height: 10 })
    const b = findNode(next, 'b1')
    expect(b?.type).toBe('body')
    expect(b && 'cells' in b).toBe(false)
    const s = b?.type === 'body' ? b.children[0] : undefined
    expect(s?.type === 'collisionShape' && s.box).toEqual({ width: 32, height: 32, offsetX: 2, offsetY: 0 })
  })

  it('lists the shown Areas with their entity and its anchor', () => {
    expect(shownAreas(sceneIndex(tree()), MAP_W, shown).map((a) => [a.id, a.entityId, a.anchor])).toEqual([['a1', 'e1', { x: 80, y: 128 }]])
  })
})

describe('the area of a Vegetation node', () => {
  const recipe = { ground: 'tall grass' }
  const veg = { id: 'v', type: 'scatter', name: 'Meadow', opacity: 0.5, recipe, data: { 3: { tilesetId: '__collision__', x: 0, y: 0 } }, children: [] } as unknown as SceneNode

  it('is edited as a collision layer, the same view while the node is the same', () => {
    const index = sceneIndex([veg])
    const view = collisionTargetOf(index, 'v', MAP_W)
    expect(view).toMatchObject({ id: 'v', type: 'collision', data: { 3: { tilesetId: '__collision__' } } })
    expect(collisionTargetOf(index, 'v', MAP_W)).toBe(view)
  })

  it('takes the new cells and shapes and keeps its type and recipe', () => {
    const shape = { id: 's', type: 'collisionShape', name: '', points: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }], closed: true } as const
    const next = editCollisionTarget([veg], 'v', MAP_W, (l) => ({ ...l, data: {}, children: [shape as never] }))
    expect(next[0]).toEqual({ ...veg, data: {}, cellAnchor: undefined, children: [shape] })
    expect(editCollisionTarget([veg], 'v', MAP_W, (l) => l)[0]).toBe(veg)
  })
})
