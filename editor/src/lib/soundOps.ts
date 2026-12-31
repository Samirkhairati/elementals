// Safe rename / move / delete of sounds: where each is used (maps, scenes, sprites' animations, common events, game settings,
// footsteps), the plan of a change with everything it rewrites, and applying it. The same shape as assetOps.ts does it for
// pictures; the IO is given, so all of it is testable.

import { GAME_SETTINGS_SCHEMA, normalizeGameSettings, type GameSettings } from '../../../shared/gameSettings'
import { isValidSoundId, type AudioFile } from '../../../shared/audio'
import type { CommonEvent } from '../../../shared/engine/common'
import type { CharacterInfo } from '../../../shared/engine/graphics'
import { rewriteSounds, soundReferencesOfMap, soundsIn, type IsSoundProp, type Reference } from '../../../shared/engine/index'
import type { MapData } from '@/types/editor'
import type { AssetPlan, IdChange } from './assetOps'
import type { OpResult } from './opResult'

export interface SoundSources {
  documents: readonly MapData[]
  characters: Record<string, CharacterInfo>
  commonEvents: readonly CommonEvent[]
  settings: GameSettings | null
  audio: AudioFile
  isSoundProp?: IsSoundProp
}

/** Every use of every sound, by sound id. */
export function soundReferences(sources: SoundSources): Record<string, Reference[]> {
  const out: Record<string, Reference[]> = Object.create(null) as Record<string, Reference[]>
  const push = (r: Reference) => (out[(r.target as { id: string }).id] ??= []).push(r)
  const project = (id: string, source: string, label: string) => push({ target: { table: 'sound', id }, source: { table: 'project', id: source }, where: 'sound', label })
  for (const map of sources.documents) soundReferencesOfMap(map as never, sources.isSoundProp).forEach(push)
  for (const c of Object.values(sources.characters)) {
    for (const [clip, def] of Object.entries(c.def.clips)) {
      for (const id of soundsIn(def.sounds)) push({ target: { table: 'sound', id }, source: { table: 'character', id: c.id }, where: 'sound', label: `${c.def.name || c.id} › animation ${clip}` })
    }
  }
  for (const e of sources.commonEvents) for (const id of soundsIn(e.graph, sources.isSoundProp)) project(id, `common:${e.id}`, `Common event ${e.name}`)
  for (const { category, field, value } of soundSettings(sources.settings)) if (value) project(value, 'settings', `Game Settings › ${category.label} › ${field.label}`)
  const steps = sources.audio.footsteps
  for (const [kind, list] of [...Object.entries(steps.kinds), ['any other ground', steps.other] as const]) for (const id of list) project(id, 'footsteps', `Footsteps on ${kind}`)
  return out
}

/** The settings that hold a sound, with what they hold. */
function soundSettings(settings: GameSettings | null) {
  if (!settings) return []
  return GAME_SETTINGS_SCHEMA.flatMap((category) =>
    category.fields.flatMap((field) => (field.kind === 'pick' && field.pick === 'sound' ? [{ category, field, value: String((settings as unknown as Record<string, Record<string, unknown>>)[category.id]?.[field.key] ?? '') }] : [])),
  )
}

export interface SoundPlan extends AssetPlan {
  /** Common events that change, already rewritten. */
  commonEvents: CommonEvent[]
  /** The game settings, when they change. */
  settings: GameSettings | null
}

/** Plans renaming / moving sounds (one, or everything in a folder; no changes = an empty folder). `existing` = every sound there is. */
export function planSoundChanges(sources: SoundSources, refs: Record<string, Reference[]>, existing: ReadonlySet<string>, changes: readonly IdChange[]): SoundPlan {
  const moving = new Set(changes.map((c) => c.from))
  const targets = new Set<string>()
  // As file systems do: a name that differs in case only is the same one.
  const taken = new Set([...existing].filter((id) => !moving.has(id)).map((id) => id.toLowerCase()))
  let problem = ''
  for (const c of changes) {
    if (!isValidSoundId(c.to)) problem = `“${c.to}” is not a usable name: use letters, digits, “-” and “_”.`
    else if (c.to === c.from) problem = 'That is the current name.'
    else if (taken.has(c.to.toLowerCase()) || targets.has(c.to.toLowerCase())) problem = `A sound called “${c.to}” already exists.`
    if (problem) break
    targets.add(c.to.toLowerCase())
  }
  const plan: SoundPlan = { ok: !problem, problem, changes: [...changes], references: changes.flatMap((c) => refs[c.from] ?? []), characters: [], maps: [], commonEvents: [], settings: null }
  if (problem) return plan
  // Two steps through names nothing has, so a swap (a -> b, b -> a) in one plan comes out right.
  const steps = [...changes.map((c, i) => [c.from, `\u0000${i}`] as const), ...changes.map((c, i) => [`\u0000${i}`, c.to] as const)]
  const used = changes.some((c) => (refs[c.from] ?? []).length > 0)
  if (!used) return plan
  const rewrite = <T>(value: T): T => {
    // The marked names have no folder in them: ask the scripts by the property alone, not by its text.
    let next = value
    for (const [from, to] of steps) next = rewriteSounds(next, from, to, from.startsWith('\u0000') ? () => true : sources.isSoundProp)
    return next
  }
  const changed = <T>(list: readonly T[]): T[] => list.flatMap((v) => { const next = rewrite(v); return next === v ? [] : [next] })
  plan.maps = changed(sources.documents)
  plan.characters = Object.values(sources.characters).flatMap((c) => { const def = rewrite(c.def); return def === c.def ? [] : [{ id: c.id, def }] })
  plan.commonEvents = changed(sources.commonEvents)
  if (sources.settings) {
    const now = soundSettings(sources.settings)
    const to = new Map(changes.map((c) => [c.from, c.to]))
    if (now.some((s) => to.has(s.value))) {
      const next = structuredClone(sources.settings) as unknown as Record<string, Record<string, unknown>>
      for (const { category, field, value } of now) if (to.has(value)) next[category.id][field.key] = to.get(value)
      plan.settings = normalizeGameSettings(next)
    }
  }
  return plan
}

export interface SoundIo {
  /** The settings and footsteps in project/audio.json (`followSounds`). */
  follow: (changes: readonly IdChange[]) => Promise<OpResult>
  saveCharacter: (id: string, def: CharacterInfo['def']) => Promise<OpResult>
  saveMap: (map: MapData) => Promise<OpResult>
  saveCommonEvent: (event: CommonEvent) => Promise<OpResult>
  saveSettings: (settings: GameSettings) => Promise<OpResult>
}

/** The rename on disk first (`diskOp`), then everything that named the old ids; says what could not be written instead of stopping half way. */
export async function applySoundPlan(plan: SoundPlan, diskOp: () => Promise<OpResult>, io: SoundIo): Promise<OpResult> {
  if (!plan.ok) return { ok: false, error: plan.problem }
  const done = await diskOp()
  if (!done.ok) return done
  const failed: string[] = []
  const step = async (name: string, work: Promise<OpResult>) => { if (!(await work).ok) failed.push(name) }
  await step('the sound settings', io.follow(plan.changes))
  for (const c of plan.characters) await step(c.def.name || c.id, io.saveCharacter(c.id, c.def))
  for (const m of plan.maps) await step(m.name || m.fileName, io.saveMap(m))
  for (const e of plan.commonEvents) await step(e.name, io.saveCommonEvent(e))
  if (plan.settings) await step('the game settings', io.saveSettings(plan.settings))
  return failed.length ? { ok: false, error: `The change was made but these could not be updated: ${failed.join(', ')}` } : { ok: true }
}

/** Sounds can be deleted only when nothing uses any of them. */
export function soundDeleteGuard(refs: Record<string, Reference[]>, ids: readonly string[]): { allowed: boolean; references: Reference[] } {
  const references = ids.flatMap((id) => refs[id] ?? [])
  return { allowed: references.length === 0, references }
}
