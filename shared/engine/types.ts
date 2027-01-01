// Engine data contract shared by the editor (renderer + Electron), the game, and scripts.
//
// Rules for this folder: pure TypeScript, no DOM / Node / Phaser / React imports, only
// `import type`, no enums or parameter properties (Node strips types natively and the editor,
// game and Vite all compile it). Relative imports inside shared/ use explicit `.ts` extensions.
//
// See docs/engine-design.md for the model these types describe.

import type { TriggerAreaDef } from './triggerAreas.ts';
import type { VarCondition, VarDecl } from './variables.ts';

// ── Basics ──────────────────────────────────────────────────────────────────────────────────────

export type Facing = 'down' | 'up' | 'left' | 'right';

/** Component names used in maps (`entity.components[<name>]`). */
export type ComponentType = 'Transform' | 'Sprite' | 'Collider' | 'Area' | 'Movement' | 'Sight' | 'Event' | 'Script' | 'Camera' | 'ShadowBody' | 'Light' | 'ClimbWall' | 'Bridge' | 'Sound' | 'SoundZone';

/** Names that existed before schemaVersion 2; accepted on load and converted by `migrateEntity`. */
export type LegacyComponentType =
  | 'SpriteView'
  | 'CharacterAnimation'
  | 'GridMovement'
  | 'FreeMovement'
  | 'PlayerControl'
  | 'AIWander'
  | 'Interactable'
  /** Schema 9 and earlier: a free-form label; schema 10 turns it into the entity's `groups`. */
  | 'Tag';

/**
 * Version written to `map.schemaVersion`. Maps without it are legacy (1). 6 = one tree of nodes (`map.nodes`,
 * shared/sceneTree.ts); 7 = typed nodes (Node, YSort, Sprite, Look, StaticBody, Area; entity components as nodes); 8 = YSort is a modifier
 * child of a Node instead of a container; 9 = z is relative: a node's z adds to the z of the Nodes above it (Godot's
 * z_index), see sceneTreeMigrate.ts `relativeZ`; 10 = event graphs start from event nodes (a state's `trigger` became one), Areas
 * alone detect (an entity whose events used its body got an Area), groups replace the Tag component (eventNodes.ts, migrate.ts);
 * 11 = typed variables: switch / variable / stage / self switch conditions and commands became Variable ones (variables.ts);
 * 12 = what works like a component left the tree: Movement / Sight / Event are the entity's own `components`, YSort is a `ySort` field
 * of a Node (sceneTreeMigrate.ts `componentNodesToFields`);
 * 13 = a Look reaches what lies above it: older ones lie at the back of what they are in (sceneTreeMigrate.ts `looksToBack`), and the
 * map's own look is a Look at the top of the tree instead of the map's `look` field (`withMapLook`).
 */
export const SCHEMA_VERSION = 13;

// ── Component props ─────────────────────────────────────────────────────────────────────────────
// Positions are pixels in map space. A tile is 32px. The Transform position is the entity's
// ANCHOR: the bottom-centre of the tile it stands on (x = col*32+16, y = (row+1)*32).
// Collider/Sprite offsets are measured from that anchor, +x right, +y down.

export interface TransformProps {
  x: number;
  y: number;
  /** Draw order. Higher draws on top. Characters default to 20, objects to 10, flat triggers to 5. */
  depth: number;
  /**
   * Derived from the position, never chosen (`withDerivedFree`): true when the anchor is off the tile grid
   * (`x = col*32+16`, `y = (row+1)*32`), so the game keeps the entity on its pixel position and steps from there.
   * Off (the default, and what every entity written before this flag has) when the anchor is a tile anchor.
   */
  free: boolean;
}

export interface SpriteProps {
  /** Sprite asset id: path under project/sprites, e.g. `characters/player`. Empty = no graphic. */
  asset: string;
  /** Initial/idle facing. For `character` assets this picks the row of the sheet. */
  facing: Facing;
  /**
   * `character` assets: '' = automatic (idle/walk/run chosen from movement + facing).
   * other assets: name of an animation from the asset (looping autoplay); '' = static `frame`.
   */
  animation: string;
  /** Multiplies the effective fps of the playing animation (events change it at runtime). 0 pauses. */
  animSpeed: number;
  /** Static frame index when no animation plays (non-character assets). */
  frame: number;
  /** Pixel offset of the graphic from the Transform anchor. */
  offsetX: number;
  offsetY: number;
  scale: number;
  flipX: boolean;
  /** '#rrggbb' or '' for none. */
  tint: string;
  /** 0..1 */
  opacity: number;
  visible: boolean;
}

export interface ColliderProps {
  /** Box size in px; the box is bottom-centred on the anchor, then shifted by the offsets. */
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  /** Solid colliders block movement. A non-solid one (schema 9 and earlier: an Area alone) becomes an Area on load. */
  isSolid: boolean;
  /**
   * `polygon`: the collider is `points` (relative to the anchor) instead of the box; the box fields then hold its
   * bounding box. Absent = box.
   */
  shape?: 'box' | 'polygon';
  points?: { x: number; y: number }[];
  /** Polygon colliders: closed (a solid area) or open (a line that cannot be crossed). */
  closed?: boolean;
  /** Schema 9 and earlier, on a non-solid Collider: Area nodes of tiles and shapes (moved to the Area on load). */
  areas?: TriggerAreaDef[];
}

/**
 * Where the entity detects others (its Area nodes): who enters, leaves or stays, who presses the action key at it. Bodies
 * (the Collider) only block; events never use them. A box bottom-centred on the anchor, then shifted, as the Collider box is.
 */
export interface AreaProps {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  /** `polygon`: one Area of one polygon shape (`points` relative to the anchor); the box fields hold its bounding box. */
  shape?: 'box' | 'polygon';
  points?: { x: number; y: number }[];
  closed?: boolean;
  /** Area nodes of tiles and shapes, or several Areas: where exactly it triggers (the box is around them). */
  areas?: TriggerAreaDef[];
}

export type Controller = 'none' | 'player' | 'wander' | 'patrol' | 'follow' | 'platform';
/** What drives a Movement: a core controller or a plugin's (`<pluginId>.<name>`, shared/plugins/controllers.ts). */
export type MovementController = Controller | `${string}.${string}`;

/** A point of a Patrol path: tiles from the tile the entity starts on. */
export interface PathPoint {
  x: number;
  y: number;
}

export interface MovementProps {
  /** Who drives this entity: a core controller or a plugin's (`weather.windblown`, its values in `controllerProps`). */
  controller: MovementController;
  /** A plugin controller's own values (its `props`); absent for the core controllers. */
  controllerProps?: Record<string, unknown>;
  /** Pixels per second while walking. */
  speed: number;
  /** player controller only: allow running with the run key. */
  canRun: boolean;
  /** wander controller only: how far (tiles, from the start tile) it may roam. */
  wanderRadius: number;
  /** wander controller only: ms between wander decisions. */
  wanderInterval: number;
  /** patrol and platform controllers: the points it walks to in turn (tiles from its start tile; the start itself is the first stop). */
  path: PathPoint[];
  /** patrol controller only: back to the start after the last point (`loop`), or the way it came (`pingpong`). */
  pathMode: 'loop' | 'pingpong';
  /** patrol controller only: ms it waits at each point. */
  pathWait: number;
  /** follow controller only: who it follows, '' = the player, else a node's editor id or name. */
  followTarget: string;
  /** follow controller only: how many tiles it keeps between them (at least 1). */
  followDistance: number;
  /** platform controller only: it walks its path by itself; off = only a Move Route moves it (an elevator called by an event). */
  platformAuto: boolean;
  /** platform controller only: the tiles of its Area can be walked on while it stands still (a bridge over water, an elevator floor). */
  opensTiles: boolean;
  /** wander / patrol / follow / platform: it keeps moving while an event that locks the player runs (off = it waits, like every NPC). */
  duringEvents?: boolean;
}

/** Script: a TypeScript script of `project/scripts` runs on the node (docs/scenes-and-scripting-plan.md "Phase 4"). */
export interface ScriptProps {
  /** The script's id: its path below `project/scripts` without `.ts` (`demo/elevator`). Empty = none. */
  script: string;
  /** The values of the script's exported properties by name (cleaned against the script's own definitions when it starts). */
  props: Record<string, unknown>;
}

/**
 * Camera: the game's camera follows the node whose Camera is current (else the player), see `shared/engine/camera.ts` and
 * docs/engine-design.md "Camera".
 */
export interface CameraProps {
  /** The map's camera follows this node (the first current Camera of the map; commands and scripts switch it). */
  current: boolean;
  /** Where it looks, in pixels from the node's anchor (default 0, -24: the body of a character). */
  offsetX: number;
  offsetY: number;
  /** 1 = the game's view; 2 shows half as much, twice as big. */
  zoom: number;
  /** Uses its own follow lag instead of the game setting's. */
  ownLag: boolean;
  /** Seconds it takes to catch up (with `ownLag`); 0 = locked to the node. */
  lag: number;
  /** What it may show: the whole map, or a box of tiles (a room). */
  limit: 'map' | 'box';
  limitX: number;
  limitY: number;
  limitW: number;
  limitH: number;
}

/** ClimbWall: a wall climbed in one go (docs/traversal-plan.md, `shared/engine/traversal.ts`); its box is the climb. */
export interface ClimbWallProps {
  /** The box in px, bottom-centred on the anchor, then shifted. */
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  way: 'up' | 'down' | 'both';
  /** What starts it: walking into it, or the action key in front of it. */
  start: 'walk' | 'action';
  /** The clip of the character that plays ('' = its `climb` bindings). */
  clip: string;
  /** px/s. */
  speed: number;
  /** A global switch that must be on ('' = none). */
  needs: string;
  /** What the player reads while it is off ('' = nothing). */
  otherwise: string;
}

/** An edge of a bridge: one gets on and off there, a rail, or an open edge one drops off. */
export type BridgeEdge = 'end' | 'rail' | 'drop';

/** Bridge: a deck walked over and under (docs/traversal-plan.md, `shared/engine/traversal.ts`); what is inside its node is on it. */
export interface BridgeProps {
  /** The box of the deck in px, bottom-centred on the anchor, then shifted. */
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  left: BridgeEdge;
  right: BridgeEdge;
  top: BridgeEdge;
  bottom: BridgeEdge;
  /** Its height: 1, or more to pass over another bridge. */
  level: number;
  /** Written by the export: what the tiles painted inside the node block on the deck (closed polygons from the anchor). */
  solids?: { x: number; y: number }[][];
}

/**
 * ShadowBody: the invisible block the node stands for when the sun shines (docs/lighting.md, `shared/engine/shadowBody.ts`). In
 * map pixels; its foot is bottom-centre on the node's anchor, moved by the offset.
 */
export interface ShadowBodyProps {
  /** It throws a shadow; off = shadows of other bodies still climb its wall and roof. */
  casts: boolean;
  /**
   * What stands there: a block of the sizes below, or the node's own pictures, upright on the foot (docs/lighting.md). `oval`: a soft
   * spot under the foot that no light moves; `none`: no shadow at all, also not the automatic one of a character.
   */
  shape: 'block' | 'outline' | 'oval' | 'none';
  /** Left to right. */
  width: number;
  /** How tall its front wall is. */
  height: number;
  /** How far back it reaches over the ground. */
  depth: number;
  roof: 'flat' | 'slope';
  /** Sloped roof only: how far the ridge rises above the wall. */
  rise: number;
  offsetX: number;
  offsetY: number;
  /** The oval's own, 0..1: a block and an outline are as dark and as soft as the light says. */
  darkness: number;
  softness: number;
}

/**
 * Sound: something on the map that is heard from where it stands (docs/audio.md, `shared/engine/sound.ts`): a campfire, a river,
 * birds in a tree. Distances in tiles, times in seconds.
 */
export interface SoundProps {
  /** The sound's id (a path below project/audio). */
  sound: string;
  /** It plays by itself; off = it waits for an event or a script. */
  playing: boolean;
  /** Without end, again and again with a pause, or one time. */
  mode: 'loop' | 'repeat' | 'once';
  /** `repeat`: the pause, and how much longer it is at random. */
  wait: number;
  waitVary: number;
  /** 0..2, times the sound's own. */
  volume: number;
  /** From one point, or from all of the node's Areas (a river): full inside them, fading from their nearest edge. */
  from: 'point' | 'area';
  /** Full volume up to here. */
  inner: number;
  /** Silent from here on. */
  outer: number;
  /** Walls in between muffle it. */
  walls: boolean;
  /** Where the point is, in pixels from the node's anchor. */
  offsetX: number;
  offsetY: number;
}

/** SoundZone: how it sounds while the player is in the node's Areas (a cave that echoes, under water, a shop with its own music). */
export interface SoundZoneProps {
  echo: 'none' | 'room' | 'hall' | 'cave';
  echoAmount: number;
  /** 0..1: everything loses its high tones. */
  muffle: number;
  /** '' = the map's. */
  music: string;
  ambience: string;
}

/** What a time profile may change of a light: everything but its kind. */
export type LightValues = Partial<Omit<LightProps, 'type' | 'profiles'>>;

/**
 * Light: the sun, or a lamp (docs/lighting.md, `shared/engine/light.ts`). One type for all three: a field says something only for
 * the kinds it belongs to (LIGHT_SECTIONS). Amounts are 0..1 unless noted, sizes in map pixels.
 */
export interface LightProps {
  type: 'sun' | 'point' | 'cone';
  /** Per time profile (project/looks.json): the values that are different while it is on (`lightIn`). */
  profiles: Record<string, LightValues>;
  // ── lamps ──
  /** Off = it is there but gives no light. */
  lit: boolean;
  color: string;
  /** 0..3. */
  strength: number;
  radius: number;
  /** How high the lamp hangs above its foot: a low one throws long shadows. */
  height: number;
  /** Where its foot stands, from the node's anchor. */
  offsetX: number;
  offsetY: number;
  /** Cone: where it points, degrees clockwise from right (90 = down), and how wide it opens. */
  direction: number;
  spread: number;
  shadows: boolean;
  /** How long its shadows are: by the lamp's height, as in the world; off = by the distance from it alone, up to `maxLength`. */
  byHeight: boolean;
  /** The glow around the bulb itself. */
  halo: number;
  flicker: number;
  flickerSpeed: number;
  // ── the sun ──
  /** Off = indoors: no sun, no moon, only the light level. */
  shines: boolean;
  /** Its hour is the game's (`game.sun.hour`, the clock); off = `hour`, standing still. */
  clock: boolean;
  hour: number;
  /** The longest a shadow gets, times the height of what throws it (a lamp's: at the edge of its light). */
  maxLength: number;
  /** How far shadows fall toward the viewer per pixel of height; negative = away. */
  tilt: number;
  /** Everything with a sprite of its own throws a shadow. */
  characters: boolean;
  /** The colour of sunlight: of the rays, their pools, the sunny patches, the dust and the mist. */
  sunColor: string;
  /** How bright the map is without any lamp, and its tint. */
  level: number;
  dayColor: string;
  /** How far the sun lifts the low parts of things toward full light, 0..3, and how high up that reaches in pixels. */
  lowGlow: number;
  lowHeight: number;
  // ── both ──
  /** A lamp: how much its shadows also darken what the sun and other lamps light, 0..1. */
  shadowOver: number;
  /** How dark its shadows are. */
  darkness: number;
  /** How soft the edges of its shadows are, 0..3. */
  softness: number;
  /** How much upright things have the light behind them: the higher up, the less of it they get. */
  backlight: number;
  /** Bright edges on the side the light comes from, and how wide they are in pixels. */
  rim: number;
  rimWidth: number;
  /** 0..1: how much the bright edges glow past themselves. */
  rimBloom: number;
  // ── god rays (the sun) ──
  rays: boolean;
  /** Rays over 32 tiles (the default view). */
  rayCount: number;
  /** Times the way from one ray to the next: 1 = they touch. */
  rayThickness: number;
  raySoftness: number;
  /** How high above the ground they begin, in pixels. */
  rayHeight: number;
  /** How bright the rays themselves are, 0..3. */
  rayIntensity: number;
  /** Cuts a ray into separate shafts. */
  rayBreaks: number;
  /** Light where a ray lands. */
  rayPools: number;
  /** A soft glow around each ray. */
  rayGlow: number;
  /** They run along the sun's shadows; off = `raySlant`. */
  rayFollow: boolean;
  /** Pixels sideways per pixel of height, -3..3. */
  raySlant: number;
  /** Moves them over the map, in pixels. */
  rayOffsetX: number;
  rayOffsetY: number;
  /** They sway and pulse. */
  rayAnimate: boolean;
  raySpeed: number;
  // ── the sky and the air (the sun) ──
  /** How much of the sky is clouds: their shadows drift over the ground and what stands on it. */
  clouds: number;
  /** Next to the light's own darkness. */
  cloudDark: number;
  /** How much the gaps between them brighten. */
  cloudSun: number;
  /** Pixels across. */
  cloudSize: number;
  cloudSoftness: number;
  cloudSpeed: number;
  /** Which way they drift, degrees clockwise from right. */
  cloudDirection: number;
  /** Low fog, in pixels high: tall things stand out of it. */
  mist: number;
  mistHeight: number;
  mistSpeed: number;
  /** Specks in the light, their size (1 = a pixel or two) and how fast they float. */
  dust: number;
  dustSize: number;
  dustSpeed: number;
}

export type SightDirection = 'front' | 'back' | 'left' | 'right';
export type SightFacing = 'own' | 'up' | 'down' | 'left' | 'right';
export type SightBlockedBy = 'walls and bodies' | 'walls' | 'nothing';
export type SightWho = 'player' | 'character';

/**
 * Sight: what an entity sees, in map pixels (`shared/engine/sight.ts`). A trapezoid from the eye per direction: `width`
 * tiles across at the eye, `range` tiles long, wider by `spread` degrees (the cone's full angle; 0 = a straight beam).
 * The old `shape` (`line` / `cone`) is still read, see `normalizeSight`.
 */
export interface SightProps {
  /** Length in tiles (decimals allowed). */
  range: number;
  /** Width of the beam at the eye, in tiles. */
  width: number;
  /** Full angle of the cone in degrees; 0 = a straight beam. */
  spread: number;
  /** The eye (centre of vision), in pixels from the entity's anchor; default the middle of its tile. */
  offsetX: number;
  offsetY: number;
  /** Which ways it looks, relative to its facing. */
  directions: SightDirection[];
  /** `own` turns with the entity; else a fixed way. */
  facing: SightFacing;
  /** What hides a target: walls (map collision) and other solid bodies, walls only, or nothing. */
  blockedBy: SightBlockedBy;
  /** Who it sees: the player, or any walking character. */
  who: SightWho;
  /** Only nodes in this group are seen ('' = anyone `who` allows). */
  group: string;
}

/** Schema 9 and earlier: the Tag component. Its `tag` becomes a group of the entity on load; `icon` and `color` are dropped. */
export interface LegacyTagProps {
  tag: string;
  icon?: string;
  color?: string;
}

// ── Events (RPG-Maker style states + a command tree that maps 1:1 onto an event graph) ───────────

/**
 * Schema 9 and earlier: what started a state's graph (see docs/event-triggers-proposal.md). Schema 10 turns a state's
 * trigger and its settings into an event node of its graph (eventNodes.ts `triggerToEventNode`); kept for that migration.
 */
export type EventTrigger =
  | 'interact' // the player presses the action key next to it (see `range`, `mustFace`)
  | 'playerEnter' // the player steps onto / into it
  | 'playerLeave' // the player steps off it
  | 'playerNear' // the player comes within `range` tiles (optionally with a line of sight)
  | 'eventEnter' // another character steps onto it
  | 'eventLeave' // another character steps off it
  | 'onActive' // as soon as the state becomes active
  | 'timer' // every `interval` seconds while the state is active
  | 'mapEnter' // once, when the map it is on has been loaded
  | 'mapLeave' // once, before the player leaves its map by a warp
  | 'signal'; // a signal (`signal`) is emitted, by `signalFrom` or by anyone (see signals.ts)

/** The trigger names of schemaVersion 4 and earlier; migrated on load (see `upgradeLegacyTrigger`). */
export type LegacyEventTrigger = 'action' | 'playerTouch' | 'eventTouch' | 'autorun' | 'parallel';

export type ComparisonOp = '==' | '!=' | '>' | '>=' | '<' | '<=';
/**
 * Name of one of an event's own (local) on/off flags. 'A'-'D' are the classic self switches and the
 * editor's quick picks, but any non-empty name works (e.g. 'opened').
 */
export type SelfSwitchKey = string;

/**
 * Conditions are AND-ed. A state is active when ALL its conditions hold. `var` (schema 11) compares any typed variable;
 * switch / variable / stage / selfSwitch are the schema 10 kinds it replaced (migrated on load, still understood).
 */
export type Condition =
  | VarCondition
  | { kind: 'switch'; id: string; value: boolean }
  | { kind: 'variable'; id: string; op: ComparisonOp; value: number }
  /** Compares a stage by the order of its values: `op` between the current value and `value` (a value id). */
  | { kind: 'stage'; id: string; op: ComparisonOp; value: string }
  | { kind: 'selfSwitch'; key: SelfSwitchKey; value: boolean }
  | { kind: 'hasItem'; item: string; qty: number }
  | PluginCondition;

/**
 * A condition contributed by a plugin (shared/plugins): `kind` is `<pluginId>.<name>` (core kinds never have a dot) and
 * the condition's own params sit beside it, flat, as its `ConditionDef.params` describe them. A plugin that is not
 * installed or not enabled makes it false in the game and a problem in the editor; the data is kept as is.
 */
export interface PluginCondition {
  kind: `${string}.${string}`;
  [param: string]: unknown;
}

/**
 * Where a command acts: this event's entity, the player, `other` (whoever caused the run: entered, left, interacted, bumped
 * or sent the signal; the player when nobody did), or another entity by its editor id.
 */
export type CommandTarget = 'self' | 'player' | 'other' | { entity: string };

/**
 * The command TREE of schemaVersion 3 and earlier (kept for migration, command templates and tests; states
 * now store a graph). Flow commands nest lists in `branches`.
 */
export interface Command {
  /** Stable id (uuid-ish) so editors can address/reorder/undo and graph views can key nodes. */
  id: string;
  /** Key of COMMAND_CATALOG. */
  type: string;
  params: Record<string, unknown>;
  /**
   * Nested command lists for flow commands, keyed by branch id from the catalog definition
   * (e.g. conditional -> 'then' | 'else', choices -> option ids + 'cancel', loop -> 'body').
   */
  branches?: Record<string, Command[]>;
}

// ── Event graphs (see docs/event-graph-spec.md) ─────────────────────────────────────────────────

/** An output of a graph node. `next` is the default; branching nodes expose `then`/`else`, one per choice... */
export interface PortDef {
  id: string;
  label: string;
}

/**
 * One step of an event graph: a command (or a structural `start` / `end` / `junction`) with a canvas
 * position and its wiring. `out` maps an output port id to the id of the node it leads to; a port with no
 * entry ends the run (like the end of a command list). At most one wire per port by construction.
 */
export interface GraphNode {
  /** Stable id. For migrated commands this IS the old Command.id. */
  id: string;
  /** Key of COMMAND_CATALOG, or 'start' | 'end' | 'junction'. */
  type: string;
  params: Record<string, unknown>;
  out: Record<string, string>;
  x: number;
  y: number;
}

/** Visual-only comment box. The game ignores it; membership is geometric. */
export interface GraphFrame {
  id: string;
  title: string;
  /** '#rrggbb' */
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EventGraph {
  nodes: GraphNode[];
  frames: GraphFrame[];
}

export interface GraphIssue {
  nodeId: string;
  /** Set when the issue is about one output port. */
  port?: string;
  severity: IssueSeverity;
  /** Stable machine-readable code, e.g. 'dangling-edge', 'cycle-without-wait'. */
  code: string;
  message: string;
}

export interface StateAppearance {
  /** Override the Sprite while this state is active. Omitted fields keep the entity's Sprite. */
  visible?: boolean;
  asset?: string;
  animation?: string;
  frame?: number;
  facing?: Facing;
}

/**
 * One version of an event (RPG Maker's page): when its conditions hold it is the active one, and its graph's event
 * nodes (eventNodes.ts) decide when runs start.
 */
export interface EventState {
  id: string;
  name: string;
  conditions: Condition[];
  /** What runs while the state is active: event nodes ("When ...") start runs along the wires (eventNodes.ts). */
  graph: EventGraph;
  /** null = keep the Collider's isSolid. */
  solid: boolean | null;
  appearance: StateAppearance;
}

/** A schema 9 state: its single trigger and the trigger's settings (migrated into an event node, `triggerToEventNode`). */
export interface LegacyTriggerState extends EventState {
  trigger: EventTrigger;
  blocks: boolean;
  faceOnInteract: boolean;
  range?: number;
  mustFace?: boolean;
  lineOfSight?: boolean;
  interval?: number;
  signal?: string;
  signalFrom?: string;
  priority?: number;
  repeat?: boolean;
}

export interface EventProps {
  /** States are evaluated last-to-first; the LAST state whose conditions hold is the active one. */
  states: EventState[];
}

// ── Component schema (single source of truth for editor forms, defaults, validation) ────────────

export type FieldKind =
  | 'number'
  | 'text'
  | 'textarea'
  | 'boolean'
  | 'select'
  | 'color'
  | 'sprite' // asset picker
  | 'character' // a character of the database (the picker of `changeSprite`)
  | 'clip' // an animation (clip) of a character: of `characterKey`'s param, else of the command's `target`
  | 'facing' // 4-way picker
  | 'map' // map picker
  | 'switch' // global switch picker
  | 'variable' // global variable picker
  | 'stage' // global stage picker
  | 'varRef' // a typed variable of a node, the map or the game (`VarRef`, variables.ts)
  | 'varValue' // a value of the type of the variable in the param named by `refKey`
  | 'anyValue' // a value of any type (a number, on / off, text or a position typed in; a wire brings any value)
  | 'listValue' // a list typed in (`1, 2, (3, 4), ruby`), or a list from a variable or a wire
  | 'functionArgs' // Call Common Event: the values of the called function's declared parameters, by name (an object)
  | 'commonEvent' // common event picker
  | 'dialogue' // a dialogue of Database › Dialogues (shared/text/dialogues.ts), by id
  | 'speaker' // who says it: a speaker of Database › Speakers by id, or a name typed in
  | 'scene' // a scene of project/scenes (its id), as Spawn Scene places it
  | 'signal' // a signal name (built-in or sent by an Emit Signal somewhere)
  | 'signalSender' // who must send a signal: '' anyone, 'self', or a node id (an entity or one of its Areas)
  | 'area' // one of the event's own Area nodes ('' = any of them)
  | 'flags' // several of `options` at once, stored as a list of their values
  | 'scriptValues' // Call Script: the values of the called method's declared params, by key (an object)
  | 'group' // a group name (groups of nodes on the map, or a new one)
  | 'terrain' // a terrain kind name (the kinds the map's Terrain node names, or a new one)
  | 'lookProfile' // a time profile of project/looks.json, or CLOCK_PROFILE
  | 'inputAction' // an action of the Input Map (Game Settings › Controls), by name
  | 'stageValue' // a value of the stage chosen in the param named by `stageKey`
  | 'target' // CommandTarget picker
  | 'position' // map position picker — params use {x,y}: a tile (column, row), or pixels when the field's `freeKey` param is true
  | 'sound' // a sound of project/audio (its id)
  | 'item'
  | 'route' // move-route steps editor
  | 'choices' // choice option list editor
  | 'conditions' // list of `Condition`s (conditional command)
  | 'record' // a record of a plugin's database collection (`collection` = '<pluginId>.<collectionId>'), stored as its id
  | 'list'; // a list of small objects, each edited with `fields` (plugin collections: a learnset, a team, an encounter table)

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  help?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { label: string; value: string }[];
  /** Only show/validate this field when another prop has one of these values. */
  visibleWhen?: { key: string; in: (string | number | boolean)[] };
  /** Hidden (and not checked) while another param has one of these values; checked after `visibleWhen`. */
  hiddenWhen?: { key: string; in: (string | number | boolean)[] };
  /** The field must be filled in (non-empty string / defined). Validation reports it as a warning. */
  required?: boolean;
  /**
   * Compound kinds that edit several params at once list them here (`position` -> ['x', 'y']).
   * `key` is then only an identifier for the field.
   */
  keys?: string[];
  /** `position` fields: the boolean param that turns the position from tile (column, row) into pixels (the anchor, bottom-centre of whatever stands there). Missing or false = tiles. */
  freeKey?: string;
  /** The value is an array of the kind (e.g. `item` with `multiple` = a list of item ids). */
  multiple?: boolean;
  /** `stageValue` fields: the param holding the stage id whose values are offered. */
  stageKey?: string;
  /** `varValue` fields: the key of the `varRef` param whose type the value has (default `ref`). */
  refKey?: string;
  /** `clip` fields: the param holding the character whose clips are offered (default: the character of the command's `target`). */
  characterKey?: string;
  /** `target` fields: only the nodes with this component are offered (and the player, the special targets that may have it). */
  withComponent?: ComponentType;
  /** `record` fields: the collection the id belongs to, `<pluginId>.<collectionId>` (see shared/plugins). */
  collection?: string;
  /** `list` fields: the fields of one entry. */
  fields?: FieldDef[];
  /**
   * The player reads this text, so it gets a row on the Translations page (`text`, `textarea`, `choices`, `speaker`). In a table's
   * fields a `textarea` is one unless this is false.
   */
  translate?: boolean;
  /** The value of an unset field (node properties in shared/nodeTypes.ts; plugin components give theirs as `defaults`). */
  default?: unknown;
  /** false: the field always takes a plain value (never a variable, the signal's data or a wire), e.g. a count that shapes the node's outputs. */
  bindable?: false;
}

/** Props of every component type, by name. */
export type ComponentPropsMap = Required<EntityComponents>;

export interface ComponentSchema {
  type: ComponentType;
  label: string;
  /** One-line explanation shown in the "Add component" menu and inspector. */
  description: string;
  /** Short icon name from lucide-react (editor maps it to an icon). */
  icon: string;
  /** Accent colour token name used by the editor (e.g. 'blue', 'emerald'). */
  accent: string;
  category: 'core' | 'visual' | 'physics' | 'behavior' | 'logic';
  /** Only one per entity (all of them today). */
  singleton: boolean;
  /** Components that cannot be removed (Transform). */
  required?: boolean;
  defaultProps: Record<string, unknown>;
  fields: FieldDef[];
}

// ── Event commands ──────────────────────────────────────────────────────────────────────────────

/** The engine's own categories. */
export type CoreCommandCategory =
  | 'when'
  | 'dialogue'
  | 'flow'
  | 'state'
  | 'character'
  | 'map'
  | 'audio'
  | 'rpg'
  | 'script'
  | 'data'
  | 'advanced';

/** A core category or one a plugin adds (its id is the plugin's, or `<pluginId>.<name>`). */
export type CommandCategory = CoreCommandCategory | (string & {});

/** What a data pin carries (`any`: whatever comes; the editor colours the pins and wires by it). */
export type PinType = 'number' | 'text' | 'bool' | 'position' | 'node' | 'list' | 'any';

/** An output pin of a node. */
export interface PinDef {
  id: string;
  label: string;
  type: PinType;
}

export interface BranchDef {
  id: string;
  label: string;
}

export interface CommandDef {
  type: string;
  label: string;
  category: CommandCategory;
  description: string;
  icon: string;
  /**
   * An event node ("When ..."): it starts runs (no wire leads into it) instead of doing something; the game's
   * TriggerSystem decides when (eventNodes.ts). Plugins may declare their own and fire them from their game part.
   */
  entry?: boolean;
  params: FieldDef[];
  defaultParams: Record<string, unknown>;
  /**
   * Static branches (conditional: then/else, loop: body). Commands whose branches depend on params
   * (choices) return them from `branchesFor`.
   */
  branches?: BranchDef[];
  /** Branch ids derived from params (e.g. one per choice option). Overrides `branches` when set. */
  branchesFor?: (params: Record<string, unknown>) => BranchDef[];
  /**
   * 'implemented' = the game runs it. 'planned' = defined for authoring, the game logs and skips it
   * (until the matching system exists). The editor shows a badge for planned commands.
   */
  status: 'implemented' | 'planned';
  /**
   * Kept so old data still runs, but no longer offered in the palette: replaced (schema 11), the same as another command
   * (Emit Event = Emit Signal, Run Script = Call Script, Tint Screen = Set Time Profile) or planned for a plugin (shops, quests,
   * weather).
   */
  hidden?: boolean;
  /** Set on the commands a plugin adds (its id): the command only runs, and is only offered, while that plugin is enabled. */
  plugin?: string;
  /**
   * A data node (docs/phase5-plan.md B2): it has no flow (no wire leads into it or out of it); its `outputs` are worked out from
   * its params whenever a param of another node is wired to one of them (shared/engine/dataNodes.ts).
   */
  data?: boolean;
  /** Output pins (data wires start here): a data node's values, or what a flow node gives after it ran (a call's result). */
  outputs?: PinDef[] | ((params: Record<string, unknown>) => PinDef[]);
  /**
   * The command waits for time or input, so a cycle through it cannot freeze the game (event-graph
   * `cycle-without-wait`). A function decides from the node's params (`playAnimation` yields only with `wait`).
   */
  yields?: boolean | ((params: Record<string, unknown>) => boolean);
  /**
   * Short, human summary of the configured command for list rows. `ctx` (optional) lets the editor
   * show names instead of ids.
   */
  summarize: (params: Record<string, unknown>, ctx?: SummaryContext) => string;
}

/** Name lookups for `CommandDef.summarize`; every function may return undefined for an unknown id. */
export interface SummaryContext {
  switchName?: (id: string) => string | undefined;
  variableName?: (id: string) => string | undefined;
  stageName?: (id: string) => string | undefined;
  /** Name of a value of a stage. */
  stageValueName?: (stageId: string, valueId: string) => string | undefined;
  mapName?: (id: string) => string | undefined;
  commonEventName?: (id: string) => string | undefined;
  dialogueName?: (id: string) => string | undefined;
  /** Name of a speaker of the database (a name typed in has none). */
  speakerName?: (id: string) => string | undefined;
  spriteName?: (id: string) => string | undefined;
  entityName?: (id: string) => string | undefined;
  /** Name of a record of a plugin collection (`<pluginId>.<collectionId>`). */
  recordName?: (collection: string, id: string) => string | undefined;
}

/** One option of a `showChoices` command (`params.options`). `id` is the branch id. */
export interface ChoiceOption {
  id: string;
  label: string;
}

export type RouteStepType = 'up' | 'down' | 'left' | 'right' | 'forward' | 'back' | 'turn' | 'wait' | 'speed';

/**
 * One step of `moveRoute.params.steps`. up/down/left/right/forward/back move one tile (forward/back
 * relative to the current facing); `turn` rotates to `value` (a Facing); `wait` waits `value` ms;
 * `speed` sets the walking speed to `value` px/s.
 */
export interface RouteStep {
  type: RouteStepType;
  value?: number | Facing;
}

// ── Validation ──────────────────────────────────────────────────────────────────────────────────

export type IssueSeverity = 'error' | 'warning';

/** Names of things a command/entity may reference; a missing list disables that check. */
export interface ValidationContext {
  /** A common event's declared parameters: the pins of its `start` node ("On Called"), docs/phase5-plan.md C1. */
  functionParams?: { name: string; type: PinType }[];
  /** The declared parameter names of each common event, for Call Common Event's arguments. */
  commonParams?: Record<string, string[]>;
  switchIds?: string[];
  variableIds?: string[];
  stageIds?: string[];
  commonIds?: string[];
  /** Ids of the project's dialogues, for `dialogue` fields. */
  dialogueIds?: readonly string[];
  /** Value ids of each stage, for `stageValue` fields. */
  stageValues?: Record<string, string[]>;
  mapIds?: string[];
  /**
   * The component kinds of each entity of the map, and the event's own entity: a `target` field with `withComponent` warns
   * (`missing-component`) about a node without it. Without them nothing is checked.
   */
  entityComponents?: Record<string, readonly string[]>;
  ownerId?: string;
  /** The component kinds of the player (the player node of Game Settings › Player scene); undefined = not checked. */
  playerComponents?: readonly string[];
  /** The actions of the Input Map (Game Settings › Controls): On Input naming another is reported; undefined = not checked. */
  inputActions?: readonly string[];
  /** Size in tiles of each map id, so a warp to a tile outside the map can be reported. */
  mapSizes?: Record<string, { width: number; height: number }>;
  spriteIds?: string[];
  /** The sounds of project/audio; absent = not checked. */
  soundIds?: readonly string[];
  /** Animations of every known character by id: which exist and whether they repeat forever. */
  characterClips?: Record<string, Record<string, { loop: boolean }>>;
  /** Characters the event's own entity can show (its Sprite, state appearances ...); `self` clips are checked against them. */
  selfCharacters?: string[];
  /** Character (Sprite asset) of other entities by editor id, for `{ entity: id }` targets. */
  entityCharacters?: Record<string, string>;
  /** Editor ids of entities (for `{ entity: id }` targets). */
  entityIds?: string[];
  /** Ids of the event's own Area nodes, for `area` fields of event nodes. Without it they are not checked. */
  areaIds?: string[];
  /** Whether the event's node has an Area at all: event nodes about places are reported without one. */
  hasArea?: boolean;
  /** Whether the event's entity has a Sight (On Spotted needs one); undefined = unknown, no warning. */
  hasSight?: boolean;
  /**
   * Ids of the plugins enabled in the project. With it, a command or condition of a plugin that is off (or not
   * installed) is reported; without it plugins are not checked.
   */
  enabledPlugins?: readonly string[];
  /** Record ids of each plugin collection (`<pluginId>.<collectionId>`), for `record` fields. A missing collection is not checked. */
  recordIds?: Record<string, readonly string[]>;
  /** Ids of the project's scripts. With it, a Script component or a script graph node whose script is gone is reported (`missing-script`). */
  scriptIds?: readonly string[];
  /** The node properties of each script (names). With it and `entityIds`, a Script component's node property naming a node that is gone is reported (`missing-node`). */
  scriptNodeProps?: Record<string, readonly string[]>;
  /**
   * What Call Script can check (`missing-method`, the values of a method's params): the methods of each script as read
   * from its metadata, which script each node runs, the autoloads, and the event's own node id. Without it nothing is said.
   */
  callScript?: CallScriptContext;
}

/** A script method as validation sees it (shared/script `MethodMeta`). */
export interface CallableMethod {
  name: string;
  params: string[];
  fields?: FieldDef[];
}

export interface CallScriptContext {
  /** Script id -> its methods. A script missing here is not checked. */
  methods: Record<string, readonly CallableMethod[]>;
  /** Node id -> the script it runs. */
  entityScripts: Record<string, string>;
  autoloads: readonly { name: string; script: string }[];
  /** The node whose event is checked (`self`). */
  ownerId: string;
}

export interface CommandIssue {
  commandId: string;
  /** Position in the tree: root index, then branch id, index, branch id, index ... e.g. [2, 'then', 0]. */
  path: (string | number)[];
  severity: IssueSeverity;
  message: string;
  /** Stable machine-readable code, e.g. 'unknown-command', 'dangling-switch'. */
  code: string;
}

export interface EntityIssue {
  entityId: string;
  /** Dotted path inside the entity, e.g. `components.Event.states[0].commands[1]`. */
  path: string;
  severity: IssueSeverity;
  message: string;
  code: string;
  /** Set when the issue is about one node of an Event state's graph. */
  nodeId?: string;
}

// ── Sprite assets ───────────────────────────────────────────────────────────────────────────────

export type SpriteKind = 'character' | 'object' | 'animated';

export interface SpriteAnimationDef {
  frames: number[];
  fps: number;
  loop: boolean;
}

/**
 * `project/sprites/<id>/sprite.json`. The asset id is the directory path under project/sprites.
 * Sheets are PNG files in the same directory, referenced by file name.
 */
export interface SpriteAssetMeta {
  version: 1;
  name: string;
  kind: SpriteKind;
  frameWidth: number;
  frameHeight: number;
  margin: number;
  spacing: number;
  /** Pivot inside one frame (0..1). Default (0.5, 1): bottom-centre, sitting on the Transform anchor. */
  pivotX: number;
  pivotY: number;
  /**
   * character: 4-direction sheets. Rows are down, left, right, up (this order), 4 frames each.
   * `sheets` maps a movement type to a PNG file name; `idleFrame` is the frame within a row that is
   * shown when standing still (taken from the `walk` sheet).
   */
  character?: {
    sheets: { walk: string; run?: string };
    framesPerDirection: number;
    idleFrame: number;
    walkFps: number;
    runFps: number;
  };
  /** object / animated: one sheet + named animations. */
  sheet?: string;
  animations?: Record<string, SpriteAnimationDef>;
}

/** What the editor/IPC returns for an asset (meta + preview data). */
export interface SpriteAssetInfo {
  id: string;
  meta: SpriteAssetMeta;
  /** data: URLs of each sheet file by file name (editor previews only). */
  sheets: Record<string, string>;
}

// ── Global game database (project/database.json) ────────────────────────────────────────────────

export interface SwitchDef {
  id: string;
  name: string;
  /** Slash path used to group entries in the editor ("Quests/Lost cat"). */
  folder?: string;
}

export interface VariableDef {
  id: string;
  name: string;
  initial: number;
  /** Slash path used to group entries in the editor ("Quests/Lost cat"). */
  folder?: string;
}

/** One named step of a stage. */
export interface StageValueDef {
  id: string;
  name: string;
}

/**
 * Global progress through an ordered list of named values (a quest, a story act, a door that is locked
 * -> unlocked -> open). Conditions compare by the order of `values`.
 */
export interface StageDef {
  id: string;
  name: string;
  folder?: string;
  values: StageValueDef[];
  /** Id of the starting value (the first one when empty or unknown). */
  initial: string;
}

export interface GameDatabase {
  /** 2 adds `stages` and `folder`; version 1 files are accepted and upgraded on load. */
  version: 1 | 2;
  switches: SwitchDef[];
  variables: VariableDef[];
  stages: StageDef[];
  /** Game-scope text variables (schema 11); absent in older files. */
  texts?: TextVarDef[];
}

/** A game-scope text variable. */
export interface TextVarDef {
  id: string;
  name: string;
  initial: string;
  folder?: string;
}

// ── Entities and maps (editor format) ───────────────────────────────────────────────────────────

export interface EntityComponents {
  Transform?: TransformProps;
  Sprite?: SpriteProps;
  Collider?: ColliderProps;
  Area?: AreaProps;
  Movement?: MovementProps;
  Sight?: SightProps;
  Event?: EventProps;
  Script?: ScriptProps;
  Camera?: CameraProps;
  ShadowBody?: ShadowBodyProps;
  Light?: LightProps;
  ClimbWall?: ClimbWallProps;
  Bridge?: BridgeProps;
  Sound?: SoundProps;
  SoundZone?: SoundZoneProps;
}

export interface EngineEntity {
  id: string;
  name: string;
  x: number;
  y: number;
  visible?: boolean;
  folder?: string | null;
  /** Degrees, clockwise, that the entity's sprite is turned around its anchor (the node's rotation in the editor). */
  rotation?: number;
  /**
   * Editor id of the entity this one sits in (its nearest entity ancestor in the scene tree), set by the export. The
   * game moves, turns and hides it with that entity, keeping the offset it had when the map loaded.
   */
  parent?: string;
  /** False: it lies below the map's Look, which leaves it alone (set by the export). */
  mapLook?: false;
  /** Groups the entity is in (Godot's groups): event nodes and commands find entities by them. */
  groups?: string[];
  /** Its own declared variables (node scope, variables.ts); each placed entity has its own values. */
  vars?: VarDecl[];
  components: EntityComponents;
}

export interface Prefab {
  id: string;
  name: string;
  description: string;
  icon: string;
  components: EntityComponents;
  /** Groups the entity is placed in. */
  groups?: string[];
}
