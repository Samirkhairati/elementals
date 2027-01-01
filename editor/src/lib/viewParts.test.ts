import { describe, expect, it } from 'vitest'
import type { SceneNode } from '../../../shared/sceneTree'
import { viewPartsOf } from './viewParts'

const nodes = (...list: object[]) => list as unknown as SceneNode[]

describe('viewPartsOf', () => {
  it('has nothing without a map, and always the light and the edge of one', () => {
    expect([...viewPartsOf(undefined)]).toEqual([])
    expect([...viewPartsOf([])]).toEqual(['light', 'clip'])
  })

  it('finds nodes inside others, and the components of entities', () => {
    const parts = viewPartsOf(nodes({ id: 'e', type: 'entity', name: 'Npc', x: 16, y: 32, components: { Event: { states: [] } }, children: [{ id: 'a', type: 'area', name: 'Area', props: {}, children: [] }] }))
    expect(parts).toEqual(new Set(['light', 'clip', 'anchors', 'labels', 'badges', 'areas']))
  })

  it('counts the shaders of a profile and of a mask', () => {
    const look = (set: object) => viewPartsOf(nodes({ id: 'l', type: 'look', name: 'Look', look: set }))
    expect(look({ default: { adjust: { exposure: 1 } } }).has('shaders')).toBe(false)
    expect(look({ profiles: { night: { shaders: [{ id: 's', shader: 'wave' }] } } }).has('shaders')).toBe(true)
    expect(look({ default: { masks: [{ id: 'm', shaders: [{ id: 's', shader: 'wave' }] }] } }).has('shaders')).toBe(true)
  })

  it('is worked out once for a tree', () => {
    const tree = nodes({ id: 't', type: 'tile', name: 'Ground', data: {} })
    expect(viewPartsOf(tree)).toBe(viewPartsOf(tree))
  })
})
