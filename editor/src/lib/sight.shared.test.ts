import { describe, expect, it } from 'vitest'
import { COMPONENT_SCHEMAS, DEFAULT_SIGHT, createDefaultComponent, validateEntity, normalizeProps, normalizeSight, pointInConvex, sightBounds, sightCovers, sightEye, sightPolygons, turnFacing } from '../../../shared/engine/index'
import type { Facing, SightProps } from '../../../shared/engine/index'

const sight = (patch: Partial<SightProps> = {}): SightProps => ({ ...DEFAULT_SIGHT, ...patch })
const box = (poly: { x: number; y: number }[]) => sightBounds([poly])!

describe('normalizeSight', () => {
  it('has the documented defaults', () => {
    expect(normalizeSight(undefined)).toEqual({
      range: 4,
      width: 1,
      spread: 0,
      offsetX: 0,
      offsetY: -16,
      directions: ['front'],
      facing: 'own',
      blockedBy: 'walls and bodies',
      who: 'player',
      group: '',
    })
    expect(normalizeSight({})).toEqual(DEFAULT_SIGHT)
  })

  it('reads the old line as a beam one tile wide and the old cone as a point eye opening by ~90 degrees', () => {
    expect(normalizeSight({ range: 3, shape: 'line' })).toMatchObject({ range: 3, width: 1, spread: 0 })
    expect(normalizeSight({ range: 5, shape: 'cone' })).toMatchObject({ range: 5, width: 0, spread: 89 })
    expect('shape' in normalizeSight({ shape: 'cone' })).toBe(false)
  })

  it('lets an explicit width or spread win over the old shape', () => {
    expect(normalizeSight({ shape: 'cone', spread: 40, width: 2 })).toMatchObject({ spread: 40, width: 2 })
  })

  it('clamps numbers and drops bad values', () => {
    const s = normalizeSight({ range: 999, width: -3, spread: 400, offsetX: 'x', facing: 'sideways', blockedBy: 'fog', who: 'dog', directions: ['back', 'nope', 'front', 'back'], group: '  guards ' })
    expect(s).toMatchObject({ range: 30, width: 0, spread: 170, offsetX: 0, facing: 'own', blockedBy: 'walls and bodies', who: 'player', directions: ['front', 'back'], group: 'guards' })
    expect(normalizeSight({ range: 0 }).range).toBe(0.5)
    expect(normalizeSight({ range: 2.25 }).range).toBe(2.25)
    expect(normalizeSight({ directions: [] }).directions).toEqual([])
  })

  it('goes through normalizeProps and createDefaultComponent', () => {
    expect(normalizeProps('Sight', { range: 2, shape: 'cone' })).toMatchObject({ range: 2, spread: 89 })
    expect(createDefaultComponent('Sight', { range: 6 })).toMatchObject({ range: 6, width: 1, directions: ['front'] })
    expect(createDefaultComponent('Sight', { shape: 'cone' } as never)).toMatchObject({ width: 0, spread: 89 })
    expect(COMPONENT_SCHEMAS.Sight.defaultProps).toEqual(DEFAULT_SIGHT)
  })
})

describe('sightPolygons', () => {
  it('a straight beam: one tile wide near and far, range tiles long, from the middle of the tile', () => {
    // anchor (160, 96): eye (160, 80)
    const [poly] = sightPolygons(sight({ range: 3 }), 160, 96, 'down')
    expect(poly).toEqual([
      { x: 176, y: 80 },
      { x: 144, y: 80 },
      { x: 144, y: 176 },
      { x: 176, y: 176 },
    ].map((p) => expect.objectContaining(p)))
    expect(box(poly)).toEqual({ left: 144, right: 176, top: 80, bottom: 176 })
  })

  it('points the way it faces, in all four ways', () => {
    const at = (facing: Facing) => box(sightPolygons(sight({ range: 2 }), 160, 96, facing)[0])
    expect(at('down')).toEqual({ left: 144, right: 176, top: 80, bottom: 144 })
    expect(at('up')).toEqual({ left: 144, right: 176, top: 16, bottom: 80 })
    expect(at('left')).toEqual({ left: 96, right: 160, top: 64, bottom: 96 })
    expect(at('right')).toEqual({ left: 160, right: 224, top: 64, bottom: 96 })
  })

  it('the spread widens the far edge by tan(spread / 2) per pixel on each side', () => {
    const [poly] = sightPolygons(sight({ range: 2, width: 0, spread: 90 }), 160, 96, 'down')
    const b = box(poly)
    expect(b.top).toBe(80)
    expect(b.bottom).toBe(144)
    expect(b.left).toBeCloseTo(160 - 64, 6)
    expect(b.right).toBeCloseTo(160 + 64, 6)
    // a point eye: the near edge has no width
    expect(poly[0]).toEqual(poly[1])
  })

  it('width and spread add up at the far edge', () => {
    const [poly] = sightPolygons(sight({ range: 4, width: 2, spread: 60 }), 160, 96, 'up')
    const b = box(poly)
    const far = 32 + 4 * 32 * Math.tan(Math.PI / 6)
    expect(b.right - b.left).toBeCloseTo(far * 2, 6)
    expect(b.bottom).toBe(80)
    expect(b.top).toBe(80 - 128)
  })

  it('the eye offset moves the whole shape', () => {
    const [a] = sightPolygons(sight({ range: 1 }), 160, 96, 'down')
    const [b] = sightPolygons(sight({ range: 1, offsetX: 10, offsetY: -30 }), 160, 96, 'down')
    expect(box(b).left - box(a).left).toBe(10)
    expect(box(b).top - box(a).top).toBe(-14)
    expect(sightEye(sight({ offsetX: 10, offsetY: -30 }), 160, 96)).toEqual({ x: 170, y: 66 })
    expect(sightEye(DEFAULT_SIGHT, 160, 96)).toEqual({ x: 160, y: 80 })
  })

  it('one polygon per direction, relative to the facing: back is opposite, left / right turn on the screen', () => {
    expect(turnFacing('down', 'back')).toBe('up')
    expect(turnFacing('down', 'left')).toBe('right')
    expect(turnFacing('down', 'right')).toBe('left')
    expect(turnFacing('up', 'left')).toBe('left')
    expect(turnFacing('up', 'right')).toBe('right')
    expect(turnFacing('left', 'left')).toBe('down')
    expect(turnFacing('right', 'right')).toBe('down')
    const polys = sightPolygons(sight({ range: 2, directions: ['front', 'back', 'left', 'right'] }), 160, 96, 'up')
    expect(polys).toHaveLength(4)
    expect(box(polys[0])).toMatchObject({ top: 16, bottom: 80 })
    expect(box(polys[1])).toMatchObject({ top: 80, bottom: 144 })
    expect(box(polys[2])).toMatchObject({ left: 96, right: 160 })
    expect(box(polys[3])).toMatchObject({ left: 160, right: 224 })
    expect(sightPolygons(sight({ directions: [] }), 0, 0, 'up')).toEqual([])
  })

  it('a fixed facing ignores the way the entity turns', () => {
    const p = (own: Facing) => box(sightPolygons(sight({ range: 2, facing: 'right' }), 160, 96, own)[0])
    expect(p('up')).toEqual(p('down'))
    expect(p('left')).toEqual({ left: 160, right: 224, top: 64, bottom: 96 })
    // directions are relative to the fixed facing
    expect(box(sightPolygons(sight({ range: 2, facing: 'right', directions: ['back'] }), 160, 96, 'up')[0])).toMatchObject({ left: 96, right: 160 })
  })
})

describe('validation', () => {
  const entity = (Sight: Record<string, unknown>) => ({ id: 'e', name: 'g', x: 16, y: 32, components: { Transform: { x: 16, y: 32, depth: 20, free: false }, Sight } })
  it('old Sight data (range + shape) validates without a word', () => {
    expect(validateEntity(entity({ range: 4, shape: 'cone' }) as never)).toEqual([])
  })
  it('a bad directions list is an error', () => {
    expect(validateEntity(entity({ directions: ['sideways'] }) as never).some((i) => i.severity === 'error')).toBe(true)
  })
})

describe('containment', () => {
  it('counts the edge, and tile centres of the old cone', () => {
    const polys = sightPolygons(normalizeSight({ range: 3, shape: 'cone' }), 160, 96, 'down')
    // guard on tile (5, 2): eye (176, 80). Tile centres: forward i, side up to i - 1 in, side i out.
    const centre = (col: number, row: number) => [col * 32 + 16, row * 32 + 16] as const
    for (let i = 1; i <= 3; i++) {
      for (let side = 0; side <= i; side++) {
        const [x, y] = centre(5 + side, 2 + i)
        expect(sightCovers(polys, x, y), `forward ${i} side ${side}`).toBe(side <= i - 1)
      }
    }
    expect(pointInConvex([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], 10, 10)).toBe(true)
    expect(pointInConvex([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], 10.5, 5)).toBe(false)
  })
})
