/* eslint-disable @typescript-eslint/no-explicit-any -- loose map fixtures */
import { describe, expect, it } from 'vitest'
import { pluginLayerType, pluginLayerTypes } from '../../../shared/plugins/layers'
import { checkPlugins } from '../../../shared/plugins/registry'
import { INSTALLED_PLUGINS } from '../../../shared/plugins/installed'
import { nodeInfoOf } from '../../../shared/nodeTypes'
import { LEGACY_ENCOUNTERS_KIND, typedNodes } from '../../../shared/sceneTreeMigrate'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { validateEditorMap } from '../../../shared/mapSchema'
import { builtInPrefabs } from '../../../shared/prefabs'
import { PREFABS } from '../../../shared/engine/prefabs'
import { componentsOfEntity } from '../../../shared/sceneEntity'
import { commandNodes, entryNodes } from '../../../shared/engine/graph'
import type { EntityNode, SceneNode } from '../../../shared/sceneTree'
import { makeNode, addNode } from './sceneOps'

const KIND = 'creatures.encounters'
const layer = (id = 'enc', kind = KIND, data: Record<string, unknown> = {}): SceneNode => ({ id, type: 'pluginLayer', name: 'Encounters', kind, data }) as SceneNode
const map = (nodes: SceneNode[]): any => ({ name: 'm', width: 2, height: 2, tileWidth: 32, tileHeight: 32, schemaVersion: 12, nodes, entities: [] })
const TILESETS = [{ name: 'grass', fileName: 'grass.png', width: 64, height: 64 }]

describe('plugin map layers', () => {
  it('come from the manifests: Creatures adds Encounters', () => {
    expect(pluginLayerTypes().map((l) => l.kind)).toContain(KIND)
    expect(pluginLayerType(KIND)).toMatchObject({ label: 'Encounters', plugin: 'creatures' })
    expect(pluginLayerType('nope.layer')).toBeUndefined()
    // the row shows the plugin's label and icon
    expect(nodeInfoOf({ type: 'pluginLayer', kind: KIND })).toMatchObject({ label: 'Encounters', icon: 'leaf' })
    expect(nodeInfoOf({ type: 'pluginLayer', kind: 'nope.layer' }).label).toBe('Plugin layer')
  })

  it('are checked: namespaced and defined once', () => {
    expect(checkPlugins(INSTALLED_PLUGINS)).toEqual([])
    const def = { kind: 'other.layer', label: 'L', description: '', icon: 'leaf', accent: '#fff' }
    const bad: any = { id: 'mine', name: 'Mine', version: '1', description: '', layers: [def, { ...def, kind: 'mine.a' }, { ...def, kind: 'mine.a' }] }
    const problems = checkPlugins([bad]).join('\n')
    expect(problems).toMatch(/map layer "other.layer" must be named "mine.<name>"/)
    expect(problems).toMatch(/map layer "mine.a" is defined twice/)
  })

  it('old Encounters layers become the Creatures plugin layer on load, with their cells', () => {
    const old = [{ id: 'enc', type: 'encounters', name: 'encounters', data: { '3': { tilesetId: 'grass.png', x: 0, y: 0 } } }] as unknown as SceneNode[]
    const [node] = typedNodes(old, 11)
    expect(node).toMatchObject({ id: 'enc', type: 'pluginLayer', kind: LEGACY_ENCOUNTERS_KIND, name: 'encounters', data: { '3': { x: 0 } } })
    // idempotent
    expect(typedNodes([node], 12)[0]).toEqual(node)
  })

  it('a map holds one layer of each kind', () => {
    const one = addNode([], makeNode('pluginLayer', 'a', 'Encounters', undefined, KIND))
    expect(one.node).toMatchObject({ type: 'pluginLayer', kind: KIND })
    expect(addNode(one.nodes, makeNode('pluginLayer', 'b', 'Encounters', undefined, KIND)).node).toBeNull()
    expect(addNode(one.nodes, makeNode('pluginLayer', 'c', 'Spots', undefined, 'fishing.spots')).node).not.toBeNull()
    const report = validateEditorMap(map([layer('a'), layer('b'), layer('c', 'fishing.spots')]))
    expect(report.warnings.join('\n')).toMatch(/more than one "creatures.encounters" layer/)
    expect(report.warnings.join('\n')).toMatch(/no installed plugin defines the map layer "fishing.spots"/)
    expect(validateEditorMap(map([layer('a', 'Bad')])).errors.join('\n')).toMatch(/kind must be a plugin map layer/)
  })

  it('export as a hidden tile layer the plugin reads by its kind, left out while the plugin is off', () => {
    const nodes = [layer('a', KIND, { '1': { tilesetId: 'grass.png', x: 1, y: 0 } })]
    const tiled = convertEditorMapToTiled(map(nodes), TILESETS)
    const out = tiled.layers.find((l) => l.name === 'Encounters')!
    expect(out).toMatchObject({ type: 'tilelayer', visible: false })
    expect(out.data![1]).toBeGreaterThan(0)
    expect(out.properties).toEqual(expect.arrayContaining([{ name: 'kind', type: 'string', value: KIND }, { name: 'plugin', type: 'string', value: 'creatures' }]))
    expect(convertEditorMapToTiled(map(nodes), TILESETS, undefined, { enabledPlugins: ['creatures'] }).layers.some((l) => l.name === 'Encounters')).toBe(true)
    expect(convertEditorMapToTiled(map(nodes), TILESETS, undefined, { enabledPlugins: [] }).layers.some((l) => l.name === 'Encounters')).toBe(false)
  })
})

describe('plugin prefabs', () => {
  it('the Trainer is the Creatures plugin\'s, not core', () => {
    expect(PREFABS.map((p) => p.id)).not.toContain('trainer')
    const trainer = builtInPrefabs().find((p) => p.id === 'creatures.trainer')!
    expect(trainer).toMatchObject({ name: 'Trainer', plugin: 'creatures' })
    // core prefabs carry no plugin
    expect(builtInPrefabs().find((p) => p.id === 'npc')!.plugin).toBeUndefined()
    // without the plugin installed there is no Trainer
    expect(builtInPrefabs([]).some((p) => p.id === 'creatures.trainer')).toBe(false)
  })

  it('the Trainer has a Sight, a Trainer Team and walks up, talks and starts the battle when spotted or talked to', () => {
    const node = builtInPrefabs().find((p) => p.id === 'creatures.trainer')!.node as EntityNode
    const c = componentsOfEntity(node) as any
    expect(c.Sight).toMatchObject({ range: 4, width: 1, spread: 0 })
    expect(c['creatures.trainerTeam']).toEqual({ trainer: '', team: [] })
    const [challenge] = c.Event.states
    expect(entryNodes(challenge.graph).map((n: any) => n.type)).toEqual(['onInteract', 'onSpotted'])
    const types = c.Event.states.flatMap((s: any) => commandNodes(s.graph).map((n: any) => n.type))
    expect(types).toEqual(['emote', 'approach', 'showText', 'creatures.startBattle', 'showText', 'setVar', 'showText'])
  })
})
