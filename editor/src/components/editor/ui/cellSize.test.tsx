import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CellSizeChecks, CellSizeHint } from './cellSize'

const atlas = (w: number, h = w) => ({ tileSize: { w, h }, margin: { x: 0, y: 0 }, separation: { x: 0, y: 0 } })

describe('CellSizeHint', () => {
  it('offers the cells of the tiles\' own size when they differ from the TileMap\'s', () => {
    const onUse = vi.fn()
    render(<CellSizeHint tileset={{ atlas: atlas(16) }} cellSize={32} onUse={onUse} />)
    expect(screen.getByTestId('cell-size-hint')).toHaveTextContent('16 px tiles drawn at 32 px')
    fireEvent.click(screen.getByRole('button', { name: 'Use 16 px cells' }))
    expect(onUse).toHaveBeenCalledWith(16)
  })

  it('says when the tileset is not enabled for the size, and offers one it is enabled for', () => {
    const onUse = vi.fn()
    render(<CellSizeHint tileset={{ cellSizes: [16, 8] }} cellSize={32} onUse={onUse} />)
    expect(screen.getByTestId('cell-size-hint')).toHaveTextContent('Tileset not enabled for 32 px cells')
    fireEvent.click(screen.getByRole('button', { name: 'Use 16 px cells' }))
    expect(onUse).toHaveBeenCalledWith(16)
  })

  it('says nothing when they match, no cell size fits them, or the author enabled the size', () => {
    const { container } = render(
      <>
        <CellSizeHint tileset={{ atlas: atlas(16) }} cellSize={16} onUse={() => {}} />
        <CellSizeHint tileset={{ atlas: atlas(24) }} cellSize={32} onUse={() => {}} />
        <CellSizeHint tileset={{ atlas: atlas(16, 32) }} cellSize={32} onUse={() => {}} />
        <CellSizeHint tileset={{ atlas: atlas(16), cellSizes: [32, 16] }} cellSize={32} onUse={() => {}} />
      </>
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe('CellSizeChecks', () => {
  it('has every size on by default and keeps at least one', () => {
    const onChange = vi.fn()
    const { rerender } = render(<CellSizeChecks value={undefined} onChange={onChange} />)
    for (const size of [32, 16, 8]) expect(screen.getByRole('checkbox', { name: `${size} px cells` })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: '32 px cells' }))
    expect(onChange).toHaveBeenLastCalledWith([16, 8])
    rerender(<CellSizeChecks value={[16]} onChange={onChange} />)
    expect(screen.getByRole('checkbox', { name: '16 px cells' })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: '32 px cells' }))
    expect(onChange).toHaveBeenLastCalledWith([32, 16])
  })
})
