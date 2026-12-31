import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { defaultGameSettings } from '../../../../../shared/gameSettings'
import { normalizeDialogue } from '../../../../../shared/text/dialogues'
import { noteGameSettings } from '@/lib/gameView'
import { setTextLanguage } from '@/lib/textLanguage'
import { getTextProject, resetTexts, useTexts } from '@/lib/textProject'
import { DialogueEditor } from './DialogueEditor'

const Shown = () => {
  const d = useTexts().dialogues[0]
  return d ? <DialogueEditor dialogue={d} /> : null
}
const lines = () => getTextProject().dialogues[0].lines

beforeEach(() => {
  resetTexts({ loaded: true, dialogues: [normalizeDialogue({ id: 'a', name: 'A', lines: [{ id: 'l1', speaker: 'oak', text: 'Hi' }], choices: [{ id: 'c1', label: 'Yes' }] })!], speakers: [{ id: 'oak', name: 'Oak' }] })
})
afterEach(() => {
  act(() => {
    setTextLanguage('')
    noteGameSettings(defaultGameSettings())
    resetTexts()
  })
})

describe('DialogueEditor', () => {
  it('Enter starts the next line with the same speaker and puts the cursor in it', () => {
    render(<Shown />)
    fireEvent.keyDown(screen.getByLabelText('Line 1 text'), { key: 'Enter' })
    expect(lines()).toEqual([{ id: 'l1', speaker: 'oak', text: 'Hi' }, { id: 'l2', speaker: 'oak', text: '' }])
    expect(document.activeElement).toBe(screen.getByLabelText('Line 2 text'))
    fireEvent.change(screen.getByLabelText('Line 2 text'), { target: { value: 'How are you?' } })
    expect(lines()[1].text).toBe('How are you?')
  })

  it('Backspace in an empty line takes it out', () => {
    render(<Shown />)
    fireEvent.keyDown(screen.getByLabelText('Line 1 text'), { key: 'Enter' })
    fireEvent.keyDown(screen.getByLabelText('Line 2 text'), { key: 'Backspace' })
    expect(lines()).toHaveLength(1)
    expect(document.activeElement).toBe(screen.getByLabelText('Line 1 text'))
  })

  it('a name typed for the speaker is stored as the speaker so named, another as it is', () => {
    render(<Shown />)
    const field = screen.getByLabelText('Line 1 speaker')
    fireEvent.change(field, { target: { value: 'May' } })
    fireEvent.blur(field)
    expect(lines()[0].speaker).toBe('May')
    fireEvent.click(screen.getByTitle(/Add May to the speakers/))
    expect(lines()[0].speaker).toBe('may')
    expect(getTextProject().speakers.map((s) => s.id)).toEqual(['oak', 'may'])
  })

  it('in another language the texts are translated, the originals stay', () => {
    const settings = defaultGameSettings()
    settings.text.languages = [{ id: 'en', name: 'English' }, { id: 'de', name: 'Deutsch' }]
    noteGameSettings(settings)
    setTextLanguage('de')
    render(<Shown />)
    fireEvent.change(screen.getByLabelText('Line 1, translated'), { target: { value: 'Hallo' } })
    fireEvent.change(screen.getByLabelText('Choice 1, translated'), { target: { value: 'Ja' } })
    expect(lines()[0].text).toBe('Hi')
    expect(getTextProject().translations.de).toEqual({ '#dialogue/a/l1': { text: 'Hallo', from: 'Hi' }, '#dialogue/a/choice/c1': { text: 'Ja', from: 'Yes' } })
    expect(screen.queryByText('Add line')).toBeNull()
  })
})
