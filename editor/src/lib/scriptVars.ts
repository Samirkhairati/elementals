// The node variables the editor's pickers list (docs/scripting-v2-plan.md C4): what each node declares in the Properties panel,
// then the `vars` its script declares under names the node does not declare itself (the game does the same: the node's own
// declaration keeps its initial value). Pure.

import type { VarDecl } from '../../../shared/engine/variables'
import type { ScriptVarMeta } from '../../../shared/script/types'

export interface ScriptedEntity {
  id: string
  components: Record<string, unknown>
}

/** The `vars` of the script on an entity (none when it has no Script or the metadata is not read). */
export function scriptVarsOf(entity: ScriptedEntity, info: Readonly<Record<string, { meta: { vars?: ScriptVarMeta[] } | null } | undefined>>): ScriptVarMeta[] {
  const script = (entity.components.Script as { script?: unknown } | undefined)?.script
  return typeof script === 'string' ? (info[script]?.meta?.vars ?? []) : []
}

/** Node variables by entity id: the node's own declarations, then its script's that it does not declare. */
export function nodeVarsWithScripts(
  own: Readonly<Record<string, readonly VarDecl[]>>,
  entities: readonly ScriptedEntity[],
  info: Readonly<Record<string, { meta: { vars?: ScriptVarMeta[] } | null } | undefined>>,
): Record<string, VarDecl[]> {
  const out: Record<string, VarDecl[]> = Object.fromEntries(Object.entries(own).map(([id, decls]) => [id, [...decls]]))
  for (const e of entities) {
    const extra = scriptVarsOf(e, info)
    if (extra.length === 0) continue
    const list = out[e.id] ?? []
    for (const v of extra) if (!list.some((d) => d.name === v.name)) list.push({ name: v.name, type: v.type, initial: v.initial })
    out[e.id] = list
  }
  return out
}
