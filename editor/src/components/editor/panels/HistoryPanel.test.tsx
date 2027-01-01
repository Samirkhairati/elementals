import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { HistoryPanel } from './HistoryPanel'
import { renderWithEditor } from '@/test/editorContext'
import { resetProjectHistoryForTests } from '@/lib/projectHistory'
import { showMapHistory } from '@/lib/timeline'

afterEach(() => {
  resetProjectHistoryForTests()
  showMapHistory(null)
})

describe('HistoryPanel', () => {
  it('lists the steps, the newest on top, marks where you are, and goes to a clicked one', () => {
    resetProjectHistoryForTests([
      { id: 1, at: 1, label: 'Delete Scatter preset "Meadow"', undone: false },
      { id: 2, at: 2, label: 'Change looks', undone: false },
      { id: 3, at: 3, label: 'Add picture "oak"', undone: true },
    ])
    const goToStep = vi.fn()
    renderWithEditor(<HistoryPanel />, { goToStep } as never)
    const rows = screen.getAllByRole('option')
    expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['Add picture "oak"', 'Change looks', 'Delete Scatter preset "Meadow"'])
    expect(rows[1]).toHaveAttribute('aria-selected', 'true')
    expect(rows[0]).toHaveAttribute('data-undone')
    fireEvent.click(screen.getByText('Delete Scatter preset "Meadow"'))
    expect(goToStep).toHaveBeenCalledWith('project:1')
  })
  it('says so when nothing changed', () => {
    renderWithEditor(<HistoryPanel />, {} as never)
    expect(screen.getByText('Nothing changed yet.')).toBeTruthy()
  })
})
