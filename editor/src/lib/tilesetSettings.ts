// The TileSet's project-wide settings (docs/tilesets.md, shared/tileset.ts): the custom data layers every tile can have a
// value of, and the saved patterns the TileMap panel paints with. One store for the whole editor (`project/tileset-settings.json`),
// read once, written a moment after each change.

import { useSyncExternalStore } from 'react'
import { createSaveQueue } from '@/lib/saveQueue'
import { reloadOnRestore } from '@/lib/projectHistory'
import { EMPTY_TILESET_SETTINGS, cleanTilesetSettings, type TilesetSettings } from '../../../shared/tileset'

let current: TilesetSettings = EMPTY_TILESET_SETTINGS
let loaded = false
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()
const queue = createSaveQueue()

const emit = () => {
  for (const l of listeners) l()
}

/** Reads the settings (once; `force` reads again). */
export function loadTilesetSettings(force = false): Promise<void> {
  if (loaded && !force) return Promise.resolve()
  if (loading && !force) return loading
  loading = (async () => {
    try {
      const r = await window.electronAPI?.getTilesetSettings?.()
      if (r && r.success) {
        current = cleanTilesetSettings(r.settings)
        loaded = true
        emit()
      }
    } catch {
      // no project API (tests, a plain page): the empty settings stay
    } finally {
      loading = null
    }
  })()
  return loading
}

export const getTilesetSettings = (): TilesetSettings => current

/** Changes the settings; they are written a moment later (several quick changes are one write). */
export function updateTilesetSettings(fn: (s: TilesetSettings) => TilesetSettings): void {
  const next = fn(current)
  if (next === current) return
  current = next
  emit()
  queue.schedule('tileset-settings', () => window.electronAPI?.saveTilesetSettings?.(current))
}

reloadOnRestore(['tileset-settings.json'], () => (loaded ? loadTilesetSettings(true) : undefined))

/** The settings, loading them the first time they are asked for. */
export function useTilesetSettings(): TilesetSettings {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      if (!loaded) void loadTilesetSettings()
      return () => listeners.delete(l)
    },
    () => current,
    () => current,
  )
  return value
}

/** Tests: start from empty settings. */
export function resetTilesetSettingsForTests(settings: TilesetSettings = EMPTY_TILESET_SETTINGS, isLoaded = true): void {
  current = settings
  loaded = isLoaded
  loading = null
  queue.cancel('tileset-settings')
  emit()
}
