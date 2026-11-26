// Maps written to disk by another view (the Database rewrites the maps that name a renamed graphic, tileset, sprite
// or animation) while the Map Editor stays alive in the background (routes/__root.tsx). When the editor is shown
// again it takes the list and reloads those of its open maps, so its next autosave cannot write the old content back.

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
