import { describe, expect, it } from 'vitest'
import type { LookMask, MaskComponent } from '../../../../shared/look/types'
import { lookOf, readsPicture, thumbSize, THUMB_PX } from './maskThumbs'

const part = (id: string, type: string, extra: object = {}) => ({ id, type, mode: 'add', ...extra }) as unknown as MaskComponent
const mask = (...components: MaskComponent[]): LookMask => ({ id: 'm', name: 'Mask', components, adjust: { exposure: 2 }, amount: 40, visible: false })

describe('thumbSize', () => {
  it('fits the longest side, never enlarges and is never empty', () => {
    expect(thumbSize(1280, 640)).toMatchObject({ w: THUMB_PX, h: THUMB_PX / 2 })
    expect(thumbSize(20, 10)).toEqual({ w: 20, h: 10, k: 1 })
    expect(thumbSize(4000, 1).h).toBe(1)
  })
})

describe('lookOf', () => {
  it('shows a mask as it selects: at full amount, also while it is switched off', () => {
    const [m] = lookOf(mask(part('a', 'linear'))).masks!
    expect(m.visible).toBeUndefined()
    expect(m.amount).toBeUndefined()
  })

  it('shows a part alone as if it added, also one that subtracts or is off', () => {
    const [m] = lookOf(part('b', 'radial', { mode: 'subtract', visible: false })).masks!
    expect(m.components).toHaveLength(1)
    expect(m.components[0]).toMatchObject({ id: 'b', mode: 'add', visible: undefined })
  })

  it('gives the same look for the same mask', () => {
    const m = mask(part('a', 'linear'))
    expect(lookOf(m)).toBe(lookOf(m))
  })
})

describe('readsPicture', () => {
  it('is true only for parts that look at the colours of what is under them', () => {
    expect(readsPicture([mask(part('a', 'linear'), part('b', 'height'))])).toBe(false)
    expect(readsPicture([mask(part('a', 'linear'), part('b', 'luminance'))])).toBe(true)
    expect(readsPicture([part('c', 'color')])).toBe(true)
  })
})
