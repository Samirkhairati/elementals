/* eslint-disable @typescript-eslint/no-explicit-any -- loose node fixtures */
import { describe, expect, it } from 'vitest'
import { NODE_TYPES, nodeInfoOf, nodeTypeInfo, pluginNodeDefaults, pluginNodeTypes, pluginOfNodeKind } from '../../../shared/nodeTypes'
import { componentsOfEntity, entityWithComponents } from '../../../shared/sceneEntity'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import type { EntityNode } from '../../../shared/sceneTree'

const KIND = 'creatures.trainerTeam'
const entity = (children: any[] = []): EntityNode => ({ id: 'e', type: 'entity', name: 'Ace', x: 48, y: 64, components: { Transform: { x: 48, y: 64 } }, children } as any)
const teamNode = { id: 'e:plugin-trainerTeam', type: 'plugin', name: 'trainerTeam', kind: KIND, props: { trainer: 'ace', team: [] } }

describe('node type registry', () => {
  it('lists every built-in type with a label, icon and property schema', () => {
    expect(nodeTypeInfo('picture')).toBe(NODE_TYPES.picture)
    expect(NODE_TYPES.picture.props.map((p) => p.key)).toContain('opacity')
    expect(NODE_TYPES.instance.props.map((p) => p.key)).toEqual(['editable'])
    expect(nodeTypeInfo('nope')).toBeUndefined()
  })

  it('adds the node types of the installed plugins, looked up by kind', () => {
    const team = pluginNodeTypes().find((t) => t.kind === KIND)
    expect(team).toMatchObject({ type: 'plugin', label: 'Trainer Team', plugin: 'creatures', parents: ['group', 'entity'] })
    expect(team!.props.map((p) => p.key)).toEqual(['trainer', 'team'])
    expect(nodeInfoOf({ type: 'plugin', kind: KIND })).toMatchObject({ label: 'Trainer Team' })
    // A kind of a plugin that is not installed falls back to the generic plugin entry.
    expect(nodeInfoOf({ type: 'plugin', kind: 'gone.thing' })).toBe(NODE_TYPES.plugin)
    expect(pluginOfNodeKind(KIND)).toBe('creatures')
    const a = pluginNodeDefaults(KIND)
    expect(a).toEqual({ trainer: '', team: [] })
    expect(pluginNodeDefaults(KIND)).not.toBe(a)
  })
})

describe('plugin nodes as components', () => {
  it('a plugin child node is the component named after its kind, and back', () => {
    const node = entity([teamNode])
    expect(componentsOfEntity(node)[KIND]).toEqual({ trainer: 'ace', team: [] })
    // The bag writes the node's props (no own component of that name), and drops the node when the kind goes.
    const edited = entityWithComponents(node, { ...componentsOfEntity(node), [KIND]: { trainer: 'bea', team: [] } })
    expect((edited.components as any)?.[KIND]).toBeUndefined()
    expect(edited.children).toMatchObject([{ type: 'plugin', kind: KIND, props: { trainer: 'bea' } }])
    const { [KIND]: _gone, ...rest } = componentsOfEntity(node)
    expect(entityWithComponents(node, rest).children).toEqual([])
    // A new one is made when the bag has a kind the node lacks.
    expect(entityWithComponents(entity(), { Transform: { x: 48, y: 64 }, [KIND]: { trainer: 'x', team: [] } }).children).toMatchObject([{ type: 'plugin', kind: KIND }])
  })

  it('exports as a component of the entity, left out while its plugin is off', () => {
    const map: any = { name: 'm', width: 4, height: 4, schemaVersion: 12, nodes: [entity([teamNode])] }
    const bag = (m: ReturnType<typeof convertEditorMapToTiled>) => m.entities?.[0].components as Record<string, unknown> | undefined
    const on = convertEditorMapToTiled(map, [])
    expect(bag(on)?.[KIND]).toEqual({ trainer: 'ace', team: [] })
    const off = convertEditorMapToTiled(map, [], undefined, { enabledPlugins: [] })
    expect(bag(off)?.[KIND]).toBeUndefined()
    expect(bag(convertEditorMapToTiled(map, [], undefined, { enabledPlugins: ['creatures'] }))?.[KIND]).toBeDefined()
  })
})
