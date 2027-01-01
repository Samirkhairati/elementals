// The project's plugins (docs/plugins.md): which installed plugins it uses, their settings (`project/plugins.json`) and
// the records of their collections (`project/plugins/<pluginId>/<collectionId>.json`). One store for the whole editor,
// loaded on first use and saved through IPC shortly after a change (each save also refreshes the game's
// data/plugins.json). Pure logic is in shared/plugins/registry.ts; this only holds the state.

import { useSyncExternalStore } from 'react'
import {
  INSTALLED_PLUGINS,
  collectionKey,
  findCollection,
  normalizePluginProject,
  normalizeRecords,
  pluginOfName,
  withPluginEnabled,
  withPluginSetting,
  type PluginManifest,
  type PluginProject,
  type PluginRecord,
  type PluginSettingValue,
} from '../../../shared/plugins'
import type { ResourceDef } from '../../../shared/script'
import { resourceManifests } from '@/scripts/resourceTables'
import { runIpc } from '@/lib/opResult'
import { reloadOnRestore } from '@/lib/projectHistory'
import { createSaveQueue, DEFAULT_SAVE_DELAY_MS } from '@/lib/saveQueue'

export interface PluginProjectState {
  loaded: boolean
  /** The project has its own plugins.json (false: the plugins that are on by default). */
  stored: boolean
  project: PluginProject
  /** Cleaned records by `<pluginId>.<collectionId>` (every collection of every installed plugin, empty when there is no file). */
  records: Record<string, PluginRecord[]>
  /** The resource tables the project's scripts declare, as made-up plugins (scripts/resourceTables.ts); their records are in `records` too. */
  resourceManifests: readonly PluginManifest[]
  error: string | null
  /** Why the game's copy was not refreshed after the last save (project copy, packaged editor), or null. */
  syncNote: string | null
}

const manifests: readonly PluginManifest[] = INSTALLED_PLUGINS

function emptyRecords(extra: readonly PluginManifest[] = []): Record<string, PluginRecord[]> {
  const out: Record<string, PluginRecord[]> = {}
  for (const m of [...manifests, ...extra]) for (const c of m.collections ?? []) out[collectionKey(m.id, c.id)] = []
  return out
}

let state: PluginProjectState = { loaded: false, stored: false, project: normalizePluginProject(null, manifests), records: emptyRecords(), resourceManifests: [], error: null, syncNote: null }
const listeners = new Set<() => void>()
let loading: Promise<void> | null = null
const queue = createSaveQueue({ delayMs: DEFAULT_SAVE_DELAY_MS })

function set(next: Partial<PluginProjectState>): void {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

/** The collection a key names: of an installed plugin, or a resource table of a script. */
export function findAnyCollection(key: string): ReturnType<typeof findCollection> {
  return findCollection(manifests, key) ?? findCollection(state.resourceManifests, key)
}

export const getPluginProjectState = (): PluginProjectState => state

export function subscribePluginProject(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Loads (once, or again with `force`) plugins.json and every collection file. */
export function loadPluginProject(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined
    if (!api?.getPluginProject || !api.getPluginCollections) {
      set({ loaded: true })
      return
    }
    const [p, c] = await Promise.all([
      runIpc(() => api.getPluginProject(), (r) => ({ raw: r.project })),
      runIpc(() => api.getPluginCollections(), (r) => ({ collections: r.collections })),
    ])
    const raw = p.ok ? (p.raw ?? null) : null
    const records = emptyRecords(state.resourceManifests)
    if (c.ok) {
      for (const [key, file] of Object.entries(c.collections ?? {})) {
        const found = findCollection(manifests, key)
        if (found) records[key] = normalizeRecords(found.collection, file)
      }
    }
    // The resource tables of scripts keep their records in project/resources.
    Object.assign(records, await loadResourceRecords(state.resourceManifests))
    set({ loaded: true, stored: raw !== null, project: normalizePluginProject(raw, manifests), records, error: !p.ok ? p.error : !c.ok ? c.error : null })
  })()
  return loading
}

async function loadResourceRecords(extra: readonly PluginManifest[]): Promise<Record<string, PluginRecord[]>> {
  const out: Record<string, PluginRecord[]> = {}
  if (extra.length === 0) return out
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined
  const r = api?.getResources ? await runIpc(() => api.getResources(), (res) => ({ resources: res.resources })) : null
  for (const m of extra) {
    for (const c of m.collections ?? []) {
      const key = collectionKey(m.id, c.id)
      out[key] = normalizeRecords(c, r?.ok ? r.resources[key] : [])
    }
  }
  return out
}

/** The scripts declared these resource tables (after reading them): the Database page lists them with the plugins' tables. */
export async function setResourceTables(defs: readonly ResourceDef[]): Promise<string[]> {
  const { manifests: extra, problems } = resourceManifests(defs, manifests.map((m) => m.id))
  const same = JSON.stringify(extra) === JSON.stringify(state.resourceManifests)
  if (same) return problems
  const fresh = await loadResourceRecords(extra)
  const records = { ...state.records }
  for (const m of state.resourceManifests) for (const c of m.collections ?? []) delete records[collectionKey(m.id, c.id)]
  set({ resourceManifests: extra, records: { ...records, ...fresh } })
  return problems
}

/** The plugin state, loading it on first use. */
export function usePluginProject(): PluginProjectState {
  const s = useSyncExternalStore(subscribePluginProject, getPluginProjectState)
  if (!s.loaded) void loadPluginProject()
  return s
}

/** Manifests of the plugins the project has switched on, in set-up order. */
export function enabledManifests(project: PluginProject = state.project, resources: readonly PluginManifest[] = state.resourceManifests): PluginManifest[] {
  return [...project.enabled.flatMap((id) => manifests.filter((m) => m.id === id)), ...resources]
}

function saveProject(): void {
  set({ stored: true })
  queue.schedule('plugins', async () => {
    const r = await runIpc(() => window.electronAPI?.savePluginProject(state.project), (res) => ({ skipped: res.assets?.skipped ?? null }))
    set(r.ok ? { error: null, syncNote: r.skipped } : { error: r.error })
  })
}

/** Switches a plugin on (with what it needs) or off; off is refused while an enabled plugin needs it (returns their ids). */
export function setPluginEnabled(id: string, on: boolean): string[] {
  const { project, blockedBy } = withPluginEnabled(state.project, manifests, id, on)
  if (blockedBy) return blockedBy
  set({ project })
  saveProject()
  return []
}

export function setPluginSetting(pluginId: string, key: string, value: PluginSettingValue): void {
  const manifest = manifests.find((m) => m.id === pluginId)
  if (!manifest) return
  set({ project: withPluginSetting(state.project, manifest, key, value) })
  saveProject()
}

/** Replaces the records of a collection (cleaned) and saves its file shortly after. */
export function setRecords(key: string, change: (records: PluginRecord[]) => PluginRecord[]): void {
  const found = findAnyCollection(key)
  if (!found) return
  const next = normalizeRecords(found.collection, change(state.records[key] ?? []))
  set({ records: { ...state.records, [key]: next } })
  if (!findCollection(manifests, key)) {
    // A resource table of a script: project/resources/<namespace>.<name>.json.
    queue.schedule(`collection:${key}`, async () => {
      const r = await runIpc(() => window.electronAPI?.saveResource(key, { version: 1, records: state.records[key] ?? [] }), (res) => ({ skipped: res.assets?.skipped ?? null }))
      set(r.ok ? { error: null, syncNote: r.skipped } : { error: r.error })
    })
    return
  }
  queue.schedule(`collection:${key}`, async () => {
    const pluginId = pluginOfName(key) ?? ''
    const r = await runIpc(
      () => window.electronAPI?.savePluginCollection(pluginId, found.collection.id, { version: 1, records: state.records[key] ?? [] }),
      (res) => ({ skipped: res.assets?.skipped ?? null }),
    )
    set(r.ok ? { error: null, syncNote: r.skipped } : { error: r.error })
  })
}

reloadOnRestore(['plugins.json', 'plugins', 'resources'], () => (state.loaded ? loadPluginProject(true) : undefined))

export function flushPluginProject(): Promise<void> {
  return queue.flushAll()
}

/** Tests: back to a project that was never loaded (optionally with a given state). */
export function resetPluginProjectForTests(next: Partial<PluginProjectState> = {}): void {
  loading = null
  state = { loaded: true, stored: false, project: normalizePluginProject(null, manifests), records: emptyRecords(), resourceManifests: [], error: null, syncNote: null, ...next }
  for (const l of listeners) l()
}

/** Id lists of every collection, for `ValidationContext.recordIds`. */
export function recordIdsOf(records: Record<string, PluginRecord[]>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(records).map(([k, list]) => [k, list.map((r) => r.id)]))
}

/** Name lookup for `SummaryContext.recordName`. */
export function recordNameIn(records: Record<string, PluginRecord[]>): (collection: string, id: string) => string | undefined {
  return (collection, id) => records[collection]?.find((r) => r.id === id)?.name
}
