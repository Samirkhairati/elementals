import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STILL_MS, clearStill, drawStill, stillCount } from './stillDrawing'

const matrix = (a = 1, e = 0, b = 0) => ({ a, b, c: 0, d: a, e, f: 0 })
function context(width = 200, height = 100) {
  let m = matrix()
  const calls: unknown[][] = []
  const ctx = {
    canvas: { width, height },
    globalAlpha: 1,
    imageSmoothingEnabled: false,
    getTransform: () => m,
    setTransform: (...v: number[]) => void calls.push(['setTransform', ...v]),
    drawImage: (...v: unknown[]) => void calls.push(['drawImage', ...v]),
    save: () => {},
    restore: () => {},
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, raw: ctx, calls, at: (next: ReturnType<typeof matrix>) => void (m = next) }
}
const box = { x: 10, y: 5, w: 50, h: 20 }
const wide = { x: -1000, y: -1000, w: 2000, h: 2000 }

describe('drawStill', () => {
  let offscreen: ReturnType<typeof context>
  beforeEach(() => {
    offscreen = context()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => offscreen.ctx) as never)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    clearStill()
  })

  it('draws the first time, keeps a picture the second time and only shows that after', () => {
    const { ctx, calls } = context()
    const draw = vi.fn()
    const layer = {}
    drawStill(ctx, 'a', [layer], box, box, draw)
    expect(draw).toHaveBeenLastCalledWith(ctx, box)
    expect(stillCount()).toBe(0)
    drawStill(ctx, 'a', [layer], box, box, draw)
    expect(draw).toHaveBeenLastCalledWith(offscreen.ctx, box)
    // just the box, as there is no more of it
    const picture = calls.find((c) => c[0] === 'drawImage')![1] as HTMLCanvasElement
    expect([picture.width, picture.height]).toEqual([50, 20])
    drawStill(ctx, 'a', [layer], box, box, draw)
    expect(draw).toHaveBeenCalledTimes(2)
    expect(stillCount()).toBe(1)
  })

  it('draws again when what it is drawn from or the view changes', () => {
    const { ctx, at } = context()
    const draw = vi.fn()
    for (let i = 0; i < 3; i++) drawStill(ctx, 'a', [1], box, box, draw)
    drawStill(ctx, 'a', [2], box, box, draw)
    expect(draw).toHaveBeenCalledTimes(3)
    expect(stillCount()).toBe(0)
    // a zoom: another size each time, nothing is kept
    for (let i = 1; i < 5; i++) {
      at(matrix(1 + i / 10))
      drawStill(ctx, 'a', [2], box, box, draw)
    }
    expect(draw).toHaveBeenCalledTimes(7)
    expect(stillCount()).toBe(0)
  })

  it('slides the picture along while the map is panned, until the view leaves it', () => {
    const { ctx, calls, at } = context()
    const draw = vi.fn()
    /** The view `px` further right: the map lies that much further left. */
    const pan = (px: number) => {
      at(matrix(1, -px))
      calls.length = 0
      drawStill(ctx, 'a', [1], { ...box, x: box.x + px }, wide, draw)
      return calls.find((c) => c[0] === 'drawImage')
    }
    pan(0)
    const first = pan(0)!
    // drawn with room on every side
    expect(draw).toHaveBeenLastCalledWith(offscreen.ctx, { x: 10 - 192, y: 5 - 192, w: 50 + 384, h: 20 + 384 })
    expect(first.slice(2)).toEqual([-182, -187])
    expect(pan(30)!.slice(2)).toEqual([-212, -187])
    expect(pan(192)!.slice(2)).toEqual([-374, -187])
    expect(draw).toHaveBeenCalledTimes(2)
    pan(193)
    expect(draw).toHaveBeenCalledTimes(3)
    expect(stillCount()).toBe(1)
    // by a part of a pixel the tiles fall on other pixels: drawn anew
    pan(193.5)
    expect(draw).toHaveBeenLastCalledWith(ctx, expect.anything())
  })

  it('keeps nothing of a see-through or turned drawing', () => {
    const { ctx, raw, at } = context()
    const draw = vi.fn()
    raw.globalAlpha = 0.5
    for (let i = 0; i < 3; i++) drawStill(ctx, 'a', [], box, box, draw)
    raw.globalAlpha = 1
    at(matrix(1, 0, 0.5))
    for (let i = 0; i < 3; i++) drawStill(ctx, 'a', [], box, box, draw)
    expect(draw).toHaveBeenCalledTimes(6)
    expect(stillCount()).toBe(0)
  })

  it('draws what finds no room, rather than throw out pictures in use', () => {
    const { ctx } = context(6000, 3000)
    const whole = { x: 0, y: 0, w: 6000, h: 3000 }
    for (const id of ['a', 'b', 'c']) for (let i = 0; i < 2; i++) drawStill(ctx, id, [], whole, whole, () => {})
    expect(stillCount()).toBe(2)
    const draw = vi.fn()
    drawStill(ctx, 'c', [], whole, whole, draw)
    expect(draw).toHaveBeenCalledWith(ctx, whole)
  })

  it('gives pictures back that are not drawn any more', () => {
    vi.useFakeTimers()
    const { ctx } = context()
    for (let i = 0; i < 2; i++) drawStill(ctx, 'old', [], box, box, () => {})
    expect(stillCount()).toBe(1)
    vi.advanceTimersByTime(STILL_MS * 2 + 1)
    expect(stillCount()).toBe(0)
    vi.useRealTimers()
  })
})
