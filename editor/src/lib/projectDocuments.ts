// The project's scenes and levels (project/scenes/**, from the scene library) as documents the Database can search and
// rewrite beside the old project/maps files: where a tileset, picture, sprite or flag is used, and the rename that updates
// it. A document holds the scene file's own tree, untouched (no conversion to the map's grid and back), so writing one
// changes only what was renamed. The Map Editor opens scenes with `sceneAsMap` instead (lib/sceneDocument.ts).

import { useMemo } from 'react'
import type { MapData } from '@/types/editor'
import type { SceneEntry, SceneFile } from '../../../shared/scenes'
import { rewriteTilesetId } from '../../../shared/engine/index'
import { mapPlants } from '../../../shared/scatter/recipe'
import type { TilesetSettings } from '../../../shared/tileset'
import type { OpResult } from '@/lib/opResult'
import { SCENE_DOC_FOLDER, SCENE_DOC_HEIGHT, SCENE_DOC_WIDTH } from '@/lib/sceneDocument'
import { sceneEntry, useSceneLibrary, writeSceneFile } from '@/lib/sceneLibrary'
import { noteMapWrittenElsewhere } from '@/lib/externalMapWrites'

const cache = new WeakMap<SceneFile, MapData>()

/** A scene (or level) as a searchable document; the same one while the scene is unchanged. A plain scene says so in its name. */
export function documentOfScene(entry: Pick<SceneEntry, 'id' | 'name' | 'file'>): MapData {
  const { id, file } = entry
  const hit = cache.get(file)
  if (hit && hit.fileName === id) return hit
  const doc: MapData = {
    name: file.level ? entry.name : `${entry.name} (scene)`,
    fileName: id,
    folderPath: SCENE_DOC_FOLDER,
    width: file.level?.width ?? SCENE_DOC_WIDTH,
    height: file.level?.height ?? SCENE_DOC_HEIGHT,
    nodes: [file.root],
    schemaVersion: file.schemaVersion,
    ...(file.level?.settings ? { settings: file.level.settings as MapData['settings'] } : {}),
    scene: { id, ...(file.level ? { map: { rootId: file.root.id, name: entry.name } } : {}) },
  }
  cache.set(file, doc)
  return doc
}

/** Every scene and level the project itself holds (the built-in prefabs are code, not project data). */
export const documentsOfScenes = (entries: readonly SceneEntry[]): MapData[] => entries.filter((e) => e.source !== 'builtin').map(documentOfScene)

/** The project's scenes and levels as documents, following the scene library. */
export function useSceneDocuments(): MapData[] {
  const { entries } = useSceneLibrary()
  return useMemo(() => documentsOfScenes(entries), [entries])
}

/** Writes a rewritten document (`documentOfScene`) back to its scene file, and tells the Map Editor, which reloads it when shown. */
export async function saveSceneOfDocument(doc: MapData): Promise<OpResult> {
  const entry = doc.scene ? sceneEntry(doc.scene.id) : undefined
  if (!entry || !doc.nodes[0]) return { ok: false, error: 'The scene is gone' }
  // A level's settings (its music) are part of what a rename rewrites.
  const level = entry.file.level && doc.settings !== entry.file.level.settings ? { level: { ...entry.file.level, settings: doc.settings } } : {}
  const r = await writeSceneFile(entry.id, { ...entry.file, ...level, root: doc.nodes[0] })
  if (r.ok) noteMapWrittenElsewhere({ folderPath: SCENE_DOC_FOLDER, fileName: entry.id })
  return r
}

/** The saved patterns and recipes with every tile of the tileset `from` pointed at `to` (the same settings when none uses it). */
export function renameTilesetInPatterns(settings: TilesetSettings, from: string, to: string): TilesetSettings {
  let changed = false
  const patterns = settings.patterns.map((p) => {
    const r = rewriteTilesetId({ fileName: '', name: '', layers: [{ name: '', data: p.cells as never }] }, from, to)
    if (!r.changed) return p
    changed = true
    return { ...p, cells: r.map.layers![0].data as unknown as typeof p.cells }
  })
  const next = renameInPresets(settings, 'tilesetId', from, to)
  return changed ? { ...next, patterns } : next
}

/** The saved Scatter recipes with a picture or tileset renamed (the same settings when none uses it). */
export function renameInPresets(settings: TilesetSettings, key: 'graphicId' | 'tilesetId', from: string, to: string): TilesetSettings {
  let changed = false
  const scatter = settings.scatter?.map((p) => {
    const recipe = mapPlants(p.recipe, (plant) => (plant[key] === from ? { ...plant, [key]: to } : plant))
    if (recipe === p.recipe) return p
    changed = true
    return { ...p, recipe }
  })
  return changed ? { ...settings, scatter } : settings
}
