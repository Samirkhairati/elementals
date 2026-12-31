import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ScenesSection } from './ScenesSection'
import { getSceneLibrary, loadSceneLibrary, saveSceneFile } from '@/lib/sceneLibrary'
import { resetRememberedOpen } from '@/lib/openState'
import { SCHEMA_VERSION } from '../../../../../shared/engine/types'
import type { SceneFile } from '../../../../../shared/scenes'

async function setup(props: { openIds?: Set<string>; activeId?: string } = {}) {
  localStorage.clear()
  await loadSceneLibrary()
  const openScene = vi.fn()
  render(<ScenesSection openScene={openScene} documents={[]} renameScene={() => {}} setConfirmDialog={() => {}} {...props} />)
  // The built-in scenes (jsdom has no project) sit in a folder.
  for (const folder of screen.queryAllByTestId(/^scene-folder-/)) fireEvent.click(folder)
  return { openScene, ids: getSceneLibrary().entries.map((e) => e.id) }
}

/** The list as the Maps panel shows it, with levels in scenes/maps and in another folder, and a plain scene beside one. */
async function setupLevels() {
  localStorage.clear()
  resetRememberedOpen()
  await loadSceneLibrary()
  const file = (name: string, level: boolean): SceneFile => ({
    schemaVersion: SCHEMA_VERSION,
    kind: 'node',
    root: { id: name, type: 'group', name, children: [] },
    ...(level ? { level: { width: 10, height: 10 } } : {}),
  })
  act(() => {
    saveSceneFile('maps/city', file('city', true))
    saveSceneFile('demo/garden', file('garden', true))
    saveSceneFile('demo/hut', file('hut', false))
  })
  const maps = { rows: null, count: 0, active: false, onNewMap: vi.fn(), onRootDrop: vi.fn() }
  render(<ScenesSection openScene={vi.fn()} documents={[]} renameScene={() => {}} setConfirmDialog={() => {}} maps={maps} />)
}

describe('ScenesSection', () => {
  it('opens a scene with a single click, like a map', async () => {
    const { openScene, ids } = await setup()
    expect(ids.length).toBeGreaterThan(0)
    fireEvent.click(screen.getByTestId(`scene-row-${ids[0]}`))
    expect(openScene).toHaveBeenCalledWith(ids[0])
  })

  it('highlights the scene being edited and dots the others open in a tab', async () => {
    await loadSceneLibrary()
    const [a, b] = getSceneLibrary().entries.map((e) => e.id)
    await setup({ openIds: new Set([a, b]), activeId: a })
    expect(screen.getByTestId(`scene-row-${a}`).dataset.selected).toBe('true')
    expect(screen.getByTestId(`scene-row-${b}`).dataset.selected).toBeUndefined()
    expect(screen.queryByTestId(`scene-open-${a}`)).toBeNull()
    expect(screen.getByTestId(`scene-open-${b}`)).toBeInTheDocument()
  })

  it('lists every level under Maps, wherever its folder is, and only the other scenes under Scenes', async () => {
    await setupLevels()
    expect(screen.getByTestId('scene-row-maps/city')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-folder-maps')).toBeNull()
    fireEvent.click(screen.getByTestId('scene-folder-demo'))
    expect(screen.getByTestId('scene-row-demo/garden')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-row-demo/hut')).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'Scenes' }))
    expect(screen.getByTestId('scene-row-demo/hut')).toBeInTheDocument()
    expect(screen.queryByTestId('scene-row-demo/garden')).toBeNull()
    expect(screen.queryByTestId('scene-row-maps/city')).toBeNull()
  })
})
