// The project's map groups (docs/maps.md "Map groups and connections"): the groups' names in project/map-groups.json, one
// store for the whole editor, loaded on first use. Which levels are in a group, and where, is each level's own
// `level.group`: `setLevelGroups` writes those through the scene library and tells the Map Editor (lib/externalMapWrites).
// Every change saves the groups file too, which refreshes the game's data/map-groups.json (the asset sync).

import { useSyncExternalStore } from 'react'
import { newMapGroupId, normalizeMapGroups, type MapGroupRef, type MapGroupsFile } from '../../../shared/mapGroups'
import { runIpc } from '@/lib/opResult'
import { reloadOnRestore } from '@/lib/projectHistory'
import { createSaveQueue, DEFAULT_SAVE_DELAY_MS } from '@/lib/saveQueue'
import { flushSceneLibrary, saveSceneFile, sceneEntry } from '@/lib/sceneLibrary'
import { noteLevelGroupWrittenElsewhere } from '@/lib/externalMapWrites'
import { withLevelGroup } from '@/lib/mapGroupLayout'

export interface MapGroupsProject {
  loaded: boolean
  file: MapGroupsFile
  error: string | null
}

let state: MapGroupsProject = { loaded: false, file: normalizeMapGroups(null), error: null }
const listeners = new Set<() => void>()
let loading: Promise<void> | null = null
const queue = createSaveQueue({ delayMs: DEFAULT_SAVE_DELAY_MS })

function set(next: Partial<MapGroupsProject>): void {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

export const getMapGroupsProject = (): MapGroupsProject => state

export function subscribeMapGroups(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Loads (once) project/map-groups.json. */
export function loadMapGroups(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined
    if (!api?.getMapGroups) {
      set({ loaded: true })
      return
    }
    const r = await runIpc(() => api.getMapGroups(), (res) => ({ groups: res.groups }))
    set({ loaded: true, file: normalizeMapGroups(r.ok ? r.groups : null), error: r.ok ? null : r.error })
  })()
  return loading
}

/** The groups, loading them on first use. */
export function useMapGroups(): MapGroupsProject {
  const s = useSyncExternalStore(subscribeMapGroups, getMapGroupsProject)
  if (!s.loaded) void loadMapGroups()
  return s
}

/** Saves the groups file shortly after (once the levels' writes are out, so the asset sync sees them). */
function scheduleSave(): void {
  queue.schedule('map-groups', async () => {
    await flushSceneLibrary()
    const r = await runIpc(() => window.electronAPI?.saveMapGroups(state.file), () => ({}))
    set({ error: r.ok ? null : r.error })
  })
}

/** Adds a group named `name`; returns its id. */
export function addMapGroup(name: string): string {
  const id = newMapGroupId(name, state.file.groups.map((g) => g.id))
  set({ file: { ...state.file, groups: [...state.file.groups, { id, name: name.trim() || id }] } })
  scheduleSave()
  return id
}

/** Lists a group a level names but the file does not have (the fix for "unknown group"). */
export function adoptMapGroup(id: string): void {
  if (state.file.groups.some((g) => g.id === id)) return
  set({ file: { ...state.file, groups: [...state.file.groups, { id, name: id }] } })
  scheduleSave()
}

export function renameMapGroup(id: string, name: string): void {
  set({ file: { ...state.file, groups: state.file.groups.map((g) => (g.id === id ? { ...g, name: name.trim() || g.name } : g)) } })
  scheduleSave()
}

/** Deletes a group; `levels` (its maps) leave it. */
export function deleteMapGroup(id: string, levels: readonly string[]): void {
  setLevelGroups(levels.map((level) => ({ id: level, group: undefined })))
  set({ file: { ...state.file, groups: state.file.groups.filter((g) => g.id !== id) } })
  scheduleSave()
}

/** Sets (or takes away, `group` undefined) the group of each level; levels that are not in the scene library are skipped. */
export function setLevelGroups(changes: readonly { id: string; group: MapGroupRef | undefined }[]): void {
  for (const { id, group } of changes) {
    const entry = sceneEntry(id)
    if (!entry || entry.source !== 'file' || !entry.file.level) continue
    saveSceneFile(id, withLevelGroup(entry.file, group))
    noteLevelGroupWrittenElsewhere(id, group)
  }
  scheduleSave()
}

reloadOnRestore(['map-groups.json'], () => (state.loaded ? loadMapGroups(true) : undefined))

export function flushMapGroups(): Promise<void> {
  return queue.flushAll()
}

/** Tests: back to an empty, unloaded store. */
export function resetMapGroups(next?: Partial<MapGroupsProject>): void {
  loading = next?.loaded ? Promise.resolve() : null
  state = { loaded: false, file: normalizeMapGroups(null), error: null, ...next }
  for (const l of listeners) l()
}
