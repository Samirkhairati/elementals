import { useCallback, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Copy, Pencil, Replace, Trash2 } from 'lucide-react'
import { folderOfId, joinId, leafOfId } from '@/lib/assetOps'
import { gifFps } from '@/lib/characterEdit'
import { formatBytes } from '@/lib/databaseModel'
import { graphicUsage } from '@/lib/databaseModel'
import type { LibraryItem } from '@/lib/libraryTree'
import { Badge, EdButton, Field } from '../ui/controls'
import { GraphicThumb } from './browse'
import { GifPreview } from './GifPreview'
import { ImageViewer, type SheetCut } from './ImageViewer'
import { ChangeDialog, DeleteDialog } from './LibraryDialogs'
import { LibraryTable, NewFolder } from './LibraryTable'
import { LibraryToolbar } from './LibraryToolbar'
import { ReferencesSection } from './ReferencesSection'
import { ReplaceGraphicDialog } from './ReplaceGraphicDialog'
import { StatusLine } from './StatusLine'
import { graphicActions } from './graphicActions'
import type { Outcome } from './libraryActions'
import type { DatabaseData } from './useDatabaseData'
import { DetailHeader, DetailPage, DetailSplit, EmptyDetail } from './parts'
import type { LibraryControls, TableProps } from './shared'

const UNUSED = 'Nothing uses this picture'

export function GraphicsBrowser({ data, ...table }: TableProps) {
  const { graphics, images } = data.sprites
  const actions = useMemo(() => graphicActions(data), [data])
  const used = useMemo(() => data.refs.counts('graphic'), [data.refs])
  const byId = useMemo(() => new Map(graphics.map((g) => [g.id, g])), [graphics])
  // Kept between renders: the rows of the list draw again only when this changes.
  const thumb = useCallback((item: LibraryItem, px: number) => <GraphicThumb graphic={byId.get(item.key)} url={images[item.key]} size={px} />, [byId, images])
  const hint = (id: string) => { const g = byId.get(id); return g?.gif ? `GIF · ${g.gif.frames} fr` : `${g?.width}×${g?.height}` }
  return <LibraryTable {...table} actions={actions} used={used} thumb={thumb} hint={hint} users="Sprites, maps, speakers and window themes" unusedTitle={UNUSED} emptyText="No pictures yet. Import images, or drop them here." />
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
        badges={unused && <Badge title={UNUSED}>unused</Badge>}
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
          description="The picture file is removed from the project. Undo (Ctrl/Cmd+Z) brings it back."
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
