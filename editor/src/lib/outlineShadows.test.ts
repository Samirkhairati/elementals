import { describe, expect, it } from 'vitest'
import type { EntityNode, SceneNode } from '../../../shared/sceneTree'
import { DEFAULT_SHADOW_BODY, pictureShadow } from '../../../shared/engine/shadowBody'
import { outlinePictures, shadowTransform } from './outlineShadows'
import { sceneIndex } from './sceneIndex'

const picture = (id: string, extra: object = {}): SceneNode => ({ id, type: 'picture', name: id, graphicId: `${id}.png`, x: 100, y: 205, children: [], ...extra }) as SceneNode
const entity = (id: string, children: SceneNode[], components: EntityNode['components'] = {}): EntityNode => ({ id, type: 'entity', name: id, x: 100, y: 200, components: { Transform: { x: 100, y: 200 }, ...components }, children })
const PROPS = { ...DEFAULT_SHADOW_BODY, shape: 'outline' as const, offsetY: -4 }

describe('the outlines the editor draws shadows of', () => {
  it('are the shown pictures that travel with the node, not those of a node of its own inside it', () => {
    const tree = entity('tree', [picture('trunk'), picture('hidden', { visible: false }), { id: 'g', type: 'group', name: 'g', children: [picture('crown')] } as SceneNode, entity('nest', [picture('egg')])])
    const index = sceneIndex([tree])
    const list = outlinePictures(index, tree as never, PROPS)
    expect(list.map((o) => (o.picture as { id?: string }).id)).toEqual(['trunk', 'crown'])
    expect(list[0]).toMatchObject({ entityId: 'tree', x: 100, y: 200, footOffset: -4, casts: true })
  })

  it('lie down where the game draws them', () => {
    const sun = { x: 0.8, y: 0.45 }
    const [a, b, c, d, e, f] = shadowTransform(200, sun)
    const lay = (x: number, y: number) => ({ x: a * x + c * y + e, y: b * x + d * y + f })
    const corners = pictureShadow({ left: 80, right: 120, top: 100, foot: 200 }, sun)
    const expected = [lay(80, 200), lay(120, 200), lay(120, 100), lay(80, 100)]
    corners.forEach((p, i) => {
      expect(p.x).toBeCloseTo(expected[i].x)
      expect(p.y).toBeCloseTo(expected[i].y)
    })
  })
})
