import { describe, expect, it } from 'vitest'
import { settleScroll } from './keepScroll'

describe('settleScroll', () => {
  it('puts a panel back that shrinking contents pulled up, with room to stay there', () => {
    expect(settleScroll({ top: 500, content: 1460 }, { top: 310, content: 1270 }, 960)).toEqual({ top: 500, end: 1460 })
  })

  it('leaves it alone while the contents still reach', () => {
    expect(settleScroll({ top: 100, content: 2000 }, { top: 100, content: 1500 }, 500)).toEqual({ top: 100, end: 0 })
    expect(settleScroll({ top: 100, content: 1000 }, { top: 100, content: 1500 }, 500)).toEqual({ top: 100, end: 0 })
  })

  it('follows the author, and gives the room back as they scroll up', () => {
    expect(settleScroll({ top: 500, content: 1270 }, { top: 400, content: 1270 }, 960)).toEqual({ top: 400, end: 1360 })
    expect(settleScroll({ top: 400, content: 1270 }, { top: 300, content: 1270 }, 960)).toEqual({ top: 300, end: 0 })
  })

  it('never leaves the panel mostly empty', () => {
    // was far down, now one panel tall: up until 40% of the panel is filled
    expect(settleScroll({ top: 1500, content: 2500 }, { top: 0, content: 1000 }, 1000)).toEqual({ top: 600, end: 1600 })
    expect(settleScroll({ top: 1500, content: 2500 }, { top: 200, content: 1200 }, 1000)).toEqual({ top: 800, end: 1800 })
  })
})
