import { describe, expect, it } from 'vitest'
import { DEFAULT_SOUND } from '../../../shared/engine/sound'
import type { SoundProps } from '../../../shared/engine/types'
import { dragSoundHandle, soundEdge, soundField, soundHandlePoints } from './soundHandles'

const sound = (p: Partial<SoundProps> = {}): SoundProps => ({ ...DEFAULT_SOUND, inner: 2, outer: 6, ...p })
const anchor = { x: 176, y: 192 }
const river = { areas: [{ id: 'a', cells: [[0, 0], [1, 0], [-1, 0]], shapes: [] }], width: 32, height: 32, offsetX: 0, offsetY: 0 }

describe('a sound from a point', () => {
  it('has its point and the two circles, their handles on the left', () => {
    expect(soundHandlePoints(sound(), anchor, null)).toEqual({ point: { x: 176, y: 176 }, inner: { x: 112, y: 176 }, outer: { x: -16, y: 176 } })
  })

  it('a dragged circle takes the distance to the pointer, in quarter tiles with the magnet', () => {
    const at = { x: 176 - 130, y: 176 }
    expect(dragSoundHandle('outer', sound(), anchor, null, at, true)).toEqual({ outer: 4 })
    expect(dragSoundHandle('outer', sound(), anchor, null, at, false)).toEqual({ outer: 4.05 })
  })

  it('the inner circle stays within the outer one', () => {
    expect(dragSoundHandle('inner', sound(), anchor, null, { x: -500, y: 176 }, true)).toEqual({ inner: 6 })
    expect(dragSoundHandle('outer', sound(), anchor, null, { x: 176, y: 176 }, true)).toEqual({ outer: 2 })
  })

  it('the point moves by whole pixels, or quarter tiles with the magnet', () => {
    expect(dragSoundHandle('point', sound(), anchor, null, { x: 187, y: 170 }, false)).toEqual({ offsetX: 11, offsetY: -22 })
    expect(dragSoundHandle('point', sound(), anchor, null, { x: 187, y: 170 }, true)).toEqual({ offsetX: 8, offsetY: -24 })
  })
})

describe('a sound from the Areas', () => {
  const p = sound({ from: 'area' })

  it('measures from their left edge and has no point', () => {
    const field = soundField(p, river, anchor)
    expect(soundEdge(p, anchor, field)).toEqual({ x: 128, y: 176 })
    expect(soundHandlePoints(p, anchor, field)).toEqual({ inner: { x: 64, y: 176 }, outer: { x: -64, y: 176 } })
    expect(dragSoundHandle('outer', p, anchor, field, { x: 0, y: 400 }, true)).toEqual({ outer: 4 })
  })

  it('without an Area there is nothing to drag', () => {
    expect(soundField(p, undefined, anchor)).toBeNull()
    expect(soundHandlePoints(p, anchor, null)).toEqual({})
  })
})
