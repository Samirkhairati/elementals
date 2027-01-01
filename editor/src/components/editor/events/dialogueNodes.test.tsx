import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { defaultGameSettings } from '../../../../../shared/gameSettings'
import { normalizeDialogue } from '../../../../../shared/text/dialogues'
import { noteGameSettings } from '@/lib/gameView'
import { setTextLanguage } from '@/lib/textLanguage'
import { getTextProject, resetTexts } from '@/lib/textProject'
import { ParamForm } from './ParamForm'
import { SaveAsDialogue } from './SaveAsDialogue'
import { EventEnvProvider } from './eventEnv'
import { makeEnv } from './eventTestUtils'
import { render } from '@testing-library/react'
import type { EventGraph } from '../../../../../shared/engine/types'
import { useState } from 'react'

let patched: Record<string, unknown>[] = []
function Form({ type, params }: { type: string; params: Record<string, unknown> }) {
  const [now, setNow] = useState(params)
  return (
    <EventEnvProvider value={makeEnv()}>
      <ParamForm command={{ id: 'c', type, params: now }} onPatch={(p) => { patched.push(p); setNow((n) => ({ ...n, ...p })) }} />
    </EventEnvProvider>
  )
}

beforeEach(() => {
  patched = []
  resetTexts({ loaded: true, dialogues: [normalizeDialogue({ id: 'old-man', name: 'Old man', lines: [{ id: 'l1', speaker: '', text: 'Nice weather' }] })!], speakers: [{ id: 'oak', name: 'Oak' }], translations: { de: { Hi: { text: 'Hallo' } } } })
})
afterEach(() => {
  act(() => {
    setTextLanguage('')
    noteGameSettings(defaultGameSettings())
    resetTexts()
  })
})

const german = () => {
  const settings = defaultGameSettings()
  settings.text.languages = [{ id: 'en', name: 'English' }, { id: 'de', name: 'Deutsch' }]
  noteGameSettings(settings)
  setTextLanguage('de')
}

describe('Show Dialogue', () => {
  it('shows and edits the lines of the dialogue it names', () => {
    render(<Form type="showDialogue" params={{ dialogue: 'old-man' }} />)
    fireEvent.change(screen.getByLabelText('Line 1 text'), { target: { value: 'Bad weather' } })
    expect(getTextProject().dialogues[0].lines[0].text).toBe('Bad weather')
    expect(patched).toEqual([])
  })

  it('finds a dialogue by what is said, and makes a new one', () => {
    render(<Form type="showDialogue" params={{ dialogue: '' }} />)
    fireEvent.click(screen.getByText('Choose dialogue…'))
    const list = screen.getByRole('dialog', { name: 'Choose a dialogue' })
    fireEvent.change(within(list).getByRole('textbox'), { target: { value: 'weather' } })
    expect(within(list).getByText('Old man')).toBeInTheDocument()
    fireEvent.click(within(list).getByText('New dialogue…'))
    fireEvent.change(within(list).getByLabelText('New dialogue name'), { target: { value: 'Guard' } })
    fireEvent.keyDown(within(list).getByLabelText('New dialogue name'), { key: 'Enter' })
    expect(patched).toEqual([{ dialogue: 'guard' }])
    expect(screen.getByLabelText('Line 1 text')).toHaveValue('')
  })
})

describe('texts in another language', () => {
  it('Show Text shows the original and writes the translation of the same row', () => {
    german()
    render(<Form type="showText" params={{ speaker: 'oak', text: 'Hi' }} />)
    const field = screen.getByLabelText('Text, translated')
    expect(field).toHaveValue('Hallo')
    fireEvent.change(field, { target: { value: 'Hey' } })
    fireEvent.change(screen.getByLabelText('Speaker, translated'), { target: { value: 'Eich' } })
    expect(getTextProject().translations.de).toEqual({ Hi: { text: 'Hey' }, '#speaker/oak': { text: 'Eich', from: 'Oak' } })
    expect(patched).toEqual([])
  })

  it('each choice has its own', () => {
    german()
    render(<Form type="showChoices" params={{ options: [{ id: 'a', label: 'Yes' }, { id: 'b', label: 'No' }], cancel: 'none' }} />)
    fireEvent.change(screen.getByLabelText('Options 2, translated'), { target: { value: 'Nein' } })
    expect(getTextProject().translations.de.No.text).toBe('Nein')
  })
})

describe('Save as Dialogue', () => {
  const graph = {
    nodes: [
      { id: 'a', type: 'showText', params: { speaker: '', text: 'Hi' }, out: { next: 'b' }, x: 0, y: 0 },
      { id: 'b', type: 'showText', params: { speaker: '', text: 'Bye' }, out: {}, x: 0, y: 0 },
    ],
    frames: [],
  } as unknown as EventGraph
  const open = (onChange: (g: EventGraph) => void) => {
    render(<EventEnvProvider value={makeEnv()}><SaveAsDialogue graph={graph} nodeId="b" onChange={onChange} /></EventEnvProvider>)
    fireEvent.click(screen.getByText(/Save as Dialogue/))
    fireEvent.change(screen.getByLabelText('Dialogue name'), { target: { value: 'town/Talk' } })
  }

  it('makes one of all the texts in a row, translations included', () => {
    let next: EventGraph | undefined
    open((g) => { next = g })
    fireEvent.click(screen.getByText('Save'))
    expect(getTextProject().dialogues.find((d) => d.id === 'talk')).toMatchObject({ folder: 'town', lines: [{ text: 'Hi' }, { text: 'Bye' }] })
    expect(getTextProject().translations.de['#dialogue/talk/l1']).toEqual({ text: 'Hallo', from: 'Hi' })
    expect(next?.nodes).toMatchObject([{ id: 'a', type: 'showDialogue', params: { dialogue: 'talk' } }])
  })

  it('or of the picked one alone', () => {
    let next: EventGraph | undefined
    open((g) => { next = g })
    fireEvent.click(screen.getByText('Only this one'))
    fireEvent.click(screen.getByText('Save'))
    expect(next?.nodes).toMatchObject([{ id: 'a', type: 'showText' }, { id: 'b', type: 'showDialogue' }])
  })
})
