// The sounds of steps (Database › Audio with no sound picked): per kind of ground (the tiles' `ground` data), and on
// everything else. One of the sounds is picked at random for each step.

import { useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { setFootsteps, useAudioProject } from '@/lib/audioProject'
import { leafOfId } from '@/lib/assetOps'
import { groundValues } from '@/lib/groundKinds'
import { nodesOfMap } from '../../../../../shared/sceneTreeMigrate'
import { terrainKindNames } from '../../../../../shared/terrain'
import { PlayButton, SoundPicker } from '../audio/SoundPicker'
import { Card, EdButton, IconButton } from '../ui/controls'
import { SuggestInput } from '../ui/fields'
import { DetailHeader, DetailPage } from './parts'
import type { DatabaseData } from './useDatabaseData'

const FIRST = ['steps', 'footsteps']

export function FootstepsEditor({ data }: { data: DatabaseData }) {
  const { file, sounds } = useAudioProject()
  const { kinds, other } = file.footsteps
  const [name, setName] = useState('')
  const known = useMemo(() => {
    const out = new Set(groundValues(data.tilesets))
    for (const m of data.documents) for (const k of terrainKindNames(nodesOfMap(m as never))) out.add(k)
    return [...out].sort((a, b) => a.localeCompare(b))
  }, [data.tilesets, data.documents])
  const has = (kind: string) => Object.keys(kinds).some((k) => k.toLowerCase() === kind.trim().toLowerCase())
  const add = (kind: string) => {
    if (kind.trim() === '' || has(kind)) return
    setFootsteps({ kinds: { ...kinds, [kind.trim()]: [] }, other })
    setName('')
  }
  const setKind = (kind: string, list: string[] | null) => {
    const { [kind]: _old, ...rest } = kinds
    void _old
    setFootsteps({ kinds: list ? { ...kinds, [kind]: list } : rest, other })
  }
  const missing = (id: string) => !sounds.some((s) => s.id === id)

  return (
    <DetailPage data-testid="footsteps">
      <DetailHeader title="Footsteps" meta="Pick a sound on the left to set it up, or choose here what steps sound like." />
      <div className="flex max-w-xl flex-col gap-3">
        <StepCard title="Any other ground" info="Steps on ground that has no row of its own below. Leave it empty for silent steps." list={other} missing={missing} onChange={(list) => setFootsteps({ kinds, other: list })} />
        {Object.entries(kinds).map(([kind, list]) => (
          <StepCard key={kind} title={kind} list={list} missing={missing} onChange={(next) => setKind(kind, next)} onRemove={() => setKind(kind, null)} />
        ))}
        <div className="flex items-center gap-2">
          <SuggestInput className="ed-input flex-1" aria-label="Kind of ground" placeholder="Kind of ground (grass, sand, wood…)" value={name} onValueChange={setName} suggestions={known.filter((k) => !has(k))} onPick={add} onKeyDown={(e) => { if (e.key === 'Enter' && !e.defaultPrevented) add(name) }} />
          <EdButton size="sm" disabled={name.trim() === '' || has(name)} onClick={() => add(name)}><Plus /> Add ground</EdButton>
        </div>
      </div>
    </DetailPage>
  )
}

function StepCard({ title, info, list, missing, onChange, onRemove }: { title: string; info?: string; list: readonly string[]; missing: (id: string) => boolean; onChange: (list: string[]) => void; onRemove?: () => void }) {
  return (
    <Card title={title} info={info ?? 'The ground is what the tile’s Ground data says (Database › Tilesets). One of the sounds is picked at random for each step; none = silent here.'} summary={list.length === 0 ? 'silent' : undefined} actions={onRemove && <IconButton aria-label={`Remove ${title}`} title="Steps here sound like on any other ground again" onClick={onRemove}><X /></IconButton>}>
      {list.length > 0 && (
        <ul aria-label={`Steps on ${title}`} className="flex flex-wrap gap-1">
          {list.map((id) => (
            <li key={id} className={`flex items-center gap-0.5 rounded-sm border border-border/70 bg-muted/40 pl-1.5 text-ed-label ${missing(id) ? 'text-destructive' : ''}`} title={missing(id) ? `There is no sound “${id}”` : id}>
              {leafOfId(id)}
              <PlayButton id={id} />
              <IconButton aria-label={`Remove ${id}`} title="Take it out" onClick={() => onChange(list.filter((x) => x !== id))}><X /></IconButton>
            </li>
          ))}
        </ul>
      )}
      <SoundPicker value="" label={`Add a step on ${title}`} placeholder="Add a sound…" first={FIRST} onChange={(id) => { if (!list.includes(id)) onChange([...list, id]) }} />
    </Card>
  )
}
