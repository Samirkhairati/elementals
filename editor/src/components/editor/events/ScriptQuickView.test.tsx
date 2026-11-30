import { describe, expect, it } from 'vitest'
import { methodLine, openScriptPage } from './ScriptQuickView'

const SOURCE = `import { defineScript } from 'elementals'

export default defineScript({
  methods: {
    goTo: { params: [], run(p) {} },
    async ring() {},
    reset() {},
  },
})`

describe('ScriptQuickView', () => {
  it('finds the line a method is declared on (plain, async, with params)', () => {
    expect(methodLine(SOURCE, 'goTo')).toBe(4)
    expect(methodLine(SOURCE, 'ring')).toBe(5)
    expect(methodLine(SOURCE, 'reset')).toBe(6)
    expect(methodLine(SOURCE, 'missing')).toBe(-1)
    expect(methodLine(SOURCE, '')).toBe(-1)
  })

  it('opens the Scripts page on the script', () => {
    openScriptPage('demo2/elevator')
    expect(window.location.hash).toBe('#/scripts?id=demo2%2Felevator')
  })
})
