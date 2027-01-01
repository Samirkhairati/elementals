// The sections of the "Add a node" palette: the engine's nodes in small groups by what they do (finer than the catalog's
// categories, which give the colours), then one section per plugin holding everything it adds (its event nodes first, then its
// commands and its scripts' nodes), after a "Plugins" divider.

import { COMMAND_CATALOG, COMMAND_CATEGORIES } from '../../../../../shared/engine/commands'
import { GRAPH_END, GRAPH_JUNCTION, TREE_ONLY_TYPES } from '../../../../../shared/engine/graph'
import { INSTALLED_PLUGINS } from '../../../../../shared/plugins/installed'
import type { CommandDef } from '../../../../../shared/engine/types'

/** The engine's sections in palette order, each with its node types in order. */
export const CORE_SECTIONS: readonly { label: string; types: readonly string[] }[] = [
  { label: 'When: touch & areas', types: ['onInteract', 'onBump', 'onEnter', 'onExit', 'whileInside', 'onNear', 'onSpotted', 'onAreaEntered', 'onAreaExited', 'onTerrain'] },
  { label: 'When: time & input', types: ['onTimer', 'onInput', 'onAnimation'] },
  { label: 'When: game & map', types: ['onMapEnter', 'onMapLeave', 'onGameState', 'onActivated', 'onSignal'] },
  { label: 'Dialogue', types: ['showText', 'showChoices'] },
  { label: 'Flow', types: ['conditional', 'branchStage', 'wait', GRAPH_END, GRAPH_JUNCTION, 'comment'] },
  { label: 'Loops & order', types: ['repeat', 'forEach', 'sequence', 'parallel'] },
  { label: 'Calls & signals', types: ['callCommonEvent', 'fnInput', 'returnValue', 'emitSignal'] },
  { label: 'Values', types: ['numberValue', 'textValue', 'boolValue', 'positionValue', 'getVar'] },
  { label: 'Math & logic', types: ['math', 'round', 'compare', 'logic', 'random', 'formatText'] },
  { label: 'Positions', types: ['nodePosition', 'makePosition', 'splitPosition', 'distance'] },
  { label: 'Lists & groups', types: ['listLength', 'listItem', 'listContains', 'groupNodes'] },
  { label: 'Variables & saves', types: ['setVar', 'saveGame', 'loadGame'] },
  { label: 'Movement', types: ['setFacing', 'faceTowards', 'approach', 'moveRoute', 'setMoveSpeed', 'setMovementMode'] },
  { label: 'Sprite & animation', types: ['setVisible', 'changeSprite', 'playAnimation', 'stopAnimation', 'setAnimationSpeed', 'emote'] },
  { label: 'Map & nodes', types: ['warp', 'spawnScene', 'destroyNode'] },
  { label: 'Camera', types: ['cameraFollow', 'cameraMakeCurrent', 'cameraPan', 'cameraZoom', 'cameraReset'] },
  { label: 'Screen & look', types: ['setLookProfile', 'fadeScreen', 'shakeScreen'] },
  { label: 'Audio', types: ['playSound', 'stopSound', 'nodeSound', 'playMusic', 'stopMusic', 'mapMusic', 'playJingle', 'playAmbience'] },
  { label: 'Items', types: ['giveItem', 'removeItem'] },
  { label: 'Scripts', types: ['callScript'] },
]

/** Where an engine node the table above does not name goes (a project script's nodes are `script`). */
const FALLBACK_LABEL: Record<string, string> = { script: 'Scripts', when: 'When: game & map', data: 'Values' }

const CORE_SECTION_OF = new Map(CORE_SECTIONS.flatMap((s) => s.types.map((t) => [t, s.label] as const)))

/** The section of an engine (not plugin) node. */
export function coreSectionOf(def: Pick<CommandDef, 'type' | 'category'>): string {
  return CORE_SECTION_OF.get(def.type) ?? FALLBACK_LABEL[def.category] ?? COMMAND_CATEGORIES.find((c) => c.id === def.category)?.label ?? 'Other'
}

/** The name a plugin's section shows (its manifest's name, else its id). */
export function pluginSectionLabel(pluginId: string): string {
  return INSTALLED_PLUGINS.find((p) => p.id === pluginId)?.name ?? pluginId
}

/** A command of the catalog the palette may offer (not a tree-only or retired one). */
export const offered = (d: CommandDef): boolean => !TREE_ONLY_TYPES.includes(d.type) && !d.hidden

/**
 * The catalog's nodes arranged in palette order: `[section label, defs][]` for the engine, then for each plugin in install
 * order (`plugin` set). Structural nodes (End, Reroute) are named by their type and have no def.
 */
export function paletteSections(defs: readonly CommandDef[] = Object.values(COMMAND_CATALOG)): { label: string; plugin?: string; types: string[] }[] {
  const core = new Map<string, string[]>(CORE_SECTIONS.map((s) => [s.label, []]))
  const placed = new Set<string>()
  // the table's order first, then whatever else each section holds in catalog order
  const byType = new Map(defs.map((d) => [d.type, d]))
  for (const s of CORE_SECTIONS) for (const t of s.types) if (t === GRAPH_END || t === GRAPH_JUNCTION || (byType.has(t) && !byType.get(t)!.plugin)) {
    core.get(s.label)!.push(t)
    placed.add(t)
  }
  const plugins = new Map<string, string[]>(INSTALLED_PLUGINS.map((p) => [p.id, []]))
  for (const d of defs) {
    if (placed.has(d.type)) continue
    if (d.plugin) {
      if (!plugins.has(d.plugin)) plugins.set(d.plugin, [])
      plugins.get(d.plugin)!.push(d.type)
      continue
    }
    const label = coreSectionOf(d)
    if (!core.has(label)) core.set(label, [])
    core.get(label)!.push(d.type)
  }
  // a plugin's event nodes lead its section
  const entryFirst = (types: string[]) => [...types.filter((t) => byType.get(t)?.entry), ...types.filter((t) => !byType.get(t)?.entry)]
  return [
    ...[...core].filter(([, types]) => types.length > 0).map(([label, types]) => ({ label, types })),
    ...[...plugins].filter(([, types]) => types.length > 0).map(([plugin, types]) => ({ label: pluginSectionLabel(plugin), plugin, types: entryFirst(types) })),
  ]
}
