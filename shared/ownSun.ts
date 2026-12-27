// Maps used to keep a light of their own in their settings ("Own light"); now it is a node like any other: a Light of the kind Sun
// (docs/lighting.md). The editor turns the old settings into the node when it opens a map; nothing is written until it is edited, and
// the exporter and the game still read the settings of maps nobody opened since.
import { createDefaultComponent } from './engine/components.ts'
import { cleanMapSun } from './sun.ts'
import { NIGHT } from './engine/light.ts'
import type { SunOverride } from './script/types.ts'
import type { LightProps } from './engine/types.ts'
import { nodeIds, type EntityNode, type SceneNode } from './sceneTree.ts'

export const lightOfOwnSun = (own: SunOverride): LightProps =>
  createDefaultComponent('Light', { type: 'sun', ...own, clock: own.hour === undefined, profiles: own.hour === undefined ? { night: NIGHT } : {}, characters: own.characters ?? false }) as LightProps

/** The map with its old own light as a Sun node on top of its tree; the same map when it has none. */
export function withSunNode<T extends { width: number; nodes: SceneNode[]; settings?: { sun?: SunOverride } }>(map: T): T {
  if (map.settings?.sun === undefined) return map
  const { sun: raw, ...settings } = map.settings
  const { settings: _old, ...rest } = map
  const kept = { ...rest, ...(Object.keys(settings).length > 0 ? { settings } : {}) } as T
  const own = cleanMapSun(raw)
  if (!own) return kept
  const taken = nodeIds(map.nodes)
  let id = 'sun'
  for (let n = 2; taken.has(id); n++) id = `sun-${n}`
  const x = Math.round(map.width / 2) * 32 + 16
  const node: EntityNode = { id, type: 'entity', name: 'Sun', x, y: 96, components: { Transform: { x, y: 96, depth: 20, free: false }, Light: { ...lightOfOwnSun(own) } }, children: [] }
  return { ...kept, nodes: [...map.nodes, node] }
}
