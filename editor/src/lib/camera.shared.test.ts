// shared/engine/camera.ts: what a Camera looks at, may show, and the bounds the game's camera scrolls in.
import { describe, expect, it } from 'vitest'
import { CAMERA_ZOOM_MAX, DEFAULT_CAMERA, cameraBounds, cameraLimits, cameraLook, cameraView, clampRect, clampZoom, easeInOut } from '../../../shared/engine/camera'
import { createDefaultComponent, normalizeProps } from '../../../shared/engine/components'

describe('camera geometry', () => {
  it('looks at the anchor moved by the offset; the default is the body of a character', () => {
    expect(cameraLook({ x: 100, y: 200 }, DEFAULT_CAMERA)).toEqual({ x: 100, y: 176 })
    expect(cameraLook({ x: 100, y: 200 }, { offsetX: 8, offsetY: 0 })).toEqual({ x: 108, y: 200 })
  })

  it('limits: the map, or a box of tiles with a size', () => {
    const map = { width: 640, height: 480 }
    expect(cameraLimits(null, map)).toEqual({ x: 0, y: 0, width: 640, height: 480 })
    expect(cameraLimits({ ...DEFAULT_CAMERA, limit: 'box', limitX: 2, limitY: 1, limitW: 10, limitH: 5 }, map)).toEqual({ x: 64, y: 32, width: 320, height: 160 })
    expect(cameraLimits({ ...DEFAULT_CAMERA, limit: 'box', limitW: 0, limitH: 5 }, map)).toEqual({ x: 0, y: 0, width: 640, height: 480 })
  })

  it('bounds grow to the view where the limits are smaller, centred on them', () => {
    expect(cameraBounds({ x: 0, y: 0, width: 2000, height: 1000 }, { width: 1024, height: 576 })).toEqual({ x: 0, y: 0, width: 2000, height: 1000 })
    expect(cameraBounds({ x: 100, y: 0, width: 400, height: 1000 }, { width: 1024, height: 576 })).toEqual({ x: 100 - 312, y: 0, width: 1024, height: 1000 })
  })

  it('the view is the game view over the zoom; clampRect keeps it inside (centred when larger)', () => {
    expect(cameraView({ x: 512, y: 288 }, { width: 1024, height: 576 }, 2)).toEqual({ x: 256, y: 144, width: 512, height: 288 })
    const bounds = { x: 0, y: 0, width: 1000, height: 300 }
    expect(clampRect({ x: -50, y: 10, width: 200, height: 100 }, bounds)).toEqual({ x: 0, y: 10, width: 200, height: 100 })
    expect(clampRect({ x: 900, y: 0, width: 200, height: 400 }, bounds)).toEqual({ x: 800, y: -50, width: 200, height: 400 })
  })

  it('zoom is clamped, the ease runs 0 to 1 symmetrically', () => {
    expect(clampZoom(99)).toBe(CAMERA_ZOOM_MAX)
    expect(clampZoom(Number.NaN)).toBe(1)
    expect([easeInOut(0), easeInOut(0.5), easeInOut(1)]).toEqual([0, 0.5, 1])
    expect(easeInOut(0.25) + easeInOut(0.75)).toBeCloseTo(1)
  })
})

describe('the Camera component', () => {
  it('defaults to the current camera on the body, and cleans what it reads', () => {
    expect(createDefaultComponent('Camera')).toEqual(DEFAULT_CAMERA)
    const c = normalizeProps('Camera', { current: false, zoom: 40, limit: 'nowhere', lag: -3, extra: 1 })
    expect(c).toEqual({ ...DEFAULT_CAMERA, current: false, zoom: 4, lag: 0 })
  })
})
