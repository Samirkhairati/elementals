import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { DEFAULT_CANVAS_VIEW, getCanvasView, hiddenNodeTypes, resetCanvasView, setCanvasView, toggleCanvasView, useCanvasView } from './canvasView'

// This jsdom build has no usable localStorage: use an in-memory one.
const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  })
})
afterEach(() => {
  resetCanvasView()
  vi.unstubAllGlobals()
})

describe('canvas view settings', () => {
  it('defaults to everything visible, and not clipped to the map', () => {
    expect(getCanvasView()).toEqual(DEFAULT_CANVAS_VIEW)
    const { clip, ...shown } = DEFAULT_CANVAS_VIEW
    expect(clip).toBe(false)
    expect(Object.values(shown).every(Boolean)).toBe(true)
  })

  it('locks pictures to their layer by default, and remembers the choice', () => {
    expect(getCanvasView().lockImages).toBe(true)
    act(() => toggleCanvasView('lockImages'))
    expect(JSON.parse(store.get('elementals.canvasView')!).lockImages).toBe(false)
  })

  it('toggles one flag and notifies subscribers', () => {
    const { result } = renderHook(() => useCanvasView())
    expect(result.current.labels).toBe(true)
    act(() => toggleCanvasView('labels'))
    expect(result.current.labels).toBe(false)
    expect(result.current.sprites).toBe(true)
    act(() => toggleCanvasView('labels'))
    expect(result.current.labels).toBe(true)
  })

  it('says which node types are not shown', () => {
    expect(hiddenNodeTypes(DEFAULT_CANVAS_VIEW).size).toBe(0)
    const view = { ...DEFAULT_CANVAS_VIEW, tiles: false, areas: false }
    expect([...hiddenNodeTypes(view)]).toEqual(['tile', 'area'])
    expect(hiddenNodeTypes({ ...view })).toBe(hiddenNodeTypes(view))
  })

  it('persists to localStorage and survives it being unavailable', () => {
    setCanvasView({ labels: false })
    expect(JSON.parse(store.get('elementals.canvasView')!).labels).toBe(false)
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(() => setCanvasView({ badges: false })).not.toThrow()
    expect(getCanvasView().badges).toBe(false)
  })

  it('does not notify when nothing changes', () => {
    let renders = 0
    renderHook(() => {
      renders++
      return useCanvasView()
    })
    const before = renders
    act(() => setCanvasView({ sprites: true }))
    expect(renders).toBe(before)
  })
})
