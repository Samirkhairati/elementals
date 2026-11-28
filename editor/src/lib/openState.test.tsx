import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { getRememberedOpen, resetRememberedOpen, useRememberedOpen } from './openState'

describe('useRememberedOpen', () => {
  it('is closed by default and shared by every user of a key', () => {
    const a = renderHook(() => useRememberedOpen('t.a'))
    const b = renderHook(() => useRememberedOpen('t.a'))
    expect(a.result.current[0]).toBe(false)
    act(() => a.result.current[1](true))
    expect(b.result.current[0]).toBe(true)
    expect(localStorage.getItem('elementals.open.t.a')).toBe('1')
  })

  it('is remembered across mounts and reads storage after a reset', () => {
    localStorage.setItem('elementals.open.t.b', '1')
    resetRememberedOpen()
    expect(renderHook(() => useRememberedOpen('t.b')).result.current[0]).toBe(true)
    expect(getRememberedOpen('t.c', true)).toBe(true)
  })

  it('falls back to memory when storage throws', () => {
    const boom = () => {
      throw new Error('no storage')
    }
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom)
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom)
    const { result } = renderHook(() => useRememberedOpen('t.d'))
    expect(result.current[0]).toBe(false)
    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)
    get.mockRestore()
    set.mockRestore()
  })

  it('a null key is plain local state', () => {
    const { result } = renderHook(() => useRememberedOpen(null))
    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)
    expect(localStorage.length).toBe(0)
  })
})
