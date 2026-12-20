import { afterEach, describe, expect, it, vi } from 'vitest'
import { drawReach, drawTile, isAnimatedTileset, isPlainTile, setTilesetLooks, tileDrawing, tileProbability } from './tileDraw'
import { weightedPick } from './paintOps'
import { cleanAtlas } from '../../../shared/tileset'

function fakeCtx() {
  const calls: { op: string; args: number[] }[] = []
  const ctx = {
    drawImage: vi.fn((...args: unknown[]) => calls.push({ op: 'draw', args: args.slice(1) as number[] })),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn((...a: number[]) => calls.push({ op: 'translate', args: a })),
    scale: vi.fn((...a: number[]) => calls.push({ op: 'scale', args: a })),
    transform: vi.fn((...a: number[]) => calls.push({ op: 'transform', args: a })),
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls }
}
const img = {} as HTMLImageElement

afterEach(() => setTilesetLooks([]))

describe('drawTile', () => {
  it('draws a plain tile as one 32 px cell', () => {
    const { ctx, calls } = fakeCtx()
    drawTile(ctx, img, { tilesetId: 'a.png', x: 2, y: 1 }, 3, 4)
    expect(calls).toEqual([{ op: 'draw', args: [64, 32, 32, 32, 96, 128, 32, 32] }])
    expect(isPlainTile({ tilesetId: 'a.png', x: 2, y: 1 })).toBe(true)
  })

  it('scales 16 px art to the cell and draws a big tile up from the painted cell', () => {
    setTilesetLooks([{ fileName: 'b.png', atlas: cleanAtlas({ tileSize: { w: 16, h: 16 }, separation: { x: 1, y: 1 } }), tiles: { '0,0': { size: { w: 2, h: 2 } } } }])
    const { ctx, calls } = fakeCtx()
    drawTile(ctx, img, { tilesetId: 'b.png', x: 2, y: 0 }, 0, 0)
    drawTile(ctx, img, { tilesetId: 'b.png', x: 0, y: 0 }, 5, 5)
    expect(calls).toEqual([
      { op: 'draw', args: [34, 0, 16, 16, 0, 0, 32, 32] },
      { op: 'draw', args: [0, 0, 33, 33, 160, 128, 64, 64] },
    ])
    expect(isPlainTile({ tilesetId: 'b.png', x: 0, y: 0 })).toBe(false)
    expect(drawReach()).toBe(2)
  })

  it('flips and turns an alternative inside its box', () => {
    setTilesetLooks([{ fileName: 'c.png', tiles: { '1,1': { alternatives: [{ id: 1, flipH: true, transpose: true }] } } }])
    const { ctx, calls } = fakeCtx()
    drawTile(ctx, img, { tilesetId: 'c.png', x: 1, y: 1, alt: 1 }, 0, 0)
    expect(calls).toEqual([
      { op: 'translate', args: [16, 16] },
      { op: 'scale', args: [-1, 1] },
      { op: 'transform', args: [0, 1, 1, 0, 0, 0] },
      { op: 'draw', args: [32, 32, 32, 32, -16, -16, 32, 32] },
    ])
  })

  it('shows the frame of an animated tile, its z and its probability', () => {
    setTilesetLooks([{ fileName: 'w.png', tiles: { '0,3': { animation: { frames: 3, columns: 0, fps: 10, mode: 'loop' }, z: 2, probability: 0.5 } } }])
    expect(isAnimatedTileset('w.png')).toBe(true)
    expect(tileDrawing({ tilesetId: 'w.png', x: 0, y: 3 }, 0, 0, 250).src).toMatchObject({ x: 64, y: 96 })
    expect(tileDrawing({ tilesetId: 'w.png', x: 0, y: 3 }, 0, 0, 0).z).toBe(2)
    expect(tileProbability({ tilesetId: 'w.png', x: 0, y: 3 })).toBe(0.5)
    expect(tileProbability({ tilesetId: 'w.png', x: 1, y: 3 })).toBe(1)
  })
})

describe('weightedPick', () => {
  it('picks by probability, a 0 only when nothing else can be', () => {
    const a = { tilesetId: 't', x: 0, y: 0 }
    const b = { tilesetId: 't', x: 1, y: 0 }
    const weight = (t: { x: number }) => (t.x === 0 ? 3 : 1)
    expect(weightedPick([a, b], () => 0.7, weight)).toBe(a)
    expect(weightedPick([a, b], () => 0.8, weight)).toBe(b)
    expect(weightedPick([a, b], () => 0.99, () => 0)).toBe(b)
    expect(weightedPick([], () => 0.5)).toBeUndefined()
  })
})
