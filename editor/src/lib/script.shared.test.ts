// The script SDK (shared/script) and the parts of the engine contract it touches: the Script component, the Call Script command.
import { describe, it, expect } from 'vitest'
import {
  cleanMethodValues,
  cleanPropValue,
  cleanPropValues,
  defineResource,
  defineScript,
  isMethodDef,
  isScriptDef,
  methodArguments,
  moduleMetadata,
  paramNames,
  parseScriptNodeType,
  prop,
  scriptCommandDefs,
  scriptConditionDefs,
  scriptMetadata,
  scriptNodeType,
} from '../../../shared/script/index'
import { COMMAND_CATALOG, COMMAND_CATEGORIES, calledScriptId, createCommand, getCommandDef, migrateEntity, normalizeProps, validateCommandParams, validateEntity, createDefaultComponent } from '../../../shared/engine/index'
import type { CallScriptContext, FieldDef, ValidationContext } from '../../../shared/engine/types'

describe('prop', () => {
  it('builds each kind with its default and options', () => {
    expect(prop.number(3, { info: 'How many', min: 1, step: 1 })).toEqual({ kind: 'number', default: 3, info: 'How many', min: 1, step: 1 })
    expect(prop.number()).toEqual({ kind: 'number', default: 0 })
    expect(prop.text('x')).toEqual({ kind: 'text', default: 'x' })
    expect(prop.bool(true)).toEqual({ kind: 'bool', default: true })
    expect(prop.select(['a', 'b'], 'b')).toEqual({ kind: 'select', default: 'b', options: ['a', 'b'] })
    expect(prop.select(['a', 'b']).default).toBe('a')
    expect(prop.node('door')).toEqual({ kind: 'node', default: 'door' })
    expect(prop.tile({ col: 2, row: 3 }).default).toEqual({ col: 2, row: 3 })
    expect(prop.group('guards').kind).toBe('group')
    expect(prop.facing('left').default).toBe('left')
    expect(prop.color().default).toBe('#ffffff')
  })

  it('cleans values against the property: wrong kinds fall back to the default, numbers are clamped', () => {
    const n = prop.number(2, { min: 1, max: 5 })
    expect(cleanPropValue(n, 99)).toBe(5)
    expect(cleanPropValue(n, '3')).toBe(3)
    expect(cleanPropValue(n, 'x')).toBe(2)
    expect(cleanPropValue(prop.bool(true), 'no')).toBe(true)
    expect(cleanPropValue(prop.select(['a', 'b'], 'a'), 'c')).toBe('a')
    expect(cleanPropValue(prop.select(['a', 'b'], 'a'), 'b')).toBe('b')
    expect(cleanPropValue(prop.facing('up'), 'sideways')).toBe('up')
    expect(cleanPropValue(prop.tile(), { col: 1.7, row: 2 })).toEqual({ col: 1, row: 2 })
    expect(cleanPropValue(prop.tile({ col: 5, row: 5 }), { col: 'a' })).toEqual({ col: 5, row: 5 })
    expect(cleanPropValue(prop.text('d'), 5)).toBe('d')
  })

  it('gives every property a value and drops unknown names', () => {
    const defs = { speed: prop.number(2), spot: prop.tile({ col: 1, row: 1 }), label: prop.text('l') }
    const values = cleanPropValues(defs, { speed: 4, extra: 1 })
    expect(values).toEqual({ speed: 4, spot: { col: 1, row: 1 }, label: 'l' })
    // a default that is an object is copied, not shared
    expect(values.spot).not.toBe(defs.spot.default)
    expect(cleanPropValues(undefined, { a: 1 })).toEqual({})
  })
})

describe('defineScript / metadata', () => {
  const door = defineScript({
    props: { open: prop.bool(false, { info: 'Starts open' }), speed: prop.number(1) },
    signals: ['opened', 'closed'],
    state: () => ({ n: 0 }),
    processAlways: true,
    methods: {
      async toggle(openIt: boolean, _delay = 0, ...rest: number[]): Promise<boolean> {
        void rest
        return openIt
      },
      peek: () => 1,
    },
    commands: { open: { label: 'Open the door', description: 'Opens it.', params: [{ key: 'by', label: 'By', kind: 'number' }], run() {} } },
    conditions: { isOpen: { label: 'Door is open', test: () => true } },
    events: { knocked: { label: 'When knocked', description: 'Someone knocks.' } },
  })

  it('marks the definition and keeps it as written', () => {
    expect(isScriptDef(door)).toBe(true)
    expect(isScriptDef({})).toBe(false)
    expect(door.signals).toEqual(['opened', 'closed'])
  })

  it('describes it as JSON: props, signals, methods with parameter names, graph nodes', () => {
    const meta = scriptMetadata(door)
    expect(meta.props).toEqual([
      { name: 'open', kind: 'bool', default: false, info: 'Starts open' },
      { name: 'speed', kind: 'number', default: 1 },
    ])
    expect(meta.signals).toEqual(['opened', 'closed'])
    expect(meta.methods).toEqual([
      { name: 'toggle', params: ['openIt', '_delay', 'rest'] },
      { name: 'peek', params: [] },
    ])
    expect(meta.commands).toEqual([{ name: 'open', label: 'Open the door', description: 'Opens it.', params: [{ key: 'by', label: 'By', kind: 'number' }] }])
    expect(meta.conditions).toEqual([{ name: 'isOpen', label: 'Door is open', description: '', params: [] }])
    expect(meta.events).toEqual([{ name: 'knocked', label: 'When knocked', description: 'Someone knocks.', params: [] }])
    expect(meta.processAlways).toBe(true)
    expect(JSON.parse(JSON.stringify(meta))).toEqual(meta)
  })

  it('reads parameter names of the forms a method is written in', () => {
    expect(paramNames(function (a: number, b: string) { return [a, b] })).toEqual(['a', 'b'])
    expect(paramNames((x: number) => x)).toEqual(['x'])
    expect(paramNames({ async go(floor: number, speed = 2) { return [floor, speed] } }.go)).toEqual(['floor', 'speed'])
    expect(paramNames(null)).toEqual([])
  })

  it('a file may only declare resources: the metadata collects the ones it exports and the script lists', () => {
    const quests = defineResource({ id: 'demo.quests', label: 'Quests', fields: [{ key: 'reward', label: 'Reward', kind: 'number' }], defaults: { reward: 0 } })
    const items = defineResource({ id: 'demo.items', label: 'Items', fields: [] })
    expect(items.defaults).toEqual({})
    const onlyResources = moduleMetadata({ quests })
    expect(onlyResources.script).toBe(false)
    expect(onlyResources.resources.map((r) => r.id)).toEqual(['demo.quests'])
    const both = moduleMetadata({ default: defineScript({ resources: [items] }), quests, again: quests })
    expect(both.script).toBe(true)
    expect(both.resources.map((r) => r.id)).toEqual(['demo.items', 'demo.quests'])
  })
})

describe('graph nodes of scripts', () => {
  const meta = scriptMetadata(
    defineScript({
      commands: { goTo: { label: 'Go to floor', description: 'Moves.', params: [{ key: 'floor', label: 'Floor', kind: 'number', min: 1 }, { key: 'kind', label: 'Kind', kind: 'select', options: [{ label: 'A', value: 'a' }] }], run() {} } },
      conditions: { at: { label: 'At floor', params: [{ key: 'floor', label: 'Floor', kind: 'number' }], test: () => true } },
      events: { arrived: { label: 'When it arrives' } },
    }),
  )

  it('names a node script.<id>.<name> and reads the name back', () => {
    expect(scriptNodeType('demo/elevator', 'goTo')).toBe('script.demo/elevator.goTo')
    expect(parseScriptNodeType('script.demo/elevator.goTo')).toEqual({ scriptId: 'demo/elevator', name: 'goTo' })
    expect(parseScriptNodeType('script.a.b.c')).toEqual({ scriptId: 'a.b', name: 'c' })
    expect(parseScriptNodeType('creatures.giveCreature')).toBeNull()
    expect(parseScriptNodeType('script.nodot')).toBeNull()
  })

  it('commands and events become catalog entries (an event is an entry node), conditions a plugin-shaped definition', () => {
    const defs = scriptCommandDefs('demo/elevator', meta)
    const byType = Object.fromEntries(defs.map((d) => [d.type, d]))
    expect(byType['script.demo/elevator.goTo']).toMatchObject({ label: 'Go to floor', category: 'script', status: 'implemented', yields: true, defaultParams: { floor: 1, kind: 'a' } })
    expect(byType['script.demo/elevator.goTo'].entry).toBeUndefined()
    expect(byType['script.demo/elevator.goTo'].summarize({ floor: 2, kind: 'a' })).toBe('Go to floor: 2, a')
    expect(byType['script.demo/elevator.arrived']).toMatchObject({ entry: true, category: 'script' })
    const [cond] = scriptConditionDefs('demo/elevator', meta)
    expect(cond).toMatchObject({ kind: 'script.demo/elevator.at', label: 'At floor', defaultParams: { floor: 0 } })
    expect(cond.describe({ floor: 3 })).toBe('At floor: 3')
  })
})

describe('the Script component', () => {
  it('normalises to a script id and free-form props', () => {
    expect(normalizeProps('Script', undefined)).toEqual({ script: '', props: {} })
    expect(normalizeProps('Script', { script: 'demo/elevator', props: { floors: 3 }, junk: 1 })).toEqual({ script: 'demo/elevator', props: { floors: 3 } })
    expect(normalizeProps('Script', { script: 5, props: [1] })).toEqual({ script: '', props: {} })
    const made = createDefaultComponent('Script', { script: 'a' })
    expect(made).toEqual({ script: 'a', props: {} })
  })

  it('is kept by the entity migration and valid', () => {
    const e = migrateEntity({ id: 'e', name: 'e', x: 16, y: 32, components: { Transform: { x: 16, y: 32, depth: 20, free: false }, Script: { script: 'demo/boulder', props: {} } } }).value
    expect(e.components.Script).toEqual({ script: 'demo/boulder', props: {} })
    expect(Object.keys(e.components)).toEqual(['Transform', 'Script'])
    const issues = validateEntity(e).filter((i) => i.path?.startsWith('components.Script'))
    expect(issues).toEqual([])
  })

  it('a node property naming a node that is not on the map is reported (missing-node)', () => {
    const e = migrateEntity({ id: 'e', name: 'e', x: 16, y: 32, components: { Transform: { x: 16, y: 32, depth: 20, free: false }, Script: { script: 'demo/panel', props: { door: 'gone', lamp: 'l1' } } } }).value
    const ctx = { scriptIds: ['demo/panel'], scriptNodeProps: { 'demo/panel': ['door', 'lamp'] }, entityIds: ['e', 'l1'] } as never
    const issues = validateEntity(e, ctx).filter((i) => i.code === 'missing-node')
    expect(issues.map((i) => i.path)).toEqual(['components.Script.props.door'])
  })
})

describe('Call Script', () => {
  it('is a command of the script category with a target, an optional autoload, a method, arguments and wait', () => {
    const def = getCommandDef('callScript')!
    expect(def.category).toBe('script')
    expect(def.params.map((p) => p.key)).toEqual(['target', 'autoload', 'method', 'values', 'args', 'wait', 'result'])
    expect(COMMAND_CATEGORIES.map((c) => c.id)).toContain('script')
    expect(COMMAND_CATALOG.callScript.status).toBe('implemented')
    const cmd = createCommand('callScript', { method: 'goTo', args: [{ value: '2' }] })
    expect(cmd.params).toMatchObject({ target: 'self', method: 'goTo', wait: true })
    expect(def.summarize({ method: 'goTo', target: 'self' })).toBe('Call goTo of this event')
    expect(def.summarize({ method: 'time', autoload: 'clock' })).toBe('Call time of autoload "clock"')
    expect(def.yields).toBeTypeOf('function')
  })
})

describe('methods with declared params', () => {
  const params: FieldDef[] = [
    { key: 'floor', label: 'Floor', kind: 'number', default: 1, min: 0, max: 3, required: true },
    { key: 'fast', label: 'Fast', kind: 'boolean', default: false },
    { key: 'face', label: 'Face', kind: 'facing' },
    { key: 'who', label: 'Who', kind: 'target' },
  ]
  const lift = defineScript({
    methods: {
      goTo: {
        description: 'Rides to a floor.',
        params,
        run(v) {
          return v
        },
      },
      ring: (times: number) => times,
    },
  })
  const goTo = lift.methods!.goTo

  it('the metadata lists them with their fields and description', () => {
    expect(isMethodDef(goTo)).toBe(true)
    expect(isMethodDef(lift.methods!.ring)).toBe(false)
    const meta = scriptMetadata(lift)
    expect(meta.methods[0]).toMatchObject({ name: 'goTo', params: ['floor', 'fast', 'face', 'who'], description: 'Rides to a floor.' })
    expect(meta.methods[0].fields?.map((f) => f.kind)).toEqual(['number', 'boolean', 'facing', 'target'])
    expect(meta.methods[1]).toEqual({ name: 'ring', params: ['times'] })
  })

  it('values are cleaned against the params: text read as numbers and booleans, ranges kept, wrong kinds fall back to the default', () => {
    expect(cleanMethodValues(params, { floor: '2', fast: 'true', face: 'up', who: { entity: 'a' } })).toEqual({ floor: 2, fast: true, face: 'up', who: { entity: 'a' } })
    expect(cleanMethodValues(params, { floor: 9, fast: 'maybe', face: 'sideways' })).toEqual({ floor: 3, fast: false })
    expect(cleanMethodValues(params, {})).toEqual({ floor: 1, fast: false })
  })

  it('a declared method gets one object: from named values, from one object, or from positional args in order', () => {
    expect(methodArguments(goTo, [], { floor: '2' })).toEqual([{ floor: 2, fast: false }])
    expect(methodArguments(goTo, [{ floor: 3, fast: true }])).toEqual([{ floor: 3, fast: true }])
    expect(methodArguments(goTo, [0, true, 'left'])).toEqual([{ floor: 0, fast: true, face: 'left' }])
  })

  it('a plain method gets its args, or named values in the order of its parameter names', () => {
    expect(methodArguments(lift.methods!.ring, [1, 2])).toEqual([1, 2])
    expect(methodArguments(lift.methods!.ring, [], { times: 4, other: 1 })).toEqual([4])
  })
})

describe('Call Script validation', () => {
  const meta = scriptMetadata(
    defineScript({
      methods: {
        goTo: { params: [{ key: 'floor', label: 'Floor', kind: 'number', required: true }, { key: 'sw', label: 'Switch', kind: 'switch' }], run() {} },
        ring: (times: number) => times,
      },
    }),
  )
  const cs: CallScriptContext = { methods: { 'world/lift': meta.methods }, entityScripts: { lift: 'world/lift', me: 'world/lift' }, autoloads: [{ name: 'clock', script: 'world/lift' }], ownerId: 'me' }
  const ctx = { switchIds: ['door'], variableIds: [], stageIds: [], stageValues: {}, mapIds: [], mapSizes: {}, spriteIds: [], entityIds: ['lift', 'me'], callScript: cs } as unknown as ValidationContext
  const issues = (params: Record<string, unknown>, c: ValidationContext = ctx) => {
    const out: string[] = []
    validateCommandParams({ type: 'callScript', params: { target: 'self', autoload: '', method: '', values: {}, args: [], wait: true, result: null, ...params } }, c, (_s, code) => out.push(code))
    return out
  }

  it('finds the script called: the autoload, the target node, or self', () => {
    expect(calledScriptId({ autoload: 'clock' }, 'me', cs.entityScripts, cs.autoloads)).toBe('world/lift')
    expect(calledScriptId({ target: { entity: 'lift' } }, 'me', cs.entityScripts, cs.autoloads)).toBe('world/lift')
    expect(calledScriptId({ target: 'self' }, 'x', cs.entityScripts, cs.autoloads)).toBeNull()
    expect(calledScriptId({ autoload: 'nope' }, 'me', cs.entityScripts, cs.autoloads)).toBeNull()
  })

  it('reports a method or autoload that does not exist', () => {
    expect(issues({ method: 'goTo', values: { floor: 1 } })).toEqual([])
    expect(issues({ method: 'fly' })).toContain('missing-method')
    expect(issues({ autoload: 'nope', method: 'goTo' })).toContain('missing-autoload')
  })

  it('checks declared values: a required one unset, a value of the wrong reference, a key the method does not have', () => {
    expect(issues({ method: 'goTo' })).toContain('missing-param')
    expect(issues({ method: 'goTo', values: { floor: 1, sw: 'gone' } }).length).toBeGreaterThan(0)
    expect(issues({ method: 'goTo', values: { floor: 1, sw: 'door' } })).toEqual([])
    expect(issues({ method: 'goTo', values: { floor: 1, speed: 2 } })).toContain('unknown-param')
  })

  it('a plain method warns about more arguments than it takes; nothing is checked while the script is unknown', () => {
    expect(issues({ method: 'ring', args: [{ value: '1' }] })).toEqual([])
    expect(issues({ method: 'ring', args: [{ value: '1' }, { value: '2' }] })).toContain('extra-args')
    expect(issues({ method: 'fly' }, { ...ctx, callScript: { ...cs, methods: {} } })).toEqual([])
    expect(issues({ method: 'fly' }, { ...ctx, callScript: undefined })).toEqual([])
  })
})
