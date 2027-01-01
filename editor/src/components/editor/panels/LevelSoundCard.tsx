// The sound of a level, under its Level card: the music and the ambience it plays, in every time profile, and how much it echoes
// (docs/audio.md "Music and ambience"). Saved in the map's settings.

import { Music } from 'lucide-react'
import { DEFAULT_ECHO_AMOUNT, ECHO_KINDS, ECHO_LABELS, soundscapeIn, type EchoKind, type MapAudio } from '../../../../../shared/audio'
import { leafOfId } from '@/lib/assetOps'
import { editEcho, editSoundscape, hasOwnSoundscape, levelSoundSummary } from '@/lib/levelSound'
import { useTimeProfile } from '@/lib/timeProfile'
import { SILENCE, SoundPicker } from '../audio/SoundPicker'
import { TimeProfileList } from '../look/TimeProfileList'
import { Card, Field, SliderNumber } from '../ui/controls'
import { Select } from '../ui/fields'

const ECHO_OPTIONS = ECHO_KINDS.map((value) => ({ value, label: ECHO_LABELS[value] }))
const FIRST = { music: ['music'], ambience: ['ambience'] }
const nameOf = (id: string) => (id === '' ? 'silence' : leafOfId(id))

export function LevelSoundCard({ audio, onChange }: { audio: MapAudio | undefined; onChange: (audio: MapAudio | undefined) => void }) {
  const profile = useTimeProfile()
  const own = profile === null ? audio : audio?.profiles?.[profile]
  const base = soundscapeIn(audio, null)
  const field = (key: 'music' | 'ambience', label: string, info: string, unset: string) => {
    const value = own?.[key]
    const inherited = profile !== null && base[key] !== undefined ? `As in Default (${nameOf(base[key])})` : unset
    return (
      <Field
        stack
        label={label}
        info={info}
        override={profile !== null && value !== undefined ? { onRevert: () => onChange(editSoundscape(audio, profile, { [key]: null })), title: 'The same as in Default again' } : undefined}
      >
        <SoundPicker
          label={label}
          value={value === '' ? SILENCE : (value ?? '')}
          placeholder={inherited}
          clearLabel={inherited}
          silence
          first={FIRST[key]}
          onChange={(id) => onChange(editSoundscape(audio, profile, { [key]: id === SILENCE ? '' : id === '' ? null : id }))}
        />
      </Field>
    )
  }
  return (
    <Card
      caps
      collapsible
      defaultOpen
      openKey="props.card.LevelSound"
      title="Sound"
      icon={<Music className="ed-icon text-pink-400" />}
      summary={levelSoundSummary(audio, profile)}
      info="What plays on this map. Pick a time profile to give it music or ambience of its own at night or in the rain; what it has none of stays as in Default. Going to a map with the same music does not start it again."
      data-testid="level-sound-card"
    >
      <TimeProfileList profile={profile} hasOwn={(id) => hasOwnSoundscape(audio, id)} what="music or ambience" />
      {field('music', 'Music', 'The track of the map. Nothing picked: what played on the map before goes on. Silence: it fades out.', 'Goes on as before')}
      {field('ambience', 'Ambience', 'A loop under everything: wind, rain, a crowd. It fades over when the time profile changes.', 'None')}
      <Field label="Echo" info="Sounds and voices ring after, as in a room, a hall or a cave; music does not. A Sound Zone gives a part of the map its own.">
        <Select aria-label="Echo" value={audio?.echo ?? 'none'} options={ECHO_OPTIONS} onChange={(v) => onChange(editEcho(audio, v as EchoKind))} />
      </Field>
      {audio?.echo && (
        <Field label="Echo amount" info="How loud the echo is.">
          <SliderNumber label="Echo amount" value={audio.echoAmount ?? DEFAULT_ECHO_AMOUNT} min={0} max={1} step={0.05} onCommit={(v) => onChange(editEcho(audio, audio.echo!, v))} />
        </Field>
      )}
    </Card>
  )
}
