import { afterEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { makeMap } from '@/test/helpers'
import { renderWithScene } from '@/test/sceneHarness'
import { polygonEditStore } from '@/lib/polygonEditStore'
import { canvasToolStore } from '@/lib/canvasTools'
import type { CollisionLayerNode } from '../../../../../shared/sceneTree'
import { CollisionPanel } from './CollisionPanel'

const M = { tilesetId: '__collision__', x: 0, y: 0 }
const collision = (): CollisionLayerNode => ({
  id: 'c',
  type: 'collision',
  name: 'Walls',
  data: { 0: { ...M, group: 'g' }, 1: { ...M, group: 'g' } },
  children: [
    { id: 'g', type: 'collisionTiles', name: 'Tiles' },
    { id: 's', type: 'collisionShape', name: '', closed: true, points: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 0, y: 9 }] },
  ],
})

function setup(layer = collision(), selectedEntityId: string | null = null) {
  const r = renderWithScene(<CollisionPanel />, makeMap({ nodes: [layer] }), { activeLayerId: layer.id, extra: selectedEntityId ? { selectedEntityId } : {} })
  const current = () => r.map().nodes[0] as CollisionLayerNode
  return { current }
}

afterEach(() =>
  act(() => {
    polygonEditStore.set({ selectedShapeId: null })
    canvasToolStore.reset()
  })
)

describe('CollisionPanel', () => {
  it('shows the picked item: its count, and for a shape its kind', () => {
    setup()
    expect(screen.queryByTestId('collision-picked')).toBeNull()
    act(() => polygonEditStore.set({ selectedShapeId: 'g' }))
    expect(screen.getByTestId('collision-picked-count').textContent).toBe('2 tiles')
    expect(screen.getByTestId('collision-status').textContent).toBe('Move: drag Tiles to move it')
    act(() => canvasToolStore.set('collision', 'brush'))
    expect(screen.getByTestId('collision-status').textContent).toBe('Brush: painting into Tiles')
    act(() => polygonEditStore.set({ selectedShapeId: 's' }))
    expect(screen.getByTestId('collision-picked-count').textContent).toBe('3 points')
    expect(screen.getByRole('radio', { name: 'Closed' })).toHaveAttribute('aria-checked', 'true')
  })

  it('starts with the Move tool: picking a collision layer never paints by itself', () => {
    setup()
    expect(screen.getByTestId('collision-status').textContent).toBe('Move: click a shape or painted tiles to pick them')
  })

  it('+ Tiles adds an empty tiles item, picks it and takes the brush; + Shape takes the pen', () => {
    const { current } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'New tiles item' }))
    const tiles = current().children.filter((c) => c.type === 'collisionTiles')
    expect(tiles.map((g) => g.name)).toEqual(['Tiles', 'Tiles 2'])
    expect(polygonEditStore.get()).toMatchObject({ selectedShapeId: tiles[1].id })
    expect(canvasToolStore.get().collision).toBe('brush')
    fireEvent.click(screen.getByRole('button', { name: 'New shape' }))
    expect(polygonEditStore.get()).toMatchObject({ selectedShapeId: null })
    expect(canvasToolStore.get().collision).toBe('pen')
    expect(screen.getByTestId('collision-status').textContent).toBe('Pen: click on the map to draw a shape')
  })

  it('deleting the picked tiles item removes its tiles', () => {
    const { current } = setup()
    act(() => polygonEditStore.set({ selectedShapeId: 'g' }))
    fireEvent.click(screen.getByRole('button', { name: /Delete tiles item/ }))
    expect(current().children.map((c) => c.type)).toEqual(['collisionShape'])
    expect(current().data).toEqual({})
    expect(polygonEditStore.get().selectedShapeId).toBeNull()
  })

  it('lists the items: a click picks one, the eye hides it, double-click renames it', () => {
    const { current } = setup()
    const list = screen.getByTestId('collision-items')
    expect(list.textContent).toContain('Tiles')
    expect(list.textContent).toContain('Polygon 1')
    fireEvent.click(screen.getByTestId('collision-item-s'))
    expect(polygonEditStore.get().selectedShapeId).toBe('s')
    expect(screen.getByTestId('collision-item-s')).toHaveAttribute('data-selected', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Hide Tiles' }))
    expect(current().children.find((c) => c.id === 'g')?.visible).toBe(false)
    fireEvent.doubleClick(screen.getByTestId('collision-item-g'))
    const field = screen.getByLabelText('Item name')
    fireEvent.change(field, { target: { value: 'Fence' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(current().children.find((c) => c.id === 'g')?.name).toBe('Fence')
  })

  it('says so while an entity is selected (the map edits the entity then)', () => {
    setup(collision(), 'e1')
    expect(screen.getByTestId('collision-status').textContent).toMatch(/entity is selected/)
  })
})
