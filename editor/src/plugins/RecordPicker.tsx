// Pickers for `record` fields: one record of a plugin collection, or a list of them (`multiple`). They read the records
// from the plugin store, so they work in the event editor and on the Database page alike.

import React, { useMemo } from 'react'
import { X } from 'lucide-react'
import { INSTALLED_PLUGINS, findCollection } from '../../../shared/plugins'
import { PickerField, type PickerItem } from '@/components/editor/events/pickers'
import { usePluginProject } from './pluginProject'

function useRecordItems(collection: string) {
  const { records } = usePluginProject()
  const list = useMemo(() => records[collection] ?? [], [records, collection])
  const items = useMemo<PickerItem[]>(() => list.map((r) => ({ id: r.id, label: r.name, sub: r.id === r.name ? undefined : r.id, group: r.folder })), [list])
  const found = findCollection(INSTALLED_PLUGINS, collection)
  const noun = (found?.collection.singular ?? found?.collection.label ?? 'record').toLowerCase()
  return { list, items, noun, label: found?.collection.label ?? collection }
}

export function RecordPicker({ collection, value, onChange, id, optional = true }: { collection: string; value: string; onChange: (id: string) => void; id?: string; optional?: boolean }) {
  const { list, items, noun, label } = useRecordItems(collection)
  const found = list.find((r) => r.id === value)
  return (
    <PickerField
      id={id}
      label={`Choose a ${noun}`}
      items={items}
      value={value}
      onSelect={onChange}
      placeholder={`Choose ${noun}…`}
      emptyText={`No ${label.toLowerCase()} yet. Add them on the Database page.`}
      clearLabel={optional ? 'None' : undefined}
      onClear={optional ? () => onChange('') : undefined}
      display={value ? (found ? found.name : `Missing: ${value}`) : undefined}
      invalid={!!value && !found}
      title={value && !found ? `There is no ${noun} "${value}"` : found?.id}
    />
  )
}

export function RecordListPicker({ collection, value, onChange, label }: { collection: string; value: string[]; onChange: (ids: string[]) => void; label: string }) {
  const { list, items, noun } = useRecordItems(collection)
  const left = useMemo(() => items.filter((i) => !value.includes(i.id)), [items, value])
  return (
    <div className="space-y-1" data-testid="record-list">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {value.map((rid) => {
            const r = list.find((x) => x.id === rid)
            return (
              <li key={rid} className={`inline-flex items-center gap-1 rounded border bg-background/60 py-0.5 pl-2 pr-0.5 text-[11px] ${r ? 'border-border' : 'border-amber-500/60 text-amber-400'}`} title={r ? r.id : `There is no ${noun} "${rid}"`}>
                {r?.name ?? rid}
                <button type="button" aria-label={`Remove ${r?.name ?? rid}`} title="Remove" onClick={() => onChange(value.filter((x) => x !== rid))} className="rounded p-0.5 text-muted-foreground hover:bg-red-500/15 hover:text-red-400">
                  <X className="h-3 w-3" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <PickerField
        label={`${label}: add a ${noun}`}
        items={left}
        value=""
        onSelect={(rid) => rid && !value.includes(rid) && onChange([...value, rid])}
        placeholder={`Add ${noun}…`}
        emptyText={items.length === 0 ? 'Nothing to pick yet. Add records on the Database page.' : 'All of them are in the list.'}
      />
    </div>
  )
}
