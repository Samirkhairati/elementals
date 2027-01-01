import { useCallback, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Copy, Pencil, Replace, Trash2 } from 'lucide-react'
import { folderOfId, graphicDeleteGuard, joinId, leafOfId } from '@/lib/assetOps'
import { gifFps } from '@/lib/characterEdit'
import { formatBytes } from '@/lib/databaseModel'
import { graphicUsage } from '@/lib/databaseModel'
import type { LibraryItem } from '@/lib/libraryTree'
import { describeSelection, type LibrarySelection } from '@/lib/librarySelection'
import { Badge, EdButton, Field } from '../ui/controls'
import { GraphicThumb } from './browse'
import { GifPreview } from './GifPreview'
import { ImageViewer, type SheetCut } from './ImageViewer'
import { LibraryBrowser, type DragPayload } from './LibraryBrowser'
import { ChangeDialog, DeleteDialog, NameDialog } from './LibraryDialogs'
import { LibraryToolbar } from './LibraryToolbar'
import { ReferencesSection } from './ReferencesSection'
import { ReplaceGraphicDialog } from './ReplaceGraphicDialog'
import { StatusLine } from './StatusLine'
import { FOLDER_NAME, graphicActions, type Outcome } from './graphicActions'
import type { DatabaseData } from './useDatabaseData'
import { DetailHeader, DetailPage, DetailSplit, EmptyDetail } from './parts'
import type { LibraryControls, TableProps } from './shared'

type FolderDialog = { kind: 'new'; parent: string } | { kind: 'item'; id: string } | { kind: 'many'; selection: LibrarySelection } | { kind: 'change'; folder: string } | { kind: 'delete'; folder: string } | null

export function GraphicsBrowser({ data, query, selected, onSelect, mode, library }: TableProps) {
  const { graphics, images } = data.sprites
  const actions = useMemo(() => graphicActions(data), [data])
  const used = useMemo(() => data.refs.counts('graphic'), [data.refs])
  const items = useMemo<LibraryItem[]>(() => graphics.map((g) => ({ key: g.id, name: leafOfId(g.id), folder: folderOfId(g.id) })), [graphics])
  const [dialog, setDialog] = useState<FolderDialog>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const byId = useMemo(() => new Map(graphics.map((g) => [g.id, g])), [graphics])
  const size = (key: string) => byId.get(key)
  // Kept between renders: the rows of the list draw again only when these change.
  const thumb = useCallback((item: LibraryItem, px: number) => <GraphicThumb graphic={byId.get(item.key)} url={images[item.key]} size={px} />, [byId, images])
  const badge = useCallback((item: LibraryItem) => (used[item.key] ? null : <Badge title="No sprite or map uses this picture">unused</Badge>), [used])

  const move = async (drag: DragPayload, target: string) => {
    if (drag.kind === 'many') {
      const r = await actions.moveMany(drag, target)
      if (r.message || r.error) setOutcome(r)
      // The open picture follows its new id (or its folder's).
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
        hint={(item) => (used[item.key] ? (size(item.key)?.gif ? `GIF · ${size(item.key)?.gif?.frames} fr` : `${size(item.key)?.width}×${size(item.key)?.height}`) : 'unused')}
        onMove={(d, t) => void move(d, t)}
        onDeleteItem={(id) => setDialog({ kind: 'item', id })}
        onDeleteMany={(selection) => setDialog({ kind: 'many', selection })}
        noun="picture"
        folderActions={{ onCreate: (parent) => setDialog({ kind: 'new', parent }), onRename: (folder) => setDialog({ kind: 'change', folder }), onDelete: (folder) => setDialog({ kind: 'delete', folder }) }}
        emptyText="No pictures yet. Import images, or drop them here."
        library={library}
      />
      {dialog?.kind === 'new' && <NewFolder parent={dialog.parent} actions={actions} onDone={setOutcome} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'change' && <ChangeFolder folder={dialog.folder} actions={actions} onDone={(o, next) => { setOutcome(o); if (o.ok && selected.startsWith(`${dialog.folder}/`)) onSelect(joinId(next, selected.slice(dialog.folder.length + 1))) }} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'item' && (
        <DeleteDialog
          open
          title="Delete picture?"
          subject={dialog.id}
          description="The picture file is removed from the project. This cannot be undone."
          guard={actions.deleteGuard([dialog.id])}
          blockedHint="Change those first, or rename it instead."
          onConfirm={async () => { const r = await actions.remove(dialog.id); setOutcome(r); if (r.ok && selected === dialog.id) onSelect(''); return r.error }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'many' && (
        <DeleteDialog
          open
          title={`Delete ${describeSelection(dialog.selection, 'picture')}?`}
          subject={describeSelection(actions.topLevel(dialog.selection), 'picture')}
          description={`The files${dialog.selection.folders.length ? ' and folders' : ''} are removed from the project, ${actions.reached(dialog.selection).length} picture${actions.reached(dialog.selection).length === 1 ? '' : 's'} in all. This cannot be undone.`}
          guard={actions.deleteGuard(actions.reached(dialog.selection))}
          blockedHint="Change those first, or leave the pictures that are in use out of the selection."
          onConfirm={async () => { const r = await actions.removeMany(dialog.selection); setOutcome(r); if (r.ok && (actions.reached(dialog.selection).includes(selected))) onSelect(''); return r.error }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete' && <DeleteFolder folder={dialog.folder} data={data} actions={actions} onDone={setOutcome} onClose={() => setDialog(null)} />}
    </>
  )
}

function NewFolder({ parent, actions, onDone, onClose }: { parent: string; actions: ReturnType<typeof graphicActions>; onDone: (o: Outcome) => void; onClose: () => void }) {
  return (
    <NameDialog
      open
      title={parent ? `New folder in ${parent}` : 'New folder'}
      description="Folders only organise the library; pictures inside keep working."
      label="Folder name"
      confirmLabel="Create"
      validate={(v) => (FOLDER_NAME.test(v) ? (actions.folders.includes(joinId(parent, v)) ? 'That folder already exists.' : '') : 'Use letters, digits, “-” and “_”.')}
      onSubmit={async (v) => { const r = await actions.createFolder(parent, v); onDone(r); return r.error }}
      onClose={onClose}
    />
  )
}

function ChangeFolder({ folder, actions, onDone, onClose }: { folder: string; actions: ReturnType<typeof graphicActions>; onDone: (o: Outcome, newPath: string) => void; onClose: () => void }) {
  const [name, setName] = useState(leafOfId(folder))
  const next = joinId(folderOfId(folder), name)
  const valid = FOLDER_NAME.test(name)
  const plan = next === folder ? { ...actions.plan([]), ok: false } : valid ? (actions.folders.includes(next) && next !== folder ? { ...actions.planFolder(folder, next), ok: false, problem: `A folder called “${next}” already exists.` } : actions.planFolder(folder, next)) : { ...actions.plan([]), ok: false, problem: 'Use letters, digits, “-” and “_” in the name.' }
  return (
    <ChangeDialog
      open
      title={`Rename folder “${folder}”`}
      description="Every picture inside gets a new id. Sprites and maps that use them are updated for you. To move the folder, drag it onto another folder."
      plan={plan}
      confirmLabel="Rename & update"
      onConfirm={async () => { const r = await actions.changeFolder(folder, next); onDone(r, next); return r.error }}
      onClose={onClose}
    >
      <Field label="Name" stack><input className="ed-input" aria-label="Folder name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
    </ChangeDialog>
  )
}

function DeleteFolder({ folder, data, actions, onDone, onClose }: { folder: string; data: DatabaseData; actions: ReturnType<typeof graphicActions>; onDone: (o: Outcome) => void; onClose: () => void }) {
  const inside = data.sprites.graphics.map((g) => g.id).filter((id) => id.startsWith(`${folder}/`))
  const guard = graphicDeleteGuard(data.refs, inside)
  return (
    <DeleteDialog
      open
      title="Delete folder?"
      subject={folder}
      description={inside.length ? `The folder and the ${inside.length} unused picture${inside.length === 1 ? '' : 's'} in it are removed from the project.` : 'The empty folder is removed.'}
      guard={guard}
      blockedHint="Change those first, or move the pictures that are in use somewhere else."
      onConfirm={async () => { const r = await actions.removeFolder(folder); onDone(r); return r.error }}
      onClose={onClose}
    />
  )
}

export function GraphicDetail({ data, id, onSelect }: { data: DatabaseData; id: string; tab?: string; onSelect?: (id: string) => void }) {
  const { graphics, characters, images } = data.sprites
  const graphic = graphics.find((g) => g.id === id)
  const usage = useMemo(() => graphicUsage(characters)[id] ?? [], [characters, id])
  const refs = useMemo(() => data.refs.of({ table: 'graphic', id }), [data.refs, id])
  // The maps that show a sprite which is cut from this picture: a second hop, so "where does this end up?" has an answer.
  const reach = useMemo(() => usage.flatMap((u) => data.refs.of({ table: 'character', id: u.characterId }).filter((r) => r.source.table === 'map')), [usage, data.refs])
  const [copied, setCopied] = useState(false)
  const [dialog, setDialog] = useState<'change' | 'delete' | 'replace' | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const actions = graphicActions(data)
  if (!graphic) return <EmptyDetail>Pick a picture on the left.</EmptyDetail>

  const cuts: SheetCut[] = usage.flatMap((u) => {
    const sheet = characters[u.characterId]?.def.sheets[u.sheet]
    return sheet ? [{ key: `${u.characterId}:${u.sheet}`, label: `${u.characterName} · ${u.sheet}`, sheet }] : []
  })
  const unused = refs.length === 0

  return (
    <DetailPage fixed data-testid="graphic-detail">
      <DetailHeader
        title={leafOfId(id)}
        badges={unused && <Badge title="No sprite or map uses this picture">unused</Badge>}
        meta={
          <>
            <span>{graphic.gif ? `GIF · ${graphic.gif.frames} frame${graphic.gif.frames === 1 ? '' : 's'} of ${graphic.gif.frameWidth}×${graphic.gif.frameHeight} px · about ${gifFps(graphic)} fps` : `${graphic.width}×${graphic.height} px`} · {formatBytes(graphic.bytes)} · {new Date(graphic.mtimeMs).toLocaleDateString()}</span>
            <span className="inline-flex items-center gap-0.5">
              <code>{copied ? 'copied' : id}</code>
              <button type="button" className="ed-iconbtn" title="Copy the graphic id" aria-label="Copy graphic id" onClick={() => { void navigator.clipboard?.writeText(id); setCopied(true) }}>
                <Copy />
              </button>
            </span>
          </>
        }
        actions={
          <>
            <EdButton size="sm" onClick={() => setDialog('replace')} title="Put another picture in its place; the id stays, so everything that uses it shows the new one"><Replace /> Replace…</EdButton>
            <EdButton size="sm" onClick={() => setDialog('change')}><Pencil /> Rename…</EdButton>
            <EdButton size="sm" variant="danger" onClick={() => setDialog('delete')}><Trash2 /> Delete</EdButton>
          </>
        }
      />
      <StatusLine outcome={outcome} />

      {graphic.gif && images[id] && <GifPreview graphic={graphic} url={images[id]} />}

      <DetailSplit
        extra={
          <>
            <ReferencesSection refs={refs} empty="Nothing uses this picture. It is safe to rename, move or delete." />
            {reach.length > 0 && <ReferencesSection title="Ends up in" refs={reach} empty="" />}
          </>
        }
      >
        <ImageViewer
          key={id}
          url={images[id]}
          width={graphic.width}
          height={graphic.height}
          alt={id}
          cuts={cuts}
          editCut={(cut) => (
            <> <Link to="/database" search={{ table: 'characters', id: cut.key.split(':')[0], tab: 'sheets' } as never} className="underline">Edit this cut</Link></>
          )}
        />
      </DetailSplit>

      {dialog === 'replace' && (
        <ReplaceGraphicDialog
          id={id}
          current={{ url: images[id], width: graphic.width, height: graphic.height }}
          onReplace={async (source) => {
            const r = await data.sprites.replaceGraphic(source, id)
            if (!r.ok) return r.error
            setOutcome({ ok: true, error: '', message: `Replaced ${leafOfId(id)}${r.graphic.width !== graphic.width || r.graphic.height !== graphic.height ? ` (${graphic.width}×${graphic.height} → ${r.graphic.width}×${r.graphic.height} px)` : ''}.` })
            return ''
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'change' && <ChangeGraphic id={id} data={data} actions={actions} onDone={(o, next) => { setOutcome(o); if (o.ok) onSelect?.(next) }} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <DeleteDialog
          open
          title="Delete picture?"
          subject={id}
          description="The picture file is removed from the project. This cannot be undone."
          guard={actions.deleteGuard([id])}
          blockedHint="Change those first, or rename it instead."
          onConfirm={async () => { const r = await actions.remove(id); setOutcome(r); if (r.ok) onSelect?.(''); return r.error }}
          onClose={() => setDialog(null)}
        />
      )}
    </DetailPage>
  )
}

function ChangeGraphic({ id, data, actions, onDone, onClose }: { id: string; data: DatabaseData; actions: ReturnType<typeof graphicActions>; onDone: (o: Outcome, newId: string) => void; onClose: () => void }) {
  void data
  // The extension stays: a GIF stays a GIF.
  const ext = /\.gif$/i.test(id) ? 'gif' : 'png'
  const [name, setName] = useState(leafOfId(id).replace(/\.(png|gif)$/i, ''))
  // Moving is done by dragging in the list; this only changes the name.
  const next = joinId(folderOfId(id), `${name}.${ext}`)
  // Nothing typed yet: the button stays off without scolding.
  const plan = next === id ? { ...actions.plan([]), ok: false } : actions.plan([{ from: id, to: next }])
  return (
    <ChangeDialog
      open
      title={`Rename “${id}”`}
      description="Sprites and maps that use this picture are updated for you. To move it, drag it onto a folder in the list."
      plan={plan}
      confirmLabel="Rename & update"
      onConfirm={async () => { const r = await actions.rename(id, next); onDone(r, next); return r.error }}
      onClose={onClose}
    >
      <Field label="Name" stack><input className="ed-input" aria-label="Picture name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <p className="ed-hint">New id: <code>{next}</code></p>
    </ChangeDialog>
  )
}

/** Toolbar above the list: import pictures (several at once), make a folder. */
export function GraphicsToolbar({ data, library }: { data: DatabaseData; onSelect: (id: string) => void; library?: LibraryControls }) {
  const actions = graphicActions(data)
  return (
    <LibraryToolbar
      library={library}
      info="Import copies PNGs and GIF animations into the project: pick several, or pick a whole folder (the folders inside it are kept), drag files or folders from your computer onto the list or onto a folder, or paste a copied picture or screenshot (Ctrl/Cmd+V). Each one gets a naming step first. They go into the folder you clicked last. Rename and rearrange afterwards from here and every sprite and map follows. Ctrl/Cmd+click and Shift+click pick several pictures and folders at once: drag them onto a folder to move them, or press Delete."
      newFolder={(onClose, parent) => <NewFolder parent={parent} actions={actions} onDone={() => undefined} onClose={onClose} />}
    />
  )
}
