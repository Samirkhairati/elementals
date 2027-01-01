// Every text a player can read, as rows for the Translations page (docs/dialogues.md "Languages"): dialogues, speakers, the texts
// written into events, the records of the plugins' and scripts' tables, and the words of the game and its plugins. Pure.

import { getCommandDef } from '../engine/commands.ts'
import type { FieldDef } from '../engine/types.ts'
import { isRecord } from '../engine/util.ts'
import { findSpeaker, type Dialogue, type Speaker } from './dialogues.ts'
import { GAME_TEXT_NOTE, GAME_TEXTS } from './gameTexts.ts'
import { dialogueChoiceKey, dialogueLineKey, inlineKey, pluginTextKey, recordKey, speakerKey, type Language } from './languages.ts'

export type TextGroup = 'dialogues' | 'events' | 'speakers' | 'database' | 'game'

export const TEXT_GROUPS: readonly { id: TextGroup; label: string }[] = [
  { id: 'dialogues', label: 'Dialogues' },
  { id: 'events', label: 'Events' },
  { id: 'speakers', label: 'Speakers' },
  { id: 'database', label: 'Database' },
  { id: 'game', label: 'Game' },
]

export interface TextPlace {
  label: string
  /** The dialogue or speaker it belongs to. */
  dialogue?: string
  speaker?: string
  /** The scene or level it is in. */
  scene?: string
}

export interface TextEntry {
  key: string
  source: string
  /** The translation note of a text written in place, or who says a dialogue's line. */
  note?: string
  group: TextGroup
  places: TextPlace[]
  /** One of the game's or a plugin's own words, in English whatever the author writes in. */
  builtIn?: true
}

export interface TextCollection {
  /** `<pluginId>.<collectionId>` or a resource's id. */
  key: string
  label: string
  fields: readonly FieldDef[]
  /** false = the names of its records are for the author only. */
  namesShown?: boolean
  records: readonly Record<string, unknown>[]
}

export interface TextDocument {
  name: string
  data: unknown
  /** The id of the scene or level it is. */
  scene?: string
}

export interface TextInput {
  dialogues: readonly Dialogue[]
  speakers: readonly Speaker[]
  /** Levels, scenes, common events, prefabs: anything holding events, as stored. */
  documents: readonly TextDocument[]
  collections: readonly TextCollection[]
  pluginTexts: readonly { id: string; name: string; texts: Readonly<Record<string, string>> }[]
}

/** Whether there is anything to translate: a letter outside the codes. */
export const isTranslatable = (text: string): boolean => /\p{L}/u.test(text.replace(/\{[^{}]*\}/g, ''))

/** The fields of a table whose values the player reads (besides the names). */
export const translatedFields = (fields: readonly FieldDef[]): FieldDef[] =>
  fields.filter((f) => !f.multiple && (f.kind === 'textarea' ? f.translate !== false : f.kind === 'text' && f.translate === true))

/** The texts written into one command: a param with the key it is translated by. */
export function textsOfCommand(type: string, params: Record<string, unknown>, isSpeaker: (ref: string) => boolean): { text: string; note: string }[] {
  const note = typeof params.context === 'string' ? params.context.trim() : ''
  const out: { text: string; note: string }[] = []
  for (const f of getCommandDef(type)?.params ?? []) {
    if (!f.translate) continue
    const v = params[f.key]
    if (f.kind === 'speaker') {
      if (typeof v === 'string' && v.trim() !== '' && !isSpeaker(v)) out.push({ text: v.trim(), note: '' })
    } else if (f.kind === 'choices') {
      for (const o of Array.isArray(v) ? v : []) if (isRecord(o) && typeof o.label === 'string') out.push({ text: o.label, note })
    } else if (typeof v === 'string') out.push({ text: v, note })
  }
  return out.filter((t) => isTranslatable(t.text))
}

/** A command of an event, and the node whose event it is in ('' = none: a common event). */
export interface PlacedCommand {
  type: string
  params: Record<string, unknown>
  node: string
}

const commandCache = new WeakMap<object, readonly PlacedCommand[]>()

/**
 * Every command of a document (a level, a scene, a common event), read as it is stored: what a scene's instance overrides and the
 * oldest command lists are found too. Kept per object, so a document that did not change is read once.
 */
export function commandsIn(data: unknown): readonly PlacedCommand[] {
  if (typeof data !== 'object' || data === null) return []
  const known = commandCache.get(data)
  if (known) return known
  const out: PlacedCommand[] = []
  const walk = (value: unknown, node: string): void => {
    if (Array.isArray(value)) {
      for (const v of value) walk(v, node)
      return
    }
    if (!isRecord(value)) return
    if (typeof value.type === 'string' && isRecord(value.params)) out.push({ type: value.type, params: value.params, node })
    const isNode = typeof value.name === 'string' && value.name !== '' && (Array.isArray(value.children) || isRecord(value.components))
    const here = isNode ? String(value.name) : node
    // (a TileMap's cells are many and hold no events)
    for (const [k, v] of Object.entries(value)) if (typeof v === 'object' && v !== null && !(k === 'data' && value.type === 'tile')) walk(v, here)
  }
  walk(data, '')
  commandCache.set(data, out)
  return out
}

export const placeLabel = (document: string, node: string): string => (node && node !== document ? `${document} › ${node}` : document)

/** The rows in group order; a text said in several places is one row that lists them. */
export function collectTexts(input: TextInput): TextEntry[] {
  const rows = new Map<string, TextEntry>()
  const add = (group: TextGroup, key: string, source: string, place: TextPlace, extra: Pick<TextEntry, 'note' | 'builtIn'> = {}) => {
    if (!isTranslatable(source)) return
    const row = rows.get(key)
    if (!row) rows.set(key, { key, source, group, places: [place], ...(extra.note ? { note: extra.note } : {}), ...(extra.builtIn ? { builtIn: true } : {}) })
    else if (!row.places.some((p) => p.label === place.label)) row.places.push(place)
  }
  const isSpeaker = (ref: string) => findSpeaker(input.speakers, ref) !== undefined
  const inline = (text: string, note: string, place: TextPlace) => add('events', inlineKey(text, note), text, place, { note })

  for (const d of input.dialogues) {
    const place = { label: d.folder ? `${d.folder}/${d.name}` : d.name, dialogue: d.id }
    for (const l of d.lines) {
      add('dialogues', dialogueLineKey(d.id, l.id), l.text, place, { note: findSpeaker(input.speakers, l.speaker)?.name ?? l.speaker })
      if (l.speaker && !isSpeaker(l.speaker) && isTranslatable(l.speaker)) inline(l.speaker, '', place)
    }
    for (const c of d.choices) add('dialogues', dialogueChoiceKey(d.id, c.id), c.label, place, { note: 'Choice' })
  }

  for (const doc of input.documents) {
    for (const c of commandsIn(doc.data)) {
      const place: TextPlace = { label: placeLabel(doc.name, c.node), ...(doc.scene ? { scene: doc.scene } : {}) }
      for (const t of textsOfCommand(c.type, c.params, isSpeaker)) inline(t.text, t.note, place)
    }
  }

  for (const s of input.speakers) add('speakers', speakerKey(s.id), s.name, { label: s.folder ? `${s.folder}/${s.name}` : s.name, speaker: s.id })

  for (const c of input.collections) {
    for (const r of c.records) {
      if (typeof r.id !== 'string') continue
      const name = typeof r.name === 'string' && r.name ? r.name : r.id
      const place = { label: `${c.label} › ${name}` }
      if (c.namesShown !== false) add('database', recordKey(c.key, r.id, 'name'), name, place, { note: 'Name' })
      for (const f of translatedFields(c.fields)) {
        const v = r[f.key]
        if (typeof v === 'string') add('database', recordKey(c.key, r.id, f.key), v, place, { note: f.label })
      }
    }
  }

  for (const p of input.pluginTexts) for (const [id, text] of Object.entries(p.texts)) add('game', pluginTextKey(p.id, id), text, { label: p.name }, { builtIn: true })
  for (const text of GAME_TEXTS) add('game', inlineKey(text, GAME_TEXT_NOTE), text, { label: GAME_TEXT_NOTE }, { builtIn: true })

  const order = new Map(TEXT_GROUPS.map((g, i) => [g.id, i]))
  return [...rows.values()].sort((a, b) => (order.get(a.group) ?? 0) - (order.get(b.group) ?? 0))
}

const isEnglish = (id: string): boolean => id === 'en' || id.startsWith('en-')

/**
 * What a language needs a translation of. The author's own language needs none but the game's own words when it is not English, and
 * an English translation needs those not.
 */
export function textsToTranslate(entries: readonly TextEntry[], language: string, languages: readonly Language[]): TextEntry[] {
  if (language === languages[0]?.id) return isEnglish(language) ? [] : entries.filter((e) => e.builtIn)
  return isEnglish(language) ? entries.filter((e) => !e.builtIn) : [...entries]
}

/** The languages that have something to translate, in their order. */
export const translatedLanguages = (languages: readonly Language[]): Language[] => languages.filter((l, i) => i > 0 || !isEnglish(l.id))
