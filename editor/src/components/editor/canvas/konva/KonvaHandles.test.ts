import { describe, expect, it } from 'vitest'
import { covers } from './KonvaHandles'

describe('a handle near the anchor', () => {
  // the point of a new Sound is 16 px above its node's anchor
  const point = { x: 176, y: 176 }
  const anchor = { x: 176, y: 192 }

  it('gives way to it zoomed out, so dragging the node does not move the handle instead', () => {
    expect(covers(point, anchor, 0.46)).toBe(true)
  })

  it('is there at 1:1 and closer, and when it was moved away', () => {
    expect(covers(point, anchor, 1)).toBe(false)
    expect(covers({ x: 240, y: 176 }, anchor, 0.46)).toBe(false)
  })
})
