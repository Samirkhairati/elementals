// The parameter form of one command, generated from the catalog's FieldDefs. Every FieldKind has a real
// control here (no raw-JSON fallbacks).

import { ColorField, Select } from '../ui/fields'
import React, { useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import type { ChoiceOption, Command, CommandTarget, Condition, FieldDef, RouteStep } from '../../../../../shared/engine/types'
import { getCommandDef, isFieldVisible } from '../../../../../shared/engine/commands'
import { canBindField } from '../../../../../shared/engine/paramSources'
import { anchorToTile, tileToAnchor } from '../../../../../shared/engine/constants'
import { cleanSignalName } from '../../../../../shared/engine/signals'
import { isRecord } from '../../../../../shared/engine/util'
import { defaultVarValue, normalizeVarRef, parseVarItem, setOpsOfType, varValueText, type SetVarOp, type VarRef } from '../../../../../shared/engine/variables'
import { fieldOfParam } from '../../../../../shared/engine/common'
import { eventSides } from '../../../../../shared/engine/eventNodes'
import { ListValueInput, VarRefPicker, VarValueInput } from './VariablePickers'
import { ConditionsEditor } from './ConditionsEditor'
import { ChoicesEditor, RouteEditor } from './RouteChoicesEditors'
import { WarpTilePicker } from './WarpTilePicker'
import { AreaPicker, ClipPicker, CommonEventPicker, FacingPicker, GroupPicker, ScenePicker,
  TerrainPicker, characterOfTarget, MapPicker, SpritePicker, SignalPicker, SignalSenderPicker, StagePicker, StageValuePicker, SwitchPicker, TargetPicker, VariablePicker } from './pickers'
import { CheckRow, DraftNumber, DraftText, DraftTextarea, FieldRow, IconButton, SmallButton, inputClass } from './primitives'
import { SoundPicker } from '../audio/SoundPicker'
import { useEventEnv } from './eventEnv'
import { ScriptMethodPicker, useCalledMethod } from './ScriptMethodPicker'
import { SourceControl, SourceMenu, sourceModeOf } from './ParamSource'
import { DialogueField } from './DialogueField'
import { SpeakerInput } from '../text/SpeakerInput'
import { TranslationField } from '../text/TranslationField'
import { findSpeaker } from '../../../../../shared/text/dialogues'
import { speakerKey } from '../../../../../shared/text/languages'
import { inlineEntry } from '@/lib/textPlaces'
import { useTexts } from '@/lib/textProject'
import { useTextLanguage } from '@/lib/textLanguage'
import { useLookLibrary } from '@/lib/look/lookLibrary'
import { useGameInputMap } from '@/lib/gameView'
import { actionLabel, defaultInputMap, keyLabel } from '../../../../../shared/inputMap'
import { RecordListPicker, RecordPicker } from '@/plugins/RecordPicker'
import { ListEditor } from '@/plugins/SchemaFields'
import { CLOCK_PROFILE } from '../../../../../shared/timeProfiles'

/** The time profiles of the project (value = id), or the clock again; a profile that no longer exists stays visible. */
export function LookProfilePicker({ id, value, onChange }: { id?: string; value: string; onChange: (id: string) => void }) {
  const { file } = useLookLibrary()
  const options = [...file.profiles.map((p) => ({ value: p.id, label: p.name })), { value: CLOCK_PROFILE, label: 'By the clock again' }]
  if (!options.some((o) => o.value === value)) options.unshift({ value, label: value === '' ? '(none)' : `(missing) ${value}` })
  return <Select id={id} value={value} options={options} onChange={onChange} />
}

/** An action of the Input Map (Game Settings › Controls), with its keys; one the map does not have stays shown as missing. */
export function InputActionPicker({ id, value, onChange }: { id?: string; value: string; onChange: (name: string) => void }) {
  const map = useGameInputMap() ?? defaultInputMap()
  const options = map.map((a) => ({ value: a.name, label: `${actionLabel(a.name)}${a.keys.length ? ` (${a.keys.map(keyLabel).join(' / ')})` : ' (no keys)'}` }))
  if (!options.some((o) => o.value === value)) options.unshift({ value, label: `(missing) ${value}` })
  return <Select id={id} value={value} options={options} onChange={onChange} />
}

const MUSIC_FIRST = ['music']

export type ParamPatch = (patch: Record<string, unknown>, pruneBranches?: string[]) => void

const asString = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const asNumber = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

function StringListEditor({ items, onChange, placeholder, label }: { items: string[]; onChange: (next: string[]) => void; placeholder?: string; label: string }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const v = draft.trim()
    if (!v || items.includes(v)) return
    onChange([...items, v])
    setDraft('')
  }
  return (
    <div className="space-y-1" data-testid="string-list-editor">
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {items.map((it) => (
            <li key={it} className="inline-flex items-center gap-1 rounded border border-border bg-background/60 py-0.5 pl-2 pr-0.5 text-[11px]">
              {it}
              <button type="button" aria-label={`Remove ${it}`} title={`Remove ${it}`} onClick={() => onChange(items.filter((x) => x !== it))} className="rounded p-0.5 text-muted-foreground hover:bg-red-500/15 hover:text-red-400">
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-1">
        <input
          value={draft}
          aria-label={label}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          className={inputClass}
        />
        <button type="button" aria-label="Add" title="Add" onClick={add} disabled={!draft.trim()} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-border hover:bg-accent disabled:opacity-50">
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

const PLACEHOLDERS: Partial<Record<FieldDef['kind'], string>> = {
  item: 'e.g. potion (item id)',
}

interface FieldControlProps {
  field: FieldDef
  /** Every field of the form (a stage field clears the values that belong to it). */
  fields: readonly FieldDef[]
  defaults: Record<string, unknown>
  /** The command the form belongs to (the warp shows its map preview); undefined for a plugin condition. */
  commandType?: string
  params: Record<string, unknown>
  onPatch: ParamPatch
  id: string
}

/** The values of a stage a `branchStage` command has a path for (`cases`): add one, add all, remove. */
function StageCasesEditor({ stageId, cases, onChange }: { stageId: string; cases: string[]; onChange: (next: string[]) => void }) {
  const env = useEventEnv()
  const stage = env.stages.find((st) => st.id === stageId)
  const nameOf = (valueId: string) => stage?.values.find((v) => v.id === valueId)?.name ?? `Missing: ${valueId}`
  const missing = stage ? stage.values.filter((v) => !cases.includes(v.id)) : []
  return (
    <div className="space-y-1" data-testid="stage-cases">
      {cases.length === 0 && <p className="text-[11px] text-muted-foreground">{stage ? 'No values yet: everything takes Default.' : 'Choose a stage first.'}</p>}
      <ul className="space-y-1">
        {cases.map((c) => (
          <li key={c} className="flex items-center justify-between gap-1 rounded border border-border/60 bg-background/40 px-1.5 py-0.5 text-xs">
            <span className={stage?.values.some((v) => v.id === c) ? '' : 'text-amber-400'}>{nameOf(c)}</span>
            <IconButton title={`Remove ${nameOf(c)}`} danger onClick={() => onChange(cases.filter((x) => x !== c))}>
              <Trash2 className="h-3 w-3" />
            </IconButton>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <StageValuePicker stageId={stageId} value="" onChange={(v) => v && !cases.includes(v) && onChange([...cases, v])} />
        </div>
        <SmallButton disabled={missing.length === 0} onClick={() => onChange([...cases, ...missing.map((v) => v.id)])}>
          Add all
        </SmallButton>
      </div>
    </div>
  )
}

function FieldControl({ field, fields, defaults, commandType, params, onPatch, id }: FieldControlProps) {
  const env = useEventEnv()
  const { speakers, translations } = useTexts()
  const language = useTextLanguage()
  const raw = params[field.key] ?? defaults[field.key]
  const set = (value: unknown) => onPatch({ [field.key]: value })

  // Call Script: the methods of the script that will be called.
  if (commandType === 'callScript' && field.key === 'method') return <ScriptMethodPicker id={id} value={asString(raw)} onChange={set} params={params} />

  if (field.kind === 'record' && field.collection) {
    if (field.multiple) return <RecordListPicker collection={field.collection} value={Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []} onChange={set} label={field.label} />
    return <RecordPicker id={id} collection={field.collection} value={asString(raw)} onChange={set} optional={!field.required} />
  }

  if (field.kind === 'stageValue' && field.multiple) {
    const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
    return <StageCasesEditor stageId={asString(params[field.stageKey ?? 'id'])} cases={list} onChange={set} />
  }

  if (field.multiple) {
    const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
    return <StringListEditor items={list} onChange={set} placeholder={PLACEHOLDERS[field.kind] ?? field.placeholder} label={`${field.label}: add`} />
  }

  // Another language is picked: the text's translation is written here, in the Translations table's row.
  if (language && field.translate) {
    const texts = field.kind === 'choices' ? (Array.isArray(raw) ? (raw as ChoiceOption[]) : []).map((o) => o.label) : [raw]
    return (
      <div className="space-y-1.5" data-testid={`translate-${field.key}`}>
        {texts.map((text, i) => {
          const known = field.kind === 'speaker' ? findSpeaker(speakers, asString(text)) : undefined
          const entry = known ? { key: speakerKey(known.id), source: known.name } : inlineEntry(field, params, text)
          const label = texts.length > 1 ? `${field.label} ${i + 1}, translated` : `${field.label}, translated`
          return (
            <div key={i} className="space-y-1">
              <p className="whitespace-pre-wrap break-words px-2 text-xs text-muted-foreground">{known?.name ?? (asString(text) || '(empty)')}</p>
              {entry && <TranslationField language={language} textKey={entry.key} source={entry.source} value={translations[language]?.[entry.key]} label={label} />}
            </div>
          )
        })}
      </div>
    )
  }

  switch (field.kind) {
    case 'number':
      return <DraftNumber id={id} value={asNumber(raw)} min={field.min} max={field.max} step={field.step} onCommit={set} />
    case 'sound':
      return <SoundPicker id={id} value={asString(raw)} onChange={set} {...(field.required ? {} : { clearLabel: field.placeholder ?? 'None' })} {...(field.key === 'track' ? { first: MUSIC_FIRST } : {})} />
    case 'text':
    case 'item':
      return <DraftText id={id} value={asString(raw)} placeholder={field.placeholder ?? PLACEHOLDERS[field.kind]} onCommit={set} />
    case 'textarea':
      return <DraftTextarea id={id} value={asString(raw)} placeholder={field.placeholder} onCommit={set} />
    case 'boolean':
      return <CheckRow checked={raw !== false && raw !== undefined && raw !== null && raw !== 0} onChange={set} label="Enabled" />
    case 'varRef':
      return (
        <VarRefPicker
          label={field.label}
          value={normalizeVarRef(raw) ?? (isRecord(raw) ? (raw as unknown as VarRef) : null)}
          onChange={(ref) => {
            // The value and the operation of the old variable may not fit the new one's type.
            const patch: Record<string, unknown> = { [field.key]: ref }
            const before = normalizeVarRef(raw)
            for (const f of fields) if (f.kind === 'varValue' && (f.refKey ?? 'ref') === field.key && before?.type !== ref.type) patch[f.key] = defaultVarValue(ref.type)
            if (commandType === 'setVar' && field.key === 'ref' && !setOpsOfType(ref.type).includes(asString(params.op) as SetVarOp)) patch.op = 'set'
            onPatch(patch)
          }}
        />
      )
    case 'varValue':
      return <VarValueInput label={field.label} varRef={normalizeVarRef(params[field.refKey ?? 'ref'])} value={raw} onChange={set} />
    case 'anyValue':
      return <DraftText id={id} value={varValueText(raw)} placeholder={field.placeholder ?? 'A number, true / false, (column, row) or text'} onCommit={(t) => set(parseVarItem(t))} />
    case 'listValue':
      return <ListValueInput label={field.label} value={raw} onChange={set} />
    case 'select': {
      const value = asString(raw)
      // Set Variable offers only what the picked variable's type can do.
      const ref = commandType === 'setVar' ? normalizeVarRef(params.ref) : null
      const options = (field.options ?? []).filter((o) =>
        !ref ? true : field.key === 'op' ? setOpsOfType(ref.type).includes(o.value as SetVarOp) : field.key === 'operand' ? o.value !== 'random' || ref.type === 'number' : true,
      )
      return (
        <Select id={id} value={value} options={[...(options.some((o) => o.value === value) ? [] : [{ value, label: value === '' ? '(none)' : `${value} (invalid)` }]), ...options.map((o) => ({ value: o.value, label: o.label }))]} onChange={set} />
      )
    }
    case 'flags': {
      // Several of the options at once (a row of toggles), stored in the options' order; none = the field's "any".
      const chosen = field.key === 'sides' ? eventSides(params) : Array.isArray(raw) ? raw.map(String) : []
      const toggle = (v: string) => {
        const next = (field.options ?? []).map((o) => o.value).filter((o) => (o === v ? !chosen.includes(o) : chosen.includes(o)))
        // On Interact's old one `side` gives way to `sides`
        onPatch(field.key === 'sides' && 'side' in params ? { sides: next, side: undefined } : { [field.key]: next })
      }
      return (
        <div className="ed-seg" role="group" aria-label={field.label}>
          {(field.options ?? []).map((o) => (
            <button key={o.value} type="button" aria-pressed={chosen.includes(o.value)} data-active={chosen.includes(o.value) ? 'true' : undefined} onClick={() => toggle(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      )
    }
    case 'lookProfile':
      return <LookProfilePicker id={id} value={asString(raw)} onChange={set} />
    case 'inputAction':
      return <InputActionPicker id={id} value={asString(raw, 'action')} onChange={set} />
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
    case 'sprite':
      return <SpritePicker id={id} value={asString(raw)} onChange={set} clearLabel={field.required ? undefined : 'No sprite'} />
    case 'clip':
      return <ClipPicker id={id} value={asString(raw)} onChange={set} optional={!field.required} characterId={field.characterKey ? asString(params[field.characterKey]) || undefined : characterOfTarget((params.target ?? 'self') as CommandTarget, env)} />
    case 'facing':
      return <FacingPicker id={id} value={asString(raw)} onChange={set} />
    case 'map':
      return <MapPicker id={id} value={asString(raw)} onChange={set} />
    case 'dialogue':
      return <DialogueField id={id} value={asString(raw)} onChange={set} />
    case 'speaker':
      return <SpeakerInput id={id} value={asString(raw)} onChange={set} />
    case 'commonEvent':
      return <CommonEventPicker id={id} value={asString(raw)} onChange={set} />
    case 'scene':
      return <ScenePicker id={id} value={asString(raw)} onChange={set} />
    case 'signal':
      return <SignalPicker id={id} value={asString(raw)} onChange={(v) => set(cleanSignalName(v))} />
    case 'signalSender':
      return <SignalSenderPicker id={id} value={asString(raw)} onChange={set} />
    case 'area':
      return <AreaPicker id={id} value={asString(raw)} onChange={set} />
    case 'group':
      return <GroupPicker id={id} value={asString(raw)} onChange={set} />
    case 'terrain':
      return <TerrainPicker id={id} value={asString(raw)} onChange={set} />
    case 'switch':
      return <SwitchPicker id={id} value={asString(raw)} onChange={set} />
    case 'variable':
      return <VariablePicker id={id} value={asString(raw)} onChange={set} />
    case 'stage':
      return (
        <StagePicker
          id={id}
          value={asString(raw)}
          onChange={(next) => {
            // Values that belonged to the previous stage mean nothing for the new one.
            const patch: Record<string, unknown> = { [field.key]: next }
            if (next !== asString(raw)) for (const f of fields) if (f.stageKey === field.key) patch[f.key] = f.multiple ? [] : ''
            onPatch(patch)
          }}
        />
      )
    case 'stageValue':
      return <StageValuePicker id={id} stageId={asString(params[field.stageKey ?? 'id'])} value={asString(raw)} onChange={set} />
    case 'target':
      return <TargetPicker id={id} value={raw as CommandTarget | undefined} onChange={set} withComponent={field.withComponent} />
    case 'position': {
      const [kx, ky] = field.keys ?? ['x', 'y']
      const px = asNumber(params[kx] ?? defaults[kx])
      const py = asNumber(params[ky] ?? defaults[ky])
      // A position that can be a free pixel (the warp's player feet) has a switch for it: Snap to tiles on = a tile.
      const freeKey = field.freeKey
      const free = !!freeKey && params[freeKey] === true
      const snapSwitch = (snap: boolean) => {
        if (!freeKey || snap === !free) return
        // Keep the spot: a tile becomes its anchor pixel, a pixel becomes the tile it is in.
        if (snap) {
          const { col, row } = anchorToTile(px, py)
          onPatch({ [kx]: col, [ky]: row, [freeKey]: false })
        } else {
          const a = tileToAnchor(Math.max(0, Math.round(px)), Math.max(0, Math.round(py)))
          onPatch({ [kx]: a.x, [ky]: a.y, [freeKey]: true })
        }
      }
      return (
        <div className="space-y-2">
          {freeKey && <CheckRow checked={!free} onChange={snapSwitch} label="Snap to tiles" help="On: the player arrives on a tile. Off: on any pixel of the map, where the player's feet will be (click the preview or type the pixels)." />}
          {commandType === 'warp' && <WarpTilePicker mapId={asString(params.map)} x={px} y={py} free={free} onPick={(x, y) => onPatch({ [kx]: x, [ky]: y })} />}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              <span className="whitespace-nowrap">{free ? 'X (px)' : 'Column (x)'}</span>
              <DraftNumber aria-label={free ? 'Pixel x' : 'Tile column'} min={0} step={1} value={px} onCommit={(v) => onPatch({ [kx]: Math.round(v) })} />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              <span className="whitespace-nowrap">{free ? 'Y (px)' : 'Row (y)'}</span>
              <DraftNumber aria-label={free ? 'Pixel y' : 'Tile row'} min={0} step={1} value={py} onCommit={(v) => onPatch({ [ky]: Math.round(v) })} />
            </label>
          </div>
        </div>
      )
    }
    case 'route':
      return <RouteEditor steps={Array.isArray(raw) ? (raw as RouteStep[]) : []} onChange={set} />
    case 'choices': {
      // Removing an option only unwires its path in a graph; nothing is deleted with it.
      return <ChoicesEditor options={Array.isArray(raw) ? (raw as ChoiceOption[]) : []} branchCounts={{}} onChange={(options, prune) => onPatch({ [field.key]: options }, prune)} />
    }
    case 'conditions':
      return <ConditionsEditor conditions={Array.isArray(raw) ? (raw as Condition[]) : []} onChange={set} emptyHint="No conditions: the Then branch always runs." />
    case 'list':
      return <ListEditor field={field} value={Array.isArray(raw) ? raw : []} onChange={set} sprites={env.sprites} idPrefix={id} />
    default:
      return <DraftText id={id} value={asString(raw)} onCommit={set} />
  }
}

export function ParamForm({ command, onPatch }: { command: Command; onPatch: ParamPatch }) {
  const def = getCommandDef(command.type)
  if (!def) {
    return <p className="text-xs text-red-400">Unknown command type “{command.type}”. It is kept as is; delete it or edit the project data.</p>
  }
  if (def.params.length === 0) {
    return <p className="text-[11px] text-muted-foreground">This command has no parameters.</p>
  }
  if (command.type === 'callScript') return <CallScriptForm fields={def.params} params={command.params ?? {}} defaults={def.defaultParams} onPatch={onPatch} />
  // An event node's params are read when it starts (by the game's triggers), not when a command runs: they take plain values.
  return <ParamFields fields={def.params} params={command.params ?? {}} defaults={def.defaultParams} onPatch={onPatch} commandType={command.type} sources={!def.entry} />
}

/**
 * Call Script: a method that declares its params gets a field per param (Values, stored by key in `values`); a plain one
 * the positional Arguments list. While the method is not known both stay, so nothing typed is hidden.
 */
function CallScriptForm({ fields, params, defaults, onPatch }: { fields: readonly FieldDef[]; params: Record<string, unknown>; defaults: Record<string, unknown>; onPatch: ParamPatch }) {
  const method = useCalledMethod(params)
  const declared = method?.fields
  const hasValues = isRecord(params.values) && Object.keys(params.values).length > 0
  const hasArgs = Array.isArray(params.args) && params.args.length > 0
  const shown = fields.filter((f) => {
    if (f.key === 'values') return !!declared || (!method && hasValues)
    if (f.key === 'args') return !declared || hasArgs
    return true
  })
  return <ParamFields fields={shown} params={params} defaults={defaults} onPatch={onPatch} commandType="callScript" methodFields={declared} sources />
}

/** Call Common Event's Arguments: a field per parameter the called common event declares (its value in `args[name]`). */
function FunctionArgsFields({ field, params, onPatch, sources }: { field: FieldDef; params: Record<string, unknown>; onPatch: ParamPatch; sources: boolean }) {
  const env = useEventEnv()
  const called = env.commonEvents?.find((e) => e.id === params.id)
  const args = isRecord(params[field.key]) ? (params[field.key] as Record<string, unknown>) : {}
  const declared = called?.params ?? []
  if (declared.length === 0) {
    const stale = Object.keys(args)
    return stale.length > 0 ? <p className="py-1 text-[11px] text-amber-400">Arguments for parameters it no longer has: {stale.join(', ')}</p> : null
  }
  const fields = declared.map(fieldOfParam)
  return (
    <div data-testid="function-args" className="my-1 rounded border border-border/60 px-2 py-1">
      <ParamFields fields={fields} params={args} defaults={{}} onPatch={(patch) => onPatch({ [field.key]: { ...args, ...patch } })} sources={sources} />
    </div>
  )
}

/**
 * The form of a list of FieldDefs (a command's params, a plugin condition's). Fields hidden by `visibleWhen` are left out.
 * `sources`: the fields of one plain value offer to take it from a variable or the signal's data when the command runs.
 */
export function ParamFields({ fields: all, params, defaults, onPatch, commandType, methodFields, sources = false }: { fields: readonly FieldDef[]; params: Record<string, unknown>; defaults: Record<string, unknown>; onPatch: ParamPatch; commandType?: string; methodFields?: readonly FieldDef[]; sources?: boolean }) {
  const fields = all.filter((f) => isFieldVisible(f, params, defaults))
  return (
    <div data-testid="param-form">
      {fields.map((field) => {
        if (field.kind === 'scriptValues') {
          const values = isRecord(params[field.key]) ? (params[field.key] as Record<string, unknown>) : {}
          // The method is not known (yet): the stored values stay visible, read-only.
          if (!methodFields)
            return (
              <p key={field.key} className="py-1 text-[11px] text-muted-foreground">
                Values: {Object.entries(values).map(([k, v]) => `${k} = ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(', ')}
              </p>
            )
          if (methodFields.length === 0) return null
          const defaultsOf = Object.fromEntries(methodFields.flatMap((f) => (f.default === undefined ? [] : [[f.key, f.default]])))
          return (
            <div key={field.key} data-testid="script-values" className="my-1 rounded border border-border/60 px-2 py-1">
              <ParamFields fields={methodFields} params={values} defaults={defaultsOf} onPatch={(patch) => onPatch({ [field.key]: { ...values, ...patch } })} sources={sources} />
            </div>
          )
        }
        if (field.kind === 'functionArgs') return <FunctionArgsFields key={field.key} field={field} params={params} onPatch={onPatch} sources={sources} />
        // A field of one plain value can take it from a variable or the signal's data when the command runs.
        const bindable = sources && canBindField(field)
        const stored = params[field.key]
        const bound = bindable && sourceModeOf(stored) !== 'value'
        const setSource = (v: unknown) => onPatch({ [field.key]: v })
        const menu = bindable ? <SourceMenu field={field} value={stored} fallback={defaults[field.key]} onSet={setSource} /> : undefined
        if (bound) {
          return (
            <FieldRow key={field.key} label={field.label} help={field.help} required={field.required} unit={field.unit} extra={menu}>
              {(id) => <SourceControl field={field} value={stored} onSet={setSource} id={id} />}
            </FieldRow>
          )
        }
        if (field.kind === 'boolean') {
          const raw = stored ?? defaults[field.key]
          return (
            <div key={field.key} data-field={field.label} className="flex items-center gap-1 py-1">
              <CheckRow checked={raw !== false && raw !== undefined && raw !== null && raw !== 0} onChange={(v) => onPatch({ [field.key]: v })} label={field.label} help={field.help} />
              {menu}
            </div>
          )
        }
        const wide = ['textarea', 'route', 'choices', 'conditions', 'position', 'color', 'target', 'sprite', 'character', 'clip', 'switch', 'variable', 'stage', 'stageValue', 'map', 'commonEvent', 'dialogue', 'speaker', 'scene', 'record', 'list'].includes(field.kind) || !!field.multiple
        return (
          <FieldRow key={field.key} label={field.label} help={field.help} required={field.required} unit={field.unit} extra={menu} inline={!wide && field.kind !== 'text' && field.kind !== 'select' && field.kind !== 'sound' && field.kind !== 'item'}>
            {(id) => <FieldControl field={field} fields={all} defaults={defaults} commandType={commandType} params={params} onPatch={onPatch} id={id} />}
          </FieldRow>
        )
      })}
    </div>
  )
}
