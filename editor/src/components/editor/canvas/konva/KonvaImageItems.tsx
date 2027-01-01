import React, { useMemo, useRef, useState } from 'react'
import { Group, Line, Rect, Shape } from 'react-konva'
import type { ImageItem } from '@/types/editor'
import { isBranch, nodeAnchor, walk, type BranchNode } from '../../../../../../shared/sceneTree'
import { pictureIdsBelow } from '@/lib/sceneOps'
import { hostOf, lockedNode, pictureLocked, shown, visiblePictures, type SceneIndex } from '@/lib/sceneIndex'
import type { SpriteAssetInfo } from '../../../../../../shared/engine/types'
import { drawResolvedSprite, useSpriteImagesVersion } from '@/lib/spriteImages'
import { fillSilhouette } from '@/lib/silhouette'
import { flippedItemBounds, resolveImageItem } from '@/lib/imageItems'
import { snapPicture } from '@/lib/imageSnap'
import type { ImagePick } from '@/lib/graphicAssets'
import type { SelectMode } from '@/lib/sceneSelection'
import type { ImageDrag } from './imageDrag'
import { applyAxisLock, guideLines, type Axis, type AxisLock } from '@/lib/axisLock'
import { redrawStage, setStageCursor } from '../canvasUtils'
import { GRABBING_CURSOR, MOVE_CURSOR } from '@/lib/toolCursors'
import { KonvaImageResize } from './KonvaImageResize'
import { ANCHOR_COLORS, drawAnchor } from './entityDraw'

const NO_ASSETS: Record<string, SpriteAssetInfo> = {}
const NO_LAYERS: BranchNode[] = []
/** Guide lines are drawn this far to each side of the picture (further than any map). */
const GUIDE_EXTENT = 100000
const GUIDE_STROKE = '#38bdf8'

/** The two parallel lines that show which axis a Shift-locked picture moves along. */
function AxisGuides({ axis, bounds, anchor }: { axis: Axis; bounds: { x: number; y: number; w: number; h: number }; anchor: { x: number; y: number } }) {
  return (
    <>
      {guideLines(axis, bounds, anchor, GUIDE_EXTENT).map((l, i) => (
        <Line key={i} points={[l.x1, l.y1, l.x2, l.y2]} stroke={GUIDE_STROKE} strokeWidth={1} strokeScaleEnabled={false} dash={[6, 4]} listening={false} />
      ))}
    </>
  )
}

interface KonvaImageItemsProps {
  /** The scene tree's index: what is hidden or locked once the groups above are counted. */
  index: SceneIndex
  /** The active image layer: its images can always be picked and dragged. */
  layer: BranchNode | null
  /** Other image layers whose images can be picked too (the toolbar lock is off); picking one makes its layer the active one. */
  otherLayers?: readonly BranchNode[]
  /** A click on a sprite of another layer picks the Node it sits in, not the sprite itself (the toolbar lock is on). */
  othersAsNodes?: boolean
  activateLayer?: (layerId: string) => void
  selectedImageId: string | null
  /** Everything picked (Ctrl/Cmd+click adds or removes a picture); falls back to `selectedImageId` alone. */
  pickedImageIds?: readonly string[]
  selectImage?: (layerId: string, imageId: string, mode: SelectMode) => void
  /** A dragged picked set (a group) moves as a whole. */
  moveImages?: (layerId: string, imageIds: readonly string[], dx: number, dy: number) => void
  moveImage: (layerId: string, imageId: string, x: number, y: number) => void
  snapToGrid: boolean
  spriteAssets?: Record<string, SpriteAssetInfo>
  /** While an image waits to be placed the items stay out of the way so a click lands on the map. */
  placing?: boolean
  /** Written while an image is dragged so the layer that draws it can follow the mouse (see KonvaTilemapLayer). */
  dragRef?: React.MutableRefObject<ImageDrag | null>
  /** The picture of the active layer whose resize handles are showing (the Images panel's Resize button), if any. */
  resizingImageId?: string | null
  resizeImage?: (layerId: string, imageId: string, change: { scale: number; x: number; y: number }) => void
  /** Moves a Node (and what is below it) to (x, y): a sprite of a placed prefab drags its whole prefab. */
  moveNode?: (id: string, x: number, y: number) => void
  /** While a prefab is dragged by a sprite, draws the prefab and what it holds moved by (dx, dy) (`null` ends it). */
  onCarry?: (id: string | null, dx: number, dy: number, self?: boolean) => void
}

/** A placed prefab a sprite belongs to (the outermost one), picked and dragged as a whole by a click on the sprite. */
interface InstanceOwner {
  id: string
  x: number
  y: number
  /** Its sprites and StaticBodies: drawn moved along while it is dragged (the image layer reads them from the drag). */
  pictures: string[]
  /** Only picked: a Node may hold a whole forest, which a drag on one tree must not move. */
  pickOnly?: boolean
}

/** The Node a sprite sits in, picked by a click on the sprite. */
function nodeOwner(index: SceneIndex, pictureId: string): InstanceOwner | null {
  const node = hostOf(index, pictureId)
  return node ? { id: node.id, x: 0, y: 0, pictures: [], pickOnly: true } : null
}

/**
 * The placed prefab a picture is part of, like a Godot scene instance: a click on any of its sprites picks the prefab's
 * Node. None once the picture itself is picked (from the Scene panel), so a single sprite can still be moved.
 */
function instanceOwner(index: SceneIndex, pictureId: string, picked: readonly string[]): InstanceOwner | null {
  if (picked.includes(pictureId)) return null
  // A scene instance with Editable Children off is picked as a whole; with it on its sprites are picked one by one.
  const instanceId = index.owners.get(pictureId)
  const instance = instanceId ? index.instances.get(instanceId) : undefined
  const root = instance
    ? instance.editable
      ? undefined
      : index.byId.get(instance.id)?.node
    : index.byId.get(pictureId)?.ancestors.find((a) => isBranch(a) && typeof a.prefab === 'string' && a.prefab !== '')
  const at = root ? nodeAnchor(root) : null
  if (!root || !at) return null
  const bodies = walk([root]).filter((e) => e.node.type === 'collision' || e.node.type === 'scatter').map((e) => e.node.id)
  return { id: root.id, x: at.x, y: at.y, pictures: [...pictureIdsBelow(root), ...bodies] }
}

/** Pick/drag handles and the selection frame for the images of the active image layer (and of the other image layers when the toolbar lock is off). */
export const KonvaImageItems = React.memo(function KonvaImageItems({
  index,
  layer,
  otherLayers = NO_LAYERS,
  othersAsNodes = false,
  activateLayer,
  selectedImageId,
  pickedImageIds,
  selectImage,
  moveImages,
  moveImage,
  snapToGrid,
  spriteAssets = NO_ASSETS,
  placing = false,
  dragRef,
  resizingImageId = null,
  resizeImage,
  moveNode,
  onCarry,
}: KonvaImageItemsProps) {
  // Other layers first (bottom-up), the active layer last: what is on top is picked first, and the active layer wins.
  const layers = useMemo(
    () => [...otherLayers.filter((l) => shown(index, l.id) && !lockedNode(index, l.id) && l.id !== layer?.id).reverse(), ...(layer && shown(index, layer.id) ? [layer] : [])],
    [otherLayers, layer, index]
  )
  if (layers.length === 0) return null

  // Snapping puts the picture's edges on the grid, so the item's own size decides where its anchor goes.
  // Pictures may be dragged past the map's edge (scenery that runs off it); only the snap or the rounding applies.
  const place = (item: ImageItem, x: number, y: number) =>
    snapToGrid ? snapPicture(flippedItemBounds(item, spriteAssets, true), x, y) : { x: Math.round(x), y: Math.round(y) }

  return (
    <Group>
      {layers.map((l) => (
        <ImageLayerHandles
          key={l.id}
          index={index}
          layer={l}
          active={l.id === layer?.id}
          asNodes={othersAsNodes && l.id !== layer?.id}
          interactive={!lockedNode(index, l.id) && !placing}
          selectedImageId={selectedImageId}
          pickedImageIds={pickedImageIds}
          selectImage={selectImage}
          moveImages={moveImages}
          activateLayer={activateLayer}
          moveImage={moveImage}
          place={place}
          assets={spriteAssets}
          dragRef={dragRef}
          resizingImageId={l.id === layer?.id ? resizingImageId : null}
          resizeImage={resizeImage}
          moveNode={moveNode}
          onCarry={onCarry}
        />
      ))}
    </Group>
  )
})

function ImageLayerHandles({
  index,
  layer,
  active,
  asNodes,
  interactive,
  selectedImageId,
  pickedImageIds,
  selectImage,
  moveImages,
  activateLayer,
  moveImage,
  place,
  assets,
  dragRef,
  resizingImageId,
  resizeImage,
  moveNode,
  onCarry,
}: {
  index: SceneIndex
  layer: BranchNode
  active: boolean
  asNodes: boolean
  interactive: boolean
  selectedImageId: string | null
  pickedImageIds?: readonly string[]
  selectImage?: (layerId: string, imageId: string, mode: SelectMode) => void
  moveImages?: (layerId: string, imageIds: readonly string[], dx: number, dy: number) => void
  activateLayer?: (layerId: string) => void
  moveImage: (layerId: string, imageId: string, x: number, y: number) => void
  place: (item: ImageItem, x: number, y: number) => { x: number; y: number }
  assets: Record<string, SpriteAssetInfo>
  dragRef?: React.MutableRefObject<ImageDrag | null>
  resizingImageId?: string | null
  resizeImage?: (layerId: string, imageId: string, change: { scale: number; x: number; y: number }) => void
  moveNode?: (id: string, x: number, y: number) => void
  onCarry?: (id: string | null, dx: number, dy: number, self?: boolean) => void
}) {
  const items = useMemo(() => visiblePictures(layer), [layer])
  const resizing = active && interactive && resizingImageId && resizeImage ? items.find((i) => i.id === resizingImageId) : undefined
  // Picking a picture of another layer makes that layer the active one too (the active layer follows the picked picture).
  // Ctrl/Cmd+click adds or removes a picture from the picked set (Shift+click is the canvas's own gesture).
  const pick = (id: string, mode: SelectMode = 'replace') => {
    if (selectImage) selectImage(layer.id, id, mode)
    else activateLayer?.(layer.id)
  }
  const picked = pickedImageIds ?? (selectedImageId ? [selectedImageId] : [])
  return (
    <Group>
      {items.map((item) => (
        <ImageHandle
          key={item.id}
          item={item}
          layerId={layer.id}
          assets={assets}
          selected={active && picked.includes(item.id)}
          together={active && picked.length > 1 && picked.includes(item.id) ? picked : null}
          moveTogether={moveImages}
          interactive={interactive && !pictureLocked(index, item.id)}
          place={place}
          pick={pick}
          moveImage={moveImage}
          dragRef={dragRef}
          owner={(moveNode ? instanceOwner(index, item.id, picked) : null) ?? (asNodes ? nodeOwner(index, item.id) : null)}
          moveNode={moveNode}
          onCarry={onCarry}
        />
      ))}
      {resizing && resizeImage && <KonvaImageResize key={resizing.id} item={resizing} assets={assets} dragRef={dragRef} onResize={(change) => resizeImage(layer.id, resizing.id, change)} />}
    </Group>
  )
}

function ImageHandle({
  item,
  layerId,
  assets,
  selected,
  together,
  moveTogether,
  interactive,
  place,
  pick,
  moveImage,
  dragRef,
  owner = null,
  moveNode,
  onCarry,
}: {
  item: ImageItem
  layerId: string
  assets: Record<string, SpriteAssetInfo>
  selected: boolean
  /** The picked set this picture is part of (a group, a multi-selection): dragging it moves them all. */
  together: readonly string[] | null
  moveTogether?: (layerId: string, imageIds: readonly string[], dx: number, dy: number) => void
  interactive: boolean
  place: (item: ImageItem, x: number, y: number) => { x: number; y: number }
  pick: (id: string, mode?: SelectMode) => void
  moveImage: (layerId: string, imageId: string, x: number, y: number) => void
  dragRef?: React.MutableRefObject<ImageDrag | null>
  /** The placed prefab this sprite belongs to: a click picks it and a drag moves all of it. */
  owner?: InstanceOwner | null
  moveNode?: (id: string, x: number, y: number) => void
  onCarry?: (id: string | null, dx: number, dy: number, self?: boolean) => void
}) {
  // Without the picture (deleted or still loading) itemBounds falls back to a tile-sized box so the item can still be picked.
  const bounds = flippedItemBounds(item, assets)
  // Holding Shift while dragging locks the picture to one axis (see lib/axisLock); the guides show which.
  const lockRef = useRef<AxisLock | null>(null)
  const [axis, setAxis] = useState<Axis | null>(null)

  return (
    <Group
      name="image-handle"
      imageId={item.id}
      x={item.x}
      y={item.y}
      listening={interactive}
      draggable={interactive && !owner?.pickOnly}
      onMouseDown={(e) => {
        // Shift + left is the secondary button's gesture (see the canvas): it is left to the canvas.
        if (e.evt.button === 0 && !e.evt.shiftKey) {
          e.cancelBubble = true
          pick(owner?.id ?? item.id, e.evt.metaKey || e.evt.ctrlKey ? 'toggle' : 'replace')
        }
      }}
      onDragStart={(e) => {
        e.cancelBubble = true
        // A Ctrl/Cmd+click that turns into a drag keeps the picked set; a plain drag picks the dragged picture.
        if (owner) pick(owner.id)
        else if (!selected) pick(item.id)
        lockRef.current = null
        if (dragRef) dragRef.current = { id: item.id, x: item.x, y: item.y }
        setStageCursor(e.target.getStage(), GRABBING_CURSOR)
      }}
      onDragMove={(e) => {
        e.cancelBubble = true
        // Shift keeps it in the row or column it started from, whenever Shift goes down during the drag.
        const from = lockRef.current ?? (e.evt.shiftKey ? { originX: item.x, originY: item.y, axis: null } : null)
        const locked = applyAxisLock(from, e.evt.shiftKey, e.target.x(), e.target.y())
        lockRef.current = locked.lock
        setAxis(locked.lock?.axis ?? null)
        const p = place(item, locked.x, locked.y)
        e.target.x(p.x)
        e.target.y(p.y)
        // The whole prefab moves along: its entities, their bodies and Areas (the pictures are set just below).
        if (owner) onCarry?.(owner.id, p.x - item.x, p.y - item.y, true)
        // The picture is drawn by its layer: tell it where the mouse has the image (Konva redraws while dragging).
        const along = owner ? owner.pictures : together
        if (dragRef) dragRef.current = { id: item.id, x: p.x, y: p.y, ...(along ? { along: { ids: along, dx: p.x - item.x, dy: p.y - item.y } } : {}) }
        redrawStage(e.target.getStage())
      }}
      onDragEnd={(e) => {
        e.cancelBubble = true
        const p = place(item, e.target.x(), e.target.y())
        e.target.x(p.x)
        e.target.y(p.y)
        setStageCursor(e.target.getStage(), MOVE_CURSOR)
        if (owner && moveNode) {
          if (p.x !== item.x || p.y !== item.y) moveNode(owner.id, owner.x + p.x - item.x, owner.y + p.y - item.y)
        } else if (together && moveTogether) moveTogether(layerId, together, p.x - item.x, p.y - item.y)
        else moveImage(layerId, item.id, p.x, p.y)
        lockRef.current = null
        setAxis(null)
        if (owner) onCarry?.(null, 0, 0)
        if (dragRef) dragRef.current = null
      }}
      onMouseEnter={(e) => interactive && setStageCursor(e.target.getStage(), owner?.pickOnly ? 'pointer' : MOVE_CURSOR)}
      onMouseLeave={(e) => setStageCursor(e.target.getStage(), '')}
      onContextMenu={(e) => {
        e.evt.preventDefault()
        e.cancelBubble = true
      }}
    >
      <Rect
        x={bounds.x}
        y={bounds.y}
        width={bounds.w}
        height={bounds.h}
        fill="rgba(0,0,0,0.001)"
        stroke={selected ? '#facc15' : undefined}
        strokeWidth={selected ? 1.5 : 0}
        strokeScaleEnabled={false}
        dash={selected ? [4, 3] : undefined}
        // A click finds the picture where there is something in it; the picked one by its whole box.
        hitFunc={
          selected
            ? undefined
            : (context, shape) => {
                const sprite = resolveImageItem(item, assets)
                const ctx = context._context as CanvasRenderingContext2D
                if (sprite) fillSilhouette(ctx, sprite, { x: -bounds.x, y: -bounds.y, mirrorX: item.flipX, mirrorY: item.flipY, rotation: item.rotation }, shape.colorKey)
                else {
                  ctx.fillStyle = shape.colorKey
                  ctx.fillRect(0, 0, bounds.w, bounds.h)
                }
              }
        }
      />
      {/* the picked sprite's anchor, in the one anchor design (lighter: the sprite itself is the grab area) */}
      {selected && (
        <Shape
          listening={false}
          perfectDrawEnabled={false}
          sceneFunc={(context, shape) => drawAnchor(context._context as CanvasRenderingContext2D, 0, 0, shape.getStage()?.scaleX() || 1, { color: ANCHOR_COLORS.sprite })}
        />
      )}
      {axis && <AxisGuides axis={axis} bounds={bounds} anchor={{ x: 0, y: 0 }} />}
    </Group>
  )
}

interface KonvaGhostImageProps {
  pending: ImagePick | null
  pointerPos: { x: number; y: number } | null
  snapToGrid: boolean
  spriteAssets?: Record<string, SpriteAssetInfo>
  /** The axis a Shift-locked placement moves along, to draw its guide lines. */
  axis?: Axis | null
}

/** Translucent preview of the image about to be placed, snapped (or not) exactly like the placement itself. */
export const KonvaGhostImage = React.memo(function KonvaGhostImage({
  pending,
  pointerPos,
  snapToGrid,
  spriteAssets = NO_ASSETS,
  axis = null,
}: KonvaGhostImageProps) {
  const version = useSpriteImagesVersion()
  if (!pending || !pointerPos) return null
  const at = snapToGrid ? snapPicture(flippedItemBounds(pending, spriteAssets, true), pointerPos.x, pointerPos.y) : { x: Math.round(pointerPos.x), y: Math.round(pointerPos.y) }
  const resolved = resolveImageItem(pending, spriteAssets)
  return (
    <Group listening={false}>
      <Shape
        key={version}
        listening={false}
        sceneFunc={(context) => {
          if (resolved) drawResolvedSprite(context._context as CanvasRenderingContext2D, resolved, { anchorX: at.x, anchorY: at.y, opacity: 0.6 })
        }}
      />
      {axis && <AxisGuides axis={axis} bounds={flippedItemBounds(pending, spriteAssets)} anchor={at} />}
    </Group>
  )
})
