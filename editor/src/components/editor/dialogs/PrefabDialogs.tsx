// The prefab dialogs of the Scene panel: Save as New Prefab (a Node and everything inside it, under a name no prefab has),
// Update Prefab (puts the node in place of the prefab it was placed from or saved as) and Prefabs (the project's prefabs: place,
// rename, delete). Opened from anywhere through `openPrefabDialog`; `PrefabDialogs` is mounted once by the Scene panel.

import { useState, useSyncExternalStore } from 'react'
import { Pencil, Sparkles, Stamp, Trash2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NODE_TYPES, walk, type SceneNode } from '../../../../../shared/sceneTree'
import { prefabFromNode, prefabId, type NodePrefab } from '../../../../../shared/prefabs'
import { deletePrefab, renamePrefab, savePrefab, usePrefabLibrary } from '@/lib/prefabLibrary'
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

function SavePrefab({ node, onClose }: { node: SceneNode; onClose: () => void }) {
  const ctx = useEditorSelector(select)
  const lib = usePrefabLibrary()
  const [name, setName] = useState(() => freePrefabName(lib.file.prefabs, node.name))
  const clash = prefabNamed(lib.file.prefabs, name)

  const save = () => {
    const clean = name.trim()
    if (!clean || clash) return
    const id = prefabId(clean, lib.file.prefabs.map((p) => p.id))
    savePrefab(prefabFromNode(node, id, clean, { icon: 'package' }))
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
    savePrefab(prefabFromNode(node, prefab.id, prefab.name, { description: prefab.description, icon: prefab.icon ?? 'package' }))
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
  const [renaming, setRenaming] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  return (
    <>
      <DialogHeader>
        <DialogTitle>Prefabs</DialogTitle>
        <DialogDescription>Saved node trees of this project. Save a Node as a new prefab from its right-click menu; a node placed from a prefab can update it from there too.</DialogDescription>
      </DialogHeader>
      <div className="flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto py-2" data-testid="prefab-list">
        {lib.file.prefabs.length === 0 && <div className="ed-empty">No prefabs yet</div>}
        {lib.file.prefabs.map((p) => (
          <div key={p.id} className="flex flex-col">
            <div className="ed-row group gap-2 px-1">
              <NamedIcon name={p.icon ?? 'package'} className="text-muted-foreground" />
              {renaming === p.id ? (
                <RenameInput initial={p.name} label="Prefab name" onRename={(name) => renamePrefab(p.id, name)} onClose={() => setRenaming(null)} />
              ) : (
                <span className="ed-row-label" title={p.description ?? p.name} onDoubleClick={() => setRenaming(p.id)}>
                  {p.name}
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
              <IconButton aria-label={`Rename ${p.name}`} title="Rename" onClick={() => setRenaming(p.id)}>
                <Pencil />
              </IconButton>
              <IconButton aria-label={`Delete ${p.name}`} title="Delete" onClick={() => setDeleting(p.id)}>
                <Trash2 />
              </IconButton>
            </div>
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
        ))}
      </div>
      <DialogFooter>
        <button type="button" onClick={onClose} className="ed-btn" data-dialog-confirm>
          <Sparkles /> Done
        </button>
      </DialogFooter>
    </>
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
