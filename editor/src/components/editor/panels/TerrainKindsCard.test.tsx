import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { TerrainKindsCard } from './TerrainKindsCard'
import type { TerrainNode } from '../../../../../shared/sceneTree'
import { openByDefaultInTests } from '@/lib/openState'

// Cards, folders and groups start closed; these tests look inside them.
beforeEach(() => openByDefaultInTests())

const node: TerrainNode = {
  id: 't',
  type: 'terrain',
  name: 'terrain',
  data: { 0: { tilesetId: 'grass.png', x: 1, y: 0 }, 1: { tilesetId: 'grass.png', x: 1, y: 0 }, 4: { tilesetId: 'grass.png', x: 0, y: 1 } },
  kinds: { 'grass.png:1,0': 'tall grass' },
}

describe('TerrainKindsCard', () => {
  it('lists each painted tile with its kind; naming one adds it, clearing the last removes them all', () => {
    const onChange = vi.fn()
    render(<TerrainKindsCard node={node} tilesets={[]} onChange={onChange} />)
    expect(screen.getAllByTestId('terrain-kind-row')).toHaveLength(2)
    expect(screen.getByText('1/2 named')).toBeInTheDocument()
    const second = screen.getByLabelText('Kind of tile 0, 1 of grass.png')
    fireEvent.change(second, { target: { value: ' ice ' } })
    fireEvent.blur(second)
    expect(onChange).toHaveBeenLastCalledWith({ 'grass.png:1,0': 'tall grass', 'grass.png:0,1': 'ice' })
    const first = screen.getByLabelText('Kind of tile 1, 0 of grass.png')
    fireEvent.change(first, { target: { value: '' } })
    fireEvent.blur(first)
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('says so when nothing is painted', () => {
    render(<TerrainKindsCard node={{ id: 't', type: 'terrain', name: 'terrain' }} tilesets={[]} onChange={() => {}} />)
    expect(screen.getByText('Nothing painted on this layer yet.')).toBeInTheDocument()
  })
})
