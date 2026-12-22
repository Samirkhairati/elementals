import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { TileMapCard } from './TileMapCard'
import type { TileLayerNode } from '../../../../../shared/sceneTree'
import { MAP_CELL_ANCHOR } from '../../../../../shared/sceneCells'
import { openByDefaultInTests } from '@/lib/openState'

// Cards start closed; these tests look inside them.
beforeEach(() => openByDefaultInTests())

const tile = { tilesetId: 'grass.png', x: 0, y: 0 }
const at = (col: number, row: number) => ({ x: col * 32 + 16, y: (row + 1) * 32 })

describe('TileMapCard', () => {
  it('shows where the grid starts and what is painted, counted from the map\'s top-left tile', () => {
    const node: TileLayerNode = { id: 't', type: 'tile', name: 'Ground', children: [], cellAnchor: at(2, 1), data: { '0,0': tile, '3,2': tile } }
    render(<TileMapCard node={node} mapWidth={10} origin={MAP_CELL_ANCHOR} onMove={() => {}} onCellSize={() => {}} />)
    expect(screen.getByLabelText('TileMap column')).toHaveValue('2')
    expect(screen.getByLabelText('TileMap row')).toHaveValue('1')
    expect(screen.getByTestId('tilemap-used')).toHaveTextContent('4 × 3 tiles, from (2, 1) to (5, 3)')
  })

  it('a new column moves the anchor to that tile (every painted tile goes with it)', () => {
    const onMove = vi.fn()
    const node: TileLayerNode = { id: 't', type: 'tile', name: 'Ground', children: [], cellAnchor: at(0, 0), data: {} }
    render(<TileMapCard node={node} mapWidth={10} origin={MAP_CELL_ANCHOR} onMove={onMove} onCellSize={() => {}} />)
    expect(screen.getByTestId('tilemap-used')).toHaveTextContent('Nothing painted yet')
    const column = screen.getByLabelText('TileMap column')
    fireEvent.change(column, { target: { value: '3' } })
    fireEvent.blur(column)
    expect(onMove).toHaveBeenCalledWith(at(3, 0))
  })

  it('in a scene, columns count from the origin, left and up of it too', () => {
    const node: TileLayerNode = { id: 't', type: 'tile', name: 'Floor', children: [], cellAnchor: { x: -64, y: 0 }, data: { '0,0': tile } }
    render(<TileMapCard node={node} mapWidth={0} origin={{ x: 0, y: 0 }} onMove={() => {}} onCellSize={() => {}} />)
    expect(screen.getByLabelText('TileMap column')).toHaveValue('-2')
    expect(screen.getByLabelText('TileMap row')).toHaveValue('0')
  })

  it('counts in its own cells and picks their size', () => {
    const onMove = vi.fn()
    const onCellSize = vi.fn()
    const node: TileLayerNode = { id: 't', type: 'tile', name: 'Path', children: [], cellSize: 16, cellAnchor: at(1, 0), data: { '1,0': tile } }
    render(<TileMapCard node={node} mapWidth={10} origin={MAP_CELL_ANCHOR} onMove={onMove} onCellSize={onCellSize} />)
    expect(screen.getByRole('radio', { name: '16 px' })).toBeChecked()
    expect(screen.getByLabelText('TileMap column')).toHaveValue('2')
    expect(screen.getByTestId('tilemap-used')).toHaveTextContent('1 × 1 tiles, from (3, 0) to (3, 0)')
    const column = screen.getByLabelText('TileMap column')
    fireEvent.change(column, { target: { value: '3' } })
    fireEvent.blur(column)
    expect(onMove).toHaveBeenCalledWith({ x: 3 * 16 + 16, y: 32 })
    fireEvent.click(screen.getByRole('radio', { name: '8 px' }))
    expect(onCellSize).toHaveBeenCalledWith(8)
  })
})
