// What the player reads (docs/dialogues.md): the dialogues (project/dialogues/<id>.json), the speakers (project/speakers.json)
// and the translations (project/translations/<language>.json), one store for the whole editor, loaded on first use. A change
// shows at once and is saved shortly after; saving refreshes the game's copies (the asset sync).

import { useSyncExternalStore } from 'react'
import { normalizeDialogue, normalizeDialogues, normalizeSpeakers, setLoadedDialogues, textIdFor, type Dialogue, type Speaker } from '../../../shared/text/dialogues'
import { carryTranslation, normalizeTranslations, translationsFile, withTranslation, type Translations } from '../../../shared/text/languages'
import { runIpc, type OpResult } from '@/lib/opResult'
import { reloadOnRestore } from '@/lib/projectHistory'
import { createSaveQueue } from '@/lib/saveQueue'

export interface TextProject {
  loaded: boolean
  /** Sorted by id. */
  dialogues: readonly Dialogue[]
  speakers: readonly Speaker[]
  /** By language. */
  translations: Readonly<Record<string, Translations>>
  error: string | null
  /** Files that could not be read (they are left alone). */
  warnings: readonly { file: string; error: string }[]
}

const EMPTY: TextProject = { loaded: false, dialogues: [], speakers: [], translations: {}, error: null, warnings: [] }
let state = EMPTY
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()
/** Longer than the other stores': texts are saved while they are typed. */
const queue = createSaveQueue({ delayMs: 800 })

function set(next: Partial<TextProject>): void {
  state = { ...state, ...next }
  if (next.dialogues) setLoadedDialogues(next.dialogues)
  for (const l of listeners) l()
}

export const getTextProject = (): TextProject => state

export function subscribeTexts(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Loads the texts of the project (once, unless forced). What waits to be saved is written first, so a read never undoes an edit. */
export function loadTexts(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined
    if (!api?.getTexts) return set({ loaded: true })
    await queue.flushAll()
    const r = await runIpc(() => api.getTexts(), (res) => res)
    if (!r.ok) return set({ loaded: true, error: r.error })
    set({
      loaded: true,
      dialogues: normalizeDialogues(r.dialogues),
      speakers: normalizeSpeakers(r.speakers),
      translations: Object.fromEntries(Object.entries(r.translations ?? {}).map(([language, raw]) => [language, normalizeTranslations(raw)])),
      error: null,
      warnings: r.warnings ?? [],
    })
  })()
  return loading
}
if (typeof window !== 'undefined') window.addEventListener?.('beforeunload', () => void queue.flushAll())
reloadOnRestore(['dialogues', 'translations', 'speakers.json'], () => (state.loaded ? loadTexts(true) : undefined))

/** The texts, loading them on first use. */
export function useTexts(): TextProject {
  const s = useSyncExternalStore(subscribeTexts, getTextProject)
  if (!s.loaded) void loadTexts()
  return s
}

const save = (key: string, call: () => Promise<{ success: boolean; error?: string }> | undefined): void =>
  queue.schedule(key, async () => {
    const r = await runIpc(call as () => Promise<{ success: true }>, () => ({}))
    set({ error: r.ok ? null : r.error })
  })

export const flushTexts = (): Promise<void> => queue.flushAll()

// ── dialogues ───────────────────────────────────────────────────────────────────────────────────

const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : 1)

function putDialogue(d: Dialogue): void {
  set({ dialogues: [...state.dialogues.filter((x) => x.id !== d.id), d].sort(byId) })
  save(`dialogue:${d.id}`, () => {
    const now = state.dialogues.find((x) => x.id === d.id)
    return now && window.electronAPI?.saveDialogue(now)
  })
}

/** A name typed with its folder (`town/Old man`) taken apart. */
export function folderAndName(typed: string): { folder: string; name: string } {
  const parts = typed.split('/').map((p) => p.trim()).filter(Boolean)
  return { folder: parts.slice(0, -1).join('/'), name: parts[parts.length - 1] ?? '' }
}

/** Adds a dialogue (one empty line unless `init` has lines) and returns its id. */
export function addDialogue(typed: string, init: Partial<Pick<Dialogue, 'folder' | 'lines' | 'choices' | 'play' | 'cancel'>> = {}): string {
  const { folder, name } = folderAndName(typed)
  const id = textIdFor(name, state.dialogues.map((d) => d.id))
  putDialogue(normalizeDialogue({ play: 'all', lines: [{ id: 'l1', speaker: '', text: '' }], choices: [], ...init, id, name: name || id, folder: folder || init.folder }) as Dialogue)
  return id
}

/** Changes a dialogue; `change` gets it as it is now. */
export function editDialogue(id: string, change: (d: Dialogue) => Dialogue): void {
  const d = state.dialogues.find((x) => x.id === id)
  const next = d && change(d)
  if (next && next !== d) putDialogue({ ...next, id })
}

export async function removeDialogue(id: string): Promise<OpResult> {
  await queue.flush(`dialogue:${id}`)
  set({ dialogues: state.dialogues.filter((d) => d.id !== id) })
  const r = await runIpc(() => window.electronAPI?.deleteDialogue(id), () => ({}))
  if (!r.ok) set({ error: r.error })
  return r
}

// ── speakers ────────────────────────────────────────────────────────────────────────────────────

function putSpeakers(speakers: readonly Speaker[]): void {
  set({ speakers })
  save('speakers', () => window.electronAPI?.saveSpeakers({ version: 1, speakers: state.speakers }))
}

/** Adds a speaker and returns its id. */
export function addSpeaker(typed: string): string {
  const { folder, name } = folderAndName(typed)
  const id = textIdFor(name, state.speakers.map((s) => s.id), 'speaker')
  putSpeakers([...state.speakers, { id, name: name || id, ...(folder ? { folder } : {}) }])
  return id
}

export function editSpeaker(id: string, patch: Partial<Omit<Speaker, 'id'>>): void {
  putSpeakers(normalizeSpeakers({ speakers: state.speakers.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
}

/** Graphics got other ids: the speakers whose portraits they are follow. */
export function movePortraits(changes: readonly { from: string; to: string }[]): void {
  const to = new Map(changes.map((c) => [c.from, c.to]))
  if (state.speakers.some((s) => s.portrait && to.has(s.portrait))) putSpeakers(state.speakers.map((s) => (s.portrait && to.has(s.portrait) ? { ...s, portrait: to.get(s.portrait) } : s)))
}

export function removeSpeaker(id: string): void {
  putSpeakers(state.speakers.filter((s) => s.id !== id))
}

// ── translations ────────────────────────────────────────────────────────────────────────────────

export function setTranslations(language: string, next: Translations): void {
  if (next === state.translations[language]) return
  set({ translations: { ...state.translations, [language]: next } })
  save(`translations:${language}`, () => window.electronAPI?.saveTranslations(language, translationsFile(state.translations[language] ?? {})))
}

/** Sets the translation of a text ('' takes it out). */
export function translateText(language: string, entry: { key: string; source: string }, text: string): void {
  const now = state.translations[language] ?? {}
  if ((now[entry.key]?.text ?? '') === text && text === '') return
  setTranslations(language, withTranslation(now, entry, text))
}

/** A text written in place became another (its key changed): its translations go along, to be checked. */
export function carryTranslations(before: string, after: string): void {
  for (const [language, t] of Object.entries(state.translations)) setTranslations(language, carryTranslation(t, before, after))
}

/** Tests: back to an empty, unloaded store. */
export function resetTexts(next?: Partial<TextProject>): void {
  loading = next?.loaded ? Promise.resolve() : null
  state = EMPTY
  set({ ...next })
  if (!next?.dialogues) setLoadedDialogues([])
}
