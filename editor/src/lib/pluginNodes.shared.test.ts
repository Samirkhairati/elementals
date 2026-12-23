// Plugin node types (docs/phase6-plan.md A5): the `pluginNode` tree type, its schema check, moves, the export's
// `pluginNodes`, the editor's new node and the canvas boxes.
import { describe, expect, it } from 'vitest'
import { pluginNodeType, pluginNodeTypes, pluginNodeValues, pluginOfNodeKind } from '../../../shared/plugins/pluginNodes'
import { canHold, nodeAnchor, translateSubtree, type PluginNodeNode, type SceneNode } from '../../../shared/sceneTree'
import { nodeInfoOf } from '../../../shared/nodeTypes'
import { convertEditorMapToTiled, exportPluginNodes } from '../../../shared/mapExport'
import { validateEditorMap } from '../../../shared/mapSchema'
import { SCHEMA_VERSION } from '../../../shared/engine/types'
import type { EditorMap } from '../../../shared/mapTypes'
import { makeNode } from './sceneOps'
import { sceneIndex } from './sceneIndex'
import { pluginNodeBoxes } from './pluginNodeView'
import { INSTALLED_PLUGINS } from '../../../shared/plugins/installed'
import { testingManifest } from '../../../shared/plugins/testing/manifest'
import type { PluginManifest } from '../../../shared/plugins/types'

// The test-only plugin (shared/plugins/testing) is installed too: it has every extension point. The test setup already loaded
// the registry, so it is added to the list instead of mocked.
;(INSTALLED_PLUGINS as PluginManifest[]).push(testingManifest)

const flies = (over: Partial<PluginNodeNode> = {}): PluginNodeNode => ({ id: 'ff', type: 'pluginNode', name: 'Sparks', kind: 'testing.sparks', x: 160, y: 160, width: 128, height: 96, props: { count: 3 }, ...over })

describe('plugin node types', () => {
  it('come from the manifests with their defaults on the fields', () => {
    const info = pluginNodeType('testing.sparks')!
    expect(info.plugin).toBe('testing')
    expect(info.props.find((p) => p.key === 'count')?.default).toBe(10)
    expect(pluginNodeTypes().map((t) => t.kind)).toContain('testing.sparks')
    expect(pluginNodeValues('testing.sparks', { count: 3 })).toEqual({ count: 3, color: '#fde68a', speed: 18, always: true })
    expect(pluginNodeValues('testing.sparks', 'junk')).toMatchObject({ count: 10 })
    expect(pluginOfNodeKind('testing.sparks')).toBe('testing')
    expect(nodeInfoOf({ type: 'pluginNode', kind: 'testing.sparks' }).label).toBe('Sparks')
  })

  it('a new one gets the type size in pixels and no own values', () => {
    expect(makeNode('pluginNode', 'n1', 'Sparks', 'group', 'testing.sparks')).toMatchObject({ type: 'pluginNode', kind: 'testing.sparks', width: 128, height: 96, props: {} })
  })

  it('sits in the map root, a Node or an entity, and moves with what holds it', () => {
    expect(canHold([], 'pluginNode')).toBe(true)
    expect(canHold([{ id: 'g', type: 'group', name: 'G', children: [] } as SceneNode], 'pluginNode')).toBe(true)
    expect(canHold([{ id: 'e', type: 'entity', name: 'E', x: 0, y: 0, children: [] } as unknown as SceneNode], 'pluginNode')).toBe(true)
    expect(nodeAnchor(flies())).toEqual({ x: 160, y: 160 })
    const group: SceneNode = { id: 'g', type: 'group', name: 'G', x: 0, y: 0, children: [flies()] }
    const moved = translateSubtree(group, 32, -32) as { children: PluginNodeNode[] }
    expect(moved.children[0]).toMatchObject({ x: 192, y: 128 })
  })

  it('the map check wants a kind, numbers and an object of props, and warns of an unknown type', () => {
    const map = (node: unknown) => ({ name: 'm', width: 4, height: 4, schemaVersion: SCHEMA_VERSION, nodes: [node] })
    expect(validateEditorMap(map(flies())).errors).toEqual([])
    expect(validateEditorMap(map({ ...flies(), width: 'x' })).ok).toBe(false)
    expect(validateEditorMap(map({ ...flies(), props: [] })).ok).toBe(false)
    expect(validateEditorMap(map({ ...flies(), kind: 'gone.thing' })).warnings.join()).toMatch(/gone\.thing/)
  })
})

describe('the export of plugin nodes', () => {
  const entity: SceneNode = { id: 'cart', type: 'entity', name: 'Cart', x: 160, y: 160, components: {}, children: [flies({ id: 'inner', visible: false })] } as unknown as SceneNode

  it('writes each with its values, its parent entity and whether it is shown; an off plugin is left out', () => {
    const nodes: SceneNode[] = [flies(), entity]
    expect(exportPluginNodes(nodes)).toEqual([
      { id: 'ff', name: 'Sparks', kind: 'testing.sparks', plugin: 'testing', x: 160, y: 160, width: 128, height: 96, props: { count: 3, color: '#fde68a', speed: 18, always: true }, visible: true },
      expect.objectContaining({ id: 'inner', parent: 'cart', visible: false }),
    ])
    expect(exportPluginNodes(nodes, ['creatures'])).toEqual([])
  })

  it('a map has `pluginNodes` only when it holds one', () => {
    const base = { name: 'm', width: 4, height: 4, layers: [], schemaVersion: SCHEMA_VERSION } as unknown as EditorMap
    expect('pluginNodes' in convertEditorMapToTiled({ ...base, nodes: [] } as EditorMap, [])).toBe(false)
    expect(convertEditorMapToTiled({ ...base, nodes: [flies()] } as EditorMap, [], undefined, { enabledPlugins: ['testing'] }).pluginNodes).toHaveLength(1)
    expect('pluginNodes' in convertEditorMapToTiled({ ...base, nodes: [flies()] } as EditorMap, [], undefined, { enabledPlugins: [] })).toBe(false)
  })
})

describe('the canvas boxes', () => {
  it('are bottom-centred on the anchor, dim for an off plugin, left out when hidden', () => {
    const index = sceneIndex([flies(), flies({ id: 'hidden', visible: false })])
    expect(pluginNodeBoxes(index)).toEqual([expect.objectContaining({ left: 96, top: 64, width: 128, height: 96, accent: '#fde68a', enabled: true, label: 'Sparks' })])
    expect(pluginNodeBoxes(index, [])[0].enabled).toBe(false)
  })
})

describe('help of node types (C1)', () => {
  it('every node type says how it works; a plugin type its own help', async () => {
    const { NODE_TYPES, pluginLayerInfo, pluginNodeInfo } = await import('../../../shared/nodeTypes')
    for (const info of Object.values(NODE_TYPES)) expect(info.help.length, info.type).toBeGreaterThan(20)
    expect(pluginNodeInfo('testing.sparks').help).toMatch(/where they are drawn/)
    expect(pluginLayerInfo('creatures.encounters').help).toBe(NODE_TYPES.pluginLayer.help)
  })
})
