import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { MapData } from '@/types/editor'
import { MapSettingsDialog } from './MapSettingsDialog'

const map = (extra: Partial<MapData> = {}): MapData => ({
  name: 'City', fileName: 'city.json', folderPath: null, width: 40, height: 23, pixelWidth: 1280, pixelHeight: 720,
  nodes: [
    { id: 'b', name: 'Roofs', type: 'group', z: 30, children: [{ id: 'p', type: 'picture', name: 'p', graphicId: 'roof.png', x: 0, y: 0, children: [] }] },
    { id: 'a', name: 'Ground', type: 'tile', z: 0, children: [] },
  ],
  ...extra,
})

describe('MapSettingsDialog', () => {
  it('shows the player z-index (default 20), how many layers draw over the player, and the size', () => {
    render(<MapSettingsDialog map={map()} onClose={vi.fn()} onSave={vi.fn()} />)
    expect(screen.getByLabelText('Player z-index')).toHaveValue('20')
    expect(screen.getByTestId('player-z-layers')).toHaveTextContent('1 of 2 TileMaps and sprite Nodes draw over the player')
    expect(screen.getByTestId('map-size')).toHaveTextContent('1280 × 720 px · 40 × 23 tiles')
  })

  it('saves a changed player z-index, and leaves the default out', () => {
    const onSave = vi.fn()
    render(<MapSettingsDialog map={map()} onClose={vi.fn()} onSave={onSave} />)
    const input = screen.getByLabelText('Player z-index')
    fireEvent.change(input, { target: { value: '35' } })
    fireEvent.blur(input)
    expect(screen.getByTestId('player-z-layers')).toHaveTextContent('0 of 2')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith({ playerZ: 35 }, undefined)
  })

  it('a map with a setting opens with it; going back to 20 clears it', () => {
    const onSave = vi.fn()
    render(<MapSettingsDialog map={map({ settings: { playerZ: 5 } })} onClose={vi.fn()} onSave={onSave} />)
    const input = screen.getByLabelText('Player z-index')
    expect(input).toHaveValue('5')
    fireEvent.change(input, { target: { value: '20' } })
    fireEvent.blur(input)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith({}, undefined)
  })

  it('Own light gives the map a sun of its own; off takes it away and keeps the rest', () => {
    const onSave = vi.fn()
    const { unmount } = render(<MapSettingsDialog map={map({ settings: { playerZ: 5 } })} onClose={vi.fn()} onSave={onSave} />)
    expect(screen.queryByTestId('own-light')).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Own light' }))
    const hour = screen.getByLabelText('Hour')
    fireEvent.change(hour, { target: { value: '7' } })
    fireEvent.blur(hour)
    fireEvent.click(screen.getByRole('switch', { name: 'Characters throw shadows' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const saved = onSave.mock.calls[0][0]
    expect(saved).toMatchObject({ playerZ: 5, sun: { hour: 7, characters: false } })
    unmount()
    render(<MapSettingsDialog map={map({ settings: saved })} onClose={vi.fn()} onSave={onSave} />)
    fireEvent.click(screen.getByRole('switch', { name: 'Own light' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenLastCalledWith({ playerZ: 5 }, undefined)
  })

  it('declares map variables: + Variable adds a number, and Save hands them over', () => {
    const onSave = vi.fn()
    render(<MapSettingsDialog map={map()} onClose={vi.fn()} onSave={onSave} />)
    expect(screen.getByText('No variables yet.')).toBeInTheDocument()
    // A map has no self switches.
    expect(screen.queryByRole('button', { name: /Self switch/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Variable/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith({}, [{ name: 'value', type: 'number', initial: 0 }])
  })
})
