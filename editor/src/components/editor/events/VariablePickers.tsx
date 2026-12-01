// Pickers for typed variables (shared/engine/variables.ts): which variable (scope, node, type, name) and a value of
// its type. Used by the Variable condition and by Set Variable.

import { useMemo } from 'react'
import { Plus } from 'lucide-react'
import { Select } from '../ui/fields'
import { DraftNumber, DraftText } from './primitives'
import { PickerField, StagePicker, StageValuePicker, SwitchPicker, VariablePicker, type PickerItem } from './pickers'
import { entityLabel, useEventEnv } from './eventEnv'
import {
  VAR_SCOPES,
  VAR_SCOPE_LABELS,
  VAR_TYPE_LABELS,
  defaultVarValue,
  isVarPosition,
  parseVarList,
  typesOfScope,
  varValueText,
  type VarDecl,
  type VarItem,
  type VarPosition,
  type VarRef,
  type VarScope,
  type VarType,
  type VarValue,
} from '../../../../../shared/engine/variables'

const SELF = '__self__'

/** The declared variables a reference can choose from: the node's (self or another) or the map's. */
function declaredFor(ref: VarRef, env: ReturnType<typeof useEventEnv>): VarDecl[] {
  if (ref.scope === 'map') return env.mapVars ?? []
  if (ref.scope === 'node') return env.nodeVars?.[ref.node || env.entityId] ?? []
  return []
}

/** The name of a node or map variable: the declared ones of the type, or a new name (declared on the node when it is a node's). */
function LocalNamePicker({ value, onChange, id }: { value: VarRef; onChange: (name: string) => void; id?: string }) {
  const env = useEventEnv()
  const declared = declaredFor(value, env)
  const items = useMemo<PickerItem[]>(() => {
    return declared.filter((d) => d.type === value.type).map((d) => ({ id: d.name, label: d.name, sub: `starts ${String(d.initial)}`, group: 'declared' }))
  }, [declared, value.type])
  // A new name of a node's variable is declared on that node (on demand), so its Variables card lists it.
  const pickName = (name: string) => {
    onChange(name)
    const nodeId = value.node || env.entityId
    if (value.scope === 'node' && nodeId && !declared.some((d) => d.name === name)) env.declareNodeVar?.(nodeId, { name, type: value.type, initial: defaultVarValue(value.type) })
  }
  return (
    <PickerField
      id={id}
      label="Choose a variable"
      items={items}
      groups={[{ id: 'declared', label: 'Declared' }]}
      value={value.name}
      onSelect={onChange}
      placeholder="Name…"
      emptyText={value.scope === 'node' && value.type === 'bool' ? 'No self switches yet. Type a name to make one.' : 'None declared yet. Type a name below.'}
      display={value.name || undefined}
      footer={({ query, close }) =>
        query.trim() && !items.some((i) => i.id === query.trim()) ? (
          <button
            type="button"
            onClick={() => {
              pickName(query.trim())
              close()
            }}
            className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs text-primary hover:bg-accent"
          >
            <Plus className="h-3 w-3" aria-hidden />
            {value.scope === 'node' ? `New “${query.trim()}”` : `Use “${query.trim()}”`}
          </button>
        ) : null
      }
    />
  )
}

/** Picks a variable: scope (Node / Map / Game), the node (self or another one on the map), the type and the name. */
export function VarRefPicker({ value, onChange, label = 'Variable' }: { value: VarRef | null | undefined; onChange: (ref: VarRef) => void; label?: string }) {
  const env = useEventEnv()
  const ref: VarRef = value ?? { scope: 'node', type: 'bool', name: '' }
  const types = typesOfScope(ref.scope)
  const setScope = (scope: VarScope) => {
    const type = typesOfScope(scope).includes(ref.type) ? ref.type : 'bool'
    onChange({ scope, type, name: scope === ref.scope ? ref.name : '' })
  }
  const others = env.entities.filter((e) => e.id !== env.entityId)
  return (
    <div className="flex w-full flex-wrap items-center gap-1" data-testid="var-ref-picker">
      <Select aria-label={`${label} scope`} value={ref.scope} options={VAR_SCOPES.map((s) => ({ value: s, label: VAR_SCOPE_LABELS[s] }))} onChange={(v) => setScope(v as VarScope)} className="w-[4.5rem] shrink-0" />
      {ref.scope === 'node' && (
        <Select
          aria-label={`${label} node`}
          value={ref.node ?? SELF}
          options={[{ value: SELF, label: 'Self' }, ...(ref.node && !others.some((e) => e.id === ref.node) ? [{ value: ref.node, label: `${ref.node} (missing)` }] : []), ...others.map((e) => ({ value: e.id, label: entityLabel(e, env.entities) }))]}
          onChange={(v) => onChange({ scope: 'node', type: ref.type, name: ref.name, ...(v === SELF ? {} : { node: v }) })}
          className="min-w-[4.5rem] flex-1"
        />
      )}
      <Select
        aria-label={`${label} type`}
        value={ref.type}
        options={types.map((t) => ({ value: t, label: VAR_TYPE_LABELS[t] }))}
        onChange={(v) => onChange({ ...ref, type: v as VarType, ...(ref.scope === 'game' ? { name: '' } : {}) })}
        className="w-[6.5rem] shrink-0"
      />
      <div className="min-w-[7rem] flex-1">
        {ref.scope === 'game' && ref.type === 'bool' && <SwitchPicker value={ref.name} onChange={(name) => onChange({ ...ref, name })} />}
        {ref.scope === 'game' && ref.type === 'number' && <VariablePicker value={ref.name} onChange={(name) => onChange({ ...ref, name })} />}
        {ref.scope === 'game' && ref.type === 'stage' && <StagePicker value={ref.name} onChange={(name) => onChange({ ...ref, name })} />}
        {ref.scope === 'game' && ref.type === 'text' && <DraftText aria-label={`${label} name`} value={ref.name} placeholder="text name" onCommit={(name) => onChange({ ...ref, name: name.trim() })} />}
        {ref.scope !== 'game' && <LocalNamePicker value={ref} onChange={(name) => onChange({ ...ref, name })} />}
      </div>
    </div>
  )
}

/** A value of the type of `ref`: on/off, a number, a text, a stage or enum value or a node. */
export function VarValueInput({ varRef, value, onChange, label = 'Value' }: { varRef: VarRef | null | undefined; value: unknown; onChange: (v: VarValue) => void; label?: string }) {
  const env = useEventEnv()
  const type = varRef?.type ?? 'bool'
  const v = value ?? defaultVarValue(type)
  switch (type) {
    case 'bool':
      return <Select aria-label={label} value={v === true ? 'on' : 'off'} options={[{ value: 'on', label: 'ON' }, { value: 'off', label: 'OFF' }]} onChange={(x) => onChange(x === 'on')} className="w-16 shrink-0" />
    case 'number':
      return <DraftNumber aria-label={label} value={typeof v === 'number' ? v : 0} onCommit={onChange} className="w-20 shrink-0" />
    case 'stage':
      return (
        <div className="min-w-[8rem] flex-1">
          <StageValuePicker stageId={varRef?.name ?? ''} value={typeof v === 'string' ? v : ''} onChange={onChange} />
        </div>
      )
    case 'position':
      return <PositionValueInput label={label} value={v} onChange={onChange} />
    case 'list':
      return <ListValueInput label={label} value={v} onChange={onChange} />
    case 'enum': {
      // one of the values its declaration lists (one nothing declares yet takes any text)
      const options = varRef ? declaredFor(varRef, env).find((d) => d.name === varRef.name && d.type === 'enum')?.options : undefined
      const current = typeof v === 'string' ? v : ''
      if (!options || options.length === 0)
        return (
          <div className="min-w-[7rem] flex-1">
            <DraftText aria-label={label} value={current} placeholder="a value (declare its values on the node)" onCommit={onChange} />
          </div>
        )
      return (
        <Select
          aria-label={label}
          value={current}
          options={[...(options.includes(current) ? [] : [{ value: current, label: current === '' ? '(pick one)' : `${current} (not a value)` }]), ...options.map((o) => ({ value: o, label: o }))]}
          onChange={onChange}
          className="min-w-[7rem] flex-1"
        />
      )
    }
    case 'node':
      return (
        <Select
          aria-label={label}
          value={typeof v === 'string' ? v : ''}
          options={[{ value: '', label: '(none)' }, ...env.entities.map((e) => ({ value: e.id, label: entityLabel(e, env.entities) }))]}
          onChange={onChange}
          className="min-w-[7rem] flex-1"
        />
      )
    default:
      return (
        <div className="min-w-[7rem] flex-1">
          <DraftText aria-label={label} value={typeof v === 'string' ? v : ''} onCommit={onChange} />
        </div>
      )
  }
}

/** A position in tiles: column and row (fractions allowed). */
export function PositionValueInput({ value, onChange, label, disabled }: { value: unknown; onChange: (v: VarPosition) => void; label: string; disabled?: boolean }) {
  const p = isVarPosition(value) ? value : { x: 0, y: 0 }
  return (
    <span className="flex shrink-0 items-center gap-1">
      <DraftNumber aria-label={`${label} column`} disabled={disabled} value={p.x} onCommit={(x) => onChange({ x, y: p.y })} className="w-14" />
      <DraftNumber aria-label={`${label} row`} disabled={disabled} value={p.y} onCommit={(y) => onChange({ x: p.x, y })} className="w-14" />
    </span>
  )
}

/** A list typed as `1, 2, (3, 4), ruby` (numbers, true / false, positions, text). */
export function ListValueInput({ value, onChange, label, disabled }: { value: unknown; onChange: (v: VarItem[]) => void; label: string; disabled?: boolean }) {
  return (
    <div className="min-w-[7rem] flex-1">
      <DraftText aria-label={label} disabled={disabled} placeholder="e.g. 1, 2, (3, 4), ruby" value={Array.isArray(value) ? varValueText(value) : ''} onCommit={(t) => onChange(parseVarList(t))} />
    </div>
  )
}
