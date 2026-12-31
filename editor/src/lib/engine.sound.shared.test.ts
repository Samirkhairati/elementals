import { describe, expect, it } from 'vitest'
import { COMPONENT_SCHEMAS, fieldOfArea, isInField, loudnessAt, nearestInField, normalizeProps, panAt, validateEntity, wallBetween } from '../../../shared/engine/index'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { validateCharacter } from '../../../shared/engine/characters'

describe('loudnessAt', () => {
  it('is full inside, silent outside and falls in between', () => {
    expect([loudnessAt(0, 32, 96), loudnessAt(32, 32, 96), loudnessAt(64, 32, 96), loudnessAt(96, 32, 96), loudnessAt(500, 32, 96)]).toEqual([1, 1, 0.25, 0, 0])
    expect([loudnessAt(5, 5, 5), loudnessAt(6, 5, 5)]).toEqual([1, 0])
  })
})

describe('panAt', () => {
  it('goes to the side by the place on the screen, never further than its strength', () => {
    expect([panAt(0, 400, 0.6), panAt(200, 400, 0.6), panAt(-900, 400, 0.6), panAt(5, 0, 1)]).toEqual([0, 0.3, -0.6, 0])
  })
})

describe('sound fields', () => {
  it('a box is around the anchor, its nearest edge counts', () => {
    const f = fieldOfArea({ width: 32, height: 32, offsetX: 0, offsetY: 0 }, { x: 48, y: 64 })
    expect(nearestInField(f, { x: 100, y: -16 })).toEqual({ x: 16, y: -16 })
    expect([isInField(f, { x: 0, y: -10 }), isInField(f, { x: 0, y: 1 })]).toEqual([true, false])
  })
  it('painted tiles are offsets from the tile of the anchor', () => {
    const f = fieldOfArea({ width: 1, height: 1, offsetX: 0, offsetY: 0, areas: [{ id: 'a', name: 'a', cells: [[0, 0], [3, 0]], shapes: [] }] }, { x: 48, y: 64 })
    expect(f.rects).toEqual([{ left: -16, top: -32, right: 16, bottom: 0 }, { left: 80, top: -32, right: 112, bottom: 0 }])
    expect(nearestInField(f, { x: 70, y: -5 })).toEqual({ x: 80, y: -5 })
  })
  it('a polygon holds what is in it; an open line only its line', () => {
    const points = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]
    const at = (closed: boolean) => nearestInField({ rects: [], shapes: [{ points, closed }] }, { x: 10, y: 50 })
    expect([at(true), at(false)]).toEqual([{ x: 10, y: 50 }, { x: 10, y: 0 }])
    expect(nearestInField({ rects: [], shapes: [] }, { x: 0, y: 0 })).toBeNull()
  })
})

describe('wallBetween', () => {
  const wall = (from: number, to: number) => (x: number) => x >= from && x < to
  const across = (isWall: (x: number) => boolean) => wallBetween({ x: 0, y: 0 }, { x: 320, y: 0 }, isWall)
  it('a tile of wall is all of it, a thin one less, none nothing', () => {
    expect(across(() => false)).toBe(0)
    expect(across(wall(128, 160))).toBe(1)
    expect(across(wall(128, 144))).toBe(0.5)
  })
  it('the walls the sound and the ears are in do not count', () => {
    expect(across(wall(0, 100))).toBe(0)
    expect(across(wall(250, 400))).toBe(0)
    expect(across(() => true)).toBe(0)
  })
})

describe('the components', () => {
  it('a sound is never silent closer than where it is full', () => {
    expect(normalizeProps('Sound', { inner: 9, outer: 3 })).toMatchObject({ inner: 9, outer: 9 })
    expect(COMPONENT_SCHEMAS.SoundZone.fields.map((f) => f.key)).toEqual(['echo', 'echoAmount', 'muffle', 'music', 'ambience'])
  })
  const issues = (components: Record<string, unknown>) => validateEntity({ id: 'e', name: 'E', x: 0, y: 0, components: { Transform: { x: 0, y: 0 }, ...components } }, { soundIds: ['a'] }).map((i) => i.code)
  it('are checked: no sound, one that is gone, a zone without an Area', () => {
    expect(issues({ Sound: normalizeProps('Sound', { sound: 'a' }) })).toEqual([])
    expect(issues({ Sound: normalizeProps('Sound', {}) })).toEqual(['no-sound'])
    expect(issues({ Sound: normalizeProps('Sound', { sound: 'b', from: 'area' }) })).toEqual(['needs-area', 'unknown-sound'])
    expect(issues({ SoundZone: normalizeProps('SoundZone', { music: 'b' }) })).toEqual(['needs-area', 'unknown-sound'])
  })
})

describe('the export', () => {
  it("writes the map's music and ambience as a property", () => {
    const map = convertEditorMapToTiled({ name: 'm', width: 1, height: 1, nodes: [], settings: { audio: { music: 'music/town', echo: 'hall' } } }, [])
    expect(JSON.parse(String(map.properties?.find((p) => p.name === 'audio')?.value))).toEqual({ music: 'music/town', echo: 'hall', echoAmount: 0.5 })
  })
})

describe('sounds of a clip', () => {
  it('need a frame and a sound', () => {
    const def = (sounds: unknown) => ({ version: 2, name: 'x', tags: [], facing: 'none', pivot: { x: 0.5, y: 1 }, sheets: { s: { image: 'a.png', frameWidth: 8, frameHeight: 8, margin: 0, spacing: 0 } }, clips: { idle: { sheet: 's', fps: 4, loop: true, directional: false, frames: [0], sounds } }, bindings: {} })
    const codes = (sounds: unknown) => validateCharacter(def(sounds)).issues.map((i) => i.code)
    expect(codes([{ frame: 0, sound: 'a' }])).not.toContain('bad-clip-sounds')
    expect(codes([{ frame: -1, sound: 'a' }])).toContain('bad-clip-sounds')
  })
})
