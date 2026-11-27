import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_SIGNALS,
  builtInSignalsOf,
  cleanSignalName,
  connectionsTo,
  hasSignalArea,
  knownSignals,
  nodeHearsSignal,
  signalAreasOf,
  signalNodesOf,
  signalsEmittedBy,
} from '../../../shared/engine/signals'
import { normalizeEventState } from '../../../shared/engine/components'
import { validateEntity } from '../../../shared/engine/validate'
import { commandsToGraph, createCommand } from '../../../shared/engine/index'
import type { EventState, GraphNode } from '../../../shared/engine/types'

const emitting = (name: string): EventState =>
  normalizeEventState({ id: `emit-${name}`, name: 'Pull', trigger: 'interact', graph: commandsToGraph([createCommand('emitSignal', { name })], () => 'start', { layout: false }) })
/** A schema 9 "Signal is received" state: normalizing turns it into an On Signal node. */
const hearing = (signal: string, signalFrom?: string, id = `hear-${signal}`): EventState => normalizeEventState({ id, name: `On ${signal}`, trigger: 'signal', signal, signalFrom })
const entity = (id: string, states: EventState[], extra: Record<string, unknown> = {}) => ({ id, components: { Event: { states }, ...extra } })
const onSignal = (signal: string, from = ''): Pick<GraphNode, 'type' | 'params'> => ({ type: 'onSignal', params: { signal, from } })

describe('signals', () => {
  it('what an entity sends comes from its components: an Area, a Sight, a solid body or walker, a Sprite', () => {
    const area = ['body_entered', 'body_exited', 'area_entered', 'area_exited', 'interacted', 'near_entered', 'near_exited']
    expect(builtInSignalsOf({ Area: {} })).toEqual(area)
    expect(builtInSignalsOf({ Sight: { range: 4 } })).toEqual(['spotted', 'lost'])
    expect(builtInSignalsOf({ Collider: { isSolid: true } })).toEqual(['bumped'])
    expect(builtInSignalsOf({ Collider: {} })).toEqual(['bumped'])
    expect(builtInSignalsOf({ Collider: { isSolid: false } })).toEqual([])
    expect(builtInSignalsOf({ Movement: {} })).toEqual(['bumped'])
    expect(builtInSignalsOf({ Sprite: {} })).toEqual(['animation_finished'])
    expect(builtInSignalsOf({ Area: {}, Sight: {}, Collider: {}, Sprite: {} })).toEqual([...area, 'spotted', 'lost', 'bumped', 'animation_finished'])
    expect(builtInSignalsOf({})).toEqual([])
  })

  it('every built-in signal has a label and help, and the picker knows them all', () => {
    for (const s of BUILT_IN_SIGNALS) expect(s.label && s.help).toBeTruthy()
    expect(new Set(BUILT_IN_SIGNALS.map((s) => s.name)).size).toBe(BUILT_IN_SIGNALS.length)
    expect(knownSignals([])).toEqual(BUILT_IN_SIGNALS.map((s) => s.name))
  })

  it('a signal name is trimmed and its spaces become underscores', () => {
    expect(cleanSignalName('  door opened ')).toBe('door_opened')
  })

  it('an On Signal node hears a signal by name, from anyone, from itself ("self") or from one entity', () => {
    expect(nodeHearsSignal(onSignal('open'), 'open', 'lever', 'gate')).toBe(true)
    expect(nodeHearsSignal(onSignal('open'), 'close', 'lever', 'gate')).toBe(false)
    expect(nodeHearsSignal(onSignal('open', 'lever'), 'open', 'lever', 'gate')).toBe(true)
    expect(nodeHearsSignal(onSignal('open', 'lever'), 'open', 'other', 'gate')).toBe(false)
    expect(nodeHearsSignal(onSignal('open', 'self'), 'open', 'gate', 'gate')).toBe(true)
    expect(nodeHearsSignal(onSignal('open', 'self'), 'open', 'lever', 'gate')).toBe(false)
    // only On Signal nodes hear signals
    expect(nodeHearsSignal({ type: 'onInteract', params: { signal: 'open' } }, 'open', 'a', 'b')).toBe(false)
  })

  it('lists what Emit Signal nodes send, and every name known on a map (built-in first)', () => {
    expect(signalsEmittedBy([emitting('gate open'), emitting('gate_open'), emitting('bell')])).toEqual(['gate_open', 'bell'])
    const names = knownSignals([entity('lever', [emitting('gate_open')]), entity('gate', [hearing('alarm')])])
    expect(names).toEqual([...BUILT_IN_SIGNALS.map((s) => s.name), 'gate_open', 'alarm'])
  })

  it('finds the On Signal nodes connected to what an entity sends', () => {
    const map = [entity('lever', [emitting('gate_open')]), entity('gate', [hearing('gate_open', 'lever', 'g1')]), entity('crowd', [hearing('gate_open', undefined, 'c1')]), entity('deaf', [hearing('gate_open', 'other', 'd1')])]
    const found = connectionsTo(map, 'lever', ['gate_open'])
    expect(found.map((c) => `${c.entityId}/${c.stateId}`)).toEqual(['gate/g1', 'crowd/c1'])
    expect(found.every((c) => typeof c.nodeId === 'string' && c.nodeId !== '')).toBe(true)
  })

  it('only an Area sends the built-in signals; a body (solid or not) does not', () => {
    expect(hasSignalArea({ Area: { width: 32 } })).toBe(true)
    expect(hasSignalArea({ Collider: { isSolid: false } } as never)).toBe(false)
    expect(hasSignalArea({ Collider: { isSolid: true } } as never)).toBe(false)
    expect(hasSignalArea({})).toBe(false)
  })

  it('an old signal state becomes an On Signal node keeping its signal and sender, and warns when the signal is not chosen', () => {
    const st = hearing(' alarm ', 'lever')
    expect(st).not.toHaveProperty('trigger')
    expect(signalNodesOf(st)).toEqual([expect.objectContaining({ type: 'onSignal', params: expect.objectContaining({ signal: 'alarm', from: 'lever', blocks: true }) })])
    const issues = validateEntity({ id: 'e', name: 'E', x: 16, y: 32, components: { Transform: { x: 16, y: 32 }, Event: { states: [normalizeEventState({ id: 's', trigger: 'signal' })] } } } as never)
    expect(issues.some((i) => /signal/i.test(i.message))).toBe(true)
  })
})

describe('signals of Areas', () => {
  it('a body signal from an Area is heard by a listener of that Area and of the whole entity', () => {
    expect(nodeHearsSignal(onSignal('body_entered', 'areaX'), 'body_entered', 'pad', 'other', 'areaX')).toBe(true)
    expect(nodeHearsSignal(onSignal('body_entered', 'areaY'), 'body_entered', 'pad', 'other', 'areaX')).toBe(false)
    expect(nodeHearsSignal(onSignal('body_entered', 'pad'), 'body_entered', 'pad', 'other', 'areaX')).toBe(true)
    expect(signalAreasOf({ Area: { width: 64, areas: [{ id: 'a', name: 'Door' }] } })).toEqual([{ id: 'a', name: 'Door' }])
    expect(signalAreasOf({ Area: { width: 32 } })).toEqual([])
  })
})
