import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { KeepScroll } from './KeepScroll'

// jsdom has no layout: the panel's heights are set by hand, and the resize observer is fired by hand.
let resized: Array<() => void> = []
beforeEach(() => {
  resized = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(fn: () => void) { resized.push(fn) }
    observe() {}
    disconnect() {}
  })
})
afterEach(() => vi.unstubAllGlobals())

const Panel = ({ page }: { page?: string }) => <div data-testid="panel"><KeepScroll page={page} /><p>cards</p></div>

/** Gives the panel a height and contents, clamping its scroll the way a browser does. */
function layout(panel: HTMLElement, view: number, content: number) {
  const pixel = panel.querySelector<HTMLElement>('[data-keep-scroll]')!
  let top = panel.scrollTop
  const height = () => Math.max(content, pixel.style.display === 'none' ? 0 : parseFloat(pixel.style.top) + 1)
  Object.defineProperty(panel, 'clientHeight', { configurable: true, value: view })
  Object.defineProperty(panel, 'scrollHeight', { configurable: true, get: height })
  Object.defineProperty(panel, 'scrollTop', { configurable: true, get: () => (top = Math.min(top, height() - view)), set: (v: number) => (top = Math.max(0, Math.min(v, height() - view))) })
}

describe('KeepScroll', () => {
  it('stays put when the contents get shorter, and starts another page at the top', () => {
    const { rerender } = render(<Panel page="select" />)
    const panel = screen.getByTestId('panel')
    layout(panel, 500, 1500)
    panel.scrollTop = 900
    resized.forEach((f) => f())
    layout(panel, 500, 1300) // the browser pulls it up to 800
    expect(panel.scrollTop).toBe(800)
    resized.forEach((f) => f())
    expect(panel.scrollTop).toBe(900)
    rerender(<Panel page="paint" />)
    expect(panel.scrollTop).toBe(0)
  })
})
