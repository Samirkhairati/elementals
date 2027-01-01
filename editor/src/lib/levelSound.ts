// What the Properties › Level card says about a map's sound: its music, its ambience (each per time profile) and its echo
// (docs/audio.md "Music and ambience").
import { DEFAULT_ECHO_AMOUNT, ECHO_LABELS, cleanMapAudio, soundscapeIn, type EchoKind, type MapAudio, type MapSoundscape } from '../../../shared/audio'
import { leafOfId } from './assetOps'

/** `null`: nothing said again (as in Default, and in Default as the map before it); '' = silence. */
export type SoundscapePatch = { [K in keyof MapSoundscape]?: string | null }

function patched(own: MapSoundscape, patch: SoundscapePatch): MapSoundscape {
  const out: MapSoundscape = { ...own }
  for (const key of ['music', 'ambience'] as const) {
    const to = patch[key]
    if (to === null) delete out[key]
    else if (to !== undefined) out[key] = to
  }
  return out
}

/** Changes music or ambience in a time profile (null = Default). undefined when the map says nothing about its sound any more. */
export function editSoundscape(audio: MapAudio | undefined, profile: string | null, patch: SoundscapePatch): MapAudio | undefined {
  if (profile === null) {
    const { music, ambience, ...rest } = audio ?? {}
    return cleanMapAudio({ ...rest, ...patched({ ...(music === undefined ? {} : { music }), ...(ambience === undefined ? {} : { ambience }) }, patch) })
  }
  return cleanMapAudio({ ...audio, profiles: { ...audio?.profiles, [profile]: patched(audio?.profiles?.[profile] ?? {}, patch) } })
}

export function editEcho(audio: MapAudio | undefined, echo: EchoKind, echoAmount = audio?.echoAmount ?? DEFAULT_ECHO_AMOUNT): MapAudio | undefined {
  return cleanMapAudio({ ...audio, echo, echoAmount })
}

/** Whether a profile has music or ambience of its own. */
export const hasOwnSoundscape = (audio: MapAudio | undefined, profile: string): boolean => audio?.profiles?.[profile] !== undefined

/** One line for the closed card. */
export function levelSoundSummary(audio: MapAudio | undefined, profile: string | null): string {
  const { music, ambience } = soundscapeIn(audio, profile)
  const parts = [music === '' ? 'no music' : music && leafOfId(music), ambience && leafOfId(ambience), audio?.echo && `${ECHO_LABELS[audio.echo].toLowerCase()} echo`]
  return parts.filter(Boolean).join(', ') || 'nothing of its own'
}
