// The folder browser of an asset library (graphics, tilesets): a tree or tiles, folders you can open, close,
// create in, rename and delete, and drag-and-drop to rearrange. It only reports what the user did; the table
// decides what that means (and rewrites references).

import { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getRememberedOpen, setRememberedOpen, useRememberedOpen } from '@/lib/openState'
import { createValueStore, type ValueStore } from '@/lib/valueStore'
import { useShallowStable } from '@/hooks/useShallowStable'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { FolderPlus, Pencil, Trash2, X } from 'lucide-react'
import { Tree, TreeFolder, TreeItem, TreeRowButton } from '../ui/tree'
import { canMoveFolder } from '@/lib/assetOps'
import { isFileDrag, readDrop } from '@/lib/droppedFiles'
import { buildLibraryTree, type FolderNode, type LibraryItem } from '@/lib/libraryTree'
import { EMPTY_SELECTION, describeSelection, existingOnly, hasRow, rowRange, selectionOf, selectionSize, toggleRow, visibleRows, type LibrarySelection, type RowRef } from '@/lib/librarySelection'
import { Tile } from './browse'
import { useStableHandlers } from '@/hooks/useStableHandlers'
import type { ViewMode } from './browse'
import type { LibraryControls } from './shared'

/** What is being dragged: one item, one folder, or everything picked (`many`). */
export type DragPayload = { kind: 'item'; key: string } | { kind: 'folder'; key: string } | { kind: 'many'; items: string[]; folders: string[] }

const DRAG_TYPE = 'application/x-elementals-library'

export interface FolderActions {
  onCreate: (parent: string) => void
  onRename: (folder: string) => void
  onDelete: (folder: string) => void
}

interface Props {
  items: LibraryItem[]
  /** Folders on disk, empty ones included. */
  folders: string[]
  query: string
  mode: ViewMode
  selected: string
  onSelect: (key: string) => void
  thumb: (item: LibraryItem, size: number) => React.ReactNode
  /** Small text under a tile / badge in a row (e.g. "unused"). */
  badge?: (item: LibraryItem) => React.ReactNode
  hint?: (item: LibraryItem) => React.ReactNode
  /** Dropping an item or a folder on a folder ('' = the top level). */
  onMove: (drag: DragPayload, targetFolder: string) => void
  folderActions: FolderActions
  /** Delete on the selected item, and Delete… in an item's right-click menu: the table opens its confirm dialog. */
  onDeleteItem?: (key: string) => void
  /** Several things picked (Ctrl/Cmd+click, Shift+click) and dragged onto a folder or deleted: the table does the work. */
  onDeleteMany?: (selection: LibrarySelection) => void
  /** "picture" / "tileset", for the selection bar. */
  noun?: string
  /** Where the open folders are remembered (the noun when not given). */
  treeKey?: string
  /** What to say when there is nothing at all. */
  emptyText: string
  /** Importing: the highlighted folder, and files dragged in from outside. */
  library?: LibraryControls
}

const readDrag = (e: React.DragEvent): DragPayload | null => {
  try {
    return JSON.parse(e.dataTransfer.getData(DRAG_TYPE)) as DragPayload
  } catch {
    return null
  }
}

/** What a row does; the same functions for the life of the list. */
interface RowHandlers {
  click: (key: string, e: React.MouseEvent) => void
  folderClick: (path: string, e: React.MouseEvent) => void
  dragStart: (drag: DragPayload, e: React.DragEvent) => void
  dragEnd: () => void
  dragOver: (target: string, e: React.DragEvent) => void
  drop: (target: string, e: React.DragEvent) => void
}

/** What the rows show besides their own name: each row follows only the part about itself. */
interface TreeLook {
  selected: string
  multi: LibrarySelection
  dragging: DragPayload | null
  dropTarget: string | null
  /** The folder last clicked (imports go there). */
  current: string | undefined
}

/**
 * What the rows of a tree share. It keeps its identity while folders open and things are picked, so those redraw the rows they
 * concern and no others (a library has hundreds of rows; redrawing them all made every click wait).
 */
interface TreeShared {
  look: ValueStore<TreeLook>
  on: RowHandlers
  folderActions: FolderActions
  thumb: Props['thumb']
  badge: Props['badge']
  /** A search shows every folder that holds a match open. */
  searching: boolean
  openKey: string
}
const TreeContext = createContext<TreeShared | null>(null)

const isDragged = (dragging: DragPayload | null, kind: 'item' | 'folder', key: string) => !!dragging && (dragging.kind === 'many' ? (kind === 'item' ? dragging.items : dragging.folders).includes(key) : dragging.kind === kind && dragging.key === key)

/** `what(look)` of the tree a row is in; the row draws again only when the answer changes. */
function useLook<T extends string | boolean>(store: ValueStore<TreeLook>, what: (look: TreeLook) => T): T {
  return useSyncExternalStore(store.subscribe, () => what(store.get()))
}

const LibraryRow = memo(function LibraryRow({ item, depth }: { item: LibraryItem; depth: number }) {
  const { look, on, thumb, badge } = useContext(TreeContext)!
  const selected = useLook(look, (l) => l.selected === item.key || hasRow(l.multi, { kind: 'item', key: item.key }))
  const dim = useLook(look, (l) => isDragged(l.dragging, 'item', item.key))
  return (
    <TreeItem
      name={item.name}
      label={item.name}
      depth={depth}
      selected={selected}
      dim={dim}
      title={item.key}
      icon={thumb(item, 26)}
      className="h-auto min-h-row py-1"
      trailing={badge?.(item)}
      onClick={(e) => on.click(item.key, e)}
      data-item={item.key}
      draggable
      onDragStart={(e) => on.dragStart({ kind: 'item', key: item.key }, e)}
      onDragEnd={on.dragEnd}
    />
  )
})

const LibraryFolder = memo(function LibraryFolder({ node, depth }: { node: FolderNode; depth: number }) {
  const { look, on, folderActions, searching, openKey } = useContext(TreeContext)!
  const { path } = node
  const [open] = useRememberedOpen(`${openKey}.${path}`)
  const selected = useLook(look, (l) => hasRow(l.multi, { kind: 'folder', key: path }))
  const current = useLook(look, (l) => l.current === path)
  const dim = useLook(look, (l) => isDragged(l.dragging, 'folder', path))
  const dropping = useLook(look, (l) => l.dropTarget === path)
  return (
    <TreeFolder
      name={node.name}
      label={path}
      depth={depth}
      open={open || searching}
      count={countIn(node)}
      selected={selected}
      current={current}
      dim={dim}
      onToggle={(e) => on.folderClick(path, e)}
      actions={<FolderActionButtons path={path} actions={folderActions} />}
      rowProps={{ draggable: true, onDragStart: (e) => on.dragStart({ kind: 'folder', key: path }, e), onDragEnd: on.dragEnd }}
      itemProps={{ 'data-drop': dropping ? 'true' : undefined, className: 'rounded-md data-[drop=true]:bg-primary/10 data-[drop=true]:ring-1 data-[drop=true]:ring-primary/60', onDragOver: (e) => on.dragOver(path, e), onDrop: (e) => on.drop(path, e) }}
      empty="Empty. Drop pictures here."
    >
      {node.folders.length + node.items.length > 0 && <FolderRows node={node} depth={depth + 1} />}
    </TreeFolder>
  )
})

/** What a folder holds: its folders, then its items. */
const FolderRows = memo(function FolderRows({ node, depth }: { node: FolderNode; depth: number }) {
  return (
    <>
      {node.folders.map((f) => <LibraryFolder key={f.path} node={f} depth={depth} />)}
      {node.items.map((i) => <LibraryRow key={i.key} item={i} depth={depth} />)}
    </>
  )
})

function FolderActionButtons({ path, actions }: { path: string; actions: FolderActions }) {
  return (
    <>
      <TreeRowButton title={`New folder in ${path}`} onClick={() => actions.onCreate(path)}><FolderPlus /></TreeRowButton>
      <TreeRowButton title={`Rename folder ${path}`} onClick={() => actions.onRename(path)}><Pencil /></TreeRowButton>
      <TreeRowButton title={`Delete folder ${path}`} danger onClick={() => actions.onDelete(path)}><Trash2 /></TreeRowButton>
    </>
  )
}

export function LibraryBrowser({ items, folders, query, mode, selected, onSelect, thumb, badge, hint, onMove, folderActions, onDeleteItem, onDeleteMany, noun = 'item', treeKey, emptyText, library }: Props) {
  const tree = useMemo(() => buildLibraryTree(items, folders, query), [items, folders, query])
  const searching = query.trim() !== ''
  // Folders start closed; the ones the author opened are remembered per kind of tree (`lib/openState.ts`).
  // Each folder follows its own (LibraryFolder); the list only asks when it needs to know (a Shift+click over the open rows).
  const openKey = `tree.${treeKey ?? noun}`
  // What is being dragged lives in a ref too: dragover must know it at once, and the browser forbids reading
  // dataTransfer there. The state only drives the highlight, and is set after the drag has started (changing the DOM
  // inside dragstart makes Chromium cancel the drag).
  const dragRef = useRef<DragPayload | null>(null)
  // The action picked in a right-click menu; it runs once the menu has closed.
  const chosen = useRef<(() => void) | null>(null)
  const [picked, setPicked] = useState<LibrarySelection>(EMPTY_SELECTION)
  const anchor = useRef<RowRef | null>(null)
  const [dragging, setDragging] = useState<DragPayload | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  // The picture that is open (from the URL, or just imported) is shown: open the folders above it.
  const selectedFolder = items.find((i) => i.key === selected)?.folder
  useEffect(() => {
    if (selectedFolder === undefined) return
    const parts = selectedFolder.split('/').filter(Boolean)
    for (const path of parts.map((_, i) => `${openKey}.${parts.slice(0, i + 1).join('/')}`)) if (!getRememberedOpen(path)) setRememberedOpen(path, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFolder])
  const isOpen = (path: string) => searching || getRememberedOpen(`${openKey}.${path}`)

  // What is picked, minus whatever has gone since (deleted, moved, filtered away by a rename).
  const known = useMemo(() => {
    const folderSet = new Set<string>()
    for (const path of [...folders, ...items.map((i) => i.folder)]) {
      const parts = path.split('/').filter(Boolean)
      parts.forEach((_, i) => folderSet.add(parts.slice(0, i + 1).join('/')))
    }
    return { items: new Set(items.map((i) => i.key)), folders: folderSet }
  }, [items, folders])
  const multi = useMemo(() => existingOnly(picked, known.items, known.folders), [picked, known])
  const many = selectionSize(multi) > 1
  const isPicked = (row: RowRef) => hasRow(multi, row)
  const clearPicked = () => { setPicked(EMPTY_SELECTION); anchor.current = null }

  // Plain click: one thing, as before. Ctrl/Cmd+click adds or removes it; Shift+click takes everything from the last click to this one.
  // Returns whether the click was a selection gesture (so a folder does not also open or close).
  const pick = (row: RowRef, e: React.MouseEvent): boolean => {
    if (e.shiftKey) {
      const from = anchor.current ?? (selected ? ({ kind: 'item', key: selected } as RowRef) : null)
      setPicked(selectionOf(rowRange(visibleRows(tree, isOpen), from, row)))
      return true
    }
    if (e.ctrlKey || e.metaKey) {
      // From the latest state, not this render's: two quick clicks must both count.
      setPicked((cur) => {
        const live = existingOnly(cur, known.items, known.folders)
        const base = selectionSize(live) === 0 && selected && row.key !== selected ? toggleRow(EMPTY_SELECTION, { kind: 'item', key: selected }) : live
        return toggleRow(base, row)
      })
      anchor.current = row
      return true
    }
    if (selectionSize(multi) > 0) setPicked(EMPTY_SELECTION)
    anchor.current = row
    return false
  }

  const accepts = (target: string): boolean => {
    const d = dragRef.current
    if (!d) return false
    if (d.kind === 'item') return true
    if (d.kind === 'many') return d.folders.every((f) => target !== f && !target.startsWith(`${f}/`))
    return canMoveFolder(d.key, target)
  }
  // Handlers stop at the innermost folder, so dropping into a nested folder does not also count for its parents.
  // Files from outside (Finder / Explorer) are imported into the folder they land on; on empty space that is the
  // folder last clicked.
  const on = useStableHandlers<RowHandlers>({
    click: (key, e) => {
      if (!pick({ kind: 'item', key }, e)) onSelect(key)
    },
    folderClick: (path, e) => {
      if (pick({ kind: 'folder', key: path }, e)) return
      library?.setFolder(path)
      setRememberedOpen(`${openKey}.${path}`, !getRememberedOpen(`${openKey}.${path}`))
    },
    dragStart: (single, e) => {
      // Dragging one of several picked rows takes all of them.
      const drag: DragPayload = many && single.kind !== 'many' && isPicked(single) ? { kind: 'many', items: multi.items, folders: multi.folders } : single
      e.stopPropagation()
      e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(drag))
      e.dataTransfer.effectAllowed = 'move'
      dragRef.current = drag
      setTimeout(() => setDragging(drag), 0)
    },
    dragEnd: () => {
      dragRef.current = null
      setDragging(null)
      setDropTarget(null)
    },
    // These stop at the innermost folder, so dropping into a nested folder does not also count for its parents. Files from
    // outside (Finder / Explorer) are imported into the folder they land on; on empty space that is the folder last clicked.
    dragOver: (target, e) => {
      const files = !!library && isFileDrag(e.dataTransfer)
      if (!files && !accepts(target)) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = files ? 'copy' : 'move'
      setDropTarget(target)
    },
    drop: (target, e) => {
      e.preventDefault()
      e.stopPropagation()
      setDropTarget(null)
      if (library && isFileDrag(e.dataTransfer)) {
        // The entries of a dropped folder can only be read right now; the walk itself continues after the event.
        library.dropFiles(readDrop(e.dataTransfer), target === '' ? library.folder : target)
        return
      }
      const drag = dragRef.current ?? readDrag(e)
      const ok = !!drag && accepts(target)
      dragRef.current = null
      setDragging(null)
      if (drag && ok) {
        if (drag.kind === 'many') clearPicked()
        onMove(drag, target)
      }
    },
  })
  const dropProps = (target: string) => ({ onDragOver: (e: React.DragEvent) => on.dragOver(target, e), onDrop: (e: React.DragEvent) => on.drop(target, e) })
  const dragProps = (single: DragPayload) => ({ draggable: true, onDragStart: (e: React.DragEvent) => on.dragStart(single, e), onDragEnd: on.dragEnd })

  // What the rows show goes to them through a store, so this component drawing again does not draw them all (TreeShared).
  const [look] = useState(() => createValueStore<TreeLook>({ selected, multi, dragging, dropTarget, current: library?.folder }))
  const shown = useShallowStable<TreeLook>({ selected, multi, dragging, dropTarget, current: library?.folder })
  useLayoutEffect(() => look.set(shown), [look, shown])
  const actionsRef = useStableHandlers<FolderActions>(folderActions)
  const shared = useShallowStable<TreeShared>({ look, on, folderActions: actionsRef, thumb, badge, searching, openKey })

  // Right-click: pick the item (unless it is one of the picked ones), then offer Delete… (the same confirm as the Delete button).
  // One menu for the whole list (a menu per row made opening a big folder slow); `data-item` says which row was clicked.
  const [menuItem, setMenuItem] = useState<string | null>(null)
  const openMenu = (e: React.MouseEvent) => {
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-item]')?.dataset.item
    if (key === undefined) {
      e.preventDefault() // a folder or empty space: no menu
      return
    }
    setMenuItem(key)
    if (!(many && isPicked({ kind: 'item', key }))) {
      clearPicked()
      onSelect(key)
    }
  }
  const withItemMenu = (list: React.ReactElement) => {
    if (!onDeleteItem) return list
    const all = menuItem !== null && many && isPicked({ kind: 'item', key: menuItem }) && !!onDeleteMany
    return (
      <ContextMenu>
        <ContextMenuTrigger asChild onContextMenu={openMenu}>{list}</ContextMenuTrigger>
        {/* Delete… opens its dialog once the menu has closed: opened earlier, the menu's focus trap pulls focus back from the dialog. */}
        <ContextMenuContent onCloseAutoFocus={(e) => { const run = chosen.current; if (run) { e.preventDefault(); chosen.current = null; run() } }}>
          <ContextMenuItem destructive onClick={() => { chosen.current = all ? () => onDeleteMany?.(multi) : () => { if (menuItem !== null) onDeleteItem(menuItem) } }}>
            <Trash2 />
            {all ? `Delete ${describeSelection(multi, noun)}…` : 'Delete…'}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    )
  }

  const renderTiles = (node: FolderNode): React.ReactNode[] => [
    ...(node.path !== '' || node.items.length > 0 ? [(
      <section key={node.path || '(root)'} {...dropProps(node.path)} data-drop={dropTarget === node.path ? 'true' : undefined} className="rounded-md data-[drop=true]:bg-primary/15">
        {node.path && (
          <div className="mb-1 flex items-center gap-1 group">
            <button
              type="button"
              className="ed-section-title min-w-0 flex-1 truncate rounded-sm px-1 text-left data-[current=true]:bg-primary/20 data-[current=true]:text-foreground data-[selected=true]:ring-1 data-[selected=true]:ring-primary"
              data-current={library?.folder === node.path ? 'true' : undefined}
              data-selected={isPicked({ kind: 'folder', key: node.path }) ? 'true' : undefined}
              aria-current={library?.folder === node.path ? 'true' : undefined}
              title="Imports and dropped files go into this folder"
              onClick={(e) => { if (!pick({ kind: 'folder', key: node.path }, e)) library?.setFolder(node.path) }}
              {...dragProps({ kind: 'folder', key: node.path })}
            >{node.path}</button>
            <span className="flex items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
              <FolderActionButtons path={node.path} actions={folderActions} />
            </span>
          </div>
        )}
        {node.items.length === 0 && node.path ? <p className="ed-hint mb-1">Empty</p> : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5">
            {node.items.map((i) => <Tile key={i.key} selected={selected === i.key || isPicked({ kind: 'item', key: i.key })} name={i.name} title={i.key} hint={hint?.(i)} thumb={thumb(i, 56)} badge={badge?.(i)} onClick={(e) => { if (!pick({ kind: 'item', key: i.key }, e)) onSelect(i.key) }} dragProps={{ ...dragProps({ kind: 'item', key: i.key }), 'data-item': i.key }} />)}
          </div>
        )}
      </section>
    )] : []),
    ...node.folders.flatMap(renderTiles),
  ]

  const nothing = items.length === 0 && folders.length === 0
  const nothingFound = searching && tree.items.length === 0 && tree.folders.length === 0
  return (
    <div
      className="relative flex min-h-[50vh] flex-col gap-1 rounded-md data-[drop=true]:ring-1 data-[drop=true]:ring-primary/60"
      data-drop={dropTarget === '' ? 'true' : undefined}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(null) }}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return
        if (e.key === 'Escape' && selectionSize(multi) > 0) { e.preventDefault(); clearPicked(); return }
        if ((e.key === 'a' || e.key === 'A') && (e.ctrlKey || e.metaKey) && onDeleteMany) {
          e.preventDefault()
          setPicked(selectionOf(visibleRows(tree, isOpen)))
          return
        }
        // Delete on the selected picture asks first, exactly like the Delete button. Typing in a field is left alone.
        if (e.key !== 'Delete' && e.key !== 'Backspace') return
        if (many && onDeleteMany) { e.preventDefault(); onDeleteMany(multi); return }
        if (!onDeleteItem) return
        if (!selected || !items.some((i) => i.key === selected)) return
        e.preventDefault()
        onDeleteItem(selected)
      }}
      {...dropProps('')}
    >
      {many && (
        <div role="status" className="sticky top-0 z-10 flex items-center gap-2 rounded-md border border-primary/60 bg-card px-2 py-1 text-ed-label" data-testid="library-selection">
          <span className="min-w-0 flex-1 truncate">{describeSelection(multi, noun)} selected</span>
          {onDeleteMany && <button type="button" className="ed-iconbtn" data-tone="danger" title="Delete everything picked" aria-label="Delete selected" onClick={() => onDeleteMany(multi)}><Trash2 /></button>}
          <button type="button" className="ed-iconbtn" title="Clear the selection (Esc)" aria-label="Clear selection" onClick={clearPicked}><X /></button>
        </div>
      )}
      {nothing ? <p className="ed-hint p-3">{emptyText}</p> : nothingFound ? <p className="ed-hint p-3">Nothing matches “{query}”.</p> : withItemMenu(mode === 'tiles' ? <div className="flex flex-col gap-3">{renderTiles(tree)}</div> : <Tree><TreeContext.Provider value={shared}><FolderRows node={tree} depth={0} /></TreeContext.Provider></Tree>)}
      {dragging && <p className="ed-hint pointer-events-none absolute inset-x-0 bottom-1 text-center">Drop on a folder, or on empty space for the top level</p>}
      {dropTarget !== null && !dragging && library && <p className="ed-hint pointer-events-none absolute inset-x-0 bottom-1 text-center">Drop to import into {dropTarget || library.folder || 'the top level'}</p>}
    </div>
  )
}

const countIn = (node: FolderNode): number => node.items.length + node.folders.reduce((n, f) => n + countIn(f), 0)
