// The prefab dialogs of the Scene panel: Save as New Prefab (a Node and everything inside it, under a name no prefab has),
// Update Prefab (puts the node in place of the prefab it was placed from or saved as) and Prefabs (the project's prefabs: place,
// search, sort into folders, rename, delete). Opened from anywhere through `openPrefabDialog`; `PrefabDialogs` is mounted once by the Scene panel.

import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Folder, FolderInput, Pencil, Search, Sparkles, Stamp, Trash2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NODE_TYPES, walk, type SceneNode } from '../../../../../shared/sceneTree'
import { cleanFolder, movePrefabFolder, prefabFolders, prefabFromNode, prefabId, prefabTree, searchPrefabs, type NodePrefab, type PrefabFolder } from '../../../../../shared/prefabs'
import { deletePrefab, renamePrefab, savePrefab, updatePrefabs, usePrefabLibrary } from '@/lib/prefabLibrary'
import { sceneIndex } from '@/lib/sceneIndex'
import { IconButton } from '../ui/controls'
import { InlineConfirm } from '../ui/InlineConfirm'
import { RenameInput } from '../ui/RenameInput'
import { NamedIcon } from '../ui/icons'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'

type DialogState = { mode: 'save'; nodeId: string } | { mode: 'update'; nodeId: string } | { mode: 'manage'; parentId: string | null } | null

let dialog: DialogState = null
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Opens Save as New Prefab or Update Prefab for a node, or the prefab list (placing goes into `parentId`). */
export function openPrefabDialog(next: DialogState): void {
  dialog = next
  for (const l of listeners) l()
}

const select = (c: EditorContextValue) => ({ nodes: c.activeMap?.nodes, editNode: c.editNode, startPlacement: c.startPlacement })

/** The prefab a name would replace: the one with that name (any case), else none. */
export function prefabNamed(prefabs: readonly NodePrefab[], name: string): NodePrefab | undefined {
  const key = name.trim().toLowerCase()
  return prefabs.find((p) => p.name.trim().toLowerCase() === key)
}

/** The prefab a node is linked to (placed from it, or saved as it), when it still exists. */
export function linkedPrefab(prefabs: readonly NodePrefab[], node: SceneNode): NodePrefab | undefined {
  return 'prefab' in node && typeof node.prefab === 'string' ? prefabs.find((p) => p.id === node.prefab) : undefined
}

/** `base`, else `base 2`, `base 3`...: the first name no prefab has (any case). */
function freePrefabName(prefabs: readonly NodePrefab[], base: string): string {
  const clean = base.trim() || 'Prefab'
  if (!prefabNamed(prefabs, clean)) return clean
  const stem = clean.replace(/ \d+$/, '')
  for (let n = 2; ; n++) if (!prefabNamed(prefabs, `${stem} ${n}`)) return `${stem} ${n}`
}

const nodeSummary = (node: SceneNode) => {
  const count = walk([node]).length
  return `${NODE_TYPES[node.type].label} "${node.name}"${count > 1 ? ` and the ${count - 1} node${count === 2 ? '' : 's'} inside it` : ''}`
}

/** The folder the last new prefab went into (offered for the next one). */
let lastFolder = ''

/** A folder path field ("Buildings/Poke"; empty = the top level) suggesting the folders in use. */
function FolderPathInput({ id, value, onChange, prefabs }: { id: string; value: string; onChange: (v: string) => void; prefabs: readonly NodePrefab[] }) {
  return (
    <>
      <Input id={id} value={value} placeholder="Top level (or e.g. Buildings/Poke)" list={`${id}-list`} onChange={(e) => onChange(e.target.value)} />
      <datalist id={`${id}-list`}>
        {prefabFolders(prefabs).map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
    </>
  )
}

function SavePrefab({ node, onClose }: { node: SceneNode; onClose: () => void }) {
  const ctx = useEditorSelector(select)
  const lib = usePrefabLibrary()
  const [name, setName] = useState(() => freePrefabName(lib.file.prefabs, node.name))
  const [folder, setFolder] = useState(() => lastFolder)
  const clash = prefabNamed(lib.file.prefabs, name)

  const save = () => {
    const clean = name.trim()
    if (!clean || clash) return
    const id = prefabId(clean, lib.file.prefabs.map((p) => p.id))
    lastFolder = cleanFolder(folder) ?? ''
    savePrefab(prefabFromNode(node, id, clean, { icon: 'package', folder }))
    ctx.editNode(node.id, { prefab: id })
    onClose()
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <DialogHeader>
        <DialogTitle>Save as New Prefab</DialogTitle>
        <DialogDescription>{nodeSummary(node)}, with its anchor as the prefab&apos;s origin.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5 py-3">
        <label className="ed-label" htmlFor="prefab-name">
          Prefab name
        </label>
        <Input id="prefab-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus onFocus={(e) => e.currentTarget.select()} />
        {clash && (
          <p className="text-ed-label text-destructive" data-testid="prefab-clash">
            There is a prefab &quot;{clash.name}&quot; already: pick another name, or use Update Prefab on a node placed from it.
          </p>
        )}
        <label className="ed-label mt-2" htmlFor="prefab-folder">
          Folder
        </label>
        <FolderPathInput id="prefab-folder" value={folder} onChange={setFolder} prefabs={lib.file.prefabs} />
      </div>
      <DialogFooter className="gap-2 sm:space-x-0">
        <button type="button" onClick={onClose} className="ed-btn">
          Cancel
        </button>
        <button type="submit" className="ed-btn" data-variant="primary" data-dialog-confirm disabled={!name.trim() || !!clash}>
          Save prefab
        </button>
      </DialogFooter>
    </form>
  )
}

function UpdatePrefab({ node, prefab, onClose }: { node: SceneNode; prefab: NodePrefab; onClose: () => void }) {
  const update = () => {
    savePrefab(prefabFromNode(node, prefab.id, prefab.name, { description: prefab.description, icon: prefab.icon ?? 'package', folder: prefab.folder }))
    onClose()
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Update Prefab</DialogTitle>
        <DialogDescription>
          Replace the prefab &quot;{prefab.name}&quot; with {nodeSummary(node)}. Nodes placed from it before keep what they have.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter className="gap-2 sm:space-x-0">
        <button type="button" onClick={onClose} className="ed-btn">
          Cancel
        </button>
        <button type="button" onClick={update} className="ed-btn" data-variant="primary" data-dialog-confirm>
          Update prefab
        </button>
      </DialogFooter>
    </>
  )
}

function ManagePrefabs({ parentId, onClose }: { parentId: string | null; onClose: () => void }) {
  const ctx = useEditorSelector(select)
  const lib = usePrefabLibrary()
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set())
  const tree = useMemo(() => prefabTree(lib.file.prefabs), [lib.file.prefabs])
  const hits = query.trim() ? searchPrefabs(lib.file.prefabs, query) : null
  const toggle = (path: string) =>
    setClosed((s) => {
      const next = new Set(s)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })

  const row = (p: NodePrefab, depth: number, showFolder = false) => (
    <div key={p.id} className="flex flex-col">
      <div className="ed-row group gap-2 px-1" style={{ paddingLeft: 4 + depth * 14 }}>
        <NamedIcon name={p.icon ?? 'package'} className="text-muted-foreground" />
        {renaming === p.id ? (
          <RenameInput initial={p.name} label="Prefab name" onRename={(name) => renamePrefab(p.id, name)} onClose={() => setRenaming(null)} />
        ) : (
          <span className="ed-row-label" title={p.description ?? p.name} onDoubleClick={() => setRenaming(p.id)}>
            {p.name}
            {showFolder && p.folder && <span className="ml-2 text-[10px] text-muted-foreground">{p.folder}</span>}
          </span>
        )}
        <span className="ed-badge" title="Nodes in it">
          {walk([p.node]).length}
        </span>
        <IconButton
          aria-label={`Place ${p.name}`}
          title="Place it: click the map where its anchor goes"
          onClick={() => {
            ctx.startPlacement({ name: p.name, prefab: p, parentId })
            onClose()
          }}
        >
          <Stamp />
        </IconButton>
        <IconButton aria-label={`Move ${p.name} to a folder`} title="Move to a folder" onClick={() => setMoving(moving === p.id ? null : p.id)}>
          <FolderInput />
        </IconButton>
        <IconButton aria-label={`Rename ${p.name}`} title="Rename" onClick={() => setRenaming(p.id)}>
          <Pencil />
        </IconButton>
        <IconButton aria-label={`Delete ${p.name}`} title="Delete" onClick={() => setDeleting(p.id)}>
          <Trash2 />
        </IconButton>
      </div>
      {moving === p.id && (
        <div className="mx-1 mb-1 flex items-center gap-2 pl-6">
          <span className="ed-label shrink-0">Folder</span>
          <FolderField
            initial={p.folder ?? ''}
            prefabs={lib.file.prefabs}
            onDone={(folder) => {
              if (folder !== null) updatePrefabs((list) => list.map((x) => (x.id === p.id ? withFolder(x, folder) : x)))
              setMoving(null)
            }}
          />
        </div>
      )}
      {deleting === p.id && (
        <InlineConfirm
          label={`Delete ${p.name}?`}
          confirmLabel="Delete prefab"
          onConfirm={() => {
            deletePrefab(p.id)
            setDeleting(null)
          }}
          onCancel={() => setDeleting(null)}
          className="mx-1 mb-1"
        >
          Delete the prefab &quot;{p.name}&quot;? Nodes already placed from it stay on their maps.
        </InlineConfirm>
      )}
    </div>
  )

  const folderRows = (folder: PrefabFolder, depth: number): ReactNode[] => [
    ...folder.folders.flatMap((sub) => {
      const open = !closed.has(sub.path)
      return [
        <div key={`folder:${sub.path}`} className="ed-row group gap-1.5 px-1" style={{ paddingLeft: 4 + depth * 14 }} data-testid={`prefab-folder-row-${sub.path}`}>
          <button type="button" className="flex items-center" aria-label={open ? `Close ${sub.name}` : `Open ${sub.name}`} onClick={() => toggle(sub.path)}>
            {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          </button>
          <Folder className="size-3.5 text-amber-300/80" />
          {renaming === `folder:${sub.path}` ? (
            <RenameInput
              initial={sub.path}
              label="Folder path"
              onRename={(to) => updatePrefabs((list) => movePrefabFolder(list, sub.path, to))}
              onClose={() => setRenaming(null)}
            />
          ) : (
            <span className="ed-row-label font-medium" title="Double-click to rename or move the folder (its path)" onDoubleClick={() => setRenaming(`folder:${sub.path}`)}>
              {sub.name}
            </span>
          )}
          <IconButton aria-label={`Rename folder ${sub.name}`} title="Rename or move the folder (edit its path)" onClick={() => setRenaming(`folder:${sub.path}`)}>
            <Pencil />
          </IconButton>
        </div>,
        ...(open ? folderRows(sub, depth + 1) : []),
      ]
    }),
    ...folder.prefabs.map((p) => row(p, depth)),
  ]

  return (
    <>
      <DialogHeader>
        <DialogTitle>Prefabs</DialogTitle>
        <DialogDescription>Saved node trees of this project, in folders. Save a Node as a new prefab from its right-click menu; a node placed from a prefab can update it from there too.</DialogDescription>
      </DialogHeader>
      <div className="flex items-center gap-1.5 pt-2">
        <Search className="size-3.5 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search prefabs…" aria-label="Search prefabs" className="h-7" />
      </div>
      <div className="flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto py-2" data-testid="prefab-list">
        {lib.file.prefabs.length === 0 && <div className="ed-empty">No prefabs yet</div>}
        {hits ? hits.map((p) => row(p, 0, true)) : folderRows(tree, 0)}
        {hits && hits.length === 0 && <div className="ed-empty">No prefab matches</div>}
      </div>
      <DialogFooter>
        <button type="button" onClick={onClose} className="ed-btn" data-dialog-confirm>
          <Sparkles /> Done
        </button>
      </DialogFooter>
    </>
  )
}

/** A prefab with another folder (blank = the top level). */
function withFolder(p: NodePrefab, folder: string): NodePrefab {
  const { folder: _old, ...rest } = p
  const clean = cleanFolder(folder)
  return clean ? { ...rest, folder: clean } : rest
}

/** The folder field of a prefab row: Enter or leaving it moves the prefab (blank = the top level), Esc cancels. */
function FolderField({ initial, prefabs, onDone }: { initial: string; prefabs: readonly NodePrefab[]; onDone: (folder: string | null) => void }) {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const finish = (folder: string | null) => {
    if (done.current) return
    done.current = true
    onDone(folder)
  }
  return (
    <form
      className="flex min-w-0 flex-1"
      onSubmit={(e) => {
        e.preventDefault()
        finish(value)
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') {
          e.preventDefault()
          finish(null)
        }
      }}
    >
      <Input
        autoFocus
        aria-label="Folder"
        value={value}
        list="prefab-move-folder-list"
        placeholder="Top level"
        className="h-7"
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(value)}
      />
      <datalist id="prefab-move-folder-list">
        {prefabFolders(prefabs).map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
    </form>
  )
}

export function PrefabDialogs() {
  const state = useSyncExternalStore(subscribe, () => dialog)
  const ctx = useEditorSelector(select)
  const close = () => openPrefabDialog(null)
  const lib = usePrefabLibrary()
  const node = state && state.mode !== 'manage' && ctx.nodes ? sceneIndex(ctx.nodes).byId.get(state.nodeId)?.node : undefined
  const target = state?.mode === 'update' && node ? linkedPrefab(lib.file.prefabs, node) : undefined
  const open = state?.mode === 'manage' || (state?.mode === 'save' && !!node) || !!target
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        {state?.mode === 'manage' ? (
          <ManagePrefabs parentId={state.parentId} onClose={close} />
        ) : node && target ? (
          <UpdatePrefab key={node.id} node={node} prefab={target} onClose={close} />
        ) : node && state?.mode === 'save' ? (
          <SavePrefab key={node.id} node={node} onClose={close} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
