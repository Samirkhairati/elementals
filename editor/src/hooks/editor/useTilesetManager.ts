import { useState, useCallback } from 'react'
import { usePersistedSet } from '@/lib/openState'
import { TilesetData } from '@/types/editor'
import { readTilesets } from '@/lib/autotiles'
import { patchTilesetLook } from '@/lib/tileDraw'
import { DEFAULT_ATLAS, type TileData } from '../../../../shared/tileset'

export function useTilesetManager() {
  const [tilesets, setTilesets] = useState<TilesetData[]>([])
  const [folders, setFolders] = useState<string[]>([])
  const [activeTileset, setActiveTileset] = useState<TilesetData | null>(null)
  const [expandedFolders, setExpandedFolders] = usePersistedSet('tree.panel.tilesets')
  const [tilesetDimensions, setTilesetDimensions] = useState<{ width: number; height: number } | null>(null)
  const [hoverTile, setHoverTile] = useState<{ x: number; y: number } | null>(null)
  const [tilesetSelectionStart, setTilesetSelectionStart] = useState<{ x: number; y: number } | null>(null)
  const [tilesetSelectionCurrent, setTilesetSelectionCurrent] = useState<{ x: number; y: number } | null>(null)

  const loadTilesets = useCallback(async () => {
    if (!window.electronAPI) return
    const res = await window.electronAPI.getTilesets()
    if (res.success) {
      setFolders(res.folders || [])
      setTilesets(readTilesets(res.tilesets || []))
    }
  }, [])

  /** Writes a tileset's tiles' data (TileData) and shows it at once (Move kinds to the tiles). */
  const saveTilesetTiles = useCallback(async (tileset: TilesetData, tiles: Record<string, TileData>): Promise<boolean> => {
    const r = await window.electronAPI?.saveTilesetMeta?.(tileset.folderPath, tileset.fileName, { tiles })
    if (!r?.success) return false
    patchTilesetLook(tileset.fileName, tileset.atlas ?? DEFAULT_ATLAS, tiles)
    setTilesets((list) => list.map((t) => (t.fileName === tileset.fileName ? { ...t, tiles } : t)))
    return true
  }, [])

  const toggleFolder = useCallback((folder: string) => {
    setExpandedFolders(prev => {
      const next = new Set(prev)
      if (next.has(folder)) next.delete(folder)
      else next.add(folder)
      return next
    })
  }, [setExpandedFolders])

  return {
    tilesets,
    setTilesets,
    folders,
    setFolders,
    activeTileset,
    setActiveTileset,
    expandedFolders,
    setExpandedFolders,
    tilesetDimensions,
    setTilesetDimensions,
    hoverTile,
    setHoverTile,
    tilesetSelectionStart,
    setTilesetSelectionStart,
    tilesetSelectionCurrent,
    setTilesetSelectionCurrent,
    loadTilesets,
    saveTilesetTiles,
    toggleFolder,
  }
}
