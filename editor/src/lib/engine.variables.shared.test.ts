/* eslint-disable @typescript-eslint/no-explicit-any -- loose fixtures on purpose */
import { describe, it, expect } from 'vitest'
import {
  createCommand,
  migrateCondition,
  migrateCommandNode,
  migrateEntity,
  migrateEventVariables,
  normalizeEventState,
  normalizeVarDecls,
  normalizeVarRef,
  summarizeCommand,
  describeCondition,
  usesOldVariableKinds,
  validateConditions,
  validateCommands,
} from '../../../shared/engine'

describe('typed variables (schema 11)', () => {
  it('turns the RPG Maker conditions into Variable conditions', () => {
    expect(migrateCondition({ kind: 'switch', id: 'door', value: false })).toEqual({ kind: 'var', ref: { scope: 'game', type: 'bool', name: 'door' }, op: '==', value: false })
    expect(migrateCondition({ kind: 'variable', id: 'gold', op: '>=', value: 5 })).toEqual({ kind: 'var', ref: { scope: 'game', type: 'number', name: 'gold' }, op: '>=', value: 5 })
    expect(migrateCondition({ kind: 'stage', id: 'cat', op: '>', value: 'found' })).toEqual({ kind: 'var', ref: { scope: 'game', type: 'stage', name: 'cat' }, op: '>', value: 'found' })
    expect(migrateCondition({ kind: 'selfSwitch', key: 'B', value: true })).toEqual({ kind: 'var', ref: { scope: 'node', type: 'bool', name: 'B' }, op: '==', value: true })
    const item = { kind: 'hasItem', item: 'potion', qty: 1 }
    expect(migrateCondition(item)).toBe(item)
  })

  it('turns Set Switch / Variable / Stage / Self Switch into Set Variable with the same id and wires', () => {
    const node = { id: 'n1', type: 'setVariable', params: { id: 'gold', op: 'add', operand: 'variable', sourceId: 'bonus', value: 0 }, next: { out: 'n2' } }
    expect(migrateCommandNode(node)).toEqual({
      id: 'n1',
      type: 'setVar',
      next: { out: 'n2' },
      params: { ref: { scope: 'game', type: 'number', name: 'gold' }, op: 'add', operand: 'var', value: 0, source: { scope: 'game', type: 'number', name: 'bonus' } },
    })
    expect((migrateCommandNode({ id: 'x', type: 'setStage', params: { id: 'cat', mode: 'advance' } }) as any).params.op).toBe('advance')
    expect((migrateCommandNode({ id: 'y', type: 'setSelfSwitch', params: { key: 'A', value: true } }) as any).params.ref).toEqual({ scope: 'node', type: 'bool', name: 'A' })
  })

  it('migrates an entity: state conditions, graph nodes and conditions inside nodes; idempotent', () => {
    const entity = {
      id: 'e',
      name: 'Chest',
      x: 16,
      y: 32,
      components: {
        Transform: { x: 16, y: 32, depth: 10 },
        Event: {
          states: [
            {
              id: 's',
              name: 'Open',
              conditions: [{ kind: 'selfSwitch', key: 'A', value: true }],
              graph: {
                nodes: [
                  { id: 'start', type: 'onInteract', params: {} },
                  { id: 'c', type: 'conditional', params: { conditions: [{ kind: 'switch', id: 'door', value: true }] } },
                  { id: 'w', type: 'setSelfSwitch', params: { key: 'A', value: false } },
                ],
              },
            },
          ],
        },
      },
    }
    const once = migrateEntity(entity as any)
    expect(once.changed).toBe(true)
    const event = once.value.components.Event as any
    expect(usesOldVariableKinds(event)).toBe(false)
    expect(event.states[0].conditions[0].kind).toBe('var')
    expect(event.states[0].graph.nodes.map((n: any) => n.type)).toEqual(['onInteract', 'conditional', 'setVar'])
    expect(event.states[0].graph.nodes[1].params.conditions[0].ref).toEqual({ scope: 'game', type: 'bool', name: 'door' })
    expect(migrateEntity(once.value as any).changed).toBe(false)
    expect(migrateEventVariables(event)).toBe(event)
  })

  it('keeps Variable conditions when an event state is read, unfinished ones too', () => {
    const s = normalizeEventState({ conditions: [{ kind: 'var', ref: { scope: 'map', type: 'number', name: 'n' }, op: '>', value: 2 }, { kind: 'var', ref: { scope: 'node', type: 'bool', name: '' }, op: '>', value: 'x' }] })
    expect(s.conditions).toEqual([
      { kind: 'var', ref: { scope: 'map', type: 'number', name: 'n' }, op: '>', value: 2 },
      { kind: 'var', ref: { scope: 'node', type: 'bool', name: '' }, op: '==', value: false },
    ])
  })

  it('validates references and values by type', () => {
    const ctx = { switchIds: ['door'], variableIds: ['gold'], stageIds: [], entityIds: ['guard'] }
    const codes = (c: unknown) => validateConditions([c], ctx).map((i) => i.code)
    expect(codes({ kind: 'var', ref: { scope: 'game', type: 'bool', name: 'door' }, op: '==', value: true })).toEqual([])
    expect(codes({ kind: 'var', ref: { scope: 'game', type: 'bool', name: 'gone' }, op: '==', value: true })).toEqual(['dangling-var'])
    expect(codes({ kind: 'var', ref: { scope: 'node', type: 'bool', name: 'A', node: 'nobody' }, op: '==', value: true })).toEqual(['dangling-var'])
    expect(codes({ kind: 'var', ref: { scope: 'node', type: 'bool', name: 'A' }, op: '>', value: true })).toEqual(['bad-condition'])
    expect(codes({ kind: 'var', ref: { scope: 'map', type: 'number', name: 'n' }, op: '==', value: 'x' })).toEqual(['bad-condition'])
    const set = createCommand('setVar', { ref: { scope: 'node', type: 'number', name: 'n' }, op: 'add', operand: 'const', value: 'x' }, () => 'id')
    expect(validateCommands([set], ctx).map((i) => i.code)).toContain('bad-param')
  })

  it('reads references and declarations defensively, and describes them', () => {
    expect(normalizeVarRef({ scope: 'node', type: 'bool', name: ' A ', node: 'self' })).toEqual({ scope: 'node', type: 'bool', name: 'A' })
    expect(normalizeVarRef({ scope: 'x', type: 'bool', name: 'A' })).toBeNull()
    expect(normalizeVarDecls([{ name: 'a', type: 'number', initial: 'x' }, { name: 'a', type: 'bool' }, { type: 'bool' }])).toEqual([{ name: 'a', type: 'number', initial: 0 }])
    expect(describeCondition({ kind: 'var', ref: { scope: 'node', type: 'bool', name: 'A' }, op: '==', value: true })).toContain('self.A')
    const cmd = createCommand('setVar', { ref: { scope: 'map', type: 'number', name: 'visits' }, op: 'add', operand: 'const', value: 1 }, () => 'id')
    expect(summarizeCommand(cmd)).toBe('map.visits += 1')
  })
})
