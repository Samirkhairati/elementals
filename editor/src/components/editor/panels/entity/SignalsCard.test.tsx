import { afterEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { resetScriptProjectForTests } from '@/scripts/scriptProject'
import type { ScriptMeta } from '../../../../../../shared/script/types'
import type { EntityData } from '@/types/editor'
import { SIGNAL_FROM_SELF, nodeHearsSignal, signalNodesOf } from '../../../../../../shared/engine/signals'
import { SignalsCard, connectState, signalGroups } from './SignalsCard'

const entity = (id: string, components: Record<string, unknown>): EntityData => ({ id, name: id.toUpperCase(), x: 0, y: 0, components }) as unknown as EntityData
const AREA_NAMES = ['body_entered', 'body_exited', 'area_entered', 'area_exited', 'interacted']
const twoAreas = { Area: { width: 64, height: 32, areas: [{ id: 'a1', name: 'Front', cells: [[0, 0]], shapes: [] }, { id: 'a2', name: 'Back', cells: [[0, -1]], shapes: [] }] } }

describe('signalGroups', () => {
  it('lists each Area of a Node with several on its own', () => {
    const groups = signalGroups(entity('door', twoAreas))
    expect(groups.map((g) => [g.title, g.via?.id, g.names])).toEqual([
      ['Front', 'a1', AREA_NAMES],
      ['Back', 'a2', AREA_NAMES],
      ['This node', undefined, ['near_entered', 'near_exited']],
    ])
  })

  it('shows one Area its own pair', () => {
    const [group] = signalGroups(entity('door', twoAreas), { id: 'a2', name: 'Back' })
    expect(group.via?.id).toBe('a2')
    expect(group.names).toEqual(AREA_NAMES)
  })

  it('treats a single plain Area as the Node itself', () => {
    const plain = entity('sign', { Area: { width: 32, height: 32 } })
    expect(signalGroups(plain)).toEqual([{ key: 'node', names: [...AREA_NAMES, 'near_entered', 'near_exited'] }])
    expect(signalGroups(plain, { id: 'x', name: 'Area' })[0].via).toBeUndefined()
  })
})

describe('the built-in signals of a Node with several components', () => {
  it('lists the Areas\' own signals per Area, then near, sight, bump and animation signals under the Node', () => {
    const door = entity('door', { ...twoAreas, Sight: { range: 3 }, Collider: { isSolid: true }, Sprite: { asset: 'objects/door' } })
    const groups = signalGroups(door)
    expect(groups.map((g) => g.title)).toEqual(['Front', 'Back', 'This node'])
    expect(groups[2].names).toEqual(['near_entered', 'near_exited', 'spotted', 'lost', 'bumped', 'animation_finished'])
  })

  it('lists them in one flat list for a Node with a single plain Area', () => {
    const [group] = signalGroups(entity('npc', { Area: { width: 32, height: 32 }, Collider: {}, Sprite: {} }))
    expect(group.names).toEqual([...AREA_NAMES, 'near_entered', 'near_exited', 'bumped', 'animation_finished'])
  })

  it('an Area node alone shows only its own signals', () => {
    const [group] = signalGroups(entity('door', { ...twoAreas, Collider: {}, Sprite: {} }), { id: 'a1', name: 'Front' })
    expect(group.names).toEqual(AREA_NAMES)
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

describe('signals a script declares', () => {
  afterEach(() => resetScriptProjectForTests())
  const lift = entity('lift', { Script: { script: 'demo/lift', props: {} } })

  it('come after the built-in and Emit Signal names', () => {
    expect(signalGroups(lift, undefined, ['arrived'])).toEqual([{ key: 'node', names: ['arrived'] }])
    expect(signalGroups(entity('x', { Area: { width: 32, height: 32 }, Script: {} }), undefined, ['arrived'])[0].names.at(-1)).toBe('arrived')
  })

  it('the card lists them with their data and connects them like any other', () => {
    const meta = { script: true, props: [], signals: ['arrived'], signalData: [{ name: 'arrived', data: [{ name: 'floor', kind: 'number' }] }], methods: [], commands: [], conditions: [], events: [], resources: [], processAlways: false } as ScriptMeta
    resetScriptProjectForTests({ scripts: [{ id: 'demo/lift', source: '' }], info: { 'demo/lift': { meta, error: null } } })
    render(<SignalsCard entity={lift} entities={[lift]} updateComponentProps={() => {}} />)
    expect(screen.getByTestId('signals-card')).toHaveTextContent('1 sent')
    fireEvent.click(within(screen.getByTestId('signals-card')).getAllByRole('button')[0])
    expect(screen.getByTestId('signal-arrived')).toHaveTextContent('arrived(floor: number)')
    expect(screen.getByRole('button', { name: 'Connect arrived' })).toBeInTheDocument()
  })
})
