import { memo, useDeferredValue, useMemo, useRef, useState } from 'react'
import { Download, ExternalLink, Trash2, Upload } from 'lucide-react'
import { TEXT_GROUPS, textsToTranslate, translatedLanguages, type TextEntry, type TextPlace } from '../../../../../shared/text/collect'
import { importTranslations, translationsToCsv } from '../../../../../shared/text/csv'
import { translationStatus, type Language, type Translation, type Translations, type TranslationStatus } from '../../../../../shared/text/languages'
import { useGameLanguages } from '@/lib/gameView'
import { openDatabaseRecord } from '@/lib/openDatabase'
import { requestOpenScene } from '@/lib/openSceneRequest'
import { unusedKeys, useTextEntries } from '@/lib/textEntries'
import { setTranslations, useTexts } from '@/lib/textProject'
import { IconButton } from '../events/primitives'
import { TranslationField } from '../text/TranslationField'
import { EdButton, Segmented } from '../ui/controls'
import { Select } from '../ui/fields'
import { InlineConfirm } from '../ui/InlineConfirm'
import { KeepScroll } from '../ui/KeepScroll'
import { SearchField } from '../ui/SearchField'
import { TextProblems } from './DialoguesTable'
import type { DatabaseData } from './useDatabaseData'

/** Rows drawn at first, and added by Show more. */
const PAGE = 150

type StatusFilter = 'all' | TranslationStatus

const STATUS_FILTERS: { value: StatusFilter; label: string; title: string }[] = [
  { value: 'all', label: 'All', title: 'Every text' },
  { value: 'missing', label: 'Missing', title: 'Not translated: the game shows the original' },
  { value: 'check', label: 'Check again', title: 'The original changed after it was translated' },
  { value: 'done', label: 'Done', title: 'Translated' },
]

function openPlace(p: TextPlace): void {
  if (p.dialogue) openDatabaseRecord('dialogues', p.dialogue)
  else if (p.speaker) openDatabaseRecord('speakers', p.speaker)
  else if (p.scene) {
    requestOpenScene(p.scene)
    window.location.hash = '#/editor'
  }
}

interface RowProps {
  entry: TextEntry
  languages: readonly Language[]
  /** The translations, in the order of the languages. */
  values: readonly (Translation | undefined)[]
  /** The languages that need one, by id. */
  needed: string
}

/** Typing in one row draws that row alone. */
const sameRow = (a: RowProps, b: RowProps): boolean => a.entry === b.entry && a.languages === b.languages && a.needed === b.needed && a.values.every((v, i) => v === b.values[i])

const Row = memo(function Row({ entry, languages, values, needed }: RowProps) {
  const [place] = entry.places
  const more = entry.places.length - 1
  const opens = place && (place.dialogue || place.speaker || place.scene)
  return (
    <tr className="border-b border-border/60 align-top [content-visibility:auto]">
      <td className="w-[34%] py-2 pl-4 pr-2">
        <p className="whitespace-pre-wrap break-words text-xs">{entry.source}</p>
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground" title={entry.places.map((p) => p.label).join('\n')}>
          {entry.note && <span className="shrink-0 text-foreground/70">{entry.note} ·</span>}
          <span className="min-w-0 truncate">{place?.label}{more > 0 ? ` and ${more} more` : ''}</span>
          {opens && (
            <IconButton className="h-5 w-5" title={`Open ${place.label}`} onClick={() => openPlace(place)}><ExternalLink className="h-3 w-3" /></IconButton>
          )}
        </p>
      </td>
      {languages.map((l, i) => (
        <td key={l.id} className="py-1.5 pr-3">
          {needed.split(' ').includes(l.id) ? <TranslationField language={l.id} textKey={entry.key} source={entry.source} value={values[i]} label={`${entry.source}, in ${l.name}`} /> : <span className="px-2 text-muted-foreground" title="Needs none">–</span>}
        </td>
      ))}
    </tr>
  )
}, sameRow)

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** The head of a language's column: how far it is, its CSV file, and what is translated but no longer in the game. */
function LanguageHead({ language, entries, all, translations, ready }: { language: Language; entries: readonly TextEntry[]; all: readonly TextEntry[]; translations: Translations; ready: boolean }) {
  const file = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [cleaning, setCleaning] = useState(false)
  const counts = { missing: 0, check: 0, done: 0 }
  for (const e of entries) counts[translationStatus(e, translations[e.key])]++
  const unused = ready ? unusedKeys(translations, all) : []
  const read = async (f: File) => {
    const r = importTranslations(await f.text(), language, entries, translations)
    if (r.error) return setNote({ ok: false, text: r.error })
    if (r.changed > 0) setTranslations(language.id, r.translations)
    setNote({ ok: true, text: `${r.changed} ${r.changed === 1 ? 'translation' : 'translations'} taken${r.unknown > 0 ? `; ${r.unknown} rows are of texts the game does not have` : ''}.` })
  }
  return (
    <div className="flex flex-col gap-1 py-2 pr-3 text-left font-normal" data-testid={`translations-${language.id}`}>
      <div className="flex items-center gap-1">
        <span className="min-w-0 truncate text-xs font-medium">{language.name}</span>
        <span className="ed-mono shrink-0 text-[11px] text-muted-foreground" title={`${counts.done} done, ${counts.check} to check again, ${counts.missing} missing`}>{counts.done} / {entries.length}</span>
        <span className="ml-auto flex shrink-0">
          <IconButton title={`Save ${language.name} as a CSV file, for a translator`} onClick={() => download(`${language.id}.csv`, translationsToCsv(entries, language, translations))}><Download className="h-3.5 w-3.5" /></IconButton>
          <IconButton title={`Read ${language.name} from a CSV file (empty cells change nothing)`} onClick={() => file.current?.click()}><Upload className="h-3.5 w-3.5" /></IconButton>
          {unused.length > 0 && <IconButton title={`Remove ${unused.length} unused`} danger onClick={() => setCleaning(true)}><Trash2 className="h-3.5 w-3.5" /></IconButton>}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded bg-muted" aria-hidden>
        <div className="h-full bg-emerald-500/70" style={{ width: `${entries.length ? (counts.done / entries.length) * 100 : 0}%` }} />
      </div>
      <input
        ref={file}
        type="file"
        accept=".csv,.tsv,text/csv"
        aria-label={`CSV file of ${language.name}`}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = '' // (the same file can be read again)
          if (f) void read(f)
        }}
      />
      {note && <p role="status" className={`text-[11px] ${note.ok ? 'text-muted-foreground' : 'text-amber-400'}`}>{note.text}</p>}
      {cleaning && (
        <InlineConfirm
          label={`Remove unused ${language.name} translations?`}
          confirmLabel={`Remove ${unused.length}`}
          onCancel={() => setCleaning(false)}
          onConfirm={() => {
            setCleaning(false)
            const gone = new Set(unused)
            setTranslations(language.id, Object.fromEntries(Object.entries(translations).filter(([k]) => !gone.has(k))))
          }}
        >
          {unused.length} {unused.length === 1 ? 'translation is' : 'translations are'} of texts the project does not have now: changed or deleted ones, and those of plugins that are off.
        </InlineConfirm>
      )}
    </div>
  )
}

const NONE: Translations = {}

/** Database › Translations: a row per text, a column per language. */
export function TranslationsPage({ data }: { data: DatabaseData }) {
  const all = useGameLanguages()
  const languages = useMemo(() => translatedLanguages(all), [all])
  const { translations } = useTexts()
  const { entries, ready } = useTextEntries(data.mapFiles)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [limit, setLimit] = useState(PAGE)

  const needed = useMemo(() => new Map(languages.map((l) => [l.id, textsToTranslate(entries, l.id, all)])), [languages, entries, all])
  const neededBy = useMemo(() => {
    const out = new Map<string, string>()
    for (const [id, list] of needed) for (const e of list) out.set(e.key, out.has(e.key) ? `${out.get(e.key)} ${id}` : id)
    return out
  }, [needed])

  const q = useDeferredValue(query).trim().toLowerCase()
  // A text that was missing stays in the list of the missing ones while it is typed: the list is made again when the filter is.
  const made = useRef<{ of: unknown[]; keys: Set<string> }>({ of: [], keys: new Set() })
  const of = [entries, neededBy, group, status, q]
  if (of.some((v, i) => v !== made.current.of[i])) {
    const keys = new Set<string>()
    for (const e of entries) {
      const ids = neededBy.get(e.key)?.split(' ')
      if (!ids || (group && e.group !== group)) continue
      if (status !== 'all' && !ids.some((id) => translationStatus(e, translations[id]?.[e.key]) === status)) continue
      if (q && ![e.source, e.note ?? '', ...e.places.map((p) => p.label), ...ids.map((id) => translations[id]?.[e.key]?.text ?? '')].some((t) => t.toLowerCase().includes(q))) continue
      keys.add(e.key)
    }
    made.current = { of, keys }
  }
  const shown = entries.filter((e) => made.current.keys.has(e.key))

  if (languages.length === 0) {
    return (
      <div className="ed-empty flex-col gap-2">
        <p>The game has one language. Add another one in Game Settings, and every text of the game is listed here to translate.</p>
        <EdButton onClick={() => { window.location.hash = '#/game-settings' }}>Game Settings</EdButton>
      </div>
    )
  }

  const filter = (set: () => void) => {
    setLimit(PAGE)
    set()
  }
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="translations-page">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-sidebar-border px-4 py-2">
        <div className="w-64"><SearchField label="Search" placeholder="Search texts…" value={query} onChange={(v) => filter(() => setQuery(v))} /></div>
        <Select aria-label="Texts of" className="w-36" value={group} options={[{ value: '', label: 'All texts' }, ...TEXT_GROUPS.map((g) => ({ value: g.id as string, label: g.label }))]} onChange={(g) => filter(() => setGroup(g))} />
        <Segmented aria-label="Status" value={status} options={STATUS_FILTERS} onChange={(s) => filter(() => setStatus(s))} />
        <span className="ed-mono ml-auto text-[11px] text-muted-foreground">{shown.length} {shown.length === 1 ? 'text' : 'texts'}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <KeepScroll page={`${group}/${status}/${q}`} />
        <div className="px-4 pt-2 empty:hidden"><TextProblems /></div>
        <table className="w-full table-fixed border-collapse" style={{ minWidth: 340 + languages.length * 280 }}>
          <thead className="sticky top-0 z-10 bg-sidebar shadow-[0_1px_0_hsl(var(--border))]">
            <tr>
              <th className="w-[34%] py-2 pl-4 pr-2 text-left align-top text-xs font-medium">{all[0].name}</th>
              {languages.map((l) => (
                <th key={l.id} className="p-0 align-top">
                  <LanguageHead language={l} entries={needed.get(l.id) ?? []} all={entries} translations={translations[l.id] ?? NONE} ready={ready} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map((e) => (
              <Row key={e.key} entry={e} languages={languages} needed={neededBy.get(e.key) ?? ''} values={languages.map((l) => translations[l.id]?.[e.key])} />
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="ed-hint p-4">{!ready ? 'Loading…' : status === 'missing' && !q ? 'Nothing is missing.' : 'No such text.'}</p>}
        {shown.length > limit && (
          <div className="p-3 text-center"><EdButton onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more of {shown.length - limit}</EdButton></div>
        )}
      </div>
    </div>
  )
}
