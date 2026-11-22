// A form built from FieldDefs over a plain object of values: the record form of plugin collections (Database page) and
// the entries of `list` fields. Kinds: text, textarea, number, boolean, select (with `multiple`), color, character /
// sprite (from the sprites handed in), record (with `multiple`) and list. Event-only kinds (switch, target, ...) belong
// to the event editor's ParamForm.

import React from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { FieldDef } from '../../../shared/engine/types'
import { ColorField, Select } from '@/components/editor/ui/fields'
import { CheckRow, DraftNumber, DraftText, DraftTextarea, FieldRow, IconButton, SmallButton } from '@/components/editor/events/primitives'
import { RecordListPicker, RecordPicker } from './RecordPicker'

export interface SchemaFieldsProps {
  fields: readonly FieldDef[]
  values: Record<string, unknown>
  /** Shown for a value that is not set. */
  defaults?: Record<string, unknown>
  onPatch: (patch: Record<string, unknown>) => void
  /** Choices of `character` / `sprite` fields. */
  sprites?: readonly { id: string; name: string }[]
  /** Prefix of the control ids (several forms on one page). */
  idPrefix?: string
}

const asString = (v: unknown): string => (typeof v === 'string' ? v : '')
const asNumber = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** Kinds whose control takes the whole width under the label. */
const WIDE: ReadonlySet<FieldDef['kind']> = new Set(['textarea', 'list', 'color', 'record', 'character', 'sprite'])

export function SchemaFields({ fields, values, defaults = {}, onPatch, sprites = [], idPrefix = 'field' }: SchemaFieldsProps) {
  return (
    <div data-testid="schema-fields">
      {fields.map((field) => {
        const raw = values[field.key] ?? defaults[field.key]
        const set = (value: unknown) => onPatch({ [field.key]: value })
        if (field.kind === 'boolean') {
          return (
            <div key={field.key} data-field={field.label} className="py-1">
              <CheckRow checked={raw === true} onChange={set} label={field.label} help={field.help} />
            </div>
          )
        }
        const wide = WIDE.has(field.kind) || !!field.multiple
        return (
          <FieldRow key={field.key} label={field.label} help={field.help} required={field.required} unit={field.unit} inline={!wide && field.kind === 'number'}>
            {(id) => <Control field={field} raw={raw} set={set} id={id} sprites={sprites} idPrefix={`${idPrefix}-${field.key}`} />}
          </FieldRow>
        )
      })}
    </div>
  )
}

function Control({ field, raw, set, id, sprites, idPrefix }: { field: FieldDef; raw: unknown; set: (v: unknown) => void; id: string; sprites: readonly { id: string; name: string }[]; idPrefix: string }) {
  switch (field.kind) {
    case 'number':
      return <DraftNumber id={id} value={asNumber(raw)} min={field.min} max={field.max} step={field.step} onCommit={set} />
    case 'textarea':
      return <DraftTextarea id={id} value={asString(raw)} placeholder={field.placeholder} onCommit={set} />
    case 'select': {
      const options = field.options ?? []
      if (field.multiple) {
        const chosen = asList(raw)
        return (
          <div className="flex flex-wrap gap-x-3">
            {options.map((o) => (
              <CheckRow key={o.value} checked={chosen.includes(o.value)} label={o.label} onChange={(on) => set(on ? [...chosen, o.value] : chosen.filter((x) => x !== o.value))} />
            ))}
          </div>
        )
      }
      const value = asString(raw)
      return <Select id={id} value={value} options={[...(options.some((o) => o.value === value) ? [] : [{ value, label: value === '' ? '(none)' : `${value} (invalid)` }]), ...options]} onChange={set} />
    }
    case 'color': {
      const value = asString(raw)
      return (
        <div className="flex items-center gap-1.5">
          <ColorField aria-label={`${field.label} picker`} value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'} onChange={set} className="w-28 shrink-0" />
          <DraftText aria-label={`${field.label} hex`} value={value} placeholder="#rrggbb" onCommit={set} />
        </div>
      )
    }
    case 'character':
    case 'sprite': {
      const value = asString(raw)
      const options = [{ value: '', label: '(none)' }, ...(value && !sprites.some((s) => s.id === value) ? [{ value, label: `Missing: ${value}` }] : []), ...sprites.map((s) => ({ value: s.id, label: s.name }))]
      return <Select id={id} aria-label={field.label} value={value} options={options} onChange={set} />
    }
    case 'record':
      if (!field.collection) return null
      return field.multiple ? <RecordListPicker collection={field.collection} value={asList(raw)} onChange={set} label={field.label} /> : <RecordPicker id={id} collection={field.collection} value={asString(raw)} onChange={set} optional={!field.required} />
    case 'list':
      return <ListEditor field={field} value={Array.isArray(raw) ? raw : []} onChange={set} sprites={sprites} idPrefix={idPrefix} />
    default:
      return <DraftText id={id} value={asString(raw)} placeholder={field.placeholder} onCommit={set} />
  }
}

/** The entries of a `list` field: each one a small form of `field.fields`; add, remove, move. */
export function ListEditor({ field, value, onChange, sprites = [], idPrefix }: { field: FieldDef; value: unknown[]; onChange: (next: Record<string, unknown>[]) => void; sprites?: readonly { id: string; name: string }[]; idPrefix: string }) {
  const entries = value.map((v) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}))
  const fields = field.fields ?? []
  const blank = () => Object.fromEntries(fields.map((f) => [f.key, f.kind === 'number' ? (f.min ?? 0) : f.kind === 'boolean' ? false : f.multiple ? [] : '']))
  const move = (i: number, d: -1 | 1) => {
    const next = [...entries]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    onChange(next)
  }
  return (
    <div className="space-y-1" data-testid={`list-${field.key}`}>
      {entries.length === 0 && <p className="text-[11px] text-muted-foreground">None yet.</p>}
      <ol className="space-y-1">
        {entries.map((entry, i) => (
          <li key={i} className="rounded border border-border/60 bg-background/40 p-1.5">
            <div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
              <span>{i + 1}</span>
              <span className="flex gap-0.5">
                <IconButton title="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-3 w-3" /></IconButton>
                <IconButton title="Move down" disabled={i === entries.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-3 w-3" /></IconButton>
                <IconButton title={`Remove ${field.label} ${i + 1}`} danger onClick={() => onChange(entries.filter((_, j) => j !== i))}><Trash2 className="h-3 w-3" /></IconButton>
              </span>
            </div>
            <SchemaFields fields={fields} values={entry} onPatch={(patch) => onChange(entries.map((e, j) => (j === i ? { ...e, ...patch } : e)))} sprites={sprites} idPrefix={`${idPrefix}-${i}`} />
          </li>
        ))}
      </ol>
      <SmallButton onClick={() => onChange([...entries, blank()])}>
        <Plus className="h-3 w-3" /> Add
      </SmallButton>
    </div>
  )
}
