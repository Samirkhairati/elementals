// Changes to the list of the game's languages (Game Settings › Languages; the first is the one the author writes in). Pure.

import { COMMON_LANGUAGES, isLanguageId, type Language } from '../../../shared/text/languages'

/** A language from what was typed or picked: a common one's name or code, else `code Name` (`ja 日本語`). Null when it is neither. */
export function readLanguage(typed: string): Language | null {
  const text = typed.trim()
  const known = COMMON_LANGUAGES.find((l) => l.name.toLowerCase() === text.toLowerCase() || l.id === text.toLowerCase())
  if (known) return { ...known }
  const [code, ...name] = text.split(/\s+/)
  const id = code.toLowerCase()
  return isLanguageId(id) ? { id, name: name.join(' ') || id } : null
}

/** Why a language cannot be added, or null. */
export function languageProblem(languages: readonly Language[], typed: string): string | null {
  const l = readLanguage(typed)
  if (!l) return 'Pick a language, or type its code and name: "ca Català".'
  return languages.some((o) => o.id === l.id) ? `${l.name} is in the list already.` : null
}

/** Another language is the one the author writes in; one that was a translation moves up. */
export const writeIn = (languages: readonly Language[], l: Language): Language[] => [l, ...languages.slice(1).filter((o) => o.id !== l.id)]
