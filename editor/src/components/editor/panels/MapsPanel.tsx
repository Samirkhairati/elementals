import React, { useState } from 'react'
import {
  Folder as FolderIcon,
  ChevronRight,
  ChevronDown,
  Map as MapIcon,
  Plus,
  FolderPlus,
  Edit2,
  Trash2,
  Download,
  Gamepad2,
  Package,
  Scaling, Settings2 } from 'lucide-react'
import { MapData } from '@/types/editor'
import { newMapScene } from '@/lib/sceneDocument'
import { getSceneLibrary, loadSceneLibrary, saveSceneFile } from '@/lib/sceneLibrary'
import { ScenesSection, type ScenesSectionProps } from './ScenesSection'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'

function RootContextMenuContent({
  onOpenCreateMap,
  onOpenCreateFolder,
}: {
  onOpenCreateMap: () => void
  onOpenCreateFolder: () => void
}) {
  return (
    <ContextMenuContent>
      <ContextMenuItem onClick={onOpenCreateMap}>
        <Plus />
        New Map
      </ContextMenuItem>
      <ContextMenuItem onClick={onOpenCreateFolder}>
        <FolderPlus />
        New Folder
      </ContextMenuItem>
    </ContextMenuContent>
  )
}

interface MapsPanelProps {
  maps: MapData[]
  mapFolders: string[]
  activeMap: MapData | null
  expandedMapFolders: Set<string>
  toggleMapFolder: (folder: string) => void
  setCreateMapData: (v: { name: string; width: number; height: number; unit: 'tiles' | 'pixels'; pixelWidth: number; pixelHeight: number }) => void
  setCreateMapDialog: (v: { open: boolean; parentPath?: string | null }) => void
  setCreateMapFolderName: (v: string) => void
  setCreateMapFolderDialog: (v: { open: boolean; parentPath?: string | null }) => void
  setRenameInput: (v: string) => void
  setRenameDialog: (v: { open: boolean; type: 'folder' | 'map-folder' | 'map' | 'layer'; oldPath?: string; oldName?: string; targetFolder?: string | null }) => void
  handleDeleteMapFolder: (folderPath: string) => void
  handleDeleteMap: (folderPath: string | null, fileName: string) => void
  handleExportMap: (m: MapData) => void
  handleExportMapToGame: (m: MapData) => void
  handleResizeMap: (m: MapData) => void
  /** Right-click › Settings…: the map's settings for the game (player z-index, size). */
  handleMapSettings?: (m: MapData) => void
  handleMapDrop: (e: React.DragEvent, targetFolder: string | null) => void
  onSelectMap: (m: MapData) => void
  /** The scenes of the library, listed under the maps (omitted: no Scenes section). */
  scenes?: ScenesSectionProps
}

export function MapsPanel({
  maps,
  mapFolders,
  activeMap,
  expandedMapFolders,
  toggleMapFolder,
  setCreateMapData,
  setCreateMapDialog,
  setCreateMapFolderName,
  setCreateMapFolderDialog,
  setRenameInput,
  setRenameDialog,
  handleDeleteMapFolder,
  handleDeleteMap,
  handleExportMap,
  handleExportMapToGame,
  handleResizeMap,
  handleMapSettings,
  handleMapDrop,
  onSelectMap,
  scenes,
}: MapsPanelProps) {
  const [draggedFileName, setDraggedFileName] = useState<string | null>(null)
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null)
  const [mapDropTarget, setMapDropTarget] = useState<{
    fileName: string
    position: 'top' | 'bottom'
  } | null>(null)

  const openCreateMap = (parentPath: string | null = null) => {
    setTimeout(() => {
      setCreateMapData({ name: '', width: 50, height: 50, unit: 'tiles', pixelWidth: 1280, pixelHeight: 720 })
      setCreateMapDialog({ open: true, parentPath })
    }, 0)
  }

  /** Save as Map Scene (shared/mapScene.ts): the map as it is now (the open one with its latest edits) becomes a scene, opened in its tab. */
  const saveAsMapScene = async (m: MapData) => {
    if (!scenes) return
    const map = activeMap && !activeMap.scene && activeMap.fileName === m.fileName && activeMap.folderPath === m.folderPath ? activeMap : m
    await loadSceneLibrary()
    const { id, file } = newMapScene(map, getSceneLibrary().entries.map((e) => e.id))
    saveSceneFile(id, file)
    scenes.openScene(id)
  }

  const openCreateFolder = (parentPath: string | null = null) => {
    setTimeout(() => {
      const depthFolders = mapFolders.filter((f) =>
        parentPath ? f.startsWith(parentPath + '/') : !f.includes('/')
      )
      setCreateMapFolderName(`Folder ${depthFolders.length + 1}`)
      setCreateMapFolderDialog({ open: true, parentPath })
    }, 0)
  }

  const handleDragEnd = () => {
    setDraggedFileName(null)
    setDragOverFolder(null)
    setMapDropTarget(null)
  }

  const renderMapTree = (currentPath: string | null, level: number = 0): React.ReactNode => {
    const childrenFolders = mapFolders.filter((f) => {
      if (currentPath === null) return !f.includes('/')
      return f.startsWith(currentPath + '/') && f.substring(currentPath.length + 1).indexOf('/') === -1
    })

    const childrenMaps = maps.filter((m) => m.folderPath === currentPath)

    if (currentPath !== null && childrenFolders.length === 0 && childrenMaps.length === 0) {
      return null
    }

    return (
      <div className="flex flex-col gap-0.5">
        {childrenFolders.map((folder) => {
          const folderName = folder.split('/').pop() || folder
          const isExpanded = expandedMapFolders.has(folder)
          const isFolderDropTarget = dragOverFolder === folder

          const subFolders = mapFolders.filter(
            (f) => f.startsWith(folder + '/') && f.substring(folder.length + 1).indexOf('/') === -1
          )
          const subMaps = maps.filter((m) => m.folderPath === folder)
          const hasChildren = subFolders.length > 0 || subMaps.length > 0

          return (
            <div key={folder} className="group/folder">
              <ContextMenu>
                <ContextMenuTrigger>
                  <div
                    className="ed-row"
                    data-drop={isFolderDropTarget ? 'true' : undefined}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDragOverFolder(folder)
                      setMapDropTarget(null)
                    }}
                    onDragLeave={() => {
                      if (dragOverFolder === folder) setDragOverFolder(null)
                    }}
                    onDrop={(e) => {
                      setDragOverFolder(null)
                      setMapDropTarget(null)
                      handleMapDrop(e, folder)
                    }}
                    onClick={() => {
                      toggleMapFolder(folder)
                    }}
                  >
                    {isExpanded ? (
                      <ChevronDown className="text-muted-foreground" />
                    ) : (
                      <ChevronRight className="text-muted-foreground" />
                    )}
                    <FolderIcon className="text-primary" />
                    <span className="ed-row-label" title={folderName}>{folderName}</span>
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onClick={() => openCreateMap(folder)}>
                    <Plus />
                    New Map
                  </ContextMenuItem>
                  <ContextMenuItem onClick={() => openCreateFolder(folder)}>
                    <FolderPlus />
                    New Subfolder
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    onClick={() => {
                      setTimeout(() => {
                        setRenameInput(folderName)
                        setRenameDialog({ open: true, type: 'map-folder', oldPath: folder })
                      }, 0)
                    }}
                  >
                    <Edit2 />
                    Rename
                  </ContextMenuItem>
                  <ContextMenuItem
                    onClick={() => {
                      setTimeout(() => {
                        handleDeleteMapFolder(folder)
                      }, 0)
                    }}
                    destructive
                  >
                    <Trash2 />
                    Delete Folder
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>

              {isExpanded && hasChildren && (
                <div className="ed-tree-children mt-0.5">
                  {renderMapTree(folder, level + 1)}
                </div>
              )}
            </div>
          )
        })}

        {childrenMaps.map((m) => {
          const isSelected =
            activeMap?.fileName === m.fileName &&
            (activeMap?.folderPath || null) === (m.folderPath || null)
          const isMapDropTarget =
            mapDropTarget?.fileName === m.fileName && draggedFileName !== m.fileName

          return (
            <ContextMenu key={m.fileName}>
              <ContextMenuTrigger>
                <div
                  draggable
                  onDragStart={(e) => {
                    setDraggedFileName(m.fileName)
                    e.dataTransfer.setData('mapFileName', m.fileName)
                    e.dataTransfer.setData('mapSourceFolder', String(m.folderPath))
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    if (draggedFileName === m.fileName) return
                    const rect = e.currentTarget.getBoundingClientRect()
                    const isTop = e.clientY - rect.top < rect.height / 2
                    setMapDropTarget({ fileName: m.fileName, position: isTop ? 'top' : 'bottom' })
                    setDragOverFolder(null)
                  }}
                  onDragEnd={handleDragEnd}
                  onDrop={(e) => {
                    setMapDropTarget(null)
                    setDraggedFileName(null)
                    handleMapDrop(e, m.folderPath)
                  }}
                  onClick={() => onSelectMap(m)}
                  className="ed-row"
                  data-selected={isSelected ? 'true' : undefined}
                >
                  {/* Horizontal drag indicator line */}
                  {isMapDropTarget && (
                    <div
                      className={`absolute left-0 right-0 h-[2px] bg-primary z-30 pointer-events-none rounded-full ${
                        mapDropTarget.position === 'top' ? '-top-[2px]' : '-bottom-[2px]'
                      }`}
                    />
                  )}

                  <MapIcon className="opacity-80" />
                  <span className="ed-row-label" title={m.name}>{m.name}</span>
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem
                  onClick={() => {
                    setTimeout(() => {
                      setRenameInput(m.name)
                      setRenameDialog({
                        open: true,
                        type: 'map',
                        oldName: m.name,
                        oldPath: m.fileName,
                        targetFolder: m.folderPath,
                      })
                    }, 0)
                  }}
                >
                  <Edit2 />
                  Rename
                </ContextMenuItem>
                <ContextMenuItem onClick={() => setTimeout(() => handleResizeMap(m), 0)}>
                  <Scaling />
                  Resize…
                </ContextMenuItem>
                {handleMapSettings && (
                  <ContextMenuItem onClick={() => setTimeout(() => handleMapSettings(m), 0)}>
                    <Settings2 />
                    Settings…
                  </ContextMenuItem>
                )}
                {scenes && (
                  <ContextMenuItem
                    onClick={() => void saveAsMapScene(m)}
                    title="Saves a copy of the map as a scene of project/scenes: it opens like this map, exports as a game map of its own and can be placed into other maps (its tiles and collision come along)"
                    data-testid="save-map-scene"
                  >
                    <Package />
                    Save as Map Scene
                  </ContextMenuItem>
                )}
                <ContextMenuSeparator />
                <ContextMenuItem
                  onClick={() => handleExportMapToGame(m)}
                  title="Writes the map into the game's maps folder"
                >
                  <Gamepad2 />
                  Export to Game
                </ContextMenuItem>
                <ContextMenuItem onClick={() => handleExportMap(m)}>
                  <Download />
                  Export as File…
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem
                  onClick={() => {
                    setTimeout(() => {
                      handleDeleteMap(m.folderPath, m.fileName)
                    }, 0)
                  }}
                  destructive
                >
                  <Trash2 />
                  Delete Map
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          )
        })}
      </div>
    )
  }

  if (maps.length === 0 && mapFolders.length === 0) {
    return (
      <>
      <ContextMenu>
        <ContextMenuTrigger className="block w-full">
          <div
            className="ed-empty"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              setDragOverFolder(null)
              setMapDropTarget(null)
              handleMapDrop(e, null)
            }}
          >
            <p>Right-click here to create a map or folder.</p>
          </div>
        </ContextMenuTrigger>
        <RootContextMenuContent
          onOpenCreateMap={() => openCreateMap(null)}
          onOpenCreateFolder={() => openCreateFolder(null)}
        />
      </ContextMenu>
      {scenes && <ScenesSection {...scenes} />}
      </>
    )
  }

  return (
    <div className="flex min-h-full w-full flex-col">
    <ContextMenu>
      <ContextMenuTrigger className="block min-h-[3rem] w-full flex-1">
        <div
          className="flex min-h-full h-full w-full flex-col gap-0.5"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            setDragOverFolder(null)
            setMapDropTarget(null)
            handleMapDrop(e, null)
          }}
        >
          {renderMapTree(null, 0)}
        </div>
      </ContextMenuTrigger>
      <RootContextMenuContent
        onOpenCreateMap={() => openCreateMap(null)}
        onOpenCreateFolder={() => openCreateFolder(null)}
      />
    </ContextMenu>
    {scenes && <ScenesSection {...scenes} />}
    </div>
  )
}
