/* eslint-disable @typescript-eslint/no-explicit-any -- tests read nodes of a partial tree */
import { beforeEach, afterEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { PrefabDialogs, openPrefabDialog, prefabNamed } from './PrefabDialogs'
import { getPrefabLibrary, updatePrefabs } from '@/lib/prefabLibrary'
import { renderWithScene } from '@/test/sceneHarness'
import { makeGroup, makeMap, makePicture } from '@/test/helpers'
import { builtInPrefabs } from '../../../../../shared/prefabs'
import { findNode } from '../../../../../shared/sceneTree'
import { openByDefaultInTests } from '@/lib/openState'

// Cards, folders and groups start closed; these tests look inside them.
beforeEach(() => openByDefaultInTests())

afterEach(() => {
  act(() => openPrefabDialog(null))
  updatePrefabs(() => builtInPrefabs())
})

const house = () => makeGroup('house', [makePicture('door', { x: 110, y: 200 })], { name: 'House', x: 100, y: 200 })

describe('prefab dialogs', () => {
  it('finds the prefab a name would replace, whatever its case', () => {
    expect(prefabNamed(builtInPrefabs(), '  npc ')?.id).toBe('npc')
    expect(prefabNamed(builtInPrefabs(), 'Castle')).toBeUndefined()
  })

  it('Save as New Prefab stores the node tree at the origin and links the node to it', () => {
    const r = renderWithScene(<PrefabDialogs />, makeMap({ nodes: [house()] }))
    act(() => openPrefabDialog({ mode: 'save', nodeId: 'house' }))
    expect(screen.getByLabelText('Prefab name')).toHaveValue('House')
    expect(screen.getByText(/and the 1 node inside it/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save prefab' }))
    const saved = getPrefabLibrary().file.prefabs.find((p) => p.id === 'house')!
    expect(saved.node).toMatchObject({ x: 0, y: 0, name: 'House' })
    expect((findNode(r.map().nodes, 'house') as any).prefab).toBe('house')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Save as New Prefab never replaces one: a taken name is refused, and the name it offers is free', () => {
    const sign = makeGroup('house', [], { name: 'Sign', x: 0, y: 0 })
    renderWithScene(<PrefabDialogs />, makeMap({ nodes: [sign] }))
    act(() => openPrefabDialog({ mode: 'save', nodeId: 'house' }))
    expect(screen.getByLabelText('Prefab name')).toHaveValue('Sign 2')
    fireEvent.change(screen.getByLabelText('Prefab name'), { target: { value: 'sign' } })
    expect(screen.getByTestId('prefab-clash')).toHaveTextContent('There is a prefab "Sign" already')
    expect(screen.getByRole('button', { name: 'Save prefab' })).toBeDisabled()
  })

  it('Update Prefab replaces the prefab the node is linked to, keeping its id and name', () => {
    const linked = makeGroup('house', [makePicture('door', { x: 110, y: 200 })], { name: 'My house', x: 100, y: 200, prefab: 'sign' } as any)
    renderWithScene(<PrefabDialogs />, makeMap({ nodes: [linked] }))
    act(() => openPrefabDialog({ mode: 'update', nodeId: 'house' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Replace the prefab "Sign"')
    fireEvent.click(screen.getByRole('button', { name: 'Update prefab' }))
    const sign = getPrefabLibrary().file.prefabs.filter((p) => p.id === 'sign')
    expect(sign).toHaveLength(1)
    expect(sign[0].name).toBe('Sign')
    expect(sign[0].node.type).toBe('group')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('the prefab list renames and deletes (asking first)', () => {
    renderWithScene(<PrefabDialogs />, makeMap({ nodes: [] }))
    act(() => openPrefabDialog({ mode: 'manage', parentId: null }))
    fireEvent.click(screen.getByRole('button', { name: 'Rename NPC' }))
    const input = screen.getByLabelText('Prefab name')
    fireEvent.change(input, { target: { value: 'Villager' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(getPrefabLibrary().file.prefabs.find((p) => p.id === 'npc')?.name).toBe('Villager')
    fireEvent.click(screen.getByRole('button', { name: 'Delete Villager' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete prefab' }))
    expect(getPrefabLibrary().file.prefabs.some((p) => p.id === 'npc')).toBe(false)
  })
})
