import { describe, expect, it } from 'vitest'
import { act, render } from '@testing-library/react'
import { createValueStore, useValueStore } from './valueStore'

describe('createValueStore', () => {
  it('notifies only when the value changes', () => {
    const store = createValueStore<{ x: number } | null>(null, (a, b) => a?.x === b?.x)
    let calls = 0
    const off = store.subscribe(() => calls++)
    store.set({ x: 1 })
    store.set({ x: 1 })
    store.set({ x: 2 })
    expect(calls).toBe(2)
    expect(store.get()).toEqual({ x: 2 })
    off()
    store.set({ x: 3 })
    expect(calls).toBe(2)
  })

  it('useValueStore re-renders the reader only', () => {
    const store = createValueStore(0)
    let renders = 0
    function Reader() {
      renders++
      return <span>{useValueStore(store)}</span>
    }
    const { container } = render(<Reader />)
    act(() => store.set(5))
    expect(container.textContent).toBe('5')
    act(() => store.set(5))
    expect(renders).toBe(2)
  })
})
