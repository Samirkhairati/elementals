import { describe, expect, it } from 'vitest'
import {
  LOOK_PRESETS,
  LUT_SIZE,
  MAX_MASKS,
  applyPreset,
  cleanLook,
  cleanLookSet,
  cleanLooksFile,
  colorFunction,
  compileLooks,
  hasDetail,
  lookDetailUniforms,
  curveTable,
  isNeutralLook,
  lookUniforms,
  mixCompiled,
  movedLook,
  parseShader,
  brushTexture,
  resolveLook,
  sampleStrip,
  shaderParamValues,
  validateLooksFile,
  type Look,
  type LookMask,
} from '../../../shared/look/index'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { validateEditorMap } from '../../../shared/mapSchema'
import type { EditorMap } from '../../../shared/mapTypes'

const SIZE = { subjectSize: { w: 64, h: 64 }, mapSize: { w: 320, h: 320 } }
const stroke = (points: number[], size: number) => ({ points, size, feather: 0, flow: 1 })
const close = (a: number[], b: number[], eps = 0.02) => a.every((v, i) => Math.abs(v - b[i]) <= eps)

describe('look colour function', () => {
  it('changes nothing with no adjustments', () => {
    const fn = colorFunction({})
    for (const c of [[0, 0, 0], [1, 1, 1], [0.2, 0.5, 0.9], [0.73, 0.1, 0.33]] as [number, number, number][]) expect(close(fn(c), c, 1e-6)).toBe(true)
  })

  it('exposure brightens and darkens, temperature warms', () => {
    const grey: [number, number, number] = [0.4, 0.4, 0.4]
    expect(colorFunction({ exposure: 1 })(grey)[1]).toBeGreaterThan(0.45)
    expect(colorFunction({ exposure: -1 })(grey)[1]).toBeLessThan(0.35)
    const warm = colorFunction({ temperature: 60 })(grey)
    expect(warm[0]).toBeGreaterThan(warm[2])
  })

  it('saturation -100 turns colours grey', () => {
    const c = colorFunction({ saturation: -100 })([0.8, 0.2, 0.1])
    expect(Math.abs(c[0] - c[1])).toBeLessThan(0.01)
    expect(Math.abs(c[1] - c[2])).toBeLessThan(0.01)
  })

  it('a section switched off is not applied', () => {
    const fn = colorFunction({ exposure: 2, off: { light: true } })
    expect(close(fn([0.3, 0.3, 0.3]), [0.3, 0.3, 0.3], 1e-6)).toBe(true)
  })

  it('curves go through their points', () => {
    const t = curveTable([{ x: 0, y: 0 }, { x: 0.5, y: 0.7 }, { x: 1, y: 1 }])!
    expect(t[0]).toBeCloseTo(0)
    expect(t[255]).toBeCloseTo(1)
    expect(t[128]).toBeCloseTo(0.7, 1)
    expect(curveTable([{ x: 0, y: 0 }, { x: 1, y: 1 }])).toBeNull()
  })
})

describe('compileLooks', () => {
  it('texture, clarity and dehaze are a detail pass: they add up over the stack, clamp, skip masks and an Effects eye that is off', () => {
    const only = compileLooks([{ look: { adjust: { dehaze: 40, texture: -20 } }, space: 'world' }], SIZE)
    expect(only.detail).toEqual([-0.2, 0, 0.4, 0])
    expect(hasDetail(only)).toBe(true)
    expect(only.gradeNeutral).toBe(true) // no colour change: the grade pass is skipped
    expect(only.neutral).toBe(false)
    expect(only.hasGlobal).toBe(false)
    expect(lookDetailUniforms(only)).toEqual([{ name: 'uLookDetail', type: '4f', value: [-0.2, 0, 0.4, 0] }])
    const stacked = compileLooks(
      [
        { look: { adjust: { clarity: 80 } }, space: 'subject' },
        { look: { adjust: { clarity: 70, dehaze: 10, off: { effects: true } }, masks: [{ id: 'm', name: 'M', components: [{ id: 'c', type: 'all' }], adjust: { dehaze: 100 } }] }, space: 'world' },
      ] as Parameters<typeof compileLooks>[0],
      SIZE
    )
    expect(stacked.detail).toEqual([0, 0.8, 0, 0])
    const sum = compileLooks([{ look: { adjust: { clarity: 80 } }, space: 'subject' }, { look: { adjust: { clarity: 70 } }, space: 'world' }], SIZE)
    expect(sum.detail[1]).toBe(1)
  })

  it('a detail change does not bake the LUT again', () => {
    const a = compileLooks([{ look: { adjust: { exposure: 0.3, dehaze: 10 } }, space: 'world' }], SIZE)
    const b = compileLooks([{ look: { adjust: { exposure: 0.3, dehaze: 60 } }, space: 'world' }], SIZE)
    expect(b.lut).toBe(a.lut)
    expect(b.key).not.toBe(a.key)
  })

  it('bakes the LUT so a lookup matches the colour function', () => {
    const adjust = { exposure: 0.5, contrast: 20, saturation: 30, temperature: -20 }
    const compiled = compileLooks([{ look: { adjust }, space: 'world' }], SIZE)
    const fn = colorFunction(adjust)
    for (const c of [[0.1, 0.5, 0.9], [0.5, 0.5, 0.5], [0.95, 0.3, 0.05]] as [number, number, number][]) {
      expect(close(sampleStrip(compiled.lut, compiled.lutWidth, 0, c), fn(c), 0.03)).toBe(true)
    }
    expect(compiled.lutWidth).toBe(LUT_SIZE * LUT_SIZE)
    expect(compiled.hasGlobal).toBe(true)
    expect(compiled.neutral).toBe(false)
  })

  it('an empty or disabled look is neutral', () => {
    expect(compileLooks([{ look: {}, space: 'world' }], SIZE).neutral).toBe(true)
    expect(compileLooks([{ look: { enabled: false, adjust: { exposure: 2 } }, space: 'world' }], SIZE).neutral).toBe(true)
  })

  it('packs masks in order and leaves out what is over the limit', () => {
    const mask = (i: number): LookMask => ({ id: `m${i}`, name: `M${i}`, components: [{ id: `c${i}`, mode: 'add', type: 'all' }], adjust: { exposure: 1 } })
    const look: Look = { masks: Array.from({ length: MAX_MASKS + 1 }, (_, i) => mask(i)) }
    const compiled = compileLooks([{ look, space: 'subject' }], SIZE)
    expect(compiled.maskCount).toBe(MAX_MASKS)
    expect(compiled.warnings.length).toBe(1)
    expect(compiled.maskIndex).toMatchObject({ m0: 0, m1: 1 })
    // mask 1: amount 1, not inverted, starts at component 1, one component
    expect([...compiled.masks.subarray(4, 8)]).toEqual([1, 0, 1, 1])
  })

  it('rasterizes brush strokes into their channel', () => {
    const look: Look = { masks: [{ id: 'm', name: 'Brush', adjust: { exposure: 1 }, components: [{ id: 'b', mode: 'add', type: 'brush', strokes: [{ points: [32, 32, 40, 32], size: 8, feather: 0, flow: 1 }] }] }] }
    const compiled = compileLooks([{ look, space: 'subject' }], SIZE)
    expect(compiled.brush).not.toBeNull()
    const res = compiled.brushSize
    const at = (x: number, y: number) => compiled.brush![(Math.floor((y / 64) * res) * res + Math.floor((x / 64) * res)) * 4]
    expect(at(33, 32)).toBe(255)
    expect(at(5, 5)).toBe(0)
  })

  it('an eraser stroke takes paint away', () => {
    const { data, size } = brushTexture([{ strokes: [], w: 64, h: 64 }, { strokes: [stroke([32, 32], 20), { ...stroke([32, 32], 5), erase: true }], w: 64, h: 64 }])
    expect(size).toBe(64)
    expect(data[(32 * 64 + 32) * 4 + 1]).toBe(0)
    expect(data[(32 * 64 + 45) * 4 + 1]).toBe(255)
    expect(data[(32 * 64 + 45) * 4]).toBe(0)
  })

  it('a stroke covers evenly where it crosses itself, and fades out to its edge', () => {
    const { data } = brushTexture([{ strokes: [{ ...stroke([10, 32, 54, 32, 10, 32], 10), feather: 0.5, flow: 0.5 }], w: 64, h: 64 }])
    const at = (x: number, y: number) => data[(y * 64 + x) * 4]
    expect(at(30, 32)).toBe(128)
    expect(at(30, 24)).toBeGreaterThan(0)
    expect(at(30, 24)).toBeLessThan(128)
    expect(at(30, 45)).toBe(0)
  })

  it('strokes painted onto others come out as if all were painted at once', () => {
    const lines = [[10, 10, 50, 40], [30, 5, 30, 60], [5, 50, 60, 50]]
    const strokes = lines.map((points, i) => ({ ...stroke(points, 9), flow: 0.4, erase: i === 1 }))
    const parts = (n: number) => [{ strokes: strokes.slice(0, n), w: 64, h: 64 }]
    const first = brushTexture(parts(1))
    brushTexture(parts(2))
    const { data, key } = brushTexture(parts(3))
    expect(key).not.toBe(first.key)
    for (let y = 0; y < 64; y += 3) {
      for (let x = 0; x < 64; x += 3) {
        const covered = lines.map(([ax, ay, bx, by]) => {
          const [dx, dy, px, py] = [bx - ax, by - ay, x + 0.5 - ax, y + 0.5 - ay]
          const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy)))
          return Math.hypot(px - t * dx, py - t * dy) < 9 ? 0.4 : 0
        })
        const painted = (covered[0] * (1 - covered[1])) + covered[2] * (1 - covered[0] * (1 - covered[1]))
        expect(Math.abs(data[(y * 64 + x) * 4] - painted * 255)).toBeLessThanOrEqual(1)
      }
    }
  })

  it('a look whose marquee moved keeps its colour table and brush texture', () => {
    const look = (x: number): Look => ({
      masks: [
        { id: 'a', name: 'A', adjust: { exposure: 1 }, components: [{ id: 'r', mode: 'add', type: 'rect', x, y: 0, w: 9, h: 9 }] },
        { id: 'b', name: 'B', adjust: { exposure: -1 }, components: [{ id: 's', mode: 'add', type: 'brush', strokes: [stroke([20, 20], 8)] }] },
      ],
    })
    const [one, two] = [1, 2].map((x) => compileLooks([{ look: look(x), space: 'world' }], SIZE))
    expect(two.key).not.toBe(one.key)
    expect(two.lut).toBe(one.lut)
    expect(two.brush).toBe(one.brush)
    expect([two.lutKey, two.brushKey]).toEqual([one.lutKey, one.brushKey])
  })

  it('uniforms carry the placement and the mask preview', () => {
    const compiled = compileLooks([{ look: { adjust: { exposure: 1 } }, space: 'world' }], SIZE)
    const u = Object.fromEntries(lookUniforms(compiled, { subject: { ox: 10, oy: 20, sx: -1, sy: 1 }, frame: { x: 0, y: 0, w: 100, h: 50 }, preview: { mask: 2, mode: 'bw' } }).map((x) => [x.name, x.value]))
    expect(u.uLookSubject).toEqual([10, 20, -1, 1])
    expect(u.uLookPreview).toEqual([2, 1, 1, 0])
  })

  it('mixes two looks for a transition', () => {
    const a = compileLooks([{ look: { adjust: { exposure: -2 } }, space: 'world' }], SIZE)
    const b = compileLooks([{ look: { adjust: { exposure: 2 } }, space: 'world' }], SIZE)
    const mid = mixCompiled(a, b, 0.5)
    const g = (l: typeof a) => sampleStrip(l.lut, l.lutWidth, 0, [0.4, 0.4, 0.4])[0]
    expect(g(mid)).toBeGreaterThan(g(a))
    expect(g(mid)).toBeLessThan(g(b))
    expect(mixCompiled(a, b, 0)).toBe(a)
  })
})

describe('look sets, profiles and presets', () => {
  it('cleans stored looks: clamps, drops junk, keeps a clean value unchanged', () => {
    const set = cleanLookSet({ default: { adjust: { exposure: 99, contrast: 'x', hsl: { red: { h: 10 } } }, masks: [{ id: 'm', components: [{ id: 'c', type: 'radial', mode: 'add', cx: 1, cy: 2, rx: 3, ry: 4 }, { type: 'bogus' }] }] }, profiles: { night: { adjust: {} } } })!
    expect(set.default!.adjust).toEqual({ exposure: 5, hsl: { red: { h: 10 } } })
    expect(set.default!.masks![0].components).toHaveLength(1)
    expect(cleanLookSet(set)).toEqual(set)
    expect(cleanLookSet({})).toBeUndefined()
  })

  it('resolves the profile look, else the default; disabled looks are none', () => {
    const set = { default: { adjust: { exposure: 1 } }, profiles: { night: { adjust: { exposure: -2 } }, off: { enabled: false } } }
    expect(resolveLook(set, 'night')!.adjust!.exposure).toBe(-2)
    expect(resolveLook(set, 'day')!.adjust!.exposure).toBe(1)
    expect(resolveLook(set, null)!.adjust!.exposure).toBe(1)
    expect(resolveLook(set, 'off')).toBeNull()
  })

  it('every preset is clean and does something', () => {
    for (const p of LOOK_PRESETS) {
      const look = applyPreset(undefined, p)
      expect(cleanLookSet({ default: look })!.default).toEqual(look)
      expect(isNeutralLook(look)).toBe(false)
    }
  })

  it('applying a preset keeps the masks and shaders', () => {
    const masks: LookMask[] = [{ id: 'm', name: 'M', components: [], adjust: {} }]
    const look = applyPreset({ adjust: { exposure: 3 }, masks, shaders: [{ id: 's', shader: 'x' }] }, LOOK_PRESETS[0])
    expect(look.masks).toBe(masks)
    expect(look.shaders).toHaveLength(1)
    expect(look.adjust!.exposure).not.toBe(3)
  })

  it('looks.json falls back to the default profiles and validates ids', () => {
    expect(cleanLooksFile(null).profiles.map((p) => p.id)).toEqual(['day', 'sunset', 'night'])
    expect(cleanLooksFile({ profiles: [{ id: 'a' }, { id: 'a' }], start: 'a' })).toEqual({ version: 1, profiles: [{ id: 'a', name: 'a' }], start: 'a' })
    expect(validateLooksFile({ profiles: [{ id: 'a' }, { id: 'a' }] })).toHaveLength(1)
  })
})

describe('user shaders', () => {
  it('reads the annotations', () => {
    const info = parseShader('fx/ripple', `// @name Ripple\n// @animated\n// @pad 6\nuniform float amount; // @param 0 2 0.5 Wave amount\nuniform vec3 tint; // @color #ff0000 Tint\nvoid main(){}`)
    expect(info).toMatchObject({ name: 'Ripple', animated: true, pad: 6 })
    expect(info.params[0]).toMatchObject({ name: 'amount', min: 0, max: 2, default: 0.5, label: 'Wave amount', color: false })
    expect(info.params[1]).toMatchObject({ name: 'tint', color: true, default: [1, 0, 0] })
    expect(shaderParamValues(info, { amount: 1.5, tint: [1] })).toEqual({ amount: 1.5, tint: [1, 0, 0] })
  })

  it('knows a shader that reads the light', () => {
    expect(parseShader('a', 'void main(){ float r = lightRays(worldAt(outTexCoord)); }').light).toBe(true)
    expect(parseShader('b', 'uniform float light; void main(){ gl_FragColor = vec4(light); }').light).toBe(false)
  })
})

describe('looks in maps', () => {
  const map: EditorMap = {
    name: 'm',
    width: 2,
    height: 2,
    schemaVersion: 5,
    look: { default: { adjust: { exposure: -1 } } },
    layers: [
      { id: 't', name: 'Ground', type: 'tile', visible: true, data: {}, look: { profiles: { night: { adjust: { saturation: -50 } } } } },
      { id: 'i', name: 'Pics', type: 'image', visible: true, images: [{ id: 'p', graphicId: 'a.png', x: 0, y: 0, look: { default: { vignette: { amount: -30 } } } }], look: { default: { adjust: { tint: 10 } } } },
    ],
  }

  it('validates and exports the map, layer and picture looks as JSON properties', () => {
    expect(validateEditorMap(map).errors).toEqual([])
    const tiled = convertEditorMapToTiled(map, [])
    const prop = (props: { name: string; value: unknown }[] | undefined) => JSON.parse(String(props?.find((p) => p.name === 'look')?.value))
    expect(prop(tiled.properties)).toEqual(map.look)
    expect(prop(tiled.layers[0].properties)).toEqual(map.layers![0].look)
    expect(prop(tiled.layers[1].properties)).toEqual(map.layers![1].look)
    expect(prop(tiled.layers[1].objects![0].properties)).toEqual(map.layers![1].images![0].look)
  })

  it('says what lies below the map\'s Look, which leaves it alone; a Look among sprites starts a new run', () => {
    const pic = (id: string) => ({ id, type: 'picture', name: id, graphicId: 'a.png', x: 0, y: 0, children: [] })
    const look = (id: string, exposure: number) => ({ id, type: 'look', name: 'Look', look: { default: { adjust: { exposure } } } })
    const npc = (id: string) => ({ id, type: 'entity', name: id, x: 16, y: 32, components: { Transform: { x: 16, y: 32 } }, children: [] })
    const ground = { id: 't', type: 'tile', name: 'Ground', data: { 0: { tilesetId: 'o.png', x: 0, y: 0 } }, children: [] }
    const nodes = [ground, { id: 'low', type: 'group', name: 'Low', children: [pic('a'), npc('n1')] }, look('m', 1), { id: 'high', type: 'group', name: 'High', children: [pic('b'), look('l', 2), pic('c'), npc('n2')] }]
    const tiled = convertEditorMapToTiled({ name: 'm', width: 2, height: 2, schemaVersion: 13, nodes } as unknown as EditorMap, [{ id: 'o.png', name: 'o.png', fileName: 'o.png', width: 64, height: 64 }] as never)
    const props = (l: { properties?: { name: string; value: unknown }[] }) => Object.fromEntries((l.properties ?? []).map((p) => [p.name, p.value]))
    expect(props(tiled as never).look).toContain('"exposure":1')
    const runs = tiled.layers.filter((l) => l.type === 'objectgroup' && props(l).kind === 'image').map((l) => [l.objects!.map((o) => o.name).join(), props(l).mapLook, !!props(l).look])
    // top first
    expect(runs).toEqual([['c', undefined, true], ['b', undefined, false], ['a', false, false]])
    expect(props(tiled.layers.find((l) => l.name === 'Ground')!).mapLook).toBe(false)
    expect(tiled.entities!.map((e) => [e.name, e.mapLook])).toEqual([['n1', false], ['n2', undefined]])
    // the Look at the bottom of the list reaches all of it
    const all = convertEditorMapToTiled({ name: 'm', width: 2, height: 2, schemaVersion: 13, nodes: [nodes[2], nodes[0], nodes[1], nodes[3]] } as unknown as EditorMap, [])
    expect(JSON.stringify(all)).not.toContain('mapLook')
  })

  it('a map without looks exports exactly as before', () => {
    const plain: EditorMap = { ...map, look: undefined, layers: [{ id: 't', name: 'Ground', type: 'tile', visible: true, data: {} }] }
    const tiled = convertEditorMapToTiled(plain, [])
    // only the map's name, no look
    expect(tiled.properties).toEqual([{ name: 'name', type: 'string', value: plain.name }])
    expect(tiled.layers[0].properties).toBeUndefined()
  })
})

describe('shaders of a mask', () => {
  const all = { id: 'c', mode: 'add' as const, type: 'all' as const }
  const sizes = { subjectSize: { w: 64, h: 64 }, mapSize: { w: 64, h: 64 } }
  const look = {
    shaders: [{ id: 's1', shader: 'a' }],
    masks: [
      { id: 'm1', name: 'Off', visible: false, components: [all], adjust: {}, shaders: [{ id: 's2', shader: 'b' }] },
      { id: 'm2', name: 'On', components: [all], adjust: {}, shaders: [{ id: 's3', shader: 'c' }, { id: 's4', shader: 'd', visible: false }] },
    ],
  }

  it('run after the look\'s own, each with the index of its mask', () => {
    expect(compileLooks([{ look, space: 'world' }], sizes).shaders).toEqual([{ id: 's1', shader: 'a' }, { id: 's3', shader: 'c', mask: 0 }])
  })

  it('are kept by the cleaner and make a look do something', () => {
    const clean = cleanLook(look)!
    expect(clean.masks?.[1].shaders).toHaveLength(2)
    expect(isNeutralLook({ masks: [clean.masks![1]] })).toBe(false)
  })

  it('a light mask is cleaned like a range and marks the look', () => {
    const lit = cleanLook({ masks: [{ id: 'm', name: 'Rays', components: [{ id: 'c', mode: 'add', type: 'rays', low: 0.3, high: 1, featherLow: 9 }], adjust: {} }] })!
    expect(lit.masks![0].components[0]).toMatchObject({ type: 'rays', low: 0.3, featherLow: 1 })
    expect(compileLooks([{ look: lit, space: 'world' }], sizes).light).toBe(true)
  })

  it('keeps the mask of the look a blend is moving to', () => {
    const a = compileLooks([{ look: { masks: [{ id: 'x', name: 'x', components: [all], adjust: {} }] }, space: 'world' }], sizes)
    const b = compileLooks([{ look, space: 'world' }], sizes)
    expect(mixCompiled(a, b, 0.8).shaders.find((s) => s.id === 's3')?.mask).toBe(1)
  })
})

describe('movedLook', () => {
  const size = { subjectSize: { w: 100, h: 100 }, mapSize: { w: 100, h: 100 } }
  const look = (component: object): Look => ({ masks: [{ id: 'm', name: 'M', components: [{ id: 'c', mode: 'add', ...component }], adjust: { exposure: 1 } }] }) as unknown as Look

  it('moves where its masks lie, and nothing else', () => {
    const linear = compileLooks([{ look: look({ type: 'linear', x1: 1, y1: 2, x2: 3, y2: 4 }), space: 'world' }], size)
    const moved = movedLook(linear, 10, 20)
    expect([...moved.comps.subarray(4, 8)]).toEqual([11, 22, 13, 24])
    expect([...linear.comps.subarray(4, 8)]).toEqual([1, 2, 3, 4])
    const radial = movedLook(compileLooks([{ look: look({ type: 'radial', cx: 5, cy: 6, rx: 7, ry: 8 }), space: 'world' }], size), 10, 20)
    expect([...radial.comps.subarray(4, 8)]).toEqual([15, 26, 7, 8])
  })

  it('leaves out a mask with a brush, which is a picture of its map', () => {
    const brush = compileLooks([{ look: look({ type: 'brush', strokes: [{ size: 10, points: [[5, 5]] }] }), space: 'world' }], size)
    expect(movedLook(brush, 10, 0).masks[0]).toBe(0)
  })
})
