import { useMemo, useState } from 'react'
import { Trash2, UserRound, X } from 'lucide-react'
import { speakerKey } from '../../../../../shared/text/languages'
import { useGameLanguages } from '@/lib/gameView'
import { addSpeaker, editSpeaker, removeSpeaker, useTexts } from '@/lib/textProject'
import { speakerUses, useTextDocuments } from '@/lib/textUses'
import { DraftText, IconButton } from '../events/primitives'
import { TextBoxPreview } from '../text/TextBoxPreview'
import { TranslationField } from '../text/TranslationField'
import { Field } from '../ui/controls'
import { ColorField } from '../ui/fields'
import { InlineConfirm } from '../ui/InlineConfirm'
import { ImageThumb } from './browse'
import { GraphicField } from './characters/GraphicField'
import { TextProblems, rowsOfUses } from './DialoguesTable'
import { FolderedTree, NewRecordForm } from './FolderedTree'
import { DetailPage, DetailSection, EmptyDetail } from './parts'
import { UsesSection } from './ReferencesSection'
import type { TableProps } from './shared'
import type { DatabaseData } from './useDatabaseData'

export function SpeakersToolbar({ onSelect }: { onSelect: (id: string) => void }) {
  return <NewRecordForm noun="speaker" title="A folder can be typed before the name: town/Oak" onAdd={(name) => onSelect(addSpeaker(name))} />
}

export function SpeakersBrowser({ data, query, selected, onSelect }: TableProps) {
  const { speakers, loaded } = useTexts()
  const q = query.trim().toLowerCase()
  const shown = speakers.filter((s) => !q || [s.name, s.id, s.folder ?? ''].some((t) => t.toLowerCase().includes(q)))
  return (
    <>
      <TextProblems />
      {shown.length === 0 ? (
        <p className="ed-hint p-3">{!loaded ? 'Loading…' : speakers.length === 0 ? 'No speakers yet.' : `Nothing matches “${query}”.`}</p>
      ) : (
        <FolderedTree
          storeKey="speakers"
          records={shown}
          selected={selected}
          onSelect={onSelect}
          forceOpen={!!q}
          icon={(s) => (s.portrait ? <ImageThumb url={data.sprites.images[s.portrait]} size={20} /> : <UserRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" style={s.color ? { color: s.color } : undefined} />)}
        />
      )}
    </>
  )
}

export function SpeakerDetail({ data, id, onSelect }: { data: DatabaseData; id: string; onSelect?: (id: string) => void }) {
  const { speakers, dialogues, translations } = useTexts()
  const languages = useGameLanguages()
  const documents = useTextDocuments(data.mapFiles)
  const uses = useMemo(() => speakerUses(speakers, dialogues, documents), [speakers, dialogues, documents])
  const [confirming, setConfirming] = useState('')
  const speaker = speakers.find((s) => s.id === id)
  if (!speaker) return <EmptyDetail>Pick a speaker on the left, or add one.</EmptyDetail>
  const used = uses.get(id) ?? []
  const folders = [...new Set(speakers.flatMap((s) => (s.folder ? [s.folder] : [])))].sort()
  const remove = () => {
    setConfirming('')
    removeSpeaker(id)
    onSelect?.('')
  }
  return (
    <DetailPage data-testid="speaker-detail" page={id}>
      <div key={id} className="flex max-w-xl flex-col gap-4">
        <div>
          <div className="flex items-center gap-2">
            <DraftText aria-label="Speaker name" value={speaker.name} onCommit={(name) => name.trim() && editSpeaker(id, { name: name.trim() })} className="text-ed-title" />
            <IconButton title="Delete this speaker" danger onClick={() => (used.length > 0 ? setConfirming(id) : remove())}>
              <Trash2 className="h-3.5 w-3.5" />
            </IconButton>
          </div>
          <p className="ed-mono mt-1 text-ed-label text-muted-foreground" title="The id lines use. It never changes.">{speaker.id}</p>
        </div>
        {confirming === id && (
          <InlineConfirm label={`Delete ${speaker.name}?`} onConfirm={remove} onCancel={() => setConfirming('')}>
            {`${used.length} ${used.length === 1 ? 'place names' : 'places name'} it (${used.slice(0, 3).map((u) => u.label).join(', ')}${used.length > 3 ? ' …' : ''}). The box will show “${speaker.id}” there, without a portrait.`}
          </InlineConfirm>
        )}
        <div className="flex flex-col gap-1">
          <Field label="Folder" htmlFor="speaker-folder">
            <DraftText id="speaker-folder" value={speaker.folder ?? ''} placeholder="None" suggestions={folders} onCommit={(folder) => editSpeaker(id, { folder })} />
          </Field>
          <Field label="Name colour">
            <ColorField aria-label="Name colour" className="w-32" allowEmpty value={speaker.color ?? ''} onChange={(color) => editSpeaker(id, { color })} />
          </Field>
          <Field label="Portrait" info="A picture from Database › Graphics, shown square at the left of the text box.">
            <GraphicField aria-label="Portrait" value={speaker.portrait ?? ''} onChange={(portrait) => editSpeaker(id, { portrait })} graphics={data.sprites.graphics} images={data.sprites.images} missing={!data.sprites.loading && !!speaker.portrait && !data.sprites.images[speaker.portrait]} />
            {speaker.portrait && (
              <IconButton title="No portrait" onClick={() => editSpeaker(id, { portrait: '' })}>
                <X className="h-3.5 w-3.5" />
              </IconButton>
            )}
          </Field>
        </div>
        <TextBoxPreview text="This is how a line of mine looks." speaker={speaker} speakerText={speaker.name} images={data.sprites.images} />
        {languages.length > 1 && (
          <DetailSection title="Name in other languages">
            {languages.slice(1).map((l) => (
              <Field key={l.id} label={l.name}>
                <div className="w-full"><TranslationField language={l.id} textKey={speakerKey(id)} source={speaker.name} value={translations[l.id]?.[speakerKey(id)]} label={`Name in ${l.name}`} /></div>
              </Field>
            ))}
          </DetailSection>
        )}
        <UsesSection rows={rowsOfUses(used)} empty="Nothing names it yet." />
      </div>
    </DetailPage>
  )
}
