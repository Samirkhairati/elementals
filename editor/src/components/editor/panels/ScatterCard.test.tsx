import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ScatterCard } from './ScatterCard'
import { cleanRecipe, recipeOf, type ScatterRecipe } from '../../../../../shared/scatter/recipe'
import type { ScatterNode } from '../../../../../shared/sceneTree'
import { openByDefaultInTests } from '@/lib/openState'
import { getTilesetSettings, resetTilesetSettingsForTests } from '@/lib/tilesetSettings'

/** What every picture is loaded as (null = not loaded yet, as jsdom leaves it). */
const loaded = vi.hoisted(() => ({ picture: null as HTMLImageElement | null }))
vi.mock('@/lib/tilesetPictures', async (actual) => ({ ...(await actual<object>()), usePicture: () => loaded.picture }))

beforeEach(() => {
  loaded.picture = null
  openByDefaultInTests()
  resetTilesetSettingsForTests()
})

const plants = [{ id: 'a', graphicId: 'plants/tall.png', weight: 30 }, { id: 'b', graphicId: 'plants/red.png', weight: 10 }]
const nodeWith = (recipe: Record<string, unknown>): ScatterNode => ({ id: 'v', type: 'scatter', name: 'Meadow', data: {}, recipe, children: [] }) as unknown as ScatterNode
const show = (recipe: Record<string, unknown> = { plants }, disabled = false) => {
  const onEdit = vi.fn<(r: ScatterRecipe, done: boolean) => void>()
  render(<ScatterCard node={nodeWith(recipe)} tilesets={[]} graphics={[]} graphicImages={{}} grounds={['ice', 'tall grass']} brush={32} onBrush={() => {}} disabled={disabled} onEdit={onEdit} />)
  return onEdit
}
const type = (label: string, value: string) => {
  const field = screen.getByLabelText(label)
  fireEvent.change(field, { target: { value } })
  fireEvent.blur(field)
}

describe('ScatterCard', () => {
  it('lists the plants with their share, and removes one', () => {
    const onEdit = show()
    const rows = screen.getAllByTestId('scatter-plant')
    expect(rows[0]).toHaveTextContent('75 %')
    expect(rows[1]).toHaveTextContent('25 %')
    fireEvent.click(screen.getByLabelText('Remove red'))
    expect(onEdit.mock.calls[0][0].plants.map((p) => p.id)).toEqual(['a'])
    expect(onEdit.mock.calls[0][1]).toBe(true)
  })

  it('crops a plant whose card is closed', () => {
    loaded.picture = { naturalWidth: 32, naturalHeight: 16 } as HTMLImageElement
    show()
    fireEvent.click(screen.getByText('tall'))
    expect(screen.queryByLabelText('tall weight')).toBeNull()
    fireEvent.click(screen.getByLabelText('Crop tall'))
    expect(screen.getByRole('dialog')).toHaveTextContent('Crop picture')
  })

  it('changes one number and keeps the rest of the recipe', () => {
    const onEdit = show({ plants, ground: 'ice', wind: { style: 'rows' } })
    type('Density', '40')
    expect(onEdit).toHaveBeenLastCalledWith({ ...recipeOf(cleanRecipe({ plants, ground: 'ice', wind: { style: 'rows' } })), density: 0.4 }, true)
    fireEvent.click(screen.getAllByLabelText('Scale 3×')[0])
    expect(onEdit.mock.lastCall![0].plants[0]).toMatchObject({ scaleMin: 3, scaleMax: 3 })
    type('tall vary', '50')
    expect(onEdit.mock.lastCall![0].plants[0]).toMatchObject({ scaleMin: 0.5, scaleMax: 1 })
  })

  it('offers what fits: the spread of a random layout, the delay of a wind that travels', () => {
    show({ plants, layout: 'aligned', wind: { style: 'sync' } })
    expect(screen.queryByLabelText('Spread')).toBeNull()
    expect(screen.queryByLabelText('Wind delay')).toBeNull()
    expect(screen.getByLabelText('Wind strength')).toBeInTheDocument()
  })

  it('moves in pixels at first, and smoothly when picked', () => {
    const onEdit = show({ plants, wind: { style: 'wave' } })
    const movement = screen.getByRole('radiogroup', { name: 'Movement' })
    expect(within(movement).getByRole('radio', { name: 'Pixels' })).toBeChecked()
    fireEvent.click(within(movement).getByRole('radio', { name: 'Smooth' }))
    expect(onEdit.mock.lastCall![0].wind.pixels).toBe(false)
  })

  it('names the ground once, when the field is left', () => {
    const onEdit = show()
    const field = screen.getByLabelText('Ground kind')
    fireEvent.change(field, { target: { value: 'tall' } })
    fireEvent.change(field, { target: { value: 'tall grass' } })
    expect(onEdit).not.toHaveBeenCalled()
    fireEvent.blur(field)
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit.mock.calls[0][0].ground).toBe('tall grass')
  })

  it('saves the recipe as a preset and uses one', () => {
    const forest = { id: 'f', name: 'Pine forest', recipe: cleanRecipe({ plants: [{ id: 'p', graphicId: 'forest/pine.png' }] }) }
    resetTilesetSettingsForTests({ customData: [], patterns: [], scatter: [forest] })
    const onEdit = show()
    fireEvent.click(within(screen.getByTestId('scatter-presets')).getByText('Pine forest'))
    expect(onEdit).toHaveBeenCalledWith(forest.recipe, true)
    fireEvent.click(screen.getByText('Save as preset'))
    expect(getTilesetSettings().scatter?.map((p) => [p.name, p.recipe.plants.length])).toEqual([['Pine forest', 1], ['Meadow', 2]])
  })

  it('asks before a preset goes, and says the nodes keep theirs', () => {
    const forest = { id: 'f', name: 'Pine forest', recipe: cleanRecipe({ plants: [{ id: 'p', graphicId: 'forest/pine.png' }] }) }
    resetTilesetSettingsForTests({ customData: [], patterns: [], scatter: [forest] })
    show()
    fireEvent.click(screen.getByTitle('Delete Pine forest'))
    expect(getTilesetSettings().scatter).toHaveLength(1)
    const ask = screen.getByRole('alertdialog')
    expect(ask).toHaveTextContent('keep what they have')
    fireEvent.click(within(ask).getByText('Delete'))
    expect(getTilesetSettings().scatter).toHaveLength(0)
  })
})
