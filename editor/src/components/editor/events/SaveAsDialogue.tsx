import { useState } from 'react'
import { MessagesSquare } from 'lucide-react'
import type { EventGraph, GraphNode } from '../../../../../shared/engine/types'
import { addDialogue } from '@/lib/textProject'
import { adoptTranslations } from '@/lib/textPlaces'
import { replaceRun, textRun, textsOfRun } from '@/lib/textToDialogue'
import { useEventEnv } from './eventEnv'
import { inputClass, SmallButton } from './primitives'

const note = (n: GraphNode): string => (typeof n.params.context === 'string' ? n.params.context : '')

/** The form opens at the end of a panel that scrolls. */
const intoView = (el: HTMLElement | null): void => el?.scrollIntoView?.({ block: 'nearest' })

/** Under a Show Text (or the choices after one): puts what is said into a dialogue of the database, played here in its place. */
export function SaveAsDialogue({ graph, nodeId, onChange }: { graph: EventGraph; nodeId: string; onChange: (graph: EventGraph, select?: string | null) => void }) {
  const env = useEventEnv()
  const [name, setName] = useState<string | null>(null)
  const [alone, setAlone] = useState(false)
  const all = textRun(graph, nodeId)
  const one = all.filter((n) => n.id === nodeId && n.type === 'showText')
  const run = alone && one.length > 0 ? one : all
  const texts = textsOfRun(run)
  if (!texts.lines.some((l) => l.text.trim())) return null
  if (name === null) {
    return (
      <SmallButton className="mt-2" title="Keeps it under a name in Database › Dialogues, to use it in other events and find it for translating" onClick={() => setName(env.entityName ?? '')}>
        <MessagesSquare className="h-3 w-3" /> Save as Dialogue…
      </SmallButton>
    )
  }
  const save = () => {
    if (!name.trim()) return
    const id = addDialogue(name, texts)
    const choices = run.find((n) => n.type === 'showChoices')
    adoptTranslations(id, texts, { lines: run.filter((n) => n.type === 'showText').map(note), choices: choices && note(choices) })
    onChange(replaceRun(graph, run, id), run[0].id)
  }
  const said = `${texts.lines.length} ${texts.lines.length === 1 ? 'text' : 'texts'}${texts.choices.length > 0 ? ' and the choices' : ''}`
  return (
    <form
      ref={intoView}
      className="mt-2 space-y-1.5 rounded border border-border bg-background/40 p-2"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <input
        autoFocus
        className={inputClass}
        aria-label="Dialogue name"
        placeholder="Name (town/Old man)"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.stopPropagation()
          setName(null)
        }}
      />
      {all.length > 1 && one.length > 0 && (
        <div className="ed-seg" role="radiogroup" aria-label="What to save">
          <button type="button" role="radio" aria-checked={!alone} data-active={!alone ? 'true' : undefined} title="One after the other in this event" onClick={() => setAlone(false)}>All {all.length} in a row</button>
          <button type="button" role="radio" aria-checked={alone} data-active={alone ? 'true' : undefined} onClick={() => setAlone(true)}>Only this one</button>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">One Show Dialogue takes the place of {said}.</p>
      <div className="flex gap-1">
        <SmallButton type="submit" variant="primary" disabled={!name.trim()}>Save</SmallButton>
        <SmallButton onClick={() => setName(null)}>Cancel</SmallButton>
      </div>
    </form>
  )
}
