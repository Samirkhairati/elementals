/* eslint-disable @typescript-eslint/no-explicit-any -- loose fixtures on purpose */
// Map scenes (shared/mapScene.ts, docs/scripting-v2-plan.md S4): a scene file that is a whole map. It reads back as the map it was,
// opens in the editor as that map, and placed into another map it brings its tiles and collision but not its terrain.
import { describe, expect, it } from 'vitest'
import { cleanMapInfo, isMapScene, mapOfScene, mapSceneMapId, playMapOfScene, SCENE_STAGE_START, sceneOfMap, withoutMapOnly } from '../../../shared/mapScene'
import { cleanSceneFile, type SceneFile } from '../../../shared/scenes'
import { expandInstance, type SceneResolver } from '../../../shared/sceneInstance'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { walk, type InstanceNode, type SceneNode } from '../../../shared/sceneTree'
import { mapAsScene, newMapScene, sceneAsMap } from './sceneDocument'
import type { MapData } from '@/types/editor'

const tile = (x: number) => ({ tilesetId: 'outside.png', x, y: 0 })
const wall = { tilesetId: '__collision__', x: 0, y: 0, group: 'wt' }

const LOOK = { id: 'look', type: 'look', name: 'Look', look: { default: { exposure: 0.5 } } }

/** A 4 x 3 cave: floor tiles in two corners, a wall cell, terrain, an entity on tile (2, 1) and a sign picture. */
const cave = (): MapData =>
  ({
    name: 'Cave',
    fileName: 'cave.json',
    folderPath: null,
    width: 4,
    height: 3,
    settings: { playerZ: 30 },
    vars: [{ name: 'lit', type: 'bool', initial: false }],
    schemaVersion: 13,
    nodes: [
      { ...LOOK },
      { id: 'floor', type: 'tile', name: 'Floor', data: { 0: tile(1), 11: tile(2) }, children: [] },
      { id: 'terrain', type: 'terrain', name: 'Terrain', data: { 5: { kind: 'water' } } },
      { id: 'walls', type: 'collision', name: 'StaticBody', data: { 3: wall }, children: [{ id: 'wt', type: 'collisionTiles', name: 'Tiles' }] },
      { id: 'bat', type: 'entity', name: 'Bat', x: 2 * 32 + 16, y: 2 * 32, components: { Transform: { x: 2 * 32 + 16, y: 2 * 32, free: false } }, children: [] },
    ],
  }) as any

const nodeOf = (nodes: readonly SceneNode[], id: string): any => walk(nodes).find((e) => e.node.id === id)?.node

describe('a map as a scene and back', () => {
  it('wraps the map in a root at (0, 0) with its cells as offsets of the first tile, and the map fields in `map`', () => {
    const file = sceneOfMap(cave())
    expect(isMapScene(file)).toBe(true)
    expect(file.root).toMatchObject({ type: 'group', name: 'Cave', x: 0, y: 0 })
    expect(file.level).toEqual({ width: 4, height: 3, settings: { playerZ: 30 }, vars: [{ name: 'lit', type: 'bool', initial: false }] })
    // the map's look is a Look among the nodes, at the back
    expect((file.root as any).children[0]).toEqual(LOOK)
    const floor = nodeOf([file.root], 'floor')
    expect(floor.data).toEqual({ '0,0': tile(1), '3,2': tile(2) })
    expect(nodeOf([file.root], 'walls').data).toEqual({ '3,0': wall })
    // the entity is relative to the first tile's anchor now
    expect(nodeOf([file.root], 'bat')).toMatchObject({ x: 64, y: 32, components: { Transform: { x: 64, y: 32 } } })
    // the terrain keeps its map cells (a map scene has a fixed size)
    expect(nodeOf([file.root], 'terrain').data).toEqual({ 5: { kind: 'water' } })
  })

  it('a light of its own survives the scene file and is exported cleaned, as the map property `sun`', () => {
    const sun = { hour: 16.5, darkness: 7, characters: true }
    const back = mapOfScene('levels/cave', cleanSceneFile(JSON.parse(JSON.stringify(sceneOfMap({ ...cave(), settings: { sun } }))))!)!
    expect(back.settings).toEqual({ sun })
    const prop = convertEditorMapToTiled(back, []).properties?.find((p) => p.name === 'sun')
    expect(JSON.parse(String(prop?.value))).toEqual({ hour: 16.5, darkness: 1, characters: true })
    expect(convertEditorMapToTiled(cave(), []).properties?.some((p) => p.name === 'sun')).toBe(false)
  })

  it('reads back as the same map; the export is the same as the map\'s', () => {
    const map = cave()
    const back = mapOfScene('levels/cave', sceneOfMap(map))!
    expect(back).toMatchObject({ name: 'Cave', width: 4, height: 3, settings: { playerZ: 30 } })
    expect(back.nodes).toEqual(map.nodes)
    const tilesets = [{ name: 'outside', fileName: 'outside.png', width: 256, height: 256 }]
    expect(convertEditorMapToTiled(back, tilesets)).toEqual(convertEditorMapToTiled(map, tilesets))
    expect(mapOfScene('x', { schemaVersion: 12, kind: 'node', root: { id: 'r', type: 'group', name: 'R', children: [] } as any })).toBeNull()
  })

  it('keeps the root id it is given, unless a node of the map has it', () => {
    expect(sceneOfMap(cave(), {}, 'root-1').root.id).toBe('root-1')
    expect(sceneOfMap(cave(), {}, 'bat').root.id).toBe('map')
  })

  it('a scene file keeps its map info when read; a broken one is a plain scene', () => {
    const file = cleanSceneFile(JSON.parse(JSON.stringify(sceneOfMap(cave()))))!
    expect(file.level).toMatchObject({ width: 4, height: 3 })
    expect(cleanSceneFile({ kind: 'node', root: { id: 'r', type: 'group', name: 'R', children: [] }, map: { width: 0, height: 3 } })!.level).toBeUndefined()
    // a file saved before `level` says `map`: read the same
    expect(cleanSceneFile({ kind: 'node', root: { id: 'r', type: 'group', name: 'R', children: [] }, map: { width: 2, height: 3 } })!.level).toEqual({ width: 2, height: 3 })
    expect(cleanSceneFile({ kind: 'node', root: { id: 'r', type: 'group', name: 'R', children: [] }, level: { width: 5, height: 1 } })!.level).toEqual({ width: 5, height: 1 })
    expect(cleanMapInfo({ width: 2.5, height: 3 })).toBeUndefined()
    expect(cleanMapInfo({ width: 2, height: 3, pixelWidth: 70, look: 'x' })).toEqual({ width: 2, height: 3, pixelWidth: 70 })
  })

  it('a file saved before schema 13 has the look of its map in `level`: read as a Look at the back', () => {
    const file = cleanSceneFile({ schemaVersion: 12, kind: 'node', root: { id: 'r', type: 'group', name: 'R', children: [{ id: 't', type: 'tile', name: 'T', data: {}, children: [] }] }, level: { width: 2, height: 3, look: LOOK.look } })!
    expect(file.level).toEqual({ width: 2, height: 3 })
    expect(mapOfScene('r', file)!.nodes.map((n) => [n.type, n.name])).toEqual([['look', 'Look'], ['tile', 'T']])
  })

  it('game map ids are the last part of the scene id, made file-safe', () => {
    expect(mapSceneMapId('levels/Cave 2')).toBe('cave-2')
    expect(mapSceneMapId('dungeon')).toBe('dungeon')
  })
})

describe('placed into another map', () => {
  const scenes: Record<string, SceneFile> = { 'levels/cave': sceneOfMap(cave()) }
  const resolve: SceneResolver = (id) => scenes[id]

  it('brings its tiles, collision and entities to the tile it stands on, and leaves its terrain behind', () => {
    // its corner on tile (5, 2) of a bigger map
    const inst: InstanceNode = { id: 'room', type: 'instance', name: 'Room', scene: 'levels/cave', x: 5 * 32 + 16, y: 3 * 32 }
    const { node, problems } = expandInstance(inst, resolve)
    expect(problems).toEqual([])
    const nodes = [node]
    expect(nodeOf(nodes, 'room/terrain')).toBeUndefined()
    expect(nodeOf(nodes, 'room/look')).toBeUndefined() // the look of a map stays behind too
    expect(nodeOf(nodes, 'room/floor').cellAnchor).toEqual({ x: 5 * 32 + 16, y: 3 * 32 })
    expect(nodeOf(nodes, 'room/bat')).toMatchObject({ x: 7 * 32 + 16, y: 4 * 32, components: { Transform: { x: 7 * 32 + 16, y: 4 * 32 } } })
    const host = { name: 'World', width: 10, height: 8, nodes } as any
    const tiled = convertEditorMapToTiled(host, [{ name: 'outside', fileName: 'outside.png', width: 256, height: 256 }], resolve)
    const floor = tiled.layers.find((l: any) => l.name === 'Floor') as any
    // (0, 0) -> (5, 2) and (3, 2) -> (8, 4)
    const painted = floor.data.flatMap((v: number, i: number) => (v ? [i] : []))
    expect(painted).toEqual([2 * 10 + 5, 4 * 10 + 8])
  })

  it('withoutMapOnly drops terrain and plugin layers at any depth', () => {
    const tree = [{ id: 'g', type: 'group', name: 'G', children: [{ id: 't', type: 'terrain', name: 'T' }, { id: 'p', type: 'pluginLayer', name: 'P', kind: 'x' }, { id: 'k', type: 'tile', name: 'K', children: [] }] }] as any
    expect(walk(withoutMapOnly(tree)).map((e) => e.node.id)).toEqual(['g', 'k'])
    const plain = [{ id: 'k', type: 'tile', name: 'K', children: [] }] as any
    expect(withoutMapOnly(plain)).toBe(plain)
  })
})

describe('Play scene', () => {
  it('a plain scene stands in the middle of the 20 x 15 stage, the player two tiles below its origin', () => {
    const camp: SceneFile = { schemaVersion: 12, kind: 'node', root: { id: 'camp', type: 'entity', name: 'Camp', x: 0, y: 0, components: { Transform: { x: 0, y: 0 } }, children: [] } as any }
    const { map, start } = playMapOfScene('demo/camp', camp)
    expect([map.width, map.height]).toEqual([20, 15])
    expect(map.nodes[0]).toMatchObject({ x: 10 * 32 + 16, y: 8 * 32, components: { Transform: { x: 10 * 32 + 16, y: 8 * 32 } } })
    expect(start).toEqual(SCENE_STAGE_START)
    expect(start).toEqual({ col: 10, row: 9 })
    expect(camp.root).toMatchObject({ x: 0, y: 0 })
  })

  it('a map scene is played on itself, from the map\'s centre', () => {
    const { map, start } = playMapOfScene('levels/cave', sceneOfMap(cave()))
    expect([map.width, map.height]).toEqual([4, 3])
    expect(start).toBeUndefined()
  })
})

describe('in the editor', () => {
  it('opens as the map it is (full size, its own nodes) and saves back as the same scene', () => {
    const file = cleanSceneFile(JSON.parse(JSON.stringify(sceneOfMap(cave(), { icon: 'map' }))))!
    const doc = sceneAsMap('levels/cave', file)
    expect(doc).toMatchObject({ width: 4, height: 3, settings: { playerZ: 30 }, scene: { id: 'levels/cave', icon: 'map', map: { rootId: 'map', name: 'Cave' } } })
    expect(doc.nodes.map((n) => n.id)).toEqual(['look', 'floor', 'terrain', 'walls', 'bat'])
    const saved = mapAsScene({ ...doc, nodes: [...doc.nodes, { id: 'extra', type: 'group', name: 'Extra', children: [] } as any] })
    expect(saved.root.id).toBe('map')
    expect(saved.root.name).toBe('Cave')
    expect(saved.icon).toBe('map')
    expect(mapOfScene('levels/cave', saved)!.nodes.map((n) => n.id)).toEqual(['look', 'floor', 'terrain', 'walls', 'bat', 'extra'])
  })

  it('Save as Map Scene names it under maps/, free among the scenes', () => {
    const { id, file } = newMapScene(cave(), ['maps/cave'])
    expect(id).toBe('maps/cave-2')
    expect(file.level?.width).toBe(4)
    expect(file.icon).toBe('map')
  })
})

describe('a level keeps the tiles past its bounds (the infinite canvas)', () => {
  it('opens with them as offsets and gives the file back as it was', () => {
    const map = {
      name: 'Lab',
      width: 2,
      height: 2,
      nodes: [{ id: 'f', type: 'tile', name: 'floor', cellAnchor: { x: 16, y: 32 }, data: { '0,0': { tilesetId: 'a.png', x: 0, y: 0 }, '-3,-1': { tilesetId: 'a.png', x: 1, y: 0 } }, children: [] }],
    } as unknown as Parameters<typeof sceneOfMap>[0]
    const file = sceneOfMap(map)
    const opened = mapOfScene('maps/lab', file)!
    expect(opened.nodes[0]).toMatchObject({ cellAnchor: { x: 16, y: 32 }, data: { '0,0': expect.anything(), '-3,-1': expect.anything() } })
    // a layer inside the bounds is written in map cells, as a map file writes it
    const inside = mapOfScene('maps/lab', sceneOfMap({ ...map, nodes: [{ ...map.nodes[0], data: { '1,1': { tilesetId: 'a.png', x: 0, y: 0 } } } as never] }))!
    expect(inside.nodes[0]).toMatchObject({ data: { '3': expect.anything() } })
    expect('cellAnchor' in inside.nodes[0]).toBe(false)
  })
})
