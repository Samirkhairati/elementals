import { describe, expect, it, vi } from 'vitest'
import { drawGridLines, linePixels } from './gridLines'

describe('linePixels', () => {
  it('puts every line of the grid on a whole screen pixel, whatever the zoom and pan', () => {
    const at = linePixels(0, 320, 32, 0, 0.7151, 101.37)
    expect(at).toHaveLength(11)
    expect(at.every(Number.isInteger)).toBe(true)
    expect(at[0]).toBe(101)
  })

  it('starts at the first line inside the area and follows an offset', () => {
    expect(linePixels(10, 70, 32, 0, 1, 0)).toEqual([32, 64])
    expect(linePixels(0, 40, 16, 5, 2, 0)).toEqual([10, 42, 74])
  })
})

describe('drawGridLines', () => {
  function canvas(scale: number, x: number, y: number) {
    const rects: number[][] = []
    const ctx = { getTransform: () => ({ a: scale, d: scale, e: x, f: y }), save: vi.fn(), restore: vi.fn(), setTransform: vi.fn(), beginPath: vi.fn(), fill: vi.fn(), rect: (...r: number[]) => rects.push(r) }
    return { ctx: ctx as unknown as CanvasRenderingContext2D, rects }
  }

  it('draws lines of the same whole thickness: one CSS pixel', () => {
    const { ctx, rects } = canvas(1.437, 20.2, 7.9)
    drawGridLines(ctx, { x0: 0, y0: 0, x1: 96, y1: 64, stepX: 32 }, { color: 'red', ratio: 2 })
    expect(rects).toHaveLength(4 + 3)
    expect(rects.flat().every(Number.isInteger)).toBe(true)
    expect(rects.slice(0, 4).map((r) => r[2])).toEqual([2, 2, 2, 2])
    expect(rects.slice(4).map((r) => r[3])).toEqual([2, 2, 2])
  })

  it('a pair of lines sits side by side without overlapping', () => {
    const a = canvas(1.3, 0.4, 0)
    const b = canvas(1.3, 0.4, 0)
    const grid = { x0: 0, y0: 0, x1: 32, y1: 32, stepX: 32 }
    drawGridLines(a.ctx, grid, { color: 'black', ratio: 1, before: true })
    drawGridLines(b.ctx, grid, { color: 'white', ratio: 1 })
    expect(a.rects[1][0] + a.rects[1][2]).toBe(b.rects[1][0])
  })
})
