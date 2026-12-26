// Shadow Bodies and the sun (shared/engine/shadowBody.ts, shared/sun.ts; docs/lighting.md).
import { describe, expect, it } from 'vitest'
import { createDefaultComponent, normalizeProps } from '../../../shared/engine/components'
import { DEFAULT_SHADOW_BODY, heightAt, inShadow, shadowBox, shadowBoxOnScreen, shadowOval, shadowPolygon } from '../../../shared/engine/shadowBody'
import type { ShadowBodyProps } from '../../../shared/engine/types'
import { defaultGameSettings } from '../../../shared/gameSettings'
import { hourLabel, normalizeHour, sunAt } from '../../../shared/sun'

const body = (over: Partial<ShadowBodyProps> = {}): ShadowBodyProps => ({ ...DEFAULT_SHADOW_BODY, ...over })
/** 64 wide, 32 deep, 64 high, its foot at (100, 200): x 68..132, ground y 168..200. */
const box = (over: Partial<ShadowBodyProps> = {}) => shadowBox(body(over), 100, 200)

describe('the Shadow Body component', () => {
  it('has defaults and cleans what it reads', () => {
    expect(createDefaultComponent('ShadowBody')).toEqual(DEFAULT_SHADOW_BODY)
    expect(normalizeProps('ShadowBody', { width: -4, height: 99999, roof: 'dome', casts: 'yes', extra: 1 })).toEqual({ ...DEFAULT_SHADOW_BODY, width: 1, height: 1024 })
  })

  it('stands bottom-centre on the anchor, moved by its foot', () => {
    expect(box()).toEqual({ left: 68, right: 132, back: 168, front: 200, height: 64, rise: 0, casts: true })
    expect(box({ offsetX: 10, offsetY: -20 })).toMatchObject({ left: 78, right: 142, back: 148, front: 180 })
  })

  it('a sloped roof has its ridge in the middle; a flat one ignores the rise', () => {
    const sloped = box({ roof: 'slope', rise: 20 })
    expect(heightAt(sloped, 100, 184)).toBe(84)
    expect(heightAt(sloped, 100, 168)).toBe(64)
    expect(heightAt(box({ rise: 20 }), 100, 184)).toBe(64)
    expect(heightAt(sloped, 60, 184)).toBe(0)
  })

  it('an oval is laid around the foot', () => {
    expect(shadowOval(body({ shape: 'oval', width: 40, depth: 16, offsetY: -2 }), 100, 200)).toMatchObject({ x: 100, y: 198, rx: 20, ry: 8, darkness: DEFAULT_SHADOW_BODY.darkness })
  })

  it('covers its wall and its roof on the picture', () => {
    expect(shadowBoxOnScreen(box())).toEqual({ x: 68, y: 104, width: 64, height: 96 })
    expect(shadowBoxOnScreen(box({ roof: 'slope', rise: 40 }))).toEqual({ x: 68, y: 80, width: 64, height: 120 })
  })
})

describe('the sun', () => {
  const settings = defaultGameSettings().sun
  it('rises on the right (shadows fall left), stands high at noon and sets on the left', () => {
    expect(sunAt(8, settings).x).toBeLessThan(-1)
    expect(sunAt(12, settings).x).toBeCloseTo(0)
    expect(sunAt(16, settings).x).toBeGreaterThan(1)
    expect(sunAt(15, settings).x).toBeCloseTo(1)
    expect(sunAt(12, settings).y).toBe(settings.tilt)
  })

  it('shadows are never longer than the setting and fade out at sunrise and sunset', () => {
    for (let h = 0; h < 24; h += 0.25) expect(Math.abs(sunAt(h, settings).x)).toBeLessThanOrEqual(settings.maxLength)
    expect(sunAt(18, settings).strength).toBeCloseTo(0)
    expect(sunAt(6, settings).strength).toBeCloseTo(0)
    expect(sunAt(12, settings).strength).toBe(settings.darkness)
  })

  it('the moon throws weaker shadows; switched off there are none', () => {
    expect(sunAt(0, settings)).toMatchObject({ night: true, strength: settings.darkness * settings.moon })
    expect(sunAt(12, { ...settings, shadows: false }).strength).toBe(0)
  })

  it('takes any number as an hour', () => {
    expect(normalizeHour(25.5)).toBe(1.5)
    expect(normalizeHour(-1)).toBe(23)
    expect(normalizeHour('x')).toBe(12)
    expect(hourLabel(14.5)).toBe('14:30')
    expect(hourLabel(23.999)).toBe('00:00')
  })
})

describe('shadows', () => {
  const evening = { x: 1, y: 0 }

  it('the outline on the ground reaches the height times the sun', () => {
    const p = shadowPolygon(box(), evening)
    expect(Math.min(...p.map((q) => q.x))).toBe(68)
    expect(Math.max(...p.map((q) => q.x))).toBe(132 + 64)
    expect([Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.y))]).toEqual([168, 200])
    expect(shadowPolygon(box({ casts: false }), evening)).toEqual([])
    expect(shadowPolygon(box({ height: 0 }), evening)).toEqual([])
  })

  it('a point right of the body is in its evening shadow, one left of it or past the end is not', () => {
    const boxes = [box()]
    expect(inShadow(boxes, evening, 150, 184)).toBe(true)
    expect(inShadow(boxes, evening, 190, 184)).toBe(true)
    expect(inShadow(boxes, evening, 200, 184)).toBe(false)
    expect(inShadow(boxes, evening, 50, 184)).toBe(false)
    expect(inShadow(boxes, evening, 150, 210)).toBe(false)
  })

  it('climbs a wall: the higher up, the less of it is in shadow', () => {
    const boxes = [box()]
    expect(inShadow(boxes, evening, 160, 184, 20)).toBe(true)
    expect(inShadow(boxes, evening, 160, 184, 50)).toBe(false)
  })
})
