import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type Konva from 'konva'
import { holdLayer, usePanelShown, useStageShown } from './useStageShown'

function fakeLayer() {
  const proto = { batchDraw: vi.fn() }
  const layer = Object.assign(Object.create(proto) as object, { draw: vi.fn(), getStage: () => ({}) })
  return { layer: layer as unknown as Konva.Layer, drawSoon: proto.batchDraw, draw: layer.draw }
}

describe('a hidden stage', () => {
  it('draws once when it is shown again, however often it was asked to', () => {
    const { layer, drawSoon, draw } = fakeLayer()
    const release = holdLayer(layer)
    layer.batchDraw()
    layer.batchDraw()
    expect(drawSoon).not.toHaveBeenCalled()
    release()
    expect(draw).toHaveBeenCalledTimes(1)
    layer.batchDraw()
    expect(drawSoon).toHaveBeenCalledTimes(1)
  })

  it('does not draw when nothing changed meanwhile', () => {
    const { layer, draw } = fakeLayer()
    holdLayer(layer)()
    expect(draw).not.toHaveBeenCalled()
  })

  it('holds its layers only while hidden', () => {
    const { layer, drawSoon, draw } = fakeLayer()
    const ref = { current: { getLayers: () => [layer] } as unknown as Konva.Stage }
    const { rerender } = renderHook(({ shown }) => useStageShown(ref, shown, true), { initialProps: { shown: true } })
    layer.batchDraw()
    expect(drawSoon).toHaveBeenCalledTimes(1)
    rerender({ shown: false })
    layer.batchDraw()
    expect(drawSoon).toHaveBeenCalledTimes(1)
    rerender({ shown: true })
    expect(draw).toHaveBeenCalledTimes(1)
  })
})

describe('usePanelShown', () => {
  it('follows the panel', () => {
    let changed = () => {}
    const api = { isVisible: true, onDidVisibilityChange: (l: () => void) => ((changed = l), { dispose: () => {} }) }
    const { result } = renderHook(() => usePanelShown(api))
    expect(result.current).toBe(true)
    act(() => {
      api.isVisible = false
      changed()
    })
    expect(result.current).toBe(false)
  })
})
