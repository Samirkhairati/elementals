/* eslint-disable @typescript-eslint/no-explicit-any -- JSON fixtures and loose node fixtures */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { convertEditorMapToTiled, serializeTiledMap } from '../../../shared/mapExport'
import { validateEditorMap } from '../../../shared/mapSchema'
import { migrateMap } from '../../../shared/engine/migrate'
import { SCHEMA_VERSION } from '../../../shared/engine/types'
import { allEntities, findNode, sortsBelow, walk, type SceneNode } from '../../../shared/sceneTree'
import { componentNodesToFields, hasComponentNodes, nodesOfMap, typedNodes } from '../../../shared/sceneTreeMigrate'
import { componentsOfEntity, engineEntityOf } from '../../../shared/sceneEntity'
import { cleanPrefabsFile } from '../../../shared/prefabs'
import type { EditorMap } from '../../../shared/mapTypes'

// shared/fixtures/schema11 holds a schema 11 map with every kind of component node (Wander, PlayerController, Mover,
// Patrol, Follow, Platform, Sight, Event, YSort shown and hidden) next to what the schema 11 exporter wrote for it. Schema
// 12 moves those nodes into fields; play must not change, so the export is the same file but for the stamped version.

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../shared/fixtures/schema11')
const text = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8')
const oldMap = (): EditorMap => JSON.parse(text('components-v11.map.json'))

const REMOVED = ['wander', 'playerController', 'mover', 'patrol', 'follow', 'platform', 'sight', 'event', 'ySort']

describe('schema 12: component-like nodes leave the tree', () => {
  it('exports a schema 11 map with every component node exactly as the schema 11 exporter did', () => {
    const out = serializeTiledMap(convertEditorMapToTiled(oldMap(), []))
    // (the map's name became the first map property, for the game's map switcher)
    const before = JSON.parse(text('components-v11.tiled.json').replace('"schemaVersion": 11', `"schemaVersion": ${SCHEMA_VERSION}`))
    const { properties, ...rest } = before
    expect(out).toBe(JSON.stringify({ properties: [{ name: 'name', type: 'string', value: oldMap().name }, ...(properties ?? [])], ...rest }, null, 2))
    // and there is something to compare: every controller, the sight, the events and the y-sorted sprites are in it
    const exported = JSON.parse(out)
    const controllers = exported.entities.map((e: any) => e.components.Movement?.controller).filter(Boolean)
    expect(controllers.sort()).toEqual(['follow', 'none', 'patrol', 'platform', 'player', 'wander', 'wander'])
    expect(exported.entities.filter((e: any) => e.components.Sight).map((e: any) => e.id).sort()).toEqual(['e-all', 'e-patrol'])
    expect(exported.entities.filter((e: any) => e.components.Event).map((e: any) => e.id)).toEqual(['e-all'])
  })

  it('migrates it to a tree without those nodes, and the same map exports the same file again', () => {
    const migrated = migrateMap(oldMap()).value as any
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION)
    for (const { node } of walk(migrated.nodes)) expect(REMOVED).not.toContain(node.type)
    expect(validateEditorMap(migrated, { tilesets: [] }).errors).toEqual([])
    expect(serializeTiledMap(convertEditorMapToTiled(migrated, []))).toBe(serializeTiledMap(convertEditorMapToTiled(oldMap(), [])))
  })

  it('is idempotent: migrating again changes nothing and gives the same object', () => {
    const once = migrateMap(oldMap())
    expect(once.changed).toBe(true)
    const twice = migrateMap(once.value)
    expect(twice.changed).toBe(false)
    expect(twice.value).toBe(once.value)
    const nodes = nodesOfMap(once.value)
    expect(typedNodes(nodes)).toBe(nodes)
    expect(componentNodesToFields(nodes)).toBe(nodes)
    expect(hasComponentNodes(nodes)).toBe(false)
  })

  it('turns every movement node into components.Movement with its controller, keeping the props', () => {
    const nodes = nodesOfMap(migrateMap(oldMap()).value)
    const movement = (id: string) => (findNode(nodes, id) as any).components.Movement
    expect(movement('e-wander')).toMatchObject({ controller: 'wander', speed: 30, wanderRadius: 4 })
    expect(movement('e-player')).toMatchObject({ controller: 'player', speed: 90, canRun: true })
    expect(movement('e-mover')).toMatchObject({ controller: 'none', speed: 45 })
    expect(movement('e-patrol')).toMatchObject({ controller: 'patrol', pathMode: 'pingpong', path: [{ x: 2, y: 0 }, { x: 2, y: 2 }] })
    expect(movement('e-follow')).toMatchObject({ controller: 'follow', followTarget: 'e-patrol', followDistance: 2 })
    expect(movement('e-platform')).toMatchObject({ controller: 'platform', platformAuto: true, opensTiles: true })
    // Sight and Event go the same way, and the shaped components stay nodes
    const all = findNode(nodes, 'e-all') as any
    expect(all.components.Sight).toEqual({ range: 6 })
    expect(all.components.Event.states.length).toBeGreaterThan(0)
    expect(all.children.map((c: SceneNode) => c.type)).toEqual(['animatedSprite', 'body', 'area'])
    expect(componentsOfEntity(all)).toMatchObject({ Movement: { controller: 'wander' }, Sight: { range: 6 }, Event: expect.any(Object), Collider: { isSolid: true }, Area: expect.any(Object) })
    expect(Object.keys(engineEntityOf(all).components)).toEqual(['Transform', 'Sprite', 'Collider', 'Area', 'Movement', 'Sight', 'Event'])
  })

  it('turns a shown YSort into ySort: true on its Node or entity, a hidden one into nothing', () => {
    const nodes = nodesOfMap(migrateMap(oldMap()).value)
    const on = (id: string) => sortsBelow(findNode(nodes, id)!)
    expect(['sorted', 'e-all', 'e-sorted', 'lone:ysort'].map(on)).toEqual([true, true, true, true])
    expect(['unsorted', 'e-hidden-sort', 'wrapper', 'inner'].map(on)).toEqual([false, false, false, false])
    expect(findNode(nodes, 'unsorted')).not.toHaveProperty('ySort')
    expect(findNode(nodes, 'e-hidden-sort')).not.toHaveProperty('ySort')
    expect((findNode(nodes, 'e-all') as any).ySort).toBe(true)
    // the field is the Node's own: the exporter never sees it as an entity component
    expect(engineEntityOf(findNode(nodes, 'e-all') as any)).not.toHaveProperty('ySort')
  })

  it('leaves the ids of everything that stays', () => {
    const before = new Set(walk(oldMap().nodes as SceneNode[]).filter((e) => !REMOVED.includes(e.node.type)).map((e) => e.node.id))
    const after = new Set(walk(nodesOfMap(migrateMap(oldMap()).value)).map((e) => e.node.id))
    for (const id of before) expect(after.has(id)).toBe(true)
  })

  it('a plain Node that held an Event, Sight or movement node becomes an entity at its anchor', () => {
    const tree = [
      { id: 'door', type: 'group', name: 'Door', x: 48, y: 64, rotation: 90, z: 2, children: [{ id: 'door:event', type: 'event', name: 'Event', props: { states: [] } }, { id: 'p', type: 'picture', name: 'p', graphicId: 'a.png', x: 1, y: 2, children: [] }] },
      { id: 'tidy', type: 'group', name: 'Tidy', ySort: true, children: [{ id: 'tidy:ysort', type: 'ySort', name: 'YSort' }] },
    ]
    const [door, tidy] = typedNodes(tree) as any[]
    expect(door).toMatchObject({ id: 'door', type: 'entity', x: 48, y: 64, rotation: 90, z: 2, components: { Transform: { x: 48, y: 64 }, Event: { states: [] } } })
    expect(door.children.map((c: SceneNode) => c.id)).toEqual(['p'])
    // a YSort alone does not make a Node an entity
    expect(tidy).toMatchObject({ type: 'group', ySort: true })
    expect(tidy.children).toEqual([])
    expect(allEntities([door, tidy]).map((e) => e.id)).toEqual(['door'])
  })

  it('keeps the first movement node when there are several, and tolerates broken props', () => {
    const tree = [{ id: 'e', type: 'entity', name: 'e', x: 0, y: 0, components: { Transform: { x: 0, y: 0 } }, children: [{ id: 'm1', type: 'mover', name: 'Mover', props: { speed: 1 } }, { id: 'm2', type: 'wander', name: 'Wander' }, { id: 'ev', type: 'event', name: 'Event', props: 5 }] }]
    const [e] = typedNodes(tree) as any[]
    expect(e.components.Movement).toEqual({ controller: 'none', speed: 1 })
    expect(e.components.Event).toEqual({})
    expect(e.children).toEqual([])
  })

  it('migrates old maps that were never typed (schema 8, 6) and keeps ySort: true of a schema 12 map', () => {
    const v8 = { name: 'm', width: 2, height: 2, schemaVersion: 8, nodes: [{ id: 'g', type: 'group', name: 'G', children: [{ id: 'g:ysort', type: 'ySort', name: 'YSort' }] }] }
    expect((migrateMap(v8 as any).value as any).nodes[0]).toMatchObject({ id: 'g', ySort: true, children: [] })
    const v6 = { name: 'm', width: 2, height: 2, schemaVersion: 6, nodes: [{ id: 'g', type: 'group', name: 'G', ySort: true, children: [] }] }
    expect((migrateMap(v6 as any).value as any).nodes[0]).toMatchObject({ id: 'g', ySort: true })
    const v12 = { name: 'm', width: 2, height: 2, schemaVersion: SCHEMA_VERSION, nodes: [{ id: 'g', type: 'group', name: 'G', ySort: true, children: [] }] }
    expect(migrateMap(v12 as any)).toEqual({ value: v12, changed: false })
  })

  it('migrates prefabs saved with component nodes (project/prefabs.json), as it migrates maps', () => {
    const saved = {
      prefabs: [
        {
          id: 'guard',
          name: 'Guard',
          node: {
            id: 'guard',
            type: 'entity',
            name: 'Guard',
            x: 0,
            y: 0,
            components: { Transform: { x: 0, y: 0, depth: 10 } },
            children: [{ id: 'guard:sprite', type: 'animatedSprite', name: 'AnimatedSprite', props: { asset: 'characters/elder' } }, { id: 'guard:movement', type: 'patrol', name: 'Patrol', props: { speed: 60, path: [] } }, { id: 'guard:sight', type: 'sight', name: 'Sight', props: { range: 3 } }, { id: 'guard:ysort', type: 'ySort', name: 'YSort' }],
          },
        },
      ],
    }
    const node = cleanPrefabsFile(saved).prefabs[0].node as any
    expect(node.children.map((c: SceneNode) => c.type)).toEqual(['animatedSprite'])
    expect(node).toMatchObject({ ySort: true, components: { Movement: { controller: 'patrol', speed: 60 }, Sight: { range: 3 } } })
    // saved again and loaded again: unchanged
    expect(cleanPrefabsFile({ prefabs: [{ ...saved.prefabs[0], node }] }).prefabs[0].node).toEqual(node)
  })

  it('migrates a pasted node tree (the clipboard of an older session) the same way', () => {
    const pasted = [{ id: 'e', type: 'entity', name: 'e', x: 0, y: 0, components: {}, children: [{ id: 'e:movement', type: 'follow', name: 'Follow', props: { speed: 70 } }] }]
    expect(hasComponentNodes(pasted)).toBe(true)
    expect((typedNodes(pasted)[0] as any).components.Movement).toEqual({ controller: 'follow', speed: 70 })
  })
})
