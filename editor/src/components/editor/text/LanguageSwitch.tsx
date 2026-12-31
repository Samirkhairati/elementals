import { Languages } from 'lucide-react'
import { useGameLanguages } from '@/lib/gameView'
import { setTextLanguage, useTextLanguage } from '@/lib/textLanguage'
import { Select } from '../ui/fields'

/** Which language texts are shown and written in: your own, or a translation. Nothing while the game has one language. */
export function LanguageSwitch({ className }: { className?: string }) {
  const languages = useGameLanguages()
  const language = useTextLanguage()
  if (languages.length < 2) return null
  return (
    <span className="inline-flex shrink-0 items-center gap-1" title="The language texts are shown and written in">
      <Languages className="h-3.5 w-3.5 text-muted-foreground" />
      <Select aria-label="Language of the texts" className={className ?? 'w-32'} value={language} options={languages.map((l, i) => ({ value: i === 0 ? '' : l.id, label: l.name }))} onChange={setTextLanguage} />
    </span>
  )
}
