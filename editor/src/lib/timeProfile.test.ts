import { afterEach, describe, expect, it } from 'vitest'
import { createDefaultComponent, normalizeProps } from '../../../shared/engine/components'
import { LIGHT_NODES, lightIn } from '../../../shared/engine/light'
import type { LightProps } from '../../../shared/engine/types'
import { cleanLooksFile } from '../../../shared/look/schema'
import { profileAt, profileHour } from '../../../shared/timeProfiles'
import { setSunPreviewHour, sunPreview } from './gameView'
import { setLookView } from './look/lookView'
import { resetLookLibrary } from './look/lookLibrary'
import { lightEdit, pickTimeProfile, previewHour, timeProfileNow } from './timeProfile'

const { profiles } = cleanLooksFile(null)
const read = (props: unknown) => normalizeProps('Light', props) as LightProps

describe('time profiles by the clock', () => {
  it('each lasts until the next begins, through midnight, and fades in', () => {
    expect(profileAt(profiles, 12)).toEqual({ from: 'night', to: 'day', t: 1 })
    expect(profileAt(profiles, 6.5)).toEqual({ from: 'night', to: 'day', t: 0.5 })
    expect(profileAt(profiles, 18)).toEqual({ from: 'sunset', to: 'night', t: 0 })
    expect(profileAt(profiles, 3)).toMatchObject({ to: 'night', t: 1 })
  })

  it('leaves out the ones that wait for an event; without an hour anywhere the clock says nothing', () => {
    expect(profileAt([{ id: 'rain', name: 'Rain', begins: null }], 12)).toBeNull()
    expect(profileAt([...profiles, { id: 'rain', name: 'Rain', begins: null }], 12)).toMatchObject({ to: 'day' })
    expect(profileAt([{ id: 'one', name: 'One', begins: 8 }], 8)).toMatchObject({ to: 'one', t: 1 })
  })

  it('is shown in the middle of its time', () => {
    expect([profileHour(profiles, 'day'), profileHour(profiles, 'sunset'), profileHour(profiles, 'night')]).toEqual([11, 17, 0])
    expect(profileHour(profiles, null)).toBeNull()
  })

  it('a project from before gets the hours of the profiles it started with; one set to an event keeps that', () => {
    expect(cleanLooksFile({ profiles: [{ id: 'night', name: 'N' }, { id: 'day', begins: null }, { id: 'mine' }, { id: 'odd', begins: 99, fade: -1 }] }).profiles).toEqual([
      { id: 'night', name: 'N', begins: 18 },
      { id: 'day', name: 'day', begins: null },
      { id: 'mine', name: 'mine' },
      { id: 'odd', name: 'odd', begins: 23.75, fade: 0 },
    ])
  })
})

describe('a light in a time profile', () => {
  it('a new sun has a night of its own, and only what a profile changes is different', () => {
    const sun = read(LIGHT_NODES.find((n) => n.id === 'sun')!.props)
    expect(lightIn(sun, 'night')).toMatchObject({ level: 0.5, dayColor: '#8fa6e8', sunColor: sun.sunColor })
    expect(lightIn(sun, 'day')).toBe(sun)
  })

  it('cleans what it stores', () => {
    const p = read({ type: 'point', profiles: { night: { radius: 1e9, what: 1, type: 'sun' }, empty: {}, bad: 3 } })
    expect(Object.keys(p.profiles)).toEqual(['night'])
    expect(Object.keys(p.profiles.night)).toEqual(['radius'])
    expect(p.profiles.night.radius).toBeLessThan(1e9)
  })

  it('the night a light had before becomes the Night profile', () => {
    const sun = read({ type: 'sun', level: 0.9, nightLevel: 0.3, nightColor: '#112233' })
    expect(sun.profiles).toEqual({ night: { level: 0.3, dayColor: '#112233' } })
    expect(read({ type: 'sun' }).profiles.night.level).toBe(0.5)
    const lamp = read({ type: 'point', when: 'night' })
    expect([lamp.lit, lightIn(lamp, 'night').lit]).toEqual([false, true])
    expect(read({ type: 'point', when: 'always' }).lit).toBe(true)
  })

  it('a sun that stands still keeps the light of its hour in every profile', () => {
    const at = (hour: number) => read({ type: 'sun', clock: false, hour, level: 1, dayColor: '#ffffff', nightLevel: 0.2, nightColor: '#ffffff' })
    expect(at(12)).toMatchObject({ level: 1, profiles: {} })
    expect(at(0)).toMatchObject({ level: 0.2, dayColor: '#ffffff', profiles: {} })
    expect(at(18).level).toBeCloseTo(0.6)
    expect(read({ type: 'sun', shines: false, level: 0.4 })).toMatchObject({ level: 0.4, profiles: {} })
  })

  it('reading twice says the same', () => {
    for (const raw of [{ type: 'sun', nightLevel: 0.2 }, { type: 'sun', clock: false, hour: 22 }, { type: 'cone', when: 'night' }]) expect(read(read(raw))).toEqual(read(raw))
  })
})

describe('changing a light', () => {
  const stored = createDefaultComponent('Light', { type: 'point' }) as unknown as Record<string, unknown>

  it('in Default changes the light itself, in a profile only that profile', () => {
    expect(lightEdit(stored, null, { radius: 50 })).toEqual({ radius: 50 })
    expect(lightEdit(stored, 'night', { radius: 50 })).toEqual({ profiles: { night: { radius: 50 } } })
  })

  it('a value can go back to the one of Default, and nothing stays behind', () => {
    const own = { ...stored, profiles: { night: { radius: 50, height: 9 } } }
    expect(lightEdit(own, 'night', {}, ['radius'])).toEqual({ profiles: { night: { height: 9 } } })
    expect(lightEdit(own, 'night', {}, ['radius', 'height'])).toEqual({ profiles: {} })
  })

  it('a light from before profiles is written whole, so its old night does not come back', () => {
    const next = { type: 'sun', nightLevel: 0.2, ...lightEdit({ type: 'sun', nightLevel: 0.2 }, 'night', { level: 0.7 }) }
    expect(read(next).profiles.night.level).toBe(0.7)
  })
})

describe('the profile in view', () => {
  afterEach(() => {
    setSunPreviewHour(null)
    setLookView({ profile: null })
    resetLookLibrary()
  })

  it('moves the previewed sun into its time; another hour moves on to its profile', () => {
    resetLookLibrary({ loaded: true, file: cleanLooksFile(null) })
    pickTimeProfile('night')
    expect(sunPreview()).toMatchObject({ hour: 0, previewing: false })
    previewHour(12)
    expect([timeProfileNow(), sunPreview().hour]).toEqual(['day', 12])
    pickTimeProfile(null)
    previewHour(23)
    expect(timeProfileNow()).toBeNull()
  })
})
