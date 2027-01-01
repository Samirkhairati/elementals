import { isPaintTool } from '@/lib/canvasTools'
import type { SelectMode } from '@/lib/sceneSelection'
import type { ImageDrag } from './konva/imageDrag'
import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import type Konva from 'konva'
import { useMapLookPass } from '@/lib/look/useMapLookPass'
import type { ImagePick } from '@/lib/graphicAssets'
import { Stage, Layer as KonvaLayer, Rect, Group } from 'react-konva'
import {
  TilesetData,
  MapData,
  TileSelection,
  ActiveTool,
  PaintMode,
  Pos,
  EntityData,
  ComponentType,
  CollisionShape,
  type PropBag,
} from '@/types/editor'
import { cellSizeOf } from '../../../../../shared/cellKeys'
import { mapLookOf } from '../../../../../shared/sceneTree'
import { useTilesetImages } from '@/hooks/editor/useTilesetImages'
import { useStageShown } from '@/hooks/editor/canvas/useStageShown'
import { useCanvasViewport } from '@/hooks/editor/canvas/useCanvasViewport'
import { useCanvasInteraction } from '@/hooks/editor/canvas/useCanvasInteraction'
import { KonvaTilemapLayer } from './konva/KonvaTilemapLayer'
import { KonvaOverlays } from './konva/KonvaOverlays'
import { drawnAnchor, KonvaEntities, type Visuals } from './konva/KonvaEntities'
import { KonvaGhostEntity } from './konva/KonvaGhostEntity'
import { KonvaEntityResize } from './konva/KonvaEntityResize'
import { KonvaLights } from './konva/KonvaLights'
import { KonvaTileMovement } from './konva/KonvaTileMovement'
import { KonvaTraversal } from './konva/KonvaTraversal'
import { KonvaSounds } from './konva/KonvaSounds'
import { KonvaShadowBodies } from './konva/KonvaShadowBodies'
import { useMapLight } from '@/lib/look/useMapLight'
import { KonvaSightHandles } from './konva/KonvaSightHandles'
import { KonvaCameraLimitHandles } from './konva/KonvaCameraLimitHandles'
import { KonvaNodeAnchor } from './konva/KonvaNodeAnchor'
import { KonvaBodyAnchor } from './konva/KonvaBodyAnchor'
import { KonvaPluginNodes } from './konva/KonvaPluginNodes'
import { usePluginProject } from '@/plugins/pluginProject'
import { ANCHOR_COLORS } from './konva/entityDraw'
import { collisionTargetOf } from '@/lib/areaView'
import { resizedComponent, type ColliderPatch } from '@/lib/entityVisuals'
import { useDrawPlan } from '@/hooks/editor/canvas/useDrawPlan'
import { KonvaGhostImage, KonvaImageItems } from './konva/KonvaImageItems'
import { KonvaShapes } from './konva/KonvaShapes'
import { KonvaMaskEditor } from './konva/KonvaMaskEditor'
import { CanvasContextMenu } from './CanvasContextMenu'
import { CanvasNavigator, type ViewportHandle } from './CanvasNavigator'
import { PendingEntityPlacement } from '@/hooks/editor/useEntityPlacement'
import { hiddenNodeTypes, useCanvasView } from '@/hooks/editor/canvas/canvasView'
import { isBranch, nodeAnchor, ownLook, walk, type BranchNode, type SceneNode } from '../../../../../shared/sceneTree'
import { ARROW_DELTAS, keepsArrows } from '@/lib/imageNudge'
import { nudgePicked, pickHandle } from '@/lib/nudgeTarget'
import { entityView, lockedNode, type SceneIndex } from '@/lib/sceneIndex'
import type { BridgeProps, CameraProps, LightProps, ShadowBodyProps, SightProps, SoundProps } from '../../../../../shared/engine/types'
import { mapPixelSize } from '../../../../../shared/mapSize'
import { contentRect } from '@/lib/canvasExtent'
import { KonvaBoundsHandles } from './konva/KonvaBoundsHandles'
import { isRootedSceneDoc } from '@/lib/sceneDocument'
import { useEditorSelector, type EditorContextValue } from '@/components/editor/layout/EditorContext'
import { useDropShadow } from '@/components/editor/look/DropShadowMenuItem'
import { hasShadow } from '@/lib/look/lookEdit'
import { openEventEditor } from '@/lib/openEventEditor'
import { GRABBING_CURSOR, HAND_CURSOR, TOOL_CURSORS } from '@/lib/toolCursors'
import { useViewActiveRef } from '@/lib/viewActive'
import { lightEdit, timeProfileNow } from '@/lib/timeProfile'

const selectCanvasContext = (c: EditorContextValue) => ({
  spriteAssets: c.spriteAssets,
  setLook: c.setLook,
  cellSize: c.cellSize,
})

interface MapCanvasProps {
  /** The map to draw (its scene tree is `nodes`). */
  activeMap: MapData | null
  /** It is the map being edited (every open tab has a canvas). */
  isActive?: boolean
  /** The canvas is on screen; behind another tab or view it does not draw. */
  isShown?: boolean
  tilesets: TilesetData[]
  tileSelection: TileSelection | null
  setTileSelection: (s: TileSelection | null) => void
  activeTool: ActiveTool
  paintMode: PaintMode
  activeLayerId: string | null
  isPainting: boolean
  setIsPainting: (v: boolean) => void
  paintStartPos: Pos | null
  setPaintStartPos: (v: Pos | null) => void
  handlePaint: (x: number, y: number) => void
  handlePaintBucket: (x: number, y: number) => void
  handleRectangleFill: (start: Pos, end: Pos) => void
  handleCommit: () => void
  selectedEntityId?: string | null
  setSelectedEntityId?: (id: string | null) => void
  /** Moves a node's anchor; `carry` = what it holds moves along. */
  moveEntity?: (id: string, x: number, y: number, carry: boolean) => void
  showGrid?: boolean
  snapToGrid?: boolean
  /** Unused: entities snap with the magnet (`snapToGrid`) like pictures. */
  snapEntityPos?: (rawX: number, rawY: number) => { x: number; y: number }
  pendingPlacement?: PendingEntityPlacement | null
  commitPlacement?: (x: number, y: number) => void
  cancelPlacement?: () => void
  createEntity?: (name: string, x?: number, y?: number, initialComponents?: Partial<Record<ComponentType, PropBag>>) => void
  /** Puts a new node (a plain Node, a placed prefab) on the map. */
  placeNode?: (make: (newId: () => string) => SceneNode) => void
  duplicateEntity?: (id: string) => void
  deleteEntity?: (id: string) => void
  updateComponentProp?: (entityId: string, type: ComponentType, key: string, value: unknown) => void
  /** Batch variant: applies several props in one commit (one undo step / one save). */
  updateComponentProps?: (entityId: string, type: ComponentType, props: PropBag) => void
  /** Pinned: a right-drag samples every selected layer. */
  pinSelection?: boolean
  selectedLayerIds?: readonly string[]
  /** Image layers */
  pendingImage?: ImagePick | null
  commitImagePlacement?: (x: number, y: number) => void
  /** The picture whose resize handles show on the canvas (Images panel › Resize), and what a corner drag applies. */
  resizingImageId?: string | null
  resizeImage?: (layerId: string, imageId: string, change: { scale: number; x: number; y: number }) => void
  cancelImagePlacement?: () => void
  selectedImageId?: string | null
  /** A click on empty canvas while an image layer is active: lets go of the picked pictures. */
  clearImageSelection?: () => void
  pickedImageIds?: readonly string[]
  selectImage?: (layerId: string, imageId: string, mode: SelectMode) => void
  /** A dragged picked set (a group) moves as a whole. */
  moveImages?: (layerId: string, imageIds: readonly string[], dx: number, dy: number) => void
  /** "Place multiple" from the menu of a right-clicked picture, and the keys to show beside it. */
  onPlaceMultiple?: (imageId: string) => void
  placeMultipleKeys?: string
  /** Picking an image of another layer (toolbar lock off) makes that layer the active one. */
  activateLayer?: (layerId: string) => void
  moveImage?: (layerId: string, imageId: string, x: number, y: number) => void
  /** Replaces the shapes of a collision layer (the collision-shape editor); absent on a map tab that is not the active map. */
  setCollisionShapes?: (layerId: string, shapes: readonly CollisionShape[]) => void
  /** Removes an item (tiles item or shape) of the active collision layer. */
  deleteCollisionItem?: (itemId: string) => void
  /** Moves a tiles item of a collision layer by whole tiles (the Move tool). */
  moveCollisionTiles?: (layerId: string, groupId: string, dCol: number, dRow: number, width: number, height: number) => void
  /** Moves everything on a StaticBody by (dx, dy) pixels (its anchor on the map). */
  moveCollisionLayer?: (layerId: string, dx: number, dy: number) => void
  /** The bounds handles (while the map itself is selected): edges in tiles, keeping every painted cell. */
  setMapBounds?: (edges: { left: number; top: number; right: number; bottom: number }) => void
}

/** The sprite hosts that are not inside another one of the list (picking a host's handles covers the hosts inside it). */
function outermostHosts(hosts: readonly BranchNode[], index: SceneIndex): BranchNode[] {
  const ids = new Set(hosts.map((h) => h.id))
  return hosts.filter((h) => !index.byId.get(h.id)?.ancestors.some((a) => ids.has(a.id)))
}

export function MapCanvas({
  isActive = true,
  isShown = true,
  activeMap,
  tilesets,
  tileSelection,
  setTileSelection,
  activeTool,
  paintMode,
  activeLayerId,
  isPainting,
  setIsPainting,
  paintStartPos: _paintStartPos,
  setPaintStartPos,
  handlePaint,
  handlePaintBucket,
  handleRectangleFill,
  handleCommit,
  selectedEntityId = null,
  setSelectedEntityId,
  moveEntity,
  showGrid = true,
  snapToGrid = true,
  pendingPlacement = null,
  commitPlacement,
  cancelPlacement,
  createEntity,
  placeNode,
  duplicateEntity,
  deleteEntity,
  updateComponentProp,
  updateComponentProps,
  pinSelection = false,
  selectedLayerIds = [],
  pendingImage = null,
  commitImagePlacement,
  resizingImageId = null,
  resizeImage,
  cancelImagePlacement,
  selectedImageId = null,
  clearImageSelection,
  pickedImageIds,
  selectImage,
  moveImages,
  onPlaceMultiple,
  placeMultipleKeys,
  activateLayer,
  moveImage,
  setCollisionShapes,
  deleteCollisionItem,
  moveCollisionTiles,
  moveCollisionLayer,
  setMapBounds,
}: MapCanvasProps) {
  // Preload and cache tileset image textures
  const images = useTilesetImages(tilesets)
  const { spriteAssets, setLook, cellSize: brushSize } = useEditorSelector(selectCanvasContext)
  const dropShadow = useDropShadow()
  const view = useCanvasView()
  // The scene tree: the index, and what draws in which order (computed once per tree, see useDrawPlan).
  const { index, segments, entities } = useDrawPlan(activeMap?.nodes, hiddenNodeTypes(view), [selectedEntityId, activeLayerId, selectedImageId])

  // The cells the tools count in: the active layer's own, or the brush size picked for a Scatter node's area (lib/scatterPaint.ts).
  const paintsArea = index.byId.get(activeLayerId ?? '')?.node.type === 'scatter'
  const toolCell = paintsArea ? (brushSize ?? 32) : cellSizeOf(index.byId.get(activeLayerId ?? '')?.node)

  // Viewport, zoom, pan, and stage coordinate translation
  const {
    containerRef,
    stageRef,
    dimensions,
    isPanningRef,
    isZoomingRef,
    handleWheel,
    startPan,
    movePan,
    endPan,
    getTileCoordsFromPointer,
    centerMap,
    viewStore,
    zoomTo,
    zoomBy,
    panToWorld,
    shiftBy,
  } = useCanvasViewport({ activeMap })
  useStageShown(stageRef, isShown, !!activeMap)
  const viewportHandle = useMemo<ViewportHandle>(
    () => ({ viewStore, zoomTo, zoomBy, panToWorld, reset: centerMap }),
    [viewStore, zoomTo, zoomBy, panToWorld, centerMap]
  )

  // Tools, painting, eraser, bucket, rectangle fill, copy/sampler, placement, context menu
  const {
    canvasHoverStore,
    canvasCopyStart,
    canvasCopyCurrent,
    rectStart,
    rectCurrent,
    isSpaceDown,
    isPanning,
    stagePointerPos,
    placementAxis,
    contextMenuState,
    closeContextMenu,
    sampleSingleTile,
    handleRightClickEntity,
    handleStageMouseDown,
    handleStageMouseMove,
  } = useCanvasInteraction({
    activeMap,
    index,
    activeTool,
    paintMode,
    activeLayerId,
    toolCell,
    isPainting,
    setIsPainting,
    setPaintStartPos,
    setTileSelection,
    handlePaint,
    handlePaintBucket,
    handleRectangleFill,
    handleCommit,
    getTileCoordsFromPointer,
    isPanningRef,
    isZoomingRef,
    startPan,
    movePan,
    endPan,
    stageRef,
    pendingPlacement,
    commitPlacement,
    cancelPlacement,
    snapToGrid,
    selectedEntityId,
    setSelectedEntityId,
    pinSelection,
    selectedLayerIds,
    pendingImage,
    spriteAssets,
    commitImagePlacement,
    cancelImagePlacement,
    clearImageSelection,
  })

  const entityVisuals = useRef<Visuals>({ hoverId: null, dragId: null, dragX: 0, dragY: 0 })
  // The image being dragged, drawn at the mouse by the image layer itself (see KonvaImageItems).
  const imageDrag = useRef<ImageDrag | null>(null)
  // While a Node or an entity is dragged, the pictures and entities inside it are drawn moved by the same amount.
  const carryIndex = useRef(index)
  useEffect(() => {
    carryIndex.current = index
  }, [index])
  const carried = useRef<{ id: string; entities: ReadonlySet<string>; layers: ReadonlySet<string>; pictures: readonly string[] } | null>(null)
  // `self`: the node itself is drawn moved too (a placed prefab dragged by one of its sprites, not by its own handle).
  const onCarry = useCallback((id: string | null, dx: number, dy: number, self = false) => {
    if (id === null) {
      carried.current = null
      entityVisuals.current.carry = null
      if (imageDrag.current?.id === '') imageDrag.current = null
      return
    }
    if (carried.current?.id !== id) {
      const node = carryIndex.current.byId.get(id)?.node
      const inside = node ? walk([node]).slice(self ? 0 : 1).map((e) => e.node) : []
      carried.current = {
        id,
        // With `self` the node is in it whatever its type (a plain Node's anchor is drawn moved too).
        entities: new Set([...(self ? [id] : []), ...inside.filter((n) => n.type === 'entity').map((n) => n.id)]),
        // StaticBodies, and TileMaps keeping offset cells (they travel with their Node, shared/sceneCells.ts).
        layers: new Set(inside.filter((n) => n.type === 'collision' || n.type === 'scatter' || (n.type === 'tile' && !!n.cellAnchor)).map((n) => n.id)),
        pictures: inside.filter((n) => n.type === 'picture').map((n) => n.id),
      }
    }
    const { entities: ids, layers, pictures } = carried.current
    entityVisuals.current.carry = ids.size || layers.size ? { ids, layers, dx, dy } : null
    // An empty id: no picture of its own is dragged, only these move along (the StaticBodies' painted tiles too).
    if (pictures.length || layers.size) imageDrag.current = { id: '', x: 0, y: 0, along: { ids: [...pictures, ...layers], dx, dy } }
  }, [])

  const activeLayer = useMemo(() => index.byId.get(activeLayerId ?? '')?.node ?? null, [index, activeLayerId])
  const plugins = usePluginProject()
  // A sprite of a placed prefab drags its whole prefab (what it holds moves along).
  const movePrefabNode = useCallback((id: string, x: number, y: number) => moveEntity?.(id, x, y, true), [moveEntity])
  // The StaticBody, or the entity's Area, the collision tools work on.
  const collisionTarget = useMemo(() => collisionTargetOf(index, activeLayerId, activeMap?.width ?? 0), [index, activeLayerId, activeMap?.width])
  // A Node is the "image layer" of the sprites inside it: while it is active they can be picked and placed.
  const activeImageLayer = activeLayer && isBranch(activeLayer) ? activeLayer : null
  const isImageLayerActive = activeImageLayer !== null
  const anchorOnly = activeTool === 'anchor'
  const handTool = activeTool === 'hand'
  // Entity placement and image placement both need clicks to land on the map, not on pictures.
  const placingAnything = !!pendingImage || !!pendingPlacement

  // Arrow keys move the handle clicked last (a Shadow Body's foot, a lamp, a mask's part: lib/nudgeTarget.ts), else, with Move,
  // the selected entity or Node: one pixel (Shift: a tile), carrying what it holds. A picked picture has its own nudge
  // (useImageItems) and so do collision shapes and bodies (KonvaShapes, which stops the key).
  const nudge = useRef({ index, activeTool, selectedEntityId, activeLayer, selectedImageId, placingAnything, moveEntity })
  nudge.current = { index, activeTool, selectedEntityId, activeLayer, selectedImageId, placingAnything, moveEntity }
  const shownRef = useViewActiveRef()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!shownRef.current) return
      const delta = ARROW_DELTAS[e.key]
      const n = nudge.current
      if (!delta || e.ctrlKey || e.metaKey || e.altKey || n.placingAnything) return
      if (keepsArrows(e.target)) return
      const step = e.shiftKey ? 32 : 1
      if (nudgePicked(delta.dx * step, delta.dy * step)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (n.activeTool !== 'move' || !n.moveEntity) return
      if (n.selectedImageId && n.index.byId.get(n.selectedImageId)?.node.type === 'picture') return
      const id = n.selectedEntityId ?? (n.activeLayer?.type === 'group' ? n.activeLayer.id : null)
      const node = id ? n.index.byId.get(id)?.node : undefined
      const at = node ? nodeAnchor(node) : null
      if (!node || !at || lockedNode(n.index, node.id)) return
      e.preventDefault()
      n.moveEntity(node.id, at.x + delta.dx * step, at.y + delta.dy * step, true)
    }
    // Before the pictures' own nudge: a picked handle takes the key.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [shownRef])
  // A click on the map takes the keyboard away from a field or slider of a panel (Konva keeps the focus where it was), so the
  // arrow keys move what was clicked; the handle picked before is let go, the one under the mouse picks itself.
  const takeKeys = useCallback(() => {
    const el = document.activeElement
    if (el instanceof HTMLElement && el !== document.body && !containerRef.current?.contains(el)) el.blur()
    pickHandle(null)
  }, [containerRef])
  // With Move every sprite can be picked: a click takes the Node it sits in, or the sprite itself with the toolbar lock off
  // (never while painting: the brush wins).
  const otherImageLayers = useMemo(
    () => (!placingAnything && activeTool === 'move' ? outermostHosts(index.spriteHosts, index) : []),
    [placingAnything, activeTool, index]
  )

  // The selected node's box gets resize handles (see KonvaEntityResize) once it has one: its StaticBody's, else (a
  // trigger zone) its Area's. A Node without either has only its anchor.
  const resizableEntity = useMemo(() => {
    const entity = !placingAnything ? entities.find((e) => e.id === selectedEntityId) : undefined
    // Entities listed here are the shown ones (the node and every group above it are visible).
    // Several Areas, or one of tiles or shapes, are edited as the Area itself (the box around them is not resized).
    const box = resizedComponent(entity?.components)
    return entity && box && !entity.components[box]?.areas ? entity : null
  }, [placingAnything, entities, selectedEntityId])
  const handleResizeEntity = useCallback(
    (entityId: string, patch: ColliderPatch) => {
      const node = index.byId.get(entityId)?.node
      const box = node?.type === 'entity' ? resizedComponent(entityView(node).components) : undefined
      if (!box) return
      const props: PropBag = { ...patch }
      if (updateComponentProps) updateComponentProps(entityId, box, props)
      else for (const [key, value] of Object.entries(props)) updateComponentProp?.(entityId, box, key, value)
    },
    [index, updateComponentProps, updateComponentProp]
  )

  const handleBridgeChange = useCallback(
    (entityId: string, patch: Partial<BridgeProps>) => updateComponentProps?.(entityId, 'Bridge', patch as unknown as PropBag),
    [updateComponentProps]
  )

  // The selected node's Sight gets handles (range, spread, width, the eye) with the node tools (Move, Anchor), see KonvaSightHandles.
  const sightEntity = useMemo(() => {
    if (placingAnything || (activeTool !== 'move' && activeTool !== 'anchor') || !selectedEntityId || lockedNode(index, selectedEntityId)) return null
    const entity = entities.find((e) => e.id === selectedEntityId)
    return entity?.components.Sight ? entity : null
  }, [placingAnything, activeTool, entities, selectedEntityId, index])
  const handleSightChange = useCallback(
    (entityId: string, patch: Partial<SightProps>) => updateComponentProps?.(entityId, 'Sight', patch as unknown as PropBag),
    [updateComponentProps]
  )
  // Likewise its Camera's limits: a box of tiles moved and resized by handles (KonvaCameraLimitHandles).
  const cameraEntity = useMemo(() => {
    if (placingAnything || (activeTool !== 'move' && activeTool !== 'anchor') || !selectedEntityId || lockedNode(index, selectedEntityId)) return null
    const entity = entities.find((e) => e.id === selectedEntityId)
    return entity?.components.Camera ? entity : null
  }, [placingAnything, activeTool, entities, selectedEntityId, index])
  const handleCameraChange = useCallback(
    (entityId: string, patch: Partial<CameraProps>) => updateComponentProps?.(entityId, 'Camera', patch as unknown as PropBag),
    [updateComponentProps]
  )
  // And its Shadow Body: wall, roof, width and foot (KonvaShadowBodies, which draws every body's shadow on the ground too).
  const shadowBodyEntity = useMemo(() => {
    if (placingAnything || (activeTool !== 'move' && activeTool !== 'anchor') || !selectedEntityId || lockedNode(index, selectedEntityId)) return null
    const entity = entities.find((e) => e.id === selectedEntityId)
    return entity?.components.ShadowBody ? entity : null
  }, [placingAnything, activeTool, entities, selectedEntityId, index])
  const handleShadowBodyChange = useCallback(
    (entityId: string, patch: Partial<ShadowBodyProps>) => updateComponentProps?.(entityId, 'ShadowBody', patch as unknown as PropBag),
    [updateComponentProps]
  )

  // And its Light: a lamp's foot, bulb, reach and cone, or the sun's arrow (KonvaLights).
  const lightEntity = useMemo(() => {
    if (placingAnything || (activeTool !== 'move' && activeTool !== 'anchor') || !selectedEntityId || lockedNode(index, selectedEntityId)) return null
    const entity = entities.find((e) => e.id === selectedEntityId)
    return entity?.components.Light ? entity : null
  }, [placingAnything, activeTool, entities, selectedEntityId, index])
  const handleLightChange = useCallback(
    (entityId: string, patch: Partial<LightProps>) => updateComponentProps?.(entityId, 'Light', lightEdit(entities.find((e) => e.id === entityId)?.components.Light, timeProfileNow(), patch)),
    [updateComponentProps, entities]
  )

  // And its Sound: where it comes from and how far it is heard (KonvaSounds).
  const soundEntity = useMemo(() => {
    if (placingAnything || (activeTool !== 'move' && activeTool !== 'anchor') || !selectedEntityId || lockedNode(index, selectedEntityId)) return null
    const entity = entities.find((e) => e.id === selectedEntityId)
    return entity?.components.Sound ? entity : null
  }, [placingAnything, activeTool, entities, selectedEntityId, index])
  const handleSoundChange = useCallback((entityId: string, patch: Partial<SoundProps>) => updateComponentProps?.(entityId, 'Sound', patch as PropBag), [updateComponentProps])

  // The map's real size: pixels when it is not a whole number of tiles (the tile grid covers it).
  const mapPx = activeMap ? mapPixelSize(activeMap) : { width: 0, height: 0 }
  const mapWidthPx = mapPx.width
  const mapHeightPx = mapPx.height

  // The map's light: shadows, lamps, god rays (lib/look/mapLight.ts).
  const drawnAt = useRef((e: EntityData) => drawnAnchor(entityVisuals.current, e.id, e.x, e.y))
  const light = useMapLight(index, entities, spriteAssets, drawnAt, view.light, isActive, { tilesets: images, mapWidth: activeMap?.width ?? 0 })

  // The map's look: graded after the content layer draws; redrawn when the look or the view of looks changes.
  const contentLayerRef = useRef<Konva.Layer>(null)
  const aboveLookRef = useRef<Konva.Group>(null)
  const belowLook = segments.filter((s) => s.bare)
  useMapLookPass(contentLayerRef, activeMap ? mapLookOf(index.nodes) : undefined, mapWidthPx, mapHeightPx, light, { aboveRef: aboveLookRef, partly: belowLook.length > 0, shown: isShown })

  return (
    <>
      <div
        ref={containerRef}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDownCapture={takeKeys}
        className="flex-1 overflow-hidden relative min-w-0 min-h-0 bg-[#1a1a1a]"
        // The tool's cursor (lib/toolCursors); what is under the pointer can set its own on the stage (move, resize...).
        style={{ cursor: isPanning ? GRABBING_CURSOR : isSpaceDown || handTool ? HAND_CURSOR : pendingPlacement || pendingImage ? 'crosshair' : TOOL_CURSORS[activeTool] }}
      >
        {activeMap ? (
          <Stage
            ref={stageRef}
            // its own container div: inherits the tool's cursor from the wrapper (index.css), where a hovered handle sets its own
            className="ed-stage"
            width={dimensions.width || 1}
            height={dimensions.height || 1}
            onWheel={handleWheel}
            onMouseDown={handleStageMouseDown}
            onMouseMove={handleStageMouseMove}
          >
            {/* The map content: graded with the map's look (when it has one) right after it draws, see lookMapPass.
                While a prefab, entity or picture is being placed neither layer listens, so every click lands on the stage and places it. */}
            <KonvaLayer ref={contentLayerRef} listening={!placingAnything}>
              {/* Map background */}
              <Rect
                x={0}
                y={0}
                width={mapWidthPx}
                height={mapHeightPx}
                fill="#222222"
                shadowColor="black"
                shadowBlur={10}
                shadowOpacity={0.5}
                listening={false}
              />

              {/* The tree in draw order: runs of layers and runs of entities, each where it sits in the tree.
                  What lies below the map's Look is a group of its own: the look leaves it alone.
                  "Clip to map" (top toolbar) only hides what is drawn past the map's edge; handles and overlays stay. */}
              {[belowLook, segments.filter((s) => !s.bare)].map((part, i) => (
                <Group
                  key={i === 0 ? 'below-look' : 'above-look'}
                  ref={i === 0 ? undefined : aboveLookRef}
                  clipX={view.clip ? 0 : undefined}
                  clipY={view.clip ? 0 : undefined}
                  clipWidth={view.clip ? mapWidthPx : undefined}
                  clipHeight={view.clip ? mapHeightPx : undefined}
                >
                  {part.map((seg) =>
                    seg.kind === 'layers' ? (
                      <KonvaTilemapLayer
                        key={seg.key}
                        layers={seg.layers}
                        images={images}
                        activeMap={activeMap}
                        spriteAssets={spriteAssets}
                        dragRef={imageDrag}
                      />
                    ) : (
                      <KonvaEntities
                        key={seg.key}
                        part="sprites"
                        visuals={entityVisuals}
                        entities={seg.entities as unknown as EntityData[]}
                        selectedEntityId={selectedEntityId}
                        setSelectedEntityId={setSelectedEntityId || (() => {})}
                        moveEntity={moveEntity || (() => {})}
                        activeMap={activeMap}
                        snapToGrid={snapToGrid}
                        onRightClickEntity={handleRightClickEntity}
                        spriteAssets={spriteAssets}
                        view={view}
                        onOpenEvent={openEventEditor}
                      />
                    )
                  )}
                </Group>
              ))}
            </KonvaLayer>

            {/* Grid, handles and overlays: above the map content and never graded by the map's look */}
            <KonvaLayer listening={!placingAnything}>
              {/* Grid and tool previews */}
              <KonvaOverlays
                activeMap={activeMap}
                activeTool={activeTool}
                tileSelection={tileSelection}
                canvasHoverStore={canvasHoverStore}
                canvasCopyStart={canvasCopyStart}
                canvasCopyCurrent={canvasCopyCurrent}
                rectStart={rectStart}
                rectCurrent={rectCurrent}
                showGrid={showGrid}
                cellSize={toolCell}
                marksArea={paintsArea}
                paintingEnabled={!isImageLayerActive && isPaintTool(activeTool)}
              />

              {view.movement && segments.map((seg) => (seg.kind === 'layers' ? <KonvaTileMovement key={seg.key} layers={seg.layers} activeMap={activeMap} /> : null))}

              {/* Pick / drag handles of the active image layer (above the art; the entities' own handles are above these) */}
              <KonvaImageItems
                index={index}
                layer={activeImageLayer && (index.byId.get(activeImageLayer.id)?.node as typeof activeImageLayer | undefined ?? activeImageLayer)}
                otherLayers={otherImageLayers}
                othersAsNodes={view.lockImages}
                activateLayer={activateLayer}
                selectedImageId={selectedImageId}
                pickedImageIds={pickedImageIds}
                selectImage={selectImage}
                moveImages={moveImages}
                moveImage={moveImage || (() => {})}
                snapToGrid={snapToGrid}
                spriteAssets={spriteAssets}
                placing={placingAnything || anchorOnly}
                dragRef={imageDrag}
                resizingImageId={resizingImageId}
                resizeImage={resizeImage}
                moveNode={moveEntity ? movePrefabNode : undefined}
                onCarry={onCarry}
              />

              {/* What the entities listen to (picking, dragging, right-click): above the picture handles, so an entity over a picture is the one you get */}
              <KonvaEntities
                part="hits"
                index={index}
                selectedImageId={selectedImageId}
                visuals={entityVisuals}
                onCarry={onCarry}
                anchorOnly={anchorOnly}
                entities={entities}
                selectedEntityId={selectedEntityId}
                setSelectedEntityId={setSelectedEntityId || (() => {})}
                moveEntity={moveEntity || (() => {})}
                activeMap={activeMap}
                snapToGrid={snapToGrid}
                onRightClickEntity={handleRightClickEntity}
                spriteAssets={spriteAssets}
                view={view}
                onOpenEvent={openEventEditor}
              />

              {/* A plugin's node types (Fireflies...): their boxes; a click picks one, Move drags the picked one */}
              <KonvaPluginNodes
                index={index}
                enabledPlugins={plugins.loaded ? plugins.project.enabled : undefined}
                activeId={activeLayerId}
                select={activateLayer || (() => {})}
                moveNode={moveEntity || (() => {})}
                snapToGrid={snapToGrid}
                placing={placingAnything}
              />

              {/* The anchor of the active plain Node: drag it to move the Node (Alt: the anchor only) */}
              <KonvaNodeAnchor
                node={!placingAnything && activeLayer?.type === 'group' ? activeLayer : null}
                locked={!!activeLayer && lockedNode(index, activeLayer.id)}
                snapToGrid={snapToGrid}
                moveNode={moveEntity || (() => {})}
                onCarry={onCarry}
                anchorOnly={anchorOnly}
                visuals={entityVisuals}
              />

              {/* Climbable walls and bridges; the selected bridge's edges are changed by their badges */}
              <KonvaTraversal
                entities={entities}
                index={index}
                map={activeMap}
                shown={view.movement}
                selectedId={selectedEntityId}
                editing={resizableEntity !== null}
                visuals={entityVisuals}
                onChange={handleBridgeChange}
              />

              {/* The selected entity's area with its resize handles (above the entities' own handles, so a handle wins) */}
              <KonvaEntityResize entity={resizableEntity} snapToGrid={snapToGrid} onResize={handleResizeEntity} />

              {/* The selected Shadow Body and the selected Light with their handles (their shadows and light are drawn with the map) */}
              <KonvaShadowBodies editing={shadowBodyEntity} snapToGrid={snapToGrid} visuals={entityVisuals} onChange={handleShadowBodyChange} />
              <KonvaLights editing={lightEntity} snapToGrid={snapToGrid} visuals={entityVisuals} onChange={handleLightChange} />

              {/* How far the selected Sound is heard, with its handles */}
              <KonvaSounds editing={soundEntity} snapToGrid={snapToGrid} visuals={entityVisuals} onChange={handleSoundChange} />

              {/* The selected Sight's handles: range, spread, width and the eye (above everything else that can be grabbed) */}
              <KonvaSightHandles entity={sightEntity} snapToGrid={snapToGrid} onChange={handleSightChange} />

              {/* The selected Camera's limits: a box of tiles with corner, edge and move handles */}
              <KonvaCameraLimitHandles entity={cameraEntity} mapPx={mapPx} onChange={handleCameraChange} />

              {/* The map's bounds (what the game gets) on the infinite canvas; handles while the map itself is selected (a plain
                  scene's stage has no bounds to move: it is not a level) */}
              <KonvaBoundsHandles
                width={activeMap.width}
                height={activeMap.height}
                editable={!placingAnything && !activeLayerId && !selectedEntityId && !isRootedSceneDoc(activeMap) && (activeTool === 'move' || activeTool === 'anchor')}
                onChange={setMapBounds}
                onShift={shiftBy}
              />

              {/* Entity areas, selection, badges and labels stay on top of every layer so they remain readable */}
              <KonvaEntities
                part="overlays"
                visuals={entityVisuals}
                entities={entities}
                selectedEntityId={selectedEntityId}
                setSelectedEntityId={setSelectedEntityId || (() => {})}
                moveEntity={moveEntity || (() => {})}
                activeMap={activeMap}
                snapToGrid={snapToGrid}
                spriteAssets={spriteAssets}
                view={view}
              />

              {/* Collision shapes of the collision layers, and their editor while one is active with a shape tool: Move, Edit points, Pen (or an entity's polygon collider is drawn) */}
              <KonvaShapes
                index={index}
                activeLayerId={activeLayerId}
                entities={entities}
                selectedEntityId={selectedEntityId}
                mapWidth={activeMap.width}
                mapHeight={activeMap.height}
                tool={activeTool}
                enabled={!!setCollisionShapes}
                placing={placingAnything}
                setShapes={setCollisionShapes}
                deleteItem={deleteCollisionItem}
                moveTiles={moveCollisionTiles && ((layerId, groupId, dCol, dRow) => moveCollisionTiles(layerId, groupId, dCol, dRow, activeMap.width, activeMap.height))}
                updateComponentProps={updateComponentProps}
                moveLayer={moveCollisionLayer}
                snapToGrid={snapToGrid}
                visuals={entityVisuals}
              />

              {/* The active StaticBody's move handle (Move tool): drags all its shapes and tiles together */}
              <KonvaBodyAnchor
                layer={!placingAnything && !selectedEntityId && activeTool === 'move' ? collisionTarget : null}
                color={activeLayer?.type === 'area' ? ANCHOR_COLORS.area : activeLayer?.type === 'scatter' ? ANCHOR_COLORS.scatter : undefined}
                mapWidth={activeMap.width}
                snapToGrid={snapToGrid}
                locked={!!activeLayer && lockedNode(index, activeLayer.id)}
                move={moveCollisionLayer || (() => {})}
              />

              {/* Handles of the look mask component being edited in the Look panel (brush components paint here) */}
              <KonvaMaskEditor nodes={activeMap.nodes} spriteAssets={spriteAssets} viewStore={viewStore} setLook={setLook} />

              {/* The image waiting to be placed follows the mouse, snapped (or not) exactly like the placement */}
              <KonvaGhostImage
                pending={pendingImage && isImageLayerActive ? pendingImage : null}
                pointerPos={stagePointerPos}
                snapToGrid={snapToGrid}
                spriteAssets={spriteAssets}
                axis={placementAxis}
              />

              {/* Ghost entity preview during placement mode */}
              <KonvaGhostEntity
                pendingPlacement={pendingPlacement}
                pointerPos={stagePointerPos}
                snapToGrid={snapToGrid}
                spriteAssets={spriteAssets}
              />

              {/* The Hand tool: one cover over everything, so a drag anywhere pans (the stage's mouse-down starts the pan) */}
              {handTool && <Rect name="hand-cover" x={-100000} y={-100000} width={200000} height={200000} fill="rgba(0,0,0,0)" />}
            </KonvaLayer>
          </Stage>
        ) : (
          <div className="h-full w-full flex items-center justify-center text-muted-foreground font-mono text-xs tracking-wider opacity-50">
            Select or create a map to start editing
          </div>
        )}

        {activeMap && (
          <CanvasNavigator
            viewport={viewportHandle}
            dimensions={dimensions}
            mapWidth={activeMap.width}
            mapHeight={activeMap.height}
            content={contentRect(activeMap)}
            nodes={activeMap.nodes}
            images={images}
            assets={spriteAssets}
          />
        )}
      </div>

      <CanvasContextMenu
        menuState={contextMenuState}
        onClose={closeContextMenu}
        onCreateEntity={(name, x, y, comps) => createEntity?.(name, x, y, comps)}
        onPlaceNode={placeNode}
        onDuplicateEntity={duplicateEntity}
        onDeleteEntity={deleteEntity}
        onSampleTile={sampleSingleTile}
        onPlaceMultiple={onPlaceMultiple}
        pictureShadow={(imageId) => {
          const entry = index.byId.get(imageId)
          const layer = entry && [...entry.ancestors].reverse().find(isBranch)
          if (!entry || entry.node.type !== 'picture' || !layer) return null
          return { has: hasShadow(ownLook(entry.node)), add: () => dropShadow({ kind: 'picture', layerId: layer.id, imageId }) }
        }}
        placeMultipleKeys={placeMultipleKeys}
        snapToGrid={snapToGrid}
      />
    </>
  )
}
