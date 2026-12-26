import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nudgePicked, pickHandle, pickedHandle, useNudge } from './nudgeTarget'

afterEach(() => act(() => pickHandle(null)))

describe('the arrow keys and the handle clicked last', () => {
  it('moves the picked handle; without one the node is left to the canvas', () => {
    const move = vi.fn()
    renderHook(() => useNudge('shadow:a:move', move))
    expect(nudgePicked(1, 0)).toBe(false)
    act(() => pickHandle('shadow:a:move'))
    expect(nudgePicked(0, 32)).toBe(true)
    expect(move).toHaveBeenCalledWith(0, 32)
  })

  it('a handle that goes away is let go', () => {
    const { unmount } = renderHook(() => useNudge('light:a:move', vi.fn()))
    act(() => pickHandle('light:a:move'))
    act(() => unmount())
    expect(pickedHandle()).toBeNull()
    expect(nudgePicked(1, 0)).toBe(false)
  })

  it('a mask being edited takes the keys unless a handle is picked', () => {
    const mask = vi.fn()
    const lamp = vi.fn()
    renderHook(() => useNudge('mask', mask, true))
    renderHook(() => useNudge('light:a:move', lamp))
    nudgePicked(1, 0)
    act(() => pickHandle('light:a:move'))
    nudgePicked(2, 0)
    expect(mask.mock.calls).toEqual([[1, 0]])
    expect(lamp.mock.calls).toEqual([[2, 0]])
  })
})
