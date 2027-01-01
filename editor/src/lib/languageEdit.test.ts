import { expect, it } from 'vitest'
import { languageProblem, readLanguage, writeIn } from './languageEdit'

it('reads a language by its name, its code, or both', () => {
  expect(readLanguage('deutsch')).toEqual({ id: 'de', name: 'Deutsch' })
  expect(readLanguage('FR')).toEqual({ id: 'fr', name: 'Français' })
  expect(readLanguage('ca Català nou')).toEqual({ id: 'ca', name: 'Català nou' })
  expect(readLanguage('Klingon!')).toBeNull()
  expect(readLanguage('')).toBeNull()
})

it('says why one cannot be added', () => {
  expect(languageProblem([{ id: 'en', name: 'English' }], 'English')).toMatch(/already/)
  expect(languageProblem([{ id: 'en', name: 'English' }], 'nonsense words')).toMatch(/type its code/)
  expect(languageProblem([{ id: 'en', name: 'English' }], 'Deutsch')).toBeNull()
})

it('another first language takes the place of the first', () => {
  const [en, de, fr] = [{ id: 'en', name: 'English' }, { id: 'de', name: 'Deutsch' }, { id: 'fr', name: 'Français' }]
  expect(writeIn([en, de, fr], de)).toEqual([de, fr])
  expect(writeIn([en], fr)).toEqual([fr])
})
