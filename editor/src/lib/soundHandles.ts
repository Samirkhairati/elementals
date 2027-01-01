// The handles of a selected Sound on the map: the maths, apart from Konva (docs/audio.md "Sounds in the world"). One that comes from a
// point has that point and two circles round it: full volume within the inner one, silent from the outer one on. One that comes from
// the node's Areas has the same two distances from their edge.
import { SOUND_OFFSET_MAX, SOUND_RADIUS_MAX, fieldOfArea, type SoundField } from '../../../shared/engine/sound'
import type { AreaProps, SoundProps } from '../../../shared/engine/types'
import type { Point } from './shadowBodyHandles'

export type SoundHandle = 'outer' | 'point' | 'inner'
/** In the order they are stacked: the last one wins where two sit on the same place. */
export const SOUND_HANDLES: readonly SoundHandle[] = ['outer', 'point', 'inner']

const TILE = 32
/** Steps of the two distances in tiles, with the magnet and without. */
export const SOUND_SNAP = 0.25
export const SOUND_STEP = 0.05

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Where an area sound comes from, relative to the anchor; null for a point (or without an Area). */
export function soundField(p: SoundProps, area: unknown, anchor: Point): SoundField | null {
  if (p.from !== 'area' || !area) return null
  const field = fieldOfArea(area as AreaProps, anchor)
  return field.rects.length + field.shapes.length > 0 ? field : null
}

/** What the distances count from on the left side, where their handles are (a lamp's are on the right). */
export function soundEdge(p: SoundProps, anchor: Point, field: SoundField | null): Point {
  if (!field) return { x: anchor.x + p.offsetX, y: anchor.y + p.offsetY }
  const points = [...field.rects.map((r) => ({ x: r.left, y: (r.top + r.bottom) / 2 })), ...field.shapes.flatMap((s) => s.points)]
  const left = points.reduce((a, b) => (b.x < a.x ? b : a))
  return { x: anchor.x + left.x, y: anchor.y + left.y }
}

export function soundHandlePoints(p: SoundProps, anchor: Point, field: SoundField | null): Partial<Record<SoundHandle, Point>> {
  // Its Areas are not painted yet: there is nothing to measure from.
  if (p.from === 'area' && !field) return {}
  const edge = soundEdge(p, anchor, field)
  const at = (tiles: number) => ({ x: edge.x - tiles * TILE, y: edge.y })
  return { inner: at(p.inner), outer: at(p.outer), ...(p.from === 'point' ? { point: edge } : {}) }
}

/** The props a handle dragged to `pointer` changes; the inner circle stays within the outer one. */
export function dragSoundHandle(handle: SoundHandle, p: SoundProps, anchor: Point, field: SoundField | null, pointer: Point, snap: boolean): Partial<SoundProps> {
  if (handle === 'point') {
    const step = snap ? TILE / 4 : 1
    const to = (n: number) => clamp(Math.round(n / step) * step, -SOUND_OFFSET_MAX, SOUND_OFFSET_MAX)
    return { offsetX: to(pointer.x - anchor.x), offsetY: to(pointer.y - anchor.y) }
  }
  const edge = soundEdge(p, anchor, field)
  const px = field ? edge.x - pointer.x : Math.hypot(pointer.x - edge.x, pointer.y - edge.y)
  const step = snap ? SOUND_SNAP : SOUND_STEP
  const tiles = Math.round(Math.round(px / TILE / step) * step * 100) / 100
  return handle === 'inner' ? { inner: clamp(tiles, 0, p.outer) } : { outer: clamp(tiles, Math.max(0.5, p.inner), SOUND_RADIUS_MAX) }
}

export const soundHandleCursor = (handle: SoundHandle): string => (handle === 'point' ? 'move' : 'ew-resize')
