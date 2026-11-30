// The scene dialogs of the Scene panel: Save Branch as Scene (a Node and everything inside it written to a scene file under a name
// no scene has; optionally replacing the branch by an instance of it), Update Scene (puts the node in place of the scene it was
// placed from or saved as), New Inherited Scene and Scenes (the project's scenes: place, search, rename, delete). Opened from
// anywhere through `openPrefabDialog`; `PrefabDialogs` is mounted once by the Scene panel. (The file keeps its old name.)

import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useRememberedPaths } from '@/lib/openState'
import { ChevronDown, ChevronRight, ExternalLink, Folder, FolderInput, Pencil, Search, Sparkles, Split, Stamp, Trash2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { SuggestInput } from '../ui/fields'
import { NODE_TYPES, walk, type SceneNode } from '../../../../../shared/sceneTree'
import { cleanFolder, movePrefabFolder, prefabFolders, prefabTree, searchPrefabs, type NodePrefab, type PrefabFolder } from '../../../../../shared/prefabs'
import { inheritedScene, newSceneId, sceneFromNode, type SceneEntry } from '../../../../../shared/scenes'
import { SCHEMA_VERSION } from '../../../../../shared/engine/types'
import { deleteSceneEntry, renameSceneEntry, saveSceneFile, setLegacyFolder, updateLegacyPrefabs, useSceneLibrary } from '@/lib/sceneLibrary'
import { replaceWithInstance } from '@/lib/instanceEdits'
import { sceneIndex } from '@/lib/sceneIndex'
import { IconButton } from '../ui/controls'
import { InlineConfirm } from '../ui/InlineConfirm'
import { RenameInput } from '../ui/RenameInput'
import { InfoTip } from '../ui/controls'
import { NamedIcon } from '../ui/icons'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'

type DialogState = { mode: 'new'; folder: string } | { mode: 'save'; nodeId: string } | { mode: 'update'; nodeId: string } | { mode: 'inherit'; sceneId: string } | { mode: 'manage'; parentId: string | null } | null

/** The look of the shadcn Input, for the folder fields that suggest folders (SuggestInput). */
const INPUT_CLASS =
  'flex h-control w-full rounded-md border border-input bg-background px-2 text-ed-body placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'

let dialog: DialogState = null
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Opens Save Branch as Scene or Update Scene for a node, New Inherited Scene for a scene, or the scene list (placing goes into `parentId`). */
export function openPrefabDialog(next: DialogState): void {
  dialog = next
  for (const l of listeners) l()
}

const select = (c: EditorContextValue) => ({ nodes: c.activeMap?.nodes, mapWidth: c.activeMap?.width, editNode: c.editNode, editTree: c.editTree, startPlacement: c.startPlacement, openScene: c.openScene })

const newId = () => crypto.randomUUID()

/** The prefab a name would replace: the one with that name (any case), else none. */
export function prefabNamed(prefabs: readonly NodePrefab[], name: string): NodePrefab | undefined {
  const key = name.trim().toLowerCase()
  return prefabs.find((p) => p.name.trim().toLowerCase() === key)
}

/** The scene a node is linked to (placed from a legacy prefab, saved as a scene, or made local), when it still exists. */
export function linkedPrefab(prefabs: readonly NodePrefab[], node: SceneNode): NodePrefab | undefined {
  if (!('prefab' in node) || typeof node.prefab !== 'string') return undefined
  const link = node.prefab
  return prefabs.find((p) => p.id === link) ?? prefabs.find((p) => p.id === `prefabs/${link}`)
}

/** `base`, else `base 2`, `base 3`...: the first name no prefab has (any case). */
function freePrefabName(prefabs: readonly NodePrefab[], base: string): string {
  const clean = base.trim() || 'Scene'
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
      <SuggestInput id={id} value={value} placeholder="Top level (or e.g. Buildings/Poke)" suggestions={prefabFolders(prefabs)} onValueChange={onChange} className={INPUT_CLASS} />
    </>
  )
}

function SavePrefab({ node, onClose }: { node: SceneNode; onClose: () => void }) {
  const ctx = useEditorSelector(select)
  const lib = useSceneLibrary()
  const [name, setName] = useState(() => freePrefabName(lib.prefabs, node.name))
  const [folder, setFolder] = useState(() => lastFolder)
  const [replace, setReplace] = useState(true)
  const clash = prefabNamed(lib.prefabs, name)

  const save = () => {
    const clean = name.trim()
    if (!clean || clash) return
    const id = newSceneId(folder, clean, lib.prefabs.map((p) => p.id))
    lastFolder = cleanFolder(folder) ?? ''
    saveSceneFile(id, sceneFromNode(node, clean, { icon: 'package' }, ctx.mapWidth))
    if (replace) ctx.editTree((nodes) => replaceWithInstance(nodes, node.id, id, newId))
    else ctx.editNode(node.id, { prefab: id })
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
        <DialogTitle>Save Branch as Scene</DialogTitle>
        <DialogDescription>{nodeSummary(node)}, with its anchor as the scene&apos;s origin.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5 py-3">
        <label className="ed-label" htmlFor="prefab-name">
          Scene name
        </label>
        <Input id="prefab-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus onFocus={(e) => e.currentTarget.select()} />
        {clash && (
          <p className="text-ed-label text-destructive" data-testid="prefab-clash">
            There is a scene &quot;{clash.name}&quot; already: pick another name, or use Update Scene on a node linked to it.
          </p>
        )}
        <label className="ed-label mt-2" htmlFor="prefab-folder">
          Folder
        </label>
        <FolderPathInput id="prefab-folder" value={folder} onChange={setFolder} prefabs={lib.prefabs} />
        <label className="mt-2 flex items-center gap-2 text-ed-label">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          Replace the branch by an instance of the scene
          <InfoTip>The branch becomes one Instance node standing where it was. Without it the branch stays as plain nodes, linked to the scene so Update Scene can write it back.</InfoTip>
        </label>
      </div>
      <DialogFooter className="gap-2 sm:space-x-0">
        <button type="button" onClick={onClose} className="ed-btn">
          Cancel
        </button>
        <button type="submit" className="ed-btn" data-variant="primary" data-dialog-confirm disabled={!name.trim() || !!clash}>
          Save scene
        </button>
      </DialogFooter>
    </form>
  )
}

/** New Scene: an empty Node root, a name and a folder; it opens in its own tab. */
function NewScene({ folder: initialFolder, onClose }: { folder: string; onClose: () => void }) {
  const ctx = useEditorSelector(select)
  const lib = useSceneLibrary()
  const [name, setName] = useState(() => freePrefabName(lib.prefabs, 'New Scene'))
  const [folder, setFolder] = useState(() => initialFolder || lastFolder)
  const clash = prefabNamed(lib.prefabs, name)
  const create = () => {
    const clean = name.trim()
    if (!clean || clash) return
    const id = newSceneId(folder, clean, lib.prefabs.map((p) => p.id))
    lastFolder = cleanFolder(folder) ?? ''
    saveSceneFile(id, { schemaVersion: SCHEMA_VERSION, kind: 'node', root: { id: newId(), type: 'group', name: clean, children: [] }, icon: 'package' })
    ctx.openScene(id)
    onClose()
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        create()
      }}
    >
      <DialogHeader>
        <DialogTitle>New Scene</DialogTitle>
        <DialogDescription>An empty Node saved as a scene file, opened in its own tab. Place it on maps (or in other scenes) as an instance.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5 py-3">
        <label className="ed-label" htmlFor="prefab-name">
          Scene name
        </label>
        <Input id="prefab-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus onFocus={(e) => e.currentTarget.select()} />
        {clash && <p className="text-ed-label text-destructive">There is a scene &quot;{clash.name}&quot; already.</p>}
        <label className="ed-label mt-2" htmlFor="prefab-folder">
          Folder
        </label>
        <FolderPathInput id="prefab-folder" value={folder} onChange={setFolder} prefabs={lib.prefabs} />
      </div>
      <DialogFooter className="gap-2 sm:space-x-0">
        <button type="button" onClick={onClose} className="ed-btn">
          Cancel
        </button>
        <button type="submit" className="ed-btn" data-variant="primary" data-dialog-confirm disabled={!name.trim() || !!clash}>
          Create scene
        </button>
      </DialogFooter>
    </form>
  )
}

/** New Inherited Scene: a scene whose root is an Instance of `scene`. */
function InheritScene({ scene, onClose }: { scene: NodePrefab; onClose: () => void }) {
  const lib = useSceneLibrary()
  const [name, setName] = useState(() => freePrefabName(lib.prefabs, `${scene.name} (inherited)`))
  const [folder, setFolder] = useState(() => lastFolder)
  const clash = prefabNamed(lib.prefabs, name)
  const save = () => {
    const clean = name.trim()
    if (!clean || clash) return
    const id = newSceneId(folder, clean, lib.prefabs.map((p) => p.id))
    lastFolder = cleanFolder(folder) ?? ''
    saveSceneFile(id, { ...inheritedScene(scene.id, newId(), clean), icon: scene.icon ?? 'package' })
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
        <DialogTitle>New Inherited Scene</DialogTitle>
        <DialogDescription>A new scene that starts as &quot;{scene.name}&quot; and keeps only what you change; editing the original updates it.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5 py-3">
        <label className="ed-label" htmlFor="prefab-name">
          Scene name
        </label>
        <Input id="prefab-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus onFocus={(e) => e.currentTarget.select()} />
        {clash && <p className="text-ed-label text-destructive">There is a scene &quot;{clash.name}&quot; already.</p>}
        <label className="ed-label mt-2" htmlFor="prefab-folder">
          Folder
        </label>
        <FolderPathInput id="prefab-folder" value={folder} onChange={setFolder} prefabs={lib.prefabs} />
      </div>
      <DialogFooter className="gap-2 sm:space-x-0">
        <button type="button" onClick={onClose} className="ed-btn">
          Cancel
        </button>
        <button type="submit" className="ed-btn" data-variant="primary" data-dialog-confirm disabled={!name.trim() || !!clash}>
          Create scene
        </button>
      </DialogFooter>
    </form>
  )
}

function UpdatePrefab({ node, prefab, onClose }: { node: SceneNode; prefab: NodePrefab; onClose: () => void }) {
  const ctx = useEditorSelector(select)
  const update = () => {
    saveSceneFile(prefab.id, sceneFromNode(node, prefab.name, { ...(prefab.description ? { description: prefab.description } : {}), icon: prefab.icon ?? 'package' }, ctx.mapWidth))
    onClose()
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Update Scene</DialogTitle>
        <DialogDescription>
          Replace the scene &quot;{prefab.name}&quot; with {nodeSummary(node)}. Every instance of it, on every map, shows the new version.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter className="gap-2 sm:space-x-0">
        <button type="button" onClick={onClose} className="ed-btn">
          Cancel
        </button>
        <button type="button" onClick={update} className="ed-btn" data-variant="primary" data-dialog-confirm>
          Update scene
        </button>
      </DialogFooter>
    </>
  )
}

function ManagePrefabs({ parentId, onClose }: { parentId: string | null; onClose: () => void }) {
  const ctx = useEditorSelector(select)
  const lib = useSceneLibrary()
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  // Folders start closed; the ones the author opened are remembered.
  const folders = useRememberedPaths('tree.prefabs')
  const tree = useMemo(() => prefabTree(lib.prefabs), [lib.prefabs])
  const hits = query.trim() ? searchPrefabs(lib.prefabs, query) : null
  const toggle = folders.toggle

  const row = (p: NodePrefab, depth: number, showFolder = false) => (
    <div key={p.id} className="flex flex-col">
      <div className="ed-row group gap-2 px-1" style={{ paddingLeft: 4 + depth * 14 }}>
        <NamedIcon name={p.icon ?? 'package'} className="text-muted-foreground" />
        {renaming === p.id ? (
          <RenameInput initial={p.name} label="Scene name" onRename={(name) => renameSceneEntry(p.id, name)} onClose={() => setRenaming(null)} />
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
        <IconButton aria-label={`Open ${p.name}`} title="Open the scene in its own tab" onClick={() => openScene(p.id)}>
          <ExternalLink />
        </IconButton>
        <IconButton aria-label={`New scene inheriting ${p.name}`} title="New Inherited Scene…" onClick={() => openPrefabDialog({ mode: 'inherit', sceneId: p.id })}>
          <Split />
        </IconButton>
        {(p as SceneEntry).source !== 'file' && (
          <IconButton aria-label={`Move ${p.name} to a folder`} title="Move to a folder" onClick={() => setMoving(moving === p.id ? null : p.id)}>
            <FolderInput />
          </IconButton>
        )}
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
            prefabs={lib.prefabs}
            onDone={(folder) => {
              if (folder !== null) setLegacyFolder(p.id, cleanFolder(folder))
              setMoving(null)
            }}
          />
        </div>
      )}
      {deleting === p.id && (
        <InlineConfirm
          label={`Delete ${p.name}?`}
          confirmLabel="Delete scene"
          onConfirm={() => {
            deleteSceneEntry(p.id)
            setDeleting(null)
          }}
          onCancel={() => setDeleting(null)}
          className="mx-1 mb-1"
        >
          Delete the scene &quot;{p.name}&quot;? Its instances become empty Nodes (a missing scene) until you restore it.
        </InlineConfirm>
      )}
    </div>
  )

  const folderRows = (folder: PrefabFolder, depth: number): ReactNode[] => [
    ...folder.folders.flatMap((sub) => {
      const open = folders.isOpen(sub.path)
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
              onRename={(to) => updateLegacyPrefabs((list) => movePrefabFolder(list, sub.path, to))}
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
        <DialogTitle>Scenes</DialogTitle>
        <DialogDescription>Saved node trees of this project (project/scenes), in folders. Save a Node as a scene from its right-click menu; place one as an instance.</DialogDescription>
      </DialogHeader>
      <div className="flex items-center gap-1.5 pt-2">
        <Search className="size-3.5 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search scenes…" aria-label="Search scenes" className="h-7" />
      </div>
      <div className="flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto py-2" data-testid="prefab-list">
        {lib.prefabs.length === 0 && <div className="ed-empty">No scenes yet</div>}
        {hits ? hits.map((p) => row(p, 0, true)) : folderRows(tree, 0)}
        {hits && hits.length === 0 && <div className="ed-empty">No scene matches</div>}
      </div>
      <DialogFooter>
        <button type="button" onClick={onClose} className="ed-btn" data-dialog-confirm>
          <Sparkles /> Done
        </button>
      </DialogFooter>
    </>
  )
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
      <SuggestInput
        autoFocus
        aria-label="Folder"
        value={value}
        suggestions={prefabFolders(prefabs)}
        placeholder="Top level"
        className={cn(INPUT_CLASS, 'h-7')}
        onValueChange={setValue}
        onPick={(f) => finish(f)}
        onBlur={() => finish(value)}
      />
    </form>
  )
}

/** Asks the editor to open a scene in its own tab (the editor page listens for the `open-scene` window event). */
export function openScene(sceneId: string): void {
  window.dispatchEvent(new CustomEvent('open-scene', { detail: { id: sceneId } }))
}

export function PrefabDialogs() {
  const state = useSyncExternalStore(subscribe, () => dialog)
  const ctx = useEditorSelector(select)
  const close = () => openPrefabDialog(null)
  const lib = useSceneLibrary()
  const node = state && (state.mode === 'save' || state.mode === 'update') && ctx.nodes ? sceneIndex(ctx.nodes).byId.get(state.nodeId)?.node : undefined
  const inherit = state?.mode === 'inherit' ? lib.prefabs.find((p) => p.id === state.sceneId) : undefined
  const target = state?.mode === 'update' && node ? linkedPrefab(lib.prefabs, node) : undefined
  const open = state?.mode === 'manage' || state?.mode === 'new' || (state?.mode === 'save' && !!node) || !!target || !!inherit
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        {state?.mode === 'manage' ? (
          <ManagePrefabs parentId={state.parentId} onClose={close} />
        ) : state?.mode === 'new' ? (
          <NewScene key="new-scene" folder={state.folder} onClose={close} />
        ) : inherit ? (
          <InheritScene key={inherit.id} scene={inherit} onClose={close} />
        ) : node && target ? (
          <UpdatePrefab key={node.id} node={node} prefab={target} onClose={close} />
        ) : node && state?.mode === 'save' ? (
          <SavePrefab key={node.id} node={node} onClose={close} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
