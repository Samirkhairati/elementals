// Database › Audio: the project's music and sounds. The list with folders on the left (hear, move, rename, delete), on the
// right the picked sound: its waveform with the loop points, what it is (group, volume, loop, pitch, how many at once) and who
// plays it. With none picked: the footsteps.

import { useCallback, useEffect, useState } from 'react'
import { Copy, Footprints, Pencil, Play, Replace, Square, Trash2 } from 'lucide-react'
import { PITCH_VARY_MAX, SOUND_GROUPS, SOUND_GROUP_LABELS, SOUND_LIMIT_MAX, SOUND_VOLUME_MAX, defaultSoundDef, type SoundDef } from '../../../../../shared/audio'
import { folderOfId, joinId, leafOfId } from '@/lib/assetOps'
import { setSoundDef, soundDefIn } from '@/lib/audioProject'
import { formatBytes } from '@/lib/databaseModel'
import type { LibraryItem } from '@/lib/libraryTree'
import { loadSoundBuffer, stopPreview, togglePreview, updatePreview, useSoundPreview } from '@/lib/soundPreview'
import { PlayDot } from '../audio/SoundPicker'
import { Waveform, secondsText } from '../audio/Waveform'
import { Badge, Card, EdButton, Field, NumberField, ResetButton, Segmented, SliderNumber, Toggle } from '../ui/controls'
import { FootstepsEditor } from './FootstepsEditor'
import { ChangeDialog, DeleteDialog } from './LibraryDialogs'
import { LibraryTable, NewFolder } from './LibraryTable'
import { LibraryToolbar } from './LibraryToolbar'
import { ReferencesSection } from './ReferencesSection'
import { StatusLine } from './StatusLine'
import { useAudioLibrary } from './audioActions'
import type { Outcome } from './libraryActions'
import { pickCandidates } from './importFlow'
import { DetailHeader, DetailPage, DetailSection, EmptyDetail } from './parts'
import type { LibraryControls, TableProps } from './shared'
import type { DatabaseData } from './useDatabaseData'

const UNUSED = 'Nothing in the project plays this sound (a script may, by its name)'
const USERS = 'Maps, events, sprites and settings'

export function AudioBrowser({ data, ...table }: TableProps) {
  const { actions, used, project } = useAudioLibrary(data, true)
  const thumb = useCallback((item: LibraryItem) => <PlayDot id={item.key} />, [])
  return (
    <>
      {project.error && <p role="alert" className="px-1 pb-1 text-destructive">{project.error}</p>}
      <LibraryTable {...table} mode="list" actions={actions} used={used} thumb={thumb} hint={() => null} users={USERS} unusedTitle={UNUSED} emptyText={project.loaded ? 'No sounds yet. Import some, or drop them here.' : 'Loading…'} />
    </>
  )
}

/** Toolbar above the list: import, a folder, the footsteps. */
export function AudioToolbar({ data, onSelect, library }: { data: DatabaseData; onSelect: (id: string) => void; library?: LibraryControls }) {
  const { actions } = useAudioLibrary(data)
  return (
    <LibraryToolbar
      library={library}
      noun="sound"
      info={
        <>
          Import copies sound files into the project (OGG, WebM, M4A, MP3, WAV, FLAC): pick several, a whole folder, or drag them onto the list. OGG is the best choice: MP3 has a short gap when it loops. The top folder says what a sound is until you change it: <code>music</code> and <code>ambience</code> repeat, <code>voices</code> have their own volume, everything else is a sound effect. Rename and move sounds freely: everything that plays them follows.
        </>
      }
      newFolder={(onClose, parent) => <NewFolder parent={parent} actions={actions} onDone={() => undefined} onClose={onClose} />}
    >
      <EdButton size="sm" title="Which sounds the player's and the characters' steps make on each kind of ground" onClick={() => onSelect('')}><Footprints /> Footsteps</EdButton>
    </LibraryToolbar>
  )
}

function useBuffer(id: string, version: string) {
  const [state, setState] = useState<{ key: string; buffer?: AudioBuffer; error?: string }>({ key: '' })
  const key = `${id}@${version}`
  useEffect(() => {
    let alive = true
    loadSoundBuffer(id).then(
      (buffer) => alive && setState({ key, buffer }),
      (e: unknown) => alive && setState({ key, error: e instanceof Error && e.message ? e.message : 'This file could not be read as a sound' }),
    )
    return () => { alive = false }
  }, [id, key])
  return state.key === key ? state : { key }
}

export function AudioDetail({ data, id, onSelect }: { data: DatabaseData; id: string; tab?: string; onSelect?: (id: string) => void }) {
  const { project } = useAudioLibrary(data)
  if (id === '') return <FootstepsEditor data={data} />
  const sound = project.sounds.find((s) => s.id === id)
  if (!sound) return <EmptyDetail>{project.loaded ? `There is no sound “${id}”.` : 'Loading…'}</EmptyDetail>
  return <SoundDetail key={id} data={data} id={id} onSelect={onSelect} />
}

function SoundDetail({ data, id, onSelect }: { data: DatabaseData; id: string; onSelect?: (id: string) => void }) {
  const { project, refs, actions } = useAudioLibrary(data)
  const sound = project.sounds.find((s) => s.id === id)!
  const def = soundDefIn(project, id)
  const base = defaultSoundDef(id)
  const preview = useSoundPreview()
  const uses = refs[id] ?? []
  const file = sound.files[0]
  const { buffer, error } = useBuffer(id, `${file.ext}${file.mtimeMs}`)
  const [copied, setCopied] = useState(false)
  const [dialog, setDialog] = useState<'change' | 'delete' | { replace: string; fileName: string } | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  // Another sound (or page) was opened: this one stops.
  useEffect(() => stopPreview, [])

  const change = (patch: Partial<SoundDef>) => {
    setSoundDef(id, patch)
    updatePreview(id, { ...def, ...patch })
  }
  const reset = (...keys: (keyof SoundDef)[]) => (keys.some((k) => def[k] !== base[k]) ? <ResetButton name={keys[0] === 'loopStart' ? 'the loop points' : keys[0]} onReset={() => change(Object.fromEntries(keys.map((k) => [k, base[k]])))} /> : null)
  const pickReplacement = async () => {
    const r = await pickCandidates('sounds')
    if (r.ok && r.candidates[0]) setDialog({ replace: r.candidates[0].path, fileName: r.candidates[0].fileName })
    else if (!r.ok && !r.canceled) setOutcome({ ok: false, error: r.error, message: '' })
  }
  const playing = preview.id === id

  return (
    <DetailPage data-testid="sound-detail">
      <DetailHeader
        title={leafOfId(id)}
        badges={uses.length === 0 && <Badge title={UNUSED}>unused</Badge>}
        meta={
          <>
            <span>{sound.files.map((f) => `${f.ext.toUpperCase()} ${formatBytes(f.bytes)}`).join(', ')}{buffer ? ` · ${secondsText(buffer.duration)} · ${buffer.numberOfChannels === 1 ? 'mono' : 'stereo'}` : ''}</span>
            <span className="inline-flex items-center gap-0.5">
              <code>{copied ? 'copied' : id}</code>
              <button type="button" className="ed-iconbtn" title="Copy the sound's name (scripts play it by this)" aria-label="Copy sound name" onClick={() => { void navigator.clipboard?.writeText(id); setCopied(true) }}><Copy /></button>
            </span>
          </>
        }
        actions={
          <>
            <EdButton size="sm" onClick={() => void pickReplacement()} title="Put another file in its place; the name stays, so everything that plays it plays the new one"><Replace /> Replace…</EdButton>
            <EdButton size="sm" onClick={() => setDialog('change')}><Pencil /> Rename…</EdButton>
            <EdButton size="sm" variant="danger" onClick={() => setDialog('delete')}><Trash2 /> Delete</EdButton>
          </>
        }
      />
      <StatusLine outcome={outcome} />

      <DetailSection title="Sound" actions={<EdButton size="sm" variant="primary" disabled={!buffer} onClick={() => togglePreview(id)}>{playing ? <Square /> : <Play />} {playing ? 'Stop' : 'Play'}</EdButton>}>
        {error ? <p role="alert" className="text-destructive">{error}</p> : buffer ? <Waveform id={id} buffer={buffer} def={def} onLoop={change} /> : <div className="ed-hint flex h-[122px] items-center justify-center rounded-md border border-border">Loading…</div>}
      </DetailSection>

      <div className="max-w-xl">
        <Card title="Settings">
          <Field label="Group" info="Whose volume it follows: the game's menu has a slider for each group.">
            <Segmented aria-label="Group" value={def.group} options={SOUND_GROUPS.map((g) => ({ value: g, label: SOUND_GROUP_LABELS[g] }))} onChange={(group) => change({ group })} />
          </Field>
          <Field label="Volume" info="Over the file's own loudness: 100 is as recorded. Events, components and scripts can make a single use quieter.">
            <SliderNumber label="Volume" value={Math.round(def.volume * 100)} min={0} max={SOUND_VOLUME_MAX * 100} unit="%" onCommit={(v) => change({ volume: v / 100 })} />
            {reset('volume')}
          </Field>
          <Field label="Repeat" info="It goes on until something stops it. With loop points it plays its beginning once and then repeats only the part between them: drag the two lines in the waveform.">
            <Toggle aria-label="Repeat" checked={def.loop} onChange={(loop) => change({ loop })} />
          </Field>
          {def.loop && (
            <Field label="Loop points" info="In seconds. An end of 0 is the end of the file.">
              <NumberField aria-label="Loop start" size="sm" value={def.loopStart} min={0} step={0.01} unit="s" onCommit={(loopStart) => change({ loopStart })} />
              <NumberField aria-label="Loop end" size="sm" value={def.loopEnd} min={0} step={0.01} unit="s" onCommit={(loopEnd) => change({ loopEnd })} />
              {reset('loopStart', 'loopEnd')}
            </Field>
          )}
          <Field label="Pitch variation" info="Every time it plays its pitch differs by up to this much, so a sound that comes often (a step, a hit) does not tire.">
            <SliderNumber label="Pitch variation" value={Math.round(def.pitchVary * 100)} min={0} max={PITCH_VARY_MAX * 100} unit="%" onCommit={(v) => change({ pitchVary: v / 100 })} />
            {reset('pitchVary')}
          </Field>
          <Field label="At once" info="How many of it can be heard at the same time at most. One more stops the oldest.">
            <NumberField aria-label="At once" size="sm" integer value={def.limit} min={1} max={SOUND_LIMIT_MAX} onCommit={(limit) => change({ limit })} />
            {reset('limit')}
          </Field>
        </Card>
      </div>

      <ReferencesSection refs={uses} empty="Nothing plays this sound yet (scripts that name it in their code are not listed)." />

      {dialog === 'change' && <ChangeSound id={id} actions={actions} onDone={(o, next) => { setOutcome(o); if (o.ok) onSelect?.(next) }} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <DeleteDialog
          open
          title="Delete sound?"
          subject={id}
          description="The sound is removed from the project. Undo (Ctrl/Cmd+Z) brings it back. A script that names it in its code is not checked."
          guard={actions.deleteGuard([id])}
          blockedHint="Change those first, or rename it instead."
          onConfirm={async () => { const r = await actions.remove(id); setOutcome(r); if (r.ok) onSelect?.(''); return r.error }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog !== null && typeof dialog === 'object' && (
        <ChangeDialog
          open
          title={`Replace “${leafOfId(id)}”?`}
          description={`${dialog.fileName} takes its place. The name and the settings stay, and everything that plays it plays the new file. The old file is gone.`}
          plan={{ ...actions.plan([]), references: [] }}
          confirmLabel="Replace"
          onConfirm={async () => { const r = await actions.replace(id, dialog.replace); setOutcome(r); return r.error }}
          onClose={() => setDialog(null)}
        >
          {null}
        </ChangeDialog>
      )}
    </DetailPage>
  )
}

function ChangeSound({ id, actions, onDone, onClose }: { id: string; actions: ReturnType<typeof useAudioLibrary>['actions']; onDone: (o: Outcome, newId: string) => void; onClose: () => void }) {
  const [name, setName] = useState(leafOfId(id))
  const next = joinId(folderOfId(id), name)
  // Nothing typed yet: the button stays off without scolding.
  const plan = next === id ? { ...actions.plan([]), ok: false } : actions.plan([{ from: id, to: next }])
  return (
    <ChangeDialog
      open
      title={`Rename “${id}”`}
      description={`${USERS} that play this sound are updated for you; a script that names it in its code is not. To move it, drag it onto a folder in the list.`}
      plan={plan}
      confirmLabel="Rename & update"
      onConfirm={async () => { const r = await actions.rename(id, next); onDone(r, next); return r.error }}
      onClose={onClose}
    >
      <Field label="Name" stack><input className="ed-input" aria-label="Sound name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
    </ChangeDialog>
  )
}
