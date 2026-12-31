import { useMemo, useState } from 'react'
import { Copy, MessageSquareText, Trash2 } from 'lucide-react'
import { speakerName } from '../../../../../shared/text/dialogues'
import { addDialogue, editDialogue, removeDialogue, useTexts } from '@/lib/textProject'
import { dialogueUses, useTextDocuments, type TextUse } from '@/lib/textUses'
import { DialogueEditor } from '../text/DialogueEditor'
import { DraftText, IconButton } from '../events/primitives'
import { Field } from '../ui/controls'
import { InlineConfirm } from '../ui/InlineConfirm'
import { DetailPage, EmptyDetail } from './parts'
import { FolderedTree, NewRecordForm } from './FolderedTree'
import { UsesSection, type UseRow } from './ReferencesSection'
import type { TableProps } from './shared'
import type { DatabaseData } from './useDatabaseData'

export const rowsOfUses = (uses: readonly TextUse[] | undefined): UseRow[] =>
  (uses ?? []).map((u) => ({ key: u.label, label: u.label, ...(u.dialogue ? { kind: 'dialogue' as const, id: u.dialogue } : u.scene ? { kind: 'map' as const, id: u.scene } : { kind: 'other' as const }) }))

/** What a list of the text tables says before and beside its records: a failed save, files that could not be read. */
export function TextProblems() {
  const { error, warnings } = useTexts()
  if (!error && warnings.length === 0) return null
  return (
    <ul className="mb-2 text-[11px] text-amber-400" role="status">
      {error && <li>Could not save or load: {error}</li>}
      {warnings.map((w) => <li key={w.file}>{w.file}: {w.error}</li>)}
    </ul>
  )
}

export function DialoguesToolbar({ onSelect }: { onSelect: (id: string) => void }) {
  return <NewRecordForm noun="dialogue" title="A folder can be typed before the name: town/Old man" onAdd={(name) => onSelect(addDialogue(name))} />
}

export function DialoguesBrowser({ query, selected, onSelect }: TableProps) {
  const { dialogues, speakers, loaded } = useTexts()
  const q = query.trim().toLowerCase()
  // What is said is searched too: often that is what one remembers.
  const shown = useMemo(
    () => dialogues.filter((d) => !q || [d.name, d.id, d.folder ?? '', ...d.lines.flatMap((l) => [l.text, speakerName(speakers, l.speaker)]), ...d.choices.map((c) => c.label)].some((t) => t.toLowerCase().includes(q))),
    [dialogues, speakers, q],
  )
  return (
    <>
      <TextProblems />
      {shown.length === 0 ? (
        <p className="ed-hint p-3">{!loaded ? 'Loading…' : dialogues.length === 0 ? 'No dialogues yet.' : `Nothing matches “${query}”.`}</p>
      ) : (
        <FolderedTree
          storeKey="dialogues"
          records={shown}
          selected={selected}
          onSelect={onSelect}
          forceOpen={!!q}
          icon={() => <MessageSquareText className="h-3.5 w-3.5 shrink-0 text-sky-400" />}
          trailing={(d) => <span className="ed-mono text-ed-label text-muted-foreground" title="Lines">{d.lines.length}</span>}
        />
      )}
    </>
  )
}

export function DialogueDetail({ data, id, onSelect }: { data: DatabaseData; id: string; onSelect?: (id: string) => void }) {
  const { dialogues } = useTexts()
  const documents = useTextDocuments(data.mapFiles)
  const uses = useMemo(() => dialogueUses(documents), [documents])
  const [confirming, setConfirming] = useState('')
  const dialogue = dialogues.find((d) => d.id === id)
  if (!dialogue) return <EmptyDetail>Pick a dialogue on the left, or add one.</EmptyDetail>
  const used = uses.get(id) ?? []
  const folders = [...new Set(dialogues.flatMap((d) => (d.folder ? [d.folder] : [])))].sort()
  const remove = () => {
    setConfirming('')
    void removeDialogue(id)
    onSelect?.('')
  }
  return (
    <DetailPage data-testid="dialogue-detail" page={id}>
      <div className="flex max-w-2xl flex-col gap-4">
        <div>
          <div className="flex items-center gap-2">
            <DraftText key={id} aria-label="Dialogue name" value={dialogue.name} onCommit={(name) => name.trim() && editDialogue(id, (d) => ({ ...d, name: name.trim() }))} className="text-ed-title" />
            <IconButton title="Duplicate this dialogue" onClick={() => onSelect?.(addDialogue(`${dialogue.name.replaceAll('/', ' ')} copy`, structuredClone({ folder: dialogue.folder, lines: dialogue.lines, choices: dialogue.choices, play: dialogue.play, cancel: dialogue.cancel })))}>
              <Copy className="h-3.5 w-3.5" />
            </IconButton>
            <IconButton title="Delete this dialogue" danger onClick={() => (used.length > 0 || dialogue.lines.some((l) => l.text) ? setConfirming(id) : remove())}>
              <Trash2 className="h-3.5 w-3.5" />
            </IconButton>
          </div>
          <p className="ed-mono mt-1 text-ed-label text-muted-foreground" title="The id events, scripts and translations use. It never changes.">{dialogue.id}</p>
        </div>
        {confirming === id && (
          <InlineConfirm label={`Delete ${dialogue.name}?`} confirmLabel={used.length > 0 ? 'Delete anyway' : 'Delete'} onConfirm={remove} onCancel={() => setConfirming('')}>
            {used.length > 0
              ? `It is played in ${used.length} ${used.length === 1 ? 'place' : 'places'} (${used.slice(0, 3).map((u) => u.label).join(', ')}${used.length > 3 ? ' …' : ''}). Nothing will be said there, and the paths of its choices are not taken.`
              : 'No event plays it. A script may, by its id.'}
          </InlineConfirm>
        )}
        <Field label="Folder" htmlFor="dialogue-folder">
          <DraftText key={id} id="dialogue-folder" value={dialogue.folder ?? ''} placeholder="None" suggestions={folders} onCommit={(folder) => editDialogue(id, (d) => ({ ...d, folder: folder.split('/').map((p) => p.trim()).filter(Boolean).join('/') || undefined }))} />
        </Field>
        <DialogueEditor key={id} dialogue={dialogue} images={data.sprites.images} />
        <UsesSection rows={rowsOfUses(used)} empty="No event plays it yet. Add a Show Dialogue node to one." />
      </div>
    </DetailPage>
  )
}
