import type { TilesetData } from '@/types/editor'
import { cn } from '@/lib/utils'
import { TILE_SIZE } from '../../../../../shared/engine/constants'
import { DEFAULT_ATLAS, atlasRect, sizeOf, tileKey } from '../../../../../shared/tileset'

/**
 * One tile of a tileset, drawn at `size` pixels (pixelated); an empty square when there is no tile. The tileset's atlas says
 * where the tile is in its picture (16 px tiles, margins, separations) and a big tile shows whole, fitted into the square.
 */
export function TileSwatch({ tileset, x, y, size = TILE_SIZE, className, title }: { tileset: Pick<TilesetData, 'dataUrl' | 'width' | 'height' | 'atlas' | 'tiles'> | undefined; x?: number; y?: number; size?: number; className?: string; title?: string }) {
  const known = tileset && x !== undefined && y !== undefined
  const rect = known ? atlasRect(tileset.atlas ?? DEFAULT_ATLAS, x, y, sizeOf(tileset.tiles?.[tileKey(x, y)])) : null
  const scale = rect ? size / Math.max(rect.w, rect.h) : 1
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-sm bg-muted/40', className)}
      title={title}
      aria-hidden={title ? undefined : true}
      style={{ width: size, height: size }}
    >
      {/* exactly the tile's own rectangle: a tall or wide tile leaves the rest of the square empty, never its neighbours */}
      {known && rect && (
        <span
          style={{
            width: rect.w * scale,
            height: rect.h * scale,
            backgroundImage: `url(${tileset.dataUrl})`,
            backgroundPosition: `${-rect.x * scale}px ${-rect.y * scale}px`,
            backgroundSize: tileset.width && tileset.height ? `${tileset.width * scale}px ${tileset.height * scale}px` : undefined,
            backgroundRepeat: 'no-repeat',
            imageRendering: 'pixelated',
          }}
        />
      )}
    </span>
  )
}
