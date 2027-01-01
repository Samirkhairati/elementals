import { afterEach, describe, expect, it } from 'vitest'
import type { LookSet } from '../../../../shared/look/types'
import type { SceneNode } from '../../../../shared/sceneTree'
import { setLookDraft } from './lookDraft'
import { maskedLook, worldStack } from './lookSubjects'
import { resetLookView, setLookView, subjectKey } from './lookView'

afterEach(() => {
  resetLookView()
  setLookDraft(null)
})

describe('looks without their shaders (View › Shaders off)', () => {
  const set = { default: { adjust: { exposure: 1 }, shaders: [{ id: 'a', shader: 'wave' }], masks: [{ id: 'm', shaders: [{ id: 'b', shader: 'mist' }], adjust: { contrast: 5 } }] } } as unknown as LookSet

  it('keeps the colours and the masks, and the same object between draws', () => {
    expect(worldStack(set, null)[0].look).toBe(set.default)
    setLookView({ shaders: false })
    const [{ look }] = worldStack(set, null)
    expect(look.shaders).toBeUndefined()
    expect(look.masks![0].shaders).toBeUndefined()
    expect(look.masks![0].adjust).toEqual({ contrast: 5 })
    expect(look.adjust).toEqual({ exposure: 1 })
    expect(worldStack(set, null)[0].look).toBe(look)
  })

  it('leaves a look without shaders alone', () => {
    setLookView({ shaders: false })
    const plain: LookSet = { default: { adjust: { exposure: 1 } } }
    expect(worldStack(plain, null)[0].look).toBe(plain.default)
  })
})

describe('a look while it is dragged', () => {
  const set: LookSet = { default: { adjust: { exposure: 1 } } }
  const dragged: LookSet = { default: { adjust: { exposure: 2 } } }

  it('is drawn instead of the one in the map, and only for that one', () => {
    const other: LookSet = { default: { adjust: { exposure: 1 } } }
    setLookDraft({ of: set, set: dragged })
    expect(worldStack(set, null)[0].look).toBe(dragged.default)
    expect(worldStack(other, null)[0].look).toBe(other.default)
    setLookDraft(null)
    expect(worldStack(set, null)[0].look).toBe(set.default)
  })
})

describe('maskedLook', () => {
  const look: LookSet = { default: { masks: [{ id: 'm' }] } } as unknown as LookSet
  const nodes = [{ id: 'g', type: 'group', name: 'Hut', children: [{ id: 'l', type: 'look', name: 'Look', look }] }] as unknown as SceneNode[]

  it('is the look whose mask is edited, so all it reaches shows the mask', () => {
    const subject = subjectKey({ kind: 'layer', layerId: 'g' })
    expect(maskedLook(nodes, { subject, maskId: 'm', componentId: null })).toEqual({ subject, set: look })
  })

  it('is null without one, and when its node is gone', () => {
    expect(maskedLook(nodes, null)).toBeNull()
    expect(maskedLook([], { subject: subjectKey({ kind: 'layer', layerId: 'g' }), maskId: 'm', componentId: null })).toBeNull()
  })
})
