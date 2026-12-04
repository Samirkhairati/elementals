// Maps written to disk by another view (the Database rewrites the maps that name a renamed graphic, tileset, sprite
// or animation) while the Map Editor stays alive in the background (routes/__root.tsx). When the editor is shown
// again it takes the list and reloads those of its open maps, so its next autosave cannot write the old content back.

import type { MapGroupRef } from '../../../shared/mapGroups'
import { mapKey } from './saveQueue'

const written = new Set<string>()

/** Records that the map file was written outside the Map Editor. */
export function noteMapWrittenElsewhere(map: { folderPath: string | null; fileName: string }): void {
  written.add(mapKey(map))
}

/** The keys (`mapKey`) of the maps written outside the editor since the last call, and forgets them. */
export function takeMapsWrittenElsewhere(): ReadonlySet<string> {
  const out = new Set(written)
  written.clear()
  return out
}

// Levels whose group another view (Map Groups) changed, by scene id: the editor takes the new group into the open level
// when it is shown again, so its next autosave keeps it (it changes nothing else of the level).
const levelGroups = new Map<string, MapGroupRef | undefined>()

/** Records that the Map Groups view set (or took away) a level's group. */
export function noteLevelGroupWrittenElsewhere(sceneId: string, group: MapGroupRef | undefined): void {
  levelGroups.set(sceneId, group)
}

/** The level groups set elsewhere since the last call (scene id -> group, undefined = none), and forgets them. */
export function takeLevelGroupsWrittenElsewhere(): ReadonlyMap<string, MapGroupRef | undefined> {
  const out = new Map(levelGroups)
  levelGroups.clear()
  return out
}
