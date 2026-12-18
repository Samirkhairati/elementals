import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DefaultHeaderActions } from './HeaderActions'

describe('tileset panel header', () => {
  it('has no way to add a tileset: it only points to the Database', () => {
    render(<DefaultHeaderActions panel={{ id: 'tilesets' }} />)
    expect(screen.queryByRole('button', { name: /add/i })).toBeNull()
    expect(screen.getByRole('link', { name: /Manage/ })).toHaveAttribute('href', '#/database?table=tilesets')
  })

  it('the paint panels keep the Properties panel above them on request', () => {
    render(<DefaultHeaderActions panel={{ id: 'terrains' }} />)
    const toggle = screen.getByRole('button', { name: 'Properties while painting' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(toggle)
    expect(screen.getByRole('link', { name: 'Set up terrains' })).toHaveAttribute('href', '#/database?table=tilesets')
  })
})
