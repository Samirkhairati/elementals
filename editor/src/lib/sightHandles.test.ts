import { describe, expect, it } from 'vitest'
import { DEFAULT_SIGHT, normalizeSight, sightPolygons } from '../../../shared/engine/index'
import type { SightProps } from '../../../shared/engine/index'
import { dragSightHandle, sightHandlePoints, sightHandleWay, sightPatchChanges, withSightPatch } from './sightHandles'

const anchor = { x: 160, y: 96 } // eye (160, 80)
const sight = (patch: Partial<SightProps> = {}): SightProps => ({ ...DEFAULT_SIGHT, ...patch })

describe('sightHandleWay', () => {
  it('is the front, or the first direction it looks, or nothing', () => {
    expect(sightHandleWay(sight(), 'down')).toBe('down')
    expect(sightHandleWay(sight({ directions: ['back', 'front'] }), 'down')).toBe('down')
    expect(sightHandleWay(sight({ directions: ['back'] }), 'down')).toBe('up')
    expect(sightHandleWay(sight({ directions: ['left'] }), 'up')).toBe('left')
    expect(sightHandleWay(sight({ facing: 'right' }), 'up')).toBe('right')
    expect(sightHandleWay(sight({ directions: [] }), 'up')).toBeNull()
  })
})

describe('sightHandlePoints', () => {
  it('puts the handles on the front polygon: far edge middle, far corner, near corner, the eye', () => {
    const props = sight({ range: 3, width: 2, spread: 90 })
    const pts = sightHandlePoints(props, anchor, 'down')
    expect(pts.eye).toEqual({ x: 160, y: 80 })
    expect(pts.range).toEqual({ x: 160, y: 176 })
    // facing down: sideways is -x; the near half-width is 32, the far one 32 + 96
    expect(pts.width).toEqual({ x: 128, y: 80 })
    expect(pts.spread!.x).toBeCloseTo(160 - 128, 6)
    expect(pts.spread!.y).toBe(176)
    // they are corners of the drawn polygon
    const [poly] = sightPolygons(props, anchor.x, anchor.y, 'down')
    for (const key of ['width', 'spread'] as const) expect(poly.some((p) => Math.abs(p.x - pts[key]!.x) < 1e-6 && Math.abs(p.y - pts[key]!.y) < 1e-6)).toBe(true)
  })

  it('keeps the width handle off the eye when there is no width, and has only the eye when it looks nowhere', () => {
    const pts = sightHandlePoints(sight({ width: 0 }), anchor, 'up', 10)
    expect(pts.width).toEqual({ x: 170, y: 80 })
    expect(Object.keys(sightHandlePoints(sight({ directions: [] }), anchor, null))).toEqual(['eye'])
  })
})

describe('dragSightHandle', () => {
  const props = sight({ range: 3 })
  it('range: how far the pointer is along the beam, half tiles with the magnet', () => {
    expect(dragSightHandle('range', props, anchor, 'down', { x: 160, y: 80 + 5.2 * 32 }, true)).toEqual({ range: 5 })
    expect(dragSightHandle('range', props, anchor, 'down', { x: 160, y: 80 + 5.3 * 32 }, true)).toEqual({ range: 5.5 })
    expect(dragSightHandle('range', props, anchor, 'down', { x: 160, y: 80 + 5.3 * 32 }, false)).toEqual({ range: 5.3 })
    // never below half a tile or past the limit, and not backwards
    expect(dragSightHandle('range', props, anchor, 'down', { x: 160, y: 0 }, true)).toEqual({ range: 0.5 })
    expect(dragSightHandle('range', props, anchor, 'down', { x: 160, y: 99999 }, false)).toEqual({ range: 30 })
  })

  it('range follows the way it faces', () => {
    expect(dragSightHandle('range', props, anchor, 'right', { x: 160 + 64, y: 80 }, true)).toEqual({ range: 2 })
    expect(dragSightHandle('range', props, anchor, 'up', { x: 160, y: 80 - 96 }, true)).toEqual({ range: 3 })
    expect(dragSightHandle('range', props, anchor, 'left', { x: 160 - 33, y: 80 }, false)).toEqual({ range: 1.03 })
  })

  it('width: twice the sideways distance, on either side', () => {
    expect(dragSightHandle('width', props, anchor, 'down', { x: 160 - 32, y: 80 }, true)).toEqual({ width: 2 })
    expect(dragSightHandle('width', props, anchor, 'down', { x: 160 + 40, y: 80 }, true)).toEqual({ width: 2.5 })
    expect(dragSightHandle('width', props, anchor, 'down', { x: 160, y: 80 }, true)).toEqual({ width: 0 })
  })

  it('spread: the angle the far corner makes with the range', () => {
    const p = sight({ range: 2, width: 0 })
    // 64 px out at 64 px ahead = 45 degrees each side = 90 in all
    expect(dragSightHandle('spread', p, anchor, 'down', { x: 160 + 64, y: 144 }, true)).toEqual({ spread: 90 })
    expect(dragSightHandle('spread', p, anchor, 'down', { x: 160 + 20, y: 144 }, false)).toEqual({ spread: Math.round((2 * Math.atan(20 / 64) * 180) / Math.PI) })
    expect(dragSightHandle('spread', p, anchor, 'down', { x: 160, y: 144 }, true)).toEqual({ spread: 0 })
    // the near half-width does not count towards the angle
    expect(dragSightHandle('spread', sight({ range: 2, width: 2 }), anchor, 'down', { x: 160 + 32, y: 144 }, true)).toEqual({ spread: 0 })
  })

  it('eye: the pointer, relative to the anchor, 4 px steps with the magnet', () => {
    expect(dragSightHandle('eye', props, anchor, 'down', { x: 171, y: 61 }, true)).toEqual({ offsetX: 12, offsetY: -36 })
    expect(dragSightHandle('eye', props, anchor, 'down', { x: 171, y: 61 }, false)).toEqual({ offsetX: 11, offsetY: -35 })
    // with no direction the eye still moves
    expect(dragSightHandle('eye', sight({ directions: [] }), anchor, null, { x: 160, y: 96 }, true)).toEqual({ offsetX: 0, offsetY: 0 })
    expect(dragSightHandle('range', sight({ directions: [] }), anchor, null, { x: 0, y: 0 }, true)).toEqual({})
  })

  it('a dragged result is a valid Sight again', () => {
    const patch = dragSightHandle('spread', props, anchor, 'down', { x: 500, y: 176 }, false)
    expect(normalizeSight(withSightPatch(props, patch)).spread).toBe(patch.spread)
  })
})

describe('sightPatchChanges', () => {
  it('tells an empty or equal patch from a real one', () => {
    expect(sightPatchChanges(sight(), {})).toBe(false)
    expect(sightPatchChanges(sight(), { range: 4 })).toBe(false)
    expect(sightPatchChanges(sight(), { range: 4.5 })).toBe(true)
  })
})
