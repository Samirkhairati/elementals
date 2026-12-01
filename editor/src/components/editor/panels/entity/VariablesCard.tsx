// The Variables card of the Properties panel, like Godot's exported vars: the variables a node declares (name, type,
// initial value). Its events read and write them with the Variable condition and Set Variable; a self switch is a bool
// here. A variable an event uses without declaring it starts at its type's default (off, 0, empty).

import { Plus, Trash2, Variable } from 'lucide-react'
import { Card, EdButton, IconButton, InfoTip, NumberField, TextField } from '../../ui/controls'
import { Select } from '../../ui/fields'
import { ListValueInput, PositionValueInput } from '../../events/VariablePickers'
import { VAR_TYPE_LABELS, cleanEnumOptions, coerceVarValue, defaultVarValue, normalizeVarDecls, typesOfScope, type VarDecl, type VarType, type VarValue } from '../../../../../../shared/engine/variables'

/** A name not used yet: `base`, else base2, base3... */
function freeName(base: string, taken: readonly string[]): string {
  if (!taken.includes(base)) return base
  for (let i = 2; ; i++) if (!taken.includes(`${base}${i}`)) return `${base}${i}`
}

function InitialInput({ decl, onChange, disabled, entities }: { decl: VarDecl; onChange: (v: VarValue) => void; disabled?: boolean; entities: readonly { id: string; name: string }[] }) {
  const label = `${decl.name} initial value`
  switch (decl.type) {
    case 'bool':
      return <Select aria-label={label} disabled={disabled} value={decl.initial === true ? 'on' : 'off'} options={[{ value: 'on', label: 'ON' }, { value: 'off', label: 'OFF' }]} onChange={(v) => onChange(v === 'on')} className="w-16 shrink-0" />
    case 'number':
      return <NumberField aria-label={label} disabled={disabled} value={typeof decl.initial === 'number' ? decl.initial : 0} onCommit={onChange} className="w-20 shrink-0" />
    case 'position':
      return <PositionValueInput label={label} disabled={disabled} value={decl.initial} onChange={onChange} />
    case 'list':
      return <ListValueInput label={label} disabled={disabled} value={decl.initial} onChange={onChange} />
    case 'enum': {
      const options = decl.options ?? []
      return (
        <Select
          aria-label={label}
          disabled={disabled || options.length === 0}
          value={typeof decl.initial === 'string' ? decl.initial : ''}
          options={options.length > 0 ? options.map((o) => ({ value: o, label: o })) : [{ value: '', label: '(no values yet)' }]}
          onChange={onChange}
          className="min-w-0 flex-1"
        />
      )
    }
    case 'node':
      return (
        <Select
          aria-label={label}
          disabled={disabled}
          value={typeof decl.initial === 'string' ? decl.initial : ''}
          options={[{ value: '', label: '(none)' }, ...entities.map((e) => ({ value: e.id, label: e.name }))]}
          onChange={onChange}
          className="min-w-0 flex-1"
        />
      )
    default:
      return <TextField aria-label={label} disabled={disabled} value={typeof decl.initial === 'string' ? decl.initial : ''} onCommit={onChange} className="min-w-0 flex-1" />
  }
}

/** A declaration turned into another type: its initial value made to fit (an enum starts with no values). */
function typed(d: VarDecl, type: VarType): Partial<VarDecl> {
  if (type === 'enum') return { type, options: d.options ?? [], initial: d.options?.[0] ?? '' }
  return { type, options: undefined, initial: coerceVarValue(type, d.initial) }
}

/** An enum given new values: cleaned, and its initial value kept when it is still one of them (else the first). */
function withEnumValues(d: VarDecl, values: readonly string[]): Partial<VarDecl> {
  const options = cleanEnumOptions(values)
  return { options, initial: normalizeVarDecls([{ ...d, options }])[0]?.initial ?? options[0] ?? '' }
}

export interface VariablesCardProps {
  vars: readonly VarDecl[] | undefined
  onChange: (vars: VarDecl[] | undefined) => void
  /** Whose variables: "node" (an entity) or "map". */
  scope: 'node' | 'map'
  /** Nodes of the map, for the initial value of a Node variable. */
  entities: readonly { id: string; name: string }[]
  disabled?: boolean
  /** Collapsible and remembered under this key (the Properties panel); always open without one (a dialog). */
  openKey?: string
}

export function VariablesCard({ vars, onChange, scope, entities, disabled, openKey }: VariablesCardProps) {
  const list = vars ?? []
  const names = list.map((d) => d.name)
  const write = (next: VarDecl[]) => onChange(next.length > 0 ? next : undefined)
  const patch = (i: number, p: Partial<VarDecl>) => write(list.map((d, j) => (j === i ? { ...d, ...p } : d)))
  const add = (decl: VarDecl) => write([...list, decl])
  return (
    <Card
      collapsible={!!openKey}
      defaultOpen={!openKey}
      openKey={openKey}
      title="Variables"
      icon={<Variable />}
      summary={list.length > 0 ? `${list.length} var${list.length === 1 ? '' : 's'}` : 'none'}
      data-testid="variables-card"
      actions={
        <InfoTip label="About variables">
          {scope === 'node'
            ? 'Variables of this node, like Godot\'s exported vars: its events read them with the Variable condition and change them with Set Variable (Node › Self), other nodes reach them by picking this node. A self switch is an on/off variable: add as many as you need and name them what they mean (opened, talked), or type a new name where an event picks one. Values are kept per map in the save.'
            : 'Variables of this map: every event on it reads and writes them (Variable › Map). They start at their initial value and are kept in the save.'}
        </InfoTip>
      }
    >
      {list.length === 0 ? (
        <p className="text-ed-label text-muted-foreground">No variables yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {list.map((d, i) => (
            <li key={`${i}-${d.name}`} className="flex flex-col gap-1" data-testid="variable-row">
              <div className="flex items-center gap-1">
                <TextField
                  aria-label={`Variable ${i + 1} name`}
                  disabled={disabled}
                  value={d.name}
                  onCommit={(name) => {
                    const n = name.trim()
                    if (n && n !== d.name && !names.includes(n)) patch(i, { name: n })
                  }}
                  className="w-24 shrink-0"
                />
                <Select
                  aria-label={`${d.name} type`}
                  disabled={disabled}
                  value={d.type}
                  options={typesOfScope(scope).map((t) => ({ value: t, label: VAR_TYPE_LABELS[t] }))}
                  onChange={(t) => patch(i, typed(d, t as VarType))}
                  className="w-24 shrink-0"
                />
                <InitialInput decl={d} disabled={disabled} entities={entities} onChange={(initial) => patch(i, { initial: d.type === 'enum' ? String(initial) : coerceVarValue(d.type, initial) })} />
                <IconButton aria-label={`Remove ${d.name}`} disabled={disabled} onClick={() => write(list.filter((_, j) => j !== i))}>
                  <Trash2 />
                </IconButton>
              </div>
              {d.type === 'enum' && (
                <div className="flex items-center gap-1 pl-[6.25rem]">
                  <TextField
                    aria-label={`${d.name} values`}
                    disabled={disabled}
                    placeholder="Its values: idle, walking, asleep"
                    value={(d.options ?? []).join(', ')}
                    onCommit={(text) => patch(i, withEnumValues(d, text.split(',')))}
                    className="min-w-0 flex-1"
                  />
                  <InfoTip label="About enum values">
                    The values this variable can hold, comma-separated, like a Godot enum (a game-wide one is a Stage in the database).
                    Set Variable picks one of them or moves to the next (after the last: the first); the Variable condition compares with one.
                  </InfoTip>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1 flex flex-wrap gap-1">
        <EdButton disabled={disabled} onClick={() => add({ name: freeName('value', names), type: 'number', initial: defaultVarValue('number') })}>
          <Plus /> Variable
        </EdButton>
        {scope === 'node' && (
          <EdButton disabled={disabled} onClick={() => add({ name: freeName('switch', names), type: 'bool', initial: false })} title="A new on/off variable of this node (a self switch); rename it to what it means">
            <Plus /> Self switch
          </EdButton>
        )}
      </div>
    </Card>
  )
}
