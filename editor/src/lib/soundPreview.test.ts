import { describe, expect, it } from 'vitest'
import { nearestZeroCrossing, positionAfter, wavePeaks } from './soundPreview'

describe('positionAfter', () => {
  it('stops at the end of a sound that plays once', () => {
    const once = { loop: false, loopStart: 0, loopEnd: 0 }
    expect(positionAfter(1, once, 3)).toBe(1)
    expect(positionAfter(9, once, 3)).toBe(3)
  })
  it('plays the intro once and then goes round between the loop points', () => {
    const loop = { loop: true, loopStart: 2, loopEnd: 5 }
    expect(positionAfter(1, loop, 10)).toBe(1)
    expect(positionAfter(5, loop, 10)).toBe(2)
    expect(positionAfter(9, loop, 10)).toBe(3)
    expect(positionAfter(11, { ...loop, loopEnd: 0 }, 10)).toBe(3)
  })
})

describe('wavePeaks', () => {
  it('keeps the highest and lowest sample of each part, over the channels', () => {
    const { min, max } = wavePeaks([new Float32Array([0, 0.5, -0.25, 0]), new Float32Array([-0.5, 0, 0, 0.75])], 2)
    expect([...max]).toEqual([0.5, 0.75])
    expect([...min]).toEqual([-0.5, -0.25])
  })
  it('works with fewer samples than parts, and with none', () => {
    expect([...wavePeaks([new Float32Array([1, -1])], 4).max]).toEqual([1, 1, 0, 0])
    expect([...wavePeaks([], 2).max]).toEqual([0, 0])
  })
})

describe('nearestZeroCrossing', () => {
  const rate = 1000
  const wave = Float32Array.from({ length: 1000 }, (_, i) => Math.sin((i / 100) * 2 * Math.PI + 0.01))
  it('moves to where the wave rises through zero, when one is near', () => {
    expect(nearestZeroCrossing(wave, rate, 0.205)).toBeCloseTo(0.2, 2)
    expect(nearestZeroCrossing(wave, rate, 0.25)).toBe(0.25)
    expect(nearestZeroCrossing(new Float32Array(10), rate, 0.005)).toBe(0.005)
  })
})
