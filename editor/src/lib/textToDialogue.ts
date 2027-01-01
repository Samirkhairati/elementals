// Show Text nodes made into a dialogue (Save as Dialogue): which ones belong together, the lines they become, and the graph with
// one Show Dialogue in their place. Pure.

import { edgesOf, getNode } from '../../../shared/engine/graph'
import type { ChoiceOption, EventGraph, GraphNode } from '../../../shared/engine/types'
import { isRecord } from '../../../shared/engine/util'
import { DIALOGUE_CANCEL, type DialogueLine } from '../../../shared/text/dialogues'

/** A text whose words are written into it (one from a wire or a variable is not known before the game runs). */
const isLine = (n: GraphNode): boolean => n.type === 'showText' && typeof n.params.text === 'string' && (n.params.speaker === undefined || typeof n.params.speaker === 'string')

const optionsOf = (n: GraphNode): ChoiceOption[] => (Array.isArray(n.params.options) ? n.params.options.filter((o): o is ChoiceOption => isRecord(o) && typeof o.id === 'string' && typeof o.label === 'string') : [])

/** Choices a dialogue can hold: its cancel key leaves them, or does nothing. */
const isChoice = (n: GraphNode): boolean => n.type === 'showChoices' && n.params.cancel !== 'last' && optionsOf(n).length > 0 && optionsOf(n).every((o) => o.id !== DIALOGUE_CANCEL)

/**
 * The texts said one right after the other that `nodeId` is one of, with the choices after them: each but the first is led to only by
 * the one before. Empty when the node is no such text.
 */
export function textRun(graph: EventGraph, nodeId: string): GraphNode[] {
  const start = getNode(graph, nodeId)
  if (!start || (!isLine(start) && !isChoice(start))) return []
  const into = new Map<string, string[]>()
  for (const e of edgesOf(graph)) into.set(e.to, [...(into.get(e.to) ?? []), e.from])
  const run = [start]
  const before = (n: GraphNode) => {
    const from = into.get(n.id) ?? []
    const prev = from.length === 1 ? getNode(graph, from[0]) : undefined
    return prev && isLine(prev) && !run.includes(prev) ? prev : undefined
  }
  for (let n = before(start); n; n = before(n)) run.unshift(n)
  const after = (n: GraphNode) => {
    const next = isLine(n) && n.out.next ? getNode(graph, n.out.next) : undefined
    return next && (isLine(next) || isChoice(next)) && into.get(next.id)?.length === 1 && !run.includes(next) ? next : undefined
  }
  for (let n = after(start); n; n = after(n)) run.push(n)
  return run.some(isLine) ? run : []
}

export interface RunTexts {
  lines: DialogueLine[]
  choices: ChoiceOption[]
  cancel: boolean
}

/** What a run says, as a dialogue's lines and choices (which keep their ids: they are the outputs too). */
export function textsOfRun(run: readonly GraphNode[]): RunTexts {
  const last = run[run.length - 1]
  const choices = last?.type === 'showChoices' ? optionsOf(last).map((o) => ({ id: o.id, label: o.label })) : []
  return {
    lines: run.filter((n) => n.type === 'showText').map((n, i) => ({ id: `l${i + 1}`, speaker: String(n.params.speaker ?? '').trim(), text: String(n.params.text) })),
    choices,
    cancel: choices.length > 0 && last.params.cancel === 'branch',
  }
}

/** The graph with the run's first node playing `dialogue` in place of all of them, going on where the last one did. */
export function replaceRun(graph: EventGraph, run: readonly GraphNode[], dialogue: string): EventGraph {
  const [first] = run
  const last = run[run.length - 1]
  const gone = new Set(run.slice(1).map((n) => n.id))
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => !gone.has(n.id)).map((n) => (n.id === first.id ? { ...n, type: 'showDialogue', params: { dialogue }, out: { ...last.out } } : n)),
  }
}
