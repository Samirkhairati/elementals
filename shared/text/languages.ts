// Languages: which ones the game has (Game Settings › Languages, the first is the one the author writes in) and the
// translations, `project/translations/<language>.json`. See docs/dialogues.md "Languages". Pure.

import { isRecord } from '../engine/util.ts'

export interface Language {
  /** `en`, `de`, `pt-br`: a file name. */
  id: string
  /** As the player reads it in the menu: `Deutsch`. */
  name: string
}

export const DEFAULT_LANGUAGES: readonly Language[] = [{ id: 'en', name: 'English' }]

/** Offered when a language is added (any other can be typed in). */
export const COMMON_LANGUAGES: readonly Language[] = [
  { id: 'en', name: 'English' },
  { id: 'de', name: 'Deutsch' },
  { id: 'fr', name: 'Français' },
  { id: 'es', name: 'Español' },
  { id: 'it', name: 'Italiano' },
  { id: 'pt', name: 'Português' },
  { id: 'nl', name: 'Nederlands' },
  { id: 'pl', name: 'Polski' },
  { id: 'cs', name: 'Čeština' },
  { id: 'sv', name: 'Svenska' },
  { id: 'da', name: 'Dansk' },
  { id: 'fi', name: 'Suomi' },
  { id: 'tr', name: 'Türkçe' },
]

const LANGUAGE_ID = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/
export const isLanguageId = (id: unknown): id is string => typeof id === 'string' && id.length <= 24 && LANGUAGE_ID.test(id)

/** At least one language, each id once. */
export function normalizeLanguages(raw: unknown): Language[] {
  const out: Language[] = []
  for (const l of Array.isArray(raw) ? raw : []) {
    if (!isRecord(l) || typeof l.id !== 'string') continue
    const id = l.id.trim().toLowerCase()
    if (!isLanguageId(id) || out.some((o) => o.id === id)) continue
    out.push({ id, name: typeof l.name === 'string' && l.name.trim() ? l.name.trim() : id })
  }
  return out.length > 0 ? out : DEFAULT_LANGUAGES.map((l) => ({ ...l }))
}

// ── keys ────────────────────────────────────────────────────────────────────────────────────────
// A text written in place (Show Text, a choice) is found by its own words, so moving or copying what says it keeps the
// translation; one with a context by both, so `Right` can mean two things. A record's text is found by where it is.

const CONTEXT_MARK = '\u0004'

export const inlineKey = (text: string, context = ''): string => (context.trim() ? `${context.trim()}${CONTEXT_MARK}${text}` : text)

/** The note in the key of a text found by its own words ('' = it has none). */
export const contextOfKey = (key: string): string => (key.includes(CONTEXT_MARK) ? key.slice(0, key.indexOf(CONTEXT_MARK)) : '')

export const dialogueLineKey = (dialogue: string, line: string): string => `#dialogue/${dialogue}/${line}`
export const dialogueChoiceKey = (dialogue: string, choice: string): string => `#dialogue/${dialogue}/choice/${choice}`
export const speakerKey = (speaker: string): string => `#speaker/${speaker}`
/** A field of a plugin's or a script's table (`creatures.species`). */
export const recordKey = (collection: string, record: string, field: string): string => `#record/${collection}/${record}/${field}`
/** A text of a plugin's own (its manifest's `texts`). */
export const pluginTextKey = (plugin: string, text: string): string => `#plugin/${plugin}/${text}`

export const isPlacedKey = (key: string): boolean => /^#(dialogue|speaker|record|plugin)\//.test(key)

// ── translations ────────────────────────────────────────────────────────────────────────────────

export interface Translation {
  text: string
  /** The original it was made for. Missing on a text found by its own words: that original is its key. */
  from?: string
}

/** One language's translations by key. */
export type Translations = Record<string, Translation>

/** Cleans `project/translations/<language>.json` (`{ version: 1, texts: { key: "text" | { text, from } } }`). */
export function normalizeTranslations(raw: unknown): Translations {
  const out: Translations = {}
  for (const [key, v] of Object.entries(isRecord(raw) && isRecord(raw.texts) ? raw.texts : {})) {
    const text = typeof v === 'string' ? v : isRecord(v) && typeof v.text === 'string' ? v.text : ''
    if (key === '' || text === '') continue
    out[key] = { text, ...(isRecord(v) && typeof v.from === 'string' ? { from: v.from } : {}) }
  }
  return out
}

const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** The file of a language's translations, sorted so a change moves nothing else. */
export function translationsFile(t: Translations): { version: 1; texts: Record<string, string | Translation> } {
  const keys = Object.keys(t).filter((k) => t[k].text !== '').sort(byKey)
  return { version: 1, texts: Object.fromEntries(keys.map((k) => [k, t[k].from === undefined ? t[k].text : { text: t[k].text, from: t[k].from }])) }
}

/** What the game loads for a language: key -> text. */
export function gameTranslations(t: Translations): { version: 1; texts: Record<string, string> } {
  return { version: 1, texts: Object.fromEntries(Object.keys(t).filter((k) => t[k].text !== '').sort(byKey).map((k) => [k, t[k].text])) }
}

export type TranslationStatus = 'missing' | 'check' | 'done'

/** The words of a key found by them (its context left out). */
export const originalOfKey = (key: string): string => key.slice(key.indexOf(CONTEXT_MARK) + 1)

/** Whether a text is translated, and for the words it has now. */
export function translationStatus(entry: { key: string; source: string }, t: Translation | undefined): TranslationStatus {
  if (!t || t.text === '') return 'missing'
  const madeFor = t.from ?? (isPlacedKey(entry.key) ? undefined : originalOfKey(entry.key))
  return madeFor === undefined || madeFor === entry.source ? 'done' : 'check'
}

/** The translations with one text set for the words it has now ('' takes it out). */
export function withTranslation(t: Translations, entry: { key: string; source: string }, text: string): Translations {
  const { [entry.key]: old, ...rest } = t
  void old
  if (text === '') return rest
  return { ...rest, [entry.key]: { text, ...(isPlacedKey(entry.key) ? { from: entry.source } : {}) } }
}

/**
 * A text written in place became another: its translation goes along, to be checked. The old one stays (another place may say the
 * same); a translation the new words have already is kept.
 */
export function carryTranslation(t: Translations, before: string, after: string): Translations {
  if (before === after || originalOfKey(after) === '' || !t[before] || t[after]) return t
  return { ...t, [after]: { text: t[before].text, from: t[before].from ?? originalOfKey(before) } }
}
