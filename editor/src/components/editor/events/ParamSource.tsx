// Where a param's value comes from (shared/engine/paramSources.ts, docs/scripting-v2-plan.md E1): typed in (the field's own
// control), a variable (read when the command runs) or the data of the signal that started the run. The menu sits beside the
// field's label; a bound field shows the variable picker or the data field name instead of its control.

import { useMemo } from 'react'
import { Braces, Check } from 'lucide-react'
import type { FieldDef } from '../../../../../shared/engine/types'
import { cleanSignalKey, isParamSource } from '../../../../../shared/engine/paramSources'
import { isRecord } from '../../../../../shared/engine/util'
import { normalizeVarRef, type VarRef, type VarType } from '../../../../../shared/engine/variables'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useScriptProject } from '@/scripts/scriptProject'
import { cn } from '@/lib/utils'
import { DraftText } from './primitives'
import { VarRefPicker } from './VariablePickers'

export type SourceMode = 'value' | 'var' | 'signal'

/** What a stored param value is: typed in, a variable or signal data. */
export function sourceModeOf(value: unknown): SourceMode {
  if (!isParamSource(value) || !isRecord(value)) return 'value'
  return '$var' in value ? 'var' : 'signal'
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
  const pick = (next: SourceMode) => {
    if (next === mode) return
    if (next === 'value') onSet(fallback)
    else if (next === 'var') onSet({ $var: { scope: 'node', type: startType(field), name: '' } })
    else onSet({ $signal: '' })
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${field.label}: value from`}
          title={mode === 'value' ? `Take ${field.label} from a variable or the signal's data when it runs` : `${field.label} comes from ${mode === 'var' ? 'a variable' : "the signal's data"}`}
          data-source={mode}
          className={cn('rounded p-0.5 text-muted-foreground/60 hover:bg-white/10 hover:text-foreground [&_svg]:size-3', mode !== 'value' && 'text-sky-400')}
        >
          <Braces />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{field.label} comes from</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {MODES.map((m) => (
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
  const raw = isRecord(value) ? value : {}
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
