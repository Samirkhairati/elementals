import { useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { openByDefaultInTests } from '@/lib/openState'
import { normalizeThemes, type UiTheme } from '../../../../shared/uiTheme'
import { ThemesEditor } from './ThemesEditor'

beforeEach(() => openByDefaultInTests())

function Harness({ start = [], used = 'classic', onUse = vi.fn(), seen }: { start?: UiTheme[]; used?: string; onUse?: (id: string) => void; seen: (t: UiTheme[]) => void }) {
  const [themes, setThemes] = useState(start)
  return (
    <ThemesEditor
      themes={themes}
      used={used}
      onUse={onUse}
      onChange={(next) => {
        seen(next)
        setThemes(normalizeThemes(next))
      }}
    />
  )
}

it('Classic is shown but not changed; a copy of it is', () => {
  const seen = vi.fn()
  render(<Harness seen={seen} />)
  expect(screen.queryByLabelText('Theme name')).toBeNull()
  fireEvent.click(screen.getByText('Copy'))
  expect(seen).toHaveBeenCalledWith([expect.objectContaining({ id: 'my-theme', name: 'My theme' })])
  const lines = screen.getByLabelText('Lines in the dialogue box')
  fireEvent.change(lines, { target: { value: '2' } })
  fireEvent.blur(lines)
  expect(seen.mock.lastCall![0][0].layout.lines).toBe(2)
})

it('the preview is drawn with the theme, away from the editor\'s own styles', () => {
  const [mine] = normalizeThemes([{ id: 'mine', name: 'Mine', colors: { ink: '#abcdef' } }])
  render(<Harness start={[mine]} used="mine" seen={vi.fn()} />)
  const stage = screen.getByLabelText('The windows of Mine')
  const inside = [...stage.querySelectorAll('div')].map((d) => d.shadowRoot).find(Boolean)!
  expect(inside.querySelector('style')!.textContent).toContain('--ink: #abcdef')
  expect(inside.querySelector('.ui-dialogue-text')!.textContent).toContain('Welcome!')
})

it('deleting the theme the game uses asks, and goes back to Classic', () => {
  const [mine] = normalizeThemes([{ id: 'mine', name: 'Mine' }])
  const [seen, onUse] = [vi.fn(), vi.fn()]
  render(<Harness start={[mine]} used="mine" seen={seen} onUse={onUse} />)
  fireEvent.click(screen.getByLabelText('Delete Mine'))
  expect(seen).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Delete'))
  expect(seen).toHaveBeenCalledWith([])
  expect(onUse).toHaveBeenCalledWith('classic')
})
