// What in the project uses a plugin, so the Plugins page can say what stops working before it is switched off
// (docs/plugins.md "Switching a plugin off"). The scan is pure: it looks for the plugin's own ids (namespaced, so a plain
// word never matches) anywhere in a source's JSON, as values (a command `type`, a layer `kind`, a controller, a script)
// and as keys (a component in an entity's `components`). `loadUsageSources` reads the project's files to scan.

import { builtInPrefabs } from '../../../shared/prefabs'
import type { PluginManifest } from '../../../shared/plugins'

/** One file (or one list) of the project that may use plugins: "Map city", "Scene demo/guard", "Common event Heal". */
export interface UsageSource {
  place: string
  data: unknown
}

/** A place that uses the plugin and what of it it uses ("Encounters layer", "Give Creature command"). */
export interface PluginUse {
  place: string
  things: string[]
}

/** Every id the plugin brings, with how an author would name it. */
export function pluginThings(m: PluginManifest, scriptIds: readonly string[] = []): Map<string, string> {
  const things = new Map<string, string>()
  for (const c of m.commands ?? []) things.set(c.type, `${c.label} ${c.entry ? 'event node' : 'command'}`)
  for (const c of m.conditions ?? []) things.set(c.kind, `${c.label} condition`)
  for (const c of m.components ?? []) things.set(c.kind, `${c.label} component`)
  for (const l of m.layers ?? []) things.set(l.kind, `${l.label} layer`)
  for (const t of m.nodeTypes ?? []) things.set(t.kind, `${t.label} node`)
  for (const c of m.controllers ?? []) things.set(c.id, `${c.label} movement`)
  for (const a of m.autoloads ?? []) things.set(`${m.id}.${a.name}`, `${a.name} autoload`)
  for (const id of scriptIds) things.set(id, `${id.slice(id.indexOf(':') + 1)} script`)
  for (const p of builtInPrefabs([m])) {
    if (p.plugin !== m.id) continue
    things.set(p.id, `${p.name} prefab`)
    things.set(`prefabs/${p.id}`, `${p.name} prefab`)
  }
  return things
}

/** The names of the plugin's things `data` uses, in the order first met. */
function usedIn(data: unknown, things: ReadonlyMap<string, string>): string[] {
  const found = new Set<string>()
  const seen = new Set<object>()
  const visit = (v: unknown) => {
    if (typeof v === 'string') {
      const name = things.get(v)
      if (name) found.add(name)
      return
    }
    if (!v || typeof v !== 'object' || seen.has(v)) return
    seen.add(v)
    if (Array.isArray(v)) {
      for (const x of v) visit(x)
      return
    }
    for (const [k, x] of Object.entries(v)) {
      const name = things.get(k)
      if (name) found.add(name)
      visit(x)
    }
  }
  visit(data)
  return [...found]
}

/** The sources that use any of the plugin's things, and which. */
export function findPluginUsage(m: PluginManifest, sources: readonly UsageSource[], scriptIds: readonly string[] = []): PluginUse[] {
  const things = pluginThings(m, scriptIds)
  if (things.size === 0) return []
  return sources.flatMap((s) => {
    const used = usedIn(s.data, things)
    return used.length > 0 ? [{ place: s.place, things: used }] : []
  })
}

/** "Map city", "Scene demo/guard": a level (a scene with `level`, or an older one with `map`) is a map. */
function scenePlace(id: string, scene: unknown): string {
  const s = scene as { level?: unknown; map?: unknown } | null
  return s && (s.level || s.map) ? `Map ${id.replace(/^maps\//, '')}` : `Scene ${id}`
}

/** Reads what the project has that may use a plugin: scenes and levels, older map files, common events, prefabs, autoloads. */
export async function loadUsageSources(): Promise<UsageSource[]> {
  const api = window.electronAPI
  if (!api) return []
  const [scenes, maps, events, prefabs, autoloads] = await Promise.all([
    api.listScenes().catch(() => null),
    api.getMaps().catch(() => null),
    api.getCommonEvents().catch(() => null),
    api.getPrefabs().catch(() => null),
    api.getAutoloads().catch(() => null),
  ])
  const out: UsageSource[] = []
  if (scenes?.success) for (const s of scenes.scenes ?? []) out.push({ place: scenePlace(s.id, s.scene), data: s.scene })
  if (maps?.success) for (const m of maps.maps ?? []) out.push({ place: `Map ${m.folderPath ? `${m.folderPath}/` : ''}${m.fileName.replace(/\.json$/, '')}`, data: m })
  if (events?.success) for (const e of events.events ?? []) out.push({ place: `Common event ${e.name}`, data: e })
  if (prefabs?.success && prefabs.prefabs) out.push({ place: 'Prefabs', data: prefabs.prefabs })
  if (autoloads?.success && autoloads.autoloads) out.push({ place: 'Autoloads', data: autoloads.autoloads })
  return out
}
