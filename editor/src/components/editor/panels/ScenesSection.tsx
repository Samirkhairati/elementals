// The Scenes list (the dock panel `maps`, titled SCENES; docs/scenes-and-maps-plan.md phases 1 and 5): a Maps | Scenes switch on
// top and one of the two below it. Maps = every level (a scene with `level`, wherever its folder is; those of scenes/maps without
// that folder's row), after the map files of project/maps a project has not converted yet (the Maps panel builds those rows).
// Scenes = the rest of the library in folders (project/scenes, then the legacy prefabs.json entries and the built-in ones).
// The switch follows what is being edited. A click shows a row in a preview tab, a double-click keeps it; the one being edited is
// highlighted, the others open in a tab carry a dot. The + makes a map (a level scene) or a scene, whichever is listed.
// Right-click: Open, New Scene…, New Inherited Scene…, Rename…, Delete… (asks first, counting the instances it would orphan).

import { memo, useEffect, useMemo, useRef, useState, type DragEventHandler, type ReactNode } from 'react'
import { ExternalLink, Gamepad2, Map as MapIcon, Pencil, Plus, Shapes, Split, Trash2 } from 'lucide-react'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { prefabTree, type PrefabFolder } from '../../../../../shared/prefabs'
import type { SceneEntry } from '../../../../../shared/scenes'
import { LEVELS_FOLDER } from '../../../../../shared/levelConvert'
import type { MapData } from '@/types/editor'
import { deleteSceneEntry, useSceneLibrary } from '@/lib/sceneLibrary'
import { countSceneInstances } from '@/lib/sceneDocument'
import { useRememberedOpen, useRememberedPaths } from '@/lib/openState'
import { useStableHandlers } from '@/hooks/useStableHandlers'
import { NamedIcon } from '../ui/icons'
import { InfoTip, Segmented } from '../ui/controls'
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

/** What the Maps panel puts into the list: the map files (project/maps) and what making or moving a map needs. */
export interface ScenesListMaps {
  /** The rows of the map files, above the levels. */
  rows: ReactNode
  /** How many map files there are. */
  count: number
  /** A map file is the one being edited (levels are known by `activeId`). */
  active: boolean
  /** New Map… (a level scene), in `folder` below scenes/maps when it is asked for on one. */
  onNewMap: (folder?: string | null) => void
  /** Convert maps to scenes… (only while there are map files). */
  onConvert?: () => void
  /** Dropping a map file on the free space moves it to the top of project/maps. */
  onRootDrop: DragEventHandler
}

type ListKind = 'maps' | 'scenes'

const isLevel = (entry: SceneEntry) => entry.source === 'file' && !!entry.file.level

/** The levels in folders: those of scenes/maps at the top (New Map writes them there), the others under their own folder. */
function levelTree(levels: readonly SceneEntry[]): PrefabFolder {
  const tree = prefabTree(levels)
  const own = tree.folders.find((f) => f.path === LEVELS_FOLDER)
  if (!own) return tree
  return { ...tree, folders: [...own.folders, ...tree.folders.filter((f) => f !== own)], prefabs: [...own.prefabs, ...tree.prefabs] }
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
          <NamedIcon name={entry.icon ?? (isLevel(entry) ? 'map' : 'package')} className={`h-3.5 w-3.5 shrink-0 ${isLevel(entry) ? 'text-emerald-400' : 'text-violet-400'}`} />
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
        {isLevel(entry) && canExport && (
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
  const [scenesShown, setScenesShown] = useRememberedOpen('panel.scenes.kind', false)
  // Without the Maps panel around it there is nothing to switch: the whole library is listed.
  const kind: ListKind = maps && !scenesShown ? 'maps' : 'scenes'
  const { levels, others } = useMemo(() => {
    const levels = lib.entries.filter(isLevel)
    return { levels, others: lib.entries.filter((e) => !isLevel(e)) }
  }, [lib.entries])
  const hasMaps = !!maps
  const tree = useMemo(() => (kind === 'maps' ? levelTree(levels) : prefabTree(hasMaps ? others : lib.entries)), [kind, levels, others, hasMaps, lib.entries])

  // Opening a map or a scene from elsewhere (a tab, a warp, an instance) shows its list; the author's own switch stays until then.
  const activeEntry = activeId ? lib.entries.find((e) => e.id === activeId) : undefined
  const activeKind: ListKind | undefined = maps?.active || (activeEntry && isLevel(activeEntry)) ? 'maps' : activeEntry ? 'scenes' : undefined
  const activeKey = activeKind && `${activeKind}:${activeId ?? ''}`
  const followed = useRef(activeKey)
  useEffect(() => {
    if (!activeKey || followed.current === activeKey) return
    followed.current = activeKey
    setScenesShown(activeKind === 'scenes')
  }, [activeKey, activeKind, setScenesShown])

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
            {kind === 'maps' ? (
              // A level of another folder (demo/…) is listed under it, but New Map writes into scenes/maps.
              <ContextMenuItem onClick={() => maps?.onNewMap(sub.path.startsWith(`${LEVELS_FOLDER}/`) ? sub.path.slice(LEVELS_FOLDER.length + 1) : null)}>
                <MapIcon />
                New Map…
              </ContextMenuItem>
            ) : (
              <ContextMenuItem onClick={() => setTimeout(() => openPrefabDialog({ mode: 'new', folder: sub.path }), 0)}>
                <Plus />
                New Scene…
              </ContextMenuItem>
            )}
          </ContextMenuContent>
        </ContextMenu>,
        ...(isOpen ? folderRows(sub, depth + 1) : []),
      ]
    }),
    ...folder.prefabs.map((p) => sceneRow(p as SceneEntry, depth)),
  ]

  const newScene = () => openPrefabDialog({ mode: 'new', folder: '' })
  const mapTotal = (maps?.count ?? 0) + levels.length
  const makeNew = kind === 'maps' ? () => maps?.onNewMap() : () => setTimeout(newScene, 0)
  const newLabel = kind === 'maps' ? 'New Map…' : 'New Scene…'
  return (
    <div className="flex min-h-full w-full flex-col gap-0.5" data-testid="scenes-section">
      <div className="mb-1.5 flex items-center gap-1" data-testid="scenes-header">
        {maps ? (
          <Segmented<ListKind>
            aria-label="List"
            className="min-w-0 flex-1 [&>button]:min-w-0 [&>button]:flex-1 [&>button]:justify-center"
            value={kind}
            onChange={(next) => setScenesShown(next === 'scenes')}
            options={[
              { value: 'maps', label: 'Maps', title: `The levels the game loads (${mapTotal})` },
              { value: 'scenes', label: 'Scenes', title: `Saved node trees you place in maps and other scenes (${others.length})` },
            ]}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate px-1 text-[11px] text-muted-foreground">
            {lib.entries.length} scene{lib.entries.length === 1 ? '' : 's'}
          </span>
        )}
        <InfoTip>
          Maps are the levels the game loads: scenes with a size and settings. Scenes are saved node trees (a house, a tree, a character) that maps and other scenes place as instances: saving one updates every instance. Click a row to show it in a preview tab (title in italics), which the next click replaces; edit it or double-click it to keep the tab. Right-click for more.
        </InfoTip>
        <button type="button" className="ed-iconbtn" title={newLabel} aria-label={newLabel} data-testid="scenes-new" onClick={makeNew}>
          <Plus />
        </button>
      </div>
      {kind === 'maps' && maps?.rows}
      {folderRows(tree, 0)}
      {/* The free space below the rows: right-click makes a new one of what is listed. */}
      <ContextMenu>
        <ContextMenuTrigger className="block min-h-[3rem] w-full flex-1" data-testid="scenes-empty-space" {...(kind === 'maps' && maps ? { onDragOver: (e) => e.preventDefault(), onDrop: maps.onRootDrop } : {})}>
          {(kind === 'maps' ? mapTotal : maps ? others.length : lib.entries.length) === 0 && (
            <div className="ed-empty">{kind === 'maps' ? 'No maps yet: right-click to make one.' : 'No scenes yet: right-click to make one.'}</div>
          )}
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onClick={makeNew}>
            {kind === 'maps' ? <MapIcon /> : <Plus />}
            {newLabel}
          </ContextMenuItem>
          {kind === 'maps' && maps?.onConvert && (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem onClick={() => setTimeout(() => maps.onConvert?.(), 0)}>
                <Shapes />
                Convert maps to scenes…
              </ContextMenuItem>
            </>
          )}
        </ContextMenuContent>
      </ContextMenu>
    </div>
  )
}
