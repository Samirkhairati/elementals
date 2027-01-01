// The project's scenes (project/scenes/**.json, shared/scenes.ts), replacing the prefab library: one store for the whole editor,
// loaded on first use. The list is the scene files, then the legacy project/prefabs.json entries as scenes `prefabs/<id>`
// (read only from that file: saving one writes project/scenes/prefabs/<id>.json and drops it from prefabs.json), then the
// built-in prefabs when the project has no prefabs.json. Nothing is written until the author saves. The resolver instances
// expand through is `resolveScene`; a change of the library re-expands every instance (the `version` changes and the
// scene-library-changed window event fires).

import { useSyncExternalStore } from 'react'
import { builtInPrefabs, cleanPrefabsFile, type NodePrefab } from '../../../shared/prefabs'
import { cleanSceneFile, isValidSceneId, legacyPrefabSceneId, mergeScenes, sceneEntryOf, type SceneEntry, type SceneFile } from '../../../shared/scenes'
import { runIpc, type OpResult } from '@/lib/opResult'
import { reloadOnRestore } from '@/lib/projectHistory'
import { createSaveQueue, DEFAULT_SAVE_DELAY_MS } from '@/lib/saveQueue'
import { setSceneResolver } from '@/lib/sceneIndex'

export interface SceneLibrary {
  loaded: boolean
  /** Every scene, in the order the menus list them (files, legacy, built-in). */
  entries: SceneEntry[]
  /** The same as prefabs for the menus (an entry is a prefab-shaped record whose id is the scene id). */
  prefabs: SceneEntry[]
  /** Bumps on every change. */
  version: number
  error: string | null
}

/** Window event fired after the library changed (scenes saved, deleted, loaded): open maps re-expand their instances. */
export const SCENE_LIBRARY_EVENT = 'scene-library-changed'

let fileEntries: SceneEntry[] = []
/** The legacy prefabs.json list; null = the project has none (the built-in ones are shown, in `builtIn`). */
let legacy: NodePrefab[] | null = null
const builtIn: NodePrefab[] = builtInPrefabs()
let state: SceneLibrary = compute(false, 0, null)
const listeners = new Set<() => void>()
let loading: Promise<void> | null = null
const queue = createSaveQueue({ delayMs: DEFAULT_SAVE_DELAY_MS })

function compute(loaded: boolean, version: number, error: string | null): SceneLibrary {
  const entries = mergeScenes(fileEntries, legacy ?? builtIn)
  // Built-ins are shown as `builtin` until the project has its own prefabs.json.
  const shown = legacy === null ? entries.map((e) => (e.source === 'legacy' ? { ...e, source: 'builtin' as const } : e)) : entries
  return { loaded, entries: shown, prefabs: shown, version, error }
}

const resolvers = new WeakMap<SceneLibrary, (id: string) => SceneFile | undefined>()

/** Finds a scene by id; the same `SceneFile` object comes back while the scene is unchanged. */
export function resolveScene(id: string): SceneFile | undefined {
  let byId = resolvers.get(state)
  if (!byId) {
    const map = new Map(state.entries.map((e) => [e.id, e.file] as const))
    byId = (key) => map.get(key)
    resolvers.set(state, byId)
  }
  return byId(id)
}
setSceneResolver(resolveScene)

function publish(next: Partial<Pick<SceneLibrary, 'loaded' | 'error'>> = {}): void {
  state = compute(next.loaded ?? state.loaded, state.version + 1, next.error === undefined ? state.error : next.error)
  for (const l of listeners) l()
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SCENE_LIBRARY_EVENT, { detail: { version: state.version } }))
}

export const getSceneLibrary = (): SceneLibrary => state

export function subscribeSceneLibrary(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Loads (once) the scene files and the legacy prefabs file. */
export function loadSceneLibrary(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined
    if (!api?.listScenes || !api.getPrefabs) {
      publish({ loaded: true })
      return
    }
    const scenes = await runIpc(() => api.listScenes(), (res) => ({ scenes: res.scenes }))
    const prefabs = await runIpc(() => api.getPrefabs(), (res) => ({ prefabs: res.prefabs }))
    const next: SceneEntry[] = []
    if (scenes.ok) {
      for (const { id, scene } of scenes.scenes ?? []) {
        const file = cleanSceneFile(scene)
        if (file && isValidSceneId(id)) next.push(sceneEntryOf(id, file))
      }
    }
    fileEntries = next
    legacy = prefabs.ok && prefabs.prefabs !== null ? cleanPrefabsFile(prefabs.prefabs).prefabs : null
    publish({ loaded: true, error: !scenes.ok ? scenes.error : !prefabs.ok ? prefabs.error : null })
  })()
  return loading
}

/** The library, loading it on first use. */
export function useSceneLibrary(): SceneLibrary {
  const lib = useSyncExternalStore(subscribeSceneLibrary, getSceneLibrary)
  if (!lib.loaded) void loadSceneLibrary()
  return lib
}

/** The entry of a scene id. */
export const sceneEntry = (id: string): SceneEntry | undefined => state.entries.find((e) => e.id === id)

// ── changing it ──────────────────────────────────────────────────────────────────────────────────

function writeLegacy(): void {
  queue.schedule('prefabs', async () => {
    const r = await runIpc(() => window.electronAPI?.savePrefabs({ prefabs: legacy ?? [] }), () => ({}))
    if (!r.ok) publish({ error: r.error })
  })
}

/** Changes the legacy prefab list (the first change writes the built-in ones out with it). */
export function updateLegacyPrefabs(change: (list: NodePrefab[]) => NodePrefab[]): void {
  legacy = change(legacy ?? builtIn)
  publish()
  writeLegacy()
}

/**
 * Adds a scene, or replaces the one with its id, and writes it shortly after. A legacy prefab of that id leaves prefabs.json.
 * `quiet`: the autosave of an open scene, whose undo steps the Map Editor keeps.
 */
export function saveSceneFile(id: string, file: SceneFile, done?: (r: OpResult) => void, quiet = false): void {
  if (!isValidSceneId(id)) return
  const entry = sceneEntryOf(id, file)
  fileEntries = fileEntries.some((e) => e.id === id) ? fileEntries.map((e) => (e.id === id ? entry : e)) : [...fileEntries, entry]
  const legacyId = id.startsWith('prefabs/') ? id.slice('prefabs/'.length) : null
  const dropLegacy = legacyId !== null && (legacy ?? builtIn).some((p) => p.id === legacyId)
  if (dropLegacy) legacy = (legacy ?? builtIn).filter((p) => p.id !== legacyId)
  publish()
  queue.schedule(`scene:${id}`, async () => {
    const r = await runIpc(() => window.electronAPI?.saveScene(id, file, quiet), () => ({}))
    if (!r.ok) publish({ error: r.error })
    done?.(r)
  })
  if (dropLegacy) writeLegacy()
}

/** `saveSceneFile`, written now: says whether the file could be written. */
export async function writeSceneFile(id: string, file: SceneFile): Promise<OpResult> {
  let result: OpResult = { ok: false, error: 'not saved' }
  saveSceneFile(id, file, (r) => {
    result = r
  })
  await flushSceneLibrary()
  return result
}

/** The display name of a scene (the name of its root; the id, its path, stays). */
export function renameSceneEntry(id: string, name: string): void {
  const e = sceneEntry(id)
  if (!e) return
  if (e.source === 'file' || id.startsWith('prefabs/') === false) saveSceneFile(id, { ...e.file, root: { ...e.file.root, name } })
  else updateLegacyPrefabs((list) => list.map((p) => (legacyPrefabSceneId(p.id) === id ? { ...p, name, node: { ...p.node, name } } : p)))
}

export function deleteSceneEntry(id: string): void {
  const e = sceneEntry(id)
  if (!e) return
  if (e.source === 'file') {
    fileEntries = fileEntries.filter((x) => x.id !== id)
    publish()
    queue.schedule(`scene:${id}`, async () => {
      const r = await runIpc(() => window.electronAPI?.deleteScene(id), () => ({}))
      if (!r.ok) publish({ error: r.error })
    })
  } else updateLegacyPrefabs((list) => list.filter((p) => legacyPrefabSceneId(p.id) !== id))
}

/** Sets the folder a legacy or built-in entry is listed in (a scene file's folder is its path). */
export function setLegacyFolder(id: string, folder: string | undefined): void {
  updateLegacyPrefabs((list) =>
    list.map((p) => {
      if (legacyPrefabSceneId(p.id) !== id) return p
      const { folder: _old, ...rest } = p
      return folder ? { ...rest, folder } : rest
    })
  )
}

reloadOnRestore(['scenes', 'prefabs.json'], () => (state.loaded ? loadSceneLibrary(true) : undefined))

export function flushSceneLibrary(): Promise<void> {
  return queue.flushAll()
}
