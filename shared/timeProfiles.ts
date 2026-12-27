// Time profiles (docs/looks.md "Time profiles"): the project's times of day (and weathers), one list in project/looks.json that both
// the looks and the lights follow. One that begins at an hour comes on by the clock; the others only when an event or a script says so.
// Pure: the game (look/lookState.ts), the editor's preview and the light all ask here.
import type { LookProfile } from './look/types.ts'
import { normalizeHour } from './sun.ts'

export interface ProfileBlend {
  /** The profile faded out (null = the default looks and lights). */
  from: string | null
  /** The profile faded in. */
  to: string | null
  /** 0..1 (eased); 1 = settled on `to`. */
  t: number
}

/** How long a profile takes to come in, in hours of the day. */
export const PROFILE_FADE = 1
/** The profile an event or a script gives to let the clock choose again. */
export const CLOCK_PROFILE = '@clock'

type Timed = LookProfile & { begins: number }

/** The profiles that come on by the clock, by the hour they begin at. */
export const timedProfiles = (profiles: readonly LookProfile[]): Timed[] => profiles.filter((p): p is Timed => typeof p.begins === 'number').sort((a, b) => a.begins - b.begins)

/** Hours from `a` on to `b`, through midnight when it lies before. */
const span = (a: number, b: number): number => (b - a + 24) % 24 || 24

/** What the clock shows at an hour; null when no profile goes by it. */
export function profileAt(profiles: readonly LookProfile[], hour: number): ProfileBlend | null {
  const timed = timedProfiles(profiles)
  if (timed.length === 0) return null
  const h = normalizeHour(hour)
  const last = timed.findLastIndex((p) => p.begins <= h)
  const at = last < 0 ? timed.length - 1 : last
  const now = timed[at]
  const before = timed[(at + timed.length - 1) % timed.length]
  const fade = Math.min(now.fade ?? PROFILE_FADE, span(now.begins, timed[(at + 1) % timed.length].begins))
  const since = (h - now.begins + 24) % 24
  const raw = before === now || fade <= 0 ? 1 : Math.min(1, since / fade)
  return { from: before.id, to: now.id, t: raw * raw * (3 - 2 * raw) }
}

/** The one of a blend that shows more. */
export const mainProfile = (b: ProfileBlend): string | null => (b.t < 0.5 ? b.from : b.to)

/** An hour in the middle of a profile's time, to show it at; null when it does not go by the clock. */
export function profileHour(profiles: readonly LookProfile[], id: string | null): number | null {
  const timed = timedProfiles(profiles)
  const at = timed.findIndex((p) => p.id === id)
  if (at < 0) return null
  return normalizeHour(timed[at].begins + span(timed[at].begins, timed[(at + 1) % timed.length].begins) / 2)
}
