import { useState, useCallback } from 'react'
import { usePersistedSet } from '@/lib/openState'
import { TilesetData } from '@/types/editor'
import { withAutotiles } from '@/lib/autotiles'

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
      setTilesets(withAutotiles(res.tilesets || []))
    }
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
    toggleFolder,
  }
}
