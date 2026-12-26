// The handles of a selected Light on the map: the maths, apart from Konva (docs/lighting.md). A lamp has its foot, its bulb straight
// above it, the edge of its light and, for a cone, where it points and how wide it opens. The sun has the arrow its shadows fall along.
import type { LightProps } from '../../../shared/engine/types'
import { LIGHT_HEIGHT_PX_MAX, LIGHT_OFFSET_MAX, LIGHT_RADIUS_MAX } from '../../../shared/engine/light'
import { sunAt } from '../../../shared/sun'
import type { SunSettings } from '../../../shared/gameSettings'
import type { Point } from './shadowBodyHandles'

export type LightHandle = 'foot' | 'bulb' | 'radius' | 'aim' | 'spread' | 'sun'
/** In the order they are stacked: the last one wins where two sit on the same place. */
export const LIGHT_HANDLES: readonly LightHandle[] = ['radius', 'spread', 'aim', 'foot', 'bulb', 'sun']

/** The sun's arrow is the shadow of a pole this tall, at the node. */
export const SUN_POLE_PX = 72

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const rad = (deg: number) => (deg * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI
const on = (from: Point, angle: number, d: number): Point => ({ x: from.x + Math.cos(rad(angle)) * d, y: from.y + Math.sin(rad(angle)) * d })

export const lampFoot = (p: LightProps, anchor: Point): Point => ({ x: anchor.x + p.offsetX, y: anchor.y + p.offsetY })

/** Where each handle is, in map pixels. `hour` and `settings`: the sun shown now. */
export function lightHandlePoints(p: LightProps, anchor: Point, now: { hour: number; settings: SunSettings }): Partial<Record<LightHandle, Point>> {
  if (p.type === 'sun') {
    if (!p.shines) return {}
    const sun = sunAt(now.hour, now.settings)
    return { sun: { x: anchor.x + sun.x * SUN_POLE_PX, y: anchor.y + sun.y * SUN_POLE_PX } }
  }
  const foot = lampFoot(p, anchor)
  const bulb = { x: foot.x, y: foot.y - p.height }
  if (p.type === 'point') return { foot, bulb, radius: { x: foot.x + p.radius, y: foot.y } }
  return { foot, bulb, radius: on(foot, p.direction, p.radius), aim: on(foot, p.direction, p.radius * 0.6), spread: on(foot, p.direction + p.spread / 2, p.radius * 0.8) }
}

/** The props a handle dragged to `pointer` changes. Aiming the sun holds it at the hour it points to. */
export function dragLightHandle(handle: LightHandle, p: LightProps, anchor: Point, pointer: Point, now: { hour: number }, step = 1): Partial<LightProps> {
  const to = (n: number, lo: number, hi: number) => clamp(Math.round(n / step) * step, lo, hi)
  const foot = lampFoot(p, anchor)
  const angle = deg(Math.atan2(pointer.y - foot.y, pointer.x - foot.x))
  switch (handle) {
    case 'foot':
      return { offsetX: to(pointer.x - anchor.x, -LIGHT_OFFSET_MAX, LIGHT_OFFSET_MAX), offsetY: to(pointer.y - anchor.y, -LIGHT_OFFSET_MAX, LIGHT_OFFSET_MAX) }
    case 'bulb':
      return { height: to(foot.y - pointer.y, 1, LIGHT_HEIGHT_PX_MAX) }
    case 'radius':
      return { radius: to(Math.hypot(pointer.x - foot.x, pointer.y - foot.y), 8, LIGHT_RADIUS_MAX) }
    case 'aim':
      return { direction: Math.round((angle + 360) % 360) }
    case 'spread': {
      const off = Math.abs(((angle - p.direction + 540) % 360) - 180)
      return { spread: clamp(Math.round(off * 2), 5, 360) }
    }
    case 'sun': {
      const x = clamp((pointer.x - anchor.x) / SUN_POLE_PX, -p.maxLength, p.maxLength)
      const y = clamp((pointer.y - anchor.y) / SUN_POLE_PX, -1.5, 1.5)
      // the way back from a shadow's length to the hour (sunAt): x = -cos / sin of the sun's way
      const way = Math.atan2(1, -x) / Math.PI
      const night = now.hour < 6 || now.hour >= 18
      const hour = (night ? 18 : 6) + way * 12
      return { clock: false, hour: (Math.round(hour * 20) / 20) % 24, tilt: Math.round(y * 20) / 20 }
    }
  }
}

export function lightHandleCursor(handle: LightHandle): string {
  if (handle === 'bulb') return 'ns-resize'
  return handle === 'radius' ? 'ew-resize' : 'move'
}
