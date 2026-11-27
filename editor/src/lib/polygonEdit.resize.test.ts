import { describe, expect, it } from 'vitest'
import { resizeRectShape, shapeBounds, shapeRect } from './polygonEdit'
import { resizeArea } from './entityResize'
import { DEFAULT_GRID } from './grid'

const rect = { id: 's', closed: true, points: [{ x: 10, y: 20 }, { x: 42, y: 20 }, { x: 42, y: 52 }, { x: 10, y: 52 }] }

describe('the Resize tool maths', () => {
  it('knows an axis-aligned rectangle of four points', () => {
    expect(shapeRect(rect)).toEqual({ x: 10, y: 20, w: 32, h: 32 })
    // Not closed, a bow tie, a slanted one or more points: not a rectangle.
    expect(shapeRect({ ...rect, closed: false })).toBeNull()
    expect(shapeRect({ ...rect, points: [rect.points[0], rect.points[2], rect.points[1], rect.points[3]] })).toBeNull()
    expect(shapeRect({ ...rect, points: [{ x: 0, y: 0 }, { x: 10, y: 1 }, { x: 10, y: 10 }, { x: 0, y: 10 }] })).toBeNull()
    expect(shapeRect({ ...rect, points: [...rect.points, { x: 0, y: 30 }] })).toBeNull()
    expect(shapeBounds({ points: [{ x: 0, y: 5 }, { x: 8, y: 1 }, { x: 3, y: 9 }] })).toEqual({ x: 0, y: 1, w: 8, h: 8 })
  })

  it('moves only the dragged edges, keeping the point order', () => {
    const start = shapeRect(rect)!
    const east = resizeArea(start, 'e', { x: 70.4, y: 999 }, false, DEFAULT_GRID)
    expect(east).toEqual({ x: 10, y: 20, w: 60, h: 32 })
    const next = resizeRectShape(rect, east)
    expect(next.points).toEqual([{ x: 10, y: 20 }, { x: 70, y: 20 }, { x: 70, y: 52 }, { x: 10, y: 52 }])
    expect(next.id).toBe('s')
  })

  it('puts a moved edge on a grid line with the magnet', () => {
    const start = shapeRect(rect)!
    const nw = resizeArea(start, 'nw', { x: -20, y: 2 }, true, { ...DEFAULT_GRID, sizeX: 32, sizeY: 32, offsetX: 0, offsetY: 0 })
    expect(nw).toEqual({ x: -32, y: 0, w: 74, h: 52 })
  })
})
