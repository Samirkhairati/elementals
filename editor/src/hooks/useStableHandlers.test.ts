import { renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { useStableHandlers } from './useStableHandlers'

it('hands out the same functions, which run the latest code', () => {
  const hook = renderHook(({ n }) => useStableHandlers({ add: (x: number) => x + n }), { initialProps: { n: 1 } })
  const first = hook.result.current
  expect(first.add(1)).toBe(2)
  hook.rerender({ n: 10 })
  expect(hook.result.current).toBe(first)
  expect(first.add(1)).toBe(11)
})
