// What a map has of the things the View menu shows and hides: the entries of what it has none of are grey.

import type { LookSet } from '../../../shared/look/types'
import type { SceneNode } from '../../../shared/sceneTree'
import type { CanvasViewToggle } from '@/hooks/editor/canvas/canvasView'
import { sceneIndex } from './sceneIndex'

export type ViewPart = Exclude<CanvasViewToggle, 'lockImages'> | 'looks' | 'shaders'

const hasShaders = (set: LookSet): boolean => [set.default, ...Object.values(set.profiles ?? {})].some((look) => look && ((look.shaders?.length ?? 0) > 0 || look.masks?.some((m) => (m.shaders?.length ?? 0) > 0)))

const PART_OF: Partial<Record<SceneNode['type'], ViewPart>> = {
  tile: 'tiles',
  scatter: 'scatter',
  picture: 'pictures',
  animatedSprite: 'sprites',
  pluginLayer: 'plugins',
  pluginNode: 'plugins',
  terrain: 'plugins',
  objects: 'plugins',
  collision: 'collision',
  body: 'collision',
  area: 'areas',
  look: 'looks',
}

const cache = new WeakMap<object, ReadonlySet<ViewPart>>()

/** What of it there is on a map (its placed scenes included); nothing without one. */
export function viewPartsOf(nodes: readonly SceneNode[] | undefined): ReadonlySet<ViewPart> {
  if (!nodes) return NOTHING
  const index = sceneIndex(nodes)
  const hit = cache.get(index)
  if (hit) return hit
  // (the light of the sun and the edge of the map are always there)
  const parts = new Set<ViewPart>(['light', 'clip'])
  for (const { node } of index.entries) {
    const part = PART_OF[node.type]
    if (part) parts.add(part)
    // (a slope, ledge or ladder is a tile's Movement, which only its tileset knows)
    if (node.type === 'tile') parts.add('movement')
    if (node.type === 'look' && node.look && hasShaders(node.look)) parts.add('shaders')
    if (node.type === 'group' || node.type === 'entity') parts.add('anchors')
  }
  for (const { components } of index.entities) {
    parts.add('labels')
    if (components.Event) parts.add('badges')
    if (components.Light) parts.add('lightNodes')
    if (components.Sound || components.SoundZone) parts.add('soundNodes')
    if (components.ClimbWall || components.Bridge) parts.add('movement')
  }
  cache.set(index, parts)
  return parts
}
const NOTHING: ReadonlySet<ViewPart> = new Set()
