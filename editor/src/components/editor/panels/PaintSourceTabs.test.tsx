import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CellSizeHint } from './PaintSourceTabs'

describe('CellSizeHint', () => {
  it('offers the cells of the tiles\' own size when they differ from the TileMap\'s', () => {
    const onUse = vi.fn()
    render(<CellSizeHint tileSize={{ w: 16, h: 16 }} cellSize={32} onUse={onUse} />)
    expect(screen.getByTestId('cell-size-hint')).toHaveTextContent('16 px tiles drawn at 32 px')
    fireEvent.click(screen.getByRole('button', { name: 'Use 16 px cells' }))
    expect(onUse).toHaveBeenCalledWith(16)
  })

  it('says nothing when they match, or no cell size fits them', () => {
    const { container } = render(
      <>
        <CellSizeHint tileSize={{ w: 16, h: 16 }} cellSize={16} onUse={() => {}} />
        <CellSizeHint tileSize={{ w: 24, h: 24 }} cellSize={32} onUse={() => {}} />
        <CellSizeHint tileSize={{ w: 16, h: 32 }} cellSize={32} onUse={() => {}} />
      </>
    )
    expect(container).toBeEmptyDOMElement()
  })
})
