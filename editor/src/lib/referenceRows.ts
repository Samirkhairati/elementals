// The rows of a "Used by" list (components/editor/database/ReferencesSection.tsx): references grouped by the map or scene they
// are in, then the sprites and the built-in scenes, the same place said once.

import type { Reference } from '../../../shared/engine/references'
import type { TextUse } from './textUses'

export interface ReferenceRow {
  key: string
  /** The layer, the entity or the sprite. */
  name: string
  /** Where exactly: "State 2 › Change Sprite node", "sheet walk". */
  detail: string
  kind: 'tiles' | 'pictures' | 'entity' | 'sprite' | 'builtin' | 'settings' | 'commonEvent' | 'speaker' | 'dialogue'
  /** How many times (several sprites of one Node, things with the same name). */
  count: number
  /** What a click opens: the map's (or scene's) file, the sprite's id. */
  id?: string
}

export interface ReferenceGroup {
  /** The map's or scene's file. */
  file: string
  name: string
  kind: 'map' | 'scene'
  rows: ReferenceRow[]
}

export interface ReferenceRows {
  groups: ReferenceGroup[]
  /** Sprites, speakers, dialogues, common events, the game settings and built-in scenes: in no map. */
  others: ReferenceRow[]
}

/** What `projectDocuments` puts behind the name of a scene that is not a map. */
const SCENE_SUFFIX = ' (scene)'
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)

// maps first, then scenes; a map's rows stay in the order of its Scene panel
const sorted = (groups: Map<string, ReferenceGroup>) => [...groups.values()].sort((a, b) => (a.kind === b.kind ? byName(a, b) : a.kind === 'map' ? -1 : 1))

export function referenceRows(refs: readonly Reference[]): ReferenceRows {
  const groups = new Map<string, ReferenceGroup>()
  const others: ReferenceRow[] = []
  const seen = new Map<string, ReferenceRow>()
  for (const r of refs) {
    const s = r.source
    const key = `${s.table === 'map' ? s.mapFile : s.id}:${r.label}`
    const again = seen.get(key)
    if (again) {
      again.count++
      continue
    }
    const parts = r.label.split(' › ')
    const add = (list: ReferenceRow[], row: Omit<ReferenceRow, 'key' | 'count'>) => {
      const full = { key, count: 1, ...row }
      seen.set(key, full)
      list.push(full)
    }
    if (s.table === 'map') {
      let group = groups.get(s.mapFile)
      if (!group) {
        const scene = s.mapName.endsWith(SCENE_SUFFIX)
        group = { file: s.mapFile, name: scene ? s.mapName.slice(0, -SCENE_SUFFIX.length) : s.mapName, kind: scene ? 'scene' : 'map', rows: [] }
        groups.set(s.mapFile, group)
      }
      // the label without the map's name, which may hold a " › " of its own
      const rest = (r.label.startsWith(`${s.mapName} › `) ? r.label.slice(s.mapName.length + 3) : r.label).split(' › ')
      const layer = s.layer !== undefined
      add(group.rows, {
        name: layer ? s.layer || 'Top level' : s.entityName || rest[0],
        detail: layer ? '' : rest.slice(1).join(' › '),
        kind: layer ? (r.where === 'tileset-layer' ? 'tiles' : 'pictures') : 'entity',
        id: s.mapFile,
      })
    } else {
      const detail = parts.slice(1).join(' › ')
      if (s.table === 'character') add(others, { name: parts[0], detail, kind: 'sprite', id: s.id })
      else if (s.table === 'speaker') add(others, { name: parts[0].replace(/^Speaker /, ''), detail, kind: 'speaker', id: s.id })
      else if (s.table === 'uiTheme' || s.id === 'settings') add(others, { name: parts[0], detail, kind: 'settings', id: s.id })
      else if (s.id.startsWith('common:')) add(others, { name: parts[0], detail, kind: 'commonEvent', id: s.id })
      else add(others, { name: s.id, detail, kind: 'builtin' })
    }
  }
  return { groups: sorted(groups), others: others.sort(byName) }
}

/**
 * The rows of a dialogue's or a speaker's uses (lib/textUses.ts): the events by the map or scene they are in, then the dialogues
 * and the common events. `isMap`: whether a scene is a level.
 */
export function textUseRows(uses: readonly TextUse[], isMap: (scene: string) => boolean): ReferenceRows {
  const groups = new Map<string, ReferenceGroup>()
  const others: ReferenceRow[] = []
  for (const u of uses) {
    const [first, ...rest] = u.label.split(' › ')
    const row = { key: u.label, count: 1 }
    if (u.dialogue) others.push({ ...row, name: u.label, detail: '', kind: 'dialogue', id: u.dialogue })
    else if (u.scene) {
      let group = groups.get(u.scene)
      if (!group) groups.set(u.scene, (group = { file: u.scene, name: first, kind: isMap(u.scene) ? 'map' : 'scene', rows: [] }))
      group.rows.push({ ...row, name: rest[0] ?? first, detail: rest.slice(1).join(' › '), kind: 'entity', id: u.scene })
    } else if (first.startsWith('Common event ')) others.push({ ...row, name: first, detail: rest.join(' › '), kind: 'commonEvent', id: first })
    else others.push({ ...row, name: first, detail: rest.join(' › '), kind: 'entity' })
  }
  return { groups: sorted(groups), others: others.sort(byName) }
}

/** The rows a search leaves: a map found by its name keeps all of its rows. */
export function searchReferenceRows(rows: ReferenceRows, query: string): ReferenceRows {
  const q = query.trim().toLowerCase()
  if (!q) return rows
  const hit = (...texts: string[]) => texts.some((t) => t.toLowerCase().includes(q))
  return {
    groups: rows.groups.flatMap((g) => {
      const kept = hit(g.name, g.file) ? g.rows : g.rows.filter((r) => hit(r.name, r.detail))
      return kept.length ? [{ ...g, rows: kept }] : []
    }),
    others: rows.others.filter((r) => hit(r.name, r.detail)),
  }
}

/** "3 maps, 1 scene, 2 sprites" */
export function referenceSummary({ groups, others }: ReferenceRows): string {
  const count = (n: number, what: string) => (n ? [`${n} ${what}${n === 1 ? '' : 's'}`] : [])
  const ids = (kind: ReferenceRow['kind']) => new Set(others.filter((r) => r.kind === kind).map((r) => r.id ?? r.name)).size
  return [
    ...count(groups.filter((g) => g.kind === 'map').length, 'map'),
    ...count(groups.filter((g) => g.kind === 'scene').length, 'scene'),
    ...count(ids('sprite'), 'sprite'),
    ...count(ids('speaker'), 'speaker'),
    ...count(ids('dialogue'), 'dialogue'),
    ...count(ids('commonEvent'), 'common event'),
    ...(ids('settings') > 0 ? ['the game settings'] : []),
    ...count(ids('builtin'), 'built-in scene'),
  ].join(', ')
}
