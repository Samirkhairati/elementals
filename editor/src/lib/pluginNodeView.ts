// What the canvas draws of the plugin nodes (`pluginNode`, a plugin's node type such as Ambience's Fireflies): a box
// bottom-centred on the node's anchor in the type's accent, with its icon and name. Pure; KonvaPluginNodes draws it.

import { isLocked, isVisible, type PluginNodeNode } from '../../../shared/sceneTree'
import { pluginNodeType } from '../../../shared/plugins/pluginNodes'
import type { SceneIndex } from './sceneIndex'

export interface PluginNodeBox {
  node: PluginNodeNode
  /** The box's top-left in map pixels. */
  left: number
  top: number
  width: number
  height: number
  accent: string
  icon: string
  label: string
  /** False when the plugin is off (drawn dim) or no installed plugin defines the type. */
  enabled: boolean
  locked: boolean
}

/** The shown plugin nodes of the tree, in tree order, as boxes. */
export function pluginNodeBoxes(index: SceneIndex, enabledPlugins?: readonly string[]): PluginNodeBox[] {
  const out: PluginNodeBox[] = []
  for (const { node, ancestors } of index.entries) {
    if (node.type !== 'pluginNode' || !isVisible(node, ancestors)) continue
    const info = pluginNodeType(node.kind)
    const width = Math.max(1, node.width)
    const height = Math.max(1, node.height)
    out.push({
      node,
      left: node.x - width / 2,
      top: node.y - height,
      width,
      height,
      accent: info?.accent ?? '#a3a3a3',
      icon: info?.icon ?? 'puzzle',
      label: node.name,
      enabled: !!info && (!enabledPlugins || enabledPlugins.includes(info.plugin)),
      locked: isLocked(node, ancestors),
    })
  }
  return out
}
