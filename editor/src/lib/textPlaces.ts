// The translations of a command's own texts (Show Text, Show Choices): the key each is found by, and keeping them when the words change.

import { getCommandDef } from '../../../shared/engine/commands'
import type { FieldDef } from '../../../shared/engine/types'
import { isTranslatable, textsOfCommand } from '../../../shared/text/collect'
import { dialogueChoiceKey, dialogueLineKey, inlineKey } from '../../../shared/text/languages'
import { findSpeaker } from '../../../shared/text/dialogues'
import { carryTranslations, getTextProject, translateText } from '@/lib/textProject'
import type { RunTexts } from '@/lib/textToDialogue'

/** Whether a command has texts of its own to translate (its fields; what is in them does not matter). */
export const hasOwnTexts = (type: string): boolean => getCommandDef(type)?.params.some((f) => f.translate === true) === true

/** A text field of a command as a row of the Translations table; null when there is nothing to translate in it. */
export function inlineEntry(field: Pick<FieldDef, 'translate' | 'kind'>, params: Record<string, unknown>, text: unknown): { key: string; source: string } | null {
  if (!field.translate || typeof text !== 'string') return null
  const source = field.kind === 'speaker' ? text.trim() : text
  if (!isTranslatable(source)) return null
  return { key: inlineKey(source, field.kind !== 'speaker' && typeof params.context === 'string' ? params.context : ''), source }
}

/** A command's params were edited: texts whose words (or note) changed take their translations along, to be checked. */
export function carryCommandTexts(type: string, before: Record<string, unknown>, after: Record<string, unknown>): void {
  if (!hasOwnTexts(type) || Object.keys(getTextProject().translations).length === 0) return
  const { speakers } = getTextProject()
  const read = (params: Record<string, unknown>) => textsOfCommand(type, params, (ref) => findSpeaker(speakers, ref) !== undefined)
  const [a, b] = [read(before), read(after)]
  // (a text added or taken out is not another one's new wording)
  if (a.length === b.length) a.forEach((t, i) => carryTranslations(inlineKey(t.text, t.note), inlineKey(b[i].text, b[i].note)))
}

/** Texts of an event became a dialogue's: what they were translated to is the new lines' and choices' too. */
export function adoptTranslations(dialogue: string, texts: RunTexts, notes: { choices?: string; lines: readonly string[] }): void {
  const pairs = [
    ...texts.lines.map((l, i) => ({ from: inlineKey(l.text, notes.lines[i]), entry: { key: dialogueLineKey(dialogue, l.id), source: l.text } })),
    ...texts.choices.map((c) => ({ from: inlineKey(c.label, notes.choices), entry: { key: dialogueChoiceKey(dialogue, c.id), source: c.label } })),
  ]
  for (const [language, table] of Object.entries(getTextProject().translations)) {
    for (const { from, entry } of pairs) if (table[from]) translateText(language, entry, table[from].text)
  }
}
