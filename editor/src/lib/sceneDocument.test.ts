import { describe, expect, it } from 'vitest'
import { cellPos } from '../../../shared/cellKeys'
import { makeEntity, makeGroup, makeLayer, makeMap, makePicture } from '@/test/helpers'
import { nodeAnchor, translateSubtree, walk, type SceneNode } from '../../../shared/sceneTree'
import { inheritedScene, instanceOf, sceneFromNode, type SceneFile } from '../../../shared/scenes'
import {
  SCENE_DOC_FOLDER,
  SCENE_DOC_ORIGIN,
  countSceneInstances,
  isSceneDoc,
  keepSceneRoot,
  mapAsScene,
  newInstanceProblem,
  placementProblem,
  sceneAsMap,
  withoutMapOnly,
  addLevelProblem,
  levelSizeOf,
  removeLevelProblem,
  withLevel,
  withoutLevel,
} from './sceneDocument'

const lamp = (): SceneFile => sceneFromNode(makeGroup('lamp', [makeGroup('bulb', [], { x: 4, y: -20 }), makePicture('post', { x: 0, y: 0 })], { x: 0, y: 0 }), 'Lamp')
const resolverOf = (files: Record<string, SceneFile>) => (id: string) => files[id]

describe('scene documents: sceneAsMap / mapAsScene', () => {
  it('opens a scene as a blank 20 x 15 map holding only its root, the anchor in the middle', () => {
    const doc = sceneAsMap('props/lamp', lamp())
    expect(isSceneDoc(doc)).toBe(true)
    expect(doc).toMatchObject({ width: 20, height: 15, folderPath: SCENE_DOC_FOLDER, fileName: 'props/lamp', scene: { id: 'props/lamp' } })
    expect(doc.nodes).toHaveLength(1)
    expect(nodeAnchor(doc.nodes[0])).toEqual(SCENE_DOC_ORIGIN)
    // What the root holds went along: the bulb is still 4 right and 20 up from it.
    const bulb = walk(doc.nodes).find((e) => e.node.id === 'bulb')?.node
    expect(nodeAnchor(bulb as SceneNode)).toEqual({ x: SCENE_DOC_ORIGIN.x + 4, y: SCENE_DOC_ORIGIN.y - 20 })
    expect(SCENE_DOC_ORIGIN.x).toBeLessThan(20 * 32)
    expect(SCENE_DOC_ORIGIN.y).toBeLessThan(15 * 32)
  })

  it('saves back with the root at (0, 0): the round trip is lossless, and a root that was moved is brought back', () => {
    const file = { ...lamp(), description: 'A lamp post', icon: 'lamp' }
    expect(mapAsScene(sceneAsMap('lamp', file))).toEqual(file)
    const moved = sceneAsMap('lamp', file)
    // Moved on the canvas (what it holds goes along).
    const back = mapAsScene({ ...moved, nodes: [translateSubtree(moved.nodes[0], 64, 32)] })
    expect(nodeAnchor(back.root)).toEqual({ x: 0, y: 0 })
    expect(nodeAnchor(walk([back.root]).find((e) => e.node.id === 'bulb')!.node)).toEqual({ x: 4, y: -20 })
  })

  it('an inherited scene (its root an Instance) opens and saves like any other', () => {
    const file = inheritedScene('props/lamp', 'root', 'Tall lamp')
    const doc = sceneAsMap('props/tall', file)
    expect(doc.nodes[0]).toMatchObject({ type: 'instance', scene: 'props/lamp', x: SCENE_DOC_ORIGIN.x, y: SCENE_DOC_ORIGIN.y })
    expect(mapAsScene(doc).root).toMatchObject({ type: 'instance', scene: 'props/lamp', x: 0, y: 0 })
  })

  it('tiles travel with the scene: offsets from the origin tile in the file and in the document (S3, phase 2)', () => {
    const tile = (x: number) => ({ tilesetId: 'outside.png', x, y: 0 })
    const file = sceneFromNode(
      makeGroup('hut', [
        makeLayer('floor', { cellAnchor: { x: 0, y: 0 }, data: { '0,0': tile(1), '-1,-2': tile(2) } }),
        { id: 'walls', type: 'collision', name: 'StaticBody', cellAnchor: { x: 0, y: 0 }, data: { '1,0': { tilesetId: '__collision__', x: 0, y: 0, group: 'wt' } }, children: [{ id: 'wt', type: 'collisionTiles', name: 'Tiles' }] } as SceneNode,
      ], { x: 0, y: 0 }),
      'Hut',
    )
    const doc = sceneAsMap('hut', file)
    // The document keeps the offsets; their anchor moved with the root to the origin's tile, (10, 7) of the canvas.
    const floor = walk(doc.nodes).find((e) => e.node.id === 'floor')!.node as { data: Record<string, unknown>; cellAnchor?: unknown }
    expect(floor.cellAnchor).toEqual(SCENE_DOC_ORIGIN)
    expect(Object.keys(floor.data).sort()).toEqual(['-1,-2', '0,0'])
    expect(cellPos(floor, '-1,-2', 20)).toEqual({ col: 9, row: 5 })
    const walls = walk(doc.nodes).find((e) => e.node.id === 'walls')!.node as { data: Record<string, unknown> }
    expect(Object.keys(walls.data)).toEqual(['1,0'])
    // Saved back: offsets again, the anchor at the origin.
    const back = mapAsScene(doc)
    expect(back).toEqual(file)
    // A cell painted in the document becomes an offset too.
    const painted = { ...doc, nodes: [{ ...doc.nodes[0], children: (doc.nodes[0] as { children: SceneNode[] }).children.map((c) => (c.id === 'floor' ? { ...c, data: { ...(c as { data: object }).data, '2,1': tile(3) } } : c)) } as SceneNode] }
    const saved = walk([mapAsScene(painted).root]).find((e) => e.node.id === 'floor')!.node as { data: Record<string, unknown>; cellAnchor: unknown }
    expect(saved.data['2,1']).toEqual(tile(3))
    expect(saved.cellAnchor).toEqual({ x: 0, y: 0 })
  })

  it('a map of the project is not a scene document', () => {
    expect(isSceneDoc(makeMap())).toBe(false)
  })
})

describe('scene documents: one root', () => {
  const root = (children: SceneNode[] = []) => makeGroup('root', children, { x: 0, y: 0 })

  it('a node added at the top level goes under the root, after what it already holds', () => {
    const prev = [root([makeGroup('a')])]
    const next = keepSceneRoot(prev, [prev[0], makeGroup('b')])
    expect(next).toHaveLength(1)
    expect((next[0] as { children: SceneNode[] }).children.map((c) => c.id)).toEqual(['a', 'b'])
  })

  it('the root cannot be deleted or cut: the old tree stays', () => {
    const prev = [root([makeGroup('a')])]
    expect(keepSceneRoot(prev, [])).toBe(prev)
    expect(keepSceneRoot(prev, [makeGroup('other')])).toBe(prev)
  })

  it('renaming or editing inside the root is untouched, and the same array comes back', () => {
    const prev = [root([makeGroup('a')])]
    const renamed = [{ ...prev[0], name: 'Lamp' } as SceneNode]
    expect(keepSceneRoot(prev, renamed)).toBe(renamed)
  })

  it('map-only nodes (Terrain, plugin layers) are dropped, wherever they are; TileMaps and StaticBodies stay (S3)', () => {
    const prev = [root()]
    const next = keepSceneRoot(prev, [root([makeLayer('ground', { type: 'terrain' }), makeGroup('keep', [makeLayer('inner', { type: 'terrain' })]), makeLayer('tiles')])])
    expect((next[0] as { children: SceneNode[] }).children.map((c) => c.id)).toEqual(['keep', 'tiles'])
    expect(((next[0] as { children: SceneNode[] }).children[0] as { children: SceneNode[] }).children).toEqual([])
    expect(withoutMapOnly([makeGroup('g')])).toHaveLength(1)
    const same = [makeGroup('g')]
    expect(withoutMapOnly(same)).toBe(same)
  })

  it('nothing goes at the top of an inherited scene: its root is an Instance and holds no children', () => {
    const prev: SceneNode[] = [instanceOf('lamp', 'root', 'Tall')]
    expect(keepSceneRoot(prev, [prev[0], makeGroup('b')])).toBe(prev)
  })
})

describe('scene documents: a scene cannot hold itself', () => {
  const files: Record<string, SceneFile> = {
    a: sceneFromNode(makeGroup('a', [instanceOf('b', 'ib', 'B')]), 'A'),
    b: sceneFromNode(makeGroup('b', [instanceOf('c', 'ic', 'C')]), 'B'),
    c: sceneFromNode(makeGroup('c'), 'C'),
    d: inheritedScene('a', 'd-root', 'D'),
  }
  const resolve = resolverOf(files)

  it('refuses an instance of the scene itself and of any scene that holds it, however deep', () => {
    expect(placementProblem('a', 'a', resolve)).toMatch(/itself/)
    expect(placementProblem('c', 'a', resolve)).toMatch(/"a" already holds an instance of "c" \(a > b > c\)/)
    expect(placementProblem('a', 'd', resolve)).toMatch(/d > a/)
  })

  it('allows the others', () => {
    expect(placementProblem('a', 'c', resolve)).toBeNull()
    expect(placementProblem('c', 'missing', resolve)).toBeNull()
  })

  it('does not loop on a library that already has a cycle', () => {
    const loop = resolverOf({ x: sceneFromNode(makeGroup('x', [instanceOf('y', 'iy', 'Y')]), 'X'), y: sceneFromNode(makeGroup('y', [instanceOf('x', 'ix', 'X')]), 'Y') })
    expect(placementProblem('z', 'x', loop)).toBeNull()
  })

  it('only the instances a change adds are checked', () => {
    const before: SceneNode[] = [makeGroup('root', [instanceOf('a', 'old', 'Old')])]
    const sameAgain = [makeGroup('root', [instanceOf('a', 'old', 'Old'), makeGroup('x')])]
    expect(newInstanceProblem('c', before, sameAgain, resolve)).toBeNull() // "a" already holds "c" but was there before
    const added = [makeGroup('root', [instanceOf('a', 'old', 'Old'), instanceOf('a', 'new', 'New')])]
    expect(newInstanceProblem('c', before, added, resolve)).toMatch(/already holds an instance of "c"/)
  })
})

describe('deleting a scene', () => {
  it('counts the instances on maps and in other scenes', () => {
    const maps = [
      makeMap({ nodes: [makeGroup('g', [instanceOf('lamp', 'i1', 'L'), instanceOf('lamp', 'i2', 'L'), instanceOf('other', 'i3', 'O')])] }),
      makeMap({ nodes: [instanceOf('lamp', 'i4', 'L')] }),
      // an open scene document is its saved file's business, not a map
      { ...makeMap({ nodes: [instanceOf('lamp', 'i5', 'L')] }), scene: { id: 'tower' } },
    ]
    const scenes = [
      { id: 'tower', file: sceneFromNode(makeGroup('t', [instanceOf('lamp', 'i6', 'L')]), 'Tower') },
      { id: 'lamp', file: sceneFromNode(makeGroup('l'), 'Lamp') },
    ]
    expect(countSceneInstances('lamp', maps, scenes)).toEqual({ inMaps: 3, inScenes: 1 })
  })
})

describe('Add / Remove level (the Level card)', () => {
  const room = (): SceneFile => sceneFromNode(makeGroup('room', [makeLayer('floor', { data: { '-1,0': { tilesetId: 't.png', x: 0, y: 0 }, '4,2': { tilesetId: 't.png', x: 0, y: 0 } }, cellAnchor: { x: 16, y: 32 } } as never), makePicture('lamp', { x: 200, y: 40 })], { x: 0, y: 0 }), 'Room')

  it('a scene rooted at a Node becomes a level as big as what lies right of and below its origin', () => {
    const file = room()
    expect(addLevelProblem(file)).toBeNull()
    // the origin moves to the first tile's anchor (16, 32), the floor's own anchor with it to tile (1, 1): its cells reach row 3
    // (and column 0); the lamp, x 200 + 16 and its half tile, 232 px: 8 tiles wide, 4 high
    expect(levelSizeOf('rooms/room', file)).toEqual({ width: 8, height: 4 })
    const level = withLevel(file, { width: 8, height: 4 })
    expect(level.level).toEqual({ width: 8, height: 4 })
    expect(level.root).toBe(file.root)
    const doc = sceneAsMap('rooms/room', level)
    expect(doc.scene?.map).toBeTruthy()
    expect([doc.width, doc.height]).toEqual([8, 4])
  })

  it('a scene rooted at an entity or an instance cannot be a level; a level cannot be added twice', () => {
    expect(addLevelProblem(sceneFromNode(makeEntity('e') as never, 'Elder'))).toMatch(/root is a Node/)
    expect(addLevelProblem(withLevel(room(), { width: 1, height: 1 }))).toMatch(/level already/)
  })

  it('Remove level keeps the tree and drops the level; refused while it holds what only a map can', () => {
    const level = withLevel(room(), { width: 8, height: 4 })
    expect(removeLevelProblem(level)).toBeNull()
    const plain = withoutLevel(level)
    expect(plain.level).toBeUndefined()
    expect(plain.root).toBe(level.root)
    expect(removeLevelProblem(plain)).toMatch(/not a level/)
    const withTerrain = { ...level, root: { ...level.root, children: [{ id: 'terr', type: 'terrain', name: 'Terrain', data: {}, children: [] }] } } as unknown as SceneFile
    expect(removeLevelProblem(withTerrain)).toMatch(/only a map can \(Terrain\)/)
  })
})
