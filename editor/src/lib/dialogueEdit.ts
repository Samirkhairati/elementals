// Changes to a dialogue's lines and choices, as the line editor makes them. Pure.

import type { ChoiceOption } from '../../../shared/engine/types'
import { nextPartId, type Dialogue, type DialogueLine } from '../../../shared/text/dialogues'

export const patchLine = (d: Dialogue, id: string, patch: Partial<Omit<DialogueLine, 'id'>>): Dialogue => ({ ...d, lines: d.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) })

/** Who says a line put after `index`: two who take turns keep doing so, else whoever spoke last. */
export function nextSpeaker(lines: readonly DialogueLine[], index: number): string {
  const last = lines[index]?.speaker ?? ''
  const before = lines[index - 1]?.speaker
  return before !== undefined && before !== last ? before : last
}

/** An empty line after the one at `index` (-1 = at the start); gives its id too. */
export function insertLine(d: Dialogue, index: number): { dialogue: Dialogue; id: string } {
  const id = nextPartId('l', d.lines.map((l) => l.id))
  const lines = [...d.lines]
  lines.splice(index + 1, 0, { id, speaker: nextSpeaker(d.lines, index), text: '' })
  return { dialogue: { ...d, lines }, id }
}

export const removeLine = (d: Dialogue, id: string): Dialogue => ({ ...d, lines: d.lines.filter((l) => l.id !== id) })

/** Moves a line to before the one at `to` (the number of lines = to the end). */
export function moveLine(d: Dialogue, id: string, to: number): Dialogue {
  const from = d.lines.findIndex((l) => l.id === id)
  if (from < 0 || to === from || to === from + 1) return d
  const lines = [...d.lines]
  const [line] = lines.splice(from, 1)
  lines.splice(to > from ? to - 1 : to, 0, line)
  return { ...d, lines }
}

/** Without choices there is nothing to cancel. */
export const withChoices = (d: Dialogue, choices: ChoiceOption[]): Dialogue => ({ ...d, choices, cancel: choices.length > 0 && d.cancel === true })
