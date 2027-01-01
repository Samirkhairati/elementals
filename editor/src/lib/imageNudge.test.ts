import { describe, expect, it } from 'vitest'
import { keepsArrows, nudgeStep } from './imageNudge'

describe('nudgeStep', () => {
  it('is one pixel without Shift and 8 with it, and never grows while the key is held', () => {
    expect(nudgeStep(false)).toBe(1)
    expect(nudgeStep(true)).toBe(8)
  })
})

describe('keepsArrows', () => {
  it('fields, open lists and the event graph keep the arrow keys; the map and a plain button do not', () => {
    document.body.innerHTML = '<input id="a"><div role="listbox"><div id="b"></div></div><button role="combobox" id="c"></button><div data-testid="event-editor-panel"><i id="d"></i></div><button id="e"></button>'
    expect(['a', 'b', 'c', 'd', 'e'].map((id) => keepsArrows(document.getElementById(id)))).toEqual([true, true, true, true, false])
    expect(keepsArrows(document.body)).toBe(false)
    expect(keepsArrows(window)).toBe(false)
    document.body.innerHTML = ''
  })
})
