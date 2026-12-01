import { describe, expect, it } from 'vitest'
import { numberRepeats } from './listNames'

describe('numberRepeats', () => {
  it('numbers the second and later of a name, leaves single names alone', () => {
    const out = numberRepeats(['Area', 'Lid', 'Area', 'Area'], (n) => n, (_n, name) => name)
    expect(out).toEqual(['Area', 'Lid', 'Area #2', 'Area #3'])
  })
})
