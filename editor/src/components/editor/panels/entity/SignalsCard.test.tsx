import { describe, expect, it } from 'vitest'
import type { EntityData } from '@/types/editor'
import { SIGNAL_FROM_SELF, nodeHearsSignal, signalNodesOf } from '../../../../../../shared/engine/signals'
import { connectState, signalGroups } from './SignalsCard'

const entity = (id: string, components: Record<string, unknown>): EntityData => ({ id, name: id.toUpperCase(), x: 0, y: 0, components }) as unknown as EntityData
const twoAreas = { Area: { width: 64, height: 32, areas: [{ id: 'a1', name: 'Front', cells: [[0, 0]], shapes: [] }, { id: 'a2', name: 'Back', cells: [[0, -1]], shapes: [] }] } }

describe('signalGroups', () => {
  it('lists each Area of a Node with several on its own', () => {
    const groups = signalGroups(entity('door', twoAreas))
    expect(groups.map((g) => [g.title, g.via?.id, g.names])).toEqual([
      ['Front', 'a1', ['body_entered', 'body_exited', 'area_entered', 'area_exited']],
      ['Back', 'a2', ['body_entered', 'body_exited', 'area_entered', 'area_exited']],
    ])
  })

  it('shows one Area its own pair', () => {
    const [group] = signalGroups(entity('door', twoAreas), { id: 'a2', name: 'Back' })
    expect(group.via?.id).toBe('a2')
    expect(group.names).toEqual(['body_entered', 'body_exited', 'area_entered', 'area_exited'])
  })

  it('treats a single plain Area as the Node itself', () => {
    const plain = entity('sign', { Area: { width: 32, height: 32 } })
    expect(signalGroups(plain)).toEqual([{ key: 'node', names: ['body_entered', 'body_exited', 'area_entered', 'area_exited'] }])
    expect(signalGroups(plain, { id: 'x', name: 'Area' })[0].via).toBeUndefined()
  })
})

describe('connectState', () => {
  const fromOf = (s: ReturnType<typeof connectState>) => signalNodesOf(s)[0]?.params.from

  it('adds a state that starts from an On Signal node listening to one Area, which the game hears by the Area id', () => {
    const door = entity('door', twoAreas)
    const s = connectState(door, door, 'body_entered', { id: 'a1', name: 'Front' })
    const [node] = signalNodesOf(s)
    expect(node).toMatchObject({ type: 'onSignal', params: { signal: 'body_entered', from: 'a1', blocks: true } })
    expect(s.name).toBe('On body_entered (Front)')
    expect(nodeHearsSignal(node, 'body_entered', 'door', 'door', 'a1')).toBe(true)
    expect(nodeHearsSignal(node, 'body_entered', 'door', 'door', 'a2')).toBe(false)
  })

  it('listens to the whole sender without an Area', () => {
    const door = entity('door', twoAreas)
    expect(fromOf(connectState(door, door, 'body_entered'))).toBe(SIGNAL_FROM_SELF)
    expect(fromOf(connectState(entity('npc', {}), door, 'body_entered'))).toBe('door')
  })
})
