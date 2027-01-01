// The project's sounds (docs/audio.md): the files of project/audio with their folders, and project/audio.json (each sound's
// settings and the footsteps). One store for the whole editor, loaded on first use: the Database's Audio page changes it, and
// every sound picker, the canvas and the checks read it. Saving also refreshes the game's copies (the asset sync).

import { useSyncExternalStore } from 'react'
import { byFormat, cleanAudioFile, cleanSoundDef, renameSound, soundDefPatch, type AudioFile, type FootstepDef, type SoundDef } from '../../../shared/audio'
import type { AudioFileInfo } from '@/types/electron'
import { opError, runIpc, type OpResult } from '@/lib/opResult'
import { reloadOnRestore } from '@/lib/projectHistory'
import { createSaveQueue, DEFAULT_SAVE_DELAY_MS } from '@/lib/saveQueue'

export interface SoundInfo {
  id: string
  /** One per format, the one that is played first. */
  files: AudioFileInfo[]
}

export interface AudioProject {
  loaded: boolean
  sounds: SoundInfo[]
  folders: string[]
  file: AudioFile
  error: string | null
}

const EMPTY: AudioProject = { loaded: false, sounds: [], folders: [], file: cleanAudioFile(null), error: null }
let state = EMPTY
const listeners = new Set<() => void>()
let loading: Promise<void> | null = null
const queue = createSaveQueue({ delayMs: DEFAULT_SAVE_DELAY_MS })

function set(next: Partial<AudioProject>): void {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

export const getAudioProject = (): AudioProject => state

export function subscribeAudioProject(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The files grouped into sounds, by id. */
export function soundsOfFiles(files: readonly AudioFileInfo[]): SoundInfo[] {
  const byId = new Map<string, AudioFileInfo[]>()
  for (const f of files) byId.set(f.id, [...(byId.get(f.id) ?? []), f])
  return [...byId].map(([id, list]) => ({ id, files: list.sort((a, b) => byFormat(`x.${a.ext}`, `x.${b.ext}`)) })).sort((a, b) => (a.id < b.id ? -1 : 1))
}

/** Reads the library again (once, unless forced). What waits to be saved is written first, so a read never undoes an edit. */
export function loadAudioProject(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined
    if (!api?.getAudio) return set({ loaded: true })
    await queue.flushAll()
    const r = await runIpc(() => api.getAudio(), (res) => ({ files: res.files ?? [], folders: res.folders ?? [], settings: res.settings ?? null }))
    // An edit made while it was read is newer than what was read.
    if (r.ok) set({ loaded: true, sounds: soundsOfFiles(r.files), folders: r.folders, ...(queue.hasPending() ? {} : { file: cleanAudioFile(r.settings) }), error: null })
    else set({ loaded: true, error: r.error })
  })()
  return loading
}

reloadOnRestore(['audio', 'audio.json'], () => (state.loaded ? loadAudioProject(true) : undefined))

/** The sounds, loading them on first use. */
export function useAudioProject(): AudioProject {
  const s = useSyncExternalStore(subscribeAudioProject, getAudioProject)
  if (!s.loaded) void loadAudioProject()
  return s
}

/** What a sound is: its settings over the defaults of its folder. */
export const soundDefIn = (project: Pick<AudioProject, 'file'>, id: string): SoundDef => cleanSoundDef(id, project.file.sounds[id])

/** The ids of every sound, or undefined while they are not known (nothing is flagged as missing then). */
export const knownSoundIds = (project: AudioProject): string[] | undefined => (project.loaded && !project.error ? idsOf(project.sounds) : undefined)
const idCache = new WeakMap<readonly SoundInfo[], string[]>()
function idsOf(sounds: readonly SoundInfo[]): string[] {
  const hit = idCache.get(sounds)
  if (hit) return hit
  const ids = sounds.map((s) => s.id)
  idCache.set(sounds, ids)
  return ids
}

async function save(): Promise<OpResult> {
  const r = await runIpc(() => window.electronAPI?.saveAudioSettings(state.file), () => ({}))
  set({ error: r.ok ? null : r.error })
  return r
}

function setFile(file: AudioFile): void {
  set({ file })
  queue.schedule('audio', save)
}

/** Changes a sound's settings; what equals the defaults of its folder is not stored. */
export function setSoundDef(id: string, patch: Partial<SoundDef>): void {
  const def = soundDefPatch(id, cleanSoundDef(id, { ...soundDefIn(state, id), ...patch }))
  const { [id]: _old, ...others } = state.file.sounds
  void _old
  setFile(cleanAudioFile({ ...state.file, sounds: Object.keys(def).length > 0 ? { ...others, [id]: def } : others }))
}

export const setFootsteps = (footsteps: FootstepDef): void => setFile({ ...state.file, footsteps })

export const flushAudioProject = (): Promise<void> => queue.flushAll()

/** After sounds moved on disk: their settings and the footsteps follow (`to` null = deleted), written at once. */
export async function followSounds(changes: readonly { from: string; to: string | null }[]): Promise<OpResult> {
  const file = changes.reduce((f, c) => renameSound(f, c.from, c.to), state.file)
  if (JSON.stringify(file) === JSON.stringify(state.file)) return { ok: true }
  set({ file })
  return save()
}

type Api = NonNullable<typeof window.electronAPI>
/** One change of the library on disk; the list is read again by the caller (`loadAudioProject(true)`) once all are done. */
export async function audioOp(call: (api: Api) => Promise<{ success: boolean; error?: string }>): Promise<OpResult> {
  const api = window.electronAPI
  if (!api) return opError('The editor API is not available')
  return runIpc(() => call(api) as Promise<{ success: true } | { success: false; error: string }>, () => ({}))
}

/** Tests: back to an unloaded store, or to one that holds `next`. */
export function resetAudioProject(next?: Partial<AudioProject>): void {
  loading = next?.loaded ? Promise.resolve() : null
  state = { ...EMPTY, ...next }
  for (const l of listeners) l()
}
