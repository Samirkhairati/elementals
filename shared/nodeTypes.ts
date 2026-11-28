// The node type registry: everything the editor and the exporter know about each kind of node in one table, built-in
// types and the ones plugins add. Per type: its label, description, icon, colour, where the Add Child Node menu lists it,
// which common inspector sections apply and its PROPERTY SCHEMA (`props`): the fields kept on the node itself, as the same
// `FieldDef` the component registry and plugin collections use. The Properties panel builds a node's own fields from it;
// custom editors stay for what a form cannot say (position and rotation with carry, the origin picker, looks, the sprite
// picker, events, terrain kinds, signals, variables).
//
// `NODE_TYPES` (also exported from sceneTree.ts) is the table of the built-in types; `nodeTypeInfo` is the one lookup for a
// type or a plugin node kind. Pure: no DOM or Node imports, no enums; the scene tree types are imported as types only.

import type { FieldDef } from './engine/types.ts'
import { INSTALLED_PLUGINS } from './plugins/installed.ts'
import type { PluginManifest, PluginNodeTypeDef } from './plugins/types.ts'
import type { SceneNodeType } from './sceneTree.ts'

/** Where a type is offered in the Add Node menu. */
export type NodeCategory = 'scene' | 'drawing' | 'collision' | 'entity' | 'component'

/** One field kept on a node (a `FieldDef` with how the inspector places and stores it). */
export interface NodeProp extends FieldDef {
  /** Which inspector card shows it: Drawing (default) or Transform (flips, origin). */
  section?: 'drawing' | 'transform'
  /** The aria-label of its control (what tests and screen readers find it by); default: the label. */
  ariaLabel?: string
  /** Not stored when it equals `default` (opacity 1, a switch that is off). */
  omitDefault?: boolean
  /** Edited by a custom editor in the panel (the origin picker, the flip pair), not by the generic card. */
  custom?: boolean
}

export interface NodeTypeInfo {
  type: SceneNodeType
  label: string
  /** What the Add Node menu says about it. */
  description: string
  /** lucide icon name (kebab-case). */
  icon: string
  /** Hex colour of the icon. */
  accent: string
  /** Holds children. */
  container: boolean
  category: NodeCategory
  /** Which common inspector sections apply: the node section (name, visible, locked), drawing (opacity, z) and look. */
  sections: { node: boolean; drawing: boolean; look: boolean }
  /** The fields kept on the node itself. */
  props: NodeProp[]
  /** A plugin node type: its kind (`creatures.trainerTeam`) and the plugin it comes from. */
  kind?: string
  plugin?: string
  /** Values a new node starts with (plugin node types). */
  defaults?: Record<string, unknown>
  /** Which node types may hold it (plugin node types). */
  parents?: readonly SceneNodeType[]
}

const section = (drawing: boolean, look: boolean) => ({ node: true, drawing, look })
const info = (type: SceneNodeType, label: string, description: string, icon: string, accent: string, container: boolean, category: NodeCategory, drawing = false, look = false, props: NodeProp[] = []): NodeTypeInfo => ({
  type,
  label,
  description,
  icon,
  accent,
  container,
  category,
  sections: section(drawing, look),
  props,
})

// ── property schemas ───────────────────────────────────────────────────────────────────────────────

const zProp = (ariaLabel: string, help: string): NodeProp => ({ key: 'z', label: 'Z-index', kind: 'number', default: 0, step: 1, help, ariaLabel })
const opacityProp = (ariaLabel: string, help?: string): NodeProp => ({ key: 'opacity', label: 'Opacity', kind: 'number', default: 1, min: 0, max: 1, step: 0.05, omitDefault: true, ariaLabel, ...(help ? { help } : {}) })

/** A layer's z (a TileMap, Terrain, Encounters, Objects): added to the z of the Nodes above it. */
const LAYER_Z: NodeProp[] = [zProp('Layer z-index', 'Draw order of the layer in the game: higher draws on top, equal keeps the list order. It adds to the z of the Nodes above it (like Godot)')]

const NODE_PROPS: NodeProp[] = [
  zProp('Node z-index', 'Game depth of what is inside: higher draws on top. It adds to the z of the Nodes above it, and the z of the Nodes and layers inside adds to it (like Godot)'),
  opacityProp('Node opacity', 'Multiplies the opacity of the sprites inside (1 = opaque)'),
  { key: 'pickAsOne', label: 'Pick as one', kind: 'boolean', default: false, omitDefault: true, ariaLabel: 'Pick sprites as one', help: 'A click on one of its sprites on the map picks all of them (select this node in the Scene panel to pick single ones)' },
]

const SPRITE_PROPS: NodeProp[] = [
  zProp('Sprite z-index', 'Draw order among the sprites next to it; higher draws on top'),
  opacityProp('Sprite opacity'),
  { key: 'flipX', label: 'Flip X', kind: 'boolean', default: false, omitDefault: true, section: 'transform', custom: true, ariaLabel: 'Flip horizontally' },
  { key: 'flipY', label: 'Flip Y', kind: 'boolean', default: false, omitDefault: true, section: 'transform', custom: true, ariaLabel: 'Flip vertically' },
  { key: 'originX', label: 'Origin X', kind: 'number', default: 0.5, min: 0, max: 1, step: 0.05, omitDefault: true, section: 'transform', custom: true, ariaLabel: 'Origin X', help: 'Where on the picture its anchor sits, as fractions of its size' },
  { key: 'originY', label: 'Origin Y', kind: 'number', default: 1, min: 0, max: 1, step: 0.05, omitDefault: true, section: 'transform', custom: true, ariaLabel: 'Origin Y', help: 'Where on the picture its anchor sits, as fractions of its size' },
  { key: 'scale', label: 'Scale', kind: 'number', default: 1, min: 0.05, max: 32, step: 0.05, omitDefault: true, custom: true, ariaLabel: 'Sprite scale', help: 'Size of the picture; the corner handles on the map resize it' },
]

const INSTANCE_PROPS: NodeProp[] = [
  {
    key: 'editable',
    label: 'Editable children',
    kind: 'boolean',
    default: false,
    omitDefault: true,
    ariaLabel: 'Editable children',
    help: "Shows the scene's nodes under the instance so they can be selected and changed here; each change is kept as an override on this instance and the scene itself stays as it is.",
  },
]

/** One entry per built-in node type; data only. */
export const NODE_TYPES: Record<SceneNodeType, NodeTypeInfo> = {
  group: info('group', 'Node', 'An anchor you place on the map; holds other nodes and components (add an Area with a CollisionShape to make it trigger events). Its z, opacity, look and y-sort pass down to what is inside', 'circle-dot', '#60a5fa', true, 'scene', true, true, NODE_PROPS),
  tile: info('tile', 'TileMap', 'Tiles painted from a tileset', 'grid-2x2', '#cbd5e1', true, 'drawing', true, true, LAYER_Z),
  terrain: info('terrain', 'Terrain', 'Water, ice and other ground kinds the game reads (one per map)', 'droplet', '#60a5fa', false, 'drawing', true, false, LAYER_Z),
  encounters: info('encounters', 'Encounters', 'Where wild encounters happen (one per map)', 'leaf', '#4ade80', false, 'drawing', true, false, LAYER_Z),
  objects: info('objects', 'Objects Layer', 'Kept for old maps', 'box', '#fbbf24', false, 'drawing', true, false, LAYER_Z),
  picture: info('picture', 'Sprite', 'A picture or the first frame of a sprite, placed anywhere', 'image', '#a78bfa', true, 'drawing', true, true, SPRITE_PROPS),
  look: info('look', 'Look', 'Colour grading and drop shadow of its parent (and of what is inside a Node)', 'palette', '#f472b6', false, 'drawing'),
  collision: info('collision', 'StaticBody', "The map's collision: painted tiles and shapes the player cannot cross", 'brick-wall', '#f87171', true, 'collision', true),
  collisionTiles: info('collisionTiles', 'Collision Tiles', 'A named set of the painted collision tiles', 'grid-3x3', '#fca5a5', false, 'collision'),
  collisionShape: info('collisionShape', 'CollisionShape', 'A polygon, a line or a box', 'pentagon', '#fca5a5', false, 'collision'),
  entity: info('entity', 'Node', 'A Node with components: a character, object or trigger', 'circle-dot', '#60a5fa', true, 'entity', true, true, NODE_PROPS),
  animatedSprite: info('animatedSprite', 'AnimatedSprite', 'What the entity looks like: a sprite asset and its animations', 'clapperboard', '#c084fc', false, 'component'),
  body: info('body', 'StaticBody', 'Makes the entity solid: nothing walks through its shape', 'brick-wall', '#f87171', true, 'component'),
  instance: info('instance', 'Instance', 'A placed copy of a scene: it keeps only what you change; editing the scene updates every instance', 'package', '#2dd4bf', false, 'scene', true, false, INSTANCE_PROPS),
  area: info('area', 'Area', "Where the entity's events trigger and its body signals come from: painted tiles and shapes, like a StaticBody (a Node can have several)", 'scan', '#38bdf8', true, 'component'),
  plugin: info('plugin', 'Plugin Node', 'A node a plugin adds: it becomes a component of its entity', 'puzzle', '#a3a3a3', false, 'component'),
}

// ── plugin node types ──────────────────────────────────────────────────────────────────────────────

/** Where a plugin node may sit unless its plugin says otherwise. */
export const DEFAULT_PLUGIN_NODE_PARENTS: readonly SceneNodeType[] = ['group', 'entity']

/** The info of a plugin node type (`plugin` = the manifest's id). */
export function pluginNodeInfo(def: PluginNodeTypeDef, plugin: string): NodeTypeInfo {
  return {
    ...NODE_TYPES.plugin,
    label: def.label,
    description: def.description,
    icon: def.icon,
    accent: def.accent,
    props: def.props.map((p) => ({ ...p, ...(p.default === undefined && Object.hasOwn(def.defaults, p.key) ? { default: def.defaults[p.key] } : {}) })),
    kind: def.kind,
    plugin,
    defaults: def.defaults,
    parents: def.parents ?? DEFAULT_PLUGIN_NODE_PARENTS,
  }
}

/** Every plugin node type of the manifests, with its plugin. */
export function pluginNodeTypes(manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): NodeTypeInfo[] {
  return manifests.flatMap((m) => (m.nodeTypes ?? []).map((def) => pluginNodeInfo(def, m.id)))
}

/**
 * The one lookup: a built-in node type (`group`, `picture`...) or a plugin node kind (`creatures.trainerTeam`). Undefined
 * for a kind of a plugin that is not installed (`nodeInfoOf` falls back to the generic plugin entry then).
 */
export function nodeTypeInfo(typeOrKind: string, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): NodeTypeInfo | undefined {
  if (Object.hasOwn(NODE_TYPES, typeOrKind)) return NODE_TYPES[typeOrKind as SceneNodeType]
  if (!typeOrKind.includes('.')) return undefined
  return pluginNodeTypes(manifests).find((t) => t.kind === typeOrKind)
}

/** What a node is as the editor lists it: its type's info, or its plugin kind's for a plugin node. */
export function nodeInfoOf(node: { type: SceneNodeType; kind?: string }, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): NodeTypeInfo {
  if (node.type === 'plugin' && typeof node.kind === 'string') return nodeTypeInfo(node.kind, manifests) ?? NODE_TYPES.plugin
  return NODE_TYPES[node.type]
}

/** The plugin a node kind belongs to (`creatures` for `creatures.trainerTeam`). */
export function pluginOfNodeKind(kind: string): string | undefined {
  const dot = kind.indexOf('.')
  return dot > 0 ? kind.slice(0, dot) : undefined
}

/** A new plugin node's props: its type's defaults (a fresh copy). */
export function pluginNodeDefaults(kind: string, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): Record<string, unknown> {
  const defaults = nodeTypeInfo(kind, manifests)?.defaults ?? {}
  return JSON.parse(JSON.stringify(defaults)) as Record<string, unknown>
}
