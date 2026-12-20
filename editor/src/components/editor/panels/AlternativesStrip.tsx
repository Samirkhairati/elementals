import { useEffect, useRef, useState } from 'react'
import type { CopiedTile, TilesetData } from '@/types/editor'
import { CELL, sizeOf, tileKey } from '../../../../../shared/tileset'
import { drawTile } from '@/lib/tileDraw'
import { prepareCanvas } from '@/lib/canvas2d'
import { cn } from '@/lib/utils'

const pictures = new Map<string, HTMLImageElement>()
/** A tileset picture, loaded once per data URL (null until it has loaded). */
function usePicture(url: string): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(() => {
    const hit = pictures.get(url)
    return hit && hit.complete && hit.naturalWidth > 0 ? hit : null
  })
  useEffect(() => {
    let live = true
    let el = pictures.get(url)
    if (!el) {
      el = new Image()
      el.src = url
      pictures.set(url, el)
    }
    const done = el
    if (done.complete && done.naturalWidth > 0) setImg(done)
    else done.addEventListener('load', () => live && setImg(done), { once: true })
    return () => {
      live = false
    }
  }, [url])
  return img
}

/**
 * One tile drawn the way the map draws it (alternative, tint, the animation frame of `timeMs`), fitted into `size` pixels.
 * `version` redraws it when the tileset's tile data changed.
 */
export function TileCanvas({ tileset, tile, size = 32, timeMs = 0, version, className }: { tileset: Pick<TilesetData, 'dataUrl' | 'tiles'>; tile: CopiedTile; size?: number; timeMs?: number; version?: unknown; className?: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const img = usePicture(tileset.dataUrl)
  const footprint = sizeOf(tileset.tiles?.[tileKey(tile.x, tile.y)])
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !img) return
    const ctx = prepareCanvas(canvas, size, size)
    if (!ctx) return
    ctx.imageSmoothingEnabled = false
    const fit = size / (CELL * Math.max(footprint.w, footprint.h))
    ctx.scale(fit, fit)
    // drawn at cell (0, h - 1) so a big tile's footprint starts at the canvas's top-left
    drawTile(ctx, img, tile, 0, footprint.h - 1, timeMs)
  }, [img, tile, size, footprint.w, footprint.h, timeMs, version])
  return <canvas ref={ref} className={cn('block', className)} style={{ width: size, height: size, imageRendering: 'pixelated' }} />
}

/**
 * The picked tile and its alternative tiles (Godot's alternatives beside the atlas: flipped, turned, tinted copies): a click
 * picks which one the brush paints. Shown only when the tile has alternatives.
 */
export function AlternativesStrip({ tileset, tile, onPick }: { tileset: TilesetData; tile: CopiedTile; onPick: (alt: number) => void }) {
  const alts = tileset.tiles?.[tileKey(tile.x, tile.y)]?.alternatives ?? []
  if (alts.length === 0) return null
  const ids = [0, ...alts.map((a) => a.id)]
  return (
    <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-t border-border/60 px-2 py-1.5" role="listbox" aria-label="Alternative tiles">
      <span className="ed-section-title mr-1 shrink-0">Alternatives</span>
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          role="option"
          aria-selected={(tile.alt ?? 0) === id}
          title={id === 0 ? 'The tile itself' : `Alternative ${id}`}
          className={cn('shrink-0 rounded-sm border p-0.5', (tile.alt ?? 0) === id ? 'border-primary ring-1 ring-primary' : 'border-border/60 hover:border-primary/60')}
          onClick={() => onPick(id)}
        >
          <TileCanvas tileset={tileset} tile={{ ...tile, ...(id ? { alt: id } : { alt: undefined }) }} size={28} />
        </button>
      ))}
    </div>
  )
}
