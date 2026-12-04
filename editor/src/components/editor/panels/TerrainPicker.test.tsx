import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { TilesetData } from '@/types/editor'
import type { AutotileSet } from '../../../../../shared/autotile'
import { TerrainPicker } from './TerrainPicker'

const navigate = vi.fn()
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }))

const meadow: AutotileSet = {
  id: 'meadow',
  name: 'Meadow',
  mode: 'corners',
  terrains: [{ id: 'grass', name: 'Grass', color: '#4caf50' }, { id: 'path', name: 'Path', color: '#c8a165' }],
  tiles: [{ x: 2, y: 1, bits: { nw: 'path', ne: 'path', se: 'path', sw: 'path' } }],
}
const trail: AutotileSet = { id: 'trail', name: 'Trail', mode: 'sides', terrains: [{ id: 'trail', name: 'Trail', color: '#a16207' }], tiles: [] }
const tileset = (autotiles: AutotileSet[]): TilesetData => ({ name: 'meadow', fileName: 'meadow.png', folderPath: null, dataUrl: 'data:,', autotiles })

describe('TerrainPicker', () => {
  it('lists the terrains of each set; a click picks one, a second click goes back to tiles', () => {
    const onPick = vi.fn()
    const { rerender } = render(<TerrainPicker tileset={tileset([meadow, trail])} brush={null} onPick={onPick} />)
    expect(within(screen.getByRole('group', { name: 'Meadow' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Grass', 'Path'])
    fireEvent.click(screen.getByRole('button', { name: /^Path/ }))
    expect(onPick).toHaveBeenLastCalledWith({ tilesetId: 'meadow.png', setId: 'meadow', terrain: 'path' })

    rerender(<TerrainPicker tileset={tileset([meadow, trail])} brush={{ tilesetId: 'meadow.png', setId: 'meadow', terrain: 'path' }} onPick={onPick} />)
    const path = screen.getByRole('button', { name: /^Path/ })
    expect(path).toHaveAttribute('aria-pressed', 'true')
    expect(path.title).toMatch(/click to paint tiles again/)
    fireEvent.click(path)
    expect(onPick).toHaveBeenLastCalledWith(null)
  })

  it('says when the tileset has none, and its settings button opens the set-up page', () => {
    render(<TerrainPicker tileset={tileset([])} brush={null} onPick={vi.fn()} />)
    expect(screen.getByText('No autotiles in this tileset.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Set up autotiles' }))
    expect(navigate).toHaveBeenCalledWith({ to: '/database', search: { table: 'tilesets', id: 'meadow.png', tab: 'autotiles' } })
  })
})
