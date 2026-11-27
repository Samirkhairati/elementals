import { describe, it, expect } from 'vitest'
import { COMPONENT_REGISTRY, PRESET_PREFABS, isFieldVisible, toEditorField } from './componentRegistry'
import { COMPONENT_SCHEMAS, COMPONENT_TYPES, PREFABS, validateEntity } from '../../../shared/engine/index'
import type { ComponentType } from '@/types/editor'

describe('COMPONENT_REGISTRY (adapter over shared schemas)', () => {
  it('has an entry for each of the six components, with the shared labels and defaults', () => {
    expect(Object.keys(COMPONENT_REGISTRY).sort()).toEqual([...COMPONENT_TYPES].sort())
    for (const type of COMPONENT_TYPES as readonly ComponentType[]) {
      const entry = COMPONENT_REGISTRY[type]
      const schema = COMPONENT_SCHEMAS[type]
      expect(entry.label).toBe(schema.label)
      expect(entry.singleton).toBe(true)
      expect(entry.fields.map((f) => f.key)).toEqual(schema.fields.map((f) => f.key))
      expect(entry.icon).toBe(schema.icon)
    }
    expect(COMPONENT_REGISTRY.Collider.defaultProps).toEqual({ width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: true })
    expect(COMPONENT_REGISTRY.Transform.defaultProps).toEqual({ x: 0, y: 0, depth: 20, free: false })
    expect(COMPONENT_REGISTRY.Event.defaultProps.states).toHaveLength(1)
  })

  it('maps shared field kinds onto the primitive editors', () => {
    const byKey = (t: ComponentType) => Object.fromEntries(COMPONENT_REGISTRY[t].fields.map((f) => [f.key, f]))
    const sprite = byKey('Sprite')
    expect(sprite.asset).toMatchObject({ type: 'string', kind: 'sprite' })
    expect(sprite.tint).toMatchObject({ type: 'string', kind: 'color' })
    expect(sprite.facing.type).toBe('select')
    expect(sprite.facing.options?.map((o) => o.value)).toEqual(['down', 'left', 'right', 'up'])
    expect(sprite.flipX.type).toBe('boolean')
    expect(sprite.opacity).toMatchObject({ type: 'number', min: 0, max: 1, step: 0.05 })
    expect(byKey('Movement').controller.type).toBe('select')
    expect(byKey('Movement').speed).toMatchObject({ unit: 'px/s', min: 10 })
    expect(toEditorField({ key: 'k', label: 'K', kind: 'textarea' }).type).toBe('textarea')
  })

  it('isFieldVisible follows visibleWhen', () => {
    const movement = COMPONENT_REGISTRY.Movement.fields
    const canRun = movement.find((f) => f.key === 'canRun')!
    const radius = movement.find((f) => f.key === 'wanderRadius')!
    expect(isFieldVisible(canRun, { controller: 'player' })).toBe(true)
    expect(isFieldVisible(canRun, { controller: 'none' })).toBe(false)
    expect(isFieldVisible(radius, { controller: 'wander' })).toBe(true)
    expect(isFieldVisible(radius, {})).toBe(false)
    expect(isFieldVisible(movement.find((f) => f.key === 'speed')!, {})).toBe(true)
  })
})

describe('PRESET_PREFABS', () => {
  it('mirrors the shared prefabs and hands out fresh, valid components on every access', () => {
    expect(PRESET_PREFABS.map((p) => p.name)).toEqual(PREFABS.map((p) => p.name))
    const chest = PRESET_PREFABS.find((p) => p.id === 'chest')!
    const a = chest.components
    const b = chest.components
    expect(a).not.toBe(b)
    expect(a.Event?.states[0].id).not.toBe(b.Event?.states[0].id)
    const entity = { id: 'x', name: 'c', x: 0, y: 0, components: a }
    expect(validateEntity(entity).filter((i) => i.severity === 'error')).toEqual([])
    expect(Object.keys(a)).not.toContain('Interactable')
  })
})

describe('the Sight fields', () => {
  const fields = COMPONENT_REGISTRY.Sight.fields
  const byKey = Object.fromEntries(fields.map((f) => [f.key, f]))

  it('lists range, width, spread, the eye, directions, facing, blocked by, who and group, each with its help', () => {
    expect(fields.map((f) => f.key)).toEqual(['range', 'width', 'spread', 'offsetX', 'offsetY', 'directions', 'facing', 'blockedBy', 'who', 'group'])
    for (const f of fields) expect(f.help && f.help.length > 10, f.key).toBe(true)
  })

  it('numbers carry their units and steps; decimals are allowed for range and width', () => {
    expect(byKey.range).toMatchObject({ type: 'number', unit: 'tiles', step: 0.5, min: 0.5 })
    expect(byKey.width).toMatchObject({ type: 'number', unit: 'tiles', step: 0.5, min: 0 })
    expect(byKey.spread).toMatchObject({ type: 'number', unit: 'deg', min: 0, max: 170 })
    expect(byKey.offsetX).toMatchObject({ type: 'number', unit: 'px' })
    expect(byKey.offsetY).toMatchObject({ type: 'number', unit: 'px' })
  })

  it('directions is a row of toggles over front / back / left / right; the rest are selects and a group', () => {
    expect(byKey.directions).toMatchObject({ type: 'flags', kind: 'flags' })
    expect(byKey.directions.options?.map((o) => o.value)).toEqual(['front', 'back', 'left', 'right'])
    expect(byKey.facing.options?.map((o) => o.value)).toEqual(['own', 'up', 'down', 'left', 'right'])
    expect(byKey.blockedBy.options?.map((o) => o.value)).toEqual(['walls and bodies', 'walls', 'nothing'])
    expect(byKey.who.options?.map((o) => o.value)).toEqual(['player', 'character'])
    expect(byKey.group.kind).toBe('group')
  })

  it('the defaults are the documented ones', () => {
    expect(COMPONENT_REGISTRY.Sight.defaultProps).toEqual({
      range: 4,
      width: 1,
      spread: 0,
      offsetX: 0,
      offsetY: -16,
      directions: ['front'],
      facing: 'own',
      blockedBy: 'walls and bodies',
      who: 'player',
      group: '',
    })
  })
})
