// The sounds of an animation: each is heard when its frame is shown (a sword that swings, a chest that opens), from where the
// character stands (docs/audio.md "Sounds of animations").

import { Plus, X } from 'lucide-react'
import type { ClipDef, ClipSound } from '../../../../../../shared/engine/characters'
import { SOUND_VOLUME_MAX } from '../../../../../../shared/audio'
import { SoundPicker } from '../../audio/SoundPicker'
import { EdButton, IconButton, NumberField } from '../../ui/controls'

/** How many frames it plays: the longest of its directions (a mirrored one is as long as the one it mirrors). */
export const clipLength = (clip: ClipDef): number => Math.max(1, ...(clip.directional ? Object.values(clip.byFacing ?? {}) : [clip.frames ?? []]).map((f) => f.length))

export function ClipSounds({ clip, onChange }: { clip: ClipDef; onChange: (sounds: ClipSound[] | undefined) => void }) {
  const sounds = clip.sounds ?? []
  const length = clipLength(clip)
  const save = (next: ClipSound[]) => onChange(next.length > 0 ? next : undefined)
  const change = (i: number, patch: Partial<ClipSound>) =>
    save(
      sounds.map((s, n) => {
        if (n !== i) return s
        const { volume, ...rest } = { ...s, ...patch }
        return volume === undefined || volume === 1 ? rest : { ...rest, volume }
      })
    )
  return (
    <>
      {sounds.map((s, i) => (
        <div key={i} className="flex min-w-0 flex-col gap-1" role="group" aria-label={`Sound ${i + 1}`}>
          <div className="flex items-center gap-1.5">
            <span className="ed-label">Frame</span>
            <NumberField aria-label={`Frame of sound ${i + 1}`} size="sm" className="w-16" value={s.frame + 1} min={1} max={Math.max(length, s.frame + 1)} integer onCommit={(v) => change(i, { frame: Math.max(0, Math.round(v) - 1) })} />
            <span className="ed-label ml-2">Volume</span>
            <NumberField aria-label={`Volume of sound ${i + 1}`} size="sm" className="w-20" value={Math.round((s.volume ?? 1) * 100)} min={0} max={SOUND_VOLUME_MAX * 100} step={5} unit="%" onCommit={(v) => change(i, { volume: v / 100 })} />
            <IconButton className="ml-auto" title="Remove this sound" aria-label={`Remove sound ${i + 1}`} onClick={() => save(sounds.filter((_, n) => n !== i))}>
              <X />
            </IconButton>
          </div>
          <SoundPicker label={`Sound ${i + 1}`} value={s.sound} onChange={(sound) => change(i, { sound })} first={['sfx']} />
          {s.frame >= length && <p className="ed-hint">Never heard: the animation has {length} frame{length === 1 ? '' : 's'}.</p>}
        </div>
      ))}
      <EdButton size="sm" className="self-start" onClick={() => save([...sounds, { frame: 0, sound: '' }])}>
        <Plus /> Add a sound
      </EdButton>
    </>
  )
}
