/* eslint-disable @typescript-eslint/no-explicit-any -- loose node fixtures */
import { describe, expect, it } from 'vitest'
import { findNode, type CollisionLayerNode, type SceneNode } from '../../../shared/sceneTree'
import { ENTITIES_GROUP_ID } from '../../../shared/sceneTreeMigrate'
import { makeEntity, makeGroup, makeImageLayer, makeLayer, makePicture } from '@/test/helpers'
import {
  moveCollisionLayer,
  placeNode,
  rotateNode,
  setNodeGroups,
  groupsInTree,
  addAreaTo,
  translateNodes,
  addEntity,
  addNode,
  canDrop,
  copiesOf,
  copyName,
  countWithin,
  defaultIndex,
  deleteNodes,
  dropPlace,
  duplicateNodes,
  groupNodes,
  isLockedPlace,
  makeNode,
  moveNodesTo,
  movePictureStep,
  newNodeName,
  siblingNames,
  lookSwap,
  paintCollision,
  parentPathFor,
  pasteCopies,
  patchNode,
  renameNode,
  setLocked,
  setVisible,
  setYSort,
  settlePictureZ,
  topLevelIds,
  ungroupNode,
  uniqueName,
  lookDropWhere,
} from './sceneOps'

const ids = (nodes: readonly SceneNode[]) => nodes.map((n) => n.id)
const kids = (nodes: SceneNode[], id: string) => ids((findNode(nodes, id) as any).children)
const counter = () => {
  let n = 0
  return () => `n${++n}`
}

// draw order: deco (back), ground, town [npc, roofs], trees [oak, pine]
const town = (): SceneNode[] => [
  makeLayer('deco', { name: 'Deco' }),
  makeLayer('ground', { name: 'Ground' }),
  makeGroup('town', [makeEntity('npc', { name: 'Elder', x: 16, y: 32 }), makeLayer('roofs', { name: 'Roofs' })], { name: 'Town' }),
  makeImageLayer('trees', [makePicture('oak', { name: 'Oak', x: 10, y: 20 }), makePicture('pine', { name: 'Pine', x: 40, y: 20 })], { name: 'Trees' }),
]

describe('names', () => {
  it('uniqueName counts up from the stem, copyName adds Copy and remembers what it gave', () => {
    expect(uniqueName('Group', [])).toBe('Group')
    expect(uniqueName('Group', ['Group', 'Group 2'])).toBe('Group 3')
    expect(uniqueName('Group 2', ['Group 2'])).toBe('Group 3')
    const taken = new Set(['Wall Copy'])
    expect(copyName('Wall', taken)).toBe('Wall Copy 2')
    expect(copyName('Wall', taken)).toBe('Wall Copy 3')
  })

  it('newNodeName numbers tile layers and entities, and keeps the rest free among the names beside it only', () => {
    const nodes = [makeLayer('a', { name: 'Layer 1' }), makeGroup('g', [makeEntity('e', { name: 'Entity 1' }), makeImageLayer('i', [], { name: 'Shadow' }), { id: 'l', type: 'look', name: 'Look', look: {} } as SceneNode], { name: 'Node' })]
    const top = siblingNames(nodes, null)
    const inG = siblingNames(nodes, 'g')
    expect(newNodeName(top, 'tile')).toBe('Layer 2')
    expect(newNodeName(inG, 'tile')).toBe('Layer 1')
    expect(newNodeName(inG, 'entity')).toBe('Entity 2')
    expect(newNodeName(top, 'entity')).toBe('Entity 1')
    expect(newNodeName(inG, 'picture')).toBe('Sprite')
    expect(newNodeName(top, 'group')).toBe('Node 2')
    expect(newNodeName(inG, 'group')).toBe('Node')
    // a Look in another Node is just "Look"
    expect(newNodeName(top, 'look')).toBe('Look')
    expect(newNodeName(siblingNames(nodes, 'a'), 'look')).toBe('Look')
    expect(newNodeName(top, 'picture')).toBe('Sprite')
  })

  it('newNodeName gives component nodes their type name: an entity holds one of each', () => {
    expect(newNodeName([], 'animatedSprite')).toBe('AnimatedSprite')
    expect(newNodeName([], 'area')).toBe('Area')
  })
})

describe('making nodes', () => {
  it('makeNode gives containers children and collision layers cells', () => {
    expect(makeNode('group', 'g', 'G')).toEqual({ id: 'g', type: 'group', name: 'G', children: [] })
    expect(makeNode('collision', 'c', 'C')).toEqual({ id: 'c', type: 'collision', name: 'C', data: {}, children: [] })
    expect(makeNode('tile', 't', 'T')).toEqual({ id: 't', type: 'tile', name: 'T', children: [] })
    expect(makeNode('look', 'l', 'Look')).toEqual({ id: 'l', type: 'look', name: 'Look', look: {} })
  })

  it('makeNode gives a body or an area no shape (its box comes with a CollisionShape), and a shape a box only inside them', () => {
    const body = makeNode('body', 'b', 'StaticBody') as { children: SceneNode[] }
    expect(body.children).toEqual([])
    expect(makeNode('collisionShape', 's', '', 'body')).toMatchObject({ box: { width: 32, height: 32 } })
    expect(makeNode('collisionShape', 's', '', 'area')).not.toHaveProperty('box')
    expect(makeNode('collisionShape', 's', '', 'collision')).not.toHaveProperty('box')
  })

  it('defaultIndex puts TileMaps, Nodes below the special layers on top, the rest on top', () => {
    const children = [makeLayer('a'), makeLayer('c', { type: 'collision', children: [] }), makeLayer('t', { type: 'terrain' })]
    expect(defaultIndex(children, 'tile')).toBe(1)
    expect(defaultIndex(children, 'picture')).toBe(3)
    expect(defaultIndex(children, 'group')).toBe(1)
    expect(defaultIndex(children, 'collision')).toBe(3)
  })

  it('parentPathFor: inside the anchor when it holds the type, else the nearest container above that does', () => {
    const nodes = town()
    expect(ids(parentPathFor(nodes, 'tile', 'town'))).toEqual(['town'])
    expect(ids(parentPathFor(nodes, 'tile', 'roofs'))).toEqual(['town'])
    expect(ids(parentPathFor(nodes, 'tile', 'oak'))).toEqual(['trees']) // a sprite holds no TileMap: its Node does
    expect(ids(parentPathFor(nodes, 'group', 'oak'))).toEqual(['trees'])
    expect(ids(parentPathFor(nodes, 'look', 'oak'))).toEqual(['trees', 'oak']) // a sprite takes a Look itself
    expect(ids(parentPathFor(nodes, 'picture', 'ground'))).toEqual([]) // nowhere above a root TileMap takes a sprite
    expect(ids(parentPathFor(nodes, 'tile', null))).toEqual([])
  })

  it('addNode puts the node at the default place, and refuses a second terrain', () => {
    const made = addNode(town(), makeNode('tile', 'new', 'New'), 'roofs')
    expect(kids(made.nodes, 'town')).toEqual(['npc', 'roofs', 'new'])
    const once = addNode(town(), makeNode('terrain', 't1', 'Terrain'))
    expect(once.node?.id).toBe('t1')
    const twice = addNode(once.nodes, makeNode('terrain', 't2', 'Terrain'))
    expect(twice).toEqual({ nodes: once.nodes, node: null })
  })

  it('addEntity: into a selected group, after a selected entity, else into the Entities group, else on top', () => {
    const e = makeEntity('new')
    expect(kids(addEntity(town(), e, 'town'), 'town')).toEqual(['npc', 'roofs', 'new'])
    expect(kids(addEntity(town(), e, 'npc'), 'npc')).toContain('new') // an entity is a Node: the new one goes inside it
    const withHome = [...town(), makeGroup(ENTITIES_GROUP_ID, [], { name: 'Entities' })]
    expect(kids(addEntity(withHome, e, 'ground'), ENTITIES_GROUP_ID)).toEqual(['new'])
    expect(ids(addEntity(town(), e, null)).at(-1)).toBe('new')
  })
})

describe('flags and fields', () => {
  it('visible / locked are only stored when not the default, and the same tree comes back when nothing changes', () => {
    const nodes = town()
    const hidden = setVisible(nodes, 'ground', false)
    expect(findNode(hidden, 'ground')).toMatchObject({ visible: false })
    expect(findNode(setVisible(hidden, 'ground', true), 'ground')).not.toHaveProperty('visible')
    expect(setVisible(nodes, 'ground', true)).toBe(nodes)
    const locked = setLocked(nodes, 'town', true)
    expect(findNode(setLocked(locked, 'town', false), 'town')).not.toHaveProperty('locked')
  })

  it('y-sort on sets the Node\'s ySort field, off takes it away; other nodes are left alone', () => {
    const nodes = town()
    const on = setYSort(nodes, 'trees', true)
    expect(findNode(on, 'trees')).toMatchObject({ type: 'group', name: 'Trees', ySort: true })
    expect(setYSort(on, 'trees', true)).toBe(on)
    expect(findNode(setYSort(on, 'trees', undefined), 'trees')).not.toHaveProperty('ySort')
    expect(setYSort(nodes, 'oak', true)).toBe(nodes)
    expect(setYSort(nodes, 'ground', true)).toBe(nodes)
    expect(setYSort(nodes, 'trees', false)).toBe(nodes)
  })

  it('renames (ignoring a blank name) and patches only what differs', () => {
    const nodes = town()
    expect(findNode(renameNode(nodes, 'ground', '  Grass '), 'ground')?.name).toBe('Grass')
    expect(renameNode(nodes, 'ground', '   ')).toBe(nodes)
    expect(patchNode(nodes, 'oak', { x: 10 })).toBe(nodes)
    expect(findNode(patchNode(nodes, 'oak', { x: 11 }), 'oak')).toMatchObject({ x: 11, y: 20 })
  })
})

describe('locks', () => {
  it('a place is locked by a lock on it or above it (picking as one is not a lock)', () => {
    const layer = makeImageLayer('i', [])
    expect(isLockedPlace([makeGroup('g', [], { locked: true }), layer])).toBe(true)
    expect(isLockedPlace([layer, makeGroup('pg', [], { locked: true })])).toBe(true)
    expect(isLockedPlace([layer, makeGroup('pg', [], { pickAsOne: true })])).toBe(false)
    expect(isLockedPlace([{ ...layer, locked: true } as SceneNode])).toBe(true)
  })
})

describe('grouping and deleting', () => {
  it('topLevelIds leaves out what is inside another picked node; countWithin counts them all', () => {
    expect(topLevelIds(town(), ['roofs', 'town', 'ground'])).toEqual(['ground', 'town'])
    expect(countWithin(town(), ['town', 'roofs'])).toBe(3)
  })

  it('groups siblings in one new group where the highest of them was, in draw order', () => {
    const { nodes, group } = groupNodes(town(), ['deco', 'ground'], 'g', 'Group')
    expect(group?.id).toBe('g')
    expect(ids(nodes)).toEqual(['g', 'town', 'trees'])
    expect(kids(nodes, 'g')).toEqual(['deco', 'ground'])
    // the highest member is town: the group takes its place
    const second = groupNodes(town(), ['deco', 'town'], 'g', 'Group').nodes
    expect(ids(second)).toEqual(['ground', 'g', 'trees'])
  })

  it('refuses nodes of different parents, and a locked place', () => {
    const nodes = town()
    expect(groupNodes(nodes, ['deco', 'roofs'], 'g', 'G')).toEqual({ nodes, group: null })
    const locked = setLocked(nodes, 'town', true)
    expect(groupNodes(locked, ['npc', 'roofs'], 'g', 'G').group).toBeNull()
  })

  it('ungroup puts the children in the group\'s place, in order', () => {
    expect(ids(ungroupNode(town(), 'town'))).toEqual(['deco', 'ground', 'npc', 'roofs', 'trees'])
    const nodes = town()
    expect(ungroupNode(nodes, 'ground')).toBe(nodes)
  })

  it('deletes nodes with what is inside them, and a tiles item with its cells', () => {
    expect(ids(deleteNodes(town(), ['town', 'roofs']))).toEqual(['deco', 'ground', 'trees'])
    const col: CollisionLayerNode = { id: 'c', type: 'collision', name: 'C', data: { 1: { tilesetId: '__collision__', x: 0, y: 0, group: 't' }, 2: { tilesetId: '__collision__', x: 0, y: 0, group: 'u' } }, children: [{ id: 't', type: 'collisionTiles', name: 'T' }, { id: 'u', type: 'collisionTiles', name: 'U' }] }
    const after = deleteNodes([col], ['t'])[0] as CollisionLayerNode
    expect(ids(after.children)).toEqual(['u'])
    expect(Object.keys(after.data ?? {})).toEqual(['2'])
  })
})

describe('copies', () => {
  it('copiesOf takes the top picked nodes in tree order, deep, but never a tiles item alone', () => {
    const copies = copiesOf(town(), ['trees', 'oak', 'ground'])
    expect(ids(copies)).toEqual(['ground', 'trees'])
    expect(ids((copies[1] as any).children)).toEqual(['oak', 'pine'])
    const col = [{ id: 'c', type: 'collision', name: 'C', data: {}, children: [{ id: 't', type: 'collisionTiles', name: 'T' }] } as SceneNode]
    expect(copiesOf(col, ['t'])).toEqual([])
  })

  it('pastes inside a container with new ids and free names, moving pictures and entities a tile', () => {
    const nodes = town()
    const { nodes: next, ids: made } = pasteCopies(nodes, copiesOf(nodes, ['npc', 'ground']), 'town', counter())
    expect(made).toHaveLength(2)
    expect(kids(next, 'town')).toEqual(['npc', 'roofs', ...made])
    const copies = made.map((id) => findNode(next, id) as any)
    expect(copies.map((c) => c.name)).toEqual(['Ground', 'Elder Copy']) // no node beside the copy of Ground is called that
    expect(copies[1]).toMatchObject({ x: 48, y: 64 })
  })

  it('a pasted picture lands at the cursor, named "Oak 2"; a picture copy that fits nowhere is dropped', () => {
    const nodes = town()
    const { nodes: next, ids: made } = pasteCopies(nodes, copiesOf(nodes, ['oak']), 'trees', counter(), { at: { x: 100, y: 200 } })
    expect(findNode(next, made[0])).toMatchObject({ name: 'Oak 2', x: 100, y: 200 })
    const nowhere = pasteCopies(nodes, copiesOf(nodes, ['oak']), 'ground', counter())
    expect(nowhere).toEqual({ nodes, ids: [] })
  })

  it('duplicates layers below the original and pictures above the last one', () => {
    const layer = duplicateNodes(town(), ['ground'], counter())
    expect(ids(layer.nodes)).toEqual(['deco', layer.ids[0], 'ground', 'town', 'trees'])
    const pic = duplicateNodes(town(), ['oak'], counter())
    expect(kids(pic.nodes, 'trees')).toEqual(['oak', pic.ids[0], 'pine'])
  })
})

describe('dropping in the list', () => {
  it('above a row is later in the draw order, below it earlier, inside only for a container', () => {
    expect(dropPlace(town(), 'ground', 'above')).toMatchObject({ index: 2 })
    expect(dropPlace(town(), 'ground', 'below')).toMatchObject({ index: 1 })
    expect(dropPlace(town(), 'npc', 'inside')).not.toBeNull() // an entity takes its component nodes
    expect(dropPlace(town(), 'oak', 'inside')).not.toBeNull() // a sprite its Look (canDrop says what fits)
    expect(ids(dropPlace(town(), 'town', 'inside')!.parentPath)).toEqual(['town'])
  })

  it('canDrop follows the placement rules and never drops a node into itself', () => {
    const nodes = town()
    expect(canDrop(nodes, ['ground'], 'town', 'inside')).toBe(true)
    expect(canDrop(nodes, ['town'], 'roofs', 'above')).toBe(false) // into itself
    expect(canDrop(nodes, ['oak'], 'ground', 'above')).toBe(false) // a sprite at the map root
    expect(canDrop(nodes, ['ground'], 'trees', 'inside')).toBe(true) // a TileMap into a Node
    expect(canDrop(nodes, ['pine'], 'oak', 'inside')).toBe(false) // no sprite inside a sprite
    expect(canDrop(nodes, ['oak'], 'ground', 'inside')).toBe(false) // nor inside a TileMap
    expect(canDrop(setLocked(nodes, 'town', true), ['ground'], 'town', 'inside')).toBe(false)
  })

  it('moves within the same container to exactly the dropped place, both ways', () => {
    // deco is before ground: above ground = just after it (an index counted before deco left used to land one too far)
    expect(ids(moveNodesTo(town(), ['deco'], 'ground', 'above'))).toEqual(['ground', 'deco', 'town', 'trees'])
    expect(ids(moveNodesTo(town(), ['deco'], 'town', 'below'))).toEqual(['ground', 'deco', 'town', 'trees'])
    expect(ids(moveNodesTo(town(), ['trees'], 'ground', 'below'))).toEqual(['deco', 'trees', 'ground', 'town'])
    expect(ids(moveNodesTo(town(), ['trees'], 'deco', 'above'))).toEqual(['deco', 'trees', 'ground', 'town'])
  })

  it('moves several nodes together, keeping their order, and refuses what canDrop refuses', () => {
    expect(ids(moveNodesTo(town(), ['deco', 'ground'], 'trees', 'above'))).toEqual(['town', 'trees', 'deco', 'ground'])
    expect(kids(moveNodesTo(town(), ['deco', 'ground'], 'town', 'inside'), 'town')).toEqual(['npc', 'roofs', 'deco', 'ground'])
    const nodes = town()
    expect(moveNodesTo(nodes, ['oak'], 'ground', 'above')).toBe(nodes)
  })

  it('a picture dropped next to another takes its z, so the new tree order decides', () => {
    const nodes = [makeImageLayer('i', [makePicture('a', { z: 0 }), makePicture('b', { z: 5 })])]
    const moved = moveNodesTo(nodes, ['a'], 'b', 'above')
    expect(kids(moved, 'i')).toEqual(['b', 'a'])
    expect(findNode(moved, 'a')).toMatchObject({ z: 5 })
  })
})

describe('collision painting', () => {
  const col = (): CollisionLayerNode => ({ id: 'c', type: 'collision', name: 'C', data: {}, children: [{ id: 't', type: 'collisionTiles', name: 'Tiles' }] })
  const M = { tilesetId: '__collision__', x: 0, y: 0 }

  it('new cells join the picked tiles item', () => {
    const r = paintCollision(col(), { 3: M }, 't', counter())
    expect(r).toMatchObject({ tilesId: 't', created: false })
    expect(r.layer.data?.[3]).toMatchObject({ group: 't' })
  })

  it('with no tiles item picked a new one is made for them; erasing makes none', () => {
    const r = paintCollision(col(), { 3: M }, null, counter())
    expect(r).toMatchObject({ tilesId: 'n1', created: true })
    expect(r.layer.children.map((c) => c.name)).toEqual(['Tiles', 'Tiles 2'])
    const erase = paintCollision(col(), {}, null, counter())
    expect(erase).toMatchObject({ tilesId: null, created: false })
    expect(erase.layer.children).toHaveLength(1)
  })
})

describe('pictures: draw order', () => {
  it('a step trades places with the neighbour of the same z, or trades z with one of another z', () => {
    const same = [makeImageLayer('i', [makePicture('a'), makePicture('b')])]
    expect(kids(movePictureStep(same, 'i', 'a', 1), 'i')).toEqual(['b', 'a'])
    expect(movePictureStep(same, 'i', 'a', -1)).toBe(same) // already at the back
    const zs = [makeImageLayer('i', [makePicture('a', { z: 1 }), makePicture('b', { z: 3 })])]
    const traded = movePictureStep(zs, 'i', 'a', 1)
    expect([findNode(traded, 'a'), findNode(traded, 'b')]).toMatchObject([{ z: 3 }, { z: 1 }])
  })

  it('across groups the mover takes a z just beyond its neighbour', () => {
    const nodes = [makeImageLayer('i', [makeGroup('g', [makePicture('a')]) as any, makePicture('b')])]
    expect(findNode(movePictureStep(nodes, 'i', 'a', 1), 'a')).toMatchObject({ z: 1 })
  })

  it('settlePictureZ gives moved pictures the z of the picture they now draw next to', () => {
    const nodes = [makeImageLayer('i', [makePicture('a', { z: 2 }), makePicture('b', { z: 7 })])]
    expect(findNode(settlePictureZ(nodes, 'b'), 'b')).toMatchObject({ z: 2 })
    expect(settlePictureZ(nodes, 'i')).toBe(nodes)
  })
})

describe('anchors: place, move, turn, tag', () => {
  const town = (): SceneNode[] => [
    makeGroup('g', [makePicture('p', { x: 40, y: 40 }), makeEntity('e', { x: 48, y: 64, components: { Transform: { x: 48, y: 64, depth: 10 } } })], { x: 32, y: 32 }),
  ]

  const updateBody = (nodes: SceneNode[], shape: object): SceneNode[] =>
    nodes.map((g) =>
      g.id !== 'g'
        ? g
        : ({
            ...g,
            children: (g as any).children.map((c: any) => (c.id === 'e' ? { ...c, children: [...(c.children ?? []), { id: 'body', type: 'body', name: 'StaticBody', children: [shape] }] } : c)),
          } as SceneNode),
    )

  it('placeNode moves a node and what it holds, keeping an entity\'s Transform in step; without carry only the anchor', () => {
    const moved = placeNode(town(), 'g', 64, 32)
    expect(findNode(moved, 'g')).toMatchObject({ x: 64, y: 32 })
    expect(findNode(moved, 'p')).toMatchObject({ x: 72, y: 40 })
    expect((findNode(moved, 'e') as any).x).toBe(80)
    const anchorOnly = placeNode(town(), 'g', 0, 0, false)
    expect(findNode(anchorOnly, 'g')).toMatchObject({ x: 0, y: 0 })
    expect(findNode(anchorOnly, 'p')).toMatchObject({ x: 40, y: 40 })
    const same = town()
    expect(placeNode(same, 'g', 32, 32)).toBe(same)
  })

  it('translateNodes moves the top-level ones only once (a child picked with its Node is carried, not moved twice)', () => {
    const moved = translateNodes(town(), ['g', 'p'], 1, 2)
    expect(findNode(moved, 'p')).toMatchObject({ x: 41, y: 42 })
  })

  it('rotateNode turns a Node and what it holds; a sprite turns only itself; 0 drops the field', () => {
    const turned = rotateNode(town(), 'g', 90)
    expect(findNode(turned, 'g')).toMatchObject({ rotation: 90 })
    expect(findNode(turned, 'p')).toMatchObject({ x: 24, y: 40, rotation: 90 })
    const sprite = rotateNode(town(), 'p', 45)
    expect(findNode(sprite, 'p')).toMatchObject({ x: 40, y: 40, rotation: 45 })
    expect(findNode(rotateNode(sprite, 'p', 0), 'p')).not.toHaveProperty('rotation')
  })

  it('setNodeGroups sets, cleans and clears a node\'s groups; groupsInTree lists every group once', () => {
    const grouped = setNodeGroups(town(), 'g', [' npc ', 'guards', 'npc', ''])
    expect(findNode(grouped, 'g')?.groups).toEqual(['npc', 'guards'])
    // a plain Node stays a Node: groups are not a component
    expect(findNode(grouped, 'g')?.type).toBe('group')
    expect(setNodeGroups(grouped, 'g', ['npc', 'guards'])).toBe(grouped)
    const both = setNodeGroups(grouped, 'e', ['pushable', 'npc'])
    expect(groupsInTree(both)).toEqual(['guards', 'npc', 'pushable'])
    const cleared = setNodeGroups(both, 'g', [])
    expect(findNode(cleared, 'g')).not.toHaveProperty('groups')
  })

  it('addAreaTo gives an entity an Area the shape of its StaticBody, or one tile', () => {
    let k = 0
    const ids = () => `new${++k}`
    const plain = addAreaTo(town(), 'e', ids)
    expect(plain.id).toBe('new1')
    const area = (findNode(plain.nodes, 'e') as any).children.find((c: SceneNode) => c.type === 'area')
    expect(area).toMatchObject({ id: 'new1', name: 'Area', children: [{ type: 'collisionShape', box: { width: 32, height: 32 } }] })
    // a second one gets a free name
    const again = addAreaTo(plain.nodes, 'e', ids)
    expect((findNode(again.nodes, 'e') as any).children.filter((c: SceneNode) => c.type === 'area').map((c: SceneNode) => c.name)).toEqual(['Area', 'Area2'])
    // with a StaticBody, its shape is copied
    const shape = { id: 'cs', type: 'collisionShape', name: '', points: [], closed: true, box: { width: 64, height: 48, offsetX: 0, offsetY: 0 } }
    const bodied = updateBody(town(), shape)
    const withArea = addAreaTo(bodied, 'e', ids)
    const copied = (findNode(withArea.nodes, 'e') as any).children.find((c: SceneNode) => c.type === 'area').children[0]
    expect(copied).toMatchObject({ type: 'collisionShape', box: { width: 64, height: 48 } })
    expect(copied.id).not.toBe('cs')
    // not an entity: nothing happens
    const tree = town()
    expect(addAreaTo(tree, 'g', ids)).toEqual({ nodes: tree, id: null })
  })
})

describe('moving Looks', () => {
  const look = (id: string) => ({ id, type: 'look', name: 'Look', look: { default: { exposure: id === 'la' ? 1 : 2 } } }) as unknown as SceneNode
  const tree = () => [makeGroup('a', [look('la'), makePicture('p')], { name: 'A' }), makeGroup('b', [makePicture('q')], { name: 'B' }), makeLayer('t', { name: 'Tiles' })]

  it('a Look moves inside a Node or a TileMap that has none', () => {
    expect(canDrop(tree(), ['la'], 'b', 'inside')).toBe(true)
    expect(canDrop(tree(), ['la'], 't', 'inside')).toBe(true)
    const moved = moveNodesTo(tree(), ['la'], 't', 'inside')
    expect((findNode(moved, 't') as any).children.map((c: SceneNode) => c.id)).toEqual(['la'])
    expect((findNode(moved, 'a') as any).children.map((c: SceneNode) => c.id)).toEqual(['p'])
  })

  it('dropped on a node that has its own Look, the two trade places', () => {
    const start = [makeGroup('a', [look('la'), makePicture('p')]), makeGroup('b', [makePicture('q'), look('lb')])]
    expect(lookSwap(start, ['la'], 'b', 'inside')).toEqual(['la', 'lb'])
    const swapped = moveNodesTo(start, ['la'], 'b', 'inside')
    expect((findNode(swapped, 'a') as any).children.map((c: SceneNode) => c.id)).toEqual(['lb', 'p'])
    expect((findNode(swapped, 'b') as any).children.map((c: SceneNode) => c.id)).toEqual(['q', 'la'])
    // not onto its own owner, and not into a locked node
    expect(lookSwap(start, ['la'], 'a', 'inside')).toBeNull()
    const locked = [start[0], { ...start[1], locked: true } as SceneNode]
    expect(canDrop(locked, ['la'], 'b', 'inside')).toBe(false)
  })
})

describe('where a Look lies', () => {
  const look = (id: string) => ({ id, type: 'look', name: 'Look', look: {} }) as unknown as SceneNode
  const ids = (nodes: readonly SceneNode[]) => nodes.map((n) => n.id)
  const tree = () => [makeLayer('ground'), makeGroup('g', [makePicture('p')]), makeLayer('sky')]

  it('a new or pasted one goes to the back, where it reaches everything; the map has one at most', () => {
    expect(defaultIndex(tree(), 'look')).toBe(0)
    const pasted = pasteCopies(tree(), [look('l')], null, () => 'copy')
    expect(ids(pasted.nodes)).toEqual(['copy', 'ground', 'g', 'sky'])
    expect(canDrop([...tree(), look('l'), makeGroup('h', [look('l2')])], ['l2'], 'ground', 'above')).toBe(false)
  })

  it('the map\'s Look is dragged between the top rows: what is below it is left alone', () => {
    const nodes = [look('l'), ...tree()]
    expect(ids(moveNodesTo(nodes, ['l'], 'ground', 'above'))).toEqual(['ground', 'l', 'g', 'sky'])
    expect(ids(moveNodesTo(nodes, ['l'], 'sky', 'below'))).toEqual(['ground', 'g', 'l', 'sky'])
    // into a Node: at its back
    expect(ids((findNode(moveNodesTo(nodes, ['l'], 'g', 'inside'), 'g') as any).children)).toEqual(['l', 'p'])
  })

  it('over a row: beside it near its edges, inside it over its middle, beside it when it cannot go inside', () => {
    const nodes = [look('l'), ...tree()]
    expect([0.1, 0.5, 0.9].map((f) => lookDropWhere(nodes, ['l'], 'g', f))).toEqual(['above', 'inside', 'below'])
    // open, with rows listed under it: its lower edge is where they begin
    expect(lookDropWhere(nodes, ['l'], 'g', 0.9, true)).toBe('inside')
    const taken = [look('l'), makeEntity('e'), makeLayer('t', { locked: true })]
    expect([0.4, 0.6].map((f) => lookDropWhere(taken, ['l'], 't', f))).toEqual(['above', 'below'])
  })
})

describe('naming pasted copies', () => {
  it('a copy keeps its name where no node beside it has that name', () => {
    let n = 0
    const nodes = [makeGroup('a', [makeLayer('t', { name: 'Ground' })], { name: 'A' }), makeGroup('b', [], { name: 'B' })]
    const copy = findNode(nodes, 't')!
    const intoB = pasteCopies(nodes, [copy], 'b', () => `n${n++}`)
    expect(findNode(intoB.nodes, intoB.ids[0])!.name).toBe('Ground')
    const intoA = pasteCopies(nodes, [copy], 'a', () => `m${n++}`)
    expect(findNode(intoA.nodes, intoA.ids[0])!.name).toBe('Ground Copy')
  })
})

describe('moving a StaticBody and what it holds', () => {
  const M = { tilesetId: '__collision__', x: 0, y: 0 }
  const body = (): CollisionLayerNode => ({
    id: 'c',
    type: 'collision',
    name: 'Walls',
    // a 10 x 5 map: cells (1, 1) and (9, 1)
    data: { 11: { ...M, group: 'g' }, 19: { ...M, group: 'g' } },
    children: [
      { id: 'g', type: 'collisionTiles', name: 'Tiles' },
      { id: 's', type: 'collisionShape', name: '', closed: true, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }] },
    ],
  })

  it('moves every shape by the pixels and every cell by whole tiles, dropping cells pushed off the map', () => {
    const [moved] = moveCollisionLayer([body()], 'c', 32, 64, { width: 10, height: 5 }) as [CollisionLayerNode]
    expect(Object.keys(moved.data ?? {})).toEqual(['32'])
    expect((moved.children[1] as { points: { x: number; y: number }[] }).points[0]).toEqual({ x: 32, y: 64 })
  })

  it('a Node moved with the map size carries the painted cells of the StaticBody inside it', () => {
    const node = { id: 'n', type: 'group', name: 'House', x: 16, y: 32, children: [body()] } as SceneNode
    const [moved] = placeNode([node], 'n', 16 - 32, 32, true, { width: 10, height: 5 }) as [SceneNode & { children: CollisionLayerNode[] }]
    expect(Object.keys(moved.children[0].data ?? {})).toEqual(['10', '18'])
    const [kept] = placeNode([node], 'n', 16 - 32, 32) as [SceneNode & { children: CollisionLayerNode[] }]
    expect(Object.keys(kept.children[0].data ?? {})).toEqual(['11', '19']) // without the size the cells stay
  })
})
