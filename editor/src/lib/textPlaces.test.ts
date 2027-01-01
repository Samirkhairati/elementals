import { afterEach, beforeEach, expect, it } from 'vitest'
import { carryCommandTexts, inlineEntry } from './textPlaces'
import { getTextProject, resetTexts } from './textProject'

beforeEach(() => resetTexts({ loaded: true, translations: { de: { Hi: { text: 'Hallo' }, Yes: { text: 'Ja' } } } }))
afterEach(() => resetTexts())
const de = () => getTextProject().translations.de

it('a changed text takes its translation along, to be checked', () => {
  carryCommandTexts('showText', { text: 'Hi', speaker: '' }, { text: 'Hi there', speaker: '' })
  expect(de()['Hi there']).toEqual({ text: 'Hallo', from: 'Hi' })
  carryCommandTexts('showChoices', { options: [{ id: 'a', label: 'Yes' }] }, { options: [{ id: 'a', label: 'Yes!' }] })
  expect(de()['Yes!'].text).toBe('Ja')
})

it('a text added or taken out does not', () => {
  carryCommandTexts('showText', { text: 'Hi', speaker: '' }, { text: 'Hi', speaker: 'May' })
  carryCommandTexts('showText', { text: 'Hi' }, { text: '' })
  expect(Object.keys(de())).toEqual(['Hi', 'Yes'])
})

it('an entry has the note in its key, a speaker has not', () => {
  const field = (kind: 'textarea' | 'speaker') => ({ kind, translate: true })
  expect(inlineEntry(field('textarea'), { context: 'side' }, 'Right')?.key).toBe('side\u0004Right')
  expect(inlineEntry(field('speaker'), { context: 'side' }, ' May ')).toEqual({ key: 'May', source: 'May' })
  expect(inlineEntry(field('textarea'), {}, '...')).toBeNull()
  expect(inlineEntry({ kind: 'textarea' }, {}, 'Hi')).toBeNull()
})
