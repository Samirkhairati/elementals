import { describe, expect, it } from 'vitest'
import { boundsEdges } from './KonvaBoundsHandles'

describe('boundsEdges', () => {
  it('is zero for the bounds as they are', () => {
    expect(boundsEdges(20, 12, { limitX: 0, limitY: 0, limitW: 20, limitH: 12 })).toEqual({ left: -0, top: -0, right: 0, bottom: 0 })
  })

  it('grows a side dragged outwards and crops one dragged inwards, in tiles', () => {
    expect(boundsEdges(20, 12, { limitX: -13, limitY: 0, limitW: 33, limitH: 12 })).toEqual({ left: 13, top: -0, right: 0, bottom: 0 })
    expect(boundsEdges(20, 12, { limitX: 2, limitY: 1, limitW: 15, limitH: 13 })).toEqual({ left: -2, top: -1, right: -3, bottom: 2 })
  })
})
