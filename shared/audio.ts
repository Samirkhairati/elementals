// The project's sounds (docs/audio.md): what `project/audio.json` says about each file below `project/audio`, which sounds
// the footsteps use, what a map says about its music and ambience, and what the asset sync gives the game (data/audio.json).
//
// A sound's id is its path below project/audio without the extension (`sfx/door`): the same sound in two formats
// (`door.ogg` + `door.m4a`) is one sound with two files, and the game loads the first its browser can play.
// Pure: no DOM or Node imports.

import { isRecord } from './engine/util.ts'

/** What a sound belongs to: each has its own volume in the game's menu. */
export type SoundGroup = 'music' | 'sounds' | 'ambience' | 'voices'
export const SOUND_GROUPS: readonly SoundGroup[] = ['music', 'sounds', 'ambience', 'voices']
export const SOUND_GROUP_LABELS: Record<SoundGroup, string> = { music: 'Music', sounds: 'Sounds', ambience: 'Ambience', voices: 'Voices' }

/** File types, best first: OGG loops without a gap; MP3 usually has one. */
export const AUDIO_EXTENSIONS: readonly string[] = ['ogg', 'webm', 'm4a', 'mp3', 'wav', 'flac']
const MIME: Record<string, string> = { ogg: 'audio/ogg', webm: 'audio/webm', m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac' }

export const audioExtensionOf = (file: string): string => /\.([a-z0-9]+)$/i.exec(file)?.[1].toLowerCase() ?? ''
export const isAudioFile = (file: string): boolean => AUDIO_EXTENSIONS.includes(audioExtensionOf(file))
export const audioMime = (file: string): string => MIME[audioExtensionOf(file)] ?? 'application/octet-stream'
/** The sound a file (path below project/audio) belongs to. */
export const soundIdOf = (file: string): string => file.replace(/\.[^./]+$/, '')

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9 _.-]*$/
/** `/`-separated names; no empty, hidden or `..` part. */
export function isValidSoundId(id: unknown): id is string {
  return typeof id === 'string' && id !== '' && id.split('/').every((s) => SEGMENT.test(s) && !s.endsWith('.') && !s.endsWith(' ') && !s.includes('..'))
}

/** Best format first, so the game and the editor pick the same file. */
export function byFormat(a: string, b: string): number {
  return AUDIO_EXTENSIONS.indexOf(audioExtensionOf(a)) - AUDIO_EXTENSIONS.indexOf(audioExtensionOf(b)) || (a < b ? -1 : 1)
}

// ── one sound ───────────────────────────────────────────────────────────────────────────────────

export interface SoundDef {
  group: SoundGroup
  /** 0..2, 1 = as recorded. */
  volume: number
  /** It repeats until stopped (music and ambience do by default). */
  loop: boolean
  /** Seconds: after the first time through it goes from the end back to the start. `loopEnd` 0 = the end of the file. */
  loopStart: number
  loopEnd: number
  /** How much its pitch differs each time, 0..0.5 (0.05 = up to 5% lower or higher). */
  pitchVary: number
  /** How many of it play at once at most; one more stops the oldest. */
  limit: number
}

export const SOUND_VOLUME_MAX = 2
export const PITCH_VARY_MAX = 0.5
export const SOUND_LIMIT_MAX = 16

const GROUP_BY_FOLDER: Record<string, SoundGroup> = { music: 'music', bgm: 'music', jingles: 'music', ambience: 'ambience', bgs: 'ambience', voices: 'voices', cries: 'voices' }

/** What a sound nobody set up is: by its top folder (music, ambience, voices), else a sound effect. */
export function defaultSoundDef(id: string): SoundDef {
  const folder = id.split('/')[0].toLowerCase()
  const group = (id.includes('/') && GROUP_BY_FOLDER[folder]) || 'sounds'
  const loop = (group === 'music' && folder !== 'jingles') || group === 'ambience'
  return { group, volume: 1, loop, loopStart: 0, loopEnd: 0, pitchVary: 0, limit: 4 }
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback)
const round = (n: number, digits: number): number => Number(n.toFixed(digits))

export function cleanSoundDef(id: string, raw: unknown): SoundDef {
  const base = defaultSoundDef(id)
  if (!isRecord(raw)) return base
  const loopStart = round(clamp(raw.loopStart, 0, 36000, 0), 4)
  const loopEnd = round(clamp(raw.loopEnd, 0, 36000, 0), 4)
  return {
    group: (SOUND_GROUPS as readonly unknown[]).includes(raw.group) ? (raw.group as SoundGroup) : base.group,
    volume: round(clamp(raw.volume, 0, SOUND_VOLUME_MAX, base.volume), 3),
    loop: typeof raw.loop === 'boolean' ? raw.loop : base.loop,
    loopStart,
    // an end that is not after the start is no end
    loopEnd: loopEnd > loopStart ? loopEnd : 0,
    pitchVary: round(clamp(raw.pitchVary, 0, PITCH_VARY_MAX, base.pitchVary), 3),
    limit: Math.round(clamp(raw.limit, 1, SOUND_LIMIT_MAX, base.limit)),
  }
}

/** What differs from the defaults: what is stored. */
export function soundDefPatch(id: string, def: SoundDef): Partial<SoundDef> {
  const base = defaultSoundDef(id)
  return Object.fromEntries((Object.keys(base) as (keyof SoundDef)[]).filter((k) => def[k] !== base[k]).map((k) => [k, def[k]])) as Partial<SoundDef>
}

// ── footsteps ───────────────────────────────────────────────────────────────────────────────────

export interface FootstepDef {
  /** The kinds of ground (`ground` of a tile, a Terrain kind) and the sounds of a step on each: one is picked per step. */
  kinds: Record<string, string[]>
  /** On every other ground; empty = silent. */
  other: string[]
}

export const EMPTY_FOOTSTEPS: FootstepDef = { kinds: {}, other: [] }

const ids = (raw: unknown): string[] => (Array.isArray(raw) ? [...new Set(raw.filter(isValidSoundId))] : [])

export function cleanFootsteps(raw: unknown): FootstepDef {
  if (!isRecord(raw)) return { kinds: {}, other: [] }
  const kinds: Record<string, string[]> = {}
  for (const [kind, list] of Object.entries(isRecord(raw.kinds) ? raw.kinds : {})) if (kind.trim() !== '') kinds[kind.trim()] = ids(list)
  return { kinds, other: ids(raw.other) }
}

/** The sounds of a step on this ground; a kind that is listed with none is silent. */
export function footstepSounds(steps: FootstepDef, ground: string): readonly string[] {
  const kind = ground.trim().toLowerCase()
  const key = kind === '' ? undefined : Object.keys(steps.kinds).find((k) => k.toLowerCase() === kind)
  return key === undefined ? steps.other : steps.kinds[key]
}

// ── project/audio.json ──────────────────────────────────────────────────────────────────────────

export interface AudioFile {
  version: 1
  /** By sound id, only what differs from the defaults. */
  sounds: Record<string, Partial<SoundDef>>
  footsteps: FootstepDef
}

export function cleanAudioFile(raw: unknown): AudioFile {
  const src = isRecord(raw) ? raw : {}
  const sounds: AudioFile['sounds'] = {}
  for (const [id, def] of Object.entries(isRecord(src.sounds) ? src.sounds : {})) {
    if (!isValidSoundId(id)) continue
    const patch = soundDefPatch(id, cleanSoundDef(id, def))
    if (Object.keys(patch).length > 0) sounds[id] = patch
  }
  return { version: 1, sounds: sortedByKey(sounds), footsteps: cleanFootsteps(src.footsteps) }
}

const sortedByKey = <T>(record: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))

/** The file with a sound renamed (`to`) or taken out (null) everywhere; the same file when it is not in there. */
export function renameSound(file: AudioFile, from: string, to: string | null): AudioFile {
  const swap = (list: string[]) => (list.includes(from) ? [...new Set(list.flatMap((id) => (id === from ? (to === null ? [] : [to]) : [id])))] : list)
  const { [from]: def, ...others } = file.sounds
  // what it was before the move stays, also when the new folder has other defaults
  const kept = def && to !== null ? soundDefPatch(to, cleanSoundDef(to, { ...cleanSoundDef(from, def) })) : to !== null ? soundDefPatch(to, defaultSoundDef(from)) : null
  const sounds = kept && to !== null && Object.keys(kept).length > 0 ? sortedByKey({ ...others, [to]: kept }) : others
  const kinds = Object.fromEntries(Object.entries(file.footsteps.kinds).map(([k, list]) => [k, swap(list)]))
  return { version: 1, sounds, footsteps: { kinds, other: swap(file.footsteps.other) } }
}

// ── what the game loads (data/audio.json) ───────────────────────────────────────────────────────

export interface AudioManifestEntry extends SoundDef {
  id: string
  /** Relative to the web root, best format first. */
  files: string[]
  /** Size of the first file: small ones are loaded ahead. */
  bytes: number
}

export interface AudioManifest {
  version: 1
  sounds: AudioManifestEntry[]
  footsteps: FootstepDef
}

export function readAudioManifest(raw: unknown): AudioManifest {
  const src = isRecord(raw) ? raw : {}
  const sounds: AudioManifestEntry[] = []
  for (const s of Array.isArray(src.sounds) ? src.sounds : []) {
    if (!isRecord(s) || !isValidSoundId(s.id) || !Array.isArray(s.files)) continue
    const files = s.files.filter((f): f is string => typeof f === 'string' && f !== '')
    if (files.length === 0 || sounds.some((o) => o.id === s.id)) continue
    sounds.push({ id: s.id, files, bytes: typeof s.bytes === 'number' ? s.bytes : 0, ...cleanSoundDef(s.id, s) })
  }
  return { version: 1, sounds, footsteps: cleanFootsteps(src.footsteps) }
}

// ── echo ────────────────────────────────────────────────────────────────────────────────────────

export type EchoKind = 'none' | 'room' | 'hall' | 'cave'
export const ECHO_KINDS: readonly EchoKind[] = ['none', 'room', 'hall', 'cave']
export const ECHO_LABELS: Record<EchoKind, string> = { none: 'None', room: 'Room', hall: 'Hall', cave: 'Cave' }
/** How long each rings (seconds) and how fast its high tones go (0 = as long as the low ones, 1 = at once). */
export const ECHOES: Record<Exclude<EchoKind, 'none'>, { seconds: number; damping: number; delay: number }> = {
  room: { seconds: 0.6, damping: 0.5, delay: 0.005 },
  hall: { seconds: 1.8, damping: 0.35, delay: 0.02 },
  cave: { seconds: 2.8, damping: 0.6, delay: 0.06 },
}
export const isEchoKind = (v: unknown): v is EchoKind => (ECHO_KINDS as readonly unknown[]).includes(v)

// ── a map's sound (its settings, Properties › Level) ────────────────────────────────────────────

/** Music and ambience: absent = nothing said, '' = silence, else a sound. */
export interface MapSoundscape {
  music?: string
  ambience?: string
}

export interface MapAudio extends MapSoundscape {
  /** What is different while a time profile (night, rain) is on. */
  profiles?: Record<string, MapSoundscape>
  echo?: Exclude<EchoKind, 'none'>
  /** 0..1, with `echo` (default 0.5). */
  echoAmount?: number
}

export const DEFAULT_ECHO_AMOUNT = 0.5

function cleanSoundscape(raw: Record<string, unknown>): MapSoundscape {
  const pick = (v: unknown) => (v === '' || isValidSoundId(v) ? (v as string) : undefined)
  const music = pick(raw.music)
  const ambience = pick(raw.ambience)
  return { ...(music === undefined ? {} : { music }), ...(ambience === undefined ? {} : { ambience }) }
}

/** undefined when it says nothing. */
export function cleanMapAudio(raw: unknown): MapAudio | undefined {
  if (!isRecord(raw)) return undefined
  const out: MapAudio = cleanSoundscape(raw)
  const profiles = Object.fromEntries(
    Object.entries(isRecord(raw.profiles) ? raw.profiles : {}).flatMap(([id, own]) => {
      const clean = id !== '' && isRecord(own) ? cleanSoundscape(own) : {}
      return Object.keys(clean).length > 0 ? [[id, clean] as const] : []
    }),
  )
  if (Object.keys(profiles).length > 0) out.profiles = profiles
  if (isEchoKind(raw.echo) && raw.echo !== 'none') {
    out.echo = raw.echo
    out.echoAmount = round(clamp(raw.echoAmount, 0, 1, DEFAULT_ECHO_AMOUNT), 3)
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** What a map plays while a time profile is on. */
export function soundscapeIn(audio: MapAudio | undefined, profile: string | null): MapSoundscape {
  const own = profile === null ? undefined : audio?.profiles?.[profile]
  const music = own?.music ?? audio?.music
  const ambience = own?.ambience ?? audio?.ambience
  return { ...(music === undefined ? {} : { music }), ...(ambience === undefined ? {} : { ambience }) }
}
