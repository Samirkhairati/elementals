// Conditions builder, used for state conditions and the `conditional` command's `conditions` field.
// Every row is one condition; all rows must hold (AND).

import { Select } from '../ui/fields'
import React, { useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { ComparisonOp, Condition, SelfSwitchKey } from '../../../../../shared/engine/types'
import { COMPARISON_OPS, SELF_SWITCH_KEYS } from '../../../../../shared/engine/constants'
import { validateConditions } from '../../../../../shared/engine/commands'
import { DraftNumber, DraftText, IconButton, Popover, SmallButton } from './primitives'
import { StagePicker, StageValuePicker, SwitchPicker, VariablePicker } from './pickers'
import { useEventEnv } from './eventEnv'
import { buildValidationContext } from './eventModel'
import { ParamFields } from './ParamForm'
import { INSTALLED_PLUGINS, findConditionDef } from '../../../../../shared/plugins'
import { findScriptConditionDef, scriptConditionList } from '../../../../../shared/script/registry'
import { cloneJson } from '../../../../../shared/engine/util'
import { defaultVarValue, opsOfType, selfSwitchRef, type VarCondition, type VarRef } from '../../../../../shared/engine/variables'
import { VarRefPicker, VarValueInput } from './VariablePickers'

export type ConditionKind = Condition['kind']

/** The engine's condition kinds; `conditionKinds` adds those of the plugins. */
export const CONDITION_KINDS: { kind: ConditionKind; label: string; description: string; plugin?: string }[] = [
  { kind: 'var', label: 'Variable', description: 'A variable of this node, another node, the map or the game, compared with a value' },
  { kind: 'hasItem', label: 'Has item', description: 'The player carries at least some of an item' },
]

/** Schema 10 kinds (migrated to Variable on load): still shown when a row has one, never offered. */
const OLD_KINDS: typeof CONDITION_KINDS = [
  { kind: 'switch', label: 'Switch (old)', description: '' },
  { kind: 'variable', label: 'Variable (old)', description: '' },
  { kind: 'stage', label: 'Stage (old)', description: '' },
  { kind: 'selfSwitch', label: 'Self switch (old)', description: '' },
]

/** The quick picks of the Add menu that are a ready-made Variable condition (the Self switch preset). */
const PRESETS: { id: string; label: string; description: string; make: () => Condition; after: ConditionKind }[] = [
  { id: 'selfSwitch', label: 'Self switch', description: 'One of this node\'s own on/off variables: pick one or type a new name', make: () => ({ kind: 'var', ref: selfSwitchRef(''), op: '==', value: true }), after: 'var' },
]

/** Every condition kind that can be added: the engine's, then those of the plugins that are on (all installed ones when `enabled` is not known). */
export function conditionKinds(enabled?: readonly string[]): typeof CONDITION_KINDS {
  const fromPlugins = INSTALLED_PLUGINS.filter((p) => !enabled || enabled.includes(p.id)).flatMap((p) =>
    (p.conditions ?? []).map((c) => ({ kind: c.kind as ConditionKind, label: c.label, description: c.description, plugin: p.id })),
  )
  // The conditions of the project's scripts (registered when the editor has read the scripts).
  const fromScripts = scriptConditionList().map((c) => ({ kind: c.kind as ConditionKind, label: c.label, description: c.description, plugin: 'script' }))
  return [...CONDITION_KINDS, ...fromPlugins, ...fromScripts]
}

/** The definition of a plugin's or a script's condition kind. */
const conditionDefOf = (kind: string) => findConditionDef(INSTALLED_PLUGINS, kind) ?? findScriptConditionDef(kind)

export function defaultCondition(kind: ConditionKind): Condition {
  const plugin = conditionDefOf(kind)
  if (plugin) return { ...cloneJson(plugin.defaultParams), kind: plugin.kind as `${string}.${string}` }
  switch (kind) {
    case 'var':
      return { kind: 'var', ref: { scope: 'game', type: 'bool', name: '' }, op: '==', value: true }
    case 'switch':
      return { kind: 'switch', id: '', value: true }
    case 'variable':
      return { kind: 'variable', id: '', op: '==', value: 0 }
    case 'stage':
      return { kind: 'stage', id: '', op: '>=', value: '' }
    case 'selfSwitch':
      return { kind: 'selfSwitch', key: 'A', value: true }
    case 'hasItem':
      return { kind: 'hasItem', item: '', qty: 1 }
    default:
      return defaultCondition('var')
  }
}

/** A Variable condition pointing at another variable: the op and value kept while they still fit its type. */
function withRef(c: VarCondition, ref: VarRef): VarCondition {
  const op = opsOfType(ref.type).includes(c.op) ? c.op : '=='
  return { ...c, ref, op, value: ref.type === c.ref.type && (ref.type !== 'stage' || ref.name === c.ref.name) ? c.value : ref.type === 'bool' ? true : defaultVarValue(ref.type) }
}

const OP_LABELS: Record<ComparisonOp, string> = {
  '==': '= equals',
  '!=': '≠ not equal',
  '>': '> greater than',
  '>=': '≥ at least',
  '<': '< less than',
  '<=': '≤ at most',
}

function OnOffSelect({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Select aria-label={label} value={value ? 'on' : 'off'} options={[{ value: 'on', label: 'ON' }, { value: 'off', label: 'OFF' }]} onChange={(v) => onChange(v === 'on')} className="w-16 shrink-0" />
  )
}

function ConditionRow({ condition, index, onChange, onRemove, problem, kinds }: { condition: Condition; index: number; onChange: (c: Condition) => void; onRemove: () => void; problem?: string; kinds: typeof CONDITION_KINDS }) {
  const n = index + 1
  const plugin = conditionDefOf(condition.kind)
  // A condition of a plugin that is off (or gone) stays selectable as it is.
  const old = OLD_KINDS.find((k) => k.kind === condition.kind)
  const options = kinds.some((k) => k.kind === condition.kind) ? kinds : old ? [...kinds, old] : [...kinds, { kind: condition.kind, label: plugin ? `${plugin.label} (plugin off)` : `${condition.kind} (not installed)`, description: '' }]
  // Rows stack (kind + remove on top, the controls below) because the editor lives in narrow columns.
  return (
    <li className="space-y-1 rounded border border-border/60 bg-background/40 p-1.5" data-condition-kind={condition.kind} title={problem}>
      <div className="flex items-center gap-1.5">
        <Select aria-label={`Condition ${n} type`} value={condition.kind} options={options.map((k) => ({ value: k.kind, label: k.label }))} onChange={(v) => { const kind = v as ConditionKind; if (kind !== condition.kind) onChange(defaultCondition(kind)) }} />
        <IconButton title={`Remove condition ${n}`} danger onClick={onRemove}>
          <Trash2 className="h-3 w-3" />
        </IconButton>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {condition.kind === 'var' && (
          <>
            <VarRefPicker label={`Condition ${n} variable`} value={condition.ref} onChange={(ref) => onChange(withRef(condition, ref))} />
            <Select aria-label={`Condition ${n} comparison`} value={condition.op} options={opsOfType(condition.ref.type).map((op) => ({ value: op, label: OP_LABELS[op] }))} onChange={(v) => onChange({ ...condition, op: v as ComparisonOp })} className="min-w-[7rem] flex-1" />
            <VarValueInput label={`Condition ${n} value`} varRef={condition.ref} value={condition.value} onChange={(value) => onChange({ ...condition, value })} />
          </>
        )}
        {condition.kind === 'switch' && (
          <>
            <div className="min-w-[8rem] flex-1">
              <SwitchPicker value={condition.id} onChange={(id) => onChange({ ...condition, id })} />
            </div>
            <span className="shrink-0 text-[11px] text-muted-foreground">is</span>
            <OnOffSelect label={`Condition ${n} value`} value={condition.value} onChange={(value) => onChange({ ...condition, value })} />
          </>
        )}
        {condition.kind === 'variable' && (
          <>
            <div className="w-full">
              <VariablePicker value={condition.id} onChange={(id) => onChange({ ...condition, id })} />
            </div>
            <Select aria-label={`Condition ${n} comparison`} value={condition.op} options={COMPARISON_OPS.map((op) => ({ value: op, label: OP_LABELS[op] }))} onChange={(v) => onChange({ ...condition, op: v as ComparisonOp })} className="min-w-[7rem] flex-1" />
            <DraftNumber aria-label={`Condition ${n} number`} value={condition.value} onCommit={(value) => onChange({ ...condition, value })} className="w-20 shrink-0" />
          </>
        )}
        {condition.kind === 'stage' && (
          <>
            <div className="w-full">
              <StagePicker value={condition.id} onChange={(id) => onChange({ ...condition, id, value: id === condition.id ? condition.value : '' })} />
            </div>
            <Select aria-label={`Condition ${n} comparison`} value={condition.op} options={COMPARISON_OPS.map((op) => ({ value: op, label: OP_LABELS[op] }))} onChange={(v) => onChange({ ...condition, op: v as ComparisonOp })} className="min-w-[7rem] flex-1" />
            <div className="min-w-[8rem] flex-1">
              <StageValuePicker stageId={condition.id} value={condition.value} onChange={(value) => onChange({ ...condition, value })} />
            </div>
          </>
        )}
        {condition.kind === 'selfSwitch' && (
          <>
            <Select aria-label={`Condition ${n} self switch`} value={condition.key} options={(SELF_SWITCH_KEYS.includes(condition.key) ? SELF_SWITCH_KEYS : [...SELF_SWITCH_KEYS, condition.key]).map((k) => ({ value: k }))} onChange={(v) => onChange({ ...condition, key: v as SelfSwitchKey })} className="w-20 shrink-0" />
            <span className="shrink-0 text-[11px] text-muted-foreground">is</span>
            <OnOffSelect label={`Condition ${n} value`} value={condition.value} onChange={(value) => onChange({ ...condition, value })} />
          </>
        )}
        {condition.kind === 'hasItem' && (
          <>
            <div className="w-full">
              <DraftText aria-label={`Condition ${n} item`} value={condition.item} placeholder="item id, e.g. potion" onCommit={(item) => onChange({ ...condition, item })} />
            </div>
            <span className="shrink-0 text-[11px] text-muted-foreground">at least</span>
            <DraftNumber aria-label={`Condition ${n} quantity`} min={1} value={condition.qty} onCommit={(qty) => onChange({ ...condition, qty: Math.max(1, Math.round(qty)) })} className="w-16 shrink-0" />
          </>
        )}
      </div>
      {plugin && plugin.params.length > 0 && (
        <ParamFields fields={plugin.params} params={condition as unknown as Record<string, unknown>} defaults={plugin.defaultParams} onPatch={(patch) => onChange({ ...condition, ...patch } as Condition)} />
      )}
      {problem && <p className="text-[10px] text-amber-400">{problem}</p>}
    </li>
  )
}

interface ConditionsEditorProps {
  conditions: Condition[]
  onChange: (next: Condition[]) => void
  /** Text under the list when it is empty. */
  emptyHint?: string
  /** Show the "all must hold" explanation. */
  showAndHint?: boolean
}

export function ConditionsEditor({ conditions, onChange, emptyHint = 'No conditions.', showAndHint = true }: ConditionsEditorProps) {
  const env = useEventEnv()
  const list = Array.isArray(conditions) ? conditions : []
  const [menuOpen, setMenuOpen] = useState(false)
  const addRef = useRef<HTMLButtonElement>(null)
  const issues = validateConditions(list, buildValidationContext(env))
  const kinds = conditionKinds(env.plugins?.enabled)

  return (
    <div className="space-y-1.5" data-testid="conditions-editor">
      {list.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">{emptyHint}</p>
      ) : (
        <ul className="space-y-1">
          {list.map((c, i) => (
            <ConditionRow
              key={i}
              condition={c}
              index={i}
              problem={issues.find((x) => x.index === i)?.message}
              onChange={(next) => onChange(list.map((x, j) => (j === i ? next : x)))}
              onRemove={() => onChange(list.filter((_, j) => j !== i))}
              kinds={kinds}
            />
          ))}
        </ul>
      )}
      {showAndHint && list.length > 1 && <p className="text-[10px] text-muted-foreground">All conditions must be true at the same time (AND).</p>}
      <SmallButton ref={addRef} onClick={() => setMenuOpen((o) => !o)} aria-haspopup="menu" aria-expanded={menuOpen}>
        <Plus className="h-3 w-3" /> Add condition
      </SmallButton>
      <Popover open={menuOpen} onClose={() => setMenuOpen(false)} anchorRef={addRef} width={260} label="Add a condition">
        <div role="menu" className="py-1">
          {kinds.flatMap((k) => [
            { id: k.kind, label: k.label, description: k.description, make: () => defaultCondition(k.kind) },
            ...PRESETS.filter((p) => p.after === k.kind),
          ]).map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={() => {
                onChange([...list, item.make()])
                setMenuOpen(false)
              }}
              className="block w-full px-3 py-1 text-left hover:bg-accent"
            >
              <span className="block text-xs">{item.label}</span>
              <span className="block text-[10px] text-muted-foreground">{item.description}</span>
            </button>
          ))}
        </div>
      </Popover>
    </div>
  )
}
