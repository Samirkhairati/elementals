import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { setRememberedOpen, useRememberedPaths } from './openState'

describe('useRememberedPaths', () => {
  it('draws again for a folder of its own tree only', () => {
    let draws = 0
    const hook = renderHook(() => {
      draws++
      return useRememberedPaths('tree.a')
    })
    const before = draws
    act(() => setRememberedOpen('tree.b.folder', true))
    act(() => setRememberedOpen('tree.ab.folder', true))
    expect(draws).toBe(before)
    act(() => setRememberedOpen('tree.a.folder', true))
    expect(draws).toBe(before + 1)
    expect(hook.result.current.isOpen('folder')).toBe(true)
  })
})
