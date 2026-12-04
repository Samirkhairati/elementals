// A level drawn small for the Map Groups view: its tiles and pictures (lib/mapScenery.ts, the drawing every map preview
// shares) and its entities' sprites, at a few pixels per tile. Drawn again when the level, the tileset images or the
// sprites change; the view scales it with CSS (pixelated) as it zooms.

import { memo, useEffect, useMemo, useRef } from 'react'
import type { SpriteAssetInfo } from '../../../../../shared/engine/types'
import { TILE_SIZE } from '../../../../../shared/engine/constants'
import type { SceneFile } from '../../../../../shared/scenes'
import { drawMapScenery } from '@/lib/mapScenery'
import { sceneAsMap } from '@/lib/sceneDocument'
import { drawPlan, sceneIndex } from '@/lib/sceneIndex'
import { drawResolvedSprite, resolveSprite, useSpriteImagesVersion } from '@/lib/spriteImages'
import type { EntityData } from '@/types/editor'

/** Pixels per tile of the drawing (a quarter of the map's), fewer for a map whose longest side would pass `MAX_SIDE`. */
const TILE_PX = 8
const MAX_SIDE = 2048

export const LevelThumb = memo(function LevelThumb({
  id,
  file,
  images,
  assets,
}: {
  id: string
  file: SceneFile
  images: Record<string, HTMLImageElement>
  assets: Record<string, SpriteAssetInfo>
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const spriteVersion = useSpriteImagesVersion()
  const map = useMemo(() => sceneAsMap(id, file), [id, file])

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext?.('2d')
    if (!canvas || !ctx) return
    const px = Math.max(1, Math.min(TILE_PX, Math.floor(MAX_SIDE / Math.max(map.width, map.height, 1))))
    canvas.width = map.width * px
    canvas.height = map.height * px
    const k = px / TILE_SIZE
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#16181d'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = true
    ctx.scale(k, k)
    drawMapScenery(ctx, map, { tileImages: { get: (tid) => images[tid] }, assets, bleed: 1 / k, smooth: true })
    for (const entity of drawPlan(sceneIndex(map.nodes)).entities as unknown as EntityData[]) {
      const sprite = entity.components.Sprite
      const asset = sprite && typeof sprite.asset === 'string' ? assets[sprite.asset] : undefined
      const resolved = asset ? resolveSprite(asset, sprite ?? {}, 0) : null
      if (resolved) drawResolvedSprite(ctx, resolved, { anchorX: entity.x, anchorY: entity.y, opacity: sprite?.opacity, rotation: entity.rotation, smooth: true })
    }
  }, [map, images, assets, spriteVersion])

  return <canvas ref={ref} className="block h-full w-full" style={{ imageRendering: 'pixelated' }} aria-hidden />
})
