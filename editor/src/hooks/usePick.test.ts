import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setPaintSchedule } from '@/lib/afterPaint'
import { usePick } from './usePick'

describe('usePick', () => {
  let queue: (() => void)[] = []
  const paint = () => act(() => queue.splice(0).forEach((work) => work()))
  beforeEach(() => {
    queue = []
    setPaintSchedule((work) => {
      queue.push(work)
      return () => void (queue = queue.filter((w) => w !== work))
    })
  })
  afterEach(() => setPaintSchedule((work) => (work(), () => {})))

  it('shows the pick before its work runs, then follows what is really picked', () => {
    const work = vi.fn()
    const hook = renderHook(({ current }) => usePick(current), { initialProps: { current: 'a' } })
    act(() => hook.result.current.pick('b', work))
    expect(hook.result.current.shown).toBe('b')
    expect(work).not.toHaveBeenCalled()
    paint()
    expect(work).toHaveBeenCalledTimes(1)
    hook.rerender({ current: 'c' })
    expect(hook.result.current.shown).toBe('c')
  })

  it('goes back when the work changed nothing', async () => {
    const hook = renderHook(() => usePick('a'))
    act(() => hook.result.current.pick('b', () => Promise.resolve()))
    paint()
    await act(async () => {})
    expect(hook.result.current.shown).toBe('b')
    paint()
    expect(hook.result.current.shown).toBe('a')
  })

  it('runs only the last of two quick picks', () => {
    const first = vi.fn()
    const second = vi.fn()
    const hook = renderHook(() => usePick('a'))
    act(() => hook.result.current.pick('b', first))
    act(() => hook.result.current.pick('c', second))
    expect(hook.result.current.shown).toBe('c')
    paint()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})
