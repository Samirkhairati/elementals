import { isPaintTool } from '@/lib/canvasTools'
import { useState, useRef, useEffect, useCallback } from 'react'
import { createValueStore } from '@/lib/valueStore'
import type { ImagePick } from '@/lib/graphicAssets'
import { flippedItemBounds } from '@/lib/imageItems'
import { snapPicture } from '@/lib/imageSnap'
import { entityAreaLocal } from '@/lib/entityVisuals'
import { snapEntityAnchor } from '@/lib/entitySnap'
import { applyAxisLock, type Axis, type AxisLock } from '@/lib/axisLock'
import type { SpriteAssetInfo } from '../../../../../shared/engine/types'
import Konva from 'konva'
import {
  MapData,
  TileSelection,
  ActiveTool,
  PaintMode,
  Pos,
  EntityData,
  type PropBag,
} from '@/types/editor'
import { getBoundingBox } from '@/components/editor/canvas/canvasUtils'
import { sampleSelection, sampledLayers } from '@/lib/layerSelection'
import { lockedNode, shown, type SceneIndex } from '@/lib/sceneIndex'
import { isBranch, isDataLayer, type DataLayerNode } from '../../../../../shared/sceneTree'
import { TileCoords } from './useCanvasViewport'
import { PendingEntityPlacement, placementComponents } from '@/hooks/editor/useEntityPlacement'
import {
  CanvasContextMenuState,
} from '@/components/editor/canvas/CanvasContextMenu'
import { useViewActiveRef } from '@/lib/viewActive'
import { polygonEditStore } from '@/lib/polygonEditStore'
import { cellAt, cellSizeOf } from '../../../../../shared/cellKeys'

/** Tools that paint between the cell pressed and the cell let go (the rectangle fill and Godot's Line). */
const isDragFill = (tool: string) => tool === 'rectangle' || tool === 'line'

const samePos = (a: Pos | null, b: Pos | null): boolean => a === b || (!!a && !!b && a.x === b.x && a.y === b.y)

interface UseCanvasInteractionProps {
  activeMap: MapData | null
  /** The scene tree's index: layers, and what is hidden or locked. */
  index: SceneIndex
  activeTool: ActiveTool
  paintMode: PaintMode
  activeLayerId: string | null
  /** The size of the cells the tools count in, in pixels (default: the active layer's own). */
  toolCell?: number
  isPainting: boolean
  setIsPainting: (v: boolean) => void
  setPaintStartPos: (v: Pos | null) => void
  setTileSelection: (s: TileSelection | null) => void
  handlePaint: (x: number, y: number, from?: { x: number; y: number }) => void
  handlePaintBucket: (x: number, y: number) => void
  handleRectangleFill: (start: Pos, end: Pos) => void
  handleCommit: () => void
  /** `cell`: the size of the cells to count in (default 32). */
  getTileCoordsFromPointer: (cell?: number) => TileCoords | null
  isPanningRef: React.MutableRefObject<boolean>
  isZoomingRef: React.MutableRefObject<boolean>
  startPan: (clientX: number, clientY: number) => void
  movePan: (clientX: number, clientY: number) => void
  endPan: () => void
  stageRef?: React.RefObject<Konva.Stage | null>
  pendingPlacement?: PendingEntityPlacement | null
  commitPlacement?: (x: number, y: number) => void
  cancelPlacement?: () => void
  snapToGrid?: boolean
  selectedEntityId?: string | null
  setSelectedEntityId?: (id: string | null) => void
  /** Pinned: a right-drag samples every selected layer instead of only the active one. */
  pinSelection?: boolean
  /** Layers added with Ctrl/Cmd+click, on top of the active layer. */
  selectedLayerIds?: readonly string[]
  /** Image layers: a sprite waiting to be dropped, where the next click puts it, and how a click on empty canvas deselects. */
  pendingImage?: ImagePick | null
  /** Pictures known to the editor: the pending image's size decides where its snapped anchor goes. */
  spriteAssets?: Record<string, SpriteAssetInfo>
  commitImagePlacement?: (x: number, y: number) => void
  cancelImagePlacement?: () => void
  clearImageSelection?: () => void
}

/** True for the pick/drag handle of a picture on an image layer (see KonvaImageItems). */
type NodeLike = { name(): string; getParent(): NodeLike | null; getAttr?(name: string): unknown }
export function isPictureHandle(node: NodeLike | null): boolean {
  for (let n: NodeLike | null = node; n; n = n.getParent()) if (n.name() === 'image-handle') return true
  return false
}

/** The id of the picture whose handle this node is (or is drawn inside), if any. */
export function pictureHandleId(node: NodeLike | null): string | null {
  for (let n: NodeLike | null = node; n; n = n.getParent()) {
    if (n.name() === 'image-handle') {
      const id = n.getAttr?.('imageId')
      return typeof id === 'string' ? id : null
    }
  }
  return null
}

/** The Shift lock to continue from: the current one, or (Shift just went down) one that starts at the last placed picture, so the next one lines up with it. */
function lockToContinue(lock: AxisLock | null, lastPlaced: { x: number; y: number } | null, shift: boolean): AxisLock | null {
  if (!shift || lock || !lastPlaced) return lock
  return { originX: lastPlaced.x, originY: lastPlaced.y, axis: null }
}

export function useCanvasInteraction({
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
  pendingPlacement = null,
  commitPlacement,
  cancelPlacement,
  snapToGrid = true,
  selectedEntityId = null,
  setSelectedEntityId,
  pinSelection = false,
  selectedLayerIds = [],
  pendingImage = null,
  spriteAssets,
  commitImagePlacement,
  cancelImagePlacement,
  clearImageSelection,
}: UseCanvasInteractionProps) {
  // The hovered cell changes on almost every mouse move when zoomed out: a store, read only by the brush highlight
  const [canvasHoverStore] = useState(() => createValueStore<Pos | null>(null, samePos))
  const [canvasCopyStart, setCanvasCopyStart] = useState<Pos | null>(null)
  const [canvasCopyCurrent, setCanvasCopyCurrent] = useState<Pos | null>(null)
  const [rectStart, setRectStart] = useState<Pos | null>(null)
  const [rectCurrent, setRectCurrent] = useState<Pos | null>(null)
  const [isSpaceDown, setIsSpaceDown] = useState(false)
  const [isPanning, setIsPanning] = useState(false)
  const [stagePointerPos, setStagePointerPos] = useState<{ x: number; y: number } | null>(null)
  /** Placing a picture with Shift held: where Shift went down and which axis the pointer chose (see lib/axisLock). */
  const placementLockRef = useRef<AxisLock | null>(null)
  const [placementAxis, setPlacementAxis] = useState<Axis | null>(null)
  /** Where the last picture of this placement went: a new Shift lock starts there, so the next one lines up with it. */
  const lastPlacedRef = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!pendingImage) lastPlacedRef.current = null
  }, [pendingImage])
  const [contextMenuState, setContextMenuState] = useState<CanvasContextMenuState>({
    isOpen: false,
    x: 0,
    y: 0,
    target: null,
  })

  const isSpaceDownRef = useRef(false)
  const rightClickRef = useRef<{
    clientX: number
    clientY: number
    /** The cell pressed, in the active layer's cells. */
    tileX: number
    tileY: number
    /** The pixel under the pointer in map space (a free entity is created exactly there). */
    worldX?: number
    worldY?: number
    isEntity: boolean
    entity?: EntityData
    /** The picture under the pointer when the right button went down (its menu offers "Place multiple"). */
    pictureId?: string
  } | null>(null)
  const isRightDraggingRef = useRef(false)
  // The current press is Shift + left button standing in for the right button.
  const shiftSecondaryRef = useRef(false)

  // ── Keyboard Listeners for Spacebar Pan Mode ─────────────────────────────
  const shownRef = useViewActiveRef()
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!shownRef.current) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return
      }
      if (e.code === 'Space' && !e.repeat) {
        setIsSpaceDown(true)
        isSpaceDownRef.current = true
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpaceDown(false)
        isSpaceDownRef.current = false
        if (isPanningRef.current) {
          endPan()
          setIsPanning(false)
        }
      }
    }

    const handleBlur = () => {
      setIsSpaceDown(false)
      isSpaceDownRef.current = false
      if (isPanningRef.current) {
        endPan()
        setIsPanning(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [endPan, isPanningRef, shownRef])

  // ── Sync Refs for Listeners ──────────────────────────────────────────────
  const isPaintingRef = useRef(isPainting)
  useEffect(() => { isPaintingRef.current = isPainting }, [isPainting])
  /** The cell the brush stroke last painted (the next one fills the cells in between). */
  const lastPaintCellRef = useRef<{ x: number; y: number } | null>(null)

  const rectStartRef = useRef(rectStart)
  useEffect(() => { rectStartRef.current = rectStart }, [rectStart])

  const rectCurrentRef = useRef(rectCurrent)
  useEffect(() => { rectCurrentRef.current = rectCurrent }, [rectCurrent])

  const canvasCopyStartRef = useRef(canvasCopyStart)
  useEffect(() => { canvasCopyStartRef.current = canvasCopyStart }, [canvasCopyStart])

  const canvasCopyCurrentRef = useRef(canvasCopyCurrent)
  useEffect(() => { canvasCopyCurrentRef.current = canvasCopyCurrent }, [canvasCopyCurrent])

  const activeToolRef = useRef(activeTool)
  useEffect(() => { activeToolRef.current = activeTool }, [activeTool])

  const indexRef = useRef(index)
  useEffect(() => { indexRef.current = index }, [index])

  const activeLayerIdRef = useRef(activeLayerId)
  useEffect(() => { activeLayerIdRef.current = activeLayerId }, [activeLayerId])

  const activeMapRef = useRef(activeMap)
  useEffect(() => { activeMapRef.current = activeMap }, [activeMap])

  const pinSelectionRef = useRef(pinSelection)
  useEffect(() => { pinSelectionRef.current = pinSelection }, [pinSelection])

  const selectedLayerIdsRef = useRef(selectedLayerIds)
  useEffect(() => { selectedLayerIdsRef.current = selectedLayerIds }, [selectedLayerIds])

  // The cell under the pointer, counted in the active layer's own cells (a TileMap of 16 px cells has four to a tile).
  const activeCell = toolCell ?? cellSizeOf(index.byId.get(activeLayerId ?? '')?.node)
  const activeCellRef = useRef<number>(activeCell)
  useEffect(() => {
    activeCellRef.current = activeCell
    canvasHoverStore.set(null)
  }, [activeCell, canvasHoverStore])
  const pointerCell = useCallback(() => getTileCoordsFromPointer(activeCellRef.current), [getTileCoordsFromPointer])

  // ── Canvas Copy / Sampler Commit ─────────────────────────────────────────
  const commitCanvasCopy = useCallback(() => {
    const map = activeMapRef.current
    const layerId = activeLayerIdRef.current
    if (!map || !layerId) return

    const box = getBoundingBox(canvasCopyStartRef.current, canvasCopyCurrentRef.current)
    if (box) {
      // Pinned: every selected layer joins the selection. Otherwise only the active one is sampled.
      const sourceLayers = pinSelectionRef.current
        ? sampledLayers(indexRef.current.layersTopFirst, layerId, selectedLayerIdsRef.current)
        : indexRef.current.layersTopFirst.filter((l): l is DataLayerNode => l.id === layerId && isDataLayer(l) && l.type !== 'scatter')
      if (sourceLayers.length > 0) setTileSelection(sampleSelection(sourceLayers, map.width, box))
    }

    setCanvasCopyStart(null)
    setCanvasCopyCurrent(null)
  }, [setTileSelection])

  // ── Single Tile Sampling Helper ─────────────────────────────────────────
  const sampleSingleTile = useCallback(
    (tileX: number, tileY: number) => {
      const map = activeMapRef.current
      const layerId = activeLayerIdRef.current
      if (!map || !layerId) return

      const layer = indexRef.current.byId.get(layerId)?.node
      if (!layer || !isDataLayer(layer)) return
      const existing = cellAt(layer, tileX, tileY, map.width)
      if (existing) {
        setTileSelection({
          width: 1,
          height: 1,
          tiles: [{ tilesetId: existing.tilesetId, x: existing.x, y: existing.y }],
        })
      }
    },
    [setTileSelection]
  )

  /** The pixel under the pointer in map space, rounded (nothing when the stage has no pointer yet). */
  const worldPixel = useCallback((): { worldX?: number; worldY?: number } => {
    const stage = stageRef?.current
    const p = stage?.getPointerPosition()
    if (!stage || !p) return {}
    const scale = stage.scaleX() || 1
    return { worldX: Math.round((p.x - stage.x()) / scale), worldY: Math.round((p.y - stage.y()) / scale) }
  }, [stageRef])

  // ── Right-Click on Entity Handler ────────────────────────────────────────
  const handleRightClickEntity = useCallback(
    (entity: EntityData, clientX: number, clientY: number) => {
      const coords = pointerCell()
      rightClickRef.current = {
        clientX,
        clientY,
        tileX: coords?.x ?? Math.floor(entity.x / activeCellRef.current),
        tileY: coords?.y ?? Math.floor(entity.y / activeCellRef.current),
        isEntity: true,
        entity,
      }
      isRightDraggingRef.current = false
      if (coords) {
        setCanvasCopyStart({ x: coords.x, y: coords.y })
        setCanvasCopyCurrent({ x: coords.x, y: coords.y })
      }
    },
    [pointerCell]
  )

  const closeContextMenu = useCallback(() => {
    setContextMenuState((prev) => ({ ...prev, isOpen: false }))
  }, [])

  // ── Stage Mouse Down ─────────────────────────────────────────────────────
  const handleStageMouseDown = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent>) => {
      // Shift + left button is the same gesture as the right button (sampling, context menu, cancel), except while a picture
      // is being placed: there Shift locks it to one axis, and the click places it.
      const secondary = e.evt.button === 2 || (e.evt.button === 0 && e.evt.shiftKey && !pendingImage)
      shiftSecondaryRef.current = secondary && e.evt.button === 0
      const button = secondary ? 2 : e.evt.button

      // Middle-click, Space + left-click or the Hand tool: pan
      if (e.evt.button === 1 || (e.evt.button === 0 && (isSpaceDownRef.current || activeToolRef.current === 'hand'))) {
        startPan(e.evt.clientX, e.evt.clientY)
        setIsPanning(true)
        return
      }

      const coords = pointerCell()
      if (!coords) return
      const { x, y, isInside } = coords

      // Check if user clicked on an entity, collider shape, transformer handle
      // (A picture handle is neither: right-clicking over a picture still opens the tile menu.)
      // While something is being placed nothing under the pointer counts: the click places it (or right-click cancels).
      const placing = !!pendingPlacement || !!pendingImage
      const isEntityOrTransformer = !placing && e.target !== e.target.getStage() && !isPictureHandle(e.target)

      // If an interactive entity or collider transformer was clicked
      if (isEntityOrTransformer) {
        if (button === 0) {
          // Left click on entity / transformer:
          // Do NOT paint tiles, do NOT bucket fill, do NOT rectangle fill.
          // Let Konva's entity drag / transform events handle it cleanly!
          return
        }
        if (button === 2) {
          // Right click on entity: KonvaEntityNode handles recording the right-click target
          return
        }
      }

      // If pending entity placement mode is active
      if (pendingPlacement) {
        if (button === 0) {
          // Same maths as the ghost preview: the area snapped with the magnet, or the pixel under the pointer.
          const stage = stageRef?.current
          const p = stage?.getPointerPosition()
          const scale = stage?.scaleX() || 1
          const raw = p && stage ? { x: (p.x - stage.x()) / scale, y: (p.y - stage.y()) / scale } : { x: coords.rawX * 32 + 16, y: coords.rawY * 32 + 32 }
          const area = entityAreaLocal({ components: placementComponents(pendingPlacement) as Record<string, PropBag> })
          const { x: posX, y: posY } = snapEntityAnchor(area, raw.x, raw.y, snapToGrid)
          commitPlacement?.(posX, posY)
          return
        }
        if (button === 2) {
          cancelPlacement?.()
          return
        }
      }

      // If an entity was selected, clicking elsewhere on the canvas should ONLY deselect on the first
      // click and NOT start painting immediately!
      if (button === 0 && selectedEntityId) {
        setSelectedEntityId?.(null)
        return
      }

      if (pendingImage && button === 2) {
        cancelImagePlacement?.()
        return
      }

      // Right-click tile down: prepare for possible tile drag selection or single-click context menu
      if (button === 2) {
        rightClickRef.current = {
          clientX: e.evt.clientX,
          clientY: e.evt.clientY,
          tileX: coords.x,
          tileY: coords.y,
          ...worldPixel(),
          isEntity: false,
          pictureId: pictureHandleId(e.target) ?? undefined,
        }
        isRightDraggingRef.current = false
        setCanvasCopyStart({ x: coords.x, y: coords.y })
        setCanvasCopyCurrent({ x: coords.x, y: coords.y })
        return
      }

      // A Node (the sprites' "image layer"): a click drops the pending image, otherwise it only deselects (tiles are never painted here).
      const activeLayer = indexRef.current.byId.get(activeLayerIdRef.current ?? '')?.node
      if (activeLayer && isBranch(activeLayer)) {
        if (button === 0) {
          // Anywhere, the map's edge included: pictures can sit partly or wholly outside the map.
          if (pendingImage && !lockedNode(indexRef.current, activeLayer.id) && shown(indexRef.current, activeLayer.id)) {
            // Same maths as the ghost preview, so the image lands where the preview showed it.
            const p = stageRef?.current?.getPointerPosition()
            const stage = stageRef?.current
            const scale = stage?.scaleX() || 1
            const raw = p && stage ? { x: (p.x - stage.x()) / scale, y: (p.y - stage.y()) / scale } : { x: coords.rawX * 32 + 16, y: coords.rawY * 32 + 32 }
            const world = e.evt.shiftKey ? applyAxisLock(lockToContinue(placementLockRef.current, lastPlacedRef.current, true), true, raw.x, raw.y) : raw
            const at = snapToGrid ? snapPicture(flippedItemBounds(pendingImage, spriteAssets ?? {}, true), world.x, world.y) : { x: Math.round(world.x), y: Math.round(world.y) }
            commitImagePlacement?.(at.x, at.y)
            lastPlacedRef.current = at
          } else {
            clearImageSelection?.()
          }
        }
        return
      }

      // Only the paint tools paint: the picker takes the tile under the pointer, Move / Pen / Edit points leave the tiles
      // alone (on a collision layer the shape editor, KonvaShapes, takes their clicks).
      if (!isPaintTool(activeToolRef.current)) {
        if (button === 0 && activeToolRef.current === 'picker' && isInside) sampleSingleTile(x, y)
        // An empty place: the picked collision shape is let go (KonvaShapes sees only the clicks on its own things).
        else if (button === 0 && activeToolRef.current === 'move') polygonEditStore.set({ selectedShapeId: null })
        return
      }

      // Left-click tools on tilemap
      if (button === 0) {
        if (activeToolRef.current === 'bucket') {
          if (isInside) handlePaintBucket(x, y)
          return
        }

        if (isDragFill(activeToolRef.current)) {
          if (isInside) {
            setRectStart({ x, y })
            setRectCurrent({ x, y })
            if (paintMode === 'continuous' || paintMode === 'discontinuous') {
              setPaintStartPos({ x, y })
            }
          }
          return
        }

        // Brush / Eraser tool
        if (isInside) {
          setIsPainting(true)
          // The ref too: the next mouse move may come before the effect that follows the state.
          isPaintingRef.current = true
          if (paintMode === 'continuous' || paintMode === 'discontinuous') {
            setPaintStartPos({ x, y })
          }
          lastPaintCellRef.current = { x, y }
          handlePaint(x, y)
        }
      }
    },
    [
      pointerCell,
      startPan,
      handlePaintBucket,
      handlePaint,
      setIsPainting,
      setPaintStartPos,
      paintMode,
      pendingPlacement,
      commitPlacement,
      cancelPlacement,
      snapToGrid,
      stageRef,
      selectedEntityId,
      setSelectedEntityId,
      pendingImage,
      spriteAssets,
      commitImagePlacement,
      cancelImagePlacement,
      clearImageSelection,
      worldPixel,
      sampleSingleTile,
    ]
  )

  // ── Stage Mouse Move ─────────────────────────────────────────────────────
  const handleStageMouseMove = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent>) => {
      // Track pointer position in world coordinates, only while a ghost (picture or entity being placed) follows it:
      // it is MapCanvas state, so setting it on every move re-rendered the whole canvas for nothing.
      if (!pendingImage && !pendingPlacement) {
        if (placementLockRef.current) {
          placementLockRef.current = null
          setPlacementAxis(null)
        }
        setStagePointerPos((prev) => (prev === null ? prev : null))
      } else if (stageRef?.current) {
        const p = stageRef.current.getPointerPosition()
        if (p) {
          const scale = stageRef.current.scaleX() || 1
          let world = { x: (p.x - stageRef.current.x()) / scale, y: (p.y - stageRef.current.y()) / scale }
          if (pendingImage) {
            const locked = applyAxisLock(lockToContinue(placementLockRef.current, lastPlacedRef.current, e.evt.shiftKey), e.evt.shiftKey, world.x, world.y)
            placementLockRef.current = locked.lock
            setPlacementAxis(locked.lock?.axis ?? null)
            world = { x: locked.x, y: locked.y }
          } else if (placementLockRef.current) {
            placementLockRef.current = null
            setPlacementAxis(null)
          }
          setStagePointerPos(world)
        }
      }

      if (isPanningRef.current || isZoomingRef.current) {
        return
      }

      const coords = pointerCell()
      if (!coords) return

      // Right-click drag detection (eyedropper / tile selection marquee)
      if (rightClickRef.current) {
        const dist = Math.hypot(
          e.evt.clientX - rightClickRef.current.clientX,
          e.evt.clientY - rightClickRef.current.clientY
        )
        if (dist > 4 || coords.x !== rightClickRef.current.tileX || coords.y !== rightClickRef.current.tileY) {
          isRightDraggingRef.current = true
        }
        if (isRightDraggingRef.current) {
          if (!canvasCopyStartRef.current) {
            setCanvasCopyStart({ x: rightClickRef.current.tileX, y: rightClickRef.current.tileY })
          }
          setCanvasCopyCurrent({ x: coords.x, y: coords.y })
          return
        }
      }

      // If an entity or node is currently being dragged, DO NOT paint!
      if (stageRef?.current?.isDragging?.()) {
        return
      }

      // Hover state
      if (coords.isInside) {
        canvasHoverStore.set({ x: coords.x, y: coords.y })
      } else if (!isPaintingRef.current && !rectStartRef.current && !canvasCopyStartRef.current) {
        canvasHoverStore.set(null)
      }

      // Canvas copy sampler drag (if triggered elsewhere)
      if (canvasCopyStartRef.current && !rightClickRef.current) {
        setCanvasCopyCurrent({ x: coords.x, y: coords.y })
        return
      }

      // Rectangle fill preview drag
      if (isDragFill(activeToolRef.current) && rectStartRef.current) {
        setRectCurrent({ x: coords.x, y: coords.y })
        return
      }

      // Brush / Eraser painting drag: only when the pointer reaches another cell, filling the cells on the way.
      if (isPaintingRef.current && coords.isInside) {
        const last = lastPaintCellRef.current
        if (last && last.x === coords.x && last.y === coords.y) return
        handlePaint(coords.x, coords.y, last ?? undefined)
        lastPaintCellRef.current = { x: coords.x, y: coords.y }
      }
    },
    [pointerCell, isPanningRef, isZoomingRef, handlePaint, stageRef, pendingImage, pendingPlacement, canvasHoverStore]
  )

  // ── Global Window Drag Listeners (Outside Stage Bounds) ───────────────────
  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (isPanningRef.current) {
        movePan(e.clientX, e.clientY)
      }
    }

    const handleGlobalMouseUp = (e: MouseEvent) => {
      // A Shift-initiated press ends as a right-button release, even if Shift was let go first.
      const secondaryUp = e.button === 2 || (e.button === 0 && shiftSecondaryRef.current)
      if (e.button === 0) shiftSecondaryRef.current = false
      if (isPanningRef.current) {
        if (e.button === 1 || e.button === 0) {
          endPan()
          setIsPanning(false)
        }
      }

      // Right-click released
      if (secondaryUp) {
        if (rightClickRef.current) {
          if (isRightDraggingRef.current) {
            // Dragged -> Commit tile selection marquee!
            commitCanvasCopy()
          } else {
            // Single right-click without drag -> Clear copy marquee and Open Context Menu!
            setCanvasCopyStart(null)
            setCanvasCopyCurrent(null)
            if (rightClickRef.current.isEntity && rightClickRef.current.entity) {
              setContextMenuState({
                isOpen: true,
                x: e.clientX,
                y: e.clientY,
                target: { type: 'entity', entity: rightClickRef.current.entity },
              })
            } else {
              setContextMenuState({
                isOpen: true,
                x: e.clientX,
                y: e.clientY,
                target: { type: 'tile', tileX: Math.floor((rightClickRef.current.tileX * activeCellRef.current) / 32), tileY: Math.floor((rightClickRef.current.tileY * activeCellRef.current) / 32), cellX: rightClickRef.current.tileX, cellY: rightClickRef.current.tileY, worldX: rightClickRef.current.worldX, worldY: rightClickRef.current.worldY, pictureId: rightClickRef.current.pictureId },
              })
            }
          }
          rightClickRef.current = null
          isRightDraggingRef.current = false
        } else if (canvasCopyStartRef.current) {
          commitCanvasCopy()
        }
      }

      // Left-click released
      if (e.button === 0 && !secondaryUp) {
        if (isDragFill(activeToolRef.current) && rectStartRef.current && rectCurrentRef.current) {
          handleRectangleFill(rectStartRef.current, rectCurrentRef.current)
          setRectStart(null)
          setRectCurrent(null)
        }

        if (isPaintingRef.current) {
          handleCommit()
          setIsPainting(false)
        }
      }
    }

    window.addEventListener('mousemove', handleGlobalMouseMove)
    window.addEventListener('mouseup', handleGlobalMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove)
      window.removeEventListener('mouseup', handleGlobalMouseUp)
    }
  }, [isPanningRef, movePan, endPan, commitCanvasCopy, handleRectangleFill, handleCommit, setIsPainting])

  return {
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
    setContextMenuState,
    closeContextMenu,
    sampleSingleTile,
    handleRightClickEntity,
    handleStageMouseDown,
    handleStageMouseMove,
  }
}
