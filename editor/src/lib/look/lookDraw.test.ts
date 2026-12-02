import { describe, expect, it } from 'vitest'
import { paddedArea } from './lookDraw'

describe('paddedArea', () => {
  const area = { x: 320, y: 320, w: 640, h: 320 }

  it('grows the visible area by half its longer side on each side, in whole tiles', () => {
    expect(paddedArea(area, undefined, 1)).toEqual({ x: 0, y: 0, w: 1280, h: 960 })
  })

  it('stays inside the layer', () => {
    expect(paddedArea(area, { x: 160, y: 288, w: 2000, h: 2000 }, 1)).toEqual({ x: 160, y: 288, w: 1120, h: 352 + 320 })
  })

  it('never shrinks the visible area when it reaches past the layer', () => {
    expect(paddedArea(area, { x: 400, y: 400, w: 64, h: 64 }, 1)).toEqual(area)
  })

  it('keeps enough resolution for the screen: less margin on a big area', () => {
    const big = { x: 0, y: 0, w: 3840, h: 2000 }
    const out = paddedArea(big, undefined, 1)
    expect(Math.max(out.w, out.h)).toBeLessThanOrEqual(4096)
    expect(out.x).toBeLessThan(0)
  })

  it('pads more when the screen shows fewer pixels than the map has (zoomed out)', () => {
    const big = { x: 0, y: 0, w: 3840, h: 2000 }
    expect(paddedArea(big, undefined, 0.5).w).toBe(3840 + 2 * 1920)
  })
})
