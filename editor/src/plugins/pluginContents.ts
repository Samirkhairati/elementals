// What a plugin adds, as the Plugins page lists it ("What it adds"): one row per kind of thing, in the order an author meets
// them. Pure (the scripts come in as ids so a test can pass its own).

import type { PluginManifest } from '../../../shared/plugins'

export interface ContentRow {
  /** Row title ("Event nodes"). */
  label: string
  items: string[]
}

/** The rows for `m` (rows with nothing are left out); `scriptIds` are the ids of the scripts it ships (`<pluginId>:<name>`). */
export function pluginContents(m: PluginManifest, scriptIds: readonly string[] = []): ContentRow[] {
  const commands = m.commands ?? []
  const planned = commands.filter((c) => !c.entry && c.status === 'planned').length
  const rows: ContentRow[] = [
    { label: 'Event nodes', items: commands.filter((c) => c.entry).map((c) => c.label) },
    { label: 'Event commands', items: commands.filter((c) => !c.entry).map((c) => c.label).concat(planned > 0 ? [`(${planned} planned)`] : []) },
    { label: 'Conditions', items: (m.conditions ?? []).map((c) => c.label) },
    { label: 'Node types', items: (m.nodeTypes ?? []).map((t) => t.label) },
    { label: 'Map layers', items: (m.layers ?? []).map((l) => l.label) },
    { label: 'Components', items: (m.components ?? []).map((c) => c.label) },
    { label: 'Movement controllers', items: (m.controllers ?? []).map((c) => c.label) },
    { label: 'Scripts', items: scriptIds.map((id) => id.slice(id.indexOf(':') + 1)) },
    { label: 'Autoloads', items: (m.autoloads ?? []).map((a) => a.name) },
    { label: 'Script hooks', items: (m.hooks ?? []).map((h) => h.id) },
  ]
  return rows.filter((r) => r.items.length > 0)
}
