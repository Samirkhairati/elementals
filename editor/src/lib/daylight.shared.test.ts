import { describe, expect, it } from 'vitest'
import { crossDaylight, daylightOf } from '../../../shared/light/daylight'
import { DEFAULT_LIGHT } from '../../../shared/engine/light'
import { defaultGameSettings } from '../../../shared/gameSettings'
import { sunSettingsOf } from '../../../shared/light/frame'
import type { LightProps } from '../../../shared/engine/types'

const settings = defaultGameSettings().sun
const sun = (props: Partial<LightProps>) => ({ ...DEFAULT_LIGHT, type: 'sun', clock: false, ...props }) as LightProps
const day = (props: Partial<LightProps> | null, hour = 9, time = 100) => daylightOf(props && sun(props), props ? sunSettingsOf(settings, sun(props)) : settings, hour, time)

describe('crossDaylight', () => {
  const sunny = day({ rays: true, clouds: 0.5, level: 1, mist: 0 })
  const cave = day({ shines: false, level: 0.4, mist: 0.6 })

  it('starts as the one and ends as the other', () => {
    expect(crossDaylight(sunny, cave, 0)).toBe(sunny)
    expect(crossDaylight(sunny, cave, 1)).toBe(cave)
  })

  it('is half as dark half the way', () => {
    const half = crossDaylight(sunny, cave, 0.5)
    expect(half.level[0]).toBeCloseTo((sunny.level[0] + cave.level[0]) / 2)
    expect(half.sun.strength).toBeCloseTo(sunny.sun.strength / 2)
  })

  it('what only one of them has fades', () => {
    const early = crossDaylight(sunny, cave, 0.25)
    expect(early.rays!.intensity).toBeCloseTo(sunny.rays!.intensity * 0.75)
    expect(early.rays!.count).toBe(sunny.rays!.count)
    expect(early.sky!.clouds!.dark).toBeCloseTo(sunny.sky!.clouds!.dark * 0.75)
    expect(early.sky!.mist!.amount).toBeCloseTo(cave.sky!.mist!.amount * 0.25)
  })

  it('rays that lie elsewhere do not sweep across: the old ones go, then the new ones come', () => {
    const evening = day({ rays: true, rayCount: 30 }, 16)
    const before = crossDaylight(sunny, evening, 0.4).rays!
    const after = crossDaylight(sunny, evening, 0.6).rays!
    expect([before.x, before.count]).toEqual([sunny.rays!.x, sunny.rays!.count])
    expect([after.x, after.count]).toEqual([evening.rays!.x, evening.rays!.count])
    expect(before.intensity).toBeLessThan(sunny.rays!.intensity * 0.3)
  })

  it('maps with the same sun stay as they are all the way', () => {
    const same = day({ rays: true, clouds: 0.5, level: 1, mist: 0 })
    const half = crossDaylight(sunny, same, 0.5)
    expect(half.rays).toEqual(sunny.rays)
    expect(half.sky!.clouds).toEqual(sunny.sky!.clouds)
  })

  it('a map without a sun of its own keeps its shadows and gets its light back', () => {
    const plain = day(null)
    const half = crossDaylight(cave, plain, 0.5)
    expect(half.sun.strength).toBeCloseTo(plain.sun.strength / 2)
    expect(half.sun.x).toBeCloseTo(plain.sun.x)
    expect(half.level[0]).toBeCloseTo(0.7)
  })
})
