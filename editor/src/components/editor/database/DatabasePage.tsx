import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Bug, Flame, Grid3x3, Image, Languages, Lock, Map as MapIcon, MessageSquareText, Package, PersonStanding, Puzzle, Scroll, Sparkles, Speech, Swords, Table2, ToggleLeft, Volume2, Zap, type LucideIcon } from 'lucide-react'
import { GROUP_LABELS, characterCounts, databaseTables, getTable, unusedGraphics, type DatabaseTable, type TableGroup } from '@/lib/databaseModel'
import { collectionView } from '@/plugins/CollectionTable'
import { enabledManifests, usePluginProject } from '@/plugins/pluginProject'
import { clipboardHasFiles, pastedPngs } from '@/lib/droppedFiles'
import { Badge, InfoTip } from '../ui/controls'
import { SearchField } from '../ui/SearchField'
import { useViewSearch } from '@/hooks/useViewSearch'
import { useDatabaseData, type DatabaseData } from './useDatabaseData'
import { CharacterDetail, CharactersBrowser, CharactersToolbar } from './CharactersTable'
import { ViewToggle, useViewMode } from './browse'
import { FlagsTable } from './FlagsTable'
import { GraphicDetail, GraphicsBrowser, GraphicsToolbar } from './GraphicsTable'
import { ShadersPage } from './ShadersPage'
import { AudioBrowser, AudioDetail, AudioToolbar } from './AudioTable'
import { audioImporter } from './audioActions'
import { useAudioProject } from '@/lib/audioProject'
import { DialogueDetail, DialoguesBrowser, DialoguesToolbar } from './DialoguesTable'
import { SpeakerDetail, SpeakersBrowser, SpeakersToolbar } from './SpeakersTable'
import { useTexts, type TextProject } from '@/lib/textProject'
import { TranslationsPage } from './TranslationsPage'
import { MapDetail, MapsBrowser } from './MapsTable'
import { TilesetDetail, TilesetsBrowser, TilesetsToolbar } from './TilesetsTable'
import { ImportDialog } from './ImportDialog'
import { acceptable, dropCandidates, graphicImporter, looseFiles, pickCandidates, pickFolderCandidates, tilesetImporter, type Candidate, type ImportResult, type Importer } from './importFlow'
import type { LibraryControls, TableProps } from './shared'

const ICONS: Record<string, LucideIcon> = { Image, Languages, Grid3x3, PersonStanding, ToggleLeft, Map: MapIcon, MessageSquareText, Bug, Package, Sparkles, Speech, Zap, Flame, Swords, Puzzle, Scroll, Table2, Volume2 }

export interface DatabaseSearch {
  table?: string
  id?: string
  tab?: string
}

interface TableView {
  Browser: React.ComponentType<TableProps>
  Detail: React.ComponentType<{ data: DatabaseData; id: string; tab?: string; onSelect?: (id: string) => void }>
  /** Extra controls above the browser. */
  Toolbar?: React.ComponentType<{ data: DatabaseData; onSelect: (id: string) => void; library?: LibraryControls }>
  /** The browser can show tiles with pictures as well as a list. */
  tiles?: boolean
  /** Libraries that take imported files (and files dragged in from outside). */
  importer?: (data: DatabaseData) => Importer
  /** The table uses the whole content area (no browser/detail split). */
  full?: React.ComponentType<{ data: DatabaseData }>
}

/** A plugin collection's table: one view per collection key, made once (component identities stay stable). */
const pluginViews = new Map<string, TableView>()
function viewFor(table: DatabaseTable): TableView {
  if (!table.plugin) return VIEWS[table.id] ?? VIEWS.graphics
  let view = pluginViews.get(table.id)
  if (!view) pluginViews.set(table.id, (view = collectionView(table.id)))
  return view
}

/** Table id -> its components. A new core table = one entry here and one in DATABASE_TABLES (plugin tables need neither). */
const VIEWS: Record<string, TableView> = {
  graphics: { Browser: GraphicsBrowser, Detail: GraphicDetail, Toolbar: GraphicsToolbar, tiles: true, importer: graphicImporter },
  tilesets: { Browser: TilesetsBrowser, Detail: TilesetDetail, Toolbar: TilesetsToolbar, tiles: true, importer: tilesetImporter },
  characters: { Browser: CharactersBrowser, Detail: CharacterDetail, Toolbar: CharactersToolbar, tiles: true },
  maps: { Browser: MapsBrowser, Detail: MapDetail },
  audio: { Browser: AudioBrowser, Detail: AudioDetail, Toolbar: AudioToolbar, importer: audioImporter },
  dialogues: { Browser: DialoguesBrowser, Detail: DialogueDetail, Toolbar: DialoguesToolbar },
  speakers: { Browser: SpeakersBrowser, Detail: SpeakerDetail, Toolbar: SpeakersToolbar },
  translations: { Browser: () => null, Detail: () => null, full: TranslationsPage },
  shaders: { Browser: () => null, Detail: () => null, full: ShadersPage },
  flags: { Browser: () => null, Detail: () => null, full: FlagsTable },
}

function counterFor(table: DatabaseTable, data: DatabaseData, records: Record<string, readonly unknown[]>, sounds: number, texts: TextProject): { label: string; tone?: 'warn' } | null {
  const { characters, graphics } = data.sprites
  if (table.plugin) return { label: String(records[table.id]?.length ?? 0) }
  switch (table.id) {
    case 'graphics': return { label: String(graphics.length) }
    case 'tilesets': return { label: String(data.tilesets.length) }
    case 'audio': return { label: String(sounds) }
    case 'dialogues': return { label: String(texts.dialogues.length) }
    case 'speakers': return { label: String(texts.speakers.length) }
    case 'maps': return { label: String(data.maps.length) }
    case 'characters': {
      const counts = Object.values(characterCounts(characters, graphics))
      const errors = counts.reduce((n, c) => n + c.errors, 0)
      const warnings = counts.reduce((n, c) => n + c.warnings, 0)
      return errors > 0 ? { label: `${errors} ✕`, tone: 'warn' } : warnings > 0 ? { label: `${warnings} !` } : { label: String(counts.length) }
    }
    default: return null
  }
}

/**
 * The parts of the page draw themselves again only when something of their own changed: opening a folder does not redraw the
 * picked record's editor, and picking a record highlights its row before its editor is drawn (`shown` in DatabasePage).
 */
const BrowserPane = memo(function BrowserPane({ Browser, ...props }: TableProps & { Browser: TableView['Browser'] }) {
  return <Browser {...props} />
})
const DetailPane = memo(function DetailPane({ Detail, ...props }: { Detail: TableView['Detail']; data: DatabaseData; id: string; tab?: string; onSelect: (id: string) => void }) {
  return <Detail {...props} />
})

export function DatabasePage() {
  const data = useDatabaseData()
  // What was picked, and what the page shows: the second follows in a render of its own, so a click highlights at once.
  const picked = useViewSearch<DatabaseSearch>('/database')
  const search = useDeferredValue(picked)
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [mode, setMode] = useViewMode(search.table ?? 'graphics')
  const plugins = usePluginProject()
  const tables = useMemo(() => databaseTables(enabledManifests(plugins.project, plugins.resourceManifests)), [plugins.project, plugins.resourceManifests])
  const table = getTable(search.table, tables) ?? getTable('graphics', tables)!
  const pickedTable = getTable(picked.table, tables) ?? getTable('graphics', tables)!
  const view = viewFor(table)
  const go = useCallback((next: DatabaseSearch) => void navigate({ to: '/database', search: next as never }), [navigate])
  const select = useCallback((id: string) => go({ table: table.id, id }), [go, table.id])
  const pickTable = useCallback((id: string) => { setQuery(''); go({ table: id }) }, [go])

  // ── Importing: the folder last clicked is where imports and dropped files go ─────────────────────
  const audio = useAudioProject()
  // The sounds are a store of their own: the importer follows it too.
  const importer = useMemo(() => view.importer?.(data), [view, data, audio]) // eslint-disable-line react-hooks/exhaustive-deps
  const files = importer?.noun === 'sound' ? 'sounds' : 'images'
  const [folders, setFolders] = useState<Record<string, string>>({})
  // A folder that was renamed or deleted since is no longer "the one clicked last".
  const clicked = folders[table.id] ?? ''
  const folder = importer?.folders.includes(clicked) ? clicked : ''
  const [pending, setPending] = useState<{ tableId: string; candidates: Candidate[]; folder: string } | null>(null)
  const [note, setNote] = useState<{ tableId: string; ok: boolean; text: string } | null>(null)

  const library = useMemo<LibraryControls | undefined>(() => {
    if (!importer) return undefined
    const open = (candidates: Candidate[], into: string) => { setNote(null); setPending({ tableId: table.id, candidates, folder: into }) }
    return {
      folder,
      setFolder: (f) => setFolders((cur) => ({ ...cur, [table.id]: f })),
      note: note?.tableId === table.id ? note : null,
      pick: async () => {
        const r = await pickCandidates(files)
        if (r.ok) {
          const kept = acceptable(r.candidates, importer.accepts)
          if (kept.candidates.length > 0) open(kept.candidates, folder)
          if (kept.left > 0) setNote({ tableId: table.id, ok: kept.candidates.length > 0, text: `${kept.left} GIF animation${kept.left === 1 ? '' : 's'} left out: they can only be imported into Graphics.` })
        } else if (!r.canceled) setNote({ tableId: table.id, ok: false, text: r.error })
      },
      pickFolder: async () => {
        const r = await pickFolderCandidates(files)
        if (r.ok) {
          const kept = acceptable(r.candidates, importer.accepts)
          if (kept.candidates.length > 0) open(kept.candidates, folder)
          const left = [r.skipped + kept.left > 0 ? `${r.skipped + kept.left} file${r.skipped + kept.left === 1 ? '' : 's'} that ${files === 'sounds' ? 'are not sounds' : importer.accepts.includes('gif') ? 'are not PNG or GIF images' : 'are not PNGs'} were left out` : '', r.truncated ? 'the folder is too big to import in one go, so only the first part is listed' : ''].filter(Boolean)
          if (left.length > 0) setNote({ tableId: table.id, ok: true, text: `${left.join('; ')}.` })
        } else if (!r.canceled) setNote({ tableId: table.id, ok: false, text: r.error })
      },
      dropFiles: async (dropped, into) => {
        const r = await dropCandidates(await dropped, { accept: importer.accepts })
        if (!r.ok) return r.error ? setNote({ tableId: table.id, ok: false, text: r.error }) : undefined
        setFolders((cur) => ({ ...cur, [table.id]: into }))
        open(r.candidates, into)
      },
      pasteFiles: async (files, into) => {
        const r = await dropCandidates(looseFiles(files), { pasted: true })
        if (!r.ok) return r.error ? setNote({ tableId: table.id, ok: false, text: r.error }) : undefined
        open(r.candidates, into)
      },
    }
  }, [importer, files, folder, note, table.id])

  // Ctrl/Cmd+V with a picture on the clipboard imports it into the folder last clicked (text pastes are left alone).
  const pasteRef = useRef<{ library?: LibraryControls; busy: boolean }>({ busy: false })
  pasteRef.current = { library: files === 'sounds' ? undefined : library, busy: pending !== null }
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const { library: lib, busy } = pasteRef.current
      const target = e.target as HTMLElement | null
      const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      if (!lib || busy || typing || e.defaultPrevented || document.querySelector('[role="dialog"]') || !clipboardHasFiles(e.clipboardData)) return
      e.preventDefault()
      // The clipboard can only be read during the event, so take the files now and convert them after.
      const data = e.clipboardData
      void pastedPngs(data).then((files) => {
        if (files.length > 0) lib.pasteFiles(files, lib.folder)
      })
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const imported = (result: ImportResult, into: string) => {
    const what = importer?.noun ?? 'file'
    const n = result.imported.length
    const failed = result.failed.length
    setNote({ tableId: table.id, ok: failed === 0, text: `Imported ${n} ${n === 1 ? what : `${what}s`}${into ? ` into ${into}` : ''}${failed ? `; ${failed} failed` : ''}.` })
    setFolders((cur) => ({ ...cur, [table.id]: into }))
    const last = result.imported[result.imported.length - 1]
    if (last) go({ table: table.id, id: last })
  }

  return (
    <div className="flex h-full min-h-0 w-full bg-sidebar" data-testid="database-page">
      <TableNav tables={tables} data={data} records={plugins.records} sounds={audio.sounds.length} picked={pickedTable.id} onPick={pickTable} />

      <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={table.label}>
        <header className="flex h-toolbar shrink-0 items-center gap-2 border-b border-sidebar-border px-4">
          <h2 className="text-ed-title">{table.label}</h2>
          {table.access === 'readonly' && <Badge title={table.info}><Lock className="mr-1 inline h-3 w-3" />Read-only</Badge>}
          <InfoTip>{table.info}</InfoTip>
        </header>
        {view.full ? (
          <div className="min-h-0 flex-1"><view.full data={data} /></div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <div className="flex w-72 shrink-0 flex-col border-r border-sidebar-border" data-testid="list-pane">
              <div className="shrink-0 border-b border-sidebar-border p-2">
                <SearchField label="Search" placeholder={`Search ${table.label.toLowerCase()}…`} value={query} onChange={setQuery} />
              </div>
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
                {view.Toolbar && <view.Toolbar data={data} onSelect={select} library={library} />}
                {view.tiles && (
                  <div className="flex items-center justify-between px-2 pt-2">
                    <span className="ed-hint">Show as</span>
                    <ViewToggle mode={mode} onChange={setMode} />
                  </div>
                )}
                <div className="p-2"><BrowserPane Browser={view.Browser} data={data} query={query} selected={(pickedTable === table ? picked.id : search.id) ?? ''} mode={view.tiles ? mode : 'list'} onSelect={select} library={library} /></div>
              </div>
            </div>
            <div className="min-h-0 min-w-0 flex-1"><DetailPane Detail={view.Detail} data={data} id={search.id ?? ''} tab={search.tab} onSelect={select} /></div>
          </div>
        )}
      </section>
      {pending && pending.tableId === table.id && importer && (
        <ImportDialog candidates={pending.candidates} importer={importer} folder={pending.folder} onClose={() => setPending(null)} onImported={imported} />
      )}
    </div>
  )
}

/** The list of tables on the left, with how many records each holds. */
const TableNav = memo(function TableNav({ tables, data, records, sounds, picked, onPick }: { tables: DatabaseTable[]; data: DatabaseData; records: Record<string, readonly unknown[]>; sounds: number; picked: string; onPick: (id: string) => void }) {
  const groups = useMemo(() => {
    const map = new Map<TableGroup, DatabaseTable[]>()
    for (const t of tables) if (t.status !== 'planned') map.set(t.group, [...(map.get(t.group) ?? []), t])
    return [...map.entries()]
  }, [tables])
  const planned = tables.filter((t) => t.status === 'planned')
  // Counting checks every sprite for problems: only when the data changed, not on every pick.
  const texts = useTexts()
  const counters = useMemo(() => new Map(tables.map((t) => [t.id, counterFor(t, data, records, sounds, texts)])), [tables, data, records, sounds, texts])

  const row = (t: DatabaseTable) => {
    const Icon = ICONS[t.icon] ?? (t.plugin ? Puzzle : Image)
    const counter = counters.get(t.id)
    const isPlanned = t.status === 'planned'
    return (
      <li key={t.id}>
        <button
          type="button"
          disabled={isPlanned}
          title={isPlanned ? t.info : undefined}
          data-selected={t.id === picked ? 'true' : undefined}
          className="ed-row flex w-full items-center gap-2.5 text-left disabled:opacity-50"
          onClick={() => onPick(t.id)}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span className="flex-1 truncate">{t.label}</span>
          {t.access === 'readonly' && !isPlanned && <Lock className="h-3 w-3 shrink-0 text-muted-foreground/70" aria-label="Read-only" />}
          {counter && (counter.tone ? <Badge tone={counter.tone}>{counter.label}</Badge> : <span className="ed-mono min-w-[1.5ch] text-right text-ed-label text-muted-foreground">{counter.label}</span>)}
        </button>
      </li>
    )
  }

  return (
    <nav aria-label="Database tables" className="flex w-56 shrink-0 flex-col gap-4 overflow-y-auto overscroll-contain border-r border-sidebar-border px-2 py-3">
      <h1 className="px-2 text-ed-title">Database</h1>
      {data.sprites.error && <p role="alert" className="px-2 text-destructive">{data.sprites.error}</p>}
      {groups.map(([group, list]) => (
        <div key={group}>
          <div className="mb-1 px-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/80">{GROUP_LABELS[group]}</div>
          <ul className="flex flex-col gap-0.5">{list.map(row)}</ul>
        </div>
      ))}
      {planned.length > 0 && (
        <div className="mt-auto">
          <div className="mb-1 px-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/80">Planned</div>
          <ul className="flex flex-col gap-0.5">{planned.map(row)}</ul>
        </div>
      )}
    </nav>
  )
})

// kept for the tests that render single tables
export { unusedGraphics }
