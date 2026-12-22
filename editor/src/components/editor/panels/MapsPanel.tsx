import React, { useState } from 'react'
import {
  Map as MapIcon,
  Plus,
  FolderPlus,
  Edit2,
  Trash2,
  Download,
  Gamepad2,
  Package,
  Scaling, Settings2, Shapes } from 'lucide-react'
import { MapData } from '@/types/editor'
import { newMapScene } from '@/lib/sceneDocument'
import { getSceneLibrary, loadSceneLibrary, saveSceneFile } from '@/lib/sceneLibrary'
import { ScenesSection, type ScenesSectionProps } from './ScenesSection'
import { TreeChevron, TreeCount, TreeLeafGap } from '../ui/tree'
import { useRememberedOpen } from '@/lib/openState'
import { usePick } from '@/hooks/usePick'

/** The drop-target key of the `maps` folder row itself (the top of project/maps). */
const ROOT_DROP = '\u0000maps'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'

function RootContextMenuContent({
  onOpenCreateMap,
  onConvertMaps,
}: {
  onOpenCreateMap: () => void
  /** Convert maps to scenes… (only while project/maps holds maps). */
  onConvertMaps?: () => void
}) {
  return (
    <ContextMenuContent>
      <ContextMenuItem onClick={onOpenCreateMap}>
        <Plus />
        New Map
      </ContextMenuItem>
      {onConvertMaps && (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => setTimeout(onConvertMaps, 0)}>
            <Shapes />
            Convert maps to scenes…
          </ContextMenuItem>
        </>
      )}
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
  /** Convert maps to scenes… (the maps folder's menu): every map of project/maps becomes a level scene. */
  handleConvertMaps?: (only?: MapData) => void
  /** Right-click › Settings…: the map's settings for the game (player z-index, size). */
  handleMapSettings?: (m: MapData) => void
  handleMapDrop: (e: React.DragEvent, targetFolder: string | null) => void
  onSelectMap: (m: MapData) => void
  /** Double-click: keep the map's preview tab. */
  keepMap?: (m: MapData) => void
  /** The scenes of the library: the maps become the `maps` folder of the Scenes list (omitted: the maps folder alone). */
  scenes?: ScenesSectionProps
}

const SCENE_KEY = 'scene:'
/** What the list highlights: a scene by its id, a map file by its folder and name. */
const rowKey = (m: MapData) => (m.scene ? SCENE_KEY + m.scene.id : `map:${m.folderPath || ''}/${m.fileName}`)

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
  handleConvertMaps,
  handleMapSettings,
  handleMapDrop,
  onSelectMap,
  keepMap,
  scenes,
}: MapsPanelProps) {
  const [mapsOpen, setMapsOpen] = useRememberedOpen('panel.scenes.maps', true)
  const [draggedFileName, setDraggedFileName] = useState<string | null>(null)
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null)
  const [mapDropTarget, setMapDropTarget] = useState<{
    fileName: string
    position: 'top' | 'bottom'
  } | null>(null)

  // The clicked map or scene is highlighted at once; opening it (its tab, the canvas) follows the paint.
  const { shown, pick } = usePick(activeMap ? rowKey(activeMap) : '')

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
                    className="ed-row gap-1.5"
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
                    <TreeChevron open={isExpanded} />
                    <span className="ed-row-label flex-initial" title={folderName}>{folderName}</span>
                    <TreeCount count={subFolders.length + subMaps.length} />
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
          const isSelected = shown === rowKey(m)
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
                  onClick={() => pick(rowKey(m), () => onSelectMap(m))}
                  onDoubleClick={() => keepMap?.(m)}
                  data-testid={`map-row-${m.fileName}`}
                  className="ed-row gap-1.5"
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

                  <TreeLeafGap />
                  <MapIcon className="text-emerald-400" />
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

  const mapCount = maps.filter((m) => !m.scene).length
  const mapsFolder = (extra: React.ReactNode[] = [], levels = 0) => (
    <div className="group/folder" data-testid="maps-folder">
      <ContextMenu>
        <ContextMenuTrigger>
          <div
            className="ed-row gap-1.5"
            data-drop={dragOverFolder === ROOT_DROP ? 'true' : undefined}
            data-testid="maps-folder-row"
            title="The levels the game loads: the level scenes of scenes/maps (and the map files of project/maps until they are converted)"
            onDragOver={(e) => {
              e.preventDefault()
              setDragOverFolder(ROOT_DROP)
              setMapDropTarget(null)
            }}
            onDragLeave={() => {
              if (dragOverFolder === ROOT_DROP) setDragOverFolder(null)
            }}
            onDrop={(e) => {
              setDragOverFolder(null)
              setMapDropTarget(null)
              handleMapDrop(e, null)
            }}
            onClick={() => setMapsOpen(!mapsOpen)}
          >
            <TreeChevron open={mapsOpen} />
            <span className="ed-row-label flex-initial">maps</span>
            <TreeCount count={mapCount + levels} title="Maps in the project" />
          </div>
        </ContextMenuTrigger>
        <RootContextMenuContent onOpenCreateMap={() => openCreateMap(null)} onConvertMaps={maps.length > 0 && handleConvertMaps ? () => handleConvertMaps() : undefined} />
      </ContextMenu>
      {mapsOpen && (
        <div className="ed-tree-children mt-0.5">
          {maps.length === 0 && mapFolders.length === 0 && extra.length === 0 ? <div className="ed-empty">No maps yet: right-click maps to make one.</div> : renderMapTree(null, 0)}
          {extra}
        </div>
      )}
    </div>
  )

  if (!scenes) return <div className="flex min-h-full w-full flex-col">{mapsFolder()}</div>
  return (
    <ScenesSection
      {...scenes}
      activeId={shown.startsWith(SCENE_KEY) ? shown.slice(SCENE_KEY.length) : undefined}
      openScene={(id) => pick(SCENE_KEY + id, () => scenes.openScene(id))}
      maps={{ folder: mapsFolder, count: mapCount, onNewMap: (folder) => openCreateMap(folder ?? null) }}
    />
  )
}
