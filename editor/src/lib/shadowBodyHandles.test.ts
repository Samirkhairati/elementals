import { describe, expect, it } from 'vitest'
import { DEFAULT_SHADOW_BODY } from '../../../shared/engine/shadowBody'
import type { ShadowBodyProps } from '../../../shared/engine/types'
import { dragShadowBodyHandle, shadowBodyHandlePoints, shadowBodyPatchChanges } from './shadowBodyHandles'

const at = { x: 100, y: 200 }
const flat: ShadowBodyProps = { ...DEFAULT_SHADOW_BODY }
const sloped: ShadowBodyProps = { ...flat, roof: 'slope', rise: 20 }

describe('the handles of a Shadow Body', () => {
  it('sit on the wall and the roof as they are on the picture; the ridge only with a sloped roof', () => {
    expect(shadowBodyHandlePoints(flat, at)).toEqual({
      move: { x: 100, y: 168 },
      left: { x: 68, y: 168 },
      right: { x: 132, y: 168 },
      height: { x: 100, y: 136 },
      depth: { x: 100, y: 104 },
    })
    expect(shadowBodyHandlePoints(sloped, at).rise).toEqual({ x: 116, y: 100 })
  })

  it('dropping a handle where it is changes nothing', () => {
    const places = shadowBodyHandlePoints(sloped, at)
    for (const [handle, p] of Object.entries(places)) {
      expect(shadowBodyPatchChanges(sloped, dragShadowBodyHandle(handle as keyof typeof places, sloped, at, p, true))).toBe(false)
    }
  })

  it('height, depth and rise follow the pointer, on 4 px steps with the magnet', () => {
    expect(dragShadowBodyHandle('height', flat, at, { x: 0, y: 99 }, true)).toEqual({ height: 100 })
    expect(dragShadowBodyHandle('height', flat, at, { x: 0, y: 99 }, false)).toEqual({ height: 101 })
    expect(dragShadowBodyHandle('height', flat, at, { x: 0, y: 500 }, true)).toEqual({ height: 0 })
    expect(dragShadowBodyHandle('depth', flat, at, { x: 0, y: 76 }, true)).toEqual({ depth: 60 })
    expect(dragShadowBodyHandle('depth', flat, at, { x: 0, y: 300 }, true)).toEqual({ depth: 4 })
    expect(dragShadowBodyHandle('rise', sloped, at, { x: 0, y: 80 }, true)).toEqual({ rise: 40 })
  })

  it('a side keeps the other side where it is; the round one moves the foot', () => {
    expect(dragShadowBodyHandle('right', flat, at, { x: 152, y: 0 }, true)).toEqual({ width: 84, offsetX: 10 })
    expect(dragShadowBodyHandle('left', flat, at, { x: 48, y: 0 }, true)).toEqual({ width: 84, offsetX: -10 })
    expect(dragShadowBodyHandle('move', flat, at, { x: 108, y: 160 }, true)).toEqual({ offsetX: 8, offsetY: -8 })
  })
})

describe('a sprite outline', () => {
  it('has one handle: the line it stands on', () => {
    const outline = { ...DEFAULT_SHADOW_BODY, shape: 'outline' as const, offsetY: -4 }
    const points = shadowBodyHandlePoints(outline, { x: 100, y: 200 })
    expect(Object.keys(points)).toEqual(['move'])
    expect(points.move!.y).toBe(196)
    expect(dragShadowBodyHandle('move', outline, { x: 100, y: 200 }, { x: 90, y: 207 }, false)).toEqual({ offsetY: 7 })
  })
})
