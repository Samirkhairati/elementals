// The Database page table of a plugin collection (creature species, moves ...): a list of its records, a "New" box
// and the record's form, built from the collection's fields. Records save themselves (pluginProject.setRecords).

import React, { useMemo, useState } from 'react'
import { Box, Copy, Plus, Trash2 } from 'lucide-react'
import type { FieldDef } from '../../../shared/engine/types'
import { checkRecordReferences, newRecord, type CollectionDef, type PluginRecord } from '../../../shared/plugins'
import { DraftText, IconButton } from '@/components/editor/events/primitives'
import { InlineConfirm } from '@/components/editor/ui/InlineConfirm'
import type { DatabaseData } from '@/components/editor/database/useDatabaseData'
import type { TableProps } from '@/components/editor/database/shared'
import { EmptyDetail } from '@/components/editor/database/parts'
import { Tree, TreeFolder, TreeItem } from '@/components/editor/ui/tree'
import { useRememberedPaths } from '@/lib/openState'
import { findAnyCollection, recordIdsOf, setRecords, usePluginProject } from './pluginProject'
import { SchemaFields } from './SchemaFields'
import { KeepScroll } from '@/components/editor/ui/KeepScroll'

/** A record id from a name: lower-case words joined by dashes, made unique among `taken`. */
export function recordIdFor(name: string, taken: readonly string[]): string {
  const base = name.trim().toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'record'
  if (!taken.includes(base)) return base
  let n = 2
  while (taken.includes(`${base}-${n}`)) n++
  return `${base}-${n}`
}

/** Records of `key` and of every other collection that point at record `id` of `key` (what deleting it leaves dangling). */
export function recordUsers(records: Record<string, readonly PluginRecord[]>, key: string, id: string): { collection: string; record: PluginRecord }[] {
  const out: { collection: string; record: PluginRecord }[] = []
  const points = (fields: readonly FieldDef[], values: Record<string, unknown>): boolean =>
    fields.some((f) => {
      const v = values[f.key]
      if (f.kind === 'record' && f.collection === key) return Array.isArray(v) ? v.includes(id) : v === id
      if (f.kind === 'list' && Array.isArray(v)) return v.some((e) => typeof e === 'object' && e !== null && points(f.fields ?? [], e as Record<string, unknown>))
      return false
    })
  for (const [other, list] of Object.entries(records)) {
    const def = findAnyCollection(other)?.collection
    if (!def) continue
    for (const r of list) if (!(other === key && r.id === id) && points(def.fields, r)) out.push({ collection: other, record: r })
  }
  return out
}

function useCollection(key: string): { def: CollectionDef | undefined; list: PluginRecord[] } {
  const { records } = usePluginProject()
  return { def: findAnyCollection(key)?.collection, list: records[key] ?? [] }
}

/** The tables of one collection, as the Database page's `TableView` wants them. */
export function collectionView(key: string) {
  return {
    Browser: (props: TableProps) => <CollectionBrowser {...props} collection={key} />,
    Detail: (props: { data: DatabaseData; id: string; onSelect?: (id: string) => void }) => <CollectionDetail {...props} collection={key} />,
    Toolbar: (props: { onSelect: (id: string) => void }) => <CollectionToolbar {...props} collection={key} />,
  }
}

export function CollectionToolbar({ collection, onSelect }: { collection: string; onSelect: (id: string) => void }) {
  const { def, list } = useCollection(collection)
  const [name, setName] = useState('')
  if (!def) return null
  const noun = (def.singular ?? def.label).toLowerCase()
  const add = () => {
    const clean = name.trim()
    if (!clean) return
    const id = recordIdFor(clean, list.map((r) => r.id))
    setRecords(collection, (records) => [...records, newRecord(def, id, clean)])
    setName('')
    onSelect(id)
  }
  return (
    <form
      className="flex gap-1 border-b border-sidebar-border p-2"
      onSubmit={(e) => {
        e.preventDefault()
        add()
      }}
    >
      <input className="ed-input" aria-label={`New ${noun} name`} placeholder={`New ${noun}…`} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="ed-btn shrink-0" disabled={!name.trim()} title={`Add a ${noun}`}>
        <Plus className="h-3.5 w-3.5" />
      </button>
    </form>
  )
}

export function CollectionBrowser({ collection, query, selected, onSelect }: TableProps & { collection: string }) {
  const { def, list } = useCollection(collection)
  const q = query.trim().toLowerCase()
  const shown = useMemo(() => list.filter((r) => !q || r.name.toLowerCase().includes(q) || r.id.includes(q)), [list, q])
  if (!def) return null
  if (list.length === 0) return <p className="ed-hint p-3">No {def.label.toLowerCase()} yet.</p>
  return (
    <CollectionTree collection={collection} records={shown} selected={selected} onSelect={onSelect} forceOpen={!!q} />
  )
}

/** A collection's records as the one tree look: a folder per record folder (closed until opened, remembered), records under it. */
function CollectionTree({ collection, records, selected, onSelect, forceOpen }: { collection: string; records: readonly PluginRecord[]; selected: string; onSelect: (id: string) => void; forceOpen: boolean }) {
  const folders = useRememberedPaths(`tree.${collection}`)
  const byFolder = new Map<string, PluginRecord[]>()
  for (const r of records) byFolder.set(r.folder ?? '', [...(byFolder.get(r.folder ?? '') ?? []), r])
  const flat = byFolder.size === 1 && byFolder.has('')
  const item = (r: PluginRecord, depth: number) => (
    <TreeItem key={r.id} flat={flat} depth={depth} selected={selected === r.id} title={r.id} name={r.name} icon={<Box className="h-3.5 w-3.5 shrink-0 text-lime-400" />} onClick={() => onSelect(r.id)} />
  )
  return (
    <Tree data-testid="collection-list">
      {[...byFolder].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b))).map(([folder, list]) =>
        folder === '' ? (
          list.map((r) => item(r, 0))
        ) : (
          <TreeFolder key={folder} name={folder} depth={0} open={forceOpen || folders.isOpen(folder)} onToggle={() => folders.toggle(folder)} count={list.length}>
            {list.map((r) => item(r, 1))}
          </TreeFolder>
        ),
      )}
    </Tree>
  )
}

export function CollectionDetail({ collection, data, id, onSelect }: { collection: string; data: DatabaseData; id: string; onSelect?: (id: string) => void }) {
  const { records } = usePluginProject()
  const { def, list } = useCollection(collection)
  const [confirming, setConfirming] = useState(false)
  const record = list.find((r) => r.id === id)
  const sprites = useMemo(() => Object.values(data.sprites.characters).map((c) => ({ id: c.id, name: c.def.name || c.id })), [data.sprites.characters])
  const problems = useMemo(() => (def && record ? checkRecordReferences(def, [record], recordIdsOf(records)) : []), [def, record, records])
  if (!def) return null
  const noun = (def.singular ?? def.label).toLowerCase()
  if (!record) return <EmptyDetail>Pick a {noun} on the left, or add one.</EmptyDetail>

  const patch = (change: Record<string, unknown>) => setRecords(collection, (rs) => rs.map((r) => (r.id === record.id ? { ...r, ...change } : r)))
  const users = confirming ? recordUsers(records, collection, record.id) : []
  const duplicate = () => {
    const copyId = recordIdFor(`${record.id}-copy`, list.map((r) => r.id))
    setRecords(collection, (rs) => [...rs, { ...structuredClone(record), id: copyId, name: `${record.name} copy` }])
    onSelect?.(copyId)
  }
  const remove = () => {
    setConfirming(false)
    setRecords(collection, (rs) => rs.filter((r) => r.id !== record.id))
    onSelect?.('')
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain p-4" data-testid="collection-detail">
      <KeepScroll />
      <div className="mb-3 flex items-center gap-2">
        <DraftText aria-label={`${def.singular ?? def.label} name`} value={record.name} onCommit={(name) => name.trim() && patch({ name: name.trim() })} className="text-ed-title" />
        <IconButton title={`Duplicate this ${noun}`} onClick={duplicate}>
          <Copy className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton title={`Delete this ${noun}`} danger onClick={() => setConfirming(true)}>
          <Trash2 className="h-3.5 w-3.5" />
        </IconButton>
      </div>
      <p className="ed-mono mb-2 text-ed-label text-muted-foreground" title="The id events and other records use. It never changes.">
        {record.id}
      </p>
      {confirming && (
        <InlineConfirm label={`Delete ${record.name}?`} onConfirm={remove} onCancel={() => setConfirming(false)} className="mb-3">
          {users.length > 0
            ? `${users.length} other record${users.length === 1 ? '' : 's'} use${users.length === 1 ? 's' : ''} it (${users.slice(0, 3).map((u) => u.record.name).join(', ')}${users.length > 3 ? ' …' : ''}) and will show it as missing.`
            : `Events that use it will show it as missing.`}
        </InlineConfirm>
      )}
      {problems.length > 0 && (
        <ul className="mb-2 text-[11px] text-amber-400" role="status">
          {problems.map((p) => (
            <li key={p}>{p.slice(p.indexOf(':') + 2)}</li>
          ))}
        </ul>
      )}
      <div className="max-w-xl">
        <SchemaFields fields={def.fields} values={record} defaults={def.defaults} onPatch={patch} sprites={sprites} idPrefix={`${collection}-${record.id}`} />
      </div>
    </div>
  )
}
