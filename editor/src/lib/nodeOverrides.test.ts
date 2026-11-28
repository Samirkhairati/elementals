import { describe, expect, it } from 'vitest'
import { joinSummary, overriddenSummary, propOverrides } from './nodeOverrides'

describe('propOverrides', () => {
  const paths = ['x', 'components.Movement.speed', 'components.Movement.route.0', 'components.Sight.range', 'props.trainer']

  it('narrows the overridden paths to one group, by the first key after the prefix', () => {
    const movement = propOverrides(paths, 'components.Movement.', () => {})!
    expect(movement.keys).toEqual(['speed', 'route'])
    expect(movement.has('speed')).toBe(true)
    expect(movement.has('controller')).toBe(false)
    expect(movement.count).toBe(2)
    expect(propOverrides(paths, 'components.Event.', () => {})).toBeUndefined()
    expect(propOverrides(paths, '', () => {})!.keys).toEqual(['x', 'components', 'props'])
  })

  it('reverts the full paths of the keys asked for, or of the whole group', () => {
    const seen: string[][] = []
    const movement = propOverrides(paths, 'components.Movement.', (p) => seen.push(p))!
    movement.revert(['route'])
    movement.revert()
    expect(seen).toEqual([['components.Movement.route.0'], ['components.Movement.speed', 'components.Movement.route.0']])
  })

  it('summarises for a card header', () => {
    expect(overriddenSummary(propOverrides(paths, 'components.Movement.', () => {}))).toBe('2 overridden')
    expect(overriddenSummary(undefined)).toBe('')
    expect(joinSummary('wander', '', undefined, false, '2 overridden')).toBe('wander · 2 overridden')
  })
})
