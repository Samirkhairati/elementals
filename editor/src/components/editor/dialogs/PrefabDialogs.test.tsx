/* eslint-disable @typescript-eslint/no-explicit-any -- tests read nodes of a partial tree */
import { beforeEach, afterEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { PrefabDialogs, openPrefabDialog, prefabNamed } from './PrefabDialogs'
import { getSceneLibrary } from '@/lib/sceneLibrary'
import { renderWithScene } from '@/test/sceneHarness'
import { makeGroup, makeMap, makePicture } from '@/test/helpers'
import { builtInPrefabs } from '../../../../../shared/prefabs'
import { findNode } from '../../../../../shared/sceneTree'
import { openByDefaultInTests } from '@/lib/openState'

// Cards, folders and groups start closed; these tests look inside them.
beforeEach(() => openByDefaultInTests())

afterEach(() => {
  act(() => openPrefabDialog(null))
})

const house = () => makeGroup('house', [makePicture('door', { x: 110, y: 200 })], { name: 'House', x: 100, y: 200 })
const scenes = () => getSceneLibrary().prefabs

describe('scene dialogs', () => {
  it('finds the scene a name would replace, whatever its case', () => {
    expect(prefabNamed(builtInPrefabs(), '  npc ')?.id).toBe('npc')
    expect(prefabNamed(builtInPrefabs(), 'Castle')).toBeUndefined()
  })

  it('Save Branch as Scene writes the tree at the origin as a scene and replaces the branch by an instance', () => {
    const r = renderWithScene(<PrefabDialogs />, makeMap({ nodes: [house()] }))
    act(() => openPrefabDialog({ mode: 'save', nodeId: 'house' }))
    expect(screen.getByLabelText('Scene name')).toHaveValue('House')
    expect(screen.getByText(/and the 1 node inside it/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save scene' }))
    const saved = scenes().find((p) => p.id === 'house')!
    expect(saved.source).toBe('file')
    expect(saved.node).toMatchObject({ x: 0, y: 0, name: 'House' })
    expect(findNode(r.map().nodes, 'house')).toBeUndefined()
    expect(r.map().nodes[0]).toMatchObject({ type: 'instance', scene: 'house', x: 100, y: 200, name: 'House' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('without the replace option the branch stays and is linked to the scene', () => {
    const r = renderWithScene(<PrefabDialogs />, makeMap({ nodes: [makeGroup('kept', [], { name: 'Kept', x: 0, y: 0 })] }))
    act(() => openPrefabDialog({ mode: 'save', nodeId: 'kept' }))
    fireEvent.click(screen.getByLabelText(/Replace the branch/))
    fireEvent.click(screen.getByRole('button', { name: 'Save scene' }))
    expect((findNode(r.map().nodes, 'kept') as any).prefab).toBe('kept')
  })

  it('Save Branch as Scene never replaces one: a taken name is refused, and the name it offers is free', () => {
    const sign = makeGroup('house', [], { name: 'NPC', x: 0, y: 0 })
    renderWithScene(<PrefabDialogs />, makeMap({ nodes: [sign] }))
    act(() => openPrefabDialog({ mode: 'save', nodeId: 'house' }))
    expect(screen.getByLabelText('Scene name')).toHaveValue('NPC 2')
    fireEvent.change(screen.getByLabelText('Scene name'), { target: { value: 'npc' } })
    expect(screen.getByTestId('prefab-clash')).toHaveTextContent('There is a scene "NPC" already')
    expect(screen.getByRole('button', { name: 'Save scene' })).toBeDisabled()
  })

  it('Update Scene writes the node over the scene it is linked to, keeping its id', () => {
    const linked = makeGroup('mine', [makePicture('door', { x: 110, y: 200 })], { name: 'My npc', x: 100, y: 200, prefab: 'npc' } as any)
    renderWithScene(<PrefabDialogs />, makeMap({ nodes: [linked] }))
    act(() => openPrefabDialog({ mode: 'update', nodeId: 'mine' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Replace the scene "NPC"')
    fireEvent.click(screen.getByRole('button', { name: 'Update scene' }))
    const npc = scenes().filter((p) => p.id === 'prefabs/npc')
    expect(npc).toHaveLength(1)
    expect(npc[0].source).toBe('file')
    expect(npc[0].name).toBe('NPC')
    expect(npc[0].node.type).toBe('group')
  })

  it('New Inherited Scene writes a scene whose root is an instance of the original', () => {
    renderWithScene(<PrefabDialogs />, makeMap({ nodes: [] }))
    act(() => openPrefabDialog({ mode: 'inherit', sceneId: 'prefabs/sign' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create scene' }))
    const made = scenes().find((p) => p.node.type === 'instance')!
    expect(made.node).toMatchObject({ type: 'instance', scene: 'prefabs/sign' })
  })

  it('the scene list renames and deletes (asking first)', () => {
    renderWithScene(<PrefabDialogs />, makeMap({ nodes: [] }))
    act(() => openPrefabDialog({ mode: 'manage', parentId: null }))
    fireEvent.click(screen.getByRole('button', { name: 'Rename Sign' }))
    const input = screen.getByLabelText('Scene name')
    fireEvent.change(input, { target: { value: 'Billboard' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(scenes().find((p) => p.id === 'prefabs/sign')?.name).toBe('Billboard')
    fireEvent.click(screen.getByRole('button', { name: 'Delete Billboard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete scene' }))
    expect(scenes().some((p) => p.id === 'prefabs/sign')).toBe(false)
  })
})
