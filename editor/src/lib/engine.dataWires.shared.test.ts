// Phase 5 data wires in the shared contract (docs/phase5-plan.md B1, C2, D5): `{ $pin }` sources, the graph helpers that
// keep them right through copy / paste / delete, validation, and the data node evaluator.
import { describe, expect, it } from 'vitest'
import {
  canBindField,
  paramSourceOf,
  pinsIn,
  remapPins,
  resolveParamSources,
  setParamAt,
  paramAt,
} from '../../../shared/engine/paramSources'
import { cloneGraph, dataEdgesOf, extractFragment, liveNodes, outputPinsOfNode, pasteFragment, removeNodes, validateGraph, getPortDefs, connect } from '../../../shared/engine/graph'
import { evaluateDataNode, pinTypesFit, type DataEnv } from '../../../shared/engine/dataNodes'
import { COMMAND_CATALOG } from '../../../shared/engine/commands'
import { normalizeCommonEvent, validateCommonEvents } from '../../../shared/engine/common'
import type { EventGraph, GraphNode } from '../../../shared/engine/types'

const node = (id: string, type: string, params: Record<string, unknown> = {}, out: Record<string, string> = {}): GraphNode => ({ id, type, params: { ...(COMMAND_CATALOG[type]?.defaultParams ?? {}), ...params }, out, x: 0, y: 0 })
const graph = (...nodes: GraphNode[]): EventGraph => ({ nodes, frames: [] })
const codes = (g: EventGraph, kind: 'state' | 'common' = 'state', ctx = {}) => validateGraph(g, ctx, { kind }).map((i) => i.code)

describe('$pin sources', () => {
  it('are read, listed and set at a path', () => {
    expect(paramSourceOf({ $pin: 'n1', out: 'x' })).toEqual({ $pin: 'n1', out: 'x' })
    expect(paramSourceOf({ $pin: '' })).toBeNull()
    expect(pinsIn({ a: { $pin: 'n1' }, args: { amount: { $pin: 'n2', out: 'result' } } })).toEqual([
      { path: 'a', node: 'n1' },
      { path: 'args.amount', node: 'n2', out: 'result' },
    ])
    const p = setParamAt({ args: {} }, 'args.amount', { $pin: 'n3' })
    expect(paramAt(p, 'args.amount')).toEqual({ $pin: 'n3' })
    expect(setParamAt({ a: 1, b: 2 }, 'a', undefined)).toEqual({ b: 2 })
  })

  it('resolve through the reader; a position binds into x / y in tiles, a target takes a Node value', () => {
    const fields = COMMAND_CATALOG.warp.params
    const out = resolveParamSources({ map: 'm', position: { $pin: 'p' }, x: 9, y: 9, free: true, target: { $pin: 'who' } }, {
      variable: () => undefined,
      signal: () => undefined,
      pin: (id) => (id === 'p' ? { x: 2, y: 3 } : 'npc'),
    }, [...fields, { key: 'target', label: 'Target', kind: 'target' }])
    expect(out).toMatchObject({ x: 2, y: 3, free: false, target: { entity: 'npc' } })
    expect(out).not.toHaveProperty('position')
  })

  it('a count that shapes the outputs cannot be bound', () => {
    expect(canBindField(COMMAND_CATALOG.sequence.params[0])).toBe(false)
    expect(canBindField({ kind: 'position', keys: ['x', 'y'] })).toBe(true)
    expect(canBindField({ kind: 'target' })).toBe(true)
  })

  it('remapPins renames, or cuts back to the default', () => {
    const params = { a: { $pin: 'x' }, b: { $pin: 'y' }, args: { n: { $pin: 'x' } } }
    expect(remapPins(params, (id) => (id === 'x' ? 'x2' : undefined), { b: 7 })).toEqual({ a: { $pin: 'x2' }, b: 7, args: { n: { $pin: 'x2' } } })
    expect(remapPins({ a: 1 }, () => undefined)).toEqual({ a: 1 })
  })
})

describe('graphs with data wires', () => {
  const g = graph(
    node('start', 'start', {}, { next: 't' }),
    node('n', 'numberValue', { value: 3 }),
    node('m', 'math', { a: { $pin: 'n' }, b: 2 }),
    node('t', 'showText', { text: { $pin: 'm' } }),
    node('lonely', 'numberValue'),
  )

  it('lists data edges and the live nodes (data nodes feeding a live one count)', () => {
    expect(dataEdgesOf(g).map((e) => e.id)).toEqual(['d:m:a', 'd:t:text'])
    const live = liveNodes(g)
    expect([...live].sort()).toEqual(['m', 'n', 'start', 't'])
  })

  it('data nodes have no flow ports and take no flow wire', () => {
    expect(getPortDefs(node('m', 'math'))).toEqual([])
    expect(connect(g, 'start', 'next', 'm')).toBe(g)
  })

  it('deleting a node cuts the wires reading it', () => {
    const next = removeNodes(g, ['m'])
    expect(next.nodes.find((n) => n.id === 't')!.params.text).toBe(COMMAND_CATALOG.showText.defaultParams.text)
  })

  it('copy / paste keeps wires inside the selection and renames them; cloning with fresh ids too', () => {
    const frag = extractFragment(g, ['m', 't'])
    expect(frag.nodes.find((n) => n.id === 'm')!.params.a).toBe(0)
    let i = 0
    const pasted = pasteFragment(graph(), frag, { x: 0, y: 0 }, () => `p${++i}`)
    const t = pasted.graph.nodes.find((n) => n.type === 'showText')!
    const m = pasted.graph.nodes.find((n) => n.type === 'math')!
    expect(t.params.text).toEqual({ $pin: m.id })
    const cloned = cloneGraph(g, true, () => `c${++i}`)
    const cm = cloned.nodes.find((n) => n.type === 'math')!
    const cn = cloned.nodes.find((n) => n.params.value === 3)!
    expect(cm.params.a).toEqual({ $pin: cn.id })
  })

  it('output pins: data nodes, flow nodes with outputs, a function\'s start', () => {
    expect(outputPinsOfNode(node('g', 'getVar', { ref: { scope: 'map', type: 'position', name: 'p' } }))[0].type).toBe('position')
    expect(outputPinsOfNode(node('f', 'forEach')).map((p) => p.id)).toEqual(['item', 'index'])
    expect(outputPinsOfNode(node('s', 'start'), [{ name: 'n', type: 'number' }])).toEqual([{ id: 'n', label: 'n', type: 'number' }])
  })

  it('validation: missing node, unknown pin, data cycles, pins into event nodes', () => {
    const bad = graph(
      node('start', 'start', {}, { next: 't' }),
      node('t', 'showText', { text: { $pin: 'gone' }, speaker: { $pin: 'a', out: 'nope' } }),
      node('a', 'math', { a: { $pin: 'b' } }),
      node('b', 'math', { a: { $pin: 'a' } }),
      node('w', 'onInteract', { range: { $pin: 'a' } }),
    )
    const found = codes(bad)
    expect(found).toContain('pin-missing')
    expect(found).toContain('pin-unknown')
    expect(found.filter((c) => c === 'data-cycle')).toHaveLength(2)
    expect(found).toContain('pin-into-event')
  })

  it('validation: Return outside a function, arguments of a call, a loop body leading back into its loop', () => {
    const g2 = graph(
      node('start', 'start', {}, { next: 'call' }),
      node('call', 'callCommonEvent', { id: 'f', args: { x: 1 } }, { next: 'each' }),
      node('each', 'forEach', { group: 'g' }, { body: 'w' }),
      node('w', 'wait', { ms: 10 }, { next: 'each' }),
      node('r', 'returnValue'),
    )
    const found = codes(g2, 'state', { commonParams: { f: ['n'] } })
    expect(found).toEqual(expect.arrayContaining(['return-outside-function', 'unknown-argument', 'missing-argument', 'loop-body-back']))
  })
})

describe('functions in common events', () => {
  it('keep their parameters and return type; the start pins validate', () => {
    const e = normalizeCommonEvent({ id: 'f', name: 'F', params: [{ name: ' amount ', type: 'number' }, { name: 'amount' }, { name: 'who', type: 'bogus' }], returns: 'number', graph: { nodes: [{ id: 's', type: 'start', params: {}, out: { next: 't' } }, { id: 't', type: 'showText', params: { text: { $pin: 's', out: 'amount' } }, out: {} }] } })!
    expect(e.params).toEqual([{ name: 'amount', type: 'number' }, { name: 'who', type: 'any' }])
    expect(e.returns).toBe('number')
    expect(validateCommonEvents([e]).get('f')?.map((i) => i.code) ?? []).not.toContain('pin-unknown')
    const without = { ...e, params: [] }
    expect(validateCommonEvents([without]).get('f')?.map((i) => i.code)).toContain('pin-unknown')
  })
})

describe('evaluateDataNode', () => {
  const env: DataEnv = { variable: () => 5, positionOf: (t) => (t === 'player' ? { x: 3, y: 4 } : { x: 0, y: 0 }), group: () => ['a', 'b'], random: () => 0.99, input: (n) => (n === 'k' ? 'v' : undefined) }
  const ev = (type: string, params: Record<string, unknown> = {}) => evaluateDataNode({ type, params: { ...COMMAND_CATALOG[type].defaultParams, ...params } }, env)

  it('maths, rounding, comparing, logic', () => {
    expect(ev('math', { op: 'pow', a: 2, b: 3 }).value).toBe(8)
    expect(ev('math', { op: 'div', a: 1, b: 0 }).value).toBeUndefined()
    expect(ev('round', { op: 'floor', a: 2.7 }).value).toBe(2)
    expect(ev('compare', { op: '<', a: '2', b: 10 }).value).toBe(true)
    expect(ev('compare', { op: '==', a: { x: 1, y: 2 }, b: { x: 1, y: 2 } }).value).toBe(true)
    expect(ev('logic', { op: 'xor', a: true, b: true }).value).toBe(false)
    expect(ev('logic', { op: 'not', a: false }).value).toBe(true)
  })

  it('random, positions, distance, text, lists, groups, inputs', () => {
    expect(ev('random', { min: 1, max: 6 }).value).toBe(6)
    expect(ev('random', { mode: 'pick', list: ['a', 'b'] }).value).toBe('b')
    expect(ev('nodePosition', { target: 'player' })).toEqual({ value: { x: 3, y: 4 }, x: 3, y: 4 })
  })

  it('Tile Data reads a custom data layer under a node or at a position (nothing without tile data)', () => {
    const withTiles: DataEnv = { ...env, tileData: (c, r, n) => (n === 'ground' && c === 3 && r === 4 ? 'sand' : undefined) }
    const tile = (params: Record<string, unknown>, e: DataEnv = withTiles) => evaluateDataNode({ type: 'tileData', params: { ...COMMAND_CATALOG.tileData.defaultParams, ...params } }, e)
    expect(tile({})).toEqual({ value: 'sand', has: true })
    expect(tile({ at: 'position', x: 3, y: 4 })).toEqual({ value: 'sand', has: true })
    expect(tile({ at: 'position', x: 0, y: 0 })).toEqual({ value: undefined, has: false })
    expect(tile({}, env)).toEqual({ value: undefined, has: false })
    expect(ev('distance', { a: 'self', b: 'player' }).value).toBe(5)
    expect(ev('distance', { a: 'self', b: 'player', metric: 'steps' }).value).toBe(7)
    expect(ev('formatText', { template: '{a}/{b}', a: 1, b: [1, 2] }).value).toBe('1/1, 2')
    expect(ev('listItem', { list: [1, 2, 3], index: 5 }).value).toBeUndefined()
    expect(ev('groupNodes', { group: 'g' })).toEqual({ value: ['a', 'b'], count: 2 })
    expect(ev('fnInput', { name: 'k' }).value).toBe('v')
    expect(ev('getVar', { ref: { scope: 'map', type: 'number', name: 'n' } }).value).toBe(5)
  })

  it('pin types fit', () => {
    expect(pinTypesFit('number', 'text')).toBe(true)
    expect(pinTypesFit('position', 'number')).toBe(false)
    expect(pinTypesFit('any', 'position')).toBe(true)
  })
})

describe('Set Variable on lists and positions (validation)', () => {
  const graphWith = (params: Record<string, unknown>) => ({
    nodes: [
      { id: 'w', type: 'onInteract', params: { face: false }, out: { next: 's' }, x: 0, y: 0 },
      { id: 's', type: 'setVar', params: { ...COMMAND_CATALOG.setVar.defaultParams, ...params }, out: {}, x: 0, y: 0 },
    ],
    frames: [],
  })
  const bad = (params: Record<string, unknown>) => validateGraph(graphWith(params)).filter((i) => i.code === 'bad-param').map((i) => i.message)
  const list = { scope: 'node', type: 'list', name: 'bag' }

  it('a list or a position value is accepted as it is, a wrong one named by its type', () => {
    expect(bad({ ref: list, op: 'set', value: ['a', 2] })).toEqual([])
    expect(bad({ ref: { scope: 'node', type: 'position', name: 'p' }, op: 'set', value: { x: 1, y: 2 } })).toEqual([])
    expect(bad({ ref: { scope: 'node', type: 'position', name: 'p' }, op: 'set', value: 'here' })).toEqual(['Value: must be a position'])
  })

  it('Clear and Toggle have no value to check (hiddenWhen)', () => {
    expect(bad({ ref: list, op: 'clear', value: true })).toEqual([])
    expect(bad({ ref: list, op: 'push', value: 'one item' })).toEqual([])
    expect(bad({ ref: list, op: 'push', value: { a: 1 } })).toEqual(['Value: must be a list'])
  })
})
