// The types of the script SDK (docs/scenes-and-scripting-plan.md "Phase 4"): what a script file defines (`ScriptDef`), what
// `this` is inside it (`ScriptThis`), and the two interfaces the game implements for it (`NodeRef`, `GameApi`).
// Pure: only `import type`, no enums, namespaces or parameter properties (Node strips the types of these files).

import type { SoundGroup } from '../audio.ts';
import type { FieldDef, Facing } from '../engine/types.ts';
import type { PluginHooks, PluginScriptApis, ScriptHookImpls } from '../plugins/scriptApis.ts';
import type { CreatureInfo, CreaturesScriptApi } from '../plugins/creatures/scriptApi.ts';

export type { FieldDef, Facing, PluginHooks, PluginScriptApis, ScriptHookImpls, CreatureInfo, CreaturesScriptApi };

/** A tile of the map. */
export interface TileRef {
  col: number;
  row: number;
}

/** A point in map pixels (an anchor: the bottom-centre of whatever stands on the tile). */
export interface Point {
  x: number;
  y: number;
}

/** One value of a list variable. */
export type ScriptVarItem = boolean | number | string | Point;

/** What a variable holds: on / off, a number, text, a position (in tiles) or a list. */
export type ScriptVarValue = ScriptVarItem | ScriptVarItem[];

/** Variables of a node, the map or the game by name: read and write them like fields (`node.vars.opened = true`). */
export type VarsApi = Record<string, ScriptVarValue | undefined>;

// ── exported properties ─────────────────────────────────────────────────────────────────────────

/** The kinds of exported property; the editor shows a field of that kind, the script reads the value in `this.props`. */
export type PropKind = 'number' | 'text' | 'bool' | 'select' | 'node' | 'tile' | 'group' | 'facing' | 'color' | 'sound';

/** One exported property: its kind, default and the settings of its field. `T` is what `this.props.<name>` is. */
export interface PropDef<T = unknown, K extends PropKind = PropKind> {
  readonly kind: K;
  readonly default: T;
  /** Shown in the (i) of the field. */
  readonly info?: string;
  readonly label?: string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly options?: readonly string[];
  /** Type-level only: the value's type (never set). */
  readonly __value?: T;
}

export interface PropOptions {
  info?: string;
  label?: string;
  min?: number;
  max?: number;
  step?: number;
}

export type PropDefs = Record<string, PropDef>;

/** What `this.props` holds, from the property definitions: a node property is a NodeRef (null when it names nothing). */
export type PropValues<P extends PropDefs> = {
  readonly [K in keyof P]: P[K] extends PropDef<infer V, infer Kind> ? (Kind extends 'node' ? NodeRef | null : V) : never;
};

/**
 * The variables a script declares on its node (`vars: { visits: prop.number(0), open: prop.bool(false) }`): on / off, a number
 * or a text. They are node variables like the ones of the Properties panel: graphs read and set them (Variable conditions, Set
 * Variable), the editor's pickers list them, saved games keep them. A variable the node declares itself keeps its own initial value.
 * Node scripts only (an autoload has no node).
 */
export type VarDefs = Record<string, PropDef<boolean, 'bool'> | PropDef<number, 'number'> | PropDef<string, 'text'>>;

/** `this.vars`: the node's variables, the declared ones with their types (any other by name, as `node.vars`). */
export type VarValues<V extends VarDefs> = string extends keyof V ? VarsApi : { -readonly [K in keyof V]: V[K] extends PropDef<infer T> ? T : never } & VarsApi;

// ── NodeRef and the game API (implemented by the game, game/src/scripting) ──────────────────────

export interface MoveOutcome {
  /** Every step was taken (a step something blocked is skipped, not a failure). */
  completed: boolean;
  /** Steps that could not be taken. */
  blocked: number;
}

export interface TweenProps {
  /** Anchor position in map pixels. */
  x?: number;
  y?: number;
  /** Sprite opacity 0..1. */
  alpha?: number;
  /** Sprite scale. */
  scale?: number;
  /** Sprite angle, degrees. */
  angle?: number;
}

export type Ease = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';

/** How a tween moves (`node.tween({ x }, 500, { collide: true })`). */
export interface TweenOptions {
  ease?: Ease;
  /** Stops where walls, solid bodies or characters are in the way (default false: it slides through everything). */
  collide?: boolean;
  /** Bodies standing on a Platform node ride along (default true for a Platform, which is the only kind that has riders). */
  carry?: boolean;
}

export interface SignalSender {
  node: NodeRef;
  /** Who made it send it: the body that stepped into an Area, ... */
  cause: NodeRef | null;
  /** What the signal carries (`emit(name, { floor: 2 })`); `{}` when nothing. */
  data: Readonly<Record<string, unknown>>;
}

/** A node of the running map, over the game's entities. Operations on a node that is gone do nothing. */
export interface NodeRef {
  /** Editor id of the node. */
  readonly id: string;
  readonly name: string;
  /** False once the node was removed (map change, `destroy`). */
  readonly alive: boolean;
  /** Anchor in map pixels. */
  readonly position: Point;
  readonly tile: TileRef;
  facing: Facing;
  visible: boolean;
  readonly groups: readonly string[];
  isInGroup(group: string): boolean;
  /**
   * Takes the node and every node inside it out of the game: their scripts end (`exitTree`), their events stop. A node of the
   * map is back when the map is entered again (use a node variable to keep it gone); a spawned one is gone for good.
   */
  destroy(): void;
  readonly parent: NodeRef | null;
  readonly children: NodeRef[];
  /** A node by path of names: `'Lamp'` (a child), `'../Door'` (a sibling), `'Lamp/Light'`, `'/Name'` (anywhere on the map). */
  getNode(path: string): NodeRef | null;
  /** The node's variables (the declared ones and any other name). */
  readonly vars: VarsApi;
  /** Sets the position at once (a tile, or pixels). */
  teleport(to: TileRef | Point): void;
  /** Plays an animation clip of its character; resolves when a clip that does not loop ended. */
  play(clip: string): Promise<void>;
  /** Walks `steps` tiles with a Move Route (collision applies). */
  move(direction: Facing, steps?: number): Promise<MoveOutcome>;
  /** Walks to a tile (around what is in the way; a platform goes straight). */
  moveTo(tile: TileRef): Promise<MoveOutcome>;
  /**
   * Slides numbers to new values over `ms` of game time. With `{ collide: true }` a move stops at what is in the way (it
   * resolves early); a Platform carries who stands on it.
   */
  tween(props: TweenProps, ms: number, ease?: Ease | TweenOptions): Promise<void>;
  /** Shows text in the dialogue box (the node's name as speaker); resolves when dismissed. Input is locked meanwhile. */
  say(text: string): Promise<void>;
  /** Shows the question and a menu; resolves with the index chosen (-1 when cancelled). */
  ask(question: string, options: readonly string[]): Promise<number>;
  /** Sends a signal from this node (states listening to it start, `connect` listeners run), with data if it has any. */
  emit(signal: string, data?: Readonly<Record<string, unknown>>): void;
  /** Runs `fn` when `from` (default: this node; a node or its id) sends the signal. Returns the way to disconnect. */
  connect(signal: string, fn: (sender: SignalSender) => void): () => void;
  connect(signal: string, from: NodeRef | string | null, fn: (sender: SignalSender) => void): () => void;
  /** Waits for the next time the signal is sent (from: as `connect`): `const { data } = await this.node.signal('arrived', lift)`. */
  signal(name: string, from?: NodeRef | string | null): Promise<SignalSender>;
  /** Starts the node's event graph (the active state, or the state named so; its first event node). Resolves with whether it ran. */
  runEvent(stateName?: string): Promise<boolean>;
  /** Calls a method of the script on this node. Resolves with its result (undefined when there is none). */
  call(method: string, ...args: unknown[]): Promise<unknown>;
  /** Lets this node also walk on tiles of these terrain kinds although the map blocks them (null: no more). */
  walkOn(kinds: readonly string[] | null): void;
  /** Whether this node's Sight sees `other` now (its shape and what hides it, whoever the Sight spots); false without a Sight. */
  canSee(other: NodeRef): boolean;
  wait(ms: number): Promise<void>;
}

/** The game's camera (`game.camera`; the Camera component, docs/engine-design.md "Camera"). */
export interface CameraApi {
  /** The node it follows (null while it holds a point). */
  readonly following: NodeRef | null;
  /** The map point in the middle of the view (null before anything is shown). */
  readonly position: Point | null;
  /** Times the game's zoom. */
  readonly zoom: number;
  /** Follows a node (null = the map's current Camera, else the player), gliding there over `ms`. */
  follow(node: NodeRef | null, ms?: number): Promise<void>;
  /** Looks at a node (where it stands now), a tile (its middle) or a map point, and stays there. */
  panTo(to: NodeRef | TileRef | Point, ms?: number): Promise<void>;
  /** Zooms (1 = the game's view) over `ms`. */
  zoomTo(zoom: number, ms?: number): Promise<void>;
  /** Where it looks, in pixels from the followed node's anchor (null = its Camera's own offset). */
  offset(offset: Point | null): void;
  /** Back to the map's Camera (or the player) with its own zoom and offset. */
  reset(ms?: number): Promise<void>;
  /**
   * Makes the node's Camera the current one (Camera Reset comes back to it) and glides there over `ms`; `game.player` makes the
   * player's Camera (from its scene) current; null = no Camera is current, the player is followed. False when the node has no
   * Camera (nothing changes).
   */
  makeCurrent(node: NodeRef | null, ms?: number): Promise<boolean>;
  shake(power?: number, ms?: number): Promise<void>;
  fade(mode: 'in' | 'out', ms?: number): Promise<void>;
}

/** A sound that `game.audio.play` started. */
export interface SoundHandle {
  readonly playing: boolean;
  /** Resolves when it ended (at once when there is no such sound, or the player has not pressed a key yet). */
  readonly done: Promise<void>;
  /** Fades it out over `ms` (default 100). */
  stop(ms?: number): void;
}

export interface PlayOptions {
  /** Times the sound's own volume (Database › Audio); default 1. */
  volume?: number;
  /** 2 = an octave higher and twice as fast; default 1. */
  pitch?: number;
  /** Where it comes from: a node (it moves with it), a tile or a map point. Without it, the same everywhere. */
  from?: NodeRef | TileRef | Point;
  /** How far away it is heard, in tiles (default 12), with `from`. */
  radius?: number;
}

/**
 * Sounds and music (`game.audio`; docs/audio.md). A sound's name is its path below `project/audio` without the extension:
 * `this.game.audio.play('sfx/door', { from: this.node })`.
 */
export interface AudioApi {
  play(sound: string, options?: PlayOptions): SoundHandle;
  /** Fades out what `play` and Play Sound started: one sound, or all of them. */
  stop(sound?: string, ms?: number): void;
  /** Fades over to a track (null = silence) over `ms` (default 500), until the map is left or `mapMusic()`. */
  music(track: string | null, ms?: number): void;
  /** The same for the ambience (default 1000 ms). */
  ambience(sound: string | null, ms?: number): void;
  /** Back to the map's own music and ambience. */
  mapMusic(ms?: number): void;
  /** The music stops for a short tune and goes on where it was; resolves when the tune ended. */
  jingle(sound: string): Promise<void>;
  /** The track that plays (null = none). */
  readonly currentMusic: string | null;
  /** Starts or stops a node's Sound component (without `on`: switches it over); false when the node has none. */
  node(node: NodeRef, on?: boolean): boolean;
  /** Takes the high tones out of everything, over `ms`: 0 = clear, 1 = as under water. */
  muffle(amount: number, ms?: number): void;
  /** The player's volume of a group, 0 to 1 (`'master'` = everything). */
  volume(group: SoundGroup | 'master'): number;
  /** Sets it, as the slider in the menu does; it is kept in the browser. */
  setVolume(group: SoundGroup | 'master', volume: number): void;
}

/** The time profile every look and light follows (`game.look`; project/looks.json, docs/looks.md): morning, night, rain... The clock picks it by the profiles' hours until `setProfile` does. */
export interface LookApi {
  /** The profile shown, or being faded in (null = the default looks and lights). */
  readonly profile: string | null;
  /** Fades every look and light to another profile (null = the default ones) over `ms` (default 1000) and stays in it; resolves when the fade ends. */
  setProfile(profile: string | null, ms?: number): Promise<void>;
  /** Lets the clock pick the profile again, fading over `ms` (default 1000). */
  followClock(ms?: number): Promise<void>;
}

/** The hour of the day the shadows of Shadow Bodies are drawn for (`game.sun`; docs/lighting.md). */
export interface SunApi {
  /** The hour, 0 to 24 (14.5 = half past two). Set it to move the sun: `this.game.sun.hour = 18`; past 24 it starts again. */
  hour: number;
  /** The moon is up (18 to 6). */
  readonly night: boolean;
  /**
   * Another light: these values win over the map's own (its Sun node, docs/lighting.md) and Game Settings › Sun and shadows until
   * `use(null)` or the map is left, e.g.
   * `this.game.sun.use({ tilt: 0.5, darkness: 0.6, characters: true })`. `hour` holds the sun there, whatever the clock says.
   */
  use(light: SunOverride | null): void;
}

/** A light of one's own (a map's, or `game.sun.use`'s); what is left out stays as in the game settings. */
export interface SunOverride {
  hour?: number;
  /** How dark shadows are, 0 to 1. */
  darkness?: number;
  /** The longest a shadow gets, times the height of what throws it. */
  maxLength?: number;
  /** Shadows fall toward the viewer (positive) or away (negative), per pixel of height. */
  tilt?: number;
  /** How soft the shadows of sprite outlines are, 0 to 3. */
  softness?: number;
  /** Characters throw shadows. */
  characters?: boolean;
}

/**
 * An action of the Input Map (Game Settings › Controls): the built-in `action`, `cancel`, `menu`, `run` and the directions, or one
 * the project added (`'jump'`), pressed by any of its keys; or, when the map has no action of that name, a key of the keyboard
 * (`'Q'`, `'1'`, `'SPACE'`, `'SHIFT'`).
 */
export type KeyName = 'action' | 'cancel' | 'menu' | 'run' | Facing | (string & {});

/** Random numbers (`game.random`): one sequence for the scripts, seedable so a run can be repeated. */
export interface RandomApi {
  /** A number from 0 (included) to 1 (not included). */
  next(): number;
  /** A whole number from `min` to `max`, both included. */
  int(min: number, max: number): number;
  /** One of the items (undefined for an empty list). */
  pick<T>(items: readonly T[]): T | undefined;
  /** true with the probability `p` (0 to 1). */
  chance(p: number): boolean;
  /** Starts the sequence again from a seed: the same seed gives the same numbers. */
  seed(seed: number): void;
}

/** Where a screen text sits: fractions of the screen (0 = left / top, 1 = right / bottom). */
export interface ScreenTextOptions {
  x?: number;
  y?: number;
  align?: 'left' | 'center' | 'right';
  /** A CSS colour (default white). */
  color?: string;
  /** Pixels (default 16). */
  size?: number;
}

/** A row of a menu: its text, or a text with more to say. */
export interface UiMenuItem {
  label: string;
  /** Shown grey; picking it does nothing. */
  off?: boolean;
}

export interface UiMenuOptions {
  /** A line above the rows. */
  title?: string;
  /** 1 (default) = a list, more = a grid. */
  columns?: number;
  /** Where it sits: 0 = the left / top edge of the screen, 1 = the right / bottom one (default: 1, 0). */
  x?: number;
  y?: number;
  /** `small` keeps the letters small whatever the window's size. */
  size?: 'normal' | 'small';
  /** The row picked at first. */
  selected?: number;
  /** Whether the cancel key closes it (default true). */
  cancel?: boolean;
  /** What the map does meanwhile: `wait` (default; the input is locked, as in a dialogue) or `run` (everybody else goes on). */
  world?: 'wait' | 'run';
  /**
   * False: the keys stay the player's, who walks on with the menu in view (a hotbar). Rows are clicked, or chosen by the script
   * with `select` and `pick`. The map runs on.
   */
  keys?: boolean;
  /** True: a pick does not close it (`onPick` says what was picked). */
  stay?: boolean;
  /** Another row is the picked one. */
  onMove?: (index: number) => void;
  onPick?: (index: number) => void;
}

/** An open menu of a script (`game.ui.menu`). */
export interface UiMenu {
  /** The row picked when it closed; null = it was cancelled or closed by the script. */
  readonly result: Promise<number | null>;
  /** The row that is marked. */
  readonly selected: number;
  /** Other rows. */
  set(items: readonly (string | UiMenuItem)[], selected?: number): void;
  select(index: number): void;
  /** Picks the marked row, as the action key does. */
  pick(): void;
  close(): void;
}

/** How the screen closes and opens: a fade, a circle, rows from both sides, slats, or small squares. */
export type ScreenCover = 'fade' | 'circle' | 'bars' | 'blinds' | 'tiles';

/** Bits that fly from a place of the screen, above every window. */
export interface ScreenBurst {
  /** Where: 0 = left / top, 1 = right / bottom (default the middle). */
  x?: number;
  y?: number;
  /** How many (default 24). */
  count?: number;
  /** CSS colours, one picked for each bit. */
  colors?: readonly string[];
  /** Pixels of the game's font per second (default 70). */
  speed?: number;
  /** Pulls them down, in the same pixels per second each second (default 0). */
  gravity?: number;
  /** How long the last one is seen (default 700). */
  ms?: number;
}

/** Effects over the whole screen, windows included (`game.screen`); `game.camera.fade` and `shake` move the map alone. */
export interface ScreenApi {
  /** Whether the screen is covered. */
  readonly covered: boolean;
  /** Closes the screen and keeps it covered until `uncover`, another map or the script's end (default: a fade to black in 400 ms). */
  cover(kind?: ScreenCover, ms?: number, color?: string): Promise<void>;
  uncover(kind?: ScreenCover, ms?: number): Promise<void>;
  /** The screen lights up in a colour (default white) that fades away. */
  flash(color?: string, ms?: number): Promise<void>;
  /** Shakes the map and the windows together. */
  shake(power?: number, ms?: number): Promise<void>;
  burst(options?: ScreenBurst): void;
}

/** Text and menus on the screen, above the map (`game.ui`). */
export interface UiApi {
  /** A short message at the top of the screen for `ms` (default 2000). */
  toast(text: string, ms?: number): void;
  /** A text kept on the screen until changed or removed (`null`): a score, a timer. Removed when the script ends. */
  text(id: string, text: string | null, options?: ScreenTextOptions): void;
  /**
   * Opens a menu in the game's theme: `const at = await this.game.ui.menu(['Heal', 'Leave'], { title: 'Nurse' }).result`. It
   * closes when a row is picked (unless it stays), with the cancel key, and when the script ends.
   */
  menu(items: readonly (string | UiMenuItem)[], options?: UiMenuOptions): UiMenu;
}

export interface ResourceRecord {
  id: string;
  name: string;
  [field: string]: unknown;
}

/** An autoload as other scripts see it: its state, and its methods as functions. */
export interface AutoloadHandle {
  readonly state: Record<string, unknown>;
  readonly [method: string]: unknown;
}

/**
 * The handle of an autoload typed by its script: `this.game.autoload<typeof Clock>('clock')` with
 * `import type Clock from '../autoload/clock.ts'` gives its methods and `state` with their types.
 */
export type AutoloadOf<D> = D extends ScriptDef<PropDefs, infer S, infer M> ? { readonly state: S } & BoundMethods<M> : AutoloadHandle;

/** How `game.run` runs a command. */
export interface RunOptions {
  /** The command's Self (default: this script's node; an autoload has none). */
  self?: NodeRef | null;
  /** The command's Other. */
  other?: NodeRef | null;
  /** Lock the player's input while it runs (as an event that blocks does). */
  blocking?: boolean;
}

export interface FireOptions {
  /** Only this node's event nodes (default: every node's). */
  entity?: NodeRef;
  /** Who caused it: the command target Other. */
  other?: NodeRef;
}

export interface GameApi {
  readonly player: NodeRef | null;
  /** A node of the map by editor id or name. */
  find(nameOrId: string): NodeRef | null;
  /** Every node of the map in the group. */
  group(name: string): NodeRef[];
  /** The game's variables by name (switches, numbers, stages, texts). */
  readonly vars: VarsApi;
  readonly map: {
    readonly id: string;
    readonly vars: VarsApi;
    /** Goes to another map (or moves the player on this one). */
    change(id: string, tile?: TileRef, facing?: Facing): Promise<void>;
  };
  readonly input: {
    /** Runs `fn` when the player presses the action (any of its keys) or the key (not while input is locked). Returns the way to stop. */
    on(key: KeyName, fn: () => void): () => void;
    /** Whether a key of the action, or the key, is held down now. */
    held(key: KeyName): boolean;
    /** The direction the player holds (the up / down / left / right action pressed last), or null. */
    readonly direction: Facing | null;
    readonly locked: boolean;
  };
  readonly camera: CameraApi;
  readonly audio: AudioApi;
  readonly look: LookApi;
  /** The sun: the hour of the day the shadows fall by. */
  readonly sun: SunApi;
  readonly random: RandomApi;
  readonly ui: UiApi;
  /** Effects over the whole screen, windows included. */
  readonly screen: ScreenApi;
  /**
   * Puts a copy of a scene (`project/scenes/<id>.json`, e.g. `'demo/villager'`) on the map with its origin at a tile (its anchor)
   * or at map pixels, and resolves with its root node (null: no such scene, or one with no entities: sprites and tiles of a
   * scene are not spawned). The copy lives until it is destroyed or the map is left; its ids are `<scene>#<n>/<id>`.
   */
  spawn(scene: string, at: TileRef | Point): Promise<NodeRef | null>;
  /** The steps a node would walk to a tile, around what is in the way (null: it cannot get there). */
  findPath(node: NodeRef, to: TileRef): Facing[] | null;
  /**
   * Plays a dialogue of Database › Dialogues with the player's input locked: `await this.game.dialogue('shop-hello')`. Resolves with
   * the id of the choice picked, null when it has none, was cancelled or does not exist. `node`: whose variables `{var:self.name}`
   * reads and whose turns are counted (default: the script's own).
   */
  dialogue(id: string, node?: NodeRef): Promise<string | null>;
  /** The id of the language the player plays in (`'de'`, Game Settings › Languages). */
  readonly language: string;
  /** The records of a resource table. */
  resources(id: string): readonly ResourceRecord[];
  autoload<D = unknown>(name: string): (unknown extends D ? AutoloadHandle : AutoloadOf<D>) | null;
  /**
   * A script pack of the project (its folder: `'weather'`): name, whether it is enabled and its settings as the Scripts page set them
   * (`game.pack<typeof WeatherPack>('weather').settings.rainChance` is typed); null when there is no such pack.
   */
  pack<D = unknown>(id: string): PackHandle<D extends PackDef<infer S> ? S : PropDefs> | null;
  /** What an enabled plugin gives scripts (`this.game.plugin('creatures').party()`); null while the plugin is off. */
  plugin<K extends keyof PluginScriptApis>(id: K): PluginScriptApis[K] | null;
  /**
   * Runs a command of the event catalog (core, an enabled plugin's, a script's: `'showText'`, `'creatures.giveCreature'`)
   * with its params (missing ones take the command's defaults) and resolves when it is done: true when it completed,
   * false when the command is unknown, was cancelled (the script ended) or failed.
   */
  run(type: string, params?: Record<string, unknown>, options?: RunOptions): Promise<boolean>;
  /** The kind of ground of a tile (the map's Terrain kinds, else its tiles' `ground` custom data; '' = none). */
  terrainAt(col: number, row: number): string;
  /**
   * The value of a custom data layer (Database › Tilesets › Setup, docs/tilesets.md) of the topmost tile painted at a
   * cell that has one: `this.game.tileData(col, row, 'slow') === true`. Undefined when no tile there has a value.
   */
  tileData(col: number, row: number, name: string): string | number | boolean | undefined;
  wait(ms: number): Promise<void>;
  /** Event states are picked again on the next frame (call it when something a script condition reads changed). */
  refreshStates(): void;
  /** Starts the event nodes this script defines (`events`, by name) in the active states. Returns how many started. */
  fire(event: string, options?: FireOptions): number;
  /** Saves the game in a slot (default `main`); resolves false when nothing could be written. */
  save(slot?: string): Promise<boolean>;
  /** Loads a saved game (its map is loaded: this script may end with it); false when the slot is empty. */
  load(slot?: string): Promise<boolean>;
  /** Whether a slot holds a saved game. */
  hasSave(slot?: string): boolean;
  /** Writes a line to the script log (the console and the debug HUD), marked with this script and its node. */
  log(...values: unknown[]): void;
}

// ── the script ──────────────────────────────────────────────────────────────────────────────────

/** `this` inside a lifecycle method, a method, a command, a condition. */
export interface ScriptThis<P extends PropDefs = PropDefs, S extends object = Record<string, never>, V extends VarDefs = VarDefs> {
  /** The node the script is attached to (a stand-in without a place for an autoload). */
  readonly node: NodeRef;
  /** The exported properties with the node's values. */
  readonly props: PropValues<P>;
  /** The script's own storage (what `state()` returned); it survives a hot reload. */
  state: S;
  /** The node's variables (`vars` of the script typed); saved with the game, seen by graphs. */
  readonly vars: VarValues<V>;
  readonly game: GameApi;
}

/** What a script command, condition or event node gets besides its params. */
export interface ScriptCallContext {
  /** The node whose event graph runs the command. */
  readonly self: NodeRef;
  /** Whoever started the run (who entered, interacted, bumped ...); null when nobody did. */
  readonly other: NodeRef | null;
  readonly game: GameApi;
}

/** The values a signal carries, by name, with their kind. */
export type SignalDataDef = Readonly<Record<string, SignalDataKind>>;
export type SignalDataKind = 'number' | 'text' | 'bool' | 'node' | 'tile';

/**
 * A method with declared parameters: Call Script shows a field per parameter and passes the values by name, cleaned against
 * these definitions (`methods: { goTo: { params: [{ key: 'floor', label: 'Floor', kind: 'number', min: 0 }], run(v) { ... } } }`).
 * In the script it is called with the values: `this.goTo({ floor: 2 })`.
 */
export interface ScriptMethodDef {
  description?: string;
  params?: FieldDef[];
  run(values: Record<string, unknown>): unknown;
}

/** A method: a plain function (positional arguments, untyped from graphs) or one with declared parameters. */
export type ScriptMethod = ((...args: never[]) => unknown) | ScriptMethodDef;
export type ScriptMethods = Record<string, ScriptMethod>;

/**
 * How the script's own code sees its methods: a declared one is a function of its values. When TypeScript could not work out
 * the methods' types (a method that uses `this` has no return type: `total(): number { ... }` fixes it, `npm run scripts:check`
 * names it, warning `methods-untyped`), every method can be called and returns `unknown`.
 */
export type BoundMethods<M> = string extends keyof M
  ? { readonly [method: string]: (...args: unknown[]) => unknown }
  : { [K in keyof M]: M[K] extends { run: (values: Record<string, unknown>) => infer R } ? (values?: Record<string, unknown>) => R : M[K] };

/**
 * A graph node a script adds: an action. `run` may wait (return a promise). Inside `defineScript` its `this` is the script's
 * (`ScriptThis` and the methods).
 */
export interface ScriptCommandDef {
  label: string;
  description?: string;
  icon?: string;
  params?: FieldDef[];
  run(params: Record<string, unknown>, ctx: ScriptCallContext): void | Promise<void>;
}

/** A condition a script adds (for states and the Conditional Branch). */
export interface ScriptConditionDef {
  label: string;
  description?: string;
  params?: FieldDef[];
  test(params: Record<string, unknown>, ctx: ScriptCallContext): boolean;
}

/** An event node ("When ...") a script adds: the script starts it with `this.game.fire('<name>')`. */
export interface ScriptEventDef {
  label: string;
  description?: string;
  icon?: string;
  params?: FieldDef[];
}

/** A table of typed records (shown on the Database page, stored in `project/resources/<id>.json`). */
export interface ResourceDef {
  readonly kind: 'resource';
  /** `<namespace>.<name>`, lower-case (`demo.quests`). */
  id: string;
  /** Plural, as the table is named. */
  label: string;
  /** One record (default: the label). */
  singular?: string;
  /** Lucide icon name in PascalCase. */
  icon?: string;
  /** Shown in the (i) of the table. */
  info?: string;
  /** The fields of a record besides `id`, `name` and `folder`. */
  fields: FieldDef[];
  /** false: a record's name is for the author only (it gets no row on the Translations page). */
  namesShown?: boolean;
  /** Values a new record starts with. */
  defaults: Record<string, unknown>;
}

export type ResourceInput = Omit<ResourceDef, 'kind' | 'defaults'> & { defaults?: Record<string, unknown> };

export interface ScriptDef<P extends PropDefs = PropDefs, S extends object = object, M extends ScriptMethods = ScriptMethods, V extends VarDefs = VarDefs> {
  readonly kind?: 'script';
  props?: P;
  /** Variables of the node (see VarDefs), read and written as `this.vars.<name>`. */
  vars?: V;
  /**
   * The signals this script sends (shown in the editor's Signals card): names, or names with what each carries
   * (`{ arrived: { floor: 'number' } }`, read by listeners as `data.floor`).
   */
  signals?: readonly string[] | Readonly<Record<string, SignalDataDef>>;
  /** The initial storage of an instance (`this.state`). */
  state?: () => S;
  /** `process` also runs while a cutscene runs or input is locked (default: it does not). */
  processAlways?: boolean;
  /**
   * The instance's `state` is kept in saved games (Save Game, `game.save`): an autoload's always, a node script's while its
   * map is the one saved on. Off by default; `save` / `load` replace it when the state needs more care.
   */
  persist?: boolean;
  /** What to keep in a saved game (JSON-safe). Defining it saves the script whatever `persist` says. */
  save?(): unknown;
  /** Puts back what `save` returned (or the saved `state` with `persist`), from an older version too: check it. Runs before `enterTree` for a node script. */
  load?(data: unknown): void;
  /** The node entered the tree: its entity exists; the others of the map may not yet. */
  enterTree?(): void;
  /** Every node of the map exists. May wait. */
  ready?(): void | Promise<void>;
  /** Every frame (dt in ms) while the game runs: not while a cutscene runs or input is locked, unless `processAlways`. */
  process?(dt: number): void;
  exitTree?(): void;
  /** The code was replaced while the game runs (hot reload): the instance kept its `state`. */
  reloaded?(): void;
  /** Called from graphs (Call Script), other scripts (`node.call`, `game.autoload`) and this script. */
  methods?: M;
  /** Graph actions `script.<id>.<name>`. */
  commands?: Record<string, ScriptCommandDef>;
  conditions?: Record<string, ScriptConditionDef>;
  events?: Record<string, ScriptEventDef>;
  /** Resource tables this script declares (it may also export them: `export const quests = defineResource(...)`). */
  resources?: readonly ResourceDef[];
  /**
   * The plugin hooks this script answers, by id (`'creatures.giveLevel'(input) { return input.level + 2 }`): the plugin asks the
   * running scripts that have one (autoloads first), or only the script a setting of it picks. `this` is the instance.
   */
  hooks?: ScriptHookImpls;
}

// ── metadata (JSON-safe, for the editor) ────────────────────────────────────────────────────────

export interface PropMeta {
  name: string;
  kind: PropKind;
  default: unknown;
  info?: string;
  label?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
}

export interface MethodMeta {
  name: string;
  /** Parameter names: as written for a plain function, the declared keys for a method with `params`. */
  params: string[];
  /** The declared parameters (absent for a plain function: Call Script then passes text values in order). */
  fields?: FieldDef[];
  description?: string;
}

export interface GraphNodeMeta {
  name: string;
  label: string;
  description: string;
  icon?: string;
  params: FieldDef[];
}

export interface SignalMeta {
  name: string;
  /** What it carries: names and kinds (empty: nothing). */
  data: Array<{ name: string; kind: SignalDataKind }>;
}

// ── script packs ────────────────────────────────────────────────────────────────────────────────

/**
 * A script pack (docs/game-runtime.md "Script packs"): a folder of scripts with a `pack.ts` whose default export is
 * `definePack({...})`. The folder is the pack's id; the Scripts page shows it with an Enabled switch and its settings
 * (stored in project/packs.json). While it is enabled its autoloads run.
 */
export interface PackDef<S extends PropDefs = PropDefs> {
  readonly kind: 'pack';
  readonly name: string;
  readonly description?: string;
  /** Settings of the pack: fields on the Scripts page, read as `game.pack(id).settings.<name>`. */
  readonly settings?: S;
  /** Scripts of the pack (ids relative to its folder: `'rain'` = `<pack>/rain`) that run as autoloads while it is enabled. */
  readonly autoloads?: ReadonlyArray<{ readonly name: string; readonly script: string }>;
}

/** What `definePack` takes. */
export type PackInput<S extends PropDefs = PropDefs> = Omit<PackDef<S>, 'kind'>;

/** A pack as the game has it (`game.pack(id)`). */
export interface PackHandle<S extends PropDefs = PropDefs> {
  readonly id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly settings: PropValues<S>;
}

/** A pack as the editor and the sync read it (`ScriptMeta.pack`; autoload scripts are full ids). */
export interface PackMeta {
  name: string;
  description?: string;
  settings: PropMeta[];
  autoloads: Array<{ name: string; script: string }>;
}

export interface ScriptMeta {
  /** Whether the file's default export is a script (a file may only declare resources). */
  script: boolean;
  props: PropMeta[];
  /** The names of the signals it sends. */
  signals: string[];
  /** The same signals with their data (absent in metadata written before signals carried data). */
  signalData?: SignalMeta[];
  methods: MethodMeta[];
  commands: GraphNodeMeta[];
  conditions: GraphNodeMeta[];
  events: GraphNodeMeta[];
  resources: ResourceDef[];
  processAlways: boolean;
  /** The plugin hooks it implements (absent in metadata written before scripts had hooks). */
  hooks?: string[];
  /** The node variables it declares (absent in older metadata). */
  vars?: ScriptVarMeta[];
  /** The pack a `pack.ts` declares (its autoloads relative to the folder; the sync and the editor make them full ids). */
  pack?: PackMeta;
}

/** A variable a script declares, as the editor lists it: a node variable's declaration with the field's info. */
export interface ScriptVarMeta {
  name: string;
  type: 'bool' | 'number' | 'text';
  initial: ScriptVarValue;
  info?: string;
}
