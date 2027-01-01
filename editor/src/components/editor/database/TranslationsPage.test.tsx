import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { defaultGameSettings } from '../../../../../shared/gameSettings'
import { normalizeDialogue } from '../../../../../shared/text/dialogues'
import { noteGameSettings } from '@/lib/gameView'
import { getTextProject, resetTexts } from '@/lib/textProject'
import type { DatabaseData } from './useDatabaseData'
import { TranslationsPage } from './TranslationsPage'

vi.mock('@/lib/textEntries', async (orig) => {
  const real = await orig<typeof import('@/lib/textEntries')>()
  return { ...real, useTextEntries: (maps: never) => ({ ...real.useTextEntries(maps), ready: true }) }
})

const data = { mapFiles: [] } as unknown as DatabaseData
const line = (id: string, text: string) => ({ id, speaker: '', text })

beforeEach(() => {
  const settings = defaultGameSettings()
  settings.text.languages = [{ id: 'en', name: 'English' }, { id: 'de', name: 'Deutsch' }]
  noteGameSettings(settings)
  resetTexts({
    loaded: true,
    dialogues: [normalizeDialogue({ id: 'talk', name: 'Talk', lines: [line('l1', 'Hello'), line('l2', 'Goodbye now'), line('l3', 'Third')] })!],
    translations: { de: { '#dialogue/talk/l1': { text: 'Hallo', from: 'Hello' }, '#dialogue/talk/l2': { text: 'Tschüss', from: 'Goodbye' }, 'Old text': { text: 'Alt' } } },
  })
})
afterEach(() => act(() => {
  noteGameSettings(defaultGameSettings())
  resetTexts()
}))

const german = (text: string) => screen.queryByLabelText(`${text}, in Deutsch`)

describe('TranslationsPage', () => {
  it('lists every text with its translation and says which to check', () => {
    render(<TranslationsPage data={data} />)
    expect(german('Hello')).toHaveValue('Hallo')
    expect(german('Third')).toHaveValue('')
    expect(screen.getByText(/It was “Goodbye”/)).toBeInTheDocument()
    // the game's own words are there too
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'tschü' } })
    expect(german('Hello')).toBeNull()
    expect(german('Goodbye now')).toBeInTheDocument()
  })

  it('a text stays in the Missing list while it is typed', () => {
    render(<TranslationsPage data={data} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Missing' }))
    expect(german('Hello')).toBeNull()
    fireEvent.change(german('Third')!, { target: { value: 'D' } })
    fireEvent.change(german('Third')!, { target: { value: 'Drittens' } })
    expect(getTextProject().translations.de['#dialogue/talk/l3']).toEqual({ text: 'Drittens', from: 'Third' })
  })

  it('Still right takes the new original for the old translation', () => {
    render(<TranslationsPage data={data} />)
    fireEvent.click(screen.getByText('Still right'))
    expect(getTextProject().translations.de['#dialogue/talk/l2']).toEqual({ text: 'Tschüss', from: 'Goodbye now' })
    expect(screen.queryByText('Still right')).toBeNull()
  })

  it('reads a CSV file, and removes what is unused after asking', async () => {
    render(<TranslationsPage data={data} />)
    const file = { text: async () => 'key;original;de\n#dialogue/talk/l3;Third;Drittens\n' } as unknown as File
    fireEvent.change(screen.getByLabelText('CSV file of Deutsch'), { target: { files: [file] } })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 translation taken'))
    expect(getTextProject().translations.de['#dialogue/talk/l3'].text).toBe('Drittens')

    fireEvent.click(screen.getByTitle('Remove 1 unused'))
    expect(getTextProject().translations.de['Old text']).toBeDefined()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('Remove 1'))
    expect(getTextProject().translations.de['Old text']).toBeUndefined()
    expect(getTextProject().translations.de['#dialogue/talk/l1'].text).toBe('Hallo')
  })

  it('with one language it says where to add another', () => {
    noteGameSettings(defaultGameSettings())
    render(<TranslationsPage data={data} />)
    expect(screen.getByText(/The game has one language/)).toBeInTheDocument()
  })
})
