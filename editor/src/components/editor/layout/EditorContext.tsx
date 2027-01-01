import React, { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

import type { MapAudio } from '../../../../../shared/audio'
import type { useMapManager } from '@/hooks/editor/useMapManager'
import type { useLayerManager } from '@/hooks/editor/useLayerManager'
import type { useEntityManager } from '@/hooks/editor/useEntityManager'
import type { useEditorDialogs } from '@/hooks/editor/useEditorDialogs'
import type { useGridSettings } from '@/hooks/editor/useGridSettings'
import type { useEntityPlacement } from '@/hooks/editor/useEntityPlacement'
import type { useTilesetManager } from '@/hooks/editor/useTilesetManager'
import type { usePaintTools } from '@/hooks/usePaintTools'
import type { useSpriteAssets } from '@/hooks/useSpriteAssets'
import type { useDatabase } from '@/hooks/useDatabase'
import type { useCommonEvents } from '@/hooks/useCommonEvents'
import type { MapData, TileSelection, TilesetData } from '@/types/editor'
import type { TileData } from '../../../../../shared/tileset'
import type { SelectMode, SelectionView } from '@/lib/sceneSelection'
import type { NewNodeOptions, NewNodeType } from '@/lib/sceneOps'
import type { LookSet } from '../../../../../shared/look/types'
import type { LookSubjectRef } from '@/lib/look/lookView'
import type { CellSize } from '../../../../../shared/cellKeys'
import type { AutotileSet } from '../../../../../shared/autotile'

// ── Value type ──────────────────────────────────────────────────────────────
// Derived from the hooks that supply each field, so the context can never drift from them.

type MapManager = ReturnType<typeof useMapManager>
type LayerManager = ReturnType<typeof useLayerManager>
type EntityManager = ReturnType<typeof useEntityManager>
type Dialogs = ReturnType<typeof useEditorDialogs>
type GridSettings = ReturnType<typeof useGridSettings>
type Placement = ReturnType<typeof useEntityPlacement>
type TilesetManager = ReturnType<typeof useTilesetManager>
type PaintTools = ReturnType<typeof usePaintTools>
type Sprites = ReturnType<typeof useSpriteAssets>
type Db = ReturnType<typeof useDatabase>
type Common = ReturnType<typeof useCommonEvents>

export type FocusedDomain = 'maps' | 'layers' | 'entities' | 'tilesets' | null

export interface EditorBaseContextValue
  extends Pick<
      MapManager,
      | 'maps'
      | 'documents'
      | 'mapsLoaded'
      | 'mapFolders'
      | 'activeMap'
      | 'expandedMapFolders'
      | 'toggleMapFolder'
      | 'handleDeleteMapFolder'
      | 'handleDeleteMap'
      | 'handleMapDrop'
      | 'onSelectMap'
    >,
    Pick<
      Dialogs,
      | 'setCreateMapData'
      | 'setCreateMapDialog'
      | 'setCreateMapFolderDialog'
      | 'setRenameInput'
      | 'setRenameDialog'
      | 'setConfirmDialog'
    >,
    Pick<
      LayerManager,
      | 'activeLayerType'
      | 'activeTool'
      | 'toolContext'
      | 'paintMode'
      | 'setActiveTool'
      | 'setPaintMode'
      | 'tileSelection'
      | 'setTileSelection'
      | 'autotileBrush'
      | 'setAutotileBrush'
      | 'pickedTerrain'
      | 'paintSource'
      | 'setPaintSource'
      | 'pickedPatternId'
      | 'setPickedPattern'
      | 'autotileJoin'
      | 'setAutotileJoin'
      | 'scatterDensity'
      | 'setScatterDensity'
      | 'justCreatedLayer'
      | 'pinSelection'
      | 'setPinSelection'
      | 'pendingImage'
      | 'startImagePlacement'
      | 'cancelImagePlacement'
      | 'resizingImageId'
      | 'setResizingImageId'
      | 'placeMultiple'
      | 'addImage'
      | 'updateImage'
      | 'reorderImage'
      | 'moveImages'
      | 'setNodesYSort'
      | 'renameNode'
      | 'editNode'
      | 'previewNode'
      | 'editTree'
      | 'placeNodeAt'
      | 'addPlacedNode'
      | 'translateNodesBy'
      | 'rotateNodeTo'
      | 'setNodeGroupsOf'
      | 'addAreaOf'
      | 'addCollisionTiles'
      | 'setCollisionShapes'
      | 'moveCollisionTiles'
      | 'moveCollisionLayer'
      | 'toggleNodeVisibility'
      | 'toggleNodeLock'
      | 'setNodeYSort'
      | 'setPickAsOne'
      | 'deleteNodes'
      | 'copyNodes'
      | 'pasteNodes'
      | 'duplicateNodes'
      | 'groupNodes'
      | 'ungroupNode'
      | 'moveNodes'
      | 'isPainting'
      | 'setIsPainting'
      | 'paintStartPos'
      | 'setPaintStartPos'
      | 'debugInfo'
    >,
    Pick<EntityManager, 'entities' | 'toggleEntityVisibility'>,
    Pick<PaintTools, 'handlePaint' | 'handlePaintBucket' | 'handleRectangleFill'>,
    Pick<
      GridSettings,
      | 'showGrid'
      | 'setShowGrid'
      | 'toggleShowGrid'
      | 'snapToGrid'
      | 'setSnapToGrid'
      | 'toggleSnapToGrid'
      | 'snapEntityPos'
      | 'snapCoord'
      | 'snapDimension'
    >,
    Pick<Placement, 'pendingPlacement' | 'startPlacement' | 'cancelPlacement'>,
    Pick<
      TilesetManager,
      | 'tilesets'
      | 'folders'
      | 'activeTileset'
      | 'setActiveTileset'
      | 'expandedFolders'
      | 'toggleFolder'
      | 'tilesetDimensions'
      | 'setTilesetDimensions'
      | 'tilesetSelectionStart'
      | 'setTilesetSelectionStart'
      | 'tilesetSelectionCurrent'
      | 'setTilesetSelectionCurrent'
      | 'hoverTile'
      | 'setHoverTile'
    > {
  // Focus tracking
  focusedDomain: FocusedDomain
  setFocusedDomain: (domain: FocusedDomain) => void

  // Maps (renamed / wrapped fields)
  setCreateMapFolderName: Dialogs['setCreateMapFolderName']
  handleExportMap: (map: MapData) => void
  /** Converts the map and writes it into the game's maps folder, no dialog. */
  handleExportMapToGame: (map: MapData) => void
  /** Opens the resize dialog for the map (opening the map first). */
  handleResizeMap: (map: MapData) => void
  /** The maps folder › Convert maps to scenes…: the dry run in a dialog, then the level scenes written and the maps removed. */
  handleConvertMaps: (only?: MapData) => void
  /** The Level card: makes the open scene a level (true) or a plain scene again (false). */
  setSceneLevel: (on: boolean) => void
  /** The Level card's Group: the open level joins the map group (placed right of its maps) or leaves its group (null). */
  setLevelGroup: (groupId: string | null) => void
  /** The Level card's sound: the open map's music, ambience and echo (undefined = nothing of its own). */
  setLevelAudio: (audio: MapAudio | undefined) => void
  /** Moves the open map's bounds by whole tiles per edge, keeping every painted cell (the canvas's bounds handles). */
  setMapBounds: (edges: { left: number; top: number; right: number; bottom: number }) => void
  handleMapSettings: (map: MapData) => void
  /** Play: opens the game on the open scene (its play map) or map, saved and synced first (lib/playGame.ts). */
  playActive: () => void
  /** Replaces the look of the map, a layer or a picture (`commit` false: no undo step yet, e.g. while dragging). */
  setLook: (ref: LookSubjectRef, set: LookSet | undefined, commit?: boolean) => void
  /** Shows the look of `subject` (default: the selection's) in the Properties panel: selects its Look node, making one when it has none. */
  openLook: (subject?: LookSubjectRef) => void
  /** Called by the dock when the last map tab closed: persists pending edits, then clears the editor state. */
  onClearActiveMap: () => void
  /** Opens a scene of the library in its own tab (a scene document, lib/sceneDocument.ts). */
  openScene: (sceneId: string) => void
  /** Opens a scene whose tab came back with the saved layout: false when it no longer exists. */
  restoreScene: (sceneId: string) => Promise<boolean>
  /** Writes a tileset's tiles' data (TileData), e.g. the ground kinds moved off a Terrain node. */
  saveTilesetTiles: (tileset: TilesetData, tiles: Record<string, TileData>) => Promise<boolean>
  /** Renames a scene (the name of its root; the id, its path, stays) and the open tab of it. */
  renameScene: (sceneId: string, name: string) => void
  /** A map or scene tab was closed in the dock. */
  onTabClosed: (folderPath: string | null, fileName: string) => void

  // The scene tree's selection (wrapped to also move focus)
  /** What is selected, from the scene tree: the active layer, the picked pictures, the selected entity... */
  selectionView: SelectionView
  activeLayerId: string | null
  selectedLayerIds: readonly string[]
  selectedImageId: string | null
  pickedImageIds: readonly string[]
  openImageGroupId: string | null
  setActiveLayerId: (layerId: string | null) => void
  /** A click on a node: only it, added or removed (`toggle`), or the range to it (`range`). */
  selectNode: (id: string, mode?: SelectMode) => void
  clearSelection: () => void
  /** A click on a picture of an image layer (the canvas and the Scene panel). */
  selectImage: (layerId: string, imageId: string, mode?: SelectMode) => void
  /** Makes a node (inside `anchorId` when it holds that type, else next to it; null = the top of the map); undefined = next to the selection. */
  createNode: (type: NewNodeType, anchorId?: string | null, options?: NewNodeOptions) => void
  /** The cells the brush paints on (32, 16 or 8 px): the active TileMap's own, or the size picked for a Scatter node's area; null for anything else. */
  cellSize: CellSize | null
  /** Paint on cells of this size: a Scatter node takes any; a TileMap has one, so this goes to (or makes) the TileMap for it (lib/cellSizeLayers.ts). */
  setCellSize: (size: CellSize) => void
  /** Deletes nodes with a confirmation (none for pictures and collision items, which undo brings back). */
  requestDeleteNodes: (ids: readonly string[]) => void

  // Entities
  setSelectedEntityId: (entityId: string | null) => void
  selectedEntityId: string | null
  handleCreateEntity: EntityManager['createEntity']
  handleDuplicateEntity: EntityManager['duplicateEntity']
  handleDeleteEntity: EntityManager['deleteEntity']
  handleRenameEntity: EntityManager['renameEntity']
  handleMoveEntity: EntityManager['moveEntity']
  handleAddComponent: EntityManager['addComponent']
  handleRemoveComponent: EntityManager['removeComponent']
  handleUpdateComponentProp: EntityManager['updateComponentProp']
  handleUpdateComponentProps: EntityManager['updateComponentProps']

  /** The set the picked autotile terrain belongs to (null while none is picked or it is gone). */
  autotileSet: AutotileSet | null
  /** What the paint tools paint: the tile selection, the picked pattern, or nothing while painting terrains. */
  brushSelection: TileSelection | null

  // History
  /** There is a step to take back or do again: of the open map or of the project (lib/timeline.ts). */
  canUndo: boolean
  canRedo: boolean
  /** Undoes or redoes until this step of the History panel is the last one done (null = before all of them). */
  goToStep: (key: string | null) => void
  handleUndo: () => void
  handleRedo: () => void
  handleCommit: () => void

  // Placement (wrapped to create the entity)
  commitPlacement: (x: number, y: number) => void

  // Characters (project/database/characters) and graphics (project/graphics)
  spriteAssets: Sprites['assets']
  spriteList: Sprites['list']
  spriteFolders: Sprites['folders']
  spriteWarnings: Sprites['warnings']
  getSpriteAsset: Sprites['getAsset']
  reloadSprites: Sprites['reload']
  characters: Sprites['characters']
  graphics: Sprites['graphics']
  /** data: URL of every graphic by id. */
  graphicImages: Sprites['images']
  getCharacter: Sprites['getCharacter']
  pickSpriteFile: Sprites['pickFile']
  importGraphic: Sprites['importGraphic']
  saveCharacter: Sprites['saveCharacter']
  renameSprite: Sprites['rename']
  removeSprite: Sprites['remove']
  createSpriteFolder: Sprites['createFolder']
  renameSpriteFolder: Sprites['renameFolder']
  moveSpriteFolder: Sprites['moveFolder']
  deleteSpriteFolder: Sprites['deleteFolder']

  // Game database (project/database.json): global switches, variables and stages
  database: Db['database']
  switches: Db['switches']
  variables: Db['variables']
  getSwitch: Db['getSwitch']
  getVariable: Db['getVariable']
  addSwitch: Db['addSwitch']
  renameSwitch: Db['renameSwitch']
  removeSwitch: Db['removeSwitch']
  addVariable: Db['addVariable']
  renameVariable: Db['renameVariable']
  setVariableInitial: Db['setVariableInitial']
  removeVariable: Db['removeVariable']
  stages: Db['stages']
  getStage: Db['getStage']
  addStage: Db['addStage']
  renameStage: Db['renameStage']
  removeStage: Db['removeStage']
  addStageValue: Db['addStageValue']
  renameStageValue: Db['renameStageValue']
  removeStageValue: Db['removeStageValue']
  moveStageValue: Db['moveStageValue']
  setStageInitial: Db['setStageInitial']
  setDatabaseFolder: Db['setFolder']
  reloadDatabase: Db['reload']

  // Common events (project/common/<id>.json)
  commonEvents: Common['events']
  addCommonEvent: Common['addEvent']
  renameCommonEvent: Common['renameEvent']
  setCommonEventGraph: Common['setEventGraph']
  setCommonEventSignature: Common['setEventSignature']
  removeCommonEvent: Common['removeEvent']
}

/** Fields contributed by the Dockview layout (see `EditorDockview`). */
export interface DockviewLayoutValue {
  openPanels: string[]
  openPanel: (id: string) => void
  closePanel: (id: string) => void
  togglePanel: (id: string) => void
  resetLayout: () => void
  openMapTab: (map: MapData) => void
  closeMapTab: (folderPath: string | null, fileName: string) => void
  isPanelOpen: (id: string) => boolean
  /** The panels of the right column that go with what is selected (open or not). */
  rightShown: readonly string[]
}

/** What panels inside the dock see. */
export type EditorContextValue = EditorBaseContextValue & DockviewLayoutValue

// ── External store ──────────────────────────────────────────────────────────

export interface EditorStore<T> {
  getSnapshot: () => T
  subscribe: (listener: () => void) => () => void
}

interface MutableEditorStore<T> extends EditorStore<T> {
  set: (value: T) => void
}

export function createEditorStore<T>(initial: T): MutableEditorStore<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe: listener => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    set: next => {
      if (Object.is(next, value)) return
      value = next
      listeners.forEach(l => l())
    },
  }
}

const EditorStoreContext = createContext<EditorStore<EditorContextValue> | null>(null)

/**
 * Holds the latest context value in a store instead of propagating it through React context,
 * so only consumers whose selected slice changed re-render. The store is updated in a layout
 * effect (before paint), then subscribers are notified.
 */
export function EditorProvider({
  value,
  children,
}: {
  value: EditorBaseContextValue
  children: React.ReactNode
}) {
  const [store] = useState(() => createEditorStore<EditorBaseContextValue>(value))
  useLayoutEffect(() => {
    store.set(value)
  }, [store, value])
  return (
    <EditorStoreContext.Provider value={store as unknown as EditorStore<EditorContextValue>}>
      {children}
    </EditorStoreContext.Provider>
  )
}

/**
 * Nested provider that layers extra fields on top of the parent store without
 * subscribing the component that renders it to every parent change.
 */
export function EditorExtensionProvider({
  extension,
  children,
}: {
  extension: DockviewLayoutValue
  children: React.ReactNode
}) {
  const parent = useContext(EditorStoreContext)
  if (!parent) throw new Error('EditorExtensionProvider must be used within EditorProvider')

  const extRef = useRef(extension)
  const listenersRef = useRef(new Set<() => void>())

  const store = useMemo<EditorStore<EditorContextValue>>(() => {
    let cachedParent: EditorContextValue | null = null
    let cachedExt: DockviewLayoutValue | null = null
    let cachedMerged: EditorContextValue | null = null
    const listeners = listenersRef.current
    return {
      getSnapshot: () => {
        const p = parent.getSnapshot()
        const e = extRef.current
        if (!cachedMerged || p !== cachedParent || e !== cachedExt) {
          cachedParent = p
          cachedExt = e
          cachedMerged = { ...p, ...e }
        }
        return cachedMerged
      },
      subscribe: listener => {
        listeners.add(listener)
        const unsubscribeParent = parent.subscribe(listener)
        return () => {
          listeners.delete(listener)
          unsubscribeParent()
        }
      },
    }
  }, [parent])

  useLayoutEffect(() => {
    if (extRef.current === extension) return
    extRef.current = extension
    listenersRef.current.forEach(l => l())
  }, [extension])

  return <EditorStoreContext.Provider value={store}>{children}</EditorStoreContext.Provider>
}

function useEditorStore(): EditorStore<EditorContextValue> {
  const store = useContext(EditorStoreContext)
  if (!store) throw new Error('useEditorContext must be used within EditorProvider')
  return store
}

// ── Consumption ─────────────────────────────────────────────────────────────

export function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false
    if (!Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])) return false
  }
  return true
}

/**
 * Subscribe to a slice of the editor context. The component re-renders only when the
 * selected value changes according to `isEqual` (shallow comparison by default), so
 * selectors may build fresh objects/arrays of context fields.
 */
export function useEditorSelector<S>(
  selector: (ctx: EditorContextValue) => S,
  isEqual: (a: S, b: S) => boolean = shallowEqual
): S {
  const store = useEditorStore()
  const last = useRef<{ selected: S } | null>(null)

  const getSelection = useMemo(() => {
    let hasMemo = false
    let memoSnapshot: EditorContextValue
    let memoSelection: S
    return () => {
      const snapshot = store.getSnapshot()
      if (hasMemo && snapshot === memoSnapshot) return memoSelection
      const next = selector(snapshot)
      hasMemo = true
      memoSnapshot = snapshot
      // Keep the previous reference when the new selection is equal (also across selector changes).
      const prev = last.current
      memoSelection = prev && isEqual(prev.selected, next) ? prev.selected : next
      return memoSelection
    }
  }, [store, selector, isEqual])

  const selected = useSyncExternalStore(store.subscribe, getSelection, getSelection)
  useLayoutEffect(() => {
    last.current = { selected }
  })
  return selected
}

const identity = (ctx: EditorContextValue) => ctx

/** The whole context value. Subscribes to every change - prefer `useEditorSelector`. */
export function useEditorContext(): EditorContextValue {
  return useEditorSelector(identity, Object.is)
}
