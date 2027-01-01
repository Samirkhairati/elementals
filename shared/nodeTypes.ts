// The node type registry: everything the editor and the exporter know about each kind of node in one table. Per type: its
// label, description, icon, colour, where the Add Child Node menu lists it, which common inspector sections apply and its
// PROPERTY SCHEMA (`props`): the fields kept on the node itself, as the same `FieldDef` the component registry and plugin
// collections use. The Properties panel builds a node's own fields from it; custom editors stay for what a form cannot say
// (position and rotation with carry, the origin picker, looks, the sprite picker, events, terrain kinds, signals, variables).
// Only what draws or has a shape is a node: components (core and plugin ones, shared/plugins/components.ts) are not here.
//
// `NODE_TYPES` (also exported from sceneTree.ts) is the table. Pure: no DOM or Node imports, no enums; the scene tree types are
// imported as types only.

import type { FieldDef } from './engine/types.ts'
import type { SceneNodeType } from './sceneTree.ts'
import { pluginLayerType } from './plugins/layers.ts'
import { pluginNodeType } from './plugins/pluginNodes.ts'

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
  /** How it works: the (i) of its header in the Properties panel, the Add Child Node menu and docs/node-reference.md. */
  help: string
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
}

const section = (drawing: boolean, look: boolean) => ({ node: true, drawing, look })

/** How each node type works, in a few sentences (docs/node-reference.md is generated from these). */
const NODE_HELP: Record<SceneNodeType, string> = {
  group:
    'Moving or turning it carries what it holds (Alt: only its anchor). Give it components in the Properties panel (Movement, Sight, Event, a Script...) and it becomes an entity; children of type AnimatedSprite, StaticBody or Area give it a look and a shape. YSort sorts what it holds by their feet.',
  tile: 'Godot\'s TileMapLayer. Paint it from the TileMap panel: Tiles (pick tiles and their alternatives), Patterns (saved stamps) or Terrains (the brush picks the joining tiles). What a tile is (its collision, ground kind and other custom data, animation, size) is set once on the tile in Database › Tilesets and holds wherever it is painted. Its cells are 32 px, or 16 or 8 px for finer tiles in the same map (Cell size in the top toolbar and in Properties › TileMap). Its z adds to the z of the Nodes above it; Y Sort sorts its tiles with the characters.',
  terrain: 'Old: ground kinds painted on a layer of their own. Ground kinds are now set on the tiles (the ground custom data in Database › Tilesets), so any TileMapLayer gives them; its row menu Move kinds to the tiles moves them there. Old maps keep working.',
  pluginLayer: 'Painted like a TileMap; the plugin reads its cells. Left out of the export while its plugin is off.',
  pluginNode: 'Its box (in pixels, bottom-centred on its anchor) and its fields come from the plugin; the game part of the plugin makes it after the map loads. Inside an entity it travels with it. Left out of the export while its plugin is off.',
  objects: 'An old layer kind, kept so old maps open. Use Nodes and Sprites instead.',
  picture: 'Crops are regions of the one shared picture, never copies. Lock pictures to their layer (top toolbar) picks a sprite on the canvas only while its own Node is active; a Node with Pick as one is picked whole.',
  scatter: 'Paint its area with the brush or draw it with the shape tools, then set in the Properties panel what grows there, how close, how it is laid out, how the wind moves it and what happens when somebody walks through. The plants are worked out from the seed: the same map always grows the same ones, and painting one corner does not move the others. A special tree with an event of its own is a scene, not a plant.',
  look: 'One per TileMap, Sprite, Node or map. In a Node or at the top of the map it reaches the rows above it and leaves the ones below it alone: drag it to the bottom to grade everything. Profiles (project looks) switch all looks at once.',
  collision: 'Paint tiles or draw shapes (+ Tiles / + Shape / + Rect in the Collision panel). Every StaticBody of the map exports into the one collision layer the game reads.',
  collisionTiles: 'Painting with the collision tools puts cells into the picked set.',
  collisionShape: 'Edit its points with Edit points, draw it with the Pen or the Rectangle tool. A closed polygon blocks its inside; an open line blocks crossing it.',
  entity: 'Its components are in the Properties panel; its AnimatedSprite, StaticBody and Areas are child nodes. Transform is its anchor: the bottom-centre of its tile.',
  animatedSprite: 'Pick a character of the database; it plays the clip of its facing and what Movement or events ask for.',
  body: 'Needs a CollisionShape (or the default one-tile box). A body stops movement and gives On Bump; it never triggers On Enter or On Interact (that is an Area).',
  instance: 'Editable children shows the scene\'s nodes so you can change them here (each change is an override, with a revert arrow). Save Branch as Scene / Update Scene are in the row menu.',
  area: 'Interact, Enter, Exit, While Inside and Near only see Areas: without one those event nodes never fire. Paint its tiles or give it shapes with the collision tools while it is picked; it sends body_entered / area_entered signals.',
}
const info = (type: SceneNodeType, label: string, description: string, icon: string, accent: string, container: boolean, category: NodeCategory, drawing = false, look = false, props: NodeProp[] = []): NodeTypeInfo => ({
  type,
  label,
  description,
  help: NODE_HELP[type],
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
  opacityProp('Node opacity', 'Multiplies the opacity of the sprites and TileMaps inside (1 = opaque)'),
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
  tile: info('tile', 'TileMapLayer', 'Tiles painted from the tilesets', 'grid-2x2', '#cbd5e1', true, 'drawing', true, true, [
    ...LAYER_Z,
    opacityProp('TileMap opacity', 'How opaque its tiles are (1 = opaque); it multiplies with the opacity of the Nodes above it'),
    { key: 'ySort', label: 'Y Sort', kind: 'boolean', default: false, omitDefault: true, ariaLabel: 'TileMap y-sort', help: 'Its tiles sort with the characters by their feet (each tile\'s y-sort origin), so you walk behind tall trees and houses' },
    { key: 'collisionEnabled', label: 'Collision', kind: 'boolean', default: true, omitDefault: true, ariaLabel: 'TileMap collision', help: 'The collision set on its tiles in the tileset (Database › Tilesets) blocks the player; off = its tiles are only drawn' },
  ]),
  terrain: info('terrain', 'Terrain', 'Water, ice and other ground kinds the game reads (one per map)', 'droplet', '#60a5fa', false, 'drawing', true, false, LAYER_Z),
  pluginLayer: info('pluginLayer', 'Plugin layer', 'A map layer a plugin reads: painted tiles (one of each kind per map)', 'puzzle', '#a3a3a3', false, 'drawing', true, false, LAYER_Z),
  pluginNode: info('pluginNode', 'Plugin node', 'A node of a type a plugin adds: a box on the map with settings of its own', 'puzzle', '#a3a3a3', false, 'scene'),
  objects: info('objects', 'Objects Layer', 'Kept for old maps', 'box', '#fbbf24', false, 'drawing', true, false, LAYER_Z),
  picture: info('picture', 'Sprite', 'A picture or the first frame of a sprite, placed anywhere', 'image', '#a78bfa', true, 'drawing', true, true, SPRITE_PROPS),
  scatter: info('scatter', 'Scatter', 'Scatters grass, flowers, trees or any picture over an area you paint or draw', 'sprout', '#a3e635', true, 'drawing', true, false, [
    ...LAYER_Z,
    opacityProp('Scatter opacity'),
  ]),
  look: info('look', 'Look', 'Colour grading and drop shadow: of the TileMap or Sprite it is in, or of the rows above it in a Node or the map', 'palette', '#f472b6', false, 'drawing'),
  collision: info('collision', 'StaticBody', "The map's collision: painted tiles and shapes the player cannot cross", 'brick-wall', '#f87171', true, 'collision', true),
  collisionTiles: info('collisionTiles', 'Collision Tiles', 'A named set of the painted collision tiles', 'grid-3x3', '#fca5a5', false, 'collision'),
  collisionShape: info('collisionShape', 'CollisionShape', 'A polygon, a line or a box', 'pentagon', '#fca5a5', false, 'collision'),
  entity: info('entity', 'Node', 'A Node with components: a character, object or trigger', 'circle-dot', '#60a5fa', true, 'entity', true, true, NODE_PROPS),
  animatedSprite: info('animatedSprite', 'AnimatedSprite', 'What the entity looks like: a sprite asset and its animations', 'clapperboard', '#c084fc', false, 'component'),
  body: info('body', 'StaticBody', 'Makes the entity solid: nothing walks through its shape', 'brick-wall', '#f87171', true, 'component'),
  instance: info('instance', 'Instance', 'A placed copy of a scene: it keeps only what you change; editing the scene updates every instance', 'package', '#2dd4bf', false, 'scene', true, false, INSTANCE_PROPS),
  area: info('area', 'Area', "Where the entity's events trigger and its body signals come from: painted tiles and shapes, like a StaticBody (a Node can have several)", 'scan', '#38bdf8', true, 'component'),
}

/** The info of a built-in node type; undefined for anything else. */
export function nodeTypeInfo(type: string): NodeTypeInfo | undefined {
  return Object.hasOwn(NODE_TYPES, type) ? NODE_TYPES[type as SceneNodeType] : undefined
}

const pluginLayerInfos = new Map<string, NodeTypeInfo>()

/** The info of a plugin's map layer (`creatures.encounters`): its plugin's label, icon and colour; the generic entry when none is installed. */
export function pluginLayerInfo(kind: string): NodeTypeInfo {
  let hit = pluginLayerInfos.get(kind)
  if (!hit) {
    const def = pluginLayerType(kind)
    hit = def ? { ...NODE_TYPES.pluginLayer, label: def.label, description: def.description, help: def.help ?? NODE_TYPES.pluginLayer.help, icon: def.icon, accent: def.accent } : NODE_TYPES.pluginLayer
    pluginLayerInfos.set(kind, hit)
  }
  return hit
}

const pluginNodeInfos = new Map<string, NodeTypeInfo>()

/** The info of a plugin's node type (`weather.rain`): its plugin's label, icon and colour; the generic entry when none is installed. */
export function pluginNodeInfo(kind: string): NodeTypeInfo {
  let hit = pluginNodeInfos.get(kind)
  if (!hit) {
    const def = pluginNodeType(kind)
    hit = def ? { ...NODE_TYPES.pluginNode, label: def.label, description: def.description, help: def.help ?? NODE_TYPES.pluginNode.help, icon: def.icon, accent: def.accent } : NODE_TYPES.pluginNode
    pluginNodeInfos.set(kind, hit)
  }
  return hit
}

/** What a node is as the editor lists it (a plugin layer or node by its kind). */
export const nodeInfoOf = (node: { type: SceneNodeType; kind?: string }): NodeTypeInfo =>
  node.type === 'pluginLayer' && typeof node.kind === 'string'
    ? pluginLayerInfo(node.kind)
    : node.type === 'pluginNode' && typeof node.kind === 'string'
      ? pluginNodeInfo(node.kind)
      : NODE_TYPES[node.type]
