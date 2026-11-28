/* eslint-disable @typescript-eslint/no-explicit-any -- loose node fixtures */
import { describe, expect, it } from 'vitest'
import { NODE_TYPES, nodeTypeInfo } from '../../../shared/nodeTypes'
import { isPluginComponent, pluginComponentDefaults, pluginComponentType, pluginComponentTypes, pluginOfComponent } from '../../../shared/plugins/components'
import { componentsOfEntity, entityWithComponents } from '../../../shared/sceneEntity'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { validateEntity } from '../../../shared/engine/validate'
import { validateEditorMap } from '../../../shared/mapSchema'
import type { EntityNode } from '../../../shared/sceneTree'
import { typedNodes } from '../../../shared/sceneTreeMigrate'

const KIND = 'creatures.trainerTeam'
const team = { trainer: 'ace', team: [] }
const entity = (components: Record<string, unknown> = {}): EntityNode =>
  ({ id: 'e', type: 'entity', name: 'Ace', x: 48, y: 64, components: { Transform: { x: 48, y: 64 }, ...components }, children: [] } as any)

describe('node type registry', () => {
  it('lists every built-in type with a label, icon and property schema', () => {
    expect(nodeTypeInfo('picture')).toBe(NODE_TYPES.picture)
    expect(NODE_TYPES.picture.props.map((p) => p.key)).toContain('opacity')
    expect(NODE_TYPES.instance.props.map((p) => p.key)).toEqual(['editable'])
    expect(nodeTypeInfo('nope')).toBeUndefined()
    // Plugins add components, not node types.
    expect(nodeTypeInfo(KIND)).toBeUndefined()
  })
})

describe('plugin components', () => {
  it('are listed from the installed manifests, by kind', () => {
    expect(pluginComponentTypes().map((t) => t.kind)).toContain(KIND)
    const info = pluginComponentType(KIND)
    expect(info).toMatchObject({ label: 'Trainer Team', plugin: 'creatures' })
    expect(info!.props.map((p) => p.key)).toEqual(['trainer', 'team'])
    expect(pluginComponentType('gone.thing')).toBeUndefined()
    expect(pluginComponentType('Sight')).toBeUndefined()
    expect(isPluginComponent(KIND)).toBe(true)
    expect(isPluginComponent('Movement')).toBe(false)
    expect(pluginOfComponent(KIND)).toBe('creatures')
    const a = pluginComponentDefaults(KIND)
    expect(a).toEqual({ trainer: '', team: [] })
    expect(pluginComponentDefaults(KIND)).not.toBe(a)
  })

  it('sit in the entity own components: no tree node is made', () => {
    const node = entity({ [KIND]: team })
    expect(componentsOfEntity(node)[KIND]).toEqual(team)
    const edited = entityWithComponents(node, { ...componentsOfEntity(node), [KIND]: { trainer: 'bea', team: [] } })
    expect((edited.components as any)[KIND]).toEqual({ trainer: 'bea', team: [] })
    expect(edited.children).toEqual([])
    const { [KIND]: _gone, ...rest } = componentsOfEntity(node)
    expect((entityWithComponents(node, rest).components as any)[KIND]).toBeUndefined()
  })

  it('a plugin node of an older editor becomes the component', () => {
    const old = { id: 'e:t', type: 'plugin', name: 'Trainer Team', kind: KIND, props: team }
    const tree = typedNodes([{ ...entity(), children: [old] }, { id: 'g', type: 'group', name: 'Plain', children: [old] }], 12)
    expect(tree[0]).toMatchObject({ type: 'entity', children: [], components: { [KIND]: team } })
    expect(tree[1]).toMatchObject({ type: 'entity', components: { [KIND]: team } })
    expect(typedNodes(tree, 12)).toBe(tree)
  })

  it('are validated against their plugin', () => {
    const issues = (components: Record<string, unknown>, enabledPlugins?: string[]) =>
      validateEntity({ id: 'e', name: 'Ace', x: 48, y: 64, components: { Transform: { x: 48, y: 64 }, ...components } }, { enabledPlugins }).map((i) => i.code)
    expect(issues({ [KIND]: team })).toEqual([])
    expect(issues({ [KIND]: team }, [])).toContain('plugin-off')
    expect(issues({ 'gone.thing': {} })).toContain('unknown-component')
    expect(issues({ [KIND]: 'nope' })).toContain('bad-component')
  })

  it('are accepted by the map check (an unknown one is a warning, not an error)', () => {
    const map = (components: Record<string, unknown>): any => ({ name: 'm', width: 4, height: 4, schemaVersion: 12, nodes: [entity(components)] })
    expect(validateEditorMap(map({ [KIND]: team })).errors).toEqual([])
    const unknown = validateEditorMap(map({ 'gone.thing': {} }))
    expect(unknown.errors).toEqual([])
    expect(unknown.warnings.join(' ')).toContain('gone.thing')
  })

  it('export with the entity, left out while their plugin is off', () => {
    const map: any = { name: 'm', width: 4, height: 4, schemaVersion: 12, nodes: [entity({ [KIND]: team })] }
    const bag = (m: ReturnType<typeof convertEditorMapToTiled>) => m.entities?.[0].components as Record<string, unknown> | undefined
    expect(bag(convertEditorMapToTiled(map, []))?.[KIND]).toEqual(team)
    expect(bag(convertEditorMapToTiled(map, [], undefined, { enabledPlugins: [] }))?.[KIND]).toBeUndefined()
    expect(bag(convertEditorMapToTiled(map, [], undefined, { enabledPlugins: ['creatures'] }))?.[KIND]).toBeDefined()
  })
})
