// Component schemas (labels, defaults, form fields), default/normalise helpers and entity cloning.

import type {
  Command,
  ComparisonOp,
  ComponentPropsMap,
  ComponentSchema,
  ComponentType,
  Condition,
  PluginCondition,
  EngineEntity,
  EventState,
  EventProps,
  FieldDef,
  StateAppearance,
} from './types.ts';
import { COMPARISON_OPS, SELF_SWITCH_KEYS, isFacing } from './constants.ts';
import { upgradeLegacyTrigger } from './triggers.ts';
import { cloneGraph, commandsToGraph, createStateGraph, normalizeGraph } from './graph.ts';
import { isLegacyTriggerState, triggerToEventNode } from './eventNodes.ts';
import { deterministicId, newId } from './ids.ts';
import { cloneJson, isRecord } from './util.ts';
import { cleanPoints, minPoints } from '../collisionShapes.ts';
import { cleanTriggerAreas } from './triggerAreas.ts';
import { CAMERA_LAG_MAX, CAMERA_OFFSET_MAX, CAMERA_ZOOM_MAX, CAMERA_ZOOM_MIN, DEFAULT_CAMERA } from './camera.ts';
import { DEFAULT_SHADOW_BODY, SHADOW_BODY_HEIGHT_MAX, SHADOW_BODY_OFFSET_MAX, SHADOW_BODY_SIZE_MAX } from './shadowBody.ts';
import { CLOUD_SIZE_MAX, DEFAULT_LIGHT, LIGHT_HEIGHT_PX_MAX, LIGHT_OFFSET_MAX, LIGHT_RADIUS_MAX, lightWithProfiles, RAY_COUNT_MAX, RAY_HEIGHT_MAX, RAY_HEIGHT_MIN, RAY_OFFSET_MAX, RAY_THICKNESS_MAX } from './light.ts';
import { BRIDGE_LEVEL_MAX, CLIMB_SPEED_MAX, CLIMB_SPEED_MIN, DEFAULT_BRIDGE, DEFAULT_CLIMB_WALL, TRAVERSAL_BOX_MAX } from './traversal.ts';
import { DEFAULT_SIGHT, SIGHT_OFFSET_MAX, SIGHT_RANGE_MAX, SIGHT_RANGE_MIN, SIGHT_SPREAD_MAX, SIGHT_WIDTH_MAX, normalizeSight } from './sight.ts';
import { DEFAULT_SOUND, DEFAULT_SOUND_ZONE, SOUND_OFFSET_MAX, SOUND_RADIUS_MAX } from './sound.ts';
import { ECHO_KINDS, ECHO_LABELS, SOUND_VOLUME_MAX } from '../audio.ts';
import { coerceVarValue, isVarScope, isVarType, normalizeVarRef, opsOfType } from './variables.ts';
import { isPluginController } from '../plugins/controllers.ts';

export const COMPONENT_TYPES = ['Transform', 'Sprite', 'Collider', 'Area', 'Movement', 'Sight', 'Event', 'Script', 'Camera', 'ShadowBody', 'Light', 'ClimbWall', 'Bridge', 'Sound', 'SoundZone'] as const satisfies readonly ComponentType[];

export function isComponentType(value: unknown): value is ComponentType {
  return typeof value === 'string' && (COMPONENT_TYPES as readonly string[]).includes(value);
}

// ── event defaults ──────────────────────────────────────────────────────────────────────────────

/** A new state: no conditions, and a graph holding one event node (`type`, default On Interact). */
export function createDefaultEventState(name = 'State 1', type?: string): EventState {
  return {
    id: newId(),
    name,
    conditions: [],
    graph: createStateGraph(newId, type),
    solid: null,
    appearance: {},
  };
}

/** One state whose graph starts from an On Interact node. */
export function createDefaultEventProps(): EventProps {
  return { states: [createDefaultEventState()] };
}

// ── schemas ─────────────────────────────────────────────────────────────────────────────────────

const BRIDGE_EDGE_OPTIONS = [
  { label: 'End (get on and off)', value: 'end' },
  { label: 'Rail (stops you)', value: 'rail' },
  { label: 'Drop (jump down)', value: 'drop' },
];

export const COMPONENT_SCHEMAS: Record<ComponentType, ComponentSchema> = {
  ClimbWall: {
    type: 'ClimbWall',
    label: 'Climbable Wall',
    description: 'A wall characters climb in one go. Its box is the climb: they start at one edge and get off past the other.',
    icon: 'mountain',
    accent: 'violet',
    category: 'behavior',
    singleton: true,
    defaultProps: { ...DEFAULT_CLIMB_WALL },
    fields: [
      { key: 'way', label: 'Climb', kind: 'select', options: [{ label: 'Up', value: 'up' }, { label: 'Down', value: 'down' }, { label: 'Both', value: 'both' }], help: 'The box is a wall from every other side.' },
      { key: 'start', label: 'Starts when', kind: 'select', options: [{ label: 'Walk into it', value: 'walk' }, { label: 'Press action', value: 'action' }], help: 'Press action: the player stands in front of it and presses the action key. Other characters always start by walking into it.' },
      { key: 'clip', label: 'Animation', kind: 'text', help: "The animation of the character that plays. Automatic: its climb.walk binding (Database > Characters), else its walk." },
      { key: 'speed', label: 'Speed', kind: 'number', unit: 'px/s', min: CLIMB_SPEED_MIN, max: CLIMB_SPEED_MAX, step: 5, help: 'How fast they climb. A tile is 32 px.' },
      { key: 'needs', label: 'Needs', kind: 'switch', help: 'A switch that must be on (climbing shoes, a badge). None: anyone can climb it.' },
      { key: 'otherwise', label: 'Otherwise say', kind: 'textarea', placeholder: 'It looks climbable...', help: 'What the player reads when they try and the switch is off. Empty: it is just a wall.' },
      { key: 'width', label: 'Width', kind: 'number', unit: 'px', min: 8, max: TRAVERSAL_BOX_MAX, step: 1, help: 'With the node selected, drag the handles of its box on the map.' },
      { key: 'height', label: 'Height', kind: 'number', unit: 'px', min: 8, max: TRAVERSAL_BOX_MAX, step: 1 },
      { key: 'offsetX', label: 'Offset X', kind: 'number', unit: 'px', step: 0.5, help: 'The box is bottom-centred on the anchor, then shifted.' },
      { key: 'offsetY', label: 'Offset Y', kind: 'number', unit: 'px', step: 1 },
    ],
  },
  Bridge: {
    type: 'Bridge',
    label: 'Bridge',
    description: 'A deck characters walk over and under. What is inside this node (its art, people, StaticBodies) is on the bridge.',
    icon: 'waypoints',
    accent: 'sky',
    category: 'behavior',
    singleton: true,
    defaultProps: { ...DEFAULT_BRIDGE },
    fields: [
      { key: 'left', label: 'Left', kind: 'select', options: BRIDGE_EDGE_OPTIONS },
      { key: 'right', label: 'Right', kind: 'select', options: BRIDGE_EDGE_OPTIONS },
      { key: 'top', label: 'Top', kind: 'select', options: BRIDGE_EDGE_OPTIONS },
      { key: 'bottom', label: 'Bottom', kind: 'select', options: BRIDGE_EDGE_OPTIONS },
      { key: 'level', label: 'Height', kind: 'number', min: 1, max: BRIDGE_LEVEL_MAX, step: 1, help: '1 for a bridge over the ground. Give one that passes over another bridge a bigger number.' },
      { key: 'width', label: 'Width', kind: 'number', unit: 'px', min: 8, max: TRAVERSAL_BOX_MAX, step: 1, help: 'With the node selected, drag the handles of its box on the map.' },
      { key: 'height', label: 'Height', kind: 'number', unit: 'px', min: 8, max: TRAVERSAL_BOX_MAX, step: 1 },
      { key: 'offsetX', label: 'Offset X', kind: 'number', unit: 'px', step: 0.5, help: 'The box is bottom-centred on the anchor, then shifted.' },
      { key: 'offsetY', label: 'Offset Y', kind: 'number', unit: 'px', step: 1 },
    ],
  },
  Transform: {
    type: 'Transform',
    label: 'Transform',
    description: 'Where the entity stands on the map and what draws on top of what.',
    icon: 'move',
    accent: 'slate',
    category: 'core',
    singleton: true,
    required: true,
    defaultProps: { x: 0, y: 0, depth: 20, free: false },
    fields: [
      { key: 'x', label: 'Position X', kind: 'number', unit: 'px', step: 16, help: 'Anchor: the bottom-centre of the entity\'s tile.' },
      { key: 'y', label: 'Position Y', kind: 'number', unit: 'px', step: 16, help: 'Anchor: the bottom edge of the entity\'s tile.' },
      { key: 'depth', label: 'Depth', kind: 'number', min: 0, max: 999, step: 1, help: 'Draw layer; higher draws on top, and inside a layer whoever stands lower on the map draws on top. New entities start at 20 (characters); objects 10, flat triggers 5.' },
      { key: 'free', label: 'Off the tile grid', kind: 'boolean', help: 'Set by the editor from the position, not chosen: on when the anchor is off the 32px tile grid. The game then keeps the entity on its pixel position instead of snapping it to a tile.' },
    ],
  },
  Sprite: {
    type: 'Sprite',
    label: 'Sprite',
    description: 'What the entity looks like. Pick a sprite asset; characters animate automatically.',
    icon: 'image',
    accent: 'violet',
    category: 'visual',
    singleton: true,
    defaultProps: {
      asset: '',
      facing: 'down',
      animation: '',
      animSpeed: 1,
      frame: 0,
      offsetX: 0,
      offsetY: 0,
      scale: 1,
      flipX: false,
      tint: '',
      opacity: 1,
      visible: true,
    },
    fields: [
      { key: 'asset', label: 'Sprite asset', kind: 'sprite', help: 'Empty means no graphic.' },
      { key: 'facing', label: 'Facing', kind: 'facing', help: 'Idle direction; for characters this picks the sheet row.' },
      { key: 'animation', label: 'Animation', kind: 'text', placeholder: 'automatic', help: 'Characters: leave empty for automatic walk/idle. Objects: an animation name from the asset (loops); empty shows the static frame.' },
      { key: 'animSpeed', label: 'Animation speed', kind: 'number', min: 0, max: 8, step: 0.25, unit: '×', help: '1 plays animations at the speed set in the sprite asset; 2 is twice as fast, 0 freezes them.' },
      { key: 'frame', label: 'Frame', kind: 'number', min: 0, step: 1, help: 'Static frame index when no animation plays.' },
      { key: 'offsetX', label: 'Offset X', kind: 'number', unit: 'px', step: 1, help: 'Shifts the graphic from the anchor.' },
      { key: 'offsetY', label: 'Offset Y', kind: 'number', unit: 'px', step: 1 },
      { key: 'scale', label: 'Scale', kind: 'number', min: 0.1, max: 8, step: 0.25 },
      { key: 'flipX', label: 'Flip horizontally', kind: 'boolean' },
      { key: 'tint', label: 'Tint', kind: 'color', help: 'Empty for no tint.' },
      { key: 'opacity', label: 'Opacity', kind: 'number', min: 0, max: 1, step: 0.05 },
      { key: 'visible', label: 'Visible', kind: 'boolean' },
    ],
  },
  Collider: {
    type: 'Collider',
    label: 'Collider',
    description: 'The space the entity occupies, or the area an event reacts in.',
    icon: 'box-select',
    accent: 'amber',
    category: 'physics',
    singleton: true,
    defaultProps: { width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: true },
    fields: [
      { key: 'width', label: 'Width', kind: 'number', unit: 'px', min: 1, max: 4096, step: 1 },
      { key: 'height', label: 'Height', kind: 'number', unit: 'px', min: 1, max: 4096, step: 1 },
      // Half pixels: the box is centred on the anchor, so an odd width needs a half-pixel offset to put its edges on whole pixels.
      { key: 'offsetX', label: 'Offset X', kind: 'number', unit: 'px', step: 0.5, help: 'The box is bottom-centred on the anchor, then shifted.' },
      { key: 'offsetY', label: 'Offset Y', kind: 'number', unit: 'px', step: 1 },
      { key: 'isSolid', label: 'Solid', kind: 'boolean', help: 'A body blocks movement. Events never use it: they use the Areas.' },
    ],
  },
  Area: {
    type: 'Area',
    label: 'Area',
    description: 'Where the entity detects others: who steps in or out, who presses the action key at it.',
    icon: 'scan',
    accent: 'emerald',
    category: 'physics',
    singleton: true,
    defaultProps: { width: 32, height: 32, offsetX: 0, offsetY: 0 },
    fields: [
      { key: 'width', label: 'Width', kind: 'number', unit: 'px', min: 1, max: 4096, step: 1 },
      { key: 'height', label: 'Height', kind: 'number', unit: 'px', min: 1, max: 4096, step: 1 },
      { key: 'offsetX', label: 'Offset X', kind: 'number', unit: 'px', step: 0.5, help: 'The box is bottom-centred on the anchor, then shifted.' },
      { key: 'offsetY', label: 'Offset Y', kind: 'number', unit: 'px', step: 1 },
    ],
  },
  Movement: {
    type: 'Movement',
    label: 'Movement',
    description: 'Whether the entity moves and who drives it: nobody, the player, a wander AI, a patrol path, following someone, or a platform that carries what stands on it.',
    icon: 'footprints',
    accent: 'emerald',
    category: 'behavior',
    singleton: true,
    defaultProps: { controller: 'none', speed: 100, canRun: true, wanderRadius: 3, wanderInterval: 4000, path: [], pathMode: 'loop', pathWait: 1000, followTarget: '', followDistance: 1, platformAuto: true, opensTiles: true, duringEvents: false },
    fields: [
      {
        key: 'controller',
        label: 'Controller',
        kind: 'select',
        options: [
          { label: 'None (stands still)', value: 'none' },
          { label: 'Player (keyboard / touch)', value: 'player' },
          { label: 'Wander (random walk)', value: 'wander' },
          { label: 'Patrol (walks a path)', value: 'patrol' },
          { label: 'Follow (the player or a node)', value: 'follow' },
          { label: 'Platform (carries what stands on it)', value: 'platform' },
        ],
        help: 'Who decides where this entity goes.',
      },
      { key: 'speed', label: 'Speed', kind: 'number', unit: 'px/s', min: 10, max: 500, step: 10, help: 'Walking speed.' },
      { key: 'canRun', label: 'Can run', kind: 'boolean', help: 'Allow running with the run key.', visibleWhen: { key: 'controller', in: ['player'] } },
      { key: 'wanderRadius', label: 'Wander radius', kind: 'number', unit: 'tiles', min: 1, max: 20, step: 1, help: 'How far it may roam from where it was placed.', visibleWhen: { key: 'controller', in: ['wander'] } },
      { key: 'wanderInterval', label: 'Wander interval', kind: 'number', unit: 'ms', min: 500, max: 30000, step: 500, help: 'Pause between wander steps.', visibleWhen: { key: 'controller', in: ['wander'] } },
      {
        key: 'pathMode',
        label: 'Path',
        kind: 'select',
        options: [
          { label: 'Loop (back to the start)', value: 'loop' },
          { label: 'Ping-pong (the way it came)', value: 'pingpong' },
        ],
        help: 'What it does after the last point.',
        visibleWhen: { key: 'controller', in: ['patrol', 'platform'] },
      },
      { key: 'pathWait', label: 'Wait at points', kind: 'number', unit: 'ms', min: 0, max: 30000, step: 250, help: 'How long it stands at each point.', visibleWhen: { key: 'controller', in: ['patrol', 'platform'] } },
      { key: 'platformAuto', label: 'Moves by itself', kind: 'boolean', help: 'On: it walks its path on its own. Off: it stays until a Move Route moves it (an elevator an event calls).', visibleWhen: { key: 'controller', in: ['platform'] } },
      { key: 'opensTiles', label: 'Opens its tiles', kind: 'boolean', help: 'While it stands still, the tiles of its Area can be walked on even where the map blocks them (a bridge over water, an elevator floor over a shaft).', visibleWhen: { key: 'controller', in: ['platform'] } },
      { key: 'followTarget', label: 'Follows', kind: 'text', help: 'Empty = the player; else the name (or id) of a node on the map.', visibleWhen: { key: 'controller', in: ['follow'] } },
      { key: 'followDistance', label: 'Distance', kind: 'number', unit: 'tiles', min: 1, max: 10, step: 1, help: 'How many tiles it stays behind.', visibleWhen: { key: 'controller', in: ['follow'] } },
      { key: 'duringEvents', label: 'Moves during events', kind: 'boolean', help: 'Off: it stands still while an event that locks the player runs (a dialogue, a cutscene), like every NPC. On: it keeps wandering, patrolling or following (a guard on its round while the camera watches it).', visibleWhen: { key: 'controller', in: ['wander', 'patrol', 'follow', 'platform'] } },
    ],
  },
  Sight: {
    type: 'Sight',
    label: 'Sight',
    description: 'Sees a shape in front of it (or behind, beside): how far, how wide, how spread out, from an eye you can move. Sends spotted when someone comes into view and lost when they leave it (On Spotted).',
    icon: 'eye',
    accent: 'amber',
    category: 'behavior',
    singleton: true,
    defaultProps: { ...DEFAULT_SIGHT, directions: [...DEFAULT_SIGHT.directions] },
    fields: [
      { key: 'range', label: 'Range', kind: 'number', unit: 'tiles', min: SIGHT_RANGE_MIN, max: SIGHT_RANGE_MAX, step: 0.5, help: 'How far it sees from the eye. Decimals are fine.' },
      { key: 'width', label: 'Width', kind: 'number', unit: 'tiles', min: 0, max: SIGHT_WIDTH_MAX, step: 0.5, help: 'How wide the beam is at the eye. 1 = one tile wide, like a GBA trainer.' },
      { key: 'spread', label: 'Spread', kind: 'number', unit: 'deg', min: 0, max: SIGHT_SPREAD_MAX, step: 5, help: 'The full angle the beam opens by, further away. 0 = a straight beam; about 90 with width 0 = one tile wider on each side per tile.' },
      { key: 'offsetX', label: 'Eye X', kind: 'number', unit: 'px', min: -SIGHT_OFFSET_MAX, max: SIGHT_OFFSET_MAX, step: 1, help: "Where it looks from, in pixels from the node's anchor. Default: the middle of its tile (0, -16). Drag the dot on the map." },
      { key: 'offsetY', label: 'Eye Y', kind: 'number', unit: 'px', min: -SIGHT_OFFSET_MAX, max: SIGHT_OFFSET_MAX, step: 1, help: 'Up is negative: -16 is the middle of the tile above the anchor.' },
      {
        key: 'directions',
        label: 'Looks',
        kind: 'flags',
        options: [
          { label: 'Front', value: 'front' },
          { label: 'Back', value: 'back' },
          { label: 'Left', value: 'left' },
          { label: 'Right', value: 'right' },
        ],
        help: 'Which ways it looks, relative to the way it faces. Each one is its own beam.',
      },
      {
        key: 'facing',
        label: 'Faces',
        kind: 'select',
        options: [
          { label: 'Its own way (turns with it)', value: 'own' },
          { label: 'Always up', value: 'up' },
          { label: 'Always down', value: 'down' },
          { label: 'Always left', value: 'left' },
          { label: 'Always right', value: 'right' },
        ],
        help: 'What "front" is: the way the node faces, or a fixed way (a camera that never turns).',
      },
      {
        key: 'blockedBy',
        label: 'Blocked by',
        kind: 'select',
        options: [
          { label: 'Walls and bodies', value: 'walls and bodies' },
          { label: 'Walls only', value: 'walls' },
          { label: 'Nothing', value: 'nothing' },
        ],
        help: "What hides someone in view: the map's collision, and other solid things standing in between.",
      },
      {
        key: 'who',
        label: 'Sees',
        kind: 'select',
        options: [
          { label: 'The player', value: 'player' },
          { label: 'Any character (NPC)', value: 'character' },
        ],
        help: 'Who it spots. A character is anything that walks, but never this node itself.',
      },
      { key: 'group', label: 'Group', kind: 'group', help: 'Only nodes in this group are spotted. Empty = anyone the setting above allows.' },
    ],
  },
  Script: {
    type: 'Script',
    label: 'Script',
    description: 'A TypeScript script of the project runs on this node: its lifecycle, methods, signals and graph nodes. Its exported properties appear as fields.',
    icon: 'file-code',
    accent: 'emerald',
    category: 'logic',
    singleton: true,
    defaultProps: { script: '', props: {} },
    fields: [{ key: 'script', label: 'Script', kind: 'text', placeholder: 'e.g. demo/elevator', help: 'The script file below project/scripts, without .ts.' }],
  },
  Camera: {
    type: 'Camera',
    label: 'Camera',
    description: "The game's camera follows this node: where it looks, how close, how fast it catches up and what it may show. Camera commands and scripts switch between cameras.",
    icon: 'video',
    accent: 'sky',
    category: 'visual',
    singleton: true,
    defaultProps: { ...DEFAULT_CAMERA },
    fields: [
      { key: 'current', label: 'Current', kind: 'boolean', help: "On: the map's camera follows this node (the first current Camera of the map; without one, the player). Off: it waits for a Camera Follow command or a script." },
      { key: 'offsetX', label: 'Look X', kind: 'number', unit: 'px', min: -CAMERA_OFFSET_MAX, max: CAMERA_OFFSET_MAX, step: 1, help: "Where it looks, in pixels from the node's anchor." },
      { key: 'offsetY', label: 'Look Y', kind: 'number', unit: 'px', min: -CAMERA_OFFSET_MAX, max: CAMERA_OFFSET_MAX, step: 1, help: 'Up is negative: -24 is the body of a character standing on the anchor.' },
      { key: 'zoom', label: 'Zoom', kind: 'number', unit: 'x', min: CAMERA_ZOOM_MIN, max: CAMERA_ZOOM_MAX, step: 0.25, help: "1 = the game's view; 2 shows half as much, twice as big." },
      { key: 'ownLag', label: 'Own follow lag', kind: 'boolean', help: "Off: it catches up as the game settings say (Camera > Follow lag). On: as fast as the lag below." },
      { key: 'lag', label: 'Follow lag', kind: 'number', unit: 's', min: 0, max: CAMERA_LAG_MAX, step: 0.02, help: 'Seconds it takes to catch up; 0 = locked to the node.', visibleWhen: { key: 'ownLag', in: [true] } },
      {
        key: 'limit',
        label: 'Shows',
        kind: 'select',
        options: [
          { label: 'The whole map', value: 'map' },
          { label: 'A box of tiles', value: 'box' },
        ],
        help: 'What it may show: the map, or a box (a room): it stops scrolling at its edges. With the node selected, drag the handles of the box on the map (the round one moves it); dragging one while it shows the whole map makes it a box.',
      },
      { key: 'limitX', label: 'Box column', kind: 'number', unit: 'tiles', min: -1000, max: 10000, step: 1, visibleWhen: { key: 'limit', in: ['box'] } },
      { key: 'limitY', label: 'Box row', kind: 'number', unit: 'tiles', min: -1000, max: 10000, step: 1, visibleWhen: { key: 'limit', in: ['box'] } },
      { key: 'limitW', label: 'Box width', kind: 'number', unit: 'tiles', min: 0, max: 10000, step: 1, visibleWhen: { key: 'limit', in: ['box'] } },
      { key: 'limitH', label: 'Box height', kind: 'number', unit: 'tiles', min: 0, max: 10000, step: 1, visibleWhen: { key: 'limit', in: ['box'] } },
    ],
  },
  ShadowBody: {
    type: 'ShadowBody',
    label: 'Shadow Body',
    description: 'Throws a shadow by the hour of the day: of an invisible block (also on an empty Node, over a house made of tiles), or of the outline of the node\'s own sprites (a tree, a lamp).',
    icon: 'sun',
    accent: 'amber',
    category: 'visual',
    singleton: true,
    defaultProps: { ...DEFAULT_SHADOW_BODY },
    fields: [
      { key: 'casts', label: 'Casts', kind: 'boolean', help: 'Off: it throws no shadow, but the shadows of other bodies still climb its wall and roof.', visibleWhen: { key: 'shape', in: ['block', 'outline'] } },
      {
        key: 'shape',
        label: 'Shape',
        kind: 'select',
        options: [
          { label: 'Block', value: 'block' },
          { label: 'Sprite outline', value: 'outline' },
          { label: 'Oval', value: 'oval' },
          { label: 'None', value: 'none' },
        ],
        help: 'Block: a box of the sizes below (houses, cliffs). Sprite outline: the shadow has the shape of the sprites in this node, standing upright on the foot (trees, lamps, people). Oval: a soft spot under the foot, the same in any light. None: no shadow at all, also when the light gives every character one.',
      },
      { key: 'width', label: 'Width', kind: 'number', unit: 'px', min: 1, max: SHADOW_BODY_SIZE_MAX, step: 1, help: 'Left to right. With the node selected, drag the handles on the map.', visibleWhen: { key: 'shape', in: ['block', 'oval'] } },
      { key: 'height', label: 'Height', kind: 'number', unit: 'px', min: 0, max: SHADOW_BODY_HEIGHT_MAX, step: 1, help: 'How tall it is: from the foot to the top of the front wall. A taller body throws a longer shadow. On a picture of a house, the wall from the ground to where the roof starts.', visibleWhen: { key: 'shape', in: ['block'] } },
      { key: 'depth', label: 'Depth', kind: 'number', unit: 'px', min: 1, max: SHADOW_BODY_SIZE_MAX, step: 1, help: 'How far back it reaches over the ground. On a picture of a house, how much roof you see above the wall. An oval: from its far edge to its near one.', visibleWhen: { key: 'shape', in: ['block', 'oval'] } },
      {
        key: 'roof',
        label: 'Roof',
        kind: 'select',
        options: [
          { label: 'Flat', value: 'flat' },
          { label: 'Sloped', value: 'slope' },
        ],
        help: 'Sloped: a ridge runs left to right across the middle, so the shadow gets a gable.',
        visibleWhen: { key: 'shape', in: ['block'] },
      },
      { key: 'rise', label: 'Rise', kind: 'number', unit: 'px', min: 0, max: SHADOW_BODY_HEIGHT_MAX, step: 1, help: 'How far the ridge is above the top of the wall.', visibleWhen: { key: 'roof', in: ['slope'] }, hiddenWhen: { key: 'shape', in: ['outline', 'oval', 'none'] } },
      { key: 'offsetX', label: 'Foot X', kind: 'number', unit: 'px', min: -SHADOW_BODY_OFFSET_MAX, max: SHADOW_BODY_OFFSET_MAX, step: 1, help: "Where the middle of its foot stands, in pixels from the node's anchor.", visibleWhen: { key: 'shape', in: ['block', 'oval'] } },
      { key: 'offsetY', label: 'Foot Y', kind: 'number', unit: 'px', min: -SHADOW_BODY_OFFSET_MAX, max: SHADOW_BODY_OFFSET_MAX, step: 1, help: 'Up is negative.', visibleWhen: { key: 'shape', in: ['block', 'outline', 'oval'] } },
      { key: 'darkness', label: 'Darkness', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How dark the oval is.', visibleWhen: { key: 'shape', in: ['oval'] } },
      { key: 'softness', label: 'Softness', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How soft its edge is: 0 sharp, 1 fades from the middle.', visibleWhen: { key: 'shape', in: ['oval'] } },
    ],
  },
  Light: {
    type: 'Light',
    label: 'Light',
    description: 'The sun of the map (shadows, god rays, how bright it is), or a lamp: a point or a cone that shines and throws shadows.',
    icon: 'lightbulb',
    accent: 'amber',
    category: 'visual',
    singleton: true,
    defaultProps: { ...DEFAULT_LIGHT },
    fields: [
      {
        key: 'type',
        label: 'Kind',
        kind: 'select',
        options: [
          { label: 'Sun', value: 'sun' },
          { label: 'Point', value: 'point' },
          { label: 'Cone', value: 'cone' },
        ],
        help: 'Sun: lights the whole map from far away, so it does not matter where its node stands; the first shown one of a map counts. Point: a lamp that shines all around. Cone: a lamp that shines one way (a torch, headlights).',
      },
      { key: 'lit', label: 'Lit', kind: 'boolean', help: 'Off: it gives no light. A street lamp is off by itself and lit in the time profile Night.' },
      { key: 'color', label: 'Colour', kind: 'color', help: 'The colour of its light.' },
      { key: 'strength', label: 'Strength', kind: 'number', min: 0, max: 3, step: 0.01, help: 'How bright it is. It shows best where the map is dark: lower the light level of the Sun node.' },
      { key: 'radius', label: 'Radius', kind: 'number', unit: 'px', min: 8, max: LIGHT_RADIUS_MAX, step: 1, help: 'How far its light reaches over the ground.' },
      { key: 'height', label: 'Height', kind: 'number', unit: 'px', min: 1, max: LIGHT_HEIGHT_PX_MAX, step: 1, help: 'How high the bulb hangs above its foot.' },
      { key: 'direction', label: 'Points at', kind: 'number', unit: '°', min: -360, max: 360, step: 1, help: 'Where the cone points: 0 right, 90 down, 180 left, 270 up.' },
      { key: 'spread', label: 'Opening', kind: 'number', unit: '°', min: 5, max: 360, step: 1, help: 'How wide the cone opens.' },
      { key: 'halo', label: 'Halo', kind: 'number', min: 0, max: 1, step: 0.01, help: 'The glow around the bulb itself.' },
      { key: 'flicker', label: 'Flicker', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How much it flickers, like a flame.' },
      { key: 'flickerSpeed', label: 'Speed', kind: 'number', min: 0.1, max: 5, step: 0.1, help: 'How fast it flickers.' },
      { key: 'offsetX', label: 'Foot X', kind: 'number', unit: 'px', min: -LIGHT_OFFSET_MAX, max: LIGHT_OFFSET_MAX, step: 1, help: "Where the foot of the lamp stands, in pixels from the node's anchor." },
      { key: 'offsetY', label: 'Foot Y', kind: 'number', unit: 'px', min: -LIGHT_OFFSET_MAX, max: LIGHT_OFFSET_MAX, step: 1, help: 'Up is negative.' },
      { key: 'shines', label: 'Sun shines', kind: 'boolean', help: 'Off for maps indoors and caves: no sun and no moon, only the light level below and the lamps.' },
      { key: 'clock', label: 'Follow the clock', kind: 'boolean', help: 'On: the sun stands where the hour of the game puts it (the clock, game.sun.hour). Off: it stands still at an hour of its own.' },
      { key: 'hour', label: 'Hour', kind: 'number', unit: 'h', min: 0, max: 24, step: 0.25, help: 'The hour it stands still at. Before noon shadows fall to the left, after it to the right.' },
      { key: 'maxLength', label: 'Shadow length', kind: 'number', min: 0.2, max: 4, step: 0.05, help: 'How long shadows get, times the height of what throws them: the sun\'s when it is low, a lamp\'s at the edge of its light.' },
      { key: 'tilt', label: 'Lean', kind: 'number', min: -1.5, max: 1.5, step: 0.05, help: 'How far shadows fall toward you per pixel of height. Negative: away from you, behind things.' },
      { key: 'characters', label: 'Characters', kind: 'boolean', help: 'The player and every other entity with a sprite of its own throw a shadow, also without a Shadow Body. One with a Shadow Body throws that one (shape None: none at all).' },
      { key: 'sunColor', label: 'Sunlight colour', kind: 'color', help: 'The colour of its light, not of the map (that is Light level › Map tint): the god rays and where they land, sunny patches between clouds, bright edges, mist and dust.' },
      { key: 'level', label: 'Light level', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How bright the map is without any lamp. Lower it for a dim forest or a cave, so rays and lamps stand out.' },
      { key: 'dayColor', label: 'Map tint', kind: 'color', help: 'Colours the whole map. White: the map keeps its own colours.' },
      { key: 'lowGlow', label: 'Low glow', kind: 'number', min: 0, max: 3, step: 0.01, help: 'How much the sun brightens what is near the ground: bushes, logs, the legs of characters, the feet of trees. 0: not at all, 1: up to full light, more: brighter than that. It fades out further up, and does little on a map that is fully light and has no tint.' },
      { key: 'lowHeight', label: 'Glow height', kind: 'number', unit: 'px', min: 4, max: 256, step: 1, help: 'How far up things that light reaches before it fades. Low: only bushes and feet. High: most of a tree. The rays and lit patches reach as high (see Backlight).' },
      { key: 'shadows', label: 'Shadows', kind: 'boolean', help: 'Shadow Bodies and characters near it throw shadows away from it. What sits in the same node as the lamp (its own post) does not.' },
      { key: 'byHeight', label: 'By height', kind: 'boolean', help: 'Off: a shadow grows with the distance from the lamp, whatever the lamp\'s height. On: as in the real world, by the lamp\'s height too: a low lamp throws long shadows, and what is taller than the lamp throws an endless one.' },
      { key: 'darkness', label: 'Darkness', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How dark the shadows are.' },
      { key: 'shadowOver', label: 'Over daylight', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How much the lamp\'s shadows also darken what the sun and other lamps light. Raise it when they hardly show on a bright map. 0: they only take away this lamp\'s own light.' },
      { key: 'softness', label: 'Softness', kind: 'number', min: 0, max: 3, step: 0.05, help: 'How soft the edges are: sharp at the foot, softer the further a shadow falls. 0: sharp everywhere.' },
      { key: 'backlight', label: 'Backlight', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How much trees, houses and characters have the light behind them: the higher up, the less of it they get, and their feet catch what the bright ground throws back. Nothing gets darker than the light level: lower that for dark treetops.' },
      { key: 'rim', label: 'Rim light', kind: 'number', min: 0, max: 1, step: 0.01, help: 'Bright edges on things, on the side the light comes from.' },
      { key: 'rimWidth', label: 'Rim width', kind: 'number', unit: 'px', min: 1, max: 8, step: 1, help: 'How wide the bright edge is.' },
      { key: 'rimBloom', label: 'Rim bloom', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How much the bright edges glow past themselves.' },
      { key: 'rays', label: 'God rays', kind: 'boolean', help: 'Shafts of light in the air. Trees, houses and characters stand in them and cut them off. They show best on a dim map: lower the light level.' },
      { key: 'rayCount', label: 'Count', kind: 'number', min: 1, max: RAY_COUNT_MAX, step: 1, help: 'How many rays there are across one screen (32 tiles).' },
      { key: 'rayThickness', label: 'Thickness', kind: 'number', min: 0.05, max: RAY_THICKNESS_MAX, step: 0.05, help: 'How wide a ray is next to the way to the next one: 0.1 thin threads, 1 they touch, more and they flow together.' },
      { key: 'raySoftness', label: 'Softness', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How soft the edges of a ray are.' },
      { key: 'rayIntensity', label: 'Intensity', kind: 'number', min: 0, max: 3, step: 0.01, help: 'How bright the rays themselves are. The rest of the picture stays as it is.' },
      { key: 'rayHeight', label: 'Height', kind: 'number', unit: 'px', min: RAY_HEIGHT_MIN, max: RAY_HEIGHT_MAX, step: 1, help: 'How high above the ground the rays begin. What is taller stands dark out of them; the lower they begin, the more of them a tree in their way cuts off.' },
      { key: 'rayFollow', label: 'Follow the sun', kind: 'boolean', help: 'On: the rays run in the direction of the sun, along the shadows it throws, and turn with them through the day. Off: a slant of their own.' },
      { key: 'raySlant', label: 'Slant', kind: 'number', min: -3, max: 3, step: 0.05, help: 'Pixels sideways per pixel of height: 0 straight down, positive to the right.' },
      { key: 'rayOffsetX', label: 'Offset X', kind: 'number', unit: 'px', min: -RAY_OFFSET_MAX, max: RAY_OFFSET_MAX, step: 1, help: 'Moves the rays sideways, to put one where you want it: positive to the right.' },
      { key: 'rayOffsetY', label: 'Offset Y', kind: 'number', unit: 'px', min: -RAY_OFFSET_MAX, max: RAY_OFFSET_MAX, step: 1, help: 'Moves the rays down (positive) or up. It shows most when the sun is low and they lie flat.' },
      { key: 'rayBreaks', label: 'Breaks', kind: 'number', min: 0, max: 1, step: 0.01, help: 'Cuts the rays into separate shafts, as if the light came through leaves. 0: unbroken from edge to edge.' },
      { key: 'rayPools', label: 'Pools', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How much a ray brightens the ground and the things it lands on. What has its back to the sun (Backlight) hardly gets any.' },
      { key: 'rayGlow', label: 'Glow', kind: 'number', min: 0, max: 1, step: 0.01, help: 'A soft haze close around each ray.' },
      { key: 'rayAnimate', label: 'Animate', kind: 'boolean', help: 'The rays sway and pulse slowly. Off: they stand still.' },
      { key: 'raySpeed', label: 'Speed', kind: 'number', min: 0.1, max: 5, step: 0.1, help: 'How fast they move.' },
      { key: 'clouds', label: 'Cover', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How much of the sky is clouds. Their soft shadows drift over the ground and up what stands on it, and cut off the god rays. 0: a clear sky.' },
      { key: 'cloudDark', label: 'Darkness', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How dark it is under a cloud, next to the darkness of the other shadows.' },
      { key: 'cloudSun', label: 'Sunny patches', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How much the gaps between the clouds light up, in the colour of the sun.' },
      { key: 'cloudSize', label: 'Size', kind: 'number', unit: 'px', min: 60, max: CLOUD_SIZE_MAX, step: 10, help: 'How big a cloud is.' },
      { key: 'cloudSoftness', label: 'Softness', kind: 'number', min: 0, max: 1, step: 0.01, help: 'How soft their edges are.' },
      { key: 'cloudSpeed', label: 'Speed', kind: 'number', min: 0, max: 5, step: 0.1, help: 'How fast they drift. 0: they stand still.' },
      { key: 'cloudDirection', label: 'Drift to', kind: 'number', unit: '°', min: 0, max: 360, step: 1, help: 'Where the wind blows them: 0 right, 90 down, 180 left, 270 up.' },
      { key: 'mist', label: 'Mist', kind: 'number', min: 0, max: 1, step: 0.01, help: 'Puffs of low fog that drift over the ground. Tall things stand out of it; light and shadow show in it.' },
      { key: 'mistHeight', label: 'Mist height', kind: 'number', unit: 'px', min: 4, max: 400, step: 1, help: 'How high it lies.' },
      { key: 'mistSpeed', label: 'Mist speed', kind: 'number', min: 0, max: 5, step: 0.1, help: 'How fast it drifts.' },
      { key: 'dust', label: 'Dust', kind: 'number', min: 0, max: 1, step: 0.01, help: 'Specks and soft discs that float in the light: bright in god rays and lamp light, faint in the sun, gone in the shade.' },
      { key: 'dustSize', label: 'Dust size', kind: 'number', min: 0.5, max: 4, step: 0.1, help: 'How big they are.' },
      { key: 'dustSpeed', label: 'Dust speed', kind: 'number', min: 0, max: 5, step: 0.1, help: 'How fast they float.' },
    ],
  },
  Sound: {
    type: 'Sound',
    label: 'Sound',
    description: 'A sound that comes from this node: louder the closer the player is, from the left or the right, muffled by walls. A campfire, a river, birds in a tree.',
    icon: 'volume-2',
    accent: 'pink',
    category: 'behavior',
    singleton: true,
    defaultProps: { ...DEFAULT_SOUND },
    fields: [
      { key: 'sound', label: 'Sound', kind: 'sound', help: 'A sound of Database › Audio. One recorded in mono is best: its direction is clear.' },
      { key: 'playing', label: 'Plays by itself', kind: 'boolean', help: 'Off: it is silent until an event (Node Sound) or a script starts it.' },
      {
        key: 'mode',
        label: 'Plays',
        kind: 'select',
        options: [
          { label: 'Endless', value: 'loop' },
          { label: 'Repeats', value: 'repeat' },
          { label: 'Once', value: 'once' },
        ],
        help: 'Endless: it loops (a campfire). Repeats: with a pause after each time (a bird). Once: when the map is entered, or each time it is started.',
      },
      { key: 'wait', label: 'Pause', kind: 'number', unit: 's', min: 0, max: 600, step: 0.5, help: 'How long it is quiet before it plays again.', visibleWhen: { key: 'mode', in: ['repeat'] } },
      { key: 'waitVary', label: 'Up to more', kind: 'number', unit: 's', min: 0, max: 600, step: 0.5, help: 'At random up to this much longer, so it does not sound like a clock.', visibleWhen: { key: 'mode', in: ['repeat'] } },
      { key: 'volume', label: 'Volume', kind: 'number', min: 0, max: SOUND_VOLUME_MAX, step: 0.05, help: "Times the sound's own volume (Database › Audio)." },
      {
        key: 'from',
        label: 'Comes from',
        kind: 'select',
        options: [
          { label: 'A point', value: 'point' },
          { label: 'Its Areas', value: 'area' },
        ],
        help: 'A point: one spot (a fire). The Areas: everywhere in them (a river, a crowd): full volume inside, then fading from their nearest edge. Paint them with Add Child Node › Area.',
      },
      { key: 'inner', label: 'Full within', kind: 'number', unit: 'tiles', min: 0, max: SOUND_RADIUS_MAX, step: 0.25, help: 'Up to this far away it is at full volume. With the node selected, drag the inner circle on the map.' },
      { key: 'outer', label: 'Heard within', kind: 'number', unit: 'tiles', min: 0.5, max: SOUND_RADIUS_MAX, step: 0.25, help: 'Further away than this it is silent. Drag the outer circle on the map.' },
      { key: 'walls', label: 'Muffled by walls', kind: 'boolean', help: "The map's collision between it and the player takes away its high tones and some volume. Off: walls do not matter (thunder, a bell tower)." },
      { key: 'offsetX', label: 'Point X', kind: 'number', unit: 'px', min: -SOUND_OFFSET_MAX, max: SOUND_OFFSET_MAX, step: 1, help: "Where it comes from, in pixels from the node's anchor.", visibleWhen: { key: 'from', in: ['point'] } },
      { key: 'offsetY', label: 'Point Y', kind: 'number', unit: 'px', min: -SOUND_OFFSET_MAX, max: SOUND_OFFSET_MAX, step: 1, help: 'Up is negative.', visibleWhen: { key: 'from', in: ['point'] } },
    ],
  },
  SoundZone: {
    type: 'SoundZone',
    label: 'Sound Zone',
    description: "How it sounds while the player is in this node's Areas: echo, muffled as under water, music or ambience of its own.",
    icon: 'audio-lines',
    accent: 'pink',
    category: 'behavior',
    singleton: true,
    defaultProps: { ...DEFAULT_SOUND_ZONE },
    fields: [
      { key: 'echo', label: 'Echo', kind: 'select', options: ECHO_KINDS.map((value) => ({ value, label: ECHO_LABELS[value] })), help: 'Sounds and voices ring after, as in a room, a hall or a cave. Music stays as it is.' },
      { key: 'echoAmount', label: 'Echo amount', kind: 'number', min: 0, max: 1, step: 0.05, help: 'How loud the echo is.', visibleWhen: { key: 'echo', in: ['room', 'hall', 'cave'] } },
      { key: 'muffle', label: 'Muffled', kind: 'number', min: 0, max: 1, step: 0.05, help: 'Takes the high tones out of everything, music too: 1 is under water.' },
      { key: 'music', label: 'Music', kind: 'sound', placeholder: "The map's", help: "Plays instead of the map's music while the player is here. None: the map's goes on." },
      { key: 'ambience', label: 'Ambience', kind: 'sound', placeholder: "The map's", help: "Plays instead of the map's ambience while the player is here. None: the map's goes on." },
    ],
  },
  Event: {
    type: 'Event',
    label: 'Event',
    description: 'What happens when the player talks to, touches or approaches the entity (states and commands).',
    icon: 'zap',
    accent: 'blue',
    category: 'logic',
    singleton: true,
    // `states` is created fresh by createDefaultComponent / createDefaultEventProps; this value is only a shape hint.
    defaultProps: { states: [] },
    fields: [],
  },
};

// ── normalisation ───────────────────────────────────────────────────────────────────────────────

function expandHex(v: string): string | null {
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`.toLowerCase();
  return null;
}

/** Coerces one value to what its field expects; returns `fallback` when it cannot. */
export function coerceFieldValue(field: FieldDef, value: unknown, fallback: unknown): unknown {
  switch (field.kind) {
    case 'number': {
      let n = Number.NaN;
      if (typeof value === 'number') n = value;
      else if (typeof value === 'string' && value.trim() !== '') n = Number(value);
      if (!Number.isFinite(n)) return fallback;
      if (field.min !== undefined) n = Math.max(field.min, n);
      if (field.max !== undefined) n = Math.min(field.max, n);
      if (field.step === 1) n = Math.round(n);
      return n;
    }
    case 'boolean':
      if (typeof value === 'boolean') return value;
      if (value === 'true') return true;
      if (value === 'false') return false;
      return fallback;
    case 'select':
      if (typeof value === 'string' && (!field.options || field.options.some((o) => o.value === value))) return value;
      return fallback;
    case 'facing':
      return isFacing(value) ? value : fallback;
    case 'flags': {
      if (!Array.isArray(value)) return fallback;
      const all = (field.options ?? []).map((o) => o.value);
      return all.filter((v) => value.includes(v));
    }
    case 'color': {
      if (value === '') return '';
      if (typeof value === 'string') return expandHex(value) ?? fallback;
      return fallback;
    }
    default:
      return typeof value === 'string' ? value : fallback;
  }
}

/** Patrol points read from data: whole tiles, at most 64 of them. */
function cleanPath(raw: unknown): { x: number; y: number }[] {
  if (!Array.isArray(raw)) return [];
  const out: { x: number; y: number }[] = [];
  for (const p of raw) {
    if (isRecord(p) && typeof p.x === 'number' && typeof p.y === 'number' && Number.isFinite(p.x) && Number.isFinite(p.y)) out.push({ x: Math.round(p.x), y: Math.round(p.y) });
    if (out.length >= 64) break;
  }
  return out;
}

function normalizeCondition(c: unknown): Condition | null {
  if (!isRecord(c)) return null;
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const int = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  switch (c.kind) {
    case 'switch':
      return { kind: 'switch', id: typeof c.id === 'string' ? c.id : '', value: bool(c.value, true) };
    case 'variable':
      return {
        kind: 'variable',
        id: typeof c.id === 'string' ? c.id : '',
        op: (COMPARISON_OPS as readonly unknown[]).includes(c.op) ? (c.op as ComparisonOp) : '==',
        value: int(c.value, 0),
      };
    case 'stage':
      return {
        kind: 'stage',
        id: typeof c.id === 'string' ? c.id : '',
        op: (COMPARISON_OPS as readonly unknown[]).includes(c.op) ? (c.op as ComparisonOp) : '==',
        value: typeof c.value === 'string' ? c.value : '',
      };
    case 'selfSwitch':
      return {
        kind: 'selfSwitch',
        key: typeof c.key === 'string' && c.key.trim() !== '' ? c.key : SELF_SWITCH_KEYS[0],
        value: bool(c.value, true),
      };
    case 'hasItem':
      return { kind: 'hasItem', item: typeof c.item === 'string' ? c.item : '', qty: Math.max(1, int(c.qty, 1)) };
    case 'var': {
      // A Variable condition keeps an unfinished reference (no name yet) so the editor can show it; validation warns.
      const raw = isRecord(c.ref) ? c.ref : {};
      const type = isVarType(raw.type) ? raw.type : 'bool';
      const ref = normalizeVarRef(raw) ?? { scope: isVarScope(raw.scope) ? raw.scope : 'node', type, name: '' };
      const op = (opsOfType(ref.type) as readonly unknown[]).includes(c.op) ? (c.op as ComparisonOp) : '==';
      return { kind: 'var', ref, op, value: coerceVarValue(ref.type, c.value) };
    }
    default:
      // A plugin's condition (`<pluginId>.<name>`) is kept as it is, also while that plugin is off or not installed:
      // its params belong to the plugin, and the author's data is never thrown away.
      return typeof c.kind === 'string' && /^[a-z][a-z0-9-]*\.[^.]/.test(c.kind) ? (cloneJson(c) as PluginCondition) : null;
  }
}

function normalizeCommandList(list: unknown): Command[] {
  if (!Array.isArray(list)) return [];
  const out: Command[] = [];
  for (const raw of list) {
    if (!isRecord(raw) || typeof raw.type !== 'string') continue;
    const cmd: Command = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : newId(),
      type: raw.type,
      params: isRecord(raw.params) ? cloneJson(raw.params) : {},
    };
    if (isRecord(raw.branches)) {
      cmd.branches = {};
      for (const [k, sub] of Object.entries(raw.branches)) cmd.branches[k] = normalizeCommandList(sub);
    }
    out.push(cmd);
  }
  return out;
}

/**
 * The graph of a state read from JSON. States written by schemaVersion 3 and earlier carry a command tree
 * instead; it is converted (deterministic ids, so loading the same data twice gives the same graph).
 */
function normalizeStateGraph(state: Record<string, unknown>): EventState['graph'] {
  if (isRecord(state.graph)) return normalizeGraph(state.graph);
  if (Array.isArray(state.commands)) {
    const stateId = typeof state.id === 'string' && state.id ? state.id : 'state';
    return commandsToGraph(normalizeCommandList(state.commands), () => deterministicId(`${stateId}/start`));
  }
  return createStateGraph();
}

function normalizeAppearance(a: unknown): StateAppearance {
  const out: StateAppearance = {};
  if (!isRecord(a)) return out;
  if (typeof a.visible === 'boolean') out.visible = a.visible;
  if (typeof a.asset === 'string') out.asset = a.asset;
  if (typeof a.animation === 'string') out.animation = a.animation;
  if (typeof a.frame === 'number' && Number.isFinite(a.frame)) out.frame = Math.max(0, Math.round(a.frame));
  if (isFacing(a.facing)) out.facing = a.facing;
  return out;
}

/**
 * A state read from JSON. A schema 9 state (with a `trigger`) is converted on the way: its trigger becomes an event node
 * (eventNodes.ts `triggerToEventNode`; the map migration does it first, knowing whether the entity is solid).
 */
export function normalizeEventState(state: unknown, index = 0): EventState {
  let p = upgradeLegacyTrigger(isRecord(state) ? state : {}) as Record<string, unknown>;
  if (isLegacyTriggerState(p)) {
    const withGraph = isRecord(p.graph) ? p : { ...p, graph: normalizeStateGraph(p) };
    p = triggerToEventNode(withGraph, { solid: false }) as Record<string, unknown>;
  }
  return {
    id: typeof p.id === 'string' && p.id ? p.id : newId(),
    name: typeof p.name === 'string' ? p.name : `State ${index + 1}`,
    conditions: Array.isArray(p.conditions)
      ? p.conditions.map(normalizeCondition).filter((c): c is Condition => c !== null)
      : [],
    graph: normalizeStateGraph(p),
    solid: typeof p.solid === 'boolean' ? p.solid : null,
    appearance: normalizeAppearance(p.appearance),
  };
}

export function normalizeEventProps(props: unknown): EventProps {
  // `pages` is the schemaVersion 2 name of `states`; still accepted so un-migrated data loads.
  const raw = isRecord(props) ? (Array.isArray(props.states) ? props.states : props.pages) : undefined;
  const states = Array.isArray(raw) ? raw : [];
  if (states.length === 0) return createDefaultEventProps();
  return { states: states.map((p, i) => normalizeEventState(p, i)) };
}

/**
 * Returns complete, well-typed props for a component from untrusted input: missing keys get defaults,
 * numbers/booleans/strings are coerced, numbers are clamped to min/max (rounded when `step` is 1),
 * enum values that are not valid are replaced by the default, and unknown keys are dropped.
 * Never throws; the input is not modified.
 */
export function normalizeProps<T extends ComponentType>(type: T, props: unknown): ComponentPropsMap[T];
export function normalizeProps(type: ComponentType, props: unknown): ComponentPropsMap[ComponentType] {
  if (type === 'Event') return normalizeEventProps(props);
  // Sight reads the old `shape` too (a line / a cone) and has list fields.
  if (type === 'Sight') return normalizeSight(props);
  const schema = COMPONENT_SCHEMAS[type];
  const stored = isRecord(props) ? props : {};
  const input = type === 'Light' ? lightWithProfiles(stored) : stored;
  const out: Record<string, unknown> = {};
  for (const field of schema.fields) {
    const fallback = schema.defaultProps[field.key];
    out[field.key] = Object.hasOwn(input, field.key) ? coerceFieldValue(field, input[field.key], fallback) : fallback;
  }
  // What a light changes per time profile: any of its own fields but its kind.
  if (type === 'Light') {
    const profiles: Record<string, Record<string, unknown>> = {};
    for (const [id, own] of Object.entries(isRecord(input.profiles) ? input.profiles : {})) {
      if (id === '' || !isRecord(own)) continue;
      const kept = schema.fields.flatMap((f) => (f.key !== 'type' && Object.hasOwn(own, f.key) ? [[f.key, coerceFieldValue(f, own[f.key], out[f.key])] as const] : []));
      if (kept.length > 0) profiles[id] = Object.fromEntries(kept);
    }
    out.profiles = profiles;
  }
  if (type === 'Collider' || type === 'Area') Object.assign(out, colliderShape(input));
  // A sound is never silent closer than where it is at full volume.
  if (type === 'Sound') out.outer = Math.max(out.outer as number, out.inner as number);
  // A Patrol path is a list of tile points (no schema field: the Movement card edits it).
  if (type === 'Movement') {
    out.path = cleanPath(input.path);
    // A plugin's controller (`weather.windblown`) is kept as it is, with its own values (its plugin cleans them).
    if (isPluginController(input.controller)) {
      out.controller = input.controller;
      out.controllerProps = isRecord(input.controllerProps) ? cloneJson(input.controllerProps) : {};
    }
  }
  // What the export found solid on a bridge's deck.
  if (type === 'Bridge' && Array.isArray(input.solids)) {
    const solids = input.solids.map((p) => cleanPoints(p)).filter((p) => p.length >= 3);
    if (solids.length > 0) out.solids = solids;
  }
  // A script's property values are free-form JSON (the script's own definitions clean them, see shared/script).
  if (type === 'Script') out.props = isRecord(input.props) ? cloneJson(input.props) : {};
  // Area nodes made of tiles and shapes (or several of them): where events trigger, see triggerAreas.ts.
  if ((type === 'Collider' || type === 'Area') && Array.isArray(input.areas)) {
    const areas = cleanTriggerAreas(input.areas);
    if (areas.length > 0) out.areas = areas;
  }
  return out as unknown as ComponentPropsMap[ComponentType];
}

/**
 * The polygon part of a Collider (not a schema field: the Collider has its own editor): kept only when `shape` is
 * `polygon` with enough finite points (3 closed, 2 open); anything else is a plain box.
 */
function colliderShape(input: Record<string, unknown>): Record<string, unknown> {
  if (input.shape !== 'polygon') return {};
  const closed = input.closed !== false;
  const points = cleanPoints(input.points).map((p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }));
  return points.length >= minPoints(closed) ? { shape: 'polygon', points, closed } : {};
}

/** Default props for a component (a fresh object each call), merged with `overrides` and normalised. */
export function createDefaultComponent<T extends ComponentType>(type: T, overrides?: Partial<ComponentPropsMap[T]>): ComponentPropsMap[T] {
  if (type === 'Event') {
    const base = createDefaultEventProps() as unknown as Record<string, unknown>;
    return normalizeProps(type, overrides ? { ...base, ...(overrides as Record<string, unknown>) } : base);
  }
  // A Sight's old `shape` has to meet the defaults inside normalizeSight, not after them.
  if (type === 'Sight') return normalizeSight(overrides) as unknown as ComponentPropsMap[T];
  return normalizeProps(type, { ...cloneJson(COMPONENT_SCHEMAS[type].defaultProps), ...(overrides as Record<string, unknown> | undefined) });
}

// ── entity cloning ──────────────────────────────────────────────────────────────────────────────

/** Deep copy of Event props. With `freshIds` every state and command gets a new id. */
export function cloneEventProps(event: EventProps, freshIds = false): EventProps {
  return {
    states: event.states.map((state) => ({
      ...cloneJson({ ...state, graph: undefined }),
      id: freshIds ? newId() : state.id,
      graph: cloneGraph(state.graph, freshIds),
    })),
  };
}

/** Deep copy of an entity. With `freshIds` the entity id and all event state/command ids are regenerated. */
export function cloneEntity<T extends EngineEntity>(entity: T, freshIds = false): T {
  const { components, ...rest } = entity;
  const copy = { ...cloneJson(rest), components: {} as T['components'] } as T;
  for (const [type, props] of Object.entries(components)) {
    if (type === 'Event' && isRecord(props) && Array.isArray((props as { states?: unknown }).states)) {
      (copy.components as Record<string, unknown>)[type] = cloneEventProps(props as unknown as EventProps, freshIds);
    } else {
      (copy.components as Record<string, unknown>)[type] = cloneJson(props);
    }
  }
  if (freshIds) copy.id = newId();
  return copy;
}
