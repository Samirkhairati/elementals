import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MapData, TilesetData } from '@/types/editor'
import { migrateLoadedMap } from '@/hooks/editor/useMapManager'
import { useSpriteAssets, type UseSpriteAssets } from '@/hooks/useSpriteAssets'
import { buildProjectReferences, type ProjectReferences } from '@/lib/referenceIndex'
import { useTilesetOps, type TilesetOps } from './useTilesetOps'
import { readTilesets } from '@/lib/autotiles'
import type { AutotileSet } from '../../../../../shared/autotile'
import type { TileAtlas, TileData } from '../../../../../shared/tileset'

export interface DatabaseData {
  sprites: UseSpriteAssets
  tilesets: TilesetData[]
  /** Every folder under project/tilesets, empty ones included. */
  tilesetFolders: string[]
  tilesetOps: TilesetOps
  maps: MapData[]
  /** Where every character / graphic / tileset / flag is used (one index). */
  refs: ProjectReferences
  reload: () => Promise<void>
  /**
   * Stores a tileset's autotile sets (docs/autotiles.md). The list here takes them at once (the editor saves as you label,
   * so it does not re-read the whole library each time); the file follows.
   */
  saveAutotiles: (tileset: TilesetData, sets: AutotileSet[]) => Promise<{ ok: boolean; error?: string }>
  /** Stores a tileset's atlas and its tiles' data (docs/tilesets.md), the same way: the list at once, the file after. */
  saveTilesetMeta: (tileset: TilesetData, patch: { atlas?: TileAtlas | null; tiles?: Record<string, TileData> | null }) => Promise<{ ok: boolean; error?: string }>
}

/** Everything the Database tables read: characters + graphics, tilesets and maps (maps are only read). */
export function useDatabaseData(): DatabaseData {
  const sprites = useSpriteAssets()
  const [tilesets, setTilesets] = useState<TilesetData[]>([])
  const [tilesetFolders, setTilesetFolders] = useState<string[]>([])
  const [maps, setMaps] = useState<MapData[]>([])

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
  /** Stores a tileset's atlas and tiles' data (Database › Tilesets › Setup / Select / Paint; null takes one out). */
  const saveTilesetMeta = useCallback(async (tileset: TilesetData, patch: { atlas?: TileAtlas | null; tiles?: Record<string, TileData> | null }) => {
    setTilesets((list) => list.map((t) => {
      if (t.fileName !== tileset.fileName) return t
      const next = { ...t }
      if ('atlas' in patch) {
        if (patch.atlas) next.atlas = patch.atlas
        else delete next.atlas
      }
      if ('tiles' in patch) {
        if (patch.tiles) next.tiles = patch.tiles
        else delete next.tiles
      }
      return next
    }))
    try {
      const r = await window.electronAPI?.saveTilesetMeta?.(tileset.folderPath, tileset.fileName, patch)
      if (!r) return { ok: false, error: 'The editor API is not available' }
      return r.success ? { ok: true } : { ok: false, error: r.error ?? 'Could not save the tileset' }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }, [])
  const refs = useMemo(() => buildProjectReferences(maps as never, Object.values(sprites.characters).map((c) => ({ id: c.id, def: c.def }))), [maps, sprites.characters])
  return useMemo(() => ({ sprites, tilesets, tilesetFolders, tilesetOps, maps, refs, reload, saveAutotiles, saveTilesetMeta }), [sprites, tilesets, tilesetFolders, tilesetOps, maps, refs, reload, saveAutotiles, saveTilesetMeta])
}
