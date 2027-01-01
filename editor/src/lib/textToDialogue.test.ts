import { describe, expect, it } from 'vitest'
import type { EventGraph, GraphNode } from '../../../shared/engine/types'
import { replaceRun, textRun, textsOfRun } from './textToDialogue'

const node = (id: string, type: string, params: Record<string, unknown>, out: Record<string, string> = {}): GraphNode => ({ id, type, params, out, x: 0, y: 0 })
const graph = (...nodes: GraphNode[]): EventGraph => ({ nodes, frames: [] }) as unknown as EventGraph
const say = (id: string, text: string, next?: string, speaker = 'Oak') => node(id, 'showText', { speaker, text }, next ? { next } : {})
const ids = (nodes: GraphNode[]) => nodes.map((n) => n.id).join()

const talk = graph(
  node('e', 'onInteract', {}, { next: 'a' }),
  say('a', 'One', 'b'),
  say('b', 'Two', 'c', 'May'),
  node('c', 'showChoices', { options: [{ id: 'opt1', label: 'Yes' }, { id: 'opt2', label: 'No' }], cancel: 'branch' }, { opt1: 'd', cancel: 'a2' }),
  say('d', 'Good', undefined),
  say('a2', 'Bye', undefined),
)

describe('textRun', () => {
  it('takes the texts in a row and the choices after them, from any of them', () => {
    for (const from of ['a', 'b', 'c']) expect(ids(textRun(talk, from))).toBe('a,b,c')
    expect(ids(textRun(talk, 'd'))).toBe('d')
    expect(textRun(talk, 'e')).toEqual([])
  })

  it('stops where another way leads in, at a text that is not written out, and at choices that fall back to the last one', () => {
    expect(ids(textRun(graph(say('a', '1', 'b'), say('b', '2'), node('x', 'wait', {}, { next: 'b' })), 'a'))).toBe('a')
    expect(ids(textRun(graph(say('a', '1', 'b'), node('b', 'showText', { text: { $pin: 'q' } })), 'a'))).toBe('a')
    expect(ids(textRun(graph(say('a', '1', 'b'), node('b', 'showChoices', { options: [{ id: 'o', label: 'x' }], cancel: 'last' })), 'a'))).toBe('a')
    expect(textRun(graph(node('b', 'showChoices', { options: [{ id: 'o', label: 'x' }] })), 'b')).toEqual([])
    // a loop of texts ends
    expect(ids(textRun(graph(say('a', '1', 'b'), say('b', '2', 'a')), 'a'))).toBe('b,a')
  })
})

it('becomes one Show Dialogue that goes on along the same wires', () => {
  const run = textRun(talk, 'b')
  expect(textsOfRun(run)).toEqual({ lines: [{ id: 'l1', speaker: 'Oak', text: 'One' }, { id: 'l2', speaker: 'May', text: 'Two' }], choices: [{ id: 'opt1', label: 'Yes' }, { id: 'opt2', label: 'No' }], cancel: true })
  const next = replaceRun(talk, run, 'talk')
  expect(ids(next.nodes)).toBe('e,a,d,a2')
  expect(next.nodes[1]).toMatchObject({ id: 'a', type: 'showDialogue', params: { dialogue: 'talk' }, out: { opt1: 'd', cancel: 'a2' } })
})
