import type { ScreenBurst, ScreenCover, UiMenu, UiMenuItem, UiMenuOptions } from "@shared/script/index.ts";
import type { CommandTarget, CommonEvent, Facing, GraphNode, PluginCondition, RouteStep } from "@shared/engine/index.ts";
import type { ConditionContext } from "./conditions";
import type { Entity } from "@/ecs/Entity";
import type { PlayHandle, PlayOptions, SpeedChange } from "@/sprites/animatorOps";
import type { SoundGroup } from "@shared/audio.ts";
import type { AppearancePersist } from "./AppearanceOverrides";
import type { TextColorSpan, TextPause } from "@shared/text/codes.ts";
import type { GameTexts } from "@/text/GameTexts";
import type { GameFlags } from "./GameFlags";
import type { Inventory } from "./Inventory";

/**
 * What a command handler tells the interpreter to do next:
 *  - nothing: follow the node's `next` wire;
 *  - `{ port }`: follow that output port (`conditional` -> then/else, `showChoices` -> an option id);
 *  - `"end"`: stop the run successfully.
 * A port with no wire ends the run, like the end of a command list.
 */
export type NodeResult = void | { port: string } | "end";

export interface ChoicesRequest {
  options: string[];
  /** The player may press the cancel key / tap outside to dismiss the menu. */
  allowCancel: boolean;
}

/** A text for the dialogue box, in the player's language and with its codes worked out (text/say.ts makes them). */
export interface TextRequest {
  speaker: string;
  text: string;
  speakerColor?: string;
  portrait?: string;
  colors?: TextColorSpan[];
  pauses?: TextPause[];
}

/** Screen-facing services (dialogue box, choice menu, fades). Every call must settle when `signal` aborts. */
export interface EventUI {
  /** Resolves when the player dismissed the text. */
  showText(request: TextRequest, signal: AbortSignal): Promise<void>;
  /** Resolves with the chosen option index, or -1 when cancelled. */
  showChoices(request: ChoicesRequest, signal: AbortSignal): Promise<number>;
  fadeScreen(mode: "in" | "out", ms: number, signal: AbortSignal): Promise<void>;
  shakeScreen(power: number, ms: number, signal: AbortSignal): Promise<void>;
  /** Effects over everything, the windows included. */
  readonly effects: ScreenService;
  /** Opens a menu (`game.ui.menu`); it says by itself what was picked. */
  openMenu(request: MenuRequest): MenuControl;
}

export interface ScreenService {
  readonly covered: boolean;
  /** Covers the screen ("out") or opens it again ("in"). */
  wipe(mode: "in" | "out", kind: ScreenCover, ms: number, color: string, signal?: AbortSignal): Promise<void>;
  flash(color: string, ms: number, signal?: AbortSignal): Promise<void>;
  /** The windows alone; `shakeScreen` is the map's. */
  shake(power: number, ms: number, signal?: AbortSignal): Promise<void>;
  burst(burst: ScreenBurst): void;
}

export interface MenuRequest {
  items: readonly UiMenuItem[];
  options: UiMenuOptions;
  /** Once, when it closes: the row picked, or null. */
  onClose(index: number | null): void;
}

export type MenuControl = Omit<UiMenu, "result">;

/** Time source driven by the game loop (so events pause and test deterministically). */
export interface EventClock {
  /** Resolves after `ms` of game time. */
  wait(ms: number, signal: AbortSignal): Promise<void>;
  /** Resolves on the next update. */
  nextFrame(signal: AbortSignal): Promise<void>;
}

export type PlayAnimationOptions = PlayOptions;

export interface RouteOutcome {
  completed: boolean;
  blocked: number;
}

/** Entity-facing services the commands act through. */
export interface EntityOps {
  /** Entity for a target, or undefined when it does not exist (anymore). */
  /** `other`: whoever started the run (who entered, interacted, bumped, sent the signal); the player when nobody did. */
  resolve(target: CommandTarget, self: Entity, other?: Entity): Entity | undefined;
  setFacing(entity: Entity, facing: Facing): void;
  /** Turns `entity` towards `other`; false when positions are unknown. */
  faceTowards(entity: Entity, other: Entity): boolean;
  /**
   * The steps that walk `entity` up to `other` (to a tile beside it, around what is in the way): [] when it is beside
   * it already, null when there is no way. Absent = the runtime cannot plan walks.
   */
  stepsToward?(entity: Entity, other: Entity): Facing[] | null;
  /** Shows a bubble with `text` over the entity for `ms` (the Emote command); false when it is gone. Absent = no bubbles. */
  emote?(entity: Entity, text: string, ms: number): boolean;
  /** Runs the route; resolves when it ended. With `signal` aborting the route is cancelled. */
  moveRoute(entity: Entity, steps: RouteStep[], signal?: AbortSignal): Promise<RouteOutcome>;
  setVisible(entity: Entity, visible: boolean): boolean;
  /**
   * Swaps the character of an entity. false (with a warning issued by the implementation) when the asset is
   * unknown. `persist` says how long the change lasts: until the event state changes (default), until the
   * map changes, or forever (kept in the AppearanceOverrides store).
   */
  changeSprite(entity: Entity, asset: string, animation: string, persist?: AppearancePersist): boolean;
  /**
   * Plays a clip of the entity's character. null when it has no such clip. `done` resolves when a
   * non-looping clip ended and is null for one that never does.
   */
  playAnimation(entity: Entity, animation: string, options?: PlayAnimationOptions): PlayHandle | null;
  /** Back to the automatic animation. false when the entity has no animator. */
  stopAnimation(entity: Entity): boolean;
  /** `setAnimationSpeed`: false when the entity has no animator. */
  setAnimationSpeed(entity: Entity, change: SpeedChange): boolean;
  /** `setMovementMode`: selects the `<mode>.<activity>` animation bindings. false when the entity has no animator. */
  setMovementMode(entity: Entity, mode: string): boolean;
  /** `setMoveSpeed` (px/s): false when the entity cannot move. */
  setMoveSpeed(entity: Entity, speed: number): boolean;
  /** Where an entity stands (its anchor, map pixels); undefined when it is gone. Absent = data nodes know no positions. */
  anchorOf?(entity: Entity): { x: number; y: number } | undefined;
  /** An entity's editor id (what a Node value holds); '' when it has none. */
  editorIdOf?(entity: Entity): string;
  /** The entities of a group on the map, in world order (For Each, Nodes in Group). */
  inGroup?(group: string): Entity[];
}

export interface WarpRequest {
  map: string;
  /** Tile coordinates, or pixels (the anchor: where the feet stand) when `free`. */
  x: number;
  y: number;
  /** Set (true) only for a pixel position; absent = a tile. */
  free?: boolean;
  facing?: Facing;
  fade: boolean;
}

export interface MapService {
  hasMap(mapId: string): boolean;
  /** Moves the player. A different map is loaded (which cancels the running events). */
  warp(request: WarpRequest): Promise<void>;
  /** A custom data layer's value of the topmost tile at a cell (docs/tilesets.md); absent = no tile data. */
  tileData?(col: number, row: number, name: string): string | number | boolean | undefined;
}

/** Scenes at runtime (world/sceneSpawner.ts): Spawn Scene / Destroy Node, `game.spawn` / `node.destroy()`. */
export interface SceneService {
  /** A copy of the scene with its origin at `at` (map pixels); null when the game has no such scene. */
  spawn(sceneId: string, at: { x: number; y: number }): Promise<{ root: Entity | null; entities: Entity[] } | null>;
  /** Takes the entity and everything inside it out of the world; how many went. */
  destroy(entity: Entity): number;
  /** An entity's anchor (map pixels), undefined when it has no place. */
  anchorOf(entity: Entity): { x: number; y: number } | undefined;
  /** An entity's editor id (what a Node variable holds). */
  idOf(entity: Entity): string;
}

/** The game's camera (world/CameraController): the camera commands and `game.camera` drive it. */
export interface CameraService {
  /** Follows a node (null = the map's Camera, else the player), gliding there over `ms`. */
  follow(entity: Entity | null, ms?: number): Promise<void>;
  /** Looks at a world point and stays there, gliding over `ms`. */
  panTo(point: { x: number; y: number }, ms?: number): Promise<void>;
  /** Times the game's zoom, over `ms`. */
  zoomTo(zoom: number, ms?: number): Promise<void>;
  /** Where it looks from the followed node's anchor (null = its Camera's own offset). */
  setOffset(offset: { x: number; y: number } | null): void;
  /** Back to the map's Camera (or the player), its zoom and offset, over `ms`. */
  reset(ms?: number): Promise<void>;
  /** Makes the node's Camera current and goes to it over `ms` (null = the player); `ok` false when it has no Camera. */
  makeCurrent(entity: Entity | null, ms?: number): { ok: boolean; done: Promise<void> };
  /** What the last frame showed. */
  readonly frame: { readonly look: { x: number; y: number } | null; readonly zoom: number; readonly following: Entity | null };
}

/** How Play Sound (`game.audio.play`) plays a sound. */
export interface PlaySoundOptions {
  /** Times the sound's own volume. */
  volume?: number;
  /** 2 = an octave higher and twice as fast. */
  pitch?: number;
  /** It comes from this entity (and moves with it) or this map point; absent = the same everywhere. */
  from?: Entity | { x: number; y: number };
  /** How far (tiles) it is heard, with `from`. */
  radius?: number;
}

export interface PlayingSound {
  readonly playing: boolean;
  /** Resolves when it ended (at once when it did not play). */
  readonly done: Promise<void>;
  stop(fadeMs?: number): void;
}

/** The game's sound (audio/GameAudio): the audio commands, `game.audio` and the plugins use it. */
export interface AudioService {
  has(sound: string): boolean;
  /** Whether it repeats until stopped. */
  loops(sound: string): boolean;
  play(sound: string, options?: PlaySoundOptions): PlayingSound;
  /** Stops what `play` started: one sound, or all (''). */
  stop(sound: string, fadeMs?: number): void;
  /** Fades over to a track ('' = silence) until the map is left. */
  music(track: string, fadeMs?: number): void;
  ambience(sound: string, fadeMs?: number): void;
  /** Back to the map's own music and ambience. */
  mapMusic(fadeMs?: number): void;
  /** The music stops for it and goes on afterwards; resolves when it ended. */
  jingle(sound: string): Promise<void>;
  /** Starts, stops or switches over (`undefined`) an entity's Sound; false when it has none. */
  node(entity: Entity, on?: boolean): boolean;
  /** Takes the high tones out of everything (0 = clear, 1 = under water) over `ms`. */
  muffle(amount: number, ms?: number): void;
  /** 0..1, as the player's sliders. */
  volume(what: SoundGroup | "master"): number;
  setVolume(what: SoundGroup | "master", volume: number): void;
  /** The track that plays, '' = none. */
  readonly currentMusic: string;
}

/** Everything a running event can touch. Built by the EventRuntime; faked in tests. */
export interface EventContext {
  /** The event's own entity. */
  entity: Entity;
  /** Editor id of the event's entity (self switch owner). */
  entityId: string;
  /** Whoever started the run: who entered, left, interacted, bumped or sent the signal (the target `other`). */
  other?: Entity;
  /** What the signal that started the run carries (a script's `emit(name, data)`); params with `{ $signal: key }` read it. */
  signalData?: Readonly<Record<string, unknown>>;
  /** Current map id (re-read on every command; a warp changes it). */
  getMapId(): string;
  flags: GameFlags;
  inventory: Inventory;
  ui: EventUI;
  /** The dialogues, speakers and translations. */
  texts: GameTexts;
  clock: EventClock;
  ops: EntityOps;
  maps: MapService;
  /** Fires a custom EventBus event. */
  emit(event: string, payload: unknown): void;
  /** Sends a signal from this event's entity (Emit Signal): states listening to it start on the next update. */
  sendSignal?(name: string): void;
  warn(message: string): void;
  /** Logs `message` only the first time `key` is seen (per runtime). */
  warnOnce(key: string, message: string): void;
  /** Random number in [0, 1). */
  random(): number;
  /** Common event for `callCommonEvent`; without it every call is skipped with a warning. */
  getCommonEvent?(id: string): CommonEvent | undefined;
  /** Calls methods of project scripts (the Call Script command); without it every call is skipped with a warning. */
  scripts?: ScriptBridge;
  /** Evaluates the conditions plugins add (game/src/plugins); without it they are false. */
  pluginCondition?: (condition: PluginCondition, ctx: ConditionContext) => boolean;
  /** Saved games (Save Game / Load Game); without it both commands are skipped with a warning. */
  saves?: SaveService;
  /** The game's camera; without it the camera commands are skipped with a warning. */
  camera?: CameraService;
  /** The game's sound; without it (no Web Audio) the audio commands are skipped with a warning. */
  audio?: AudioService;
  /** Scenes at runtime; without it Spawn Scene and Destroy Node are skipped with a warning. */
  scenes?: SceneService;
  /** The graph debugger (debugger.ts): told which node each run is on, may hold a run at a breakpoint. */
  debug?: RunDebugger;
  /** Who the run belongs to, for the debugger (the map, the node, the state). */
  owner?: RunOwner;
}

/** Who a run belongs to: a state's graph of a node on a map (by its index), or a common event while it is called. */
export interface RunOwner {
  map: string;
  entity: string;
  state?: number;
}

/** What the interpreter tells the debugger. `enter` may return a promise: the run waits there (a breakpoint). */
export interface RunDebugger {
  begin(run: DebugRun): void;
  enter(run: DebugRun, nodeId: string, common: string | null): Promise<void> | void;
  leave(run: DebugRun, nodeId: string): void;
  end(run: DebugRun): void;
}

/** One running event as the debugger sees it. */
export interface DebugRun {
  readonly id: number;
  readonly owner: RunOwner | undefined;
  /** Every node it is on now (several while a Parallel runs). */
  readonly activeNodeIds: readonly string[];
}

/** Saves and loads the game in named slots (core/saveGame.ts; the Game scene implements it). */
export interface SaveService {
  /** Writes the slot; false when nothing could be written (blocked storage). */
  save(slot: string): Promise<boolean>;
  /** Restores the slot (the map it was saved on is loaded); false when the slot is empty or unreadable. */
  load(slot: string): Promise<boolean>;
  exists(slot: string): boolean;
}

/** What the script host (game/src/scripting) offers the event commands: calling a script's methods. */
export interface ScriptBridge {
  /**
   * Calls `method` of the script attached to `entity` (or of the autoload `autoload`) with positional `args` or named `values`
   * (Call Script's fields of a method with declared params). The promise resolves with its result
   * (a method that fails is reported by the script host and resolves undefined); null when there is no such script or method.
   */
  call(target: { entity: Entity } | { autoload: string }, method: string, args: unknown[], values?: Readonly<Record<string, unknown>>): Promise<unknown> | null;
}

export interface CommandRuntime {
  ctx: EventContext;
  signal: AbortSignal;
  /** Awaits `promise` but rejects with CancelledError as soon as the event is cancelled. */
  guard<T>(promise: Promise<T>): Promise<T>;
  /** Gives the node's output pins their values (a call's `result`, Spawn Scene's `node`): later nodes read them through data wires. */
  output?(values: Record<string, unknown>): void;
}

export type CommandHandler = (node: GraphNode, rt: CommandRuntime) => NodeResult | Promise<NodeResult>;

export class CancelledError extends Error {
  constructor() {
    super("event cancelled");
    this.name = "CancelledError";
  }
}
