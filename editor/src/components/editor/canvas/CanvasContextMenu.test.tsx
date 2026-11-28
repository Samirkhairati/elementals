import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SceneNode } from '../../../../../shared/sceneTree'
import { CanvasContextMenu } from './CanvasContextMenu'
import { makeEntity } from '@/test/helpers'

describe('CanvasContextMenu on an entity', () => {
  it('shows the entity with Duplicate and Delete, and no colour swatches (the Tag is gone)', () => {
    const onDuplicateEntity = vi.fn()
    const onClose = vi.fn()
    const entity = makeEntity('e1', { name: 'Guard' })
    render(
      <CanvasContextMenu
        menuState={{ isOpen: true, x: 10, y: 10, target: { type: 'entity', entity } }}
        onClose={onClose}
        onCreateEntity={vi.fn()}
        onDuplicateEntity={onDuplicateEntity}
      />,
    )
    expect(screen.getByText('Guard')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Area colour' })).toBeNull()
    fireEvent.click(screen.getByText('Duplicate'))
    expect(onDuplicateEntity).toHaveBeenCalledWith('e1')
    expect(onClose).toHaveBeenCalled()
    expect(screen.queryByText('Resize Collider')).toBeNull()
  })
})

describe('CanvasContextMenu over a picture', () => {
  const menu = (target: object, extra: object = {}) => (
    <CanvasContextMenu
      menuState={{ isOpen: true, x: 10, y: 10, target: { type: 'tile', tileX: 1, tileY: 2, ...target } }}
      onClose={vi.fn()}
      onCreateEntity={vi.fn()}
      {...extra}
    />
  )

  it('offers Place multiple for that picture, with its shortcut, and closes', () => {
    const onPlaceMultiple = vi.fn()
    render(menu({ pictureId: 'pic-1' }, { onPlaceMultiple, placeMultipleKeys: 'Ctrl+Shift+D' }))
    expect(screen.getByText('Ctrl+Shift+D')).toBeTruthy()
    fireEvent.click(screen.getByText('Place multiple'))
    expect(onPlaceMultiple).toHaveBeenCalledWith('pic-1')
    // the normal tile menu is still there
    expect(screen.getByText('Sample Tile Here')).toBeTruthy()
  })

  it('offers the drop shadow of that picture and closes', () => {
    const add = vi.fn()
    const onClose = vi.fn()
    render(menu({ pictureId: 'pic-1' }, { onPlaceMultiple: vi.fn(), onClose, pictureShadow: (id: string) => (id === 'pic-1' ? { has: false, add } : null) }))
    fireEvent.click(screen.getByText('Add drop shadow'))
    expect(add).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('has no such entry when the click was not on a picture', () => {
    render(menu({}, { onPlaceMultiple: vi.fn() }))
    expect(screen.queryByText('Place multiple')).toBeNull()
  })
})

describe('CanvasContextMenu creating nodes', () => {
  const open = (onPlaceNode: (...a: unknown[]) => void, snapToGrid: boolean, prefab = false) => {
    render(
      <CanvasContextMenu
        menuState={{ isOpen: true, x: 10, y: 10, target: { type: 'tile', tileX: 3, tileY: 2, worldX: 117, worldY: 83 } }}
        onClose={vi.fn()}
        onCreateEntity={vi.fn()}
        onPlaceNode={onPlaceNode as never}
        snapToGrid={snapToGrid}
      />,
    )
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Node' }), { key: 'ArrowRight' })
    if (prefab) fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Instance Scene' }), { key: 'ArrowRight' })
  }
  let n = 0
  const newId = () => `n${++n}`
  const made = (place: ReturnType<typeof vi.fn>) => (place.mock.lastCall![0] as (id: () => string) => SceneNode)(newId)

  it('Node › New Node puts an empty Node with its anchor on the clicked tile anchor (magnet on) or the exact pixel (off)', () => {
    const place = vi.fn()
    open(place, true)
    fireEvent.click(screen.getByRole('menuitem', { name: 'New Node' }))
    expect(made(place)).toMatchObject({ type: 'group', name: 'Node', x: 112, y: 96, children: [] })
    cleanup()
    open(place, false)
    fireEvent.click(screen.getByRole('menuitem', { name: 'New Node' }))
    expect(made(place)).toMatchObject({ type: 'group', x: 117, y: 83 })
  })

  it('Node › Instance Scene places an instance of the scene there', () => {
    const place = vi.fn()
    open(place, true, true)
    // the built-in prefabs are in their folder
    fireEvent.keyDown(screen.getByTestId('prefab-folder-Entities'), { key: 'ArrowRight' })
    fireEvent.click(screen.getByRole('menuitem', { name: 'NPC' }))
    const node = made(place) as SceneNode & { x: number; y: number; scene?: string }
    expect(node).toMatchObject({ type: 'instance', name: 'NPC', x: 112, y: 96, scene: 'prefabs/npc' })
    expect(node.id).toMatch(/^n\d+$/)
  })

  it('Node › Instance Scene searches every folder', () => {
    const place = vi.fn()
    open(place, true, true)
    fireEvent.change(screen.getByLabelText('Search prefabs'), { target: { value: 'sign' } })
    fireEvent.click(screen.getByTestId('prefab-prefabs/sign'))
    expect(made(place)).toMatchObject({ type: 'instance', name: 'Sign', scene: 'prefabs/sign' })
  })
})
