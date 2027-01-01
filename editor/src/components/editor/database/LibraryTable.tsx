// The list of a library table (graphics, sounds): the browser with its folders, moving by drag and drop, and the dialogs to
// make, rename and delete folders and to delete items. What differs per library is its actions, its icons and a few words.

import { useCallback, useMemo, useState } from 'react'
import { folderOfId, joinId, leafOfId, type AssetPlan } from '@/lib/assetOps'
import type { LibraryItem } from '@/lib/libraryTree'
import { describeSelection, type LibrarySelection } from '@/lib/librarySelection'
import { Badge, Field } from '../ui/controls'
import { LibraryBrowser, type DragPayload } from './LibraryBrowser'
import { ChangeDialog, DeleteDialog, NameDialog } from './LibraryDialogs'
import { StatusLine } from './StatusLine'
import { FOLDER_NAME, type LibraryActions, type Outcome } from './libraryActions'
import type { TableProps } from './shared'

type Actions = LibraryActions<AssetPlan>

type FolderDialog = { kind: 'new'; parent: string } | { kind: 'item'; id: string } | { kind: 'many'; selection: LibrarySelection } | { kind: 'change'; folder: string } | { kind: 'delete'; folder: string } | null

interface Props extends Pick<TableProps, 'query' | 'selected' | 'onSelect' | 'mode' | 'library'> {
  actions: Actions
  /** By id, how often each is used (0 or absent = unused). */
  used: Readonly<Record<string, number>>
  thumb: (item: LibraryItem, size: number) => React.ReactNode
  /** Small text of a used item (its size). */
  hint: (id: string) => React.ReactNode
  /** Who uses the items, for the words of the dialogs: "Sprites and maps". */
  users: string
  unusedTitle: string
  emptyText: string
}

export function LibraryTable({ actions, used, thumb, hint, users, unusedTitle, emptyText, query, selected, onSelect, mode, library }: Props) {
  const { noun, ids } = actions
  const items = useMemo<LibraryItem[]>(() => ids.map((id) => ({ key: id, name: leafOfId(id), folder: folderOfId(id) })), [ids])
  const [dialog, setDialog] = useState<FolderDialog>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  // Kept between renders: the rows of the list draw again only when this changes.
  const badge = useCallback((item: LibraryItem) => (used[item.key] ? null : <Badge title={unusedTitle}>unused</Badge>), [used, unusedTitle])

  const move = async (drag: DragPayload, target: string) => {
    if (drag.kind === 'many') {
      const r = await actions.moveMany(drag, target)
      if (r.message || r.error) setOutcome(r)
      // The open item follows its new id (or its folder's).
      const top = actions.topLevel(drag)
      if (r.ok && top.items.includes(selected)) onSelect(joinId(target, leafOfId(selected)))
      else if (r.ok) {
        const folder = top.folders.find((f) => selected.startsWith(`${f}/`))
        if (folder) onSelect(joinId(joinId(target, leafOfId(folder)), selected.slice(folder.length + 1)))
      }
    } else if (drag.kind === 'item') {
      if (folderOfId(drag.key) === target) return
      const r = await actions.rename(drag.key, joinId(target, leafOfId(drag.key)))
      setOutcome(r)
      if (r.ok && selected === drag.key) onSelect(joinId(target, leafOfId(drag.key)))
    } else {
      const next = joinId(target, leafOfId(drag.key))
      if (next === drag.key) return
      const r = await actions.changeFolder(drag.key, next)
      setOutcome(r)
      if (r.ok && selected.startsWith(`${drag.key}/`)) onSelect(joinId(next, selected.slice(drag.key.length + 1)))
    }
  }

  return (
    <>
      <StatusLine outcome={outcome} className="px-1 pb-1" />
      <LibraryBrowser
        items={items}
        folders={actions.folders}
        query={query}
        mode={mode}
        selected={selected}
        onSelect={onSelect}
        thumb={thumb}
        badge={badge}
        hint={(item) => (used[item.key] ? hint(item.key) : 'unused')}
        onMove={(d, t) => void move(d, t)}
        onDeleteItem={(id) => setDialog({ kind: 'item', id })}
        onDeleteMany={(selection) => setDialog({ kind: 'many', selection })}
        noun={noun}
        folderActions={{ onCreate: (parent) => setDialog({ kind: 'new', parent }), onRename: (folder) => setDialog({ kind: 'change', folder }), onDelete: (folder) => setDialog({ kind: 'delete', folder }) }}
        emptyText={emptyText}
        library={library}
      />
      {dialog?.kind === 'new' && <NewFolder parent={dialog.parent} actions={actions} onDone={setOutcome} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'change' && <ChangeFolder folder={dialog.folder} users={users} actions={actions} onDone={(o, next) => { setOutcome(o); if (o.ok && selected.startsWith(`${dialog.folder}/`)) onSelect(joinId(next, selected.slice(dialog.folder.length + 1))) }} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'item' && (
        <DeleteDialog
          open
          title={`Delete ${noun}?`}
          subject={dialog.id}
          description={`The ${noun} is removed from the project. Undo (Ctrl/Cmd+Z) brings it back.`}
          guard={actions.deleteGuard([dialog.id])}
          blockedHint="Change those first, or rename it instead."
          onConfirm={async () => { const r = await actions.remove(dialog.id); setOutcome(r); if (r.ok && selected === dialog.id) onSelect(''); return r.error }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'many' && (
        <DeleteDialog
          open
          title={`Delete ${describeSelection(dialog.selection, noun)}?`}
          subject={describeSelection(actions.topLevel(dialog.selection), noun)}
          description={`The files${dialog.selection.folders.length ? ' and folders' : ''} are removed from the project, ${actions.reached(dialog.selection).length} ${noun}${actions.reached(dialog.selection).length === 1 ? '' : 's'} in all. Undo (Ctrl/Cmd+Z) brings it back.`}
          guard={actions.deleteGuard(actions.reached(dialog.selection))}
          blockedHint={`Change those first, or leave the ${noun}s that are in use out of the selection.`}
          onConfirm={async () => { const r = await actions.removeMany(dialog.selection); setOutcome(r); if (r.ok && (actions.reached(dialog.selection).includes(selected))) onSelect(''); return r.error }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete' && <DeleteFolder folder={dialog.folder} actions={actions} onDone={setOutcome} onClose={() => setDialog(null)} />}
    </>
  )
}

export function NewFolder({ parent, actions, onDone, onClose }: { parent: string; actions: Actions; onDone: (o: Outcome) => void; onClose: () => void }) {
  return (
    <NameDialog
      open
      title={parent ? `New folder in ${parent}` : 'New folder'}
      description={`Folders only organise the library; ${actions.noun}s inside keep working.`}
      label="Folder name"
      confirmLabel="Create"
      validate={(v) => (FOLDER_NAME.test(v) ? (actions.folders.includes(joinId(parent, v)) ? 'That folder already exists.' : '') : 'Use letters, digits, “-” and “_”.')}
      onSubmit={async (v) => { const r = await actions.createFolder(parent, v); onDone(r); return r.error }}
      onClose={onClose}
    />
  )
}

function ChangeFolder({ folder, users, actions, onDone, onClose }: { folder: string; users: string; actions: Actions; onDone: (o: Outcome, newPath: string) => void; onClose: () => void }) {
  const [name, setName] = useState(leafOfId(folder))
  const next = joinId(folderOfId(folder), name)
  const valid = FOLDER_NAME.test(name)
  const plan = next === folder ? { ...actions.plan([]), ok: false } : valid ? (actions.folders.includes(next) && next !== folder ? { ...actions.planFolder(folder, next), ok: false, problem: `A folder called “${next}” already exists.` } : actions.planFolder(folder, next)) : { ...actions.plan([]), ok: false, problem: 'Use letters, digits, “-” and “_” in the name.' }
  return (
    <ChangeDialog
      open
      title={`Rename folder “${folder}”`}
      description={`Every ${actions.noun} inside gets a new id. ${users} that use them are updated for you. To move the folder, drag it onto another folder.`}
      plan={plan}
      confirmLabel="Rename & update"
      onConfirm={async () => { const r = await actions.changeFolder(folder, next); onDone(r, next); return r.error }}
      onClose={onClose}
    >
      <Field label="Name" stack><input className="ed-input" aria-label="Folder name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
    </ChangeDialog>
  )
}

function DeleteFolder({ folder, actions, onDone, onClose }: { folder: string; actions: Actions; onDone: (o: Outcome) => void; onClose: () => void }) {
  const inside = actions.ids.filter((id) => id.startsWith(`${folder}/`))
  const guard = actions.deleteGuard(inside)
  return (
    <DeleteDialog
      open
      title="Delete folder?"
      subject={folder}
      description={inside.length ? `The folder and the ${inside.length} unused ${actions.noun}${inside.length === 1 ? '' : 's'} in it are removed from the project.` : 'The empty folder is removed.'}
      guard={guard}
      blockedHint={`Change those first, or move the ${actions.noun}s that are in use somewhere else.`}
      onConfirm={async () => { const r = await actions.removeFolder(folder); onDone(r); return r.error }}
      onClose={onClose}
    />
  )
}
