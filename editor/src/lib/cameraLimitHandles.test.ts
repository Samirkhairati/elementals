import { describe, expect, it } from 'vitest'
import { DEFAULT_CAMERA } from '../../../shared/engine/camera'
import { dragLimitHandle, limitBoxOf, limitHandleCursor, limitHandlePoints, limitPatch } from './cameraLimitHandles'

const box = { limitX: 2, limitY: 3, limitW: 10, limitH: 6 }

describe('camera limit handles', () => {
  it('the box is its own, or the whole map in tiles when it is limited to the map (or has no size)', () => {
    expect(limitBoxOf({ ...DEFAULT_CAMERA, limit: 'box', ...box }, { width: 640, height: 480 })).toEqual(box)
    expect(limitBoxOf(DEFAULT_CAMERA, { width: 650, height: 480 })).toEqual({ limitX: 0, limitY: 0, limitW: 21, limitH: 15 })
    expect(limitBoxOf({ ...DEFAULT_CAMERA, limit: 'box', limitW: 0 }, { width: 64, height: 64 })).toEqual({ limitX: 0, limitY: 0, limitW: 2, limitH: 2 })
  })

  it('puts a handle on each corner and edge (map pixels) and one in the middle', () => {
    const at = limitHandlePoints(box)
    expect(at.nw).toEqual({ x: 64, y: 96 })
    expect(at.se).toEqual({ x: 384, y: 288 })
    expect(at.n).toEqual({ x: 224, y: 96 })
    expect(at.move).toEqual({ x: 224, y: 192 })
  })

  it('an edge or corner snaps to the nearest grid line and keeps the opposite side; a tile at least', () => {
    expect(dragLimitHandle('e', box, { x: 500, y: 0 })).toEqual({ ...box, limitW: 14 })
    expect(dragLimitHandle('nw', box, { x: 0, y: 30 })).toEqual({ limitX: 0, limitY: 1, limitW: 12, limitH: 8 })
    expect(dragLimitHandle('w', box, { x: 9999, y: 0 })).toEqual({ ...box, limitX: 11, limitW: 1 })
    expect(dragLimitHandle('s', box, { x: 0, y: -500 })).toEqual({ ...box, limitH: 1 })
  })

  it('the middle handle moves the box by whole tiles', () => {
    expect(dragLimitHandle('move', box, { x: 224 + 70, y: 192 - 40 })).toEqual({ ...box, limitX: 4, limitY: 2 })
  })

  it('writes the box (and limit: box) only when it changed', () => {
    expect(limitPatch({ ...DEFAULT_CAMERA, limit: 'box', ...box }, box)).toBeNull()
    expect(limitPatch(DEFAULT_CAMERA, box)).toEqual({ limit: 'box', ...box })
    expect(limitHandleCursor('ne')).toBe('nesw-resize')
    expect(limitHandleCursor('move')).toBe('move')
  })
})
