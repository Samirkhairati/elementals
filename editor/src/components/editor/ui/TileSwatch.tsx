import type { TilesetData } from '@/types/editor'
import { cn } from '@/lib/utils'
import { TILE_SIZE } from '../../../../../shared/engine/constants'

/** One tile of a tileset, drawn at `size` pixels (pixelated); an empty square when there is no tile. */
export function TileSwatch({ tileset, x, y, size = TILE_SIZE, className, title }: { tileset: Pick<TilesetData, 'dataUrl' | 'width' | 'height'> | undefined; x?: number; y?: number; size?: number; className?: string; title?: string }) {
  const scale = size / TILE_SIZE
  const known = tileset && x !== undefined && y !== undefined
  return (
    <span
      className={cn('inline-block shrink-0 rounded-sm bg-muted/40', className)}
      title={title}
      aria-hidden={title ? undefined : true}
      style={{
        width: size,
        height: size,
        backgroundImage: known ? `url(${tileset.dataUrl})` : undefined,
        backgroundPosition: known ? `-${x * size}px -${y * size}px` : undefined,
        backgroundSize: known && tileset.width && tileset.height ? `${tileset.width * scale}px ${tileset.height * scale}px` : undefined,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
      }}
    />
  )
}
