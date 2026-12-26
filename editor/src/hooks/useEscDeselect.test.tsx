import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
import { useEscDeselect } from './useEscDeselect'

afterEach(() => (document.body.innerHTML = ''))

function setup(busy = () => false) {
  const deselect = vi.fn()
  renderHook(() => useEscDeselect({ busy, deselect }))
  return deselect
}
const esc = (target: Element = document.body) => fireEvent.keyDown(target, { key: 'Escape' })

describe('useEscDeselect', () => {
  it('Esc deselects, other keys do not', () => {
    const deselect = setup()
    fireEvent.keyDown(document.body, { key: 'a' })
    expect(deselect).not.toHaveBeenCalled()
    esc()
    expect(deselect).toHaveBeenCalledTimes(1)
  })

  it('what is going on when the key goes down keeps it, also when it ends with that key', () => {
    let placing = true
    window.addEventListener('keydown', () => (placing = false), { once: true })
    const deselect = setup(() => placing)
    esc()
    expect(deselect).not.toHaveBeenCalled()
    esc()
    expect(deselect).toHaveBeenCalledTimes(1)
  })

  it('a field, an open menu and the event editor keep Esc', () => {
    const deselect = setup()
    document.body.innerHTML = '<input id="f"><div data-testid="event-editor-panel"><b id="g"></b></div>'
    esc(document.getElementById('f')!)
    fireEvent.pointerDown(document.getElementById('g')!)
    esc()
    fireEvent.pointerDown(document.body)
    document.body.insertAdjacentHTML('beforeend', '<div role="menu"></div>')
    esc()
    expect(deselect).not.toHaveBeenCalled()
  })
})
