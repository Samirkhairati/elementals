// The list of a Database table whose records carry their folder themselves (a plugin's collections, dialogues, speakers), and the
// box above it that adds one.

import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { Tree, TreeFolder, TreeItem } from '../ui/tree'
import { useRememberedPaths } from '@/lib/openState'

interface FolderedRecord {
  id: string
  name: string
  folder?: string
}

interface FolderedTreeProps<T extends FolderedRecord> {
  /** The table: its open folders are remembered under it. */
  storeKey: string
  records: readonly T[]
  selected: string
  onSelect: (id: string) => void
  /** A search is on: every folder is open. */
  forceOpen: boolean
  icon: (record: T) => React.ReactNode
  trailing?: (record: T) => React.ReactNode
}

/** Records as the one tree look: a folder per record folder (closed until opened, remembered), those without one last. */
export function FolderedTree<T extends FolderedRecord>({ storeKey, records, selected, onSelect, forceOpen, icon, trailing }: FolderedTreeProps<T>) {
  const folders = useRememberedPaths(`tree.${storeKey}`)
  // A record picked anywhere else than in the list (just added, opened from an event) is shown: its folder opens. Once per pick, so
  // the folder can be closed again.
  const folder = records.find((r) => r.id === selected)?.folder
  useEffect(() => {
    if (folder) folders.open([folder])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, folder])
  const byFolder = new Map<string, T[]>()
  for (const r of records) byFolder.set(r.folder ?? '', [...(byFolder.get(r.folder ?? '') ?? []), r])
  const flat = byFolder.size === 1 && byFolder.has('')
  const item = (r: T, depth: number) => <TreeItem key={r.id} flat={flat} depth={depth} selected={selected === r.id} title={r.id} name={r.name} icon={icon(r)} trailing={trailing?.(r)} onClick={() => onSelect(r.id)} />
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

/** A name and a +: adds a record. */
export function NewRecordForm({ noun, title, onAdd }: { noun: string; title?: string; onAdd: (name: string) => void }) {
  const [name, setName] = useState('')
  return (
    <form
      className="flex gap-1 border-b border-sidebar-border p-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        onAdd(name.trim())
        setName('')
      }}
    >
      <input className="ed-input" aria-label={`New ${noun} name`} placeholder={`New ${noun}…`} title={title} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="ed-btn shrink-0" disabled={!name.trim()} title={`Add a ${noun}`}>
        <Plus className="h-3.5 w-3.5" />
      </button>
    </form>
  )
}
