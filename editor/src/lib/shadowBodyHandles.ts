// The handles of a selected Shadow Body on the map: the maths, apart from Konva. The body is drawn as the game sees it on the
// picture: its front wall up from the foot, its roof above that (docs/lighting.md).
import type { ShadowBodyProps } from '../../../shared/engine/types'
import { SHADOW_BODY_HEIGHT_MAX, SHADOW_BODY_OFFSET_MAX, SHADOW_BODY_SIZE_MAX, shadowBox, shadowOval } from '../../../shared/engine/shadowBody'

export type ShadowBodyHandle = 'height' | 'depth' | 'rise' | 'left' | 'right' | 'move'
/** In the order they are stacked: the last one wins where two sit on the same place. */
export const SHADOW_BODY_HANDLES: readonly ShadowBodyHandle[] = ['move', 'left', 'right', 'depth', 'rise', 'height']

export interface Point {
  x: number
  y: number
}

/** Pixels everything snaps to while the magnet is on. */
export const SNAP_BODY_PX = 4
const MIN_SIZE = 4
/** The foot handle of a sprite's outline sits this far beside the anchor. */
export const FOOT_HANDLE_PX = 24

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Where each handle is, in map pixels (`rise` only with a sloped roof; the shape None has none). */
export function shadowBodyHandlePoints(props: ShadowBodyProps, anchor: Point): Partial<Record<ShadowBodyHandle, Point>> {
  // A sprite's outline has no sizes of its own: only the line it stands on moves.
  if (props.shape === 'outline') return { move: { x: anchor.x + FOOT_HANDLE_PX, y: anchor.y + props.offsetY } }
  if (props.shape === 'none') return {}
  if (props.shape === 'oval') {
    const o = shadowOval(props, anchor.x, anchor.y)
    return { move: { x: o.x, y: o.y }, left: { x: o.x - o.rx, y: o.y }, right: { x: o.x + o.rx, y: o.y }, depth: { x: o.x, y: o.y - o.ry } }
  }
  const b = shadowBox(props, anchor.x, anchor.y)
  const middle = (b.left + b.right) / 2
  const wall = b.front - b.height / 2
  return {
    move: { x: middle, y: wall },
    left: { x: b.left, y: wall },
    right: { x: b.right, y: wall },
    height: { x: middle, y: b.front - b.height },
    depth: { x: middle, y: b.back - b.height },
    // beside the middle: with a steep roof the ridge and the far edge are at the same height on the picture
    ...(props.roof === 'slope' ? { rise: { x: middle + (b.right - b.left) / 4, y: (b.back + b.front) / 2 - b.height - b.rise } } : {}),
  }
}

/** The props a handle dragged to `pointer` (map pixels) changes. Sides keep the other side where it is; `move` moves the foot. */
export function dragShadowBodyHandle(handle: ShadowBodyHandle, props: ShadowBodyProps, anchor: Point, pointer: Point, snap: boolean): Partial<ShadowBodyProps> {
  const b = shadowBox(props, anchor.x, anchor.y)
  const step = snap ? SNAP_BODY_PX : 1
  const to = (n: number, lo: number, hi: number) => clamp(Math.round(n / step) * step, lo, hi)
  if (props.shape === 'outline') return { offsetY: to(pointer.y - anchor.y, -SHADOW_BODY_OFFSET_MAX, SHADOW_BODY_OFFSET_MAX) }
  if (props.shape === 'oval') {
    // an oval is laid around its middle, so a side takes the other one along
    const o = shadowOval(props, anchor.x, anchor.y)
    if (handle === 'move') return { offsetX: to(pointer.x - anchor.x, -SHADOW_BODY_OFFSET_MAX, SHADOW_BODY_OFFSET_MAX), offsetY: to(pointer.y - anchor.y, -SHADOW_BODY_OFFSET_MAX, SHADOW_BODY_OFFSET_MAX) }
    if (handle === 'depth') return { depth: to(2 * (o.y - pointer.y), MIN_SIZE, SHADOW_BODY_SIZE_MAX) }
    return { width: to(2 * (handle === 'left' ? o.x - pointer.x : pointer.x - o.x), MIN_SIZE, SHADOW_BODY_SIZE_MAX) }
  }
  switch (handle) {
    case 'height':
      return { height: to(b.front - pointer.y, 0, SHADOW_BODY_HEIGHT_MAX) }
    case 'depth':
      return { depth: to(b.front - b.height - pointer.y, MIN_SIZE, SHADOW_BODY_SIZE_MAX) }
    case 'rise':
      return { rise: to((b.back + b.front) / 2 - b.height - pointer.y, 0, SHADOW_BODY_HEIGHT_MAX) }
    case 'left': {
      const width = to(b.right - pointer.x, MIN_SIZE, SHADOW_BODY_SIZE_MAX)
      return { width, offsetX: b.right - width / 2 - anchor.x }
    }
    case 'right': {
      const width = to(pointer.x - b.left, MIN_SIZE, SHADOW_BODY_SIZE_MAX)
      return { width, offsetX: b.left + width / 2 - anchor.x }
    }
    case 'move':
      return {
        offsetX: to(pointer.x - anchor.x, -SHADOW_BODY_OFFSET_MAX, SHADOW_BODY_OFFSET_MAX),
        offsetY: to(pointer.y + b.height / 2 - anchor.y, -SHADOW_BODY_OFFSET_MAX, SHADOW_BODY_OFFSET_MAX),
      }
  }
}

export function shadowBodyHandleCursor(handle: ShadowBodyHandle): string {
  if (handle === 'move') return 'move'
  return handle === 'left' || handle === 'right' ? 'ew-resize' : 'ns-resize'
}

/** Whether a patch changes anything. */
export function shadowBodyPatchChanges(props: ShadowBodyProps, patch: Partial<ShadowBodyProps>): boolean {
  return (Object.keys(patch) as (keyof ShadowBodyProps)[]).some((k) => props[k] !== patch[k])
}
