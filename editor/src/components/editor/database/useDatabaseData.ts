import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MapData, TilesetData } from '@/types/editor'
import { migrateLoadedMap } from '@/hooks/editor/useMapManager'
import { useSpriteAssets, type UseSpriteAssets } from '@/hooks/useSpriteAssets'
import { buildProjectReferences, type ProjectReferences } from '@/lib/referenceIndex'
import { useTilesetOps, type TilesetOps } from './useTilesetOps'
import { readTilesets } from '@/lib/autotiles'
import { useGameUiThemes } from '@/lib/gameView'
import { useTexts } from '@/lib/textProject'
import { useSceneDocuments } from '@/lib/projectDocuments'
import { useReloadOnRestore } from '@/lib/projectHistory'
import type { AutotileSet } from '../../../../../shared/autotile'
import type { TilesetMetaPatch } from '../../../../../shared/tileset'

export interface DatabaseData {
  sprites: UseSpriteAssets
  tilesets: TilesetData[]
  /** Every folder under project/tilesets, empty ones included. */
  tilesetFolders: string[]
  tilesetOps: TilesetOps
  /** The maps of the game: the level scenes, then any project/maps file not converted yet. */
  maps: MapData[]
  /** The project/maps files alone. */
  mapFiles: MapData[]
  /** Everything that can use an asset or a flag, and is rewritten by a rename: the maps and every other scene. */
  documents: MapData[]
  /** Where every character / graphic / tileset / flag is used (one index). */
  refs: ProjectReferences
  reload: () => Promise<void>
  /** Goes up when an undo or redo brought other tilesets: their editors start again from what is stored. */
  restored: number
  /**
   * Stores a tileset's autotile sets (docs/tilesets.md). The list here takes them at once (the editor saves as you label,
   * so it does not re-read the whole library each time); the file follows.
   */
  saveAutotiles: (tileset: TilesetData, sets: AutotileSet[]) => Promise<{ ok: boolean; error?: string }>
  /** Stores a tileset's atlas, its tiles' data and its cell sizes (docs/tilesets.md), the same way: the list at once, the file after. */
  saveTilesetMeta: (tileset: TilesetData, patch: TilesetMetaPatch) => Promise<{ ok: boolean; error?: string }>
}

/** Everything the Database tables read: characters + graphics, tilesets, maps and scenes. */
export function useDatabaseData(): DatabaseData {
  const sprites = useSpriteAssets()
  const [tilesets, setTilesets] = useState<TilesetData[]>([])
  const [tilesetFolders, setTilesetFolders] = useState<string[]>([])
  const [mapFiles, setMaps] = useState<MapData[]>([])

  const loadOthers = useCallback(async () => {
    const api = window.electronAPI
    const [t, m] = await Promise.all([api?.getTilesets?.().catch(() => undefined), api?.getMaps?.().catch(() => undefined)])
    if (t?.success) {
      setTilesets(readTilesets(t.tilesets ?? []))
      setTilesetFolders(t.folders ?? [])
    }
    if (m?.success) setMaps((m.maps ?? []).map(migrateLoadedMap))
  }, [])

  useEffect(() => {
    void loadOthers()
  }, [loadOthers])

  const [restored, setRestored] = useState(0)
  useReloadOnRestore(['tilesets', 'maps'], async () => {
    await loadOthers()
    setRestored((n) => n + 1)
  })

  const reloadSprites = sprites.reload
  const reload = useCallback(async () => {
    await Promise.all([reloadSprites(), loadOthers()])
  }, [reloadSprites, loadOthers])

  const tilesetOps = useTilesetOps(reload)
  const saveAutotiles = useCallback(async (tileset: TilesetData, sets: AutotileSet[]) => {
    setTilesets((list) => list.map((t) => (t.fileName === tileset.fileName ? { ...t, autotiles: sets.length ? sets : undefined } : t)))
    try {
      const r = await window.electronAPI?.saveTilesetAutotiles?.(tileset.folderPath, tileset.fileName, sets)
      if (!r) return { ok: false, error: 'The editor API is not available' }
      return r.success ? { ok: true } : { ok: false, error: r.error ?? 'Could not save the autotiles' }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }, [])
  /** Stores a tileset's atlas, tiles' data and cell sizes (Database › Tilesets › Setup / Select / Paint; null takes one out). */
  const saveTilesetMeta = useCallback(async (tileset: TilesetData, patch: TilesetMetaPatch) => {
    setTilesets((list) => list.map((t) => {
      if (t.fileName !== tileset.fileName) return t
      const { atlas = t.atlas, tiles = t.tiles, cellSizes = t.cellSizes } = patch
      return { ...t, atlas: atlas ?? undefined, tiles: tiles ?? undefined, cellSizes: cellSizes ?? undefined }
    }))
    try {
      const r = await window.electronAPI?.saveTilesetMeta?.(tileset.folderPath, tileset.fileName, patch)
      if (!r) return { ok: false, error: 'The editor API is not available' }
      return r.success ? { ok: true } : { ok: false, error: r.error ?? 'Could not save the tileset' }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }, [])
  const scenes = useSceneDocuments()
  const { speakers } = useTexts()
  const uiThemes = useGameUiThemes()
  const maps = useMemo(() => [...scenes.filter((s) => s.scene?.map), ...mapFiles], [scenes, mapFiles])
  const documents = useMemo(() => [...scenes, ...mapFiles], [scenes, mapFiles])
  const refs = useMemo(() => buildProjectReferences(documents as never, Object.values(sprites.characters).map((c) => ({ id: c.id, def: c.def })), speakers, uiThemes), [documents, sprites.characters, speakers, uiThemes])
  return useMemo(() => ({ sprites, tilesets, tilesetFolders, tilesetOps, maps, mapFiles, documents, refs, reload, restored, saveAutotiles, saveTilesetMeta }), [sprites, tilesets, tilesetFolders, tilesetOps, maps, mapFiles, documents, refs, reload, restored, saveAutotiles, saveTilesetMeta])
}
