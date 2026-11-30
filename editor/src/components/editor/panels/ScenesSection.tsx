// The Scenes section of the Maps panel: the library's scenes in folders (project/scenes, then the legacy prefabs.json entries and
// the built-in ones), each opened in its own tab with a click, like a map. The scene being edited is highlighted, the others
// open in a tab carry a dot. Collapsed by default, remembered like the map folders; the header's + makes a new scene.
// Right-click: Open, New Scene…, New Inherited Scene…, Rename…, Delete… (asks first, counting the instances it would orphan).

import { useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, ExternalLink, Folder as FolderIcon, Package, Pencil, Plus, Split, Trash2 } from 'lucide-react'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { prefabTree, type PrefabFolder } from '../../../../../shared/prefabs'
import type { SceneEntry } from '../../../../../shared/scenes'
import type { MapData } from '@/types/editor'
import { deleteSceneEntry, useSceneLibrary } from '@/lib/sceneLibrary'
import { countSceneInstances } from '@/lib/sceneDocument'
import { useRememberedOpen, useRememberedPaths } from '@/lib/openState'
import { NamedIcon } from '../ui/icons'
import { InfoTip } from '../ui/controls'
import { RenameInput } from '../ui/RenameInput'
import { openPrefabDialog } from '../dialogs/PrefabDialogs'

export interface ScenesSectionProps {
  openScene: (id: string) => void
  /** Every loaded map and open scene (the instances deleting a scene would orphan are counted in them). */
  documents: readonly MapData[]
  /** The scene ids open in a tab. */
  openIds?: ReadonlySet<string>
  /** The scene being edited (the active tab), if a scene is. */
  activeId?: string
  renameScene: (id: string, name: string) => void
  setConfirmDialog: (v: { open: boolean; title: string; description: string; action: () => void }) => void
}

const READ_ONLY = 'Listed from prefabs.json (or built in): open it and edit it, and saving it makes a scene file.'

export function ScenesSection({ openScene, documents, openIds, activeId, renameScene, setConfirmDialog }: ScenesSectionProps) {
  const lib = useSceneLibrary()
  const [open, setOpen] = useRememberedOpen('panel.maps.scenes', false)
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

  const sceneRow = (entry: SceneEntry, depth: number): ReactNode => {
    const fileScene = entry.source === 'file'
    const inTab = openIds?.has(entry.id) && entry.id !== activeId
    return (
      <ContextMenu key={entry.id}>
        <ContextMenuTrigger>
          <div
            className="ed-row"
            data-selected={entry.id === activeId ? 'true' : undefined}
            style={{ paddingLeft: 4 + depth * 14 }}
            data-testid={`scene-row-${entry.id}`}
            title={`${entry.id}${fileScene ? '' : ' (from prefabs.json)'}`}
            onClick={() => {
              if (renaming !== entry.id) openScene(entry.id)
            }}
          >
            <NamedIcon name={entry.icon ?? 'package'} className="text-muted-foreground" />
            {renaming === entry.id ? (
              <RenameInput initial={entry.name} label="Scene name" onRename={(name) => renameScene(entry.id, name)} onClose={() => setRenaming(null)} />
            ) : (
              <span className="ed-row-label">{entry.name}</span>
            )}
            {!fileScene && <span className="ed-badge">prefab</span>}
            {inTab && <span className="ml-auto mr-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" title="Open in a tab" data-testid={`scene-open-${entry.id}`} />}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onClick={() => openScene(entry.id)}>
            <ExternalLink />
            Open
          </ContextMenuItem>
          <ContextMenuItem onClick={() => setTimeout(() => openPrefabDialog({ mode: 'inherit', sceneId: entry.id }), 0)}>
            <Split />
            New Inherited Scene…
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem disabled={!fileScene} title={fileScene ? undefined : READ_ONLY} onClick={() => setTimeout(() => setRenaming(entry.id), 60)}>
            <Pencil />
            Rename…
          </ContextMenuItem>
          <ContextMenuItem destructive disabled={!fileScene} title={fileScene ? undefined : READ_ONLY} onClick={() => setTimeout(() => confirmDelete(entry), 0)}>
            <Trash2 />
            Delete…
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    )
  }

  const folderRows = (folder: PrefabFolder, depth: number): ReactNode[] => [
    ...folder.folders.flatMap((sub) => {
      const isOpen = folders.isOpen(sub.path)
      return [
        <ContextMenu key={`folder:${sub.path}`}>
          <ContextMenuTrigger>
            <div className="ed-row" style={{ paddingLeft: 4 + depth * 14 }} data-testid={`scene-folder-${sub.path}`} onClick={() => folders.toggle(sub.path)}>
              {isOpen ? <ChevronDown className="text-muted-foreground" /> : <ChevronRight className="text-muted-foreground" />}
              <FolderIcon className="text-primary" />
              <span className="ed-row-label">{sub.name}</span>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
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

  return (
    <div className="mt-2 border-t border-border pt-1" data-testid="scenes-section">
      <ContextMenu>
        <ContextMenuTrigger>
          <div className="ed-row" onClick={() => setOpen(!open)} data-testid="scenes-header">
            {open ? <ChevronDown className="text-muted-foreground" /> : <ChevronRight className="text-muted-foreground" />}
            <Package className="text-muted-foreground" />
            <span className="ed-row-label font-medium">Scenes</span>
            <span className="ed-badge" title="Scenes in the project">
              {lib.entries.length}
            </span>
            <InfoTip>
              Saved node trees (project/scenes) that maps and other scenes place as instances. Click one to edit it in its own tab: saving it updates every instance. A map scene (saved from a map&apos;s menu) opens as its map. Right-click for New Inherited Scene, Rename and Delete.
            </InfoTip>
            <button
              type="button"
              className="ed-iconbtn ml-auto"
              title="New Scene…"
              aria-label="New Scene"
              data-testid="scenes-new"
              onClick={(e) => {
                e.stopPropagation()
                openPrefabDialog({ mode: 'new', folder: '' })
              }}
            >
              <Plus />
            </button>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onClick={() => setTimeout(() => openPrefabDialog({ mode: 'new', folder: '' }), 0)}>
            <Plus />
            New Scene…
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {open && (
        <div className="flex flex-col gap-0.5">
          {lib.entries.length === 0 && <div className="ed-empty">No scenes yet: right-click to make one.</div>}
          {folderRows(tree, 0)}
        </div>
      )}
    </div>
  )
}
