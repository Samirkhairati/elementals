import { describe, expect, it } from 'vitest'
import { createDefaultComponent } from '../../../shared/engine/components'
import { DEFAULT_LIGHT, LIGHT_SECTIONS, RAY_HEIGHT_MIN, lightFieldShown } from '../../../shared/engine/light'
import type { LightProps } from '../../../shared/engine/types'
import { defaultGameSettings } from '../../../shared/gameSettings'
import { crossLamp, flickerAt, lampOf, lightAnimates, lightLevel, lightsAnything, lowLight, raysOf, sameNode, skyOf, sunSettingsOf } from '../../../shared/light/frame'
import { BRIDGE_HEIGHT, deckShadowArea, deckShadows } from '../../../shared/light/bridgeShadow'
import { withSunNode } from '../../../shared/ownSun'
import { sunAt } from '../../../shared/sun'
import type { EntityNode, SceneNode } from '../../../shared/sceneTree'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { dragLightHandle, lightHandlePoints, SUN_POLE_PX } from './lightHandles'
import { sceneIndex } from './sceneIndex'
import { collectLights } from './look/mapLight'

const light = (over: Partial<LightProps> = {}): LightProps => ({ ...DEFAULT_LIGHT, ...over })
const settings = defaultGameSettings().sun
const entity = (id: string, components: EntityNode['components'] = {}, children: SceneNode[] = []): EntityNode => ({ id, type: 'entity', name: id, x: 100, y: 200, components: { Transform: { x: 100, y: 200 }, ...components }, children })

describe('the Light component', () => {
  it('has a field in a section for everything it holds', () => {
    const inSections = new Set(LIGHT_SECTIONS.flatMap((s) => s.keys))
    expect(Object.keys(DEFAULT_LIGHT).filter((k) => k !== 'type' && k !== 'profiles' && !inSections.has(k as keyof LightProps))).toEqual([])
  })

  it('shows only what says something', () => {
    expect(lightFieldShown('spread', light({ type: 'point' }))).toBe(false)
    expect(lightFieldShown('spread', light({ type: 'cone' }))).toBe(true)
    expect(lightFieldShown('hour', light({ type: 'sun', clock: true }))).toBe(false)
    expect(lightFieldShown('rayCount', light({ type: 'sun', rays: false }))).toBe(false)
    expect(lightFieldShown('raySlant', light({ type: 'sun', rays: true, rayFollow: false }))).toBe(true)
    expect(lightFieldShown('level', light({ type: 'sun', shines: false }))).toBe(true)
    expect(lightFieldShown('rimBloom', light({ type: 'point', rim: 0 }))).toBe(false)
    expect(lightFieldShown('shadowOver', light({ type: 'point', shadows: false }))).toBe(false)
    expect(lightFieldShown('shadowOver', light({ type: 'point', shadows: true }))).toBe(true)
    expect(lightFieldShown('rimBloom', light({ type: 'point', rim: 0.5 }))).toBe(true)
    expect(lightFieldShown('rays', light({ type: 'sun', shines: false }))).toBe(false)
  })
})

describe('what a light does', () => {
  it('the light level is its brightness in its tint', () => {
    expect(lightLevel(light({ type: 'sun', level: 0.8, dayColor: '#ff0000' }))).toEqual([0.8, 0, 0])
  })

  it('a lamp fades from one time profile to the next, also when it is only lit in one', () => {
    const at = { time: 0 }
    const dim = lampOf(light({ color: '#ffffff', strength: 1, radius: 100 }), 0, 0, at)
    const wide = lampOf(light({ color: '#ff0000', strength: 1, radius: 200 }), 0, 0, at)
    expect(crossLamp(dim, wide, 0.5)).toMatchObject({ radius: 150, color: [1, 0.5, 0.5] })
    expect(crossLamp(null, wide, 0.25)).toMatchObject({ radius: 200, color: [0.25, 0, 0] })
    expect(crossLamp(null, null, 0.5)).toBeNull()
  })

  it('the rays carry how far they are moved', () => {
    const p = light({ type: 'sun', rays: true, rayOffsetX: 40, rayOffsetY: -12 })
    expect(raysOf(p, sunAt(12, settings), settings)).toMatchObject({ shiftX: 40, shiftY: -12 })
  })

  it('low things are lifted toward full light, more the darker the map, and never on a fully light one', () => {
    const p = light({ type: 'sun', lowGlow: 1, lowHeight: 20 })
    const own = sunSettingsOf(settings, p)
    expect(skyOf(p, sunAt(12, own), own)).toMatchObject({ lowGlow: 1, lowHeight: 20 })
    expect(skyOf({ ...p, shines: false }, sunAt(12, own), own)!.lowGlow).toBe(0)
    const orange = [1, 0.5, 0] as const
    expect(lowLight([1, 1, 1], orange, 2)).toEqual([0, 0, 0])
    expect(lowLight([0.5, 0.5, 0.5], orange, 1).map((v) => 0.5 + v)).toEqual([1, 0.8, 0.6])
    expect(lowLight([0.5, 0.5, 0.5], orange, 0)).toEqual([0, 0, 0])
  })

  it('god rays run along the shadows on the picture, whatever the hour and the fall', () => {
    for (const tilt of [1.2, 0.95, 0.45, 0.2, 0, -0.5])
      for (const hour of [7, 9, 12, 15, 17]) {
        const p = light({ type: 'sun', rays: true, tilt })
        const own = sunSettingsOf(settings, p)
        const sun = sunAt(hour, own)
        if (sun.x === 0 && sun.y === 0) continue
        const rays = raysOf(p, sun, own)!
        // seen to go down by one more per pixel of height; a few degrees off where a flat picture would block nothing
        const off = Math.atan2(rays.y + 1, rays.x) - Math.atan2(sun.y, sun.x)
        expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeLessThan(0.06)
        expect(Math.abs(rays.x)).toBeLessThanOrEqual(3)
        expect(Math.abs(rays.y)).toBeGreaterThanOrEqual(0.15)
      }
  })

  it('god rays may lean their own way, and go with the sun', () => {
    const p = light({ type: 'sun', rays: true })
    const own = sunSettingsOf(settings, p)
    const sun = sunAt(8, own)
    expect(raysOf(p, sun, own)).toMatchObject({ count: 14 })
    expect(raysOf({ ...p, rayFollow: false, raySlant: 1.2 }, sun, own)!.x).toBe(1.2)
    // straight to the side nothing would stand in their way
    expect(raysOf({ ...p, rayFollow: false }, { ...sun, y: 0 }, own)!.y).toBe(0.15)
    expect(raysOf({ ...p, rays: false }, sun, own)).toBeNull()
    expect(raysOf({ ...p, shines: false }, sun, own)).toBeNull()
    expect(raysOf(p, sunAt(6, own), own)).toBeNull()
  })

  it('a lamp says how much its shadows darken the light of others', () => {
    expect(lampOf(light({ type: 'point', shadowOver: 0.7 }), 0, 0, { time: 0 })!.over).toBe(0.7)
  })

  it('a lamp shines by its colour and strength; a cone knows its way; one that is not lit gives none', () => {
    const at = { time: 0 }
    expect(lampOf(light({ color: '#ff0000', strength: 2, offsetY: -8 }), 10, 20, at)).toMatchObject({ x: 10, y: 12, color: [2, 0, 0], cone: null })
    const cone = lampOf(light({ type: 'cone', direction: 90, spread: 120 }), 0, 0, at)!.cone!
    expect(cone.y).toBeCloseTo(1)
    expect(cone.cos).toBeCloseTo(0.5)
    expect(lampOf(light({ lit: false }), 0, 0, at)).toBeNull()
    expect(lampOf(light({ type: 'sun' }), 0, 0, at)).toBeNull()
  })

  it('flicker stays between dim and full, and a lamp without it is steady', () => {
    const seen = Array.from({ length: 200 }, (_, i) => flickerAt(1, 1, i / 20, 3))
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(0.4)
    expect(Math.max(...seen)).toBeLessThanOrEqual(1)
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.1)
    expect(flickerAt(0, 1, 5, 1)).toBe(1)
  })

  it('a lamp knows its own post', () => {
    expect(sameNode({ id: 'flame', parent: 'post' }, { id: 'post' })).toBe(true)
    expect(sameNode({ id: 'flame', parent: 'post' }, { id: 'arm', parent: 'post' })).toBe(true)
    expect(sameNode({ id: 'a' }, { id: 'b' })).toBe(false)
  })

  it('a map with nothing lit draws nothing', () => {
    const none = { boxes: [], pictures: [], ovals: [], sun: sunAt(9, settings), sky: null, rays: null, lamps: [], level: [1, 1, 1] as const }
    expect(lightsAnything(none)).toBe(false)
    expect(lightsAnything({ ...none, level: [0.5, 0.5, 0.5] })).toBe(true)
    // a look that masks by height needs the light map without any light
    const things = { ...none, sun: { ...none.sun, strength: 0 }, pictures: [{ left: 0, right: 10, top: 0, bottom: 20, foot: 20, casts: true, texture: {} as WebGLTexture, uv: [0, 0, 1, 1] as const }] }
    expect(lightsAnything(things)).toBe(false)
    expect(lightsAnything(things, true)).toBe(true)
    expect(lightsAnything(none, true)).toBe(false)
    // a bridge throws its shadow as long as the sun is there
    const decks = deckShadows([{ box: [0, 0, 64, 32], level: 1, ends: [] }])
    expect(lightsAnything({ ...none, decks })).toBe(true)
    expect(lightsAnything({ ...none, decks, sun: { ...none.sun, strength: 0 } })).toBe(false)
    // an oval lies there whatever the sun does
    expect(lightsAnything({ ...none, ovals: [{ x: 0, y: 0, rx: 8, ry: 4, darkness: 0.5, softness: 0.5 }] })).toBe(true)
  })

  it('clouds and rims need the sun up; mist and dust are there without it', () => {
    const p = light({ type: 'sun', clouds: 0.5, mist: 0.5, dust: 0.5, rim: 0.5, cloudSpeed: 1, cloudDirection: 90 })
    const own = sunSettingsOf(settings, p)
    const noon = skyOf(p, sunAt(12, own), own, 10)!
    expect(noon).toMatchObject({ up: 1, rim: 0.5, clouds: { cover: 0.5 }, mist: { amount: 0.5, time: 10 }, dust: { amount: 0.5 } })
    expect(noon.clouds!.x).toBeCloseTo(0)
    expect(noon.clouds!.y).toBeGreaterThan(0)
    const indoors = skyOf({ ...p, shines: false }, { ...sunAt(12, own), strength: 0 }, own, 10)!
    expect(indoors).toMatchObject({ up: 0, rim: 0, clouds: null, mist: { amount: 0.5 } })
    expect(skyOf(light(), sunAt(12, own), own)).toBeNull()
  })

  it('rays begin high enough for things to stand in their way, also those of an older map', () => {
    const sun = sunAt(15, settings)
    expect(raysOf(light({ type: 'sun', rays: true, rayHeight: 16 }), sun, settings)!.height).toBe(RAY_HEIGHT_MIN)
    expect(raysOf(light({ type: 'sun', rays: true, rayHeight: 300 }), sun, settings)!.height).toBe(300)
  })

  it('the bloom of the edges goes to the sun and to the lamps', () => {
    expect(skyOf(light({ type: 'sun', rim: 1, rimBloom: 0.3 }), sunAt(15, settings), settings)!.rimBloom).toBe(0.3)
    expect(lampOf(light({ type: 'point', rim: 1, rimBloom: 0.8 }), 0, 0, { time: 0 })!.rimBloom).toBe(0.8)
  })

  it('rays stand still when they are not animated', () => {
    const p = light({ type: 'sun', rays: true, raySpeed: 2 })
    const own = sunSettingsOf(settings, p)
    expect(raysOf(p, sunAt(12, own), own, 3)!.time).toBe(6)
    expect(raysOf({ ...p, rayAnimate: false }, sunAt(12, own), own, 3)!.time).toBe(0)
    expect(lightAnimates(p)).toBe(true)
    expect(lightAnimates({ ...p, rayAnimate: false })).toBe(false)
    expect(lightAnimates(light({ flicker: 0.5 }))).toBe(true)
  })

  it("a lamp's shadows grow with the way from it, or by its height", () => {
    const at = { time: 0 }
    expect(lampOf(light({ radius: 200, maxLength: 2, height: 60 }), 0, 0, at)).toMatchObject({ byHeight: false, reach: 100 })
    expect(lampOf(light({ radius: 200, maxLength: 2, height: 60, byHeight: true }), 0, 0, at)).toMatchObject({ byHeight: true, reach: 60 })
  })
})

describe('the old own light of a map', () => {
  const map = { width: 20, height: 10, name: 'm', nodes: [entity('sun')] as SceneNode[], settings: { playerZ: 5, sun: { hour: 16.5, tilt: 0.45, characters: true } } }

  it('becomes a Sun node on top of the tree, once', () => {
    const made = withSunNode(map)
    expect(made.settings).toEqual({ playerZ: 5 })
    expect(made.nodes).toHaveLength(2)
    const node = made.nodes[1] as EntityNode
    expect(node).toMatchObject({ id: 'sun-2', name: 'Sun' })
    expect(node.components.Light).toMatchObject({ type: 'sun', clock: false, hour: 16.5, tilt: 0.45, characters: true, level: 1 })
    expect(withSunNode(made)).toBe(made)
  })

  it('without an hour it follows the clock', () => {
    const made = withSunNode({ ...map, settings: { sun: { tilt: 0.2 } } })
    expect(made).not.toHaveProperty('settings')
    expect((made.nodes[1] as EntityNode).components.Light).toMatchObject({ clock: true })
  })
})

describe('lights in the tree', () => {
  const sun = createDefaultComponent('Light', { type: 'sun' }) as unknown as Record<string, unknown>
  const lamp = createDefaultComponent('Light', { type: 'point' }) as unknown as Record<string, unknown>
  const body = createDefaultComponent('ShadowBody', { shape: 'outline' }) as unknown as Record<string, unknown>

  it('a hidden light is not in the game', () => {
    const exported = (visible: boolean) => convertEditorMapToTiled({ name: 'm', width: 4, height: 4, schemaVersion: 12, nodes: [{ ...entity('lamp', { Light: lamp }), visible }] } as never, []).entities![0].components
    expect(exported(true)).toHaveProperty('Light')
    expect(exported(false)).not.toHaveProperty('Light')
  })

  it('nor is a hidden sound', () => {
    const fire = { Light: lamp, Sound: createDefaultComponent('Sound', { sound: 'world/campfire' }) as unknown as Record<string, unknown> }
    const exported = (visible: boolean) => convertEditorMapToTiled({ name: 'm', width: 4, height: 4, schemaVersion: 12, nodes: [{ ...entity('fire', fire), visible }] } as never, []).entities![0].components
    expect(exported(true)).toHaveProperty('Sound')
    expect(Object.keys(exported(false)).filter((k) => k !== 'Transform')).toEqual([])
  })

  it('the editor finds the sun, the lamps with what they hang on, and the pictures that stand', () => {
    const picture = { id: 'crown', type: 'picture', name: 'crown', graphicId: 'x.png', x: 100, y: 190, children: [] } as unknown as SceneNode
    const hero = entity('hero', { Sprite: { asset: 'characters/player' } })
    const shaded = entity('shaded', { Sprite: { asset: 'characters/player' } }, [entity('part', { ShadowBody: body })])
    const index = sceneIndex([entity('sky', { Light: sun }), entity('tree', { ShadowBody: body }, [picture, entity('flame', { Light: lamp })]), hero, shaded])
    const found = collectLights(index, index.entities as never)
    expect(found.sun?.id).toBe('sky')
    expect(found.lamps.map((l) => l.place)).toEqual([{ id: 'flame', parent: 'tree' }])
    expect(found.outlines.map((o) => o.picture?.id)).toEqual(['crown'])
    // a body anywhere in a character replaces its automatic shadow
    expect(found.characters.map((c) => c.entity.id)).toEqual(['hero'])
  })

  it('a bridge throws a shadow when it has a deck to see', () => {
    const tiles = (visible: boolean) => ({ id: 't', type: 'tile', name: 't', visible, data: {}, children: [] }) as unknown as SceneNode
    const bridge = (children: SceneNode[]) => {
      const index = sceneIndex([entity('bridge', { Bridge: createDefaultComponent('Bridge') as never }, children)])
      return collectLights(index, index.entities as never).bridges.length
    }
    expect(bridge([tiles(true)])).toBe(1)
    expect(bridge([tiles(false)])).toBe(0)
    expect(bridge([entity('sign')])).toBe(0)
  })

  it('a body None throws nothing, and an oval lies under the sprite, which throws nothing else', () => {
    const of = (shape: string) => {
      const e = entity('e', { Sprite: { asset: 'characters/player' }, ShadowBody: { ...body, shape } })
      const { blocks, ovals, outlines, characters } = collectLights(sceneIndex([e]), sceneIndex([e]).entities as never)
      return [blocks.length, ovals.length, outlines.length, characters.length]
    }
    expect(of('none')).toEqual([0, 0, 0, 0])
    expect(of('oval')).toEqual([0, 1, 1, 0])
    expect(of('block')).toEqual([1, 0, 0, 0])
  })
})

describe('the shadow of a bridge', () => {
  const low = { box: [0, 100, 400, 164] as const, level: 1, ends: ['left', 'right'] as const }
  const high = { box: [180, 0, 244, 300] as const, level: 2, ends: ['top', 'bottom'] as const }
  const far = { box: [4000, 0, 4064, 300] as const, level: 1, ends: [] }

  it('falls on the ground and on the lower bridges near it, as deep as they lie below', () => {
    const all = deckShadows([low, high, far])
    expect(all.filter((s) => s.box === low.box)).toEqual([{ box: low.box, ends: low.ends, height: BRIDGE_HEIGHT, on: null, out: [low.box, high.box, far.box] }])
    const ofHigh = all.filter((s) => s.box === high.box)
    expect(ofHigh.map((s) => [s.on, s.height])).toEqual([[null, 2 * BRIDGE_HEIGHT], [low.box, BRIDGE_HEIGHT]])
    // on the lower deck only what is above it hides the shadow
    expect(ofHigh[1].out).toEqual([high.box])
  })

  it('is seen below the deck, on the side away from the sun, and on what stands in it', () => {
    const [s] = deckShadows([{ ...low, box: [0, 100, 400, 164] }])
    const r = deckShadowArea(s, { x: -1, y: -0.25 }, 48)
    expect(r.x).toBeLessThanOrEqual(-BRIDGE_HEIGHT)
    expect(r.y + r.height).toBeGreaterThanOrEqual(164 + 0.75 * BRIDGE_HEIGHT)
    expect(r.y).toBeLessThanOrEqual(100 - BRIDGE_HEIGHT)
  })
})

describe('the handles of a light', () => {
  const anchor = { x: 100, y: 200 }
  const now = { hour: 9, settings }

  it('sit on the lamp and change it', () => {
    const p = light({ type: 'point', radius: 90, height: 40, offsetX: 10 })
    expect(lightHandlePoints(p, anchor, now)).toEqual({ foot: { x: 110, y: 200 }, bulb: { x: 110, y: 160 }, radius: { x: 200, y: 200 } })
    expect(dragLightHandle('bulb', p, anchor, { x: 0, y: 130 }, now)).toEqual({ height: 70 })
    expect(dragLightHandle('radius', p, anchor, { x: 110, y: 250 }, now)).toEqual({ radius: 50 })
    expect(dragLightHandle('foot', p, anchor, { x: 90, y: 210 }, now)).toEqual({ offsetX: -10, offsetY: 10 })
  })

  it('aim and open a cone', () => {
    const p = light({ type: 'cone', direction: 350, spread: 60 })
    expect(dragLightHandle('aim', p, anchor, { x: 100, y: 100 }, now)).toEqual({ direction: 270 })
    expect(dragLightHandle('spread', p, anchor, { x: 200, y: 200 }, now)).toEqual({ spread: 20 })
  })

  it('the sun goes to the hour whose shadow the arrow is', () => {
    const p = light({ type: 'sun' })
    for (const hour of [8, 10.5, 12, 15]) {
      const own = sunSettingsOf(settings, p)
      const tip = lightHandlePoints(p, anchor, { hour, settings: own }).sun!
      const back = dragLightHandle('sun', p, anchor, tip, { hour })
      expect(back).toMatchObject({ clock: false, tilt: p.tilt })
      expect(sunAt(back.hour!, own).x).toBeCloseTo(sunAt(hour, own).x, 1)
    }
    expect(dragLightHandle('sun', p, anchor, { x: anchor.x, y: anchor.y - SUN_POLE_PX }, now)).toEqual({ clock: false, hour: 12, tilt: -1 })
  })
})
