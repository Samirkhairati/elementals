import { useEffect, useRef } from 'react'
import type { MapData } from '@/types/editor'
import { mapKey, mapSaveQueue, type SaveQueue } from '@/lib/saveQueue'
import { mapAsScene } from '@/lib/sceneDocument'
import { flushSceneLibrary, saveSceneFile } from '@/lib/sceneLibrary'
import { toDiskMap } from '@/lib/mapCells'

export interface UseMapAutosaveOptions {
  /** Defaults to the shared `mapSaveQueue`. */
  queue?: SaveQueue
  /** Defaults to `window.electronAPI.saveMap`; a scene document is written to its scene file instead (never project/maps). */
  save?: (map: MapData) => void | Promise<unknown>
}

/** A scene document goes into the scene library: every open map's instances of it re-expand, and the file is written now. */
export function saveSceneDocument(map: MapData): Promise<void> | undefined {
  if (!map.scene) return undefined
  saveSceneFile(map.scene.id, mapAsScene(map), undefined, true)
  return flushSceneLibrary()
}

const defaultSave = (map: MapData) => (map.scene ? saveSceneDocument(map) : window.electronAPI?.saveMap(map.folderPath, map.fileName, toDiskMap(map), true))

/** One open map: what it was saved as last (or opened with), compared when a save is due. */
interface Tracked {
  key: string
  /** The map as opened (its JSON is computed only when the first save is due). */
  baseline: MapData
  /** JSON of the last saved (or baseline) content, once known. */
  savedJson: string | null
  /** The last map object seen (the same object again = no change). */
  last: MapData
}

/**
 * The single place that persists maps. Watches the active map and, whenever it changes, schedules a debounced save
 * on the queue; when the save is due it is skipped if the serialised content is the same as the last saved version.
 * (The map was stringified on every change before, every cell of a brush stroke on a 300 KB map; now once per save.)
 *
 *  - Selecting a different map flushes the previous one and records a baseline (no save).
 *  - The active map becoming `null` (deleted) cancels any pending save for it.
 *  - Pending saves are flushed on `beforeunload` and on unmount.
 */
export function useMapAutosave(activeMap: MapData | null, options: UseMapAutosaveOptions = {}) {
  const queue = options.queue ?? mapSaveQueue
  const saveRef = useRef(options.save ?? defaultSave)
  saveRef.current = options.save ?? defaultSave

  const tracked = useRef<Tracked | null>(null)

  useEffect(() => {
    const prev = tracked.current

    if (!activeMap) {
      if (prev) queue.cancel(prev.key)
      tracked.current = null
      return
    }

    const key = mapKey(activeMap)

    if (prev?.key !== key) {
      // New map identity: flush whatever was pending for the old one, baseline the new one.
      if (prev) void queue.flush(prev.key)
      tracked.current = { key, baseline: activeMap, savedJson: null, last: activeMap }
      return
    }

    if (activeMap === prev.last) return
    prev.last = activeMap
    const t = prev
    const snapshot: MapData = { ...activeMap }
    queue.schedule(key, () => {
      const json = JSON.stringify(snapshot)
      const saved = t.savedJson ?? JSON.stringify(t.baseline)
      t.savedJson = json
      if (json === saved) return
      return saveRef.current(snapshot)
    })
  }, [activeMap, queue])

  useEffect(() => {
    const flush = () => {
      void queue.flushAll()
    }
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      flush()
    }
  }, [queue])
}
