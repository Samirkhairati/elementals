import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ScenesSection } from './ScenesSection'
import { getSceneLibrary, loadSceneLibrary } from '@/lib/sceneLibrary'

async function setup(props: { openIds?: Set<string>; activeId?: string } = {}) {
  localStorage.clear()
  await loadSceneLibrary()
  const openScene = vi.fn()
  render(<ScenesSection openScene={openScene} documents={[]} renameScene={() => {}} setConfirmDialog={() => {}} {...props} />)
  fireEvent.click(screen.getByTestId('scenes-header'))
  // The built-in scenes (jsdom has no project) sit in a folder.
  for (const folder of screen.queryAllByTestId(/^scene-folder-/)) fireEvent.click(folder)
  return { openScene, ids: getSceneLibrary().entries.map((e) => e.id) }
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
})
