// The time profile in view (docs/looks.md "Time profiles"): what the canvas shows and what the Look panel and the Light card edit. Picking
// one moves the previewed sun into its time; previewing another hour moves on to the profile of that hour.
import type { PropBag } from '@/types/editor'
import { normalizeProps } from '../../../shared/engine/components'
import type { LightProps, LightValues } from '../../../shared/engine/types'
import type { LookProfile } from '../../../shared/look/types'
import { isRecord } from '../../../shared/engine/util'
import { mainProfile, profileAt } from '../../../shared/timeProfiles'
import { setSunPreviewHour } from './gameView'
import { getLookLibrary, useLookLibrary } from './look/lookLibrary'
import { getLookView, setLookView, useLookView } from './look/lookView'

/** The profile, or null (= Default) for one the project does not have. */
const known = (profiles: readonly LookProfile[], id: string | null): string | null => (profiles.some((p) => p.id === id) ? id : null)

export function useTimeProfile(): string | null {
  const { profile } = useLookView()
  return known(useLookLibrary().file.profiles, profile)
}

export const timeProfileNow = (): string | null => known(getLookLibrary().file.profiles, getLookView().profile)

export function pickTimeProfile(id: string | null): void {
  setSunPreviewHour(null)
  setLookView({ profile: id })
}

/** Shows the map at an hour (null = the profile's own again), in the profile of that hour; Default stays Default, it is no time of day. */
export function previewHour(hour: number | null): void {
  setSunPreviewHour(hour)
  if (hour === null || timeProfileNow() === null) return
  const at = profileAt(getLookLibrary().file.profiles, hour)
  if (at) setLookView({ profile: mainProfile(at) })
}

/** The patch of a stored Light that changes values in a profile (null = the light's own); `null` for a value = as in Default again. */
export function lightEdit(stored: unknown, profile: string | null, patch: LightValues & { type?: LightProps['type'] }, revert: readonly (keyof LightValues)[] = []): PropBag {
  const now = normalizeProps('Light', stored) as LightProps
  // A light saved before there were profiles is written as it reads now, or its old night would come back over the change.
  const base = isRecord(stored) && isRecord(stored.profiles) ? {} : (now as unknown as PropBag)
  if (profile === null || 'type' in patch) return { ...base, ...patch }
  const own: LightValues = { ...now.profiles[profile], ...patch }
  for (const key of revert) delete own[key]
  const { [profile]: _old, ...others } = now.profiles
  return { ...base, profiles: Object.keys(own).length > 0 ? { ...others, [profile]: own } : others }
}
