import { describe, expect, it } from 'vitest'
import { gridLines, movedOrigin, originView } from './originView'

describe('originView', () => {
  it('shows one cell around a plain tile', () => {
    expect(originView(undefined, { x: 0, y: 0 }, 192, 192)).toEqual({ x: -32, y: -32, w: 96, h: 96, scale: 2 })
  })

  it('reaches the painted cell and a big tile wherever its origin puts it', () => {
    // a 1 x 2 cliff piece hanging one cell below the cell it is painted on
    expect(originView({ size: { w: 1, h: 2 } }, { x: 0, y: 32 }, 224, 1000)).toEqual({ x: -32, y: -32, w: 96, h: 128, scale: 2 })
    // 2 x 2 moved off the grid: whole cells still
    const v = originView({ size: { w: 2, h: 2 } }, { x: 40, y: -8 }, 100, 100)
    expect([v.x, v.y, v.w, v.h]).toEqual([-32, -96, 192, 160])
    expect(v.scale).toBeCloseTo(100 / 192)
  })

  it('has a grid line at every cell edge', () => {
    expect(gridLines({ x: -32, y: 0, w: 96, h: 32, scale: 1 })).toEqual({ xs: [-32, 0, 32, 64], ys: [0, 32] })
  })

  it('moves in whole pixels, or quarter cells', () => {
    expect(movedOrigin({ x: 0, y: 0 }, 2.4, -7.6)).toEqual({ x: 2, y: -8 })
    expect(movedOrigin({ x: 3, y: 0 }, 2, 29, true)).toEqual({ x: 8, y: 32 })
  })
})
