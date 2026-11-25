import React, { useMemo } from 'react'
import { Shape } from 'react-konva'
import type { SpriteAssetInfo } from '../../../../../../shared/engine/types'
import type { PropBag } from '@/types/editor'
import { PendingEntityPlacement, placementComponents } from '@/hooks/editor/useEntityPlacement'
import { colliderLocalRect, entityAreaLocal, entityBounds, normalizeCollider } from '@/lib/entityVisuals'
import { snapEntityAnchor } from '@/lib/entitySnap'
import { drawResolvedSprite, resolveSprite, useSpriteImagesVersion } from '@/lib/spriteImages'
import { drawAnchorCross, drawFootprint, drawLabel } from './entityDraw'
import { drawMapScenery } from '@/lib/mapScenery'
import { flippedItemBounds } from '@/lib/imageItems'
import { unionRect } from '@/lib/entityVisuals'
import type { PictureNode, SceneNode } from '../../../../../../shared/sceneTree'

const NO_TILES = { get: () => undefined }

/** The sprites of a prefab's tree (what the preview draws besides its root's AnimatedSprite). */
function picturesIn(node: SceneNode | undefined): PictureNode[] {
  const out: PictureNode[] = []
  const visit = (n: SceneNode) => {
    if (n.visible === false) return
    if (n.type === 'picture') out.push(n)
    if ('children' in n && Array.isArray(n.children)) n.children.forEach(visit)
  }
  if (node) visit(node)
  return out
}

interface KonvaGhostEntityProps {
  pendingPlacement: PendingEntityPlacement | null
  pointerPos: { x: number; y: number } | null
  /** The magnet: on, the area lands on grid lines; off, on whole pixels (the same rule as the click that places it). */
  snapToGrid?: boolean
  spriteAssets?: Record<string, SpriteAssetInfo>
}

const EMPTY: Record<string, SpriteAssetInfo> = {}

/**
 * Placement preview: the node's real sprite, a prefab's sprites, its collider (if it has one) and its anchor, snapped like
 * the click, semi-transparent. Pictures still loading appear as soon as they arrive.
 */
export const KonvaGhostEntity = React.memo(function KonvaGhostEntity({
  pendingPlacement,
  pointerPos,
  snapToGrid = true,
  spriteAssets = EMPTY,
}: KonvaGhostEntityProps) {
  const imagesVersion = useSpriteImagesVersion()
  // A prefab's root node gives the components (its child nodes'); a Node without any has only its anchor.
  const prefabNode = pendingPlacement?.prefab?.node
  const components = useMemo(() => (pendingPlacement ? (placementComponents(pendingPlacement) as Record<string, PropBag>) : undefined), [pendingPlacement])
  const sprite = components?.Sprite
  const asset = sprite?.asset ? spriteAssets[sprite.asset] : undefined

  const model = useMemo(() => {
    void imagesVersion
    if (!pendingPlacement) return null
    const entity = { name: pendingPlacement.name, x: 0, y: 0, components: { ...(components ?? {}), Transform: { ...(components?.Transform ?? {}) } } as Record<string, PropBag> }
    const pictures = picturesIn(prefabNode)
    const bounds = pictures.reduce((b, p) => unionRect(b, flippedItemBounds(p, spriteAssets)), entityBounds(entity, asset?.meta))
    const collider = components?.Collider ? normalizeCollider(components.Collider) : null
    return {
      bounds,
      area: entityAreaLocal(entity),
      foot: collider ? colliderLocalRect(collider) : null,
      solid: collider ? collider.isSolid : true,
      resolved: sprite && asset ? resolveSprite(asset, sprite, 0) : null,
      rotation: prefabNode && 'rotation' in prefabNode && typeof prefabNode.rotation === 'number' ? prefabNode.rotation : 0,
      scenery: pictures.length > 0 && prefabNode ? { width: 1, nodes: [prefabNode] } : null,
    }
  }, [pendingPlacement, components, sprite, asset, imagesVersion, prefabNode, spriteAssets])

  if (!pendingPlacement || !pointerPos || !model) return null

  // It shows where it would land: the area snapped with the magnet, or the pixel under the pointer.
  const target = snapEntityAnchor(model.area, pointerPos.x, pointerPos.y, snapToGrid)

  return (
    <Shape
      x={target.x}
      y={target.y}
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context, shape) => {
        const ctx = context._context as CanvasRenderingContext2D
        const s = shape.getStage()?.scaleX() || 1
        if (model.scenery) {
          ctx.save()
          ctx.globalAlpha = 0.7
          drawMapScenery(ctx, model.scenery, { tileImages: NO_TILES, assets: spriteAssets })
          ctx.restore()
        }
        if (model.resolved) {
          ctx.save()
          ctx.globalAlpha = 0.7
          if (model.rotation) ctx.rotate((model.rotation * Math.PI) / 180)
          drawResolvedSprite(ctx, model.resolved, { anchorX: 0, anchorY: 0, opacity: sprite?.opacity, tint: sprite?.tint || undefined })
          ctx.restore()
        }

        if (model.foot) drawFootprint(ctx, model.foot.x, model.foot.y, model.foot.w, model.foot.h, '255,255,255', s, true)
        drawAnchorCross(ctx, 0, 0, s)
        drawLabel(ctx, `${pendingPlacement.name} — click to place`, model.bounds.x + model.bounds.w / 2, model.bounds.y, s, 'hover')
      }}
    />
  )
})
