// The Method field of the Call Script command: a select of the methods of the script it will call (the autoload's, or the
// script of the target node), as the editor read them. When the script is not known (the player, whoever started the run, a
// node with no script yet, details not readable) it is a free text, and a method the script no longer has stays visible.

import { Select } from '../ui/fields'
import type { CommandTarget } from '../../../../../shared/engine/types'
import { metaOf, useScriptProject } from '@/scripts/scriptProject'
import { DraftText } from './primitives'
import { useEventEnv } from './eventEnv'

/** The script a Call Script command will call: the autoload's, else the target node's Script component (null when unknown). */
export function calledScriptId(
  params: Record<string, unknown>,
  ownerId: string,
  entityScripts: Record<string, string> | undefined,
  autoloads: readonly { name: string; script: string }[],
): string | null {
  const autoload = typeof params.autoload === 'string' ? params.autoload.trim() : ''
  if (autoload) return autoloads.find((a) => a.name === autoload)?.script ?? null
  const target = params.target as CommandTarget | undefined
  if (target === undefined || target === 'self') return entityScripts?.[ownerId] ?? null
  if (typeof target === 'object' && target !== null && typeof target.entity === 'string') return entityScripts?.[target.entity] ?? null
  return null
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
    ...methods.map((m) => ({ value: m.name, label: `${m.name}(${m.params.join(', ')})` })),
    ...(value !== '' && !names.includes(value) ? [{ value, label: `${value} (not in ${scriptId})` }] : []),
  ]
  return <Select id={id} value={value} options={options} onChange={onChange} />
}
