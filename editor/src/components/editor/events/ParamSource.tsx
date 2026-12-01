// Where a param's value comes from (shared/engine/paramSources.ts, docs/scripting-v2-plan.md E1): typed in (the field's own
// control), a variable (read when the command runs) or the data of the signal that started the run. The menu sits beside the
// field's label; a bound field shows the variable picker or the data field name instead of its control. Inside a graph
// (`GraphWireProvider`) a param can also take a data wire (docs/phase5-plan.md B4): the output of another node.

import { createContext, useContext, useMemo } from 'react'
import { Braces, Cable, Check } from 'lucide-react'
import type { EventGraph, FieldDef } from '../../../../../shared/engine/types'
import type { FunctionParam } from '../../../../../shared/engine/common'
import { cleanSignalKey, isParamSource, isPinSource, pinSource } from '../../../../../shared/engine/paramSources'
import { Select } from '../ui/fields'
import { pinLabel, wireableOutputs } from './graphModel'
import { isRecord } from '../../../../../shared/engine/util'
import { normalizeVarRef, type VarRef, type VarType } from '../../../../../shared/engine/variables'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useScriptProject } from '@/scripts/scriptProject'
import { cn } from '@/lib/utils'
import { DraftText } from './primitives'
import { VarRefPicker } from './VariablePickers'

export type SourceMode = 'value' | 'var' | 'signal' | 'wire'

/** The graph a param form edits a node of: what a data wire can come from. */
export interface GraphWireInfo {
  graph: Pick<EventGraph, 'nodes'>
  nodeId: string
  functionParams?: readonly FunctionParam[]
}

const GraphWireContext = createContext<GraphWireInfo | null>(null)
export const GraphWireProvider = GraphWireContext.Provider

/** What a stored param value is: typed in, a variable, signal data or a wire. */
export function sourceModeOf(value: unknown): SourceMode {
  if (!isParamSource(value) || !isRecord(value)) return 'value'
  return '$var' in value ? 'var' : '$pin' in value ? 'wire' : 'signal'
}

/** The type a new variable source starts with: what the field reads. */
function startType(field: FieldDef): VarType {
  return field.kind === 'number' ? 'number' : field.kind === 'boolean' ? 'bool' : 'text'
}

const MODES: { mode: SourceMode; label: string; help: string }[] = [
  { mode: 'value', label: 'A value', help: 'What you type or pick here.' },
  { mode: 'var', label: 'A variable', help: 'Read from a variable when the command runs.' },
  { mode: 'signal', label: "The signal's data", help: 'A field of the data the signal that started this run carries (On Signal).' },
]

/** The little menu beside a field's label: where its value comes from. */
export function SourceMenu({ field, value, fallback, onSet }: { field: FieldDef; value: unknown; fallback: unknown; onSet: (value: unknown) => void }) {
  const mode = sourceModeOf(value)
  const wires = useContext(GraphWireContext)
  const modes = wires ? [...MODES, { mode: 'wire' as const, label: 'A wire (another node’s output)', help: 'The output of another node in this graph, joined to this field by a wire.' }] : MODES
  const pick = (next: SourceMode) => {
    if (next === mode) return
    if (next === 'value') onSet(fallback)
    else if (next === 'var') onSet({ $var: { scope: 'node', type: startType(field), name: '' } })
    else if (next === 'wire') onSet({ $pin: '' })
    else onSet({ $signal: '' })
  }
  const from = mode === 'var' ? 'a variable' : mode === 'wire' ? 'a wire' : "the signal's data"
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${field.label}: value from`}
          title={mode === 'value' ? `Take ${field.label} from a variable, the signal's data${wires ? ' or a wire' : ''} when it runs` : `${field.label} comes from ${from}`}
          data-source={mode}
          className={cn('rounded p-0.5 text-muted-foreground/60 hover:bg-white/10 hover:text-foreground [&_svg]:size-3', mode !== 'value' && 'text-sky-400')}
        >
          <Braces />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{field.label} comes from</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {modes.map((m) => (
          <DropdownMenuItem key={m.mode} onSelect={() => pick(m.mode)} className="items-start">
            <Check className={cn('mt-0.5', m.mode !== mode && 'invisible')} />
            <span className="flex flex-col">
              <span>{m.label}</span>
              <span className="max-w-56 text-[10px] leading-snug text-muted-foreground">{m.help}</span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The data fields the project's scripts declare on their signals (`signals: { arrived: { floor: 'number' } }`), for suggestions. */
function useSignalDataFields(): string[] {
  const project = useScriptProject()
  return useMemo(() => {
    const names = new Set<string>()
    for (const info of Object.values(project.info)) for (const s of info?.meta?.signalData ?? []) for (const d of s.data) names.add(d.name)
    return [...names].sort()
  }, [project.info])
}

/** The control of a field whose value comes from a variable or the signal's data. */
export function SourceControl({ field, value, onSet, id }: { field: FieldDef; value: unknown; onSet: (value: unknown) => void; id: string }) {
  const suggestions = useSignalDataFields()
  const wires = useContext(GraphWireContext)
  const raw = isRecord(value) ? value : {}
  if (isPinSource(raw)) return <WireControl field={field} source={raw} wires={wires} onSet={onSet} id={id} />
  if ('$var' in raw) {
    const ref = normalizeVarRef(raw.$var) ?? (isRecord(raw.$var) ? (raw.$var as unknown as VarRef) : null)
    return <VarRefPicker label={field.label} value={ref} onChange={(next) => onSet({ $var: next })} />
  }
  // Marked as signal data (not typed-in text): a "signal ›" tag before the data field's name.
  return (
    <div className="flex min-w-0 items-center gap-1" data-source-control="signal">
      <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300" title="Read from the data of the signal that started this run">
        signal ›
      </span>
      <DraftText
        id={id}
        aria-label={`${field.label}: data field`}
        value={typeof raw.$signal === 'string' ? raw.$signal : ''}
        placeholder="Data field, e.g. floor"
        suggestions={suggestions}
        onCommit={(v) => onSet({ $signal: cleanSignalKey(v) })}
        className="min-w-0 flex-1"
      />
    </div>
  )
}

/** The output a wired param reads: picked from the graph's outputs (drawing the wire on the canvas does the same). */
function WireControl({ field, source, wires, onSet, id }: { field: FieldDef; source: { $pin: unknown; out?: unknown }; wires: GraphWireInfo | null; onSet: (value: unknown) => void; id: string }) {
  const options = useMemo(() => (wires ? wireableOutputs(wires.graph, wires.nodeId, wires.functionParams) : []), [wires])
  const node = typeof source.$pin === 'string' ? source.$pin : ''
  const out = typeof source.out === 'string' ? source.out : ''
  const current = node ? `${node}|${out}` : ''
  const known = options.some((o) => `${o.node}|${o.out}` === current)
  const items = [
    { value: '', label: options.length > 0 ? 'Pick an output…' : 'No node gives a value yet' },
    ...(current && !known && wires ? [{ value: current, label: pinLabel(wires.graph, { $pin: node, out: out || undefined }, wires.functionParams) }] : []),
    ...options.map((o) => ({ value: `${o.node}|${o.out}`, label: `${o.label} (${o.type})` })),
  ]
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      <Cable className="h-3 w-3 shrink-0 text-sky-400" aria-hidden />
      <Select
        id={id}
        aria-label={`${field.label}: wire from`}
        value={current}
        options={items}
        onChange={(v) => {
          const [n, o] = v.split('|')
          onSet(n ? pinSource(n, o || undefined) : { $pin: '' })
        }}
        className="min-w-0 flex-1"
      />
    </span>
  )
}
