import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { TilesetData } from '@/types/editor'
import type { AutotileSet } from '../../../../../shared/autotile'
import { TerrainsPanel } from './TerrainsPanel'

const navigate = vi.fn()
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }))
beforeEach(() => localStorage.clear())

const meadow: AutotileSet = {
  id: 'meadow',
  name: 'Meadow',
  mode: 'corners',
  terrains: [{ id: 'grass', name: 'Grass', color: '#4caf50' }, { id: 'path', name: 'Path', color: '#c8a165' }],
  tiles: [{ x: 2, y: 1, bits: { nw: 'path', ne: 'path', se: 'path', sw: 'path' } }],
}
const trail: AutotileSet = { id: 'trail', name: 'Trail', mode: 'sides', terrains: [{ id: 'trail', name: 'Trail', color: '#a16207' }], tiles: [] }
const tileset = (name: string, autotiles?: AutotileSet[]): TilesetData => ({ name, fileName: `${name}.png`, folderPath: null, dataUrl: 'data:,', autotiles })

describe('TerrainsPanel', () => {
  it('lists every terrain by tileset and set, the shown tileset first; a click picks one', () => {
    const onPick = vi.fn()
    const sets = [tileset('city'), tileset('cave', [trail]), tileset('meadow', [meadow])]
    render(<TerrainsPanel tilesets={sets} activeTileset={sets[2]} picked={{ tilesetId: 'meadow.png', setId: 'meadow', terrain: 'grass' }} onPick={onPick} />)
    const folders = screen.getAllByRole('treeitem').filter((li) => li.getAttribute('aria-expanded') !== null).map((li) => li.getAttribute('aria-label'))
    expect(folders).toEqual(['meadow', 'meadow / Meadow', 'cave', 'cave / Trail'])
    expect(screen.getByRole('treeitem', { name: 'Grass' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: /Grass/ }).title).toMatch(/the ground the set's other terrains blend into/)
    fireEvent.click(screen.getByRole('button', { name: /Path/ }))
    expect(onPick).toHaveBeenLastCalledWith({ tilesetId: 'meadow.png', setId: 'meadow', terrain: 'path' })
  })

  it('says when there are none and opens the set-up page', () => {
    const city = tileset('city')
    render(<TerrainsPanel tilesets={[city]} activeTileset={city} picked={null} onPick={vi.fn()} />)
    expect(screen.getByText('No terrains yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Set up autotiles/ }))
    expect(navigate).toHaveBeenCalledWith({ to: '/database', search: { table: 'tilesets', id: 'city.png', tab: 'autotiles' } })
  })
})
