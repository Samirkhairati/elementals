// The Method field of the Call Script command: a select of the methods of the script it will call (the autoload's, or the
// script of the target node), as the editor read them. When the script is not known (the player, whoever started the run, a
// node with no script yet, details not readable) it is a free text, and a method the script no longer has stays visible.

import { Select } from '../ui/fields'
import { calledScriptId } from '../../../../../shared/engine/commands'
import type { MethodMeta } from '../../../../../shared/script/types'
import { metaOf, useScriptProject } from '@/scripts/scriptProject'
import { DraftText } from './primitives'
import { useEventEnv } from './eventEnv'

/** The script a Call Script command will call: the autoload's, else the target node's Script component (null when unknown). */
export { calledScriptId }

/** The method a Call Script command calls, as the script's metadata describes it: null when the script or its details are unknown, undefined when it has no such method. */
export function useCalledMethod(params: Record<string, unknown>): MethodMeta | null | undefined {
  const env = useEventEnv()
  const project = useScriptProject()
  const scriptId = calledScriptId(params, env.entityId, env.entityScripts, project.autoloads)
  const methods = scriptId ? (metaOf(scriptId, project)?.methods ?? null) : null
  if (!methods) return null
  const name = typeof params.method === 'string' ? params.method.trim() : ''
  return methods.find((m) => m.name === name)
}

export function ScriptMethodPicker({ id, value, onChange, params }: { id?: string; value: string; onChange: (method: string) => void; params: Record<string, unknown> }) {
  const env = useEventEnv()
  const project = useScriptProject()
  const scriptId = calledScriptId(params, env.entityId, env.entityScripts, project.autoloads)
  const methods = scriptId ? (metaOf(scriptId, project)?.methods ?? null) : null
  if (!methods) return <DraftText id={id} value={value} placeholder="e.g. goTo" onCommit={onChange} />
  const names = methods.map((m) => m.name)
  const options = [
    ...(value === '' ? [{ value: '', label: 'Choose a method…' }] : []),
    ...methods.map((m) => ({ value: m.name, label: `${m.name}(${(m.fields ? m.fields.map((f) => `${f.label || f.key}: ${f.kind}`) : m.params).join(', ')})` })),
    ...(value !== '' && !names.includes(value) ? [{ value, label: `${value} (not in ${scriptId})` }] : []),
  ]
  return <Select id={id} value={value} options={options} onChange={onChange} />
}
