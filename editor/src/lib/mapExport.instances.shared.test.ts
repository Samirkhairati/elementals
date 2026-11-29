/* eslint-disable @typescript-eslint/no-explicit-any -- loose fixtures on purpose */
import { describe, expect, it } from 'vitest'
import { convertEditorMapToTiled, serializeTiledMap } from '../../../shared/mapExport'
import { validateEditorMap } from '../../../shared/mapSchema'
import { expandInstance, type SceneResolver } from '../../../shared/sceneInstance'
import type { SceneFile } from '../../../shared/scenes'
import type { InstanceNode, SceneNode } from '../../../shared/sceneTree'

const npc = (): SceneNode =>
  ({
    id: 'npc',
    type: 'entity',
    name: 'Villager',
    x: 0,
    y: 0,
    components: { Transform: { x: 0, y: 0, depth: 20 }, Movement: { controller: 'wander', speed: 20 } },
    children: [{ id: 'npc-sprite', type: 'animatedSprite', name: 'Sprite', props: {} }],
  }) as any

const scenes: Record<string, SceneFile> = { 'npcs/villager': { schemaVersion: 12, kind: 'node', root: npc() } }
const resolve: SceneResolver = (id) => scenes[id]

const instance: InstanceNode = { id: 'inst-1', type: 'instance', name: 'Bob', scene: 'npcs/villager', x: 80, y: 96, overrides: { npc: { components: { Movement: { speed: 30 } } } } }

const mapWith = (nodes: SceneNode[]): any => ({
  name: 'town',
  width: 5,
  height: 5,
  schemaVersion: 12,
  nodes: [{ id: 'g', type: 'group', name: 'Things', children: nodes }],
})

describe('export flattens instances', () => {
  it('exports exactly like the same map with the instance replaced by its expanded copy', () => {
    const withInstance = convertEditorMapToTiled(mapWith([instance]), [], resolve)
    const expanded = expandInstance(instance, resolve).node
    const flat = convertEditorMapToTiled(mapWith([expanded]), [])
    expect(serializeTiledMap(withInstance)).toBe(serializeTiledMap(flat))
    const entity: any = withInstance.entities?.[0]
    expect(entity).toMatchObject({ id: 'inst-1', name: 'Bob', x: 80, y: 96 })
    expect(entity.components.Movement.speed).toBe(30)
    expect(entity.components.Transform).toMatchObject({ x: 80, y: 96 })
  })

  it('exports a missing scene as an empty Node, never as an instance', () => {
    const tiled = convertEditorMapToTiled(mapWith([{ ...instance, scene: 'gone' }]), [], resolve)
    expect(tiled.entities).toEqual([])
    expect(JSON.stringify(tiled)).not.toContain('instance')
  })
})

describe('validating instances', () => {
  it('reports a missing scene as a warning and a scene that instances itself as an error', () => {
    const missing = validateEditorMap(mapWith([{ ...instance, scene: 'gone' }]), { scenes: resolve })
    expect(missing.ok).toBe(true)
    expect(missing.warnings.join('\n')).toContain('missing-scene')
    const loop: Record<string, SceneFile> = { a: { schemaVersion: 12, kind: 'node', root: { id: 'r', type: 'instance', name: 'A', scene: 'a' } as any } }
    const cyc = validateEditorMap(mapWith([{ ...instance, scene: 'a' }]), { scenes: (id) => loop[id] })
    expect(cyc.ok).toBe(false)
    expect(cyc.errors.join('\n')).toContain('scene-cycle')
  })

  it('checks the scene entities like the map ones, and is quiet for a good instance', () => {
    const good = validateEditorMap(mapWith([instance]), { scenes: resolve })
    expect(good.errors).toEqual([])
    expect(good.warnings).toEqual([])
    const noScene = validateEditorMap(mapWith([{ ...instance, scene: '' }]), {})
    expect(noScene.errors.join('\n')).toContain('scene must be a scene id')
  })

  it("checks a scene's offset cells as the map cells the instance paints (tiles in scenes)", () => {
    const hut: SceneFile = {
      schemaVersion: 12,
      kind: 'node',
      root: { id: 'hut', type: 'group', name: 'Hut', x: 0, y: 0, children: [{ id: 'roof', type: 'tile', name: 'Roof', cellAnchor: { x: 0, y: 0 }, data: { '-1,-1': { tilesetId: 'outside.png', x: 1, y: 0 }, '0,0': { tilesetId: 'outside.png', x: 2, y: 0 } }, children: [] }] } as any,
    }
    const onTile = (col: number, row: number): InstanceNode => ({ id: 'h1', type: 'instance', name: 'Hut', scene: 'huts/hut', x: col * 32 + 16, y: (row + 1) * 32 })
    const checked = validateEditorMap(mapWith([onTile(2, 2)]), { scenes: (id) => (id === 'huts/hut' ? hut : undefined) })
    expect(checked.errors).toEqual([])
    // a cell that falls off the map is left out, as the export leaves it out
    expect(validateEditorMap(mapWith([onTile(0, 0)]), { scenes: (id) => (id === 'huts/hut' ? hut : undefined) }).errors).toEqual([])
  })
})
