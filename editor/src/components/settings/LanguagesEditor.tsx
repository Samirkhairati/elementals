import { useState } from 'react'
import { ArrowRight, Plus, Trash2 } from 'lucide-react'
import { EdButton, Field, IconButton, InfoTip, TextField } from '@/components/editor/ui/controls'
import { Select, SuggestInput } from '@/components/editor/ui/fields'
import { InlineConfirm } from '@/components/editor/ui/InlineConfirm'
import { languageProblem, readLanguage, writeIn } from '@/lib/languageEdit'
import { openDatabaseRecord } from '@/lib/openDatabase'
import { useTexts } from '@/lib/textProject'
import { COMMON_LANGUAGES, type Language } from '../../../../shared/text/languages'

/** Game Settings › Languages: the one the author writes in, and those the game is translated into. */
export function LanguagesEditor({ languages, onChange, info }: { languages: readonly Language[]; onChange: (next: Language[]) => void; info?: string }) {
  const { translations } = useTexts()
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [removing, setRemoving] = useState('')
  const [own, ...others] = languages
  const translated = (id: string) => Object.keys(translations[id] ?? {}).length

  const add = (typed: string) => {
    const why = languageProblem(languages, typed)
    setProblem(typed.trim() ? why : null)
    const l = why ? null : readLanguage(typed)
    if (!l) return
    onChange([...languages, l])
    setDraft('')
  }
  const remove = (id: string) => {
    setRemoving('')
    onChange(languages.filter((l) => l.id !== id))
  }

  return (
    <div className="space-y-1.5" data-testid="languages">
      <Field label="You write in" info={info} htmlFor="own-language">
        <Select
          id="own-language"
          className="w-48"
          value={own.id}
          options={[...COMMON_LANGUAGES, ...languages.filter((l) => !COMMON_LANGUAGES.some((c) => c.id === l.id))].map((l) => ({ value: l.id, label: l.name }))}
          onChange={(id) => {
            const l = languages.find((o) => o.id === id) ?? readLanguage(id)
            if (l) onChange(writeIn(languages, l))
          }}
        />
      </Field>
      {others.length > 0 && (
        <ul className="divide-y rounded-md border" aria-label="Translated into">
          {others.map((l) => (
            <li key={l.id} className="px-2 py-1" data-testid={`language-${l.id}`}>
              <div className="flex items-center gap-2">
                <TextField aria-label={`Name of ${l.id}`} className="h-6 w-40" value={l.name} onCommit={(name) => name.trim() && onChange(languages.map((o) => (o.id === l.id ? { ...o, name: name.trim() } : o)))} />
                <code className="text-muted-foreground">{l.id}</code>
                <span className="ml-auto text-muted-foreground">{translated(l.id)} translated</span>
                <IconButton tone="danger" aria-label={`Remove ${l.name}`} title="Remove this language" onClick={() => (translated(l.id) > 0 ? setRemoving(l.id) : remove(l.id))}>
                  <Trash2 />
                </IconButton>
              </div>
              {removing === l.id && (
                <InlineConfirm label={`Remove ${l.name}?`} confirmLabel="Remove" onConfirm={() => remove(l.id)} onCancel={() => setRemoving('')} className="my-1">
                  Players cannot pick it any more. Its {translated(l.id)} translations stay in the project and are back when you add it again.
                </InlineConfirm>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          add(draft)
        }}
      >
        <SuggestInput
          aria-label="New language"
          className="ed-input h-6 w-48"
          placeholder="Translate into…"
          value={draft}
          onValueChange={(v) => {
            setDraft(v)
            setProblem(null)
          }}
          suggestions={COMMON_LANGUAGES.filter((l) => !languages.some((o) => o.id === l.id)).map((l) => l.name)}
          onPick={add}
        />
        <EdButton type="submit" size="sm"><Plus /> Add language</EdButton>
        <InfoTip label="Other languages">One that is not offered: type its code and its name, “ca Català”. The names are what the player picks from in the game menu.</InfoTip>
        {others.length > 0 && (
          <EdButton size="sm" className="ml-auto" title="Database › Translations" onClick={() => openDatabaseRecord('translations', '')}>Translations <ArrowRight /></EdButton>
        )}
      </form>
      {problem ? <p className="text-destructive" role="alert">{problem}</p> : null}
    </div>
  )
}
