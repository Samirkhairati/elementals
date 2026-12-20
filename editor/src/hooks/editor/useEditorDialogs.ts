import { useState, useCallback } from 'react'
import { mapSaveQueue } from '@/lib/saveQueue'
import type { NewLevel } from '../../../../shared/levelConvert'

interface UseEditorDialogsOptions {
  mapFolders: string[]
  setExpandedMapFolders: React.Dispatch<React.SetStateAction<Set<string>>>
  loadData: () => Promise<void>
  /** New Map: makes the level scene (`folder` is the maps folder it was asked for in, below scenes/maps) and opens it. */
  onCreateLevel: (level: NewLevel, folder: string | null) => void | Promise<void>
  onRenameLayer?: (id: string, newName: string) => void
}

export function useEditorDialogs(options: UseEditorDialogsOptions) {
  const {
    mapFolders,
    setExpandedMapFolders,
    loadData,
    onCreateLevel,
    onRenameLayer,
  } = options

  // Dialog open/data states
  const [renameDialog, setRenameDialog] = useState<{
    open: boolean
    type: 'folder' | 'map-folder' | 'map' | 'layer'
    oldPath?: string
    oldName?: string
    targetFolder?: string | null
  }>({ open: false, type: 'folder' })
  const [renameInput, setRenameInput] = useState('')

  const [createMapDialog, setCreateMapDialog] = useState<{
    open: boolean
    parentPath?: string | null
  }>({ open: false })
  // `width` / `height` are tiles; with `unit: 'pixels'` the map is made from `pixelWidth` x `pixelHeight` instead.
  const [createMapData, setCreateMapData] = useState<{ name: string; width: number; height: number; unit: 'tiles' | 'pixels'; pixelWidth: number; pixelHeight: number }>({ name: '', width: 50, height: 50, unit: 'tiles', pixelWidth: 1280, pixelHeight: 720 })

  const [createMapFolderDialog, setCreateMapFolderDialog] = useState<{
    open: boolean
    parentPath?: string | null
  }>({ open: false })
  const [createMapFolderName, setCreateMapFolderName] = useState('')

  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean
    title: string
    description: string
    action: () => void
    /** The confirm button's words (default Delete). */
    confirmLabel?: string
  }>({ open: false, title: '', description: '', action: () => {} })

  // ── Universal Rename Confirmation ─────────────────────────────────────────
  const handleConfirmRename = useCallback(async () => {
    const cleanName = renameInput.trim()
    if (!cleanName) {
      alert('Name cannot be empty')
      return
    }
    if (renameDialog.type === 'layer' && renameDialog.oldPath) {
      onRenameLayer?.(renameDialog.oldPath, cleanName)
      setRenameDialog({ open: false, type: 'folder' })
      return
    }
    if (!window.electronAPI) return
    let res
    if (renameDialog.type === 'map-folder' && renameDialog.oldPath) {
      // Pending debounced autosaves target the old path: write them before the files move.
      await mapSaveQueue.flushAll()
      res = await window.electronAPI.renameMapFolder(renameDialog.oldPath, cleanName)
    } else if (renameDialog.type === 'map' && renameDialog.oldPath) {
      await mapSaveQueue.flushAll()
      res = await window.electronAPI.renameMap(
        renameDialog.targetFolder || null,
        renameDialog.oldPath,
        cleanName
      )
    }
    if (res?.success) {
      setRenameDialog({ open: false, type: 'folder' })
      loadData()
    } else {
      alert(res?.error)
    }
  }, [renameInput, renameDialog, loadData, onRenameLayer])

  // ── Create Map Folder Confirmation ────────────────────────────────────────
  const handleConfirmCreateMapFolder = useCallback(async () => {
    const cleanName = createMapFolderName.trim()
    if (!cleanName) {
      alert('Folder name cannot be empty')
      return
    }
    const targetPath = createMapFolderDialog.parentPath
      ? `${createMapFolderDialog.parentPath}/${cleanName}`
      : cleanName
    if (mapFolders.includes(targetPath)) {
      alert(`A folder named "${cleanName}" already exists in this location.`)
      return
    }
    if (!window.electronAPI) return
    const res = await window.electronAPI.createMapFolder(
      createMapFolderDialog.parentPath || null,
      cleanName
    )
    if (res.success) {
      if (createMapFolderDialog.parentPath) {
        setExpandedMapFolders(prev => new Set(prev).add(createMapFolderDialog.parentPath!))
      }
      setCreateMapFolderDialog({ open: false })
      document.body.style.pointerEvents = ''
      loadData()
    } else {
      alert(res.error)
    }
  }, [createMapFolderName, createMapFolderDialog, mapFolders, setExpandedMapFolders, loadData])

  // ── Create Map Confirmation ───────────────────────────────────────────────
  const handleConfirmCreateMap = useCallback(async () => {
    const cleanName = createMapData.name.trim()
    const byPixels = createMapData.unit === 'pixels'
    const width = byPixels ? Math.ceil(createMapData.pixelWidth / 32) : createMapData.width
    const height = byPixels ? Math.ceil(createMapData.pixelHeight / 32) : createMapData.height
    if (!cleanName || width <= 0 || height <= 0) {
      alert('Invalid map data')
      return
    }
    // A new map is a level scene (docs/scenes-and-maps-plan.md phase 5), not a file of project/maps.
    setCreateMapDialog({ open: false })
    document.body.style.pointerEvents = ''
    await onCreateLevel({ name: cleanName, width, height, ...(byPixels ? { pixelWidth: createMapData.pixelWidth, pixelHeight: createMapData.pixelHeight } : {}) }, createMapDialog.parentPath || null)
  }, [createMapData, createMapDialog, onCreateLevel])

  return {
    renameDialog,
    setRenameDialog,
    renameInput,
    setRenameInput,
    handleConfirmRename,
    createMapFolderDialog,
    setCreateMapFolderDialog,
    createMapFolderName,
    setCreateMapFolderName,
    handleConfirmCreateMapFolder,
    createMapDialog,
    setCreateMapDialog,
    createMapData,
    setCreateMapData,
    handleConfirmCreateMap,
    confirmDialog,
    setConfirmDialog,
  }
}
