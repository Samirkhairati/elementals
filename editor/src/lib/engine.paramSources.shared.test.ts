// Params that take their value when the command runs (shared/engine/paramSources.ts, docs/scripting-v2-plan.md E1).
import { describe, expect, it } from 'vitest'
import {
  canBindField,
  cleanSignalKey,
  paramSourceLabel,
  paramSourceOf,
  paramSourcesIn,
  readSignalData,
  resolveParamSources,
  valueForField,
  type ParamSourceReader,
} from '../../../shared/engine/paramSources'
import { summarizeCommand, validateCommandParams } from '../../../shared/engine/commands'
import { validateGraph } from '../../../shared/engine/graph'
import type { EventGraph, IssueSeverity, ValidationContext } from '../../../shared/engine/types'
import type { VarRef } from '../../../shared/engine/variables'

const coins: VarRef = { scope: 'game', type: 'number', name: 'coins' }
const name: VarRef = { scope: 'node', type: 'text', name: 'title' }

const reader = (vars: Record<string, unknown>, data?: Record<string, unknown>): ParamSourceReader => ({
  variable: (ref) => vars[ref.name] as never,
  signal: (key) => readSignalData(data, key),
})

describe('sources', () => {
  it('reads { $var } and { $signal } (cleaned), and nothing else', () => {
    expect(paramSourceOf({ $var: coins })).toEqual({ $var: coins })
    expect(paramSourceOf({ $var: { scope: 'node', type: 'number', name: ' n ', node: 'self' } })).toEqual({ $var: { scope: 'node', type: 'number', name: 'n' } })
    expect(paramSourceOf({ $signal: ' at . col ' })).toEqual({ $signal: 'at.col' })
    expect(paramSourceOf({ $signal: '' })).toBeNull()
    expect(paramSourceOf({ $var: { name: 'x' } })).toBeNull()
    expect(paramSourceOf(3)).toBeNull()
    expect(paramSourceOf({ scope: 'game', type: 'number', name: 'coins' })).toBeNull()
    expect(cleanSignalKey('a..b ')).toBe('a.b')
  })

  it('only fields of one plain value can take one', () => {
    expect(canBindField({ kind: 'number' })).toBe(true)
    expect(canBindField({ kind: 'text' })).toBe(true)
    expect(canBindField({ kind: 'varValue' })).toBe(true)
    expect(canBindField({ kind: 'varRef' })).toBe(false)
    // Phase 5: a node (a Node value) and a place (a position, into its x / y) can come from a variable or a wire.
    expect(canBindField({ kind: 'target' })).toBe(true)
    expect(canBindField({ kind: 'position', keys: ['x', 'y'] })).toBe(true)
    expect(canBindField({ kind: 'select', keys: ['a', 'b'] })).toBe(false)
    expect(canBindField({ kind: 'item', multiple: true })).toBe(false)
  })

  it('values are made to fit the field', () => {
    expect(valueForField('number', '4')).toBe(4)
    expect(valueForField('number', 'four')).toBeUndefined()
    expect(valueForField('number', true)).toBe(1)
    expect(valueForField('boolean', 0)).toBe(false)
    expect(valueForField('boolean', 'true')).toBe(true)
    expect(valueForField('text', 3)).toBe('3')
    expect(valueForField('text', { a: 1 })).toBeUndefined()
    expect(valueForField(undefined, { a: 1 })).toEqual({ a: 1 })
    expect(valueForField('text', null)).toBeUndefined()
  })
})

describe('resolveParamSources', () => {
  const fields = [
    { key: 'ms', kind: 'number' as const },
    { key: 'text', kind: 'textarea' as const },
  ]

  it('gives the params themselves when nothing names a source', () => {
    const params = { ms: 3, text: 'hi', values: { a: 1 } }
    expect(resolveParamSources(params, reader({}), fields)).toBe(params)
  })

  it('replaces sources by their value now, top-level fitted to the field; nested ones stay raw', () => {
    const params = { ms: { $var: coins }, text: { $signal: 'who' }, values: { floor: { $signal: 'at.floor' }, keep: 1 }, args: [{ $var: name }, 2] }
    const out = resolveParamSources(params, reader({ coins: 250, title: 'Ana' }, { who: 7, at: { floor: 3 } }), fields)
    expect(out).toEqual({ ms: 250, text: '7', values: { floor: 3, keep: 1 }, args: ['Ana', 2] })
    // the stored params are not touched
    expect(params.ms).toEqual({ $var: coins })
  })

  it('a source without a value leaves the param out (the default applies); undefined in a list', () => {
    const out = resolveParamSources({ ms: { $signal: 'gone' }, text: { $signal: '' }, args: [{ $signal: 'gone' }] }, reader({}, {}), fields)
    expect(out).toEqual({ args: [undefined] })
    expect(Object.hasOwn(out, 'ms')).toBe(false)
  })

  it('lists every source with where it is, and labels it', () => {
    expect(paramSourcesIn({ ms: { $var: coins }, values: { floor: { $signal: 'floor' } }, args: [1, { $signal: '' }] })).toEqual([
      { path: 'ms', source: { $var: coins } },
      { path: 'values.floor', source: { $signal: 'floor' } },
      { path: 'args.1', source: null },
    ])
    expect(paramSourceLabel({ $signal: 'floor' })).toBe('signal data floor')
    expect(paramSourceLabel({ $var: coins })).toContain('coins')
    expect(paramSourceLabel(null)).toBe('(nothing picked)')
  })
})

describe('the editor sees them', () => {
  const issues = (type: string, params: Record<string, unknown>, ctx: ValidationContext = {}) => {
    const out: { severity: IssueSeverity; code: string; message: string }[] = []
    validateCommandParams({ type, params }, ctx, (severity, code, message) => out.push({ severity, code, message }))
    return out
  }

  it('a bound param is checked as a source: the field takes one, the variable exists and fits', () => {
    expect(issues('wait', { ms: { $var: coins } }, { variableIds: ['coins'] })).toEqual([])
    expect(issues('wait', { ms: { $signal: 'delay' } })).toEqual([])
    expect(issues('wait', { ms: { $var: coins } }, { variableIds: [] }).map((i) => i.code)).toEqual(['dangling-var'])
    expect(issues('wait', { ms: { $var: name } }).map((i) => i.code)).toEqual(['source-type'])
    expect(issues('wait', { ms: { $signal: '' } }).map((i) => i.code)).toEqual(['missing-param'])
    expect(issues('wait', { ms: { $var: null } }).map((i) => i.message)).toEqual(['Duration: no variable picked'])
    // a field that cannot take one, and a target from a variable that holds no node
    expect(issues('setFacing', { target: 'self', facing: { $var: coins } }).map((i) => i.code)).toEqual([])
    expect(issues('setFacing', { target: { $var: coins }, facing: 'up' }).map((i) => i.code)).toContain('source-type')
    expect(issues('showChoices', { options: { $var: coins } }).map((i) => i.code)).toContain('bad-param')
    // Set Variable's value takes what its variable is
    expect(issues('setVar', { ref: coins, op: 'set', operand: 'const', value: { $var: name } }).map((i) => i.code)).toEqual(['source-type'])
    expect(issues('setVar', { ref: coins, op: 'set', operand: 'const', value: { $signal: 'n' } })).toEqual([])
  })

  it('the summary names what a param takes its value from', () => {
    expect(summarizeCommand({ id: 'a', type: 'wait', params: { ms: { $signal: 'delay' } } })).toMatch(/Duration ← signal data delay$/)
    expect(summarizeCommand({ id: 'a', type: 'callScript', params: { method: 'goTo', values: { floor: { $signal: 'floor' } } } })).toMatch(/floor ← signal data floor$/)
    expect(summarizeCommand({ id: 'a', type: 'wait', params: { ms: 5 } })).not.toContain('←')
  })

  it('signal data in a graph no On Signal node starts is a warning', () => {
    const graph = (entry: string): EventGraph => ({
      nodes: [
        { id: 'e', type: entry, params: entry === 'onSignal' ? { signal: 'arrived' } : {}, out: { next: 'w' }, x: 0, y: 0 },
        { id: 'w', type: 'wait', params: { ms: { $signal: 'delay' } }, out: {}, x: 0, y: 0 },
      ],
      frames: [],
    })
    expect(validateGraph(graph('onInteract'), { hasArea: true }).map((i) => i.code)).toContain('signal-data-unheard')
    expect(validateGraph(graph('onSignal')).map((i) => i.code)).not.toContain('signal-data-unheard')
  })
})
