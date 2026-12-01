// The limits of a selected Camera, edited on the map (konva/KonvaCameraLimitHandles.tsx): a handle on each corner and edge of
// the box resizes it, one in the middle moves it. The box is in whole tiles (`limitX` / `limitY` / `limitW` / `limitH`), so a
// handle snaps to the tile grid; it is never smaller than one tile. A Camera limited to the map shows its handles on the map's
// edges, and dragging one makes it a box. Pure.

import type { CameraProps } from '../../../shared/engine/types'

const TILE = 32

export type LimitHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move'
export const LIMIT_HANDLES: readonly LimitHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'move']

/** A box of tiles, as the Camera stores it. */
export type LimitBox = Pick<CameraProps, 'limitX' | 'limitY' | 'limitW' | 'limitH'>

/** The box the camera is kept in: its own, or the whole map (in tiles, rounded up) when it is limited to the map. */
export function limitBoxOf(camera: Pick<CameraProps, 'limit' | 'limitX' | 'limitY' | 'limitW' | 'limitH'>, mapPx: { width: number; height: number }): LimitBox {
  if (camera.limit === 'box' && camera.limitW > 0 && camera.limitH > 0) return { limitX: camera.limitX, limitY: camera.limitY, limitW: camera.limitW, limitH: camera.limitH }
  return { limitX: 0, limitY: 0, limitW: Math.max(1, Math.ceil(mapPx.width / TILE)), limitH: Math.max(1, Math.ceil(mapPx.height / TILE)) }
}

/** Where each handle sits, in map pixels. */
export function limitHandlePoints(box: LimitBox): Record<LimitHandle, { x: number; y: number }> {
  const l = box.limitX * TILE
  const t = box.limitY * TILE
  const r = (box.limitX + box.limitW) * TILE
  const b = (box.limitY + box.limitH) * TILE
  const cx = (l + r) / 2
  const cy = (t + b) / 2
  return { nw: { x: l, y: t }, n: { x: cx, y: t }, ne: { x: r, y: t }, e: { x: r, y: cy }, se: { x: r, y: b }, s: { x: cx, y: b }, sw: { x: l, y: b }, w: { x: l, y: cy }, move: { x: cx, y: cy } }
}

/** The box after dragging `handle` of `from` to `point` (map pixels): its edges on the nearest grid lines, one tile at least. */
export function dragLimitHandle(handle: LimitHandle, from: LimitBox, point: { x: number; y: number }): LimitBox {
  if (handle === 'move') {
    return { ...from, limitX: Math.round(point.x / TILE - from.limitW / 2), limitY: Math.round(point.y / TILE - from.limitH / 2) }
  }
  let left = from.limitX
  let top = from.limitY
  let right = from.limitX + from.limitW
  let bottom = from.limitY + from.limitH
  const col = Math.round(point.x / TILE)
  const row = Math.round(point.y / TILE)
  if (handle.includes('w')) left = Math.min(col, right - 1)
  if (handle.includes('e')) right = Math.max(col, left + 1)
  if (handle.includes('n')) top = Math.min(row, bottom - 1)
  if (handle.includes('s')) bottom = Math.max(row, top + 1)
  return { limitX: left, limitY: top, limitW: right - left, limitH: bottom - top }
}

/** What to write to the Camera after a drag: the box (limited to it from now on), or null when nothing changed. */
export function limitPatch(camera: Pick<CameraProps, 'limit' | 'limitX' | 'limitY' | 'limitW' | 'limitH'>, box: LimitBox): Partial<CameraProps> | null {
  const same = camera.limit === 'box' && camera.limitX === box.limitX && camera.limitY === box.limitY && camera.limitW === box.limitW && camera.limitH === box.limitH
  return same ? null : { limit: 'box', ...box }
}

/** The cursor over a handle. */
export function limitHandleCursor(handle: LimitHandle): string {
  if (handle === 'move') return 'move'
  if (handle === 'n' || handle === 's') return 'ns-resize'
  if (handle === 'e' || handle === 'w') return 'ew-resize'
  return handle === 'nw' || handle === 'se' ? 'nwse-resize' : 'nesw-resize'
}
