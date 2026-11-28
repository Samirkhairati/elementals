// A script's resource tables (`defineResource`, shared/script) shown on the Database page like a plugin's collections:
// each `<namespace>.<name>` becomes the collection `<name>` of a made-up plugin `<namespace>`, so the same table, form and
// record pickers work for both. The made-up plugin has no commands, conditions or settings and is always on.

import type { PluginManifest } from '../../../shared/plugins'
import type { ResourceDef } from '../../../shared/script'

/** The namespace and table id of a resource id (`demo.quests` is `demo` and `quests`), or null when it has no namespace. */
export function splitResourceId(id: string): { namespace: string; name: string } | null {
  const dot = id.indexOf('.')
  return dot > 0 && dot < id.length - 1 ? { namespace: id.slice(0, dot), name: id.slice(dot + 1) } : null
}

/**
 * One made-up plugin per namespace. A namespace an installed plugin already uses is left out (its tables would clash);
 * the first definition of an id wins. `problems` says what was skipped.
 */
export function resourceManifests(defs: readonly ResourceDef[], installedIds: readonly string[]): { manifests: PluginManifest[]; problems: string[] } {
  const byNamespace = new Map<string, PluginManifest>()
  const problems: string[] = []
  const seen = new Set<string>()
  for (const def of defs) {
    const parts = splitResourceId(def.id)
    if (!parts) {
      problems.push(`Resource "${def.id}" needs a namespace, like "game.${def.id}".`)
      continue
    }
    if (installedIds.includes(parts.namespace)) {
      problems.push(`Resource "${def.id}" uses the name of the ${parts.namespace} plugin; pick another namespace.`)
      continue
    }
    if (seen.has(def.id)) {
      problems.push(`Resource "${def.id}" is declared twice.`)
      continue
    }
    seen.add(def.id)
    let manifest = byNamespace.get(parts.namespace)
    if (!manifest) {
      manifest = { id: parts.namespace, name: '', version: '1', description: 'Resource tables of the project scripts.', collections: [] }
      byNamespace.set(parts.namespace, manifest)
    }
    manifest.collections = [
      ...(manifest.collections ?? []),
      { id: parts.name, label: def.label, singular: def.singular, icon: def.icon ?? 'Table2', group: 'game', info: def.info ?? '', fields: def.fields, defaults: def.defaults },
    ]
  }
  return { manifests: [...byNamespace.values()], problems }
}
