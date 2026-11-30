import type { MapData } from '@/types/editor'
import type { OpResult } from '@/lib/opResult'
import { noteMapWrittenElsewhere } from '@/lib/externalMapWrites'
import { toDiskMap } from '@/lib/mapCells'

/**
 * Writes a map file the way the Map Editor does (used when a rename rewrites the maps that refer to something), and
 * tells the Map Editor, which reloads it when it is shown again (lib/externalMapWrites).
 */
export async function saveMapFile(map: MapData): Promise<OpResult> {
  try {
    const r = await window.electronAPI?.saveMap(map.folderPath ?? null, map.fileName, toDiskMap(map))
    if (r?.success) noteMapWrittenElsewhere({ folderPath: map.folderPath ?? null, fileName: map.fileName })
    return r?.success ? { ok: true } : { ok: false, error: r?.error ?? 'not saved' }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
