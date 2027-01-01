// The language the dialogues and the event editor's texts are shown and written in: the author's own, or a translation. One
// choice for the whole editor (components/editor/text/LanguageSwitch.tsx), not kept: the editor starts in the author's.

import { useSyncExternalStore } from 'react'
import { useGameLanguages } from '@/lib/gameView'

let picked = ''
const listeners = new Set<() => void>()

export function setTextLanguage(language: string): void {
  if (language === picked) return
  picked = language
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The language texts are translated into just now; '' = the author's own is shown. */
export function useTextLanguage(): string {
  const languages = useGameLanguages()
  const language = useSyncExternalStore(subscribe, () => picked)
  return languages.slice(1).some((l) => l.id === language) ? language : ''
}
