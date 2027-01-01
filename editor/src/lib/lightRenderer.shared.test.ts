import { describe, expect, it } from 'vitest'
import { pictureVertices } from '../../../shared/light/renderer'
import type { LightPicture } from '../../../shared/light/frame'

const picture = (texture: object, left: number): LightPicture =>
  ({ texture, uv: [0, 0.25, 0.5, 1], left, right: left + 10, top: 20, bottom: 40, foot: 38 }) as unknown as LightPicture

describe('the pictures the light draws', () => {
  it('draws neighbours with one texture together, in their order', () => {
    const [a, b] = [{}, {}]
    const { vertices, runs } = pictureVertices([picture(a, 0), picture(a, 100), picture(b, 200), picture(a, 300)], null)
    expect(runs).toEqual([
      { texture: a, from: 0, count: 12 },
      { texture: b, from: 12, count: 6 },
      { texture: a, from: 18, count: 6 },
    ])
    // what a bridge cuts is drawn by itself
    const cut = { out: [], in: null }
    const cutRuns = pictureVertices([picture(a, 0), { ...picture(a, 100), cut }, { ...picture(a, 200), cut }], null).runs
    expect(cutRuns).toEqual([{ texture: a, from: 0, count: 6 }, { texture: a, from: 6, count: 12, cut }])
    expect(vertices.length).toBe(4 * 6 * 8)
    // the first corner: place, uv, foot, middle, the way its width runs (across, when no lamp turns it)
    expect([...vertices.slice(0, 8)]).toEqual([0, 20, 0, 0.25, 38, 5, 1, 0])
    // the last corner of the last picture
    expect([...vertices.slice(-8, -2)]).toEqual([310, 40, 0.5, 1, 38, 305])
  })
})
