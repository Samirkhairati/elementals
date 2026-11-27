// The handles of a selected Sight on the map: the maths, apart from Konva. They sit on the front polygon (the first
// direction it looks): the middle of the far edge (range), a far corner (spread), a near corner (width) and the eye.
import type { Facing, SightProps } from '../../../shared/engine/types'
import { SIGHT_OFFSET_MAX, SIGHT_RANGE_MAX, SIGHT_RANGE_MIN, SIGHT_SPREAD_MAX, SIGHT_WIDTH_MAX, sightEye, sightFacing, sightHalfWidth, turnFacing } from '../../../shared/engine/sight'

export type SightHandle = 'range' | 'spread' | 'width' | 'eye'
export const SIGHT_HANDLES: readonly SightHandle[] = ['width', 'spread', 'range', 'eye']

export interface Point {
  x: number
  y: number
}

const TILE = 32
const STEP: Record<Facing, Point> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }

/** Snap steps while the magnet is on: tiles for range and width, pixels for the eye, degrees for the spread. */
export const SNAP_TILES = 0.5
export const SNAP_EYE_PX = 4
export const SNAP_DEGREES = 5

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const snapTo = (n: number, step: number, on: boolean) => (on ? Math.round(n / step) * step : n)
const round2 = (n: number) => Math.round(n * 100) / 100

/** The way the handles point: the front when it looks that way, else the first direction it looks; null when it looks nowhere. */
export function sightHandleWay(props: SightProps, ownFacing: Facing): Facing | null {
  const base = sightFacing(props, ownFacing)
  if (props.directions.length === 0) return null
  return turnFacing(base, props.directions.includes('front') ? 'front' : props.directions[0])
}

/**
 * Where each handle is, in map pixels. The width handle keeps `minGap` px from the eye along the near edge (a beam with no
 * width would put it on the eye); `way` null (it looks nowhere) leaves only the eye.
 */
export function sightHandlePoints(props: SightProps, anchor: Point, way: Facing | null, minGap = 0): Partial<Record<SightHandle, Point>> {
  const eye = sightEye(props, anchor.x, anchor.y)
  if (!way) return { eye }
  const d = STEP[way]
  const p = { x: -d.y, y: d.x }
  const length = props.range * TILE
  const near = Math.max(sightHalfWidth(props, 0), minGap)
  const far = sightHalfWidth(props, length)
  return {
    eye,
    width: { x: eye.x + p.x * near, y: eye.y + p.y * near },
    spread: { x: eye.x + d.x * length + p.x * far, y: eye.y + d.y * length + p.y * far },
    range: { x: eye.x + d.x * length, y: eye.y + d.y * length },
  }
}

/**
 * The props a handle dragged to `pointer` (map pixels) changes, as a patch. Range and width snap to half a tile, the eye
 * to 4 px and the spread to 5 degrees while `snap` is on; off, range / width / eye are free (to the hundredth) and the
 * spread is whole degrees.
 */
export function dragSightHandle(handle: SightHandle, props: SightProps, anchor: Point, way: Facing | null, pointer: Point, snap: boolean): Partial<SightProps> {
  if (handle === 'eye') {
    return {
      offsetX: clamp(snapTo(pointer.x - anchor.x, SNAP_EYE_PX, snap), -SIGHT_OFFSET_MAX, SIGHT_OFFSET_MAX),
      offsetY: clamp(snapTo(pointer.y - anchor.y, SNAP_EYE_PX, snap), -SIGHT_OFFSET_MAX, SIGHT_OFFSET_MAX),
    }
  }
  if (!way) return {}
  const eye = sightEye(props, anchor.x, anchor.y)
  const d = STEP[way]
  const p = { x: -d.y, y: d.x }
  const rx = pointer.x - eye.x
  const ry = pointer.y - eye.y
  const along = rx * d.x + ry * d.y
  const across = Math.abs(rx * p.x + ry * p.y)
  switch (handle) {
    case 'range':
      return { range: round2(clamp(snapTo(along / TILE, SNAP_TILES, snap), SIGHT_RANGE_MIN, SIGHT_RANGE_MAX)) }
    case 'width':
      return { width: round2(clamp(snapTo((across * 2) / TILE, SNAP_TILES, snap), 0, SIGHT_WIDTH_MAX)) }
    case 'spread': {
      // The far corner sits at `range` tiles: its sideways distance beyond the near edge says the angle.
      const grow = Math.max(0, across - sightHalfWidth(props, 0))
      const degrees = (2 * Math.atan(grow / Math.max(1, props.range * TILE)) * 180) / Math.PI
      return { spread: clamp(snap ? snapTo(degrees, SNAP_DEGREES, true) : Math.round(degrees), 0, SIGHT_SPREAD_MAX) }
    }
  }
}

/** The props with a patch applied (what the live preview draws), only where the patch changes something. */
export function withSightPatch(props: SightProps, patch: Partial<SightProps>): SightProps {
  return { ...props, ...patch }
}

/** Whether a patch changes anything. */
export function sightPatchChanges(props: SightProps, patch: Partial<SightProps>): boolean {
  return (Object.keys(patch) as (keyof SightProps)[]).some((k) => props[k] !== patch[k])
}
