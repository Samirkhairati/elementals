// The Translations page as a table for a translator (CSV: Excel, Numbers, Google Sheets) and back. Pure.

import type { TextEntry } from './collect.ts'
import { TEXT_GROUPS } from './collect.ts'
import { contextOfKey, inlineKey, isPlacedKey, translationStatus, type Language, type Translations } from './languages.ts'

const STATUS_WORDS = { missing: 'Missing', check: 'Check again', done: 'Done' } as const

const cell = (text: string): string => (/[",;\t\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text)

/** One row per text: where it is, the note, the original, the translation and its status. */
export function translationsToCsv(entries: readonly TextEntry[], to: Language, translations: Translations): string {
  const rows = [['key', 'group', 'where', 'note', 'original', to.id, 'status']]
  for (const e of entries) {
    const t = translations[e.key]
    // A text found by its own words needs no key: they are in the row, with the note.
    rows.push([
      isPlacedKey(e.key) ? e.key : '',
      TEXT_GROUPS.find((g) => g.id === e.group)?.label ?? e.group,
      e.places.map((p) => p.label).join(', '),
      e.note || contextOfKey(e.key),
      e.source,
      t?.text ?? '',
      STATUS_WORDS[translationStatus(e, t)],
    ])
  }
  // The mark at the start makes Excel read it as UTF-8.
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`
}

/** The cells of a CSV text; the separator (comma, semicolon or tab) is read from its first line. */
export function parseCsv(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const head = text.slice(0, text.indexOf('\n') < 0 ? undefined : text.indexOf('\n'))
  const separator = [',', ';', '\t'].reduce((best, s) => (head.split(s).length > head.split(best).length ? s : best), ',')
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  const endCell = () => {
    row.push(value)
    value = ''
  }
  const endRow = () => {
    endCell()
    if (row.some((c) => c !== '')) rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') value += ch
      else if (text[i + 1] === '"') {
        value += '"'
        i++
      } else quoted = false
    } else if (ch === '"' && value === '') quoted = true
    else if (ch === separator) endCell()
    else if (ch === '\n') endRow()
    else value += ch
  }
  if (value !== '' || row.length > 0) endRow()
  return rows
}

export interface CsvImport {
  translations: Translations
  /** Translations that are new or say something else now. */
  changed: number
  /** Rows of texts the game does not have (any more). */
  unknown: number
  error?: string
}

/** Puts a translator's table into a language's translations. Empty cells change nothing. */
export function importTranslations(csv: string, language: Language, entries: readonly TextEntry[], translations: Translations): CsvImport {
  const [head = [], ...rows] = parseCsv(csv)
  const column = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name)
  const text = column(language.id) >= 0 ? column(language.id) : column(language.name.toLowerCase())
  const original = column('original')
  if (original < 0 || text < 0) return { translations, changed: 0, unknown: 0, error: `The file needs a column "original" and a column "${language.id}".` }
  const key = column('key')
  const note = column('note')
  const known = new Map(entries.map((e) => [e.key, e]))
  const next = { ...translations }
  let changed = 0
  let unknown = 0
  for (const r of rows) {
    const said = r[text] ?? ''
    if (said === '') continue
    const source = r[original] ?? ''
    const entry = known.get(key >= 0 && r[key] ? r[key].trim() : inlineKey(source, note >= 0 ? (r[note] ?? '') : ''))
    if (!entry) {
      unknown++
      continue
    }
    const old = next[entry.key]
    const from = isPlacedKey(entry.key) ? source : undefined
    if (old?.text === said && (from === undefined || old.from === from)) continue
    next[entry.key] = { text: said, ...(from === undefined ? {} : { from }) }
    changed++
  }
  return { translations: next, changed, unknown }
}
