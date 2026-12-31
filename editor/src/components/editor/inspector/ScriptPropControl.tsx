// The field of one exported property of a script (the Script card) or setting of a script pack (the Scripts page): a number, a
// switch, a choice, a colour, a facing, a group, a sound, a node of the map or a tile, else text.

import { useMemo } from 'react'
import { isRecord } from '../../../../../shared/engine/util'
import { cleanPropValue, type PropMeta } from '../../../../../shared/script'
import { NumberField, Toggle, TextField } from '../ui/controls'
import { ColorField, Select } from '../ui/fields'
import { SoundPicker } from '../audio/SoundPicker'
import { useEventEnv } from '../events/eventEnv'
import { FacingPicker, GroupPicker, PickerField, type PickerItem } from '../events/pickers'

export const prettyName = (name: string): string => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase())

/** The value a property has on this node: what it stored, made to fit the property (a wrong kind is its default). */
export function propValue(def: PropMeta, stored: Record<string, unknown>): unknown {
  return Object.hasOwn(stored, def.name) ? cleanPropValue(def as never, stored[def.name]) : def.default
}

function NodePropPicker({ value, onChange, id }: { value: string; onChange: (id: string) => void; id?: string }) {
  const env = useEventEnv()
  const items = useMemo<PickerItem[]>(() => env.entities.filter((e) => e.id !== env.entityId).map((e) => ({ id: e.id, label: e.name || e.id, sub: 'on this map' })), [env.entities, env.entityId])
  const found = env.entities.find((e) => e.id === value)
  return (
    <PickerField
      id={id}
      label="Choose a node"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose a node…"
      clearLabel="None"
      onClear={() => onChange('')}
      display={value ? (found ? found.name || found.id : `Missing: ${value}`) : undefined}
      invalid={!!value && !found}
    />
  )
}

export function PropControl({ def, value, onChange, id }: { def: PropMeta; value: unknown; onChange: (v: unknown) => void; id: string }) {
  switch (def.kind) {
    case 'number':
      return <NumberField id={id} aria-label={def.label ?? prettyName(def.name)} value={typeof value === 'number' ? value : 0} min={def.min} max={def.max} step={def.step ?? 1} onCommit={onChange} />
    case 'bool':
      return <Toggle id={id} aria-label={def.label ?? prettyName(def.name)} checked={value === true} onChange={onChange} />
    case 'select':
      return <Select id={id} value={String(value)} options={(def.options ?? []).map((o) => ({ value: o, label: o }))} onChange={onChange} />
    case 'color':
      return <ColorField aria-label={def.label ?? prettyName(def.name)} value={typeof value === 'string' ? value : '#ffffff'} onChange={onChange} className="w-28" />
    case 'facing':
      return <FacingPicker id={id} value={String(value)} onChange={onChange} />
    case 'group':
      return <GroupPicker id={id} value={typeof value === 'string' ? value : ''} onChange={onChange} />
    case 'sound':
      return <SoundPicker id={id} value={typeof value === 'string' ? value : ''} onChange={onChange} label={def.label ?? prettyName(def.name)} clearLabel="None" />
    case 'node':
      return <NodePropPicker id={id} value={typeof value === 'string' ? value : ''} onChange={onChange} />
    case 'tile': {
      const tile = isRecord(value) ? value : {}
      const col = typeof tile.col === 'number' ? tile.col : 0
      const row = typeof tile.row === 'number' ? tile.row : 0
      return (
        <div className="flex items-center gap-1">
          <NumberField size="sm" aria-label={`${def.label ?? prettyName(def.name)} column`} value={col} step={1} onCommit={(n) => onChange({ col: n, row })} />
          <NumberField size="sm" aria-label={`${def.label ?? prettyName(def.name)} row`} value={row} step={1} onCommit={(n) => onChange({ col, row: n })} />
        </div>
      )
    }
    default:
      return <TextField id={id} aria-label={def.label ?? prettyName(def.name)} value={typeof value === 'string' ? value : ''} onCommit={onChange} />
  }
}
