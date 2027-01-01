import { useState, useEffect, useMemo, useRef, useLayoutEffect } from 'react'
import { useViewActive } from '@/lib/viewActive'
import { flushSceneLibrary, loadSceneLibrary, renameSceneEntry, resolveScene, saveSceneFile, subscribeSceneLibrary, getSceneLibrary } from '@/lib/sceneLibrary'
import { SCENE_DOC_FOLDER, addLevelProblem, levelSizeOf, removeLevelProblem, sceneAsMap, withLevel, withoutLevel } from '@/lib/sceneDocument'
import { PrefabDialogs } from '@/components/editor/dialogs/PrefabDialogs'
import { onInstanceRemovalRefused, refusedRemovalText } from '@/lib/instanceEdits'
import { graphicAssets } from '@/lib/graphicAssets'
import type { MapData } from '@/types/editor'
import { mapDoc, mapSize, withSnapshot, type HistorySnapshot } from '@/lib/history'
import { showMapHistory, useTimeline } from '@/lib/timeline'
import { asOneStep, useReloadOnRestore } from '@/lib/projectHistory'
import { showNotice as setNotice } from '@/lib/notice'
import { mapKey, mapSaveQueue } from '@/lib/saveQueue'
import { noteMapWrittenElsewhere, takeLevelGroupsWrittenElsewhere, takeMapsWrittenElsewhere } from '@/lib/externalMapWrites'
import { takeOpenSceneRequest } from '@/lib/openSceneRequest'
import { freeSpot, levelsOf, placedOf } from '@/lib/mapGroupLayout'

// Hooks
import { useHistory } from '@/hooks/useHistory'
import { useEditorClipboard } from '@/store/editorClipboard'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { usePaintTools } from '@/hooks/usePaintTools'
import { useMapAutosave } from '@/hooks/useMapAutosave'
import { previewTab } from '@/lib/previewTab'
import { getMapPanelId } from '@/components/editor/layout/dockview/types'
import { useStableCallback } from '@/hooks/useStableCallback'
import { useShallowStable } from '@/hooks/useShallowStable'
import { useTilesetManager } from '@/hooks/editor/useTilesetManager'
import { migrateLoadedMap, useMapManager } from '@/hooks/editor/useMapManager'
import { useSceneTree } from '@/hooks/editor/useSceneTree'
import { useLayerManager } from '@/hooks/editor/useLayerManager'
import { useEntityManager } from '@/hooks/editor/useEntityManager'
import { useEditorDialogs } from '@/hooks/editor/useEditorDialogs'
import { useGridSettings } from '@/hooks/editor/useGridSettings'
import { useSpriteAssets } from '@/hooks/useSpriteAssets'
import { useDatabase } from '@/hooks/useDatabase'
import { useCommonEvents } from '@/hooks/useCommonEvents'
import { useEntityPlacement } from '@/hooks/editor/useEntityPlacement'
import { exportMap, exportMapToGame } from '@/hooks/useExportMap'
import { gameUrl, type PlayTarget } from '@/lib/playGame'
import { applyResize, isNoResize, mapPixelSize, resizeProblem, tileEdges, type ResizeEdges } from '@/lib/mapResize'
import { ResizeMapDialog } from '@/components/editor/dialogs/ResizeMapDialog'
import { ConvertMapsDialog } from '@/components/editor/dialogs/ConvertMapsDialog'
import { mapSceneMapId } from '../../../shared/mapScene'
import { newLevel, planLevelConversion, type LevelConversion } from '../../../shared/levelConvert'
import { MapSettingsDialog } from '@/components/editor/dialogs/MapSettingsDialog'
import type { VarDecl } from '../../../shared/engine/variables'
import type { MapSettings } from '@/types/editor'
import type { LookSet } from '../../../shared/look/types'
import { getLookView, setLookView, setMaskEraser, type LookSubjectRef } from '@/lib/look/lookView'
import { polygonEditStore } from '@/lib/polygonEditStore'
import { useEscDeselect } from '@/hooks/useEscDeselect'
import { selectedSubject } from '@/lib/look/lookEdit'
import { lookNodeOf, mapLookNode } from '../../../shared/sceneTree'
import { cellSizeOf } from '../../../shared/cellKeys'
import { instanceOf } from '../../../shared/scenes'
import { getLookSet, setNodeLook } from '@/lib/look/lookSubjects'
import { setLookDraft } from '@/lib/look/lookDraft'
import { countWithin, topLevelIds, type NewNodeOptions, type NewNodeType } from '@/lib/sceneOps'
import { sceneIndex, pictureLocked } from '@/lib/sceneIndex'
import { NO_SELECTION, type SelectMode } from '@/lib/sceneSelection'

// Layout
import {
  EditorProvider,
  type EditorBaseContextValue,
  type FocusedDomain,
} from '@/components/editor/layout/EditorContext'
import { EditorDockview } from '@/components/editor/layout/EditorDockview'
import { EditorDialogs } from '@/components/editor/layout/EditorDialogs'
import { brushSet } from '@/lib/autotiles'
import { useTilesetSettings } from '@/lib/tilesetSettings'
import { patternToSelection } from '@/lib/tilePatterns'

/** The open map as an undo step keeps it. */
const snapshotOf = (map: MapData): HistorySnapshot => ({ nodes: map.nodes, size: mapSize(map), doc: mapDoc(map) })

/** How long a hand that drags a look's slider or handle rests before the map gets what it made so far. */
const LOOK_DRAFT_REST_MS = 400

export function EditorPage() {
  // ── History Hook ─────────────────────────────────────────────────────────
  const historyState = useHistory()

  // ── Tileset Manager ──────────────────────────────────────────────────────
  const tilesetManager = useTilesetManager()

  // Callbacks handed to the managers are referentially stable (they always run the latest
  // closure), so the managers' own callbacks - and therefore the context value - stay stable too.
  // They may reference managers declared further down: they only run in event handlers.
  const handleMapSelected = useStableCallback((map: MapData) => {
    // Opening a map picks nothing: the map itself.
    tree.setSelection(NO_SELECTION)
    historyState.openHistory(mapKey(map), snapshotOf(map))
  })

  /** Reset every piece of per-map editor state (used once the active map is gone). */
  const clearEditorState = useStableCallback(() => {
    mapManager.setActiveMap(null)
    tree.setSelection(NO_SELECTION)
    historyState.resetHistory(null)
  })

  // ── Map Manager ──────────────────────────────────────────────────────────
  const mapManager = useMapManager({
    onMapSelected: handleMapSelected,
    // Map deleted on disk: any pending autosave for it is cancelled by useMapAutosave.
    onClearActiveMap: clearEditorState,
    onOpenConfirmDialog: (config) => {
      dialogs.setConfirmDialog({ open: true, ...config })
    },
  })

  // The dock closed the last map tab: the map still exists, so persist pending edits first.
  const handleDockClearActiveMap = useStableCallback(() => {
    void mapSaveQueue.flushAll()
    clearEditorState()
  })

  // ── Single autosave pipeline ─────────────────────────────────────────────
  useMapAutosave(mapManager.activeMap)

  // ── Scenes in their own tabs (lib/sceneDocument.ts) ──────────────────────
  /** Opens a scene of the library as a document next to the maps (the tab is already there when it is open). */
  const openScene = useStableCallback(async (sceneId: string) => {
    const open = mapManager.documents.find((d) => d.scene?.id === sceneId)
    if (open) return mapManager.openSceneDoc(open)
    await loadSceneLibrary()
    const file = resolveScene(sceneId)
    if (!file) return setNotice({ kind: 'error', text: `The scene "${sceneId}" does not exist.` })
    mapManager.openSceneDoc(sceneAsMap(sceneId, file))
  })
  /** A scene tab restored with the saved layout (after a reload): its scene opens again, or the tab goes when it is gone. */
  const restoreScene = useStableCallback(async (sceneId: string) => {
    await loadSceneLibrary()
    if (!resolveScene(sceneId)) return false
    await openScene(sceneId)
    return true
  })

  // The instance rows' Open Scene (and anything else that asks: Map Groups' Open map) arrives as a window event; one made
  // before the editor was mounted waits in lib/openSceneRequest.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id
      takeOpenSceneRequest()
      if (typeof id === 'string') void openScene(id)
    }
    window.addEventListener('open-scene', onOpen)
    const waiting = takeOpenSceneRequest()
    if (waiting) void openScene(waiting)
    return () => window.removeEventListener('open-scene', onOpen)
  }, [openScene])

  /** Renames a scene: its file's root, and the root of the tab that has it open (so the next save does not put the old name back). */
  const renameScene = useStableCallback((sceneId: string, name: string) => {
    renameSceneEntry(sceneId, name)
    mapManager.renameSceneDoc(sceneId, name)
  })

  /** A scene tab was closed: what it holds is saved, and the document goes. */
  const handleTabClosed = useStableCallback((folderPath: string | null, fileName: string) => {
    if (folderPath !== SCENE_DOC_FOLDER) return
    void mapSaveQueue.flush(mapKey({ folderPath, fileName }))
    mapManager.closeSceneDoc(fileName)
  })

  // A scene that left the library (deleted) closes its tab, and nothing of it is saved again.
  const closeDeletedScenes = useStableCallback(() => {
    const lib = getSceneLibrary()
    if (!lib.loaded) return
    const present = new Set(lib.entries.map((e) => e.id))
    for (const doc of mapManager.documents) {
      if (!doc.scene || present.has(doc.scene.id)) continue
      mapSaveQueue.cancel(mapKey(doc))
      mapManager.closeSceneDoc(doc.scene.id)
    }
  })
  useEffect(() => subscribeSceneLibrary(closeDeletedScenes), [closeDeletedScenes])

  // One history step of the map's scene tree (+ its size), read from the open map.
  const commitSnapshot = useStableCallback(() => {
    const map = mapManager.getActiveMap()
    // The first edit keeps the preview tab (lib/previewTab.ts).
    if (map) previewTab.keep(getMapPanelId(map.folderPath, map.fileName))
    historyState.commitHistory(map ? snapshotOf(map) : { nodes: [] })
  })

  // A change a scene document refuses (a scene that would hold itself) tells the author why.
  const refuseChange = useStableCallback((text: string) => setNotice({ kind: 'error', text }))

  // ── Scene tree, layers and entities ──────────────────────────────────────
  // The tree is the open map's `nodes`; the managers are thin wrappers around it.
  const tree = useSceneTree({
    activeMap: mapManager.activeMap,
    getActiveMap: mapManager.getActiveMap,
    setActiveMap: mapManager.setActiveMap,
    onCommitHistory: commitSnapshot,
    onRefused: refuseChange,
  })
  const layerManager = useLayerManager(tree)
  const entityManager = useEntityManager(tree)

  /**
   * Replaces the look of the map, a layer or a picture. While a slider is dragged `commit` is false (the canvas
   * follows through the draft, no undo step; it is written once the hand rests); the release commits one step.
   */
  const draftRest = useRef(0)
  const writeLook = useStableCallback((ref: LookSubjectRef, set: LookSet | undefined) => tree.commitView(prev => setNodeLook(prev, ref, set)))
  const setLook = useStableCallback((ref: LookSubjectRef, set: LookSet | undefined, commit: boolean = true) => {
    window.clearTimeout(draftRest.current)
    const nodes = mapManager.getActiveMap()?.nodes ?? []
    const of = getLookSet(nodes, ref)
    // (a look that is not there yet has to be in the map before anything can be drawn with it)
    if (commit || !of || setNodeLook(nodes, ref, set) === nodes) {
      writeLook(ref, set)
      if (commit) commitSnapshot()
      return
    }
    setLookDraft({ of, set: set ?? {} })
    draftRest.current = window.setTimeout(() => {
      // (not onto a look that was undone, or the one of another map)
      if (getLookSet(mapManager.getActiveMap()?.nodes ?? [], ref) === of) writeLook(ref, set)
    }, LOOK_DRAFT_REST_MS)
  })
  // The draft stands for a look that is in the map now (or gone from it): it goes only once the map is drawn without it.
  const shownNodes = mapManager.activeMap?.nodes
  useLayoutEffect(() => setLookDraft(null), [shownNodes])

  // ── Grid & Snapping Settings ──────────────────────────────────────────────
  const gridSettings = useGridSettings()

  // ── Project assets & game database ───────────────────────────────────────
  const sprites = useSpriteAssets()
  const db = useDatabase()
  const common = useCommonEvents()

  // ── Entity Placement Mode ─────────────────────────────────────────────────
  const entityPlacement = useEntityPlacement()

  const handleCommitPlacement = useStableCallback((x: number, y: number) => {
    const pending = entityPlacement.pendingPlacement
    if (!pending) return
    if (pending.prefab) {
      const prefab = pending.prefab
      // An instance of the scene: it keeps only what the author changes.
      layerManager.addPlacedNode((newId) => instanceOf(prefab.id, newId(), prefab.name, x, y), pending.parentId)
    } else {
      entityManager.createEntity(pending.name, x, y, pending.components, pending.parentId)
    }
    if (!pending.repeat) entityPlacement.cancelPlacement()
  })

  // ── Data Loading Coordinator ─────────────────────────────────────────────
  // Runs on mount and again each time the editor is shown after another view (the views stay alive: routes/__root.tsx).
  const loadData = useStableCallback(async () => {
    const [, loadedMaps] = await Promise.all([tilesetManager.loadTilesets(), mapManager.loadMaps()])
    const active = mapManager.getActiveMap()
    if (loadedMaps && loadedMaps.length > 0 && !active) {
      mapManager.onSelectMap(loadedMaps[0])
    }
    // The open map was rewritten by another view (a rename in the Database): take the file's version, so the next
    // autosave cannot put the old references back. The selection stays (node ids are the same); undo starts afresh.
    // Levels the Map Groups view moved: the open ones take their new group (and keep it at the next autosave).
    mapManager.adoptLevelGroups(takeLevelGroupsWrittenElsewhere())
    const elsewhere = takeMapsWrittenElsewhere()
    // (levels and scenes too: every open one takes its file's version, the active one comes back here)
    const scene = mapManager.adoptSceneFiles(elsewhere)
    const onDisk = !scene && active && elsewhere.has(mapKey(active)) ? loadedMaps?.find((m) => mapKey(m) === mapKey(active)) : undefined
    const fresh = scene ?? (onDisk ? migrateLoadedMap(onDisk) : undefined)
    if (fresh) {
      if (!scene) mapManager.setActiveMap(fresh)
      tree.pruneToTree()
      historyState.resetHistory(snapshotOf(fresh))
    }
  })

  useEffect(() => {
    loadData()
  }, [loadData])

  const shown = useViewActive()
  // An undo or redo brought other files: the open maps and scenes take them (now, or when the editor is shown again).
  useReloadOnRestore(['scenes', 'maps', 'tilesets'], async (paths) => {
    for (const path of paths) {
      const at = /^(scenes|maps)\/(.+)\.json$/.exec(path)
      if (!at) continue
      const cut = at[2].lastIndexOf('/')
      if (at[1] === 'scenes') noteMapWrittenElsewhere({ folderPath: SCENE_DOC_FOLDER, fileName: at[2] })
      else noteMapWrittenElsewhere({ folderPath: cut < 0 ? null : at[2].slice(0, cut), fileName: at[2].slice(cut + 1) })
    }
    if (!shown) return
    await loadSceneLibrary(true)
    await loadData()
  })

  // The editor stays alive while another view is shown (routes/__root.tsx). Leaving it saves what is pending, so the
  // other view reads the maps as they are; coming back reloads what that view may have changed (tilesets, sprites, the
  // database, prefabs, and an open map a rename rewrote), as opening the editor afresh used to.
  const wasShown = useRef(shown)
  useEffect(() => {
    if (shown === wasShown.current) return
    wasShown.current = shown
    if (!shown) {
      void mapSaveQueue.flushAll()
      return
    }
    void loadData()
    void sprites.reload()
    void db.reload()
    void loadSceneLibrary(true)
  }, [shown, loadData, sprites, db])

  // ── Dialogs Hook ─────────────────────────────────────────────────────────
  const dialogs = useEditorDialogs({
    mapFolders: mapManager.mapFolders,
    setExpandedMapFolders: mapManager.setExpandedMapFolders,
    loadData,
    onCreateLevel: async (level, folder) => {
      await loadSceneLibrary()
      const { id, file } = newLevel(level, getSceneLibrary().entries.map((e) => e.id), folder)
      saveSceneFile(id, file)
      await openScene(id)
    },
    onRenameLayer: layerManager.renameNode,
  })

  // ── Undo / Redo ──────────────────────────────────────────────────────────
  /** Restore a history snapshot: the scene tree and the map's size (selected ids that are gone are dropped). */
  const applySnapshot = useStableCallback((snapshot: HistorySnapshot) => {
    mapManager.setActiveMap(m => m && withSnapshot(m, snapshot))
    tree.pruneToTree()
  })

  const undoMap = useStableCallback(() => historyState.handleUndo(applySnapshot))
  const redoMap = useStableCallback(() => historyState.handleRedo(applySnapshot))
  // The map's steps and the project's in one order (lib/timeline.ts).
  const timeline = useTimeline({ state: historyState.state, getState: historyState.getState, undo: undoMap, redo: redoMap })
  useEffect(() => showMapHistory(historyState.state), [historyState.state])

  /** Called when a paint stroke ends. */
  const handleCommit = commitSnapshot

  // ── Focus Domain Tracking ───────────────────────────────────────────────
  const [focusedDomain, setFocusedDomain] = useState<FocusedDomain>(null)

  /** Deletes nodes: pictures and collision items at once (undo brings them back), anything else after asking. */
  const requestDeleteNodes = useStableCallback((ids: readonly string[]) => {
    const nodes = tree.getNodes()
    const index = sceneIndex(nodes)
    const tops = topLevelIds(nodes, ids)
    if (tops.length === 0) return
    const kinds = tops.map(id => index.byId.get(id)?.node.type)
    if (kinds.every(k => k === 'picture' || k === 'collisionTiles' || k === 'collisionShape')) {
      layerManager.deleteNodes(tops)
      return
    }
    const total = countWithin(nodes, tops)
    const only = tops.length === 1 ? index.byId.get(tops[0])?.node : undefined
    const noun = only?.type === 'entity' ? 'entity' : only?.type === 'group' ? 'group' : 'layer'
    const inside = total > tops.length ? ` and ${only ? `the ${total - 1} node${total === 2 ? '' : 's'} inside it` : `what is inside ${tops.length === 1 ? 'it' : 'them'} (${total} in all)`}` : ''
    setTimeout(() => {
      dialogs.setConfirmDialog({
        open: true,
        title: only ? `Delete ${noun === 'entity' ? 'Entity' : noun === 'group' ? 'Group' : 'Layer'}` : 'Delete Nodes',
        description: only ? `Are you sure you want to delete ${noun} "${only.name}"${inside}?` : `Are you sure you want to delete these ${tops.length} nodes${inside}?`,
        action: () => layerManager.deleteNodes(tops),
      })
    }, 0)
  })

  const handleDeleteSelected = useStableCallback(() => {
    const ids = tree.view.ids
    if (focusedDomain === 'maps' || (ids.length === 0 && !focusedDomain && mapManager.activeMap)) {
      if (mapManager.activeMap) mapManager.handleDeleteMap(mapManager.activeMap.folderPath, mapManager.activeMap.fileName)
      return
    }
    if (ids.length > 0) requestDeleteNodes(ids)
  })

  // What Ctrl/Cmd+C, +V and +D act on: the selected nodes of the scene tree (pictures, entities, layers, groups...).
  const handleCopySelected = useStableCallback(() => {
    if (tree.view.ids.length > 0) layerManager.copyNodes(tree.view.ids)
  })

  const handlePasteSelected = useStableCallback(() => {
    if (useEditorClipboard.getState().content) layerManager.pasteNodes(tree.view.primaryId)
  })

  const handlePlaceMultiple = useStableCallback(() => {
    const { selectedImageId } = tree.view
    if (selectedImageId && !pictureLocked(tree.getIndex(), selectedImageId)) layerManager.placeMultiple('', selectedImageId)
  })

  const handleDuplicateSelected = useStableCallback(() => {
    if (tree.view.ids.length > 0) layerManager.duplicateNodes(tree.view.ids)
  })

  // ── Keyboard Shortcuts ───────────────────────────────────────────────────
  useKeyboardShortcuts({
    handleUndo: timeline.undo,
    handleRedo: timeline.redo,
    setActiveTool: (tool) => {
      // (while a look's mask is painted, the brush and the eraser are the mask's)
      if (getLookView().brushing && (tool === 'brush' || tool === 'eraser')) setMaskEraser(tool === 'eraser')
      else layerManager.setActiveTool(tool)
    },
    handleDelete: handleDeleteSelected,
    handleCopy: handleCopySelected,
    handlePaste: handlePasteSelected,
    handleDuplicate: handleDuplicateSelected,
    handlePlaceMultiple,
    handleNewLayer: () => mapManager.activeMap && handleCreateNode('tile'),
    handleNewFolder: () => mapManager.activeMap && handleCreateNode('group'),
  })

  // ── Paint Tools Hook ─────────────────────────────────────────────────────
  // A picked autotile terrain paints through its set (docs/tilesets.md); a terrain whose set is gone paints nothing.
  const activeNode = layerManager.getIndex().byId.get(layerManager.activeLayerId ?? '')?.node
  const activeCellSize = activeNode?.type === 'tile' ? cellSizeOf(activeNode) : activeNode?.type === 'scatter' ? layerManager.scatterCell : null
  const autotileSet = useMemo(() => brushSet(tilesetManager.tilesets, layerManager.autotileBrush), [tilesetManager.tilesets, layerManager.autotileBrush])
  const autotile = useMemo(
    () => (autotileSet && layerManager.autotileBrush ? { brush: layerManager.autotileBrush, set: autotileSet, join: layerManager.autotileJoin } : null),
    [autotileSet, layerManager.autotileBrush, layerManager.autotileJoin]
  )
  // Patterns (Godot's TileMap patterns) are saved in the project's TileSet settings.
  const tilesetSettings = useTilesetSettings()
  const patternBrush = useMemo(() => {
    const pattern = tilesetSettings.patterns.find((p) => p.id === layerManager.pickedPatternId)
    return pattern ? patternToSelection(pattern) : null
  }, [tilesetSettings.patterns, layerManager.pickedPatternId])
  const brushSelection = layerManager.paintSource === 'terrains' ? null : layerManager.paintSource === 'patterns' ? patternBrush : layerManager.tileSelection
  const paintTools = usePaintTools({
    activeMap: mapManager.activeMap,
    activeLayerId: layerManager.activeLayerId,
    // Painting terrains with none picked paints nothing (never the tile selection); patterns paint the picked one.
    tileSelection: brushSelection,
    pinSelection: layerManager.pinSelection,
    activeTool: layerManager.activeTool,
    paintMode: layerManager.paintMode,
    paintStartPos: layerManager.paintStartPos,
    autotile,
    scatterDensity: layerManager.scatterDensity,
    scatterCell: layerManager.scatterCell,
    getIndex: tree.getIndex,
    commit: tree.commit,
    commitView: tree.commitView,
    setDebugInfo: layerManager.setDebugInfo,
  })

  // ── Selection handlers (they also move the focus to the Scene panel) ──────
  /** Picking another node ends what was being done with the one before: placing, drawing a collider, editing a mask. */
  const endActivities = useStableCallback(() => {
    layerManager.cancelImagePlacement()
    entityPlacement.cancelPlacement()
    if (polygonEditStore.get().colliderEntityId) polygonEditStore.set({ colliderEntityId: null })
    if (getLookView().mask) setLookView({ mask: null })
  })
  const deselect = useStableCallback(() => {
    endActivities()
    tree.clearSelection()
  })
  useEscDeselect({
    busy: () => {
      const editing = polygonEditStore.get()
      return !!layerManager.pendingImage || !!entityPlacement.pendingPlacement || !!layerManager.resizingImageId || !!getLookView().mask?.componentId || !!editing.colliderEntityId || !!editing.selectedShapeId || editing.drawing
    },
    deselect,
  })

  const handleSelectLayer = useStableCallback((layerId: string | null) => {
    if (layerId !== tree.view.primaryId) endActivities()
    layerManager.setActiveLayerId(layerId)
    setFocusedDomain('layers')
  })

  const handleSelectNode = useStableCallback((id: string, mode: SelectMode = 'replace') => {
    if (id !== tree.view.primaryId) endActivities()
    tree.select(id, mode)
    setFocusedDomain('layers')
  })

  const handleSelectEntity = useStableCallback((entityId: string | null) => {
    if (entityId !== tree.view.primaryId) endActivities()
    entityManager.setSelectedEntityId(entityId)
    if (entityId) {
      setFocusedDomain('entities')
    }
  })

  const handleCreateNode = useStableCallback((type: NewNodeType, anchorId?: string | null, options?: NewNodeOptions) => {
    setFocusedDomain('layers')
    layerManager.createNode(type, anchorId, options)
  })

  // The look of a subject shows in the Properties panel while its Look node is selected.
  const openLook = useStableCallback((subject?: LookSubjectRef) => {
    const ref = subject ?? selectedSubject(tree.getNodes(), layerManager.activeLayerId, layerManager.selectedImageId)
    const id = ref.kind === 'map' ? null : ref.kind === 'layer' ? ref.layerId : ref.imageId
    const look = id === null ? mapLookNode(tree.getNodes()) : lookNodeOf(tree.getIndex().byId.get(id)?.node)
    if (look) handleSelectNode(look.id)
    else handleCreateNode('look', id)
  })

  const handleExportMap = useStableCallback((m: MapData) => {
    exportMap(m, tilesetManager.tilesets, mapManager.getActiveMap())
  })

  // ── Notices (small, self-dismissing messages, lib/notice.ts) ─────────────
  // An edit that tried to remove a scene instance's own nodes (lib/instanceEdits.ts) says why nothing happened.
  useEffect(() => onInstanceRemovalRefused((refused) => setNotice({ kind: 'info', text: refusedRemovalText(refused) })), [])

  /** Right-click > "Export to game": writes game/public/data/maps/<id>.json straight away. */
  const handleExportMapToGame = useStableCallback(async (m: MapData) => {
    const res = await exportMapToGame(m, tilesetManager.tilesets, mapManager.getActiveMap())
    setNotice(
      res.ok
        ? {
            kind: 'info',
            text:
              (res.changed ? `Exported "${m.name}" to the game as ${res.id}.json.` : `"${m.name}" was already up to date in the game.`) +
              (res.assetsWritten ? ` Copied ${res.assetsWritten} asset file${res.assetsWritten === 1 ? '' : 's'} to the game.` : '') +
              (res.assetsNote ? ` Assets were not synced (${res.assetsNote}): run npm run assets:sync.` : ''),
          }
        : { kind: 'error', text: `Export to game failed. ${res.error}` }
    )
  })

  // ── Play (lib/playGame.ts) ───────────────────────────────────────────────
  const playActive = useStableCallback(async () => {
    const m = mapManager.getActiveMap()
    if (!m) return
    let target: PlayTarget
    if (m.scene && !m.scene.map) {
      // the scene file written (the debounced autosave, then the library's write), then the sync (its play map, data/scene-maps)
      await mapSaveQueue.flush(mapKey(m))
      await flushSceneLibrary()
      const r = await window.electronAPI?.syncGameAssets?.()
      if (r && !r.success) return setNotice({ kind: 'error', text: `Play: the game assets could not be synced. ${r.error}` })
      if (r?.assets?.skipped) setNotice({ kind: 'info', text: `Play: assets were not synced (${r.assets.skipped}): run npm run assets:sync.` })
      target = { scene: m.scene.id }
    } else {
      const res = await exportMapToGame(m, tilesetManager.tilesets, mapManager.getActiveMap())
      if (!res.ok) return setNotice({ kind: 'error', text: `Play: export to game failed. ${res.error}` })
      target = { map: res.id }
    }
    // Electron opens it in the user's browser (electron/main.ts); a browser opens a tab.
    window.open(gameUrl(target), '_blank')
  })

  // ── Resize map ───────────────────────────────────────────────────────────
  const [resizeTarget, setResizeTarget] = useState<MapData | null>(null)

  const sameMap = (a: MapData | null, b: MapData | null) =>
    !!a && !!b && a.fileName === b.fileName && (a.folderPath || null) === (b.folderPath || null)

  /** Right-click > "Resize...": the map is opened first, so the resize joins the normal undo history. */
  const handleResizeMap = useStableCallback((m: MapData) => {
    const active = mapManager.getActiveMap()
    if (sameMap(active, m)) {
      setResizeTarget(active)
      return
    }
    mapManager.onSelectMap(m)
    setResizeTarget(m)
  })

  /** Right-click > "Settings...": the map is opened first, like Resize, and the settings save with it. */
  const [settingsTarget, setSettingsTarget] = useState<MapData | null>(null)
  const handleMapSettings = useStableCallback((m: MapData) => {
    const active = mapManager.getActiveMap()
    if (sameMap(active, m)) {
      setSettingsTarget(active)
      return
    }
    mapManager.onSelectMap(m)
    setSettingsTarget(m)
  })
  const handleSaveMapSettings = useStableCallback((settings: MapSettings, vars: VarDecl[] | undefined) => {
    const active = mapManager.getActiveMap()
    const target = settingsTarget
    setSettingsTarget(null)
    if (!active || !sameMap(active, target)) return
    const { settings: _old, vars: _oldVars, ...rest } = active
    mapManager.setActiveMap({ ...rest, ...(Object.keys(settings).length > 0 ? { settings } : {}), ...(vars && vars.length > 0 ? { vars } : {}) })
    commitSnapshot()
    setNotice({ kind: 'info', text: `Saved the settings of "${active.name}".` })
  })

  const handleConfirmResize = useStableCallback((edges: ResizeEdges) => {
    const active = mapManager.getActiveMap()
    setResizeTarget(null)
    if (!active || !sameMap(active, resizeTarget)) return
    const resized = applyResize(active, edges)
    mapManager.setActiveMap(resized)
    // Nothing placed is ever removed, so the selection stays; positions moved under it.
    tree.pruneToTree()
    commitSnapshot()
    const px = mapPixelSize(resized)
    setNotice({ kind: 'info', text: `Resized "${active.name}" to ${px.width} × ${px.height} px (${resized.width} × ${resized.height} tiles).` })
  })

  // The bounds handles of the canvas (docs/scenes-and-maps-plan.md phase 3): a resize that keeps every painted cell, one step.
  const setMapBounds = useStableCallback((edgesInTiles: ResizeEdges) => {
    const active = mapManager.getActiveMap()
    if (!active) return
    const edges = tileEdges(edgesInTiles)
    if (isNoResize(edges) || resizeProblem(active, edges)) return
    const resized = applyResize(active, edges, { keepCells: true })
    mapManager.setActiveMap(resized)
    tree.pruneToTree()
    commitSnapshot()
    setNotice({ kind: 'info', text: `The bounds of "${active.name}" are ${resized.width} × ${resized.height} tiles.` })
  })

  // ── Convert maps to scenes (docs/scenes-and-maps-plan.md phase 4) ─────────────────
  // The maps folder's menu: the dry run first (the maps as saved on disk, every pending save written), then, when confirmed, each
  // level scene is written and only then its map removed. Tabs of the removed maps close by themselves (useDockviewLayout).
  const [convertPlan, setConvertPlan] = useState<LevelConversion[] | null>(null)
  const handleConvertMaps = useStableCallback(async (only?: MapData) => {
    await mapSaveQueue.flushAll()
    const res = await window.electronAPI?.getMaps()
    if (!res?.success) return setNotice({ kind: 'error', text: `Convert maps to scenes: the maps could not be read. ${res?.error ?? ''}` })
    await loadSceneLibrary(true)
    const maps = (res.maps ?? [])
      .filter((m) => !only || (m.fileName === only.fileName && (m.folderPath || null) === (only.folderPath || null)))
      .map((m) => ({ path: [m.folderPath, m.fileName].filter(Boolean).join('/'), map: m }))
    if (maps.length === 0) return setNotice({ kind: 'info', text: 'There are no maps in project/maps to convert.' })
    setConvertPlan(planLevelConversion(maps, getSceneLibrary().entries.map((e) => e.id)))
  })
  const confirmConvertMaps = useStableCallback(async (plan: LevelConversion[]) => {
    setConvertPlan(null)
    const api = window.electronAPI
    if (!api) return
    await mapSaveQueue.flushAll()
    const active = mapManager.getActiveMap()
    let done = 0
    const failed: string[] = []
    for (const item of plan) {
      if (!item.file) continue
      const at = item.from.lastIndexOf('/')
      const folderPath = at < 0 ? null : item.from.slice(0, at)
      const fileName = item.from.slice(at + 1)
      const saved = await api.saveScene(item.sceneId, item.file)
      if (!saved.success) {
        failed.push(`${item.from} (${saved.error})`)
        continue
      }
      if (active && !active.scene && active.fileName === fileName && (active.folderPath || null) === folderPath) {
        mapManager.setActiveMap(null)
        clearEditorState()
      }
      const removed = await api.deleteMap(folderPath, fileName)
      if (!removed.success) failed.push(`${item.from}: the level scene was written but the map could not be removed (${removed.error})`)
      else done++
    }
    await loadSceneLibrary(true)
    await mapManager.loadMaps()
    setNotice(
      failed.length
        ? { kind: 'error', text: `Converted ${done} ${done === 1 ? 'map' : 'maps'}; not: ${failed.join('; ')}` }
        : { kind: 'info', text: `Converted ${done} ${done === 1 ? 'map' : 'maps'} to level scenes in scenes/maps. The game ids stay; run Export to Game as before.` }
    )
  })

  /**
   * The Level card's Add level / Remove level on the open scene: the file gets (or loses) its `level` and the tab shows it as what
   * it is now (a map, or a scene on its stage). A step of its own: the undo history starts again from it.
   */
  const setSceneLevel = useStableCallback(async (on: boolean) => {
    const m = mapManager.getActiveMap()
    if (!m?.scene) return
    const id = m.scene.id
    await mapSaveQueue.flush(mapKey(m))
    await flushSceneLibrary()
    const file = resolveScene(id)
    if (!file) return setNotice({ kind: 'error', text: `The scene "${id}" does not exist.` })
    const problem = on ? addLevelProblem(file) : removeLevelProblem(file)
    if (problem) return setNotice({ kind: 'error', text: problem })
    const next = on ? withLevel(file, levelSizeOf(id, file)) : withoutLevel(file)
    saveSceneFile(id, next)
    const doc = sceneAsMap(id, next)
    mapManager.setActiveMap(doc)
    tree.setSelection(NO_SELECTION)
    historyState.resetHistory(snapshotOf(doc))
    setNotice({
      kind: 'info',
      text: on
        ? `"${id}" is a level of ${doc.width} × ${doc.height} tiles: the game map "${mapSceneMapId(id)}" after Export to Game.`
        : `"${id}" is a plain scene again; its game map goes at the next export.`,
    })
  })

  /** The Level card's Group: the open level joins a map group (right of the maps it has) or leaves its group (null). */
  const setLevelGroup = useStableCallback((groupId: string | null) => {
    const m = mapManager.getActiveMap()
    const sceneId = m?.scene?.map ? m.scene.id : undefined
    if (!m || !sceneId || (m.group?.id ?? null) === groupId) return
    if (!groupId) {
      const { group: _old, ...rest } = m
      mapManager.setActiveMap(rest)
      commitSnapshot()
      return
    }
    const others = placedOf(levelsOf(getSceneLibrary().entries)).filter((p) => p.map !== sceneId)
    mapManager.setActiveMap({ ...m, group: { id: groupId, ...freeSpot(others, groupId) } })
    commitSnapshot()
  })

  /** The Level card's sound, one of the map's settings. */
  const setLevelAudio = useStableCallback((audio: MapSettings['audio']) => {
    const m = mapManager.getActiveMap()
    if (!m) return
    const { settings: old, ...rest } = m
    const { audio: _old, ...others } = old ?? {}
    const settings: MapSettings = audio ? { ...others, audio } : others
    mapManager.setActiveMap({ ...rest, ...(Object.keys(settings).length > 0 ? { settings } : {}) })
  })

  // ── Context Value for all panels ─────────────────────────────────────────
  // Kept the same object while every field is unchanged (useShallowStable), so the context only re-propagates to the
  // Dockview panels when something actually changed. There is no dependency list: a new field is just added below.
  // Sprites plus plain pictures ("graphic:<id>"), so image-layer items of either kind draw the same way.
  const canvasAssets = useMemo(() => ({ ...sprites.assets, ...graphicAssets(sprites.graphics, sprites.images) }), [sprites.assets, sprites.graphics, sprites.images])

  const contextValue = useShallowStable<EditorBaseContextValue>({
    focusedDomain,
    setFocusedDomain,
    // Maps domain
    maps: mapManager.maps,
    mapFolders: mapManager.mapFolders,
    activeMap: mapManager.activeMap,
    expandedMapFolders: mapManager.expandedMapFolders,
    toggleMapFolder: mapManager.toggleMapFolder,
    setCreateMapData: dialogs.setCreateMapData,
    setCreateMapDialog: dialogs.setCreateMapDialog,
    setCreateMapFolderName: dialogs.setCreateMapFolderName,
    setCreateMapFolderDialog: dialogs.setCreateMapFolderDialog,
    setRenameInput: dialogs.setRenameInput,
    setRenameDialog: dialogs.setRenameDialog,
    handleDeleteMapFolder: mapManager.handleDeleteMapFolder,
    handleDeleteMap: mapManager.handleDeleteMap,
    handleExportMap,
    handleExportMapToGame,
    handleResizeMap,
    handleConvertMaps,
    setSceneLevel,
    setLevelGroup,
    setLevelAudio,
    setMapBounds,
    handleMapSettings,
    playActive,
    setLook,
    openLook,
    handleMapDrop: mapManager.handleMapDrop,
    onSelectMap: mapManager.onSelectMap,
    onClearActiveMap: handleDockClearActiveMap,
    openScene,
    restoreScene,
    renameScene,
    onTabClosed: handleTabClosed,
    documents: mapManager.documents,
    mapsLoaded: mapManager.mapsLoaded,
    setConfirmDialog: dialogs.setConfirmDialog,

    // Scene tree: selection and node operations
    selectionView: tree.view,
    activeLayerId: layerManager.activeLayerId,
    setActiveLayerId: handleSelectLayer,
    selectNode: handleSelectNode,
    clearSelection: deselect,
    selectedLayerIds: layerManager.selectedLayerIds,
    justCreatedLayer: layerManager.justCreatedLayer,
    pinSelection: layerManager.pinSelection,
    setPinSelection: layerManager.setPinSelection,
    pendingImage: layerManager.pendingImage,
    startImagePlacement: layerManager.startImagePlacement,
    cancelImagePlacement: layerManager.cancelImagePlacement,
    selectedImageId: layerManager.selectedImageId,
    resizingImageId: layerManager.resizingImageId,
    setResizingImageId: layerManager.setResizingImageId,
    pickedImageIds: layerManager.pickedImageIds,
    openImageGroupId: layerManager.openImageGroupId,
    selectImage: layerManager.selectImage,
    moveImages: layerManager.moveImages,
    placeMultiple: layerManager.placeMultiple,
    addImage: layerManager.addImage,
    updateImage: layerManager.updateImage,
    reorderImage: layerManager.reorderImage,
    setNodesYSort: layerManager.setNodesYSort,
    createNode: handleCreateNode,
    cellSize: activeCellSize,
    setCellSize: layerManager.setCellSize,
    renameNode: layerManager.renameNode,
    editNode: layerManager.editNode,
    previewNode: layerManager.previewNode,
    editTree: layerManager.editTree,
    addPlacedNode: layerManager.addPlacedNode,
    placeNodeAt: layerManager.placeNodeAt,
    translateNodesBy: layerManager.translateNodesBy,
    rotateNodeTo: layerManager.rotateNodeTo,
    setNodeGroupsOf: layerManager.setNodeGroupsOf,
    addAreaOf: layerManager.addAreaOf,
    addCollisionTiles: layerManager.addCollisionTiles,
    setCollisionShapes: layerManager.setCollisionShapes,
    moveCollisionTiles: layerManager.moveCollisionTiles,
    moveCollisionLayer: layerManager.moveCollisionLayer,
    toggleNodeVisibility: layerManager.toggleNodeVisibility,
    toggleNodeLock: layerManager.toggleNodeLock,
    setNodeYSort: layerManager.setNodeYSort,
    setPickAsOne: layerManager.setPickAsOne,
    deleteNodes: layerManager.deleteNodes,
    requestDeleteNodes,
    copyNodes: layerManager.copyNodes,
    pasteNodes: layerManager.pasteNodes,
    duplicateNodes: layerManager.duplicateNodes,
    groupNodes: layerManager.groupNodes,
    ungroupNode: layerManager.ungroupNode,
    moveNodes: layerManager.moveNodes,
    activeLayerType: layerManager.activeLayerType,

    // Entities domain
    entities: entityManager.entities,
    selectedEntityId: entityManager.selectedEntityId,
    setSelectedEntityId: handleSelectEntity,
    toggleEntityVisibility: entityManager.toggleEntityVisibility,
    handleCreateEntity: entityManager.createEntity,
    handleDuplicateEntity: entityManager.duplicateEntity,
    handleDeleteEntity: entityManager.deleteEntity,
    handleRenameEntity: entityManager.renameEntity,
    handleMoveEntity: entityManager.moveEntity,
    handleAddComponent: entityManager.addComponent,
    handleRemoveComponent: entityManager.removeComponent,
    handleUpdateComponentProp: entityManager.updateComponentProp,
    handleUpdateComponentProps: entityManager.updateComponentProps,

    // History & Painting tools
    canUndo: timeline.canUndo,
    canRedo: timeline.canRedo,
    activeTool: layerManager.activeTool,
    toolContext: layerManager.toolContext,
    paintMode: layerManager.paintMode,
    handleUndo: timeline.undo,
    handleRedo: timeline.redo,
    goToStep: timeline.goTo,
    setActiveTool: layerManager.setActiveTool,
    setPaintMode: layerManager.setPaintMode,
    tilesets: tilesetManager.tilesets,
    saveTilesetTiles: tilesetManager.saveTilesetTiles,
    tileSelection: layerManager.tileSelection,
    setTileSelection: layerManager.setTileSelection,
    autotileBrush: layerManager.autotileBrush,
    setAutotileBrush: layerManager.setAutotileBrush,
    pickedTerrain: layerManager.pickedTerrain,
    paintSource: layerManager.paintSource,
    setPaintSource: layerManager.setPaintSource,
    pickedPatternId: layerManager.pickedPatternId,
    setPickedPattern: layerManager.setPickedPattern,
    brushSelection,
    autotileJoin: layerManager.autotileJoin,
    setAutotileJoin: layerManager.setAutotileJoin,
    autotileSet,
    scatterDensity: layerManager.scatterDensity,
    setScatterDensity: layerManager.setScatterDensity,
    isPainting: layerManager.isPainting,
    setIsPainting: layerManager.setIsPainting,
    paintStartPos: layerManager.paintStartPos,
    setPaintStartPos: layerManager.setPaintStartPos,
    debugInfo: layerManager.debugInfo,
    handlePaint: paintTools.handlePaint,
    handlePaintBucket: paintTools.handlePaintBucket,
    handleRectangleFill: paintTools.handleRectangleFill,
    handleCommit,

    // Grid & Snapping
    showGrid: gridSettings.showGrid,
    setShowGrid: gridSettings.setShowGrid,
    toggleShowGrid: gridSettings.toggleShowGrid,
    snapToGrid: gridSettings.snapToGrid,
    setSnapToGrid: gridSettings.setSnapToGrid,
    toggleSnapToGrid: gridSettings.toggleSnapToGrid,
    snapEntityPos: gridSettings.snapEntityPos,
    snapCoord: gridSettings.snapCoord,
    snapDimension: gridSettings.snapDimension,

    // Placement Mode
    pendingPlacement: entityPlacement.pendingPlacement,
    startPlacement: entityPlacement.startPlacement,
    cancelPlacement: entityPlacement.cancelPlacement,
    commitPlacement: handleCommitPlacement,

    // Tilesets domain
    folders: tilesetManager.folders,
    activeTileset: tilesetManager.activeTileset,
    setActiveTileset: tilesetManager.setActiveTileset,
    expandedFolders: tilesetManager.expandedFolders,
    toggleFolder: tilesetManager.toggleFolder,
    tilesetDimensions: tilesetManager.tilesetDimensions,
    setTilesetDimensions: tilesetManager.setTilesetDimensions,
    tilesetSelectionStart: tilesetManager.tilesetSelectionStart,
    setTilesetSelectionStart: tilesetManager.setTilesetSelectionStart,
    tilesetSelectionCurrent: tilesetManager.tilesetSelectionCurrent,
    setTilesetSelectionCurrent: tilesetManager.setTilesetSelectionCurrent,
    hoverTile: tilesetManager.hoverTile,
    setHoverTile: tilesetManager.setHoverTile,

    // Sprite assets
    spriteAssets: canvasAssets,
    graphicImages: sprites.images,
    spriteList: sprites.list,
    spriteFolders: sprites.folders,
    spriteWarnings: sprites.warnings,
    getSpriteAsset: sprites.getAsset,
    reloadSprites: sprites.reload,
    characters: sprites.characters,
    graphics: sprites.graphics,
    getCharacter: sprites.getCharacter,
    pickSpriteFile: sprites.pickFile,
    importGraphic: sprites.importGraphic,
    saveCharacter: sprites.saveCharacter,
    renameSprite: sprites.rename,
    removeSprite: sprites.remove,
    createSpriteFolder: sprites.createFolder,
    renameSpriteFolder: sprites.renameFolder,
    moveSpriteFolder: sprites.moveFolder,
    deleteSpriteFolder: sprites.deleteFolder,

    // Game database
    database: db.database,
    switches: db.switches,
    variables: db.variables,
    getSwitch: db.getSwitch,
    getVariable: db.getVariable,
    addSwitch: db.addSwitch,
    renameSwitch: db.renameSwitch,
    removeSwitch: db.removeSwitch,
    addVariable: db.addVariable,
    renameVariable: db.renameVariable,
    setVariableInitial: db.setVariableInitial,
    removeVariable: db.removeVariable,
    stages: db.stages,
    getStage: db.getStage,
    addStage: db.addStage,
    renameStage: db.renameStage,
    removeStage: db.removeStage,
    addStageValue: db.addStageValue,
    renameStageValue: db.renameStageValue,
    removeStageValue: db.removeStageValue,
    moveStageValue: db.moveStageValue,
    setStageInitial: db.setStageInitial,
    setDatabaseFolder: db.setFolder,
    reloadDatabase: db.reload,
    commonEvents: common.events,
    addCommonEvent: common.addEvent,
    renameCommonEvent: common.renameEvent,
    setCommonEventGraph: common.setEventGraph,
    setCommonEventSignature: common.setEventSignature,
    removeCommonEvent: common.removeEvent,
  })

  return (
    <EditorProvider value={contextValue}>
      <div className="flex flex-1 overflow-hidden h-full w-full">
        <EditorDockview />
        <EditorDialogs {...dialogs} />
        <PrefabDialogs />
        <ResizeMapDialog
          map={resizeTarget}
          tilesets={tilesetManager.tilesets}
          spriteAssets={canvasAssets}
          onClose={() => setResizeTarget(null)}
          onConfirm={handleConfirmResize}
        />
        <ConvertMapsDialog plan={convertPlan} onClose={() => setConvertPlan(null)} onConfirm={(plan) => void asOneStep('Convert maps to scenes', () => confirmConvertMaps(plan))} />
        <MapSettingsDialog
          map={settingsTarget}
          onClose={() => setSettingsTarget(null)}
          onSave={handleSaveMapSettings}
          onResize={() => {
            const target = settingsTarget
            setSettingsTarget(null)
            if (target) setTimeout(() => handleResizeMap(target), 0)
          }}
        />
      </div>
    </EditorProvider>
  )
}
