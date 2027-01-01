import { describe, expect, it } from 'vitest'
import type { SceneNode } from '../../../shared/sceneTree'
import { describeStep } from './historyLabel'
import { continues, createHistory, mapSteps, pushSnapshot, undoHistory, withSnapshot, type HistorySnapshot } from './history'
import { makeMap } from '@/test/helpers'

const tile = (id: string, data: object = {}) => ({ id, type: 'tile', name: id, data }) as unknown as SceneNode
const group = (id: string, x: number, children: SceneNode[] = []) => ({ id, type: 'group', name: id, x, y: 0, children }) as unknown as SceneNode
const entity = (id: string, x: number, components: object = {}) => ({ id, type: 'entity', name: id, x, y: 0, components, children: [] }) as unknown as SceneNode
const cell = { tilesetId: 't', x: 0, y: 0 }
const step = (a: SceneNode[], b: SceneNode[]) => describeStep({ nodes: a }, { nodes: b })

describe('describeStep', () => {
  it('says what was painted, moved, added, deleted, renamed', () => {
    expect(step([tile('Ground')], [tile('Ground', { 1: cell })])).toBe('Paint Ground')
    expect(step([tile('Ground', { 1: cell })], [tile('Ground')])).toBe('Erase on Ground')
    expect(step([group('Pine', 0)], [group('Pine', 9)])).toBe('Move Pine')
    expect(step([tile('A')], [tile('A'), tile('B')])).toBe('Add B')
    expect(step([tile('A'), group('G', 0, [tile('B'), tile('C')])], [tile('A')])).toBe('Delete G')
    expect(step([tile('A')], [{ ...tile('A'), name: 'Floor' } as SceneNode])).toBe('Rename A to Floor')
  })
  it('names the Node, not what moved along with it', () => {
    expect(step([group('Camp', 0, [entity('Fire', 1), entity('Tent', 2)])], [group('Camp', 5, [entity('Fire', 6), entity('Tent', 7)])])).toBe('Move Camp')
  })
  it('names a component, a field, the order and the size', () => {
    expect(step([entity('Bob', 0)], [entity('Bob', 0, { Movement: {} })])).toBe('Add Movement to Bob')
    expect(step([{ ...tile('A'), z: 1 } as SceneNode], [{ ...tile('A'), z: 2 } as SceneNode])).toBe('Change z-index of A')
    expect(step([tile('A'), tile('B')], [tile('B'), tile('A')])).toBe('Reorder nodes')
    expect(describeStep({ nodes: [], size: { width: 1, height: 1 } }, { nodes: [], size: { width: 20, height: 15 } })).toBe('Resize to 20 × 15 tiles')
  })
})

describe('the steps of a map', () => {
  const snap = (n: number): HistorySnapshot => ({ nodes: [tile('L', { [n]: cell })], doc: { settings: n > 1 ? { playerZ: n } : undefined, vars: undefined, group: undefined } })
  it('are listed with what is undone, and go on when the map is opened again as it was', () => {
    let h = pushSnapshot(pushSnapshot(createHistory(snap(0)), snap(1)), snap(2))
    h = undoHistory(h).state
    expect(mapSteps(h).map((s) => [s.label(), s.undone])).toEqual([['Paint L', false], ['Paint L', true]])
    expect(continues(h, snap(1))).toBe(true)
    expect(continues(h, snap(2))).toBe(false)
  })
  it('bring the map settings back with the tree', () => {
    const map = makeMap({ settings: { playerZ: 7 } })
    expect(withSnapshot(map, snap(2)).settings).toEqual({ playerZ: 2 })
    expect(withSnapshot(map, snap(1))).not.toHaveProperty('settings')
  })
})
