import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useThumbnail } from './thumbnail'

const big = (name: string) => `data:image/png;base64,${name}${'A'.repeat(60 * 1024)}`

/** A browser that can copy pictures: `width` x `height` is the size of every picture. */
function canCopy(width: number, height: number) {
  const sizes: number[][] = []
  vi.stubGlobal('fetch', vi.fn(async () => ({ blob: async () => ({}) })))
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close: () => {} })))
  vi.stubGlobal('OffscreenCanvas', class {
    constructor(w: number, h: number) { sizes.push([w, h]) }
    getContext() { return { drawImage: () => {} } }
    async convertToBlob() { return {} }
  })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:small', revokeObjectURL: () => {} }))
  return sizes
}

describe('useThumbnail', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('draws the picture itself where copies cannot be made, and a small picture always', () => {
    const url = big('plain')
    expect(renderHook(() => useThumbnail(url, 26)).result.current).toBe(url)
    canCopy(1000, 500)
    expect(renderHook(() => useThumbnail('data:image/png;base64,AAAA', 26)).result.current).toBe('data:image/png;base64,AAAA')
    expect(renderHook(() => useThumbnail(undefined, 26)).result.current).toBeUndefined()
  })

  it('makes one small copy of a big picture for every row that shows it', async () => {
    const sizes = canCopy(1000, 500)
    const url = big('copied')
    const a = renderHook(() => useThumbnail(url, 26))
    const b = renderHook(() => useThumbnail(url, 26))
    expect(a.result.current).toBeUndefined()
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))))
    expect(a.result.current).toBe('blob:small')
    expect(b.result.current).toBe('blob:small')
    expect(sizes).toEqual([[52, 26]])
  })

  it('keeps a picture that already fits', async () => {
    canCopy(20, 20)
    const url = big('fits')
    const a = renderHook(() => useThumbnail(url, 26))
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))))
    expect(a.result.current).toBe(url)
  })
})
