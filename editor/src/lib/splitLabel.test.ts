import { describe, expect, it } from 'vitest'
import { splitLabel } from './splitLabel'

describe('splitLabel', () => {
  it('puts what stands in brackets at the end apart', () => {
    expect(splitLabel('Shaft width (map px)')).toEqual({ label: 'Shaft width', note: 'map px' })
    expect(splitLabel('Offset Y (map px, down is positive) ')).toEqual({ label: 'Offset Y', note: 'map px, down is positive' })
  })
  it('leaves every other label as it is', () => {
    for (const label of ['Speed', '(only this)', 'Mix (a) and b']) expect(splitLabel(label)).toEqual({ label })
  })
})
