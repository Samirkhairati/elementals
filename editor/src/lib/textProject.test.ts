import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadedDialogue } from '../../../shared/text/dialogues'
import { inlineKey } from '../../../shared/text/languages'
import { addDialogue, addSpeaker, carryTranslations, editDialogue, editSpeaker, flushTexts, getTextProject, loadTexts, movePortraits, removeDialogue, resetTexts, translateText } from './textProject'

const ok = () => Promise.resolve({ success: true })
const api = {
  getTexts: vi.fn(() => Promise.resolve({ success: true, dialogues: [{ id: 'hello', name: 'Hello', lines: [{ id: 'l1', speaker: '', text: 'Hi' }] }], speakers: { version: 1, speakers: [{ id: 'oak', name: 'Oak' }] }, translations: { de: { version: 1, texts: { Yes: 'Ja' } } }, warnings: [] })),
  saveDialogue: vi.fn(ok),
  deleteDialogue: vi.fn(ok),
  saveSpeakers: vi.fn(ok),
  saveTranslations: vi.fn(ok),
}

beforeEach(async () => {
  vi.clearAllMocks()
  ;(window as unknown as { electronAPI: unknown }).electronAPI = api
  resetTexts()
  await loadTexts()
})
afterEach(async () => {
  await flushTexts()
  resetTexts()
  delete (window as unknown as { electronAPI?: unknown }).electronAPI
})

describe('textProject', () => {
  it('loads the texts and tells the graph code about the dialogues', () => {
    const s = getTextProject()
    expect(s.dialogues.map((d) => d.id)).toEqual(['hello'])
    expect(s.speakers).toHaveLength(1)
    expect(s.translations.de.Yes.text).toBe('Ja')
    expect(loadedDialogue('hello')?.name).toBe('Hello')
  })

  it('adds a dialogue in the folder typed before its name, and saves only what changed', async () => {
    const id = addDialogue('town/Old man')
    expect(getTextProject().dialogues.find((d) => d.id === id)).toMatchObject({ id: 'old-man', name: 'Old man', folder: 'town', lines: [{ id: 'l1', text: '' }] })
    editDialogue(id, (d) => ({ ...d, lines: [{ ...d.lines[0], text: 'Hey' }] }))
    await flushTexts()
    expect(api.saveDialogue).toHaveBeenCalledTimes(1)
    expect(api.saveDialogue.mock.calls[0]).toMatchObject([{ id: 'old-man', lines: [{ text: 'Hey' }] }])
    expect(loadedDialogue('old-man')?.lines[0].text).toBe('Hey')
  })

  it('a deleted dialogue is not written again by a save that was waiting', async () => {
    editDialogue('hello', (d) => ({ ...d, name: 'Bye' }))
    await removeDialogue('hello')
    await flushTexts()
    expect(api.saveDialogue.mock.invocationCallOrder[0]).toBeLessThan(api.deleteDialogue.mock.invocationCallOrder[0])
    expect(api.saveDialogue).toHaveBeenCalledTimes(1)
    expect(loadedDialogue('hello')).toBeUndefined()
  })

  it('adds and changes speakers; an emptied field is left out', async () => {
    const id = addSpeaker('May')
    editSpeaker(id, { color: '#ff0000', folder: 'town' })
    editSpeaker(id, { color: '' })
    await flushTexts()
    expect(getTextProject().speakers[1]).toEqual({ id: 'may', name: 'May', folder: 'town' })
    expect(api.saveSpeakers).toHaveBeenCalledTimes(1)
  })

  it('a portrait follows its graphic', () => {
    editSpeaker('oak', { portrait: 'faces/oak.png' })
    movePortraits([{ from: 'faces/oak.png', to: 'people/oak.png' }])
    expect(getTextProject().speakers[0].portrait).toBe('people/oak.png')
  })

  it('translates a text, takes it out again, and carries it along when the words change', async () => {
    translateText('de', { key: 'No', source: 'No' }, 'Nein')
    expect(getTextProject().translations.de.No.text).toBe('Nein')
    carryTranslations(inlineKey('No'), inlineKey('No!'))
    expect(getTextProject().translations.de['No!']).toEqual({ text: 'Nein', from: 'No' })
    translateText('de', { key: 'No', source: 'No' }, '')
    expect(getTextProject().translations.de.No).toBeUndefined()
    await flushTexts()
    expect(api.saveTranslations.mock.calls).toMatchObject([['de', { version: 1, texts: { Yes: 'Ja' } }]])
  })
})
