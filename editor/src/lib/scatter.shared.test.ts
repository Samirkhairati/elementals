import { describe, expect, it } from 'vitest'
import { planAtlas } from '../../../shared/scatter/atlas'
import { coverHeight, standsIn } from '../../../shared/scatter/cover'
import { sameFrame } from '../../../shared/light/frame'
import { readScatters, scatterGroundAt, scatterPictures, scatterSolids } from '../../../shared/scatter/exported'
import { CORNER_BYTES, ScatterField, plantCorners, stripAt, stripBottom, stripStands } from '../../../shared/scatter/field'
import { trimmed } from '../../../shared/scatter/pictures'
import { Footprints, PUSHES_MAX, blows, swingBack, windAt, windShift } from '../../../shared/scatter/motion'
import { allPlants, cellRuns, chance, pickPlant, plantsBetween, scatterArea, tileInArea } from '../../../shared/scatter/place'
import { DEFAULT_RECIPE, DEFAULT_WIND, cleanPresets, cleanRecipe, plantShares, type ScatterRecipe } from '../../../shared/scatter/recipe'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { rewriteMapGraphicId, rewriteTilesetId } from '../../../shared/engine/index'
import { canHold, translateSubtree, type ScatterNode } from '../../../shared/sceneTree'
import { terrainKindNames } from '../../../shared/terrain'

const recipe = (over: Record<string, unknown> = {}): ScatterRecipe =>
  cleanRecipe({ ...DEFAULT_RECIPE, plants: [{ id: 'a', graphicId: 'grass.png', weight: 3 }, { id: 'b', graphicId: 'flower.png', weight: 1 }], ...over })
const field = (cols: number, rows: number, col = 0, row = 0) => scatterArea(cellRuns(Array.from({ length: cols * rows }, (_, i) => ({ col: col + (i % cols), row: row + Math.floor(i / cols) }))), [])
const key = (p: { x: number; y: number; kind: number; flip: boolean; scale: number }) => `${p.x},${p.y},${p.kind},${p.flip},${p.scale}`

describe('the recipe', () => {
  it('fills in what is missing and keeps numbers in their range', () => {
    const r = cleanRecipe({ plants: [{ graphicId: 'g.png', scaleMin: 2, scaleMax: 1, weight: -4 }, { weight: 3 }, 'x'], density: 7, layout: 'spiral', spacingX: 0, contact: { leaves: 'red' }, ground: '  tall   grass ' })
    expect(r.plants).toHaveLength(1)
    expect(r.plants[0]).toMatchObject({ id: 'plant-1', scaleMin: 1, scaleMax: 2, weight: 0, shadow: 'none' })
    expect(r).toMatchObject({ density: 1, layout: 'random', spacingX: 4, ground: 'tall grass' })
    expect(r.contact.leaves).toBe('')
    expect(cleanRecipe(r)).toEqual(r)
    expect(cleanRecipe(null).plants).toEqual([])
  })
  it('says what share of the plants each kind gets', () => {
    expect(plantShares(recipe().plants)).toEqual([0.75, 0.25])
    expect(plantShares([{ ...recipe().plants[0], weight: 0 }])).toEqual([0])
  })
  it('reads presets, each id once', () => {
    expect(cleanPresets([{ id: 'm', name: ' Meadow ', recipe: {} }, { id: 'm' }, 3]).map((p) => p.name)).toEqual(['Meadow'])
  })
})

describe('where the plants stand', () => {
  it('is the same every time, and another seed is another arrangement', () => {
    const area = field(6, 6)
    expect(allPlants(recipe(), area)).toEqual(allPlants(recipe(), area))
    expect(allPlants(recipe({ seed: 2 }), area).map(key)).not.toEqual(allPlants(recipe(), area).map(key))
  })
  it('painting more does not move the plants that were there', () => {
    const before = allPlants(recipe({ density: 0.6 }), field(4, 4, 2, 2)).map(key)
    const after = new Set(allPlants(recipe({ density: 0.6 }), field(9, 9)).map(key))
    expect(before.length).toBeGreaterThan(50)
    expect(before.every((p) => after.has(p))).toBe(true)
  })
  it('keeps every foot in the area, on the tile it was painted on', () => {
    const area = field(3, 2, 5, 4)
    for (const p of allPlants(recipe(), area)) {
      expect(p.x).toBeGreaterThanOrEqual(5 * 32)
      expect(p.x).toBeLessThan(8 * 32)
      expect(p.y).toBeGreaterThan(4 * 32)
      expect(p.y).toBeLessThanOrEqual(6 * 32)
    }
  })
  it('works in negative places too (cells left of and above the map)', () => {
    const plants = allPlants(recipe({ layout: 'shifted', spacingX: 32, spacingY: 32 }), field(4, 4, -2, -2))
    expect(plants.length).toBeGreaterThanOrEqual(14)
    expect(Math.min(...plants.map((p) => p.x))).toBeLessThan(0)
  })
  it('lines them up, or shifts every second row by half a step', () => {
    const grid = { spacingX: 32, spacingY: 32, flip: false }
    const rowsOf = (layout: string) => {
      const rows = new Map<number, number[]>()
      for (const p of allPlants(recipe({ ...grid, layout }), field(4, 2))) rows.set(p.y, [...(rows.get(p.y) ?? []), p.x])
      return [...rows.entries()]
    }
    expect(rowsOf('aligned')).toEqual([[32, [16, 48, 80, 112]], [64, [16, 48, 80, 112]]])
    const [[, first], [, second]] = rowsOf('shifted')
    expect(first).toEqual([16, 48, 80, 112])
    expect(second.map((x) => x % 32)).toEqual(second.map(() => 0))
  })
  it('keeps to the density and the weights', () => {
    const area = field(30, 30)
    const all = allPlants(recipe(), area).length
    const half = allPlants(recipe({ density: 0.5 }), area)
    expect(half.length / all).toBeCloseTo(0.5, 1)
    expect(half.filter((p) => p.kind === 0).length / half.length).toBeCloseTo(0.75, 1)
    expect(allPlants(recipe({ density: 0 }), area)).toEqual([])
  })
  it('grows in drawn shapes', () => {
    const area = scatterArea([], [[{ x: 0, y: 0 }, { x: 320, y: 0 }, { x: 0, y: 320 }]])
    const plants = allPlants(recipe(), area)
    expect(plants.length).toBeGreaterThan(200)
    expect(plants.every((p) => p.x + p.y <= 321)).toBe(true)
    expect(tileInArea(area, 1, 1)).toBe(true)
    expect(tileInArea(area, 8, 8)).toBe(false)
  })
  it('gives each plant once when worked out in bands', () => {
    const area = field(5, 20)
    const bands = [0, 1, 2, 3, 4].flatMap((b) => plantsBetween(recipe(), area, b * 128, (b + 1) * 128))
    expect(bands).toEqual(allPlants(recipe(), area))
  })
  it('picks by weight, never one without any', () => {
    expect(pickPlant([{ weight: 0 }, { weight: 2 }, { weight: 0 }], 0)).toBe(1)
    expect(pickPlant([{ weight: 0 }, { weight: 2 }, { weight: 0 }], 0.99999)).toBe(1)
    expect(pickPlant([{ weight: 0 }], 0.5)).toBe(-1)
  })
  it('mixes well: neighbouring places have nothing in common', () => {
    const values = Array.from({ length: 4000 }, (_, i) => chance(1, i % 80, Math.floor(i / 80), 0))
    expect(values.reduce((a, b) => a + b, 0) / values.length).toBeCloseTo(0.5, 1)
    const pairs = values.slice(1).map((v, i) => (v - 0.5) * (values[i] - 0.5))
    expect(Math.abs(pairs.reduce((a, b) => a + b, 0) / pairs.length)).toBeLessThan(0.01)
  })
})

describe('strips', () => {
  const area = field(8, 20)
  const f = new ScatterField(recipe({ contact: { cover: 0.5 } }), area, [{ w: 16, h: 24 }, { w: 8, h: 8 }])
  it('hold every plant, in the strip of its foot', () => {
    const all = [...f.plantsOn(f.first, f.last)]
    expect(all).toEqual(allPlants(f.recipe, area))
    for (const s of [f.first, 31, 32, f.last]) for (const p of f.plantsOn(s, s)) expect(stripAt(p.y)).toBe(s)
  })
  it('only the ones in view', () => {
    const { first, last } = f.stripsIn({ x: 0, y: 320, width: 100, height: 64 })
    expect(stripBottom(first)).toBeGreaterThanOrEqual(320)
    expect(stripBottom(first) - 8).toBeLessThanOrEqual(320)
    expect(last).toBeGreaterThanOrEqual(stripAt(384 + 24))
    const off = f.stripsIn({ x: 5000, y: 320, width: 100, height: 64 })
    expect(off.last).toBeLessThan(off.first)
  })
  it('cover the legs of who stands in them', () => {
    // A character with its feet on 320: plants up to half a tile above its feet are in front.
    expect(stripStands(stripAt(312), 0.5)).toBeGreaterThan(320)
    expect(stripStands(stripAt(296), 0.5)).toBeLessThan(320)
    // Without cover, plants on its own line are behind it.
    expect(stripStands(stripAt(320), 0)).toBeLessThan(320)
  })
  it('go to the graphics card as four corners each', () => {
    const plants = allPlants(f.recipe, area).slice(0, 3)
    const data = plantCorners(plants, f.recipe, [{ x: 1, y: 2, w: 16, h: 24 }, null])
    expect(data.byteLength).toBe(3 * 4 * CORNER_BYTES)
    const floats = new Float32Array(data)
    expect([floats[0], floats[1]]).toEqual([plants[0].x, plants[0].y])
    const known = plants.findIndex((p) => p.kind === 0)
    expect(Math.abs(new Float32Array(data, known * 4 * CORNER_BYTES)[2])).toBeCloseTo(16 * plants[known].scale)
  })
})

describe('the wind', () => {
  const at = (style: string, plant: { x: number; y: number; phase: number }, seconds = 1) => windShift(windAt({ ...DEFAULT_WIND, style: style as never }, seconds), plant)
  const a = { x: 0, y: 0, phase: 0.1 }
  it('moves all together, row by row, in a wave or each on its own', () => {
    expect(at('sync', a)).toBe(at('sync', { x: 500, y: 90, phase: 0.7 }))
    expect(at('rows', a)).toBe(at('rows', { x: 500, y: 0, phase: 0.7 }))
    expect(at('rows', a)).not.toBeCloseTo(at('rows', { x: 0, y: 96, phase: 0.1 }))
    expect(at('wave', a)).not.toBeCloseTo(at('wave', { x: 96, y: 0, phase: 0.1 }))
    expect(at('random', a)).not.toBeCloseTo(at('random', { ...a, phase: 0.6 }))
    expect(at('none', a)).toBeCloseTo(0)
  })
  it('swings without a jump, never further than its strength', () => {
    for (let t = 0; t < 10; t += 0.05) {
      expect(Math.abs(at('wave', a, t))).toBeLessThanOrEqual(DEFAULT_WIND.strength)
      expect(Math.abs(at('wave', a, t) - at('wave', a, t + 0.01))).toBeLessThan(0.01)
    }
  })
  it('needs no new picture when nothing blows', () => {
    expect(blows(DEFAULT_WIND)).toBe(true)
    expect(blows({ ...DEFAULT_WIND, speed: 0 })).toBe(false)
  })
})

describe('walking through', () => {
  it('pushes where the feet are and lets go behind them', () => {
    const steps = new Footprints()
    const middle = { x: 0, y: 0 }
    expect(steps.update([{ id: 1, x: 0, y: 0 }], middle, 0.016)).toEqual([{ x: 0, y: 0, amount: 1 }])
    const pushes = steps.update([{ id: 1, x: 12, y: 0 }], middle, 0.016)
    expect(pushes[0]).toEqual({ x: 12, y: 0, amount: 1 })
    expect(pushes[1]).toMatchObject({ x: 0, y: 0 })
    steps.update([], middle, 0.016)
    expect(steps.active).toBe(true)
    expect(steps.update([], middle, 2)).toEqual([])
    expect(steps.active).toBe(false)
  })
  it('leaves no mark where somebody was moved to, and never more than the shader takes', () => {
    const steps = new Footprints()
    steps.update([{ id: 1, x: 0, y: 0 }], { x: 0, y: 0 }, 0.016)
    expect(steps.update([{ id: 1, x: 900, y: 0 }], { x: 0, y: 0 }, 0.016)).toHaveLength(1)
    let most = 0
    for (let i = 0; i < 200; i++) {
      const walkers = Array.from({ length: 20 }, (_, w) => ({ id: w, x: i * 6, y: w * 40 }))
      most = Math.max(most, steps.update(walkers, { x: 0, y: 0 }, 0.016).length)
    }
    expect(most).toBeLessThanOrEqual(PUSHES_MAX)
  })
  it('swings back past upright and rests', () => {
    expect(swingBack(0)).toBe(1)
    expect(swingBack(0.3)).toBeLessThan(0)
    expect(swingBack(5)).toBe(0)
  })
})

describe('the atlas', () => {
  it('gives every part a place of its own', () => {
    const parts = [{ w: 16, h: 24 }, null, { w: 900, h: 40 }, { w: 300, h: 10 }, { w: 2000, h: 5 }]
    const plan = planAtlas(parts)
    expect(plan.places[1]).toBeNull()
    const placed = plan.places.flatMap((p) => p ?? [])
    for (const p of placed) {
      expect(p.x + p.w).toBeLessThan(plan.width + 1)
      expect(p.y + p.h).toBeLessThan(plan.height + 1)
      for (const q of placed) if (p !== q) expect(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h).toBe(false)
    }
  })
})

describe('the node', () => {
  const node: ScatterNode = {
    id: 'v',
    type: 'scatter',
    name: 'Meadow',
    z: 2,
    opacity: 0.5,
    data: { 0: { x: 0, y: 0, tilesetId: '__collision__' }, 1: { x: 0, y: 0, tilesetId: '__collision__' }, 5: { x: 0, y: 0, tilesetId: '__collision__' } },
    recipe: recipe({ ground: 'tall grass', plants: [{ id: 'a', graphicId: 'tree.png', solid: { width: 10, height: 6 } }, { id: 'b', tilesetId: 'nature', weight: 0 }], spacingX: 32, spacingY: 32, layout: 'aligned' }),
    children: [{ id: 's', type: 'collisionShape', name: '', closed: true, points: [{ x: 64, y: 64 }, { x: 128, y: 64 }, { x: 128, y: 128 }] }],
  }
  const map = { name: 'M', fileName: 'm', width: 4, height: 4, nodes: [{ id: 'g', type: 'group' as const, name: 'G', z: 3, children: [node] }], schemaVersion: 13 }
  const tiled = convertEditorMapToTiled(map as never, [])
  it('sits in the map or a Node and holds shapes', () => {
    expect(canHold([], 'scatter')).toBe(true)
    expect(canHold([node], 'collisionShape')).toBe(true)
    expect(canHold([node], 'look')).toBe(false)
  })
  it('is exported as its recipe and area, which the game reads back', () => {
    const [s] = readScatters(tiled)
    expect(s).toMatchObject({ name: 'Meadow', z: 5, opacity: 0.5, visible: true, mapLook: true })
    expect(s.recipe).toEqual(node.recipe)
    expect(s.area.rows.get(0)).toEqual([[0, 2]])
    expect(s.area.shapes).toHaveLength(1)
    expect(scatterGroundAt(tiled, 1, 0)).toBe('tall grass')
    expect(scatterGroundAt(tiled, 3, 0)).toBeNull()
    expect(scatterPictures(tiled)).toEqual({ graphics: ['tree.png'], tilesets: ['nature'] })
  })
  it('painted finer than a tile, it is exported with its cell size and covers the same ground in the game', () => {
    // a 16 px node of the 4 tiles wide map: 8 cells to a row; the left half of tile (1, 0) and one corner of tile (3, 0)
    const fine = { ...node, cellSize: 16 as const, children: [], data: Object.fromEntries([2, 10, 6].map((k) => [k, { x: 0, y: 0, tilesetId: '__collision__' }])) }
    const out = convertEditorMapToTiled({ ...map, nodes: [fine] } as never, [])
    const { area } = readScatters(out)[0]
    expect(area.cell).toBe(16)
    expect(area.box).toEqual({ left: 32, top: 0, right: 112, bottom: 32 })
    expect(scatterGroundAt(out, 1, 0)).toBe('tall grass')
    expect(scatterGroundAt(out, 3, 0)).toBeNull()
  })
  it('blocks at the foot of its solid plants', () => {
    expect(scatterSolids(tiled)[0]).toEqual([{ x: 11, y: 26 }, { x: 21, y: 26 }, { x: 21, y: 32 }, { x: 11, y: 32 }])
  })
  it('hidden, it neither blocks nor names a ground', () => {
    const hidden = { ...tiled, layers: tiled.layers.map((l) => ({ ...l, visible: false })) }
    expect(scatterGroundAt(hidden, 1, 0)).toBeNull()
    expect(scatterSolids(hidden)).toEqual([])
  })
  it('names its ground, follows renames and moves with the Node it is in', () => {
    expect(terrainKindNames(map.nodes)).toEqual(['tall grass'])
    const renamed = rewriteTilesetId(rewriteMapGraphicId(map as never, 'tree.png', 'oak.png').map, 'nature', 'wild')
    expect(renamed.changed).toBe(true)
    expect(JSON.stringify(renamed.map)).toContain('oak.png')
    expect(JSON.stringify(renamed.map)).toContain('"wild"')
    expect(rewriteMapGraphicId(map as never, 'x.png', 'y.png').changed).toBe(false)
    const moved = translateSubtree({ ...node, cellAnchor: { x: 16, y: 32 } }, 32, 64)
    expect(moved.cellAnchor).toEqual({ x: 48, y: 96 })
    expect((moved.children[0] as { points: { x: number }[] }).points[0].x).toBe(96)
  })
})

describe('the pictures of plants', () => {
  /** A picture from rows of characters: a space is empty. */
  const picture = (...rows: string[]) => trimmed(rows.flatMap((r) => [...r].flatMap((c) => [0, 0, 0, c === ' ' ? 0 : 255])), rows[0].length, rows.length)
  it('lose the empty space above and beside them, their foot stays where it was', () => {
    expect(picture('      ', '  x   ', ' xx   ', '  x   ')).toEqual({ x: 1, y: 1, w: 4, h: 3 })
    // Empty rows below keep a plant above the ground, as it was drawn.
    expect(picture('xx', '  ')).toEqual({ x: 0, y: 0, w: 2, h: 2 })
    expect(picture('  ', '  ')).toBeNull()
  })
})

describe('while somebody paints', () => {
  const one = [{ x: 0, y: 0, w: 8, h: 8 }, { x: 8, y: 0, w: 8, h: 8 }] as never
  it('keeps what did not change and works out the rest as a new field would', () => {
    const r = recipe()
    const before = new ScatterField(r, field(6, 40), one)
    const list = (f: ScatterField) => [...f.plantsOn(f.first, f.last)].map(key)
    list(before)
    const grown = scatterArea(cellRuns([...Array.from({ length: 240 }, (_, i) => ({ col: i % 6, row: Math.floor(i / 6) })), { col: 6, row: 20 }]), [])
    const after = new ScatterField(r, grown, one)
    const kept = after.adopt(before)
    expect(kept.size).toBe(4) // of five blocks, one was painted in
    expect(list(after)).toEqual(list(new ScatterField(r, grown, one)))
    expect(new ScatterField(recipe({ seed: 9 }), grown, one).adopt(before).size).toBe(0)
  })
})

describe('what stands out of the plants', () => {
  const tuft = { x: 0, y: 0, w: 34, h: 20 }
  const meadow = { spacingX: 18, spacingY: 10, contact: { cover: 0.1 } }
  it('is higher the lower and the sparser they are', () => {
    const grass = (over: Record<string, unknown> = {}) => recipe({ plants: [{ id: 'a', graphicId: 'a.png' }], ...meadow, ...over })
    const full = coverHeight(grass(), [tuft])
    expect(full).toBeCloseTo(20 * 0.8 - 5 + 3.2)
    expect(coverHeight(grass(), [{ ...tuft, h: 10 }])).toBeLessThan(full)
    expect(coverHeight(grass({ density: 0.5 }), [tuft])).toBeCloseTo(full / 2)
    expect(coverHeight(grass({ spacingX: 68 }), [tuft])).toBeCloseTo(full / 2)
    // drawn under everybody, or its picture is missing
    expect(coverHeight(grass({ contact: { among: false } }), [tuft])).toBe(0)
    expect(coverHeight(grass(), [null])).toBe(0)
  })
  it('trees hide nobody\'s feet', () => {
    const tree = (over: object) => recipe({ plants: [{ id: 'a', graphicId: 'a.png', ...over }], ...meadow })
    expect(coverHeight(tree({ shadow: 'outline' }), [tuft])).toBe(0)
    expect(coverHeight(tree({ solid: { width: 18, height: 10 } }), [tuft])).toBe(0)
  })
  it('comes in step by step at the edge of the field', () => {
    const area = field(4, 4)
    expect(standsIn(area, 64, 64)).toBe(1)
    expect(standsIn(area, 200, 64)).toBe(0)
    const edge = standsIn(area, 128, 64)
    expect(edge).toBeGreaterThan(0)
    expect(edge).toBeLessThan(1)
  })
})

describe('sameFrame', () => {
  it('compares numbers by value and textures by what they are', () => {
    class Texture {}
    const texture = new Texture()
    const frame = (x: number, t: object) => ({ pictures: [{ texture: t, uv: [0, 0, 1, 1], left: x }], rays: null })
    expect(sameFrame(frame(1, texture), frame(1, texture))).toBe(true)
    expect(sameFrame(frame(1, texture), frame(2, texture))).toBe(false)
    expect(sameFrame(frame(1, texture), frame(1, new Texture()))).toBe(false)
    expect(sameFrame({ a: 1 }, { a: 1, b: undefined })).toBe(false)
  })
})
