// The Scenes list (the dock panel `maps`, titled SCENES; docs/scenes-and-maps-plan.md phases 1 and 5): the project's maps as a
// `maps` folder (the levels of scenes/maps, and the map files of project/maps a project has not converted yet; the Maps panel
// builds that row), then the library's scenes in folders (project/scenes, then the legacy prefabs.json entries and the
// built-in ones). A click shows one in a preview tab, a double-click keeps it; the one being edited is highlighted, the others
// open in a tab carry a dot. The header's + makes a map (a level scene) or a scene.
// Right-click: Open, New Scene…, New Inherited Scene…, Rename…, Delete… (asks first, counting the instances it would orphan).

import { memo, useMemo, useState, type ReactNode } from 'react'
import { ExternalLink, Gamepad2, Map as MapIcon, Package, Pencil, Plus, Split, Trash2 } from 'lucide-react'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { prefabTree, type PrefabFolder } from '../../../../../shared/prefabs'
import type { SceneEntry } from '../../../../../shared/scenes'
import { LEVELS_FOLDER } from '../../../../../shared/levelConvert'
import type { MapData } from '@/types/editor'
import { deleteSceneEntry, useSceneLibrary } from '@/lib/sceneLibrary'
import { countSceneInstances } from '@/lib/sceneDocument'
import { useRememberedPaths } from '@/lib/openState'
import { useStableHandlers } from '@/hooks/useStableHandlers'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { NamedIcon } from '../ui/icons'
import { InfoTip } from '../ui/controls'
import { RenameInput } from '../ui/RenameInput'
import { TreeChevron, TreeCount, treeIndent } from '../ui/tree'
import { openPrefabDialog } from '../dialogs/PrefabDialogs'

export interface ScenesSectionProps {
  openScene: (id: string) => void
  /** Every loaded map and open scene (the instances deleting a scene would orphan are counted in them). */
  documents: readonly MapData[]
  /** The scene ids open in a tab. */
  openIds?: ReadonlySet<string>
  /** The scene being edited (the active tab), if a scene is. */
  activeId?: string
  /** Double-click: keep the scene's preview tab. */
  keepScene?: (id: string) => void
  renameScene: (id: string, name: string) => void
  setConfirmDialog: (v: { open: boolean; title: string; description: string; action: () => void }) => void
  /** Export to Game of a level scene (a scene with `level`): its game map, `data/maps/<game id>.json`. */
  exportLevel?: (id: string) => void
}

const READ_ONLY = 'Listed from prefabs.json (or built in): open it and edit it, and saving it makes a scene file.'

/** What the Maps panel puts into the list: its `maps` folder row (with the map tree), and the map entries of the + menu. */
export interface ScenesListMaps {
  /** The `maps` folder row and its tree, with `extra` rows (the levels, scenes/maps) listed after the map files; `levels` counts them. */
  folder: (extra: ReactNode[], levels: number) => ReactNode
  /** The map files (project/maps). */
  count: number
  /** New Map… (a level scene), in `folder` below the maps folder when it is asked for on one. */
  onNewMap: (folder?: string | null) => void
}

interface SceneRowActions {
  open: (id: string) => void
  keep: (id: string) => void
  rename: (id: string, name: string) => void
  startRename: (id: string) => void
  stopRename: () => void
  remove: (entry: SceneEntry) => void
  exportLevel: (id: string) => void
}

/** One scene (or level) of the list, with its menu. */
const LibrarySceneRow = memo(function LibrarySceneRow({ entry, depth, selected, inTab, renaming, canExport, actions }: { entry: SceneEntry; depth: number; selected: boolean; inTab: boolean; renaming: boolean; canExport: boolean; actions: SceneRowActions }) {
  const fileScene = entry.source === 'file'
  return (
    <ContextMenu>
      <ContextMenuTrigger>
        <div
          className="ed-row gap-1.5"
          data-selected={selected ? 'true' : undefined}
          style={treeIndent(depth, true)}
          data-testid={`scene-row-${entry.id}`}
          title={`${entry.id}${fileScene ? '' : ' (from prefabs.json)'}`}
          onClick={() => {
            if (!renaming) actions.open(entry.id)
          }}
          onDoubleClick={() => actions.keep(entry.id)}
        >
          <NamedIcon name={entry.icon ?? 'package'} className={`h-3.5 w-3.5 shrink-0 ${fileScene && entry.file.level ? 'text-emerald-400' : 'text-violet-400'}`} />
          {renaming ? (
            <RenameInput initial={entry.name} label="Scene name" onRename={(name) => actions.rename(entry.id, name)} onClose={actions.stopRename} />
          ) : (
            <span className="ed-row-label">{entry.name}</span>
          )}
          {!fileScene && <span className="ed-badge">prefab</span>}
          {inTab && <span className="ml-auto mr-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" title="Open in a tab" data-testid={`scene-open-${entry.id}`} />}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={() => actions.open(entry.id)}>
          <ExternalLink />
          Open
        </ContextMenuItem>
        <ContextMenuItem onClick={() => setTimeout(() => openPrefabDialog({ mode: 'inherit', sceneId: entry.id }), 0)}>
          <Split />
          New Inherited Scene…
        </ContextMenuItem>
        {fileScene && entry.file.level && canExport && (
          <ContextMenuItem onClick={() => actions.exportLevel(entry.id)}>
            <Gamepad2 />
            Export to Game
          </ContextMenuItem>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem disabled={!fileScene} title={fileScene ? undefined : READ_ONLY} onClick={() => setTimeout(() => actions.startRename(entry.id), 60)}>
          <Pencil />
          Rename…
        </ContextMenuItem>
        <ContextMenuItem destructive disabled={!fileScene} title={fileScene ? undefined : READ_ONLY} onClick={() => setTimeout(() => actions.remove(entry), 0)}>
          <Trash2 />
          Delete…
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
})

export function ScenesSection({ openScene, keepScene, documents, openIds, activeId, renameScene, setConfirmDialog, exportLevel, maps }: ScenesSectionProps & { maps?: ScenesListMaps }) {
  const lib = useSceneLibrary()
  const folders = useRememberedPaths('tree.panel.scenes')
  const [renaming, setRenaming] = useState<string | null>(null)
  const tree = useMemo(() => prefabTree(lib.entries), [lib.entries])

  const confirmDelete = (entry: SceneEntry) => {
    const { inMaps, inScenes } = countSceneInstances(entry.id, documents, lib.entries)
    const orphans = [inMaps > 0 && `${inMaps} instance${inMaps === 1 ? '' : 's'} on maps`, inScenes > 0 && `${inScenes} in other scenes`].filter(Boolean).join(' and ')
    setConfirmDialog({
      open: true,
      title: 'Delete Scene',
      description:
        `Delete the scene "${entry.name}"? ` +
        (orphans ? `It has ${orphans}: they become empty Nodes (a missing scene) until you restore it.` : 'No map or scene holds an instance of it.'),
      action: () => deleteSceneEntry(entry.id),
    })
  }

  // Rows draw again only when what they show changes (a click highlights one row, not the whole list).
  const actions = useStableHandlers<SceneRowActions>({
    open: openScene,
    keep: (id) => keepScene?.(id),
    rename: renameScene,
    startRename: setRenaming,
    stopRename: () => setRenaming(null),
    remove: confirmDelete,
    exportLevel: (id) => exportLevel?.(id),
  })
  const sceneRow = (entry: SceneEntry, depth: number): ReactNode => (
    <LibrarySceneRow
      key={entry.id}
      entry={entry}
      depth={depth}
      selected={entry.id === activeId}
      inTab={!!openIds?.has(entry.id) && entry.id !== activeId}
      renaming={renaming === entry.id}
      canExport={!!exportLevel}
      actions={actions}
    />
  )

  const folderRows = (folder: PrefabFolder, depth: number): ReactNode[] => [
    ...folder.folders.flatMap((sub) => {
      const isOpen = folders.isOpen(sub.path)
      return [
        <ContextMenu key={`folder:${sub.path}`}>
          <ContextMenuTrigger>
            <div className="ed-row gap-1.5" style={treeIndent(depth, false)} data-testid={`scene-folder-${sub.path}`} onClick={() => folders.toggle(sub.path)}>
              <TreeChevron open={isOpen} />
              <span className="ed-row-label flex-initial">{sub.name}</span>
              <TreeCount count={sub.folders.length + sub.prefabs.length} />
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            {maps && sub.path.startsWith(`${LEVELS_FOLDER}/`) && (
              <ContextMenuItem onClick={() => maps.onNewMap(sub.path.slice(LEVELS_FOLDER.length + 1))}>
                <MapIcon />
                New Map…
              </ContextMenuItem>
            )}
            <ContextMenuItem onClick={() => setTimeout(() => openPrefabDialog({ mode: 'new', folder: sub.path }), 0)}>
              <Plus />
              New Scene…
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>,
        ...(isOpen ? folderRows(sub, depth + 1) : []),
      ]
    }),
    ...folder.prefabs.map((p) => sceneRow(p as SceneEntry, depth)),
  ]

  // The levels (scenes/maps: New Map and Convert maps to scenes write them there) are listed in the maps folder.
  const mapScenes = maps ? tree.folders.find((f) => f.path === LEVELS_FOLDER) : undefined
  const listed = mapScenes ? { ...tree, folders: tree.folders.filter((f) => f !== mapScenes) } : tree
  const levels = maps ? lib.entries.filter((e) => e.id.startsWith(`${LEVELS_FOLDER}/`)).length : 0
  const mapTotal = (maps?.count ?? 0) + levels
  const newScene = () => openPrefabDialog({ mode: 'new', folder: '' })
  return (
    <div className="flex min-h-full w-full flex-col gap-0.5" data-testid="scenes-section">
      <div className="mb-1 flex items-center gap-1 px-1 text-[11px] text-muted-foreground" data-testid="scenes-header">
        <span className="min-w-0 truncate">
          {maps ? `${mapTotal} map${mapTotal === 1 ? '' : 's'} · ` : ''}
          {lib.entries.length - levels} scene{lib.entries.length - levels === 1 ? '' : 's'}
        </span>
        <InfoTip>
          Everything you build, in one list. Maps are the levels the game loads, in the maps folder: level scenes of project/scenes/maps (a scene that is a whole map, with a size and settings). Scenes (project/scenes) are saved node trees that maps and other scenes place as instances: saving one updates every instance. Click a map or scene to show it in a preview tab (title in italics), which the next click replaces; edit it or double-click it to keep the tab. Right-click for more.
        </InfoTip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ed-iconbtn ml-auto" title="New…" aria-label="New" data-testid="scenes-new">
              <Plus />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {maps && (
              <DropdownMenuItem onSelect={() => maps.onNewMap()} data-testid="scenes-new-map">
                <MapIcon />
                New Map…
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => setTimeout(newScene, 0)} data-testid="scenes-new-scene">
              <Package />
              New Scene…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {maps?.folder(mapScenes ? folderRows(mapScenes, 0) : [], levels)}
      {folderRows(listed, 0)}
      {/* The free space below the rows: right-click makes a new scene. */}
      <ContextMenu>
        <ContextMenuTrigger className="block min-h-[3rem] w-full flex-1" data-testid="scenes-empty-space">
          {lib.entries.length === 0 && <div className="ed-empty">No scenes yet: right-click to make one.</div>}
        </ContextMenuTrigger>
        <ContextMenuContent>
          {maps && (
            <ContextMenuItem onClick={() => maps.onNewMap()}>
              <MapIcon />
              New Map…
            </ContextMenuItem>
          )}
          <ContextMenuItem onClick={() => setTimeout(newScene, 0)}>
            <Plus />
            New Scene…
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </div>
  )
}
