import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { resetTexts } from '@/lib/textProject'
import { LanguagesEditor } from './LanguagesEditor'

const en = { id: 'en', name: 'English' }
const de = { id: 'de', name: 'Deutsch' }
afterEach(() => resetTexts())

it('adds one that is offered and one typed with its code', () => {
  resetTexts({ loaded: true })
  const onChange = vi.fn()
  render(<LanguagesEditor languages={[en]} onChange={onChange} />)
  const field = screen.getByLabelText('New language')
  fireEvent.change(field, { target: { value: 'Deutsch' } })
  fireEvent.click(screen.getByText('Add language'))
  expect(onChange).toHaveBeenLastCalledWith([en, de])
  fireEvent.change(field, { target: { value: 'ca Català' } })
  fireEvent.click(screen.getByText('Add language'))
  expect(onChange).toHaveBeenLastCalledWith([en, { id: 'ca', name: 'Català' }])
  fireEvent.change(field, { target: { value: 'English' } })
  fireEvent.click(screen.getByText('Add language'))
  expect(screen.getByRole('alert')).toHaveTextContent('already')
  expect(onChange).toHaveBeenCalledTimes(2)
})

it('asks before a language with translations is removed', () => {
  resetTexts({ loaded: true, translations: { de: { Hi: { text: 'Hallo' } } } })
  const onChange = vi.fn()
  render(<LanguagesEditor languages={[en, de]} onChange={onChange} />)
  fireEvent.click(screen.getByLabelText('Remove Deutsch'))
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Remove'))
  expect(onChange).toHaveBeenCalledWith([en])
})
