import { describe, expect, it } from 'vitest'
import type { SceneNode } from '../../../shared/sceneTree'
import { makeEntity, makeGroup, makeImageLayer, makeLayer, makePicture } from '@/test/helpers'
import { drawPlan, entityOf, hostOf, layerAbove, layerOf, lockedNode, nodeOf, pictureLocked, sceneIndex, shown, visiblePictures, withoutTypes } from './sceneIndex'

const tree = (): SceneNode[] => [
  makeLayer('ground'),
  makeEntity('a'),
  makeEntity('b'),
  makeGroup('town', [makeLayer('roofs'), makeEntity('c', { visible: false }), makeEntity('d')], { locked: true }),
  makeGroup('hidden', [makeLayer('under'), makeEntity('e')], { visible: false }),
  makeImageLayer('trees', [makePicture('oak', { z: 2 }), makeGroup('wall', [makePicture('left'), makePicture('right', { visible: false })], { pickAsOne: true }) as never, makePicture('pine')]),
]

describe('sceneIndex', () => {
  it('is built once per tree: the same nodes array gives the same index', () => {
    const nodes = tree()
    expect(sceneIndex(nodes)).toBe(sceneIndex(nodes))
    expect(sceneIndex(tree())).not.toBe(sceneIndex(nodes))
  })

  it('lists the layers in draw order and top first, the entities and the pictures', () => {
    const idx = sceneIndex(tree())
    expect(idx.layers.map((l) => l.id)).toEqual(['ground', 'roofs', 'under'])
    expect(idx.layersTopFirst.map((l) => l.id)).toEqual(['under', 'roofs', 'ground'])
    expect(idx.spriteHosts.map((h) => h.id)).toEqual(['trees', 'wall']) // the Nodes that hold sprites themselves
    expect(idx.entities.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(idx.pictures.map((p) => p.id)).toEqual(['oak', 'left', 'right', 'pine'])
  })

  it('looks nodes and layers up by id', () => {
    const idx = sceneIndex(tree())
    expect(nodeOf(idx, 'oak')?.type).toBe('picture')
    expect(nodeOf(idx, null)).toBeUndefined()
    expect(layerOf(idx, 'roofs')?.id).toBe('roofs')
    expect(layerOf(idx, 'town')).toBeUndefined()
    expect(layerAbove(idx, 'left')).toBeUndefined() // a Node is not a layer
    expect(hostOf(idx, 'left')?.id).toBe('wall')
    expect(hostOf(idx, 'oak')?.id).toBe('trees')
    expect(hostOf(idx, 'trees')?.id).toBe('trees')
    expect(hostOf(idx, 'a')?.id).toBe('a') // an entity is a Node: it may hold sprites
    expect(entityOf(idx, 'a')?.id).toBe('a')
    expect(layerAbove(idx, 'roofs')?.id).toBe('roofs')
    expect(layerAbove(idx, 'a')).toBeUndefined()
  })

  it('counts the ancestors for shown and locked', () => {
    const idx = sceneIndex(tree())
    expect(shown(idx, 'under')).toBe(false)
    expect(shown(idx, 'roofs')).toBe(true)
    expect(shown(idx, 'gone')).toBe(false)
    expect(lockedNode(idx, 'roofs')).toBe(true)
    expect(lockedNode(idx, 'ground')).toBe(false)
  })

  it('a sprite is locked by its own lock or a node above it; a Node that picks as one does not lock it', () => {
    const nodes = tree()
    expect(pictureLocked(sceneIndex(nodes), 'left')).toBe(false)
    const lockedLayer = nodes.map((n) => (n.id === 'trees' ? { ...n, locked: true } : n)) as SceneNode[]
    expect(pictureLocked(sceneIndex(lockedLayer), 'left')).toBe(true)
    const inLockedGroup = [makeGroup('g', [makeImageLayer('i', [makePicture('p')])], { locked: true })]
    expect(pictureLocked(sceneIndex(inLockedGroup), 'p')).toBe(true)
  })
})

describe('visiblePictures', () => {
  it('the shown pictures of a layer, z first then tree order, cached per layer node', () => {
    const layer = tree()[5]
    expect(visiblePictures(layer).map((p) => p.id)).toEqual(['left', 'pine', 'oak'])
    expect(visiblePictures(layer)).toBe(visiblePictures(layer))
    expect(visiblePictures(makeLayer('t'))).toEqual([])
  })
})

describe('drawPlan', () => {
  it('runs of shown layers and shown entities, bottom to top, leaving out what is hidden', () => {
    const plan = drawPlan(sceneIndex(tree()))
    expect(plan.segments.map((s) => (s.kind === 'layers' ? s.layers.map((l) => (l.kind === 'layer' ? l.node.id : l.host.id)) : s.entities.map((e) => e.id)))).toEqual([['ground'], ['a', 'b'], ['roofs'], ['d'], ['trees']]) // a run of sprites per host; the wall Node stays in its parent's run
    expect(plan.entities.map((e) => e.id)).toEqual(['a', 'b', 'd'])
    expect(new Set(plan.segments.map((s) => s.key)).size).toBe(plan.segments.length)
  })

  it('what lies below the map\'s Look is in segments of its own', () => {
    const look = { id: 'l', type: 'look', name: 'Look', look: { default: {} } } as unknown as SceneNode
    const parts = (nodes: SceneNode[]) => drawPlan(sceneIndex(nodes)).segments.map((s) => [s.bare === true, s.kind === 'layers' ? s.layers.map((l) => l.key).length : s.entities.map((e) => e.id).join()])
    expect(parts([makeLayer('t1'), makeEntity('a'), look, makeEntity('b'), makeLayer('t2')])).toEqual([[true, 1], [true, 'a'], [false, 'b'], [false, 1]])
    expect(parts([look, makeLayer('t1'), makeEntity('a'), makeEntity('b')])).toEqual([[false, 1], [false, 'a,b']])
  })

  it('is cached per tree', () => {
    const idx = sceneIndex(tree())
    expect(drawPlan(idx)).toBe(drawPlan(idx))
  })
})

describe('withoutTypes (the View menu)', () => {
  const tree = [
    { id: 'ground', type: 'tile', name: 'Ground', data: {}, children: [] },
    {
      id: 'props',
      type: 'group',
      name: 'Props',
      children: [
        { id: 'tree', type: 'picture', name: 'Tree', x: 0, y: 0, children: [] },
        { id: 'rock', type: 'picture', name: 'Rock', x: 0, y: 0, children: [] },
      ],
    },
    { id: 'walls', type: 'collision', name: 'Walls', data: {}, children: [] },
  ] as unknown as SceneNode[]
  const whole = sceneIndex(tree)
  const keep = (...ids: string[]) => new Set(ids)

  it('hides the nodes of the types, leaves the rest the same objects and the map alone', () => {
    const index = withoutTypes(whole, new Set(['picture']), keep())
    expect(['ground', 'tree', 'rock', 'walls'].map((id) => shown(index, id))).toEqual([true, false, false, true])
    expect(index.byId.get('ground')!.node).toBe(tree[0])
    expect(index.source).toBe(tree)
    expect(shown(whole, 'tree')).toBe(true)
  })

  it('is the same index when nothing changes', () => {
    expect(withoutTypes(whole, new Set(), keep())).toBe(whole)
    expect(withoutTypes(whole, new Set(['area']), keep())).toBe(whole)
  })

  it('what is picked stays; a picked Node does not bring back what it holds', () => {
    const hidden = new Set(['picture', 'collision'] as const)
    expect(shown(withoutTypes(whole, hidden, keep('tree')), 'tree')).toBe(true)
    expect(shown(withoutTypes(whole, hidden, keep('tree')), 'rock')).toBe(false)
    expect(shown(withoutTypes(whole, hidden, keep('props')), 'tree')).toBe(false)
    expect(shown(withoutTypes(whole, hidden, keep('walls')), 'walls')).toBe(true)
  })
})
