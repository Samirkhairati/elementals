import { useState, useCallback, useMemo, useRef } from 'react'
import { usePersistedSet } from '@/lib/openState'
import { MapData } from '@/types/editor'
import { mapKey, mapSaveQueue } from '@/lib/saveQueue'
import { useSyncedState } from '@/hooks/useSyncedState'
import { migrateMap } from '../../../../shared/engine/migrate'
import { withSunNode } from '../../../../shared/ownSun'
import { isSceneDoc, sceneAsMap } from '@/lib/sceneDocument'
import { resolveScene } from '@/lib/sceneLibrary'
import { toDiskMap, toEditorMap } from '@/lib/mapCells'

/**
 * Old maps (SpriteView, Interactable, layers and entities of schema 5 ...) become canonical, as one scene tree
 * (schema 6), and a map's old own light a Sun node, the moment the editor loads them. Nothing is written back until the author edits.
 */
export function migrateLoadedMap(map: MapData): MapData {
  return withSunNode(migrateMap(map).value)
}

interface UseMapManagerOptions {
  /** The map that was just opened (migrated, with its scene tree): the editor resets its selection and history. */
  onMapSelected?: (map: MapData) => void
  /** Called after the active map was removed (deleted) on disk. */
  onClearActiveMap?: () => void
  onOpenConfirmDialog?: (config: { title: string; description: string; action: () => void }) => void
}

export function useMapManager(options: UseMapManagerOptions = {}) {
  const { onMapSelected, onClearActiveMap, onOpenConfirmDialog } = options

  const [maps, setMaps] = useState<MapData[]>([])
  /** The maps were read once (an empty list before that says nothing). */
  const [mapsLoaded, setMapsLoaded] = useState(false)
  const [mapFolders, setMapFolders] = useState<string[]>([])
  /** Scenes opened in their own tabs (lib/sceneDocument.ts): documents like maps, saved to their scene file, never listed with the maps. */
  const [sceneDocs, setSceneDocs] = useState<MapData[]>([])
  const [activeMap, setActiveMapOnly, activeMapRef] = useSyncedState<MapData | null>(null)
  const [expandedMapFolders, setExpandedMapFolders] = usePersistedSet('tree.panel.maps')
  const sceneDocsRef = useRef<MapData[]>([])
  sceneDocsRef.current = sceneDocs
  /** Every open document: the project's maps and the scenes open in tabs (what the dock looks tabs up in). */
  const documents = useMemo(() => (sceneDocs.length === 0 ? maps : [...maps, ...sceneDocs]), [maps, sceneDocs])

  /** Latest active map, readable synchronously. */
  const getActiveMap = useCallback(() => activeMapRef.current, [activeMapRef])

  /**
   * Set the active map and mirror it into `maps` (so inactive tabs / re-selection see current data).
   * The next value is computed from the ref, outside of React updaters, so the `maps` sync runs once.
   */
  const setActiveMapAndSync = useCallback(
    (action: React.SetStateAction<MapData | null>) => {
      const prevActive = activeMapRef.current
      const nextActive = typeof action === 'function' ? action(prevActive) : action
      if (nextActive === prevActive) return
      setActiveMapOnly(nextActive)
      if (nextActive) {
        const update = (list: MapData[]) =>
          list.map(m =>
            m.fileName === nextActive.fileName && (m.folderPath || null) === (nextActive.folderPath || null)
              ? nextActive
              : m
          )
        if (isSceneDoc(nextActive)) setSceneDocs(update)
        else setMaps(update)
      }
    },
    [activeMapRef, setActiveMapOnly]
  )

  /**
   * The Map Groups view set the group of levels (scene id -> group, undefined = none): the open level documents take it,
   * nothing else of them changes (lib/externalMapWrites).
   */
  const adoptLevelGroups = useCallback(
    (groups: ReadonlyMap<string, MapData['group']>) => {
      if (groups.size === 0) return
      const adopt = (m: MapData): MapData => {
        const id = m.scene?.map ? m.scene.id : undefined
        if (id === undefined || !groups.has(id)) return m
        const group = groups.get(id)
        const { group: _old, ...rest } = m
        return group ? { ...rest, group } : rest
      }
      setSceneDocs((list) => list.map(adopt))
      const active = activeMapRef.current
      if (active && adopt(active) !== active) setActiveMapOnly(adopt(active))
    },
    [activeMapRef, setActiveMapOnly]
  )

  /**
   * Another view rewrote these scene files (`mapKey`s, a rename in the Database): the open documents of them take the file's
   * version. Returns the active one's when it was one of them (the editor resets its history to it).
   */
  const adoptSceneFiles = useCallback(
    (written: ReadonlySet<string>): MapData | null => {
      const fresh = (m: MapData): MapData => {
        const file = m.scene && written.has(mapKey(m)) ? resolveScene(m.scene.id) : undefined
        return file ? sceneAsMap(m.scene!.id, file) : m
      }
      if (written.size === 0) return null
      const active = activeMapRef.current
      const next = active ? fresh(active) : null
      setSceneDocs((list) => list.map((m) => (active && next && mapKey(m) === mapKey(active) ? next : fresh(m))))
      if (!next || next === active) return null
      setActiveMapOnly(next)
      return next
    },
    [activeMapRef, setActiveMapOnly]
  )

  const loadMaps = useCallback(async () => {
    if (!window.electronAPI) return []
    const mapRes = await window.electronAPI.getMaps()
    if (mapRes.success) {
      // Open maps keep offset cells (lib/mapCells.ts); saving writes map cells again.
      const loadedMaps = (mapRes.maps || []).map((m) => toEditorMap(migrateLoadedMap(m)))
      setMapFolders(mapRes.folders || [])
      setMaps(loadedMaps)
      setMapsLoaded(true)
      // A rename rewrites `name` on disk; keep the open map in sync so the next
      // autosave does not write the stale name back over it.
      const current = activeMapRef.current
      const onDisk = current
        ? loadedMaps.find(
            m => m.fileName === current.fileName && (m.folderPath || null) === (current.folderPath || null)
          )
        : undefined
      if (current && onDisk && onDisk.name !== current.name) {
        setActiveMapOnly({ ...current, name: onDisk.name })
      }
      return loadedMaps
    }
    return []
  }, [activeMapRef, setActiveMapOnly])

  const toggleMapFolder = useCallback((folder: string) => {
    setExpandedMapFolders(prev => {
      const next = new Set(prev)
      if (next.has(folder)) next.delete(folder)
      else next.add(folder)
      return next
    })
  }, [setExpandedMapFolders])

  const [deletedMapsHistory, setDeletedMapsHistory] = useState<
    { mapData: MapData; folderPath: string | null; fileName: string }[]
  >([])
  const [restoredMapsHistory, setRestoredMapsHistory] = useState<
    { mapData: MapData; folderPath: string | null; fileName: string }[]
  >([])

  const onSelectMap = useCallback((raw: MapData) => {
    // A scene document is built clean by `sceneAsMap`: no map migration.
    const m = isSceneDoc(raw) ? raw : toEditorMap(migrateLoadedMap(raw))
    setActiveMapAndSync(m)
    onMapSelected?.(m)
  }, [onMapSelected, setActiveMapAndSync])

  /** Opens a scene document: added to the open documents (or the one already open is kept) and selected. */
  const openSceneDoc = useCallback((doc: MapData) => {
    const open = sceneDocsRef.current.find(d => d.fileName === doc.fileName)
    if (!open) setSceneDocs(prev => [...prev, doc])
    const m = open ?? doc
    setActiveMapAndSync(m)
    onMapSelected?.(m)
  }, [onMapSelected, setActiveMapAndSync])

  /** The root of an open scene document renamed (the scene file was renamed from the Maps panel). */
  const renameSceneDoc = useCallback((sceneId: string, name: string) => {
    const rename = (m: MapData): MapData =>
      m.scene?.map ? { ...m, scene: { ...m.scene, map: { ...m.scene.map, name } } } : m.nodes[0] ? { ...m, nodes: [{ ...m.nodes[0], name }, ...m.nodes.slice(1)] } : m
    const active = activeMapRef.current
    if (active?.scene?.id === sceneId) setActiveMapAndSync(rename(active))
    else setSceneDocs(prev => prev.map(d => (d.scene?.id === sceneId ? rename(d) : d)))
  }, [activeMapRef, setActiveMapAndSync])

  /** A scene's tab was closed (or its file deleted): the document goes. */
  const closeSceneDoc = useCallback((sceneId: string) => {
    setSceneDocs(prev => prev.filter(d => d.fileName !== sceneId))
  }, [])

  const handleDeleteMap = useCallback((folderPath: string | null, fileName: string) => {
    const targetMap =
      maps.find(m => m.fileName === fileName && m.folderPath === folderPath) ||
      (activeMap?.fileName === fileName && activeMap?.folderPath === folderPath ? activeMap : null)

    onOpenConfirmDialog?.({
      title: 'Delete Map',
      description: `Are you sure you want to delete map "${fileName}"?`,
      action: async () => {
        if (!window.electronAPI) return
        if (targetMap) {
          setDeletedMapsHistory(prev => [...prev, { mapData: targetMap, folderPath, fileName }])
          setRestoredMapsHistory([])
        }
        // A pending debounced autosave must never land after (and resurrect) the deleted file.
        await mapSaveQueue.flushAll()
        const res = await window.electronAPI.deleteMap(folderPath, fileName)
        if (res.success) {
          if (activeMap?.fileName === fileName && activeMap?.folderPath === folderPath) {
            setActiveMapAndSync(null)
            onClearActiveMap?.()
          }
          loadMaps()
        } else {
          alert(res.error)
        }
      },
    })
  }, [maps, activeMap, onClearActiveMap, onOpenConfirmDialog, loadMaps, setActiveMapAndSync])

  const undoDeleteMap = useCallback(async () => {
    if (deletedMapsHistory.length === 0 || !window.electronAPI) return false
    const lastDeleted = deletedMapsHistory[deletedMapsHistory.length - 1]
    setDeletedMapsHistory(prev => prev.slice(0, -1))
    setRestoredMapsHistory(prev => [...prev, lastDeleted])
    await window.electronAPI.saveMap(lastDeleted.folderPath, lastDeleted.fileName, toDiskMap(lastDeleted.mapData))
    await loadMaps()
    onSelectMap(lastDeleted.mapData)
    return true
  }, [deletedMapsHistory, loadMaps, onSelectMap])

  const redoDeleteMap = useCallback(async () => {
    if (restoredMapsHistory.length === 0 || !window.electronAPI) return false
    const lastRestored = restoredMapsHistory[restoredMapsHistory.length - 1]
    setRestoredMapsHistory(prev => prev.slice(0, -1))
    setDeletedMapsHistory(prev => [...prev, lastRestored])
    await mapSaveQueue.flushAll()
    await window.electronAPI.deleteMap(lastRestored.folderPath, lastRestored.fileName)
    if (activeMap?.fileName === lastRestored.fileName && activeMap?.folderPath === lastRestored.folderPath) {
      setActiveMapAndSync(null)
      onClearActiveMap?.()
    }
    await loadMaps()
    return true
  }, [restoredMapsHistory, activeMap, onClearActiveMap, loadMaps, setActiveMapAndSync])

  const handleDeleteMapFolder = useCallback((folderPath: string) => {
    onOpenConfirmDialog?.({
      title: 'Delete Map Folder',
      description: `Are you sure you want to delete folder "${folderPath}" and all its contents?`,
      action: async () => {
        if (!window.electronAPI) return
        await mapSaveQueue.flushAll()
        const res = await window.electronAPI.deleteMapFolder(folderPath)
        if (res.success) {
          if (activeMap?.folderPath === folderPath || activeMap?.folderPath?.startsWith(folderPath + '/')) {
            setActiveMapAndSync(null)
            onClearActiveMap?.()
          }
          loadMaps()
        } else {
          alert(res.error)
        }
      },
    })
  }, [activeMap, onClearActiveMap, onOpenConfirmDialog, loadMaps, setActiveMapAndSync])

  const handleMapDrop = useCallback(async (e: React.DragEvent, targetFolder: string | null) => {
    e.preventDefault()
    const fileName = e.dataTransfer.getData('mapFileName')
    const sourceFolder = e.dataTransfer.getData('mapSourceFolder')
    if (!fileName || sourceFolder === String(targetFolder)) return
    if (!window.electronAPI) return
    await mapSaveQueue.flushAll()
    const res = await window.electronAPI.moveMap(
      fileName,
      sourceFolder === 'null' ? null : sourceFolder,
      targetFolder
    )
    if (res.success) loadMaps()
    else alert(res.error)
  }, [loadMaps])

  return {
    maps,
    documents,
    mapsLoaded,
    openSceneDoc,
    renameSceneDoc,
    closeSceneDoc,
    setMaps,
    mapFolders,
    setMapFolders,
    activeMap,
    getActiveMap,
    setActiveMap: setActiveMapAndSync,
    adoptLevelGroups,
    adoptSceneFiles,
    expandedMapFolders,
    setExpandedMapFolders,
    loadMaps,
    toggleMapFolder,
    onSelectMap,
    handleDeleteMap,
    handleDeleteMapFolder,
    handleMapDrop,
    undoDeleteMap,
    redoDeleteMap,
    deletedMapsHistory,
    restoredMapsHistory,
  }
}
