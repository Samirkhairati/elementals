import { describe, expect, it } from 'vitest'
import { countAccess, countEvents, describeRefs, scanDatabaseUsage, type UsageMap } from './databaseUsage'
import { createCommand } from '../../../shared/engine/commands'
import { commandsToGraph } from '../../../shared/engine/graph'
import { createDefaultEventState } from '../../../shared/engine/components'

function entityWith(id: string, name: string, states: ReturnType<typeof createDefaultEventState>[]) {
  return { id, name, components: { Event: { states } } }
}

function mapWith(fileName: string, entities: UsageMap['entities']): UsageMap {
  return { fileName, name: fileName.replace('.json', ''), entities }
}

describe('scanDatabaseUsage', () => {
  it('returns empty buckets for no maps or maps without events', () => {
    expect(scanDatabaseUsage([])).toEqual({ switches: {}, variables: {}, stages: {} })
    expect(scanDatabaseUsage([mapWith('a.json', [{ id: 'e', name: 'Rock', components: { Transform: {} } }])])).toEqual({
      switches: {},
      variables: {},
      stages: {},
    })
    expect(scanDatabaseUsage([{ fileName: 'a.json', name: 'A' }])).toEqual({ switches: {}, variables: {}, stages: {} })
  })

  it('finds the switch a climbable wall needs, on a node without an event', () => {
    const usage = scanDatabaseUsage([mapWith('town.json', [{ id: 'w', name: 'Cliff', components: { ClimbWall: { needs: 'climbing-gear' } } }, { id: 'v', name: 'Vines', components: { ClimbWall: { needs: '' } } }])])
    expect(usage.switches['climbing-gear']).toMatchObject([{ entityId: 'w', where: 'component', access: 'read' }])
    expect(Object.keys(usage.switches)).toEqual(['climbing-gear'])
    expect(describeRefs(usage.switches['climbing-gear'])).toEqual(['town > Cliff (Climbable Wall)'])
  })

  it('finds state conditions', () => {
    const state = createDefaultEventState('Seen')
    state.conditions = [
      { kind: 'switch', id: 'met', value: true },
      { kind: 'variable', id: 'steps', op: '>=', value: 3 },
      { kind: 'selfSwitch', key: 'A', value: true },
    ]
    const usage = scanDatabaseUsage([mapWith('town.json', [entityWith('e1', 'Guard', [state])])])
    expect(usage.switches.met).toHaveLength(1)
    expect(usage.switches.met[0]).toMatchObject({ mapFile: 'town.json', entityId: 'e1', stateIndex: 0, stateName: 'Seen', where: 'condition' })
    expect(usage.variables.steps).toHaveLength(1)
    expect(Object.keys(usage.switches)).toEqual(['met'])
  })

  it('finds game variables (schema 11): Variable conditions read, Set Variable writes its variable and reads its source', () => {
    const state = createDefaultEventState('Typed')
    state.conditions = [
      { kind: 'var', ref: { scope: 'game', type: 'bool', name: 'met' }, op: '==', value: true },
      { kind: 'var', ref: { scope: 'node', type: 'bool', name: 'A' }, op: '==', value: true },
    ]
    state.graph = commandsToGraph([
      createCommand('setVar', { ref: { scope: 'game', type: 'number', name: 'steps' }, op: 'add', operand: 'var', source: { scope: 'game', type: 'number', name: 'bonus' } }),
      createCommand('setVar', { ref: { scope: 'game', type: 'stage', name: 'cat' }, op: 'advance' }),
    ])
    const usage = scanDatabaseUsage([mapWith('town.json', [entityWith('e1', 'Guard', [state])])])
    expect(Object.keys(usage.switches)).toEqual(['met'])
    expect(usage.variables.steps[0]).toMatchObject({ access: 'write' })
    expect(usage.variables.bonus[0]).toMatchObject({ access: 'read' })
    expect(usage.stages.cat[0]).toMatchObject({ access: 'write' })
  })

  it('finds command parameters, including nested branches and conditionals', () => {
    const set = createCommand('setSwitch', { id: 'met', value: true })
    const setVar = createCommand('setVariable', { id: 'steps', operand: 'variable', sourceId: 'badges' })
    const cond = createCommand('conditional', { conditions: [{ kind: 'switch', id: 'door', value: false }, { kind: 'variable', id: 'badges', op: '==', value: 1 }] })
    cond.branches = { then: [setVar], else: [] }
    const loop = createCommand('loop')
    loop.branches = { body: [cond] }
    const state = createDefaultEventState()
    state.graph = commandsToGraph([set, loop])
    const usage = scanDatabaseUsage([mapWith('m.json', [entityWith('e1', 'NPC', [state])])])
    expect(usage.switches.met).toHaveLength(1)
    expect(usage.switches.met[0]).toMatchObject({ where: 'command', commandType: 'setSwitch', commandId: set.id })
    expect(usage.switches.door).toHaveLength(1)
    expect(usage.variables.steps).toHaveLength(1)
    // `badges` is the source variable of setVariable AND used by the conditional.
    expect(usage.variables.badges).toHaveLength(2)
  })

  it('tracks stages and whether a reference reads or writes the flag', () => {
    const setSw = createCommand('setSwitch', { id: 'met', value: true })
    const setStage = createCommand('setStage', { id: 'cat', mode: 'set', value: 'found' })
    const branch = createCommand('branchStage', { id: 'cat', cases: ['found'] })
    const cond = createCommand('conditional', { conditions: [{ kind: 'switch', id: 'met', value: true }] })
    const state = createDefaultEventState('Talk')
    state.conditions = [{ kind: 'stage', id: 'cat', op: '>=', value: 'found' }]
    state.graph = commandsToGraph([setSw, setStage, branch, cond])
    const usage = scanDatabaseUsage([mapWith('m.json', [entityWith('e1', 'NPC', [state])])])

    expect(usage.stages.cat.map((r) => [r.where, r.access, r.commandType])).toEqual([
      ['condition', 'read', undefined],
      ['command', 'write', 'setStage'],
      ['command', 'read', 'branchStage'],
    ])
    expect(countAccess(usage.stages.cat)).toEqual({ reads: 2, writes: 1 })
    // a switch that is set once and read once
    expect(countAccess(usage.switches.met)).toEqual({ reads: 1, writes: 1 })
    expect(countAccess(undefined)).toEqual({ reads: 0, writes: 0 })
  })

  it('ignores hidden fields (sourceId while the operand is a constant) and empty ids', () => {
    const cmd = createCommand('setVariable', { id: 'steps', operand: 'const', sourceId: 'badges' })
    const empty = createCommand('setSwitch', { id: '' })
    const state = createDefaultEventState()
    state.graph = commandsToGraph([cmd, empty])
    const usage = scanDatabaseUsage([mapWith('m.json', [entityWith('e1', 'NPC', [state])])])
    expect(usage.variables.badges).toBeUndefined()
    expect(usage.switches['']).toBeUndefined()
  })

  it('tolerates malformed data', () => {
    const maps = [
      mapWith('bad.json', [
        { id: 'a', name: 'A', components: { Event: { states: 'nope' } } },
        { id: 'b', name: 'B', components: { Event: { states: [null, { commands: 'x', conditions: 5 }] } } },
        { id: 'c', name: 'C', components: { Event: { states: [{ commands: [null, { id: 'z', type: 'nonsense', params: {} }] }] } } },
      ]),
    ]
    expect(() => scanDatabaseUsage(maps)).not.toThrow()
    expect(scanDatabaseUsage(maps)).toEqual({ switches: {}, variables: {}, stages: {} })
  })

  it('counts events across maps, not references', () => {
    const state = createDefaultEventState('P')
    state.graph = commandsToGraph([createCommand('setSwitch', { id: 'met' }), createCommand('setSwitch', { id: 'met', value: false })])
    state.conditions = [{ kind: 'switch', id: 'met', value: true }]
    const second = createDefaultEventState('Q')
    second.conditions = [{ kind: 'switch', id: 'met', value: true }]
    const usage = scanDatabaseUsage([
      mapWith('a.json', [entityWith('e1', 'One', [state])]),
      mapWith('b.json', [entityWith('e1', 'Same id other map', [second])]),
    ])
    expect(usage.switches.met).toHaveLength(4)
    expect(countEvents(usage.switches.met)).toBe(2)
    expect(countEvents(undefined)).toBe(0)
    expect(countEvents([])).toBe(0)
  })

  it('describes references one line per event state', () => {
    const state = createDefaultEventState('Intro')
    state.conditions = [{ kind: 'switch', id: 'met', value: true }]
    state.graph = commandsToGraph([createCommand('setSwitch', { id: 'met' })])
    const usage = scanDatabaseUsage([mapWith('town.json', [entityWith('e1', 'Guard', [state])])])
    expect(describeRefs(usage.switches.met)).toEqual(['town > Guard (Intro)'])
    expect(describeRefs(undefined)).toEqual([])
  })
})
