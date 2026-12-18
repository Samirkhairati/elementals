import { describe, it, expect } from 'vitest'
import { partAt, partRect } from './autotileLabel'

const T = 32

describe('autotile parts', () => {
  it('finds the part under a point: thirds, quarters for corners, none where the mode has no label', () => {
    expect(partAt('blob', 2, 2, T)).toBe('nw')
    expect(partAt('blob', 16, 16, T)).toBe('center')
    expect(partAt('blob', 31, 16, T)).toBe('e')
    expect(partAt('sides', 2, 2, T)).toBeNull()
    expect(partAt('sides', 16, 2, T)).toBe('n')
    expect(partAt('corners', 20, 20, T)).toBe('se')
    expect(partAt('corners', 40, 2, T)).toBeNull()
    expect(partRect('corners', 'ne', T)).toEqual({ x: 16, y: 0, w: 16, h: 16 })
    expect(partRect('blob', 's', 30)).toEqual({ x: 10, y: 20, w: 10, h: 10 })
  })
})
