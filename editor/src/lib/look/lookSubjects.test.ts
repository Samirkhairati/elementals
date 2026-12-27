import { afterEach, describe, expect, it } from 'vitest'
import type { LookSet } from '../../../../shared/look/types'
import { worldStack } from './lookSubjects'
import { resetLookView, setLookView } from './lookView'

afterEach(() => resetLookView())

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
