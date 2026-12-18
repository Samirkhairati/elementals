// The parts of an autotile drawn as Godot draws peering bits (lib/autotileLabel.ts `partShape`): the labels on the picture,
// the parts under the pointer, and the little pictures of the Patterns list.

import { partsOfMode, type AutotileBit, type AutotileMode, type AutotilePart, type AutotileTerrain } from '../../../../../shared/autotile'
import { partShape } from '@/lib/autotileLabel'

/** What a part of a tile is labelled (the middle or a bit). */
export const labelOf = (tile: { center?: string; bits: Partial<Record<AutotileBit, string>> }, part: AutotilePart): string | undefined =>
  part === 'center' ? tile.center : tile.bits[part as AutotileBit]

interface PartShapesProps {
  mode: AutotileMode
  tile: { center?: string; bits: Partial<Record<AutotileBit, string>> }
  terrains: readonly AutotileTerrain[]
  /** Where the tile's top-left corner is and how big it is drawn, in svg pixels. */
  x: number
  y: number
  size: number
  /** Every part, labelled or not (the hover view); else only the labelled ones. */
  all?: boolean
  /** The part to ring (under the pointer) and the colour it would get. */
  hot?: AutotilePart | null
  hotColor?: string
  opacity?: number
}

/** The tile's parts as shapes in their terrains' colours. */
export function PartShapes({ mode, tile, terrains, x, y, size, all, hot, hotColor, opacity = 0.65 }: PartShapesProps) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {partsOfMode(mode).map((p) => {
        const id = labelOf(tile, p)
        const color = id ? terrains.find((t) => t.id === id)?.color : undefined
        if (!color && !all && p !== hot) return null
        const isHot = p === hot
        const fill = isHot && hotColor ? hotColor : color ?? 'rgba(255,255,255,.12)'
        return (
          <path
            key={p}
            d={partShape(mode, p, size)}
            fill={fill}
            fillOpacity={color || isHot ? opacity : 1}
            stroke={isHot ? '#facc15' : all ? 'rgba(255,255,255,.8)' : 'rgba(0,0,0,.5)'}
            strokeWidth={isHot ? 2 : 1}
            data-part={p}
          />
        )
      })}
    </g>
  )
}

/** A small picture of a pattern: its parts on a dark tile. */
export function PatternIcon({ mode, center, bits, terrains, size }: { mode: AutotileMode; center?: string; bits: Partial<Record<AutotileBit, string>>; terrains: readonly AutotileTerrain[]; size: number }) {
  return (
    <svg width={size} height={size} aria-hidden className="block">
      <rect width={size} height={size} fill="rgba(0,0,0,.45)" />
      <PartShapes mode={mode} tile={{ center, bits }} terrains={terrains} x={0} y={0} size={size} all opacity={0.95} />
    </svg>
  )
}
