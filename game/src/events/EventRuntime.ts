import type { GraphDebugger } from "./debugger";
import { entryBlocks, entryPriority, type CommonEvent, type EventGraph, type EventState, type GameDatabase, type GraphNode, type PluginCondition } from "@shared/engine/index.ts";
import type { ConditionContext } from "./conditions";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { EventComponent } from "@/ecs/components/EventComponent";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { ColliderComponent } from "@/ecs/components/ColliderComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { MoveRouteComponent } from "@/ecs/components/MoveRouteComponent";
import type { SpriteRegistry } from "@/data/spriteRegistry";
import { gameState } from "@/core/GameState";
import { EventBus, Events } from "@/utils/EventBus";
import { AppearanceOverrides } from "./AppearanceOverrides";
import { GameFlags } from "./GameFlags";
import { gameTexts, type GameTexts } from "@/text/GameTexts";
import type { TextScope } from "@/text/say";
import { Inventory } from "./Inventory";
import { GameClock } from "./GameClock";
import { StateSelector } from "./StateSelector";
import { WorldEntityOps } from "./WorldEntityOps";
import { EventInterpreter, type RunResult } from "./EventInterpreter";
import type { AudioService, CameraService, EventContext, EventUI, MapService, SaveService, SceneService, ScriptBridge } from "./types";

const NO_SIGNALS: SentSignal[] = [];
/** The Self of a graph run with no node (an autoload's `game.run`): no component is found on it. */
const NO_ENTITY: Entity = -1;

const runKey = (entity: Entity, entryId: string): string => `${entity}:${entryId}`;

/** A step this far along (share of a tile, about 3 px) still counts as "about to move" and is taken back. */
const FRESH_STEP = 0.1;

export interface EventRuntimeOptions {
  world: World;
  sprites: SpriteRegistry;
  ui: EventUI;
  /** The dialogues, speakers and translations (default: the game's). */
  texts?: GameTexts;
  maps: MapService;
  database?: Pick<GameDatabase, "switches" | "variables"> & Partial<Pick<GameDatabase, "stages" | "texts">>;
  /** Looks up a common event for `callCommonEvent`. */
  commonEvent?: (id: string) => CommonEvent | undefined;
  /** Locks player input for a reason; returns the release function. Default: `gameState.lockInput`. */
  lockInput?: (reason: string) => () => void;
  /** Fires a custom event on the bus. Default: `EventBus.emit`. */
  emit?: (event: string, payload: unknown) => void;
  warn?: (message: string) => void;
  random?: () => number;
  /** Called when a command swaps to a character (the game loads it if it has not been loaded yet). */
  ensureCharacter?: (id: string) => void;
}

export interface StartOptions {
  /** Blocking events lock player input and exclude each other (only one at a time). Default: the event node's `blocks`. */
  blocking?: boolean;
  /** On Interact: the entity turns towards this entity (when it is solid) before the run starts. */
  faceTarget?: Entity;
  /** Whoever started the run (who entered, interacted, bumped, sent the signal): the command target `other`. */
  other?: Entity;
  /** What the signal that started the run carries (params that take `{ $signal: key }` read it). */
  data?: Readonly<Record<string, unknown>>;
}

/** A signal on its way to the states listening to it. */
export interface SentSignal {
  name: string;
  sender: Entity;
  /** Editor id of the sender (what an On Signal node's `from` names). */
  senderId: string;
  /** The id of the sender's Area node a body signal came from (a node may listen to just that Area). */
  via?: string;
  /** Who made it send it (the body that stepped in or out): the listener's command target Other. */
  cause?: Entity;
  /** What it carries (a script's `emit(name, data)`): plain values by name. */
  data?: Readonly<Record<string, unknown>>;
}

export interface RunningEvent {
  entity: Entity;
  entityId: string;
  state: EventState;
  /** The event node the run started from. */
  entry: GraphNode;
  blocking: boolean;
  interpreter: EventInterpreter;
  /** Resolves when the run ended (completed, cancelled or errored). */
  done: Promise<RunResult>;
}

/**
 * Owns the event runtime state of one game: global switches/variables/inventory, the clock, the state
 * selector and the running interpreters. The TriggerSystem decides WHEN events start; this class
 * decides whether they may, builds their context and keeps the input lock.
 *
 * Rules:
 *  - one run per event node at a time (an event node cannot interrupt itself); one entity may run several of its event
 *    nodes at once (a background On Timer while On Interact talks);
 *  - at most one BLOCKING run at a time; it holds the `event` input lock until it ends;
 *  - runs whose event node does not block run in the background (several at once);
 *  - `cancelAll` (map switch) cancels every interpreter and releases the lock immediately.
 */
export class EventRuntime {
  public readonly flags: GameFlags;
  public readonly inventory = new Inventory();
  /** `changeSprite` overrides that outlive an event state (map / forever). Not part of the flags. */
  public readonly appearance = new AppearanceOverrides();
  public readonly clock = new GameClock();
  public readonly ops: WorldEntityOps;
  public readonly states: StateSelector;
  public readonly ui: EventUI;
  public readonly texts: GameTexts;
  public readonly maps: MapService;
  public mapId = "";

  private readonly options: EventRuntimeOptions;
  private readonly world: World;
  private readonly lockInput: (reason: string) => () => void;
  private readonly emitEvent: (event: string, payload: unknown) => void;
  private readonly warnFn: (message: string) => void;
  private readonly random: () => number;
  private readonly commonEvent: (id: string) => CommonEvent | undefined;
  private readonly warned = new Set<string>();
  /** Runs by `entity:entryId`. */
  private readonly running = new Map<string, RunningEvent>();
  private readonly releases = new Map<RunningEvent, () => void>();
  private blockingRun: RunningEvent | null = null;
  /** Signals sent since the TriggerSystem last took them (Emit Signal, an Area's body_entered / body_exited). */
  private signals: SentSignal[] = [];
  private dirty = true;
  /** Counts how often the states were selected again: something they depend on changed. */
  public revision = 0;
  private readonly finishListeners = new Set<(run: RunningEvent, result: RunResult) => void>();
  private readonly disposers: Array<() => void> = [];
  /** Set by the plugin host (game/src/plugins): evaluates the conditions plugins add. */
  private pluginConditionFn: ((condition: PluginCondition, ctx: ConditionContext) => boolean) | null = null;
  /** Set by the script host (game/src/scripting): evaluates the conditions scripts add (`script.<id>.<name>`). */
  private scriptConditionFn: ((condition: PluginCondition, ctx: ConditionContext) => boolean) | null = null;
  private scriptBridge: ScriptBridge | null = null;
  /** Saved games (set by the Game scene); the Save / Load commands skip without it. */
  public saves: SaveService | null = null;
  /** The game's camera (the Game scene sets it): the camera commands and `game.camera`. */
  public camera: CameraService | null = null;
  /** The game's sound (the Game scene sets it): the audio commands and `game.audio`. */
  public audio: AudioService | null = null;
  /** Scenes at runtime (the Game scene sets it): Spawn Scene / Destroy Node and `game.spawn` / `node.destroy()`. */
  public scenes: SceneService | null = null;
  private readonly signalListeners = new Set<(signal: SentSignal) => void>();
  /** Signal names scripts listen to (`connect`), counted: the TriggerSystem only makes the built-in ones while someone listens. */
  private readonly listenedNames = new Map<string, number>();
  private readonly pluginCondition = (condition: PluginCondition, ctx: ConditionContext): boolean => {
    if (condition.kind.startsWith("script.")) return this.scriptConditionFn?.(condition, ctx) ?? false;
    return this.pluginConditionFn?.(condition, ctx) ?? false;
  };

  /** The graph debugger every run reports to (debugger.ts); null = none (the game sets one on the dev server or with `?debug=1`). */
  public debugger: GraphDebugger | null = null;

  constructor(options: EventRuntimeOptions) {
    this.options = options;
    this.world = options.world;
    this.ui = options.ui;
    this.texts = options.texts ?? gameTexts;
    this.maps = options.maps;
    this.lockInput = options.lockInput ?? ((reason) => gameState.lockInput(reason));
    this.emitEvent = options.emit ?? ((event, payload) => void EventBus.emit(event, payload));
    this.warnFn = options.warn ?? ((m) => console.warn(m));
    this.random = options.random ?? Math.random;
    this.commonEvent = options.commonEvent ?? (() => undefined);
    this.flags = new GameFlags(options.database);
    this.ops = new WorldEntityOps(this.world, options.sprites, (m) => this.warn(m), this.appearance, () => this.mapId, options.ensureCharacter);
    this.states = new StateSelector({
      world: this.world,
      flags: this.flags,
      inventory: this.inventory,
      sprites: options.sprites,
      getMapId: () => this.mapId,
      warn: (m) => this.warn(m),
      afterApply: (entity) => this.ops.applyStoredAppearance(entity),
      pluginCondition: this.pluginCondition,
    });
    this.disposers.push(this.flags.subscribe(() => (this.dirty = true)));
    this.disposers.push(this.inventory.subscribe(() => (this.dirty = true)));
  }

  // ── logging ───────────────────────────────────────────────────────────────────────────────────

  public warn(message: string): void {
    this.warnFn(message);
  }

  public warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.warnFn(message);
  }

  // ── queries ───────────────────────────────────────────────────────────────────────────────────

  public get isBlocking(): boolean {
    return this.blockingRun !== null;
  }

  /** Whether that event node of the entity runs (without `entryId`: whether any of its event nodes does). */
  public isRunning(entity: Entity, entryId?: string): boolean {
    if (entryId !== undefined) return this.running.has(runKey(entity, entryId));
    for (const run of this.running.values()) if (run.entity === entity) return true;
    return false;
  }

  /** The run of that event node of the entity (without `entryId`: its first run, if any). */
  public getRunning(entity: Entity, entryId?: string): RunningEvent | undefined {
    if (entryId !== undefined) return this.running.get(runKey(entity, entryId));
    for (const run of this.running.values()) if (run.entity === entity) return run;
    return undefined;
  }

  /** Every run going on. */
  public allRuns(): RunningEvent[] {
    return [...this.running.values()];
  }

  /** Every run of the entity. */
  public runsOf(entity: Entity): RunningEvent[] {
    return [...this.running.values()].filter((r) => r.entity === entity);
  }

  public get runningCount(): number {
    return this.running.size;
  }

  /** Editor id of an entity (the id a map gives it), or a stand-in for one the map did not place. */
  public editorIdOf(entity: Entity): string {
    return this.world.getComponent(entity, EntityInfoComponent)?.editorId ?? `entity#${entity}`;
  }

  /**
   * Queues a signal sent by `sender` (`via`: the id of its Area node it came from; `cause`: who made it send it, the
   * body that stepped in); the TriggerSystem starts the On Signal nodes that listen to it.
   */
  public sendSignal(sender: Entity, name: string, via?: string, cause?: Entity, data?: Readonly<Record<string, unknown>>): void {
    const clean = name.trim();
    if (!clean) return;
    const signal: SentSignal = {
      name: clean,
      sender,
      senderId: this.editorIdOf(sender),
      ...(via ? { via } : {}),
      ...(cause !== undefined ? { cause } : {}),
      ...(data !== undefined ? { data } : {}),
    };
    this.signals.push(signal);
    for (const listener of [...this.signalListeners]) {
      try {
        listener(signal);
      } catch (err) {
        this.warn(`[Event] a signal listener for "${clean}" threw: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /** Runs `listener` for every signal sent from now on, as it is sent (scripts' `connect`). Returns the way to stop. */
  public onSignal(listener: (signal: SentSignal) => void): () => void {
    this.signalListeners.add(listener);
    return () => this.signalListeners.delete(listener);
  }

  /**
   * Says that something outside the graphs (a script's `connect`) listens to `name`, so the built-in signal of that name is
   * made (the TriggerSystem skips the work for signals nobody listens to). Returns the release; counted per call.
   */
  public listenSignal(name: string): () => void {
    const clean = name.trim();
    if (!clean) return () => {};
    this.listenedNames.set(clean, (this.listenedNames.get(clean) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const left = (this.listenedNames.get(clean) ?? 1) - 1;
      if (left > 0) this.listenedNames.set(clean, left);
      else this.listenedNames.delete(clean);
    };
  }

  /** The signal names scripts listen to right now. */
  public get scriptListenedSignals(): ReadonlySet<string> {
    return new Set(this.listenedNames.keys());
  }

  /** Installs (or with null removes) the script host's evaluator of the conditions scripts add; states are re-selected on the next update. */
  public setScriptConditions(fn: ((condition: PluginCondition, ctx: ConditionContext) => boolean) | null): void {
    this.scriptConditionFn = fn;
    this.dirty = true;
  }

  /** Installs (or with null removes) what the Call Script command calls through. */
  public setScriptBridge(bridge: ScriptBridge | null): void {
    this.scriptBridge = bridge;
  }

  /** The signals sent since the last call (the queue is emptied). */
  public takeSignals(): SentSignal[] {
    if (this.signals.length === 0) return NO_SIGNALS;
    const out = this.signals;
    this.signals = [];
    return out;
  }

  public onFinished(listener: (run: RunningEvent, result: RunResult) => void): () => void {
    this.finishListeners.add(listener);
    return () => this.finishListeners.delete(listener);
  }

  // ── lifecycle ─────────────────────────────────────────────────────────────────────────────────

  /** Called once per game update: advances event time and re-selects states after state changes. */
  public update(delta: number): void {
    this.clock.tick(delta);
    if (this.dirty) {
      this.dirty = false;
      this.revision++;
      this.states.refreshAll();
    }
  }

  /** The states of another map's entities in a world of their own (a connected map seen from this one): how they look now. */
  public statesOf(world: World, mapId: string): StateSelector {
    const { sprites, ensureCharacter } = this.options;
    const ops = new WorldEntityOps(world, sprites, (m) => this.warn(m), this.appearance, () => mapId, ensureCharacter);
    return new StateSelector({
      world,
      flags: this.flags,
      inventory: this.inventory,
      sprites,
      getMapId: () => mapId,
      warn: (m) => this.warn(m),
      afterApply: (entity) => void ops.applyStoredAppearance(entity),
      pluginCondition: this.pluginCondition,
    });
  }

  /** A map was (re)built: events of the old one are gone, states are selected for the new entities. */
  public onMapLoaded(mapId: string): void {
    this.cancelAll();
    this.mapId = mapId;
    this.dirty = false;
    this.appearance.onMapChanged();
    this.states.refreshAll();
    // Entities without an Event (the player) are not visited by the state selector.
    for (const [entity] of this.world.view(EntityInfoComponent)) this.ops.applyStoredAppearance(entity);
  }

  /**
   * The player is about to leave this map by a warp: runs the active `mapLeave` states and resolves when all
   * of them ended (input stays locked meanwhile). The event that warps keeps running; only other entities'
   * states start. Call it before the map is torn down.
   */
  public async runMapLeave(): Promise<void> {
    const found: Array<{ entity: Entity; index: number; entry: GraphNode }> = [];
    for (const [entity, ev] of this.world.view(EventComponent)) {
      if (ev.activeState < 0) continue;
      for (const entry of ev.entriesOf(ev.activeState, "onMapLeave")) {
        if (!this.running.has(runKey(entity, entry.id))) found.push({ entity, index: ev.activeState, entry });
      }
    }
    found.sort((a, b) => entryPriority(b.entry) - entryPriority(a.entry));
    const runs: RunningEvent[] = [];
    for (const f of found) {
      const run = this.start(f.entity, f.index, f.entry, { blocking: false });
      if (run) runs.push(run);
    }
    if (runs.length === 0) return;
    const release = this.lockInput("mapLeave");
    try {
      await Promise.all(runs.map((r) => r.done));
    } finally {
      release();
    }
  }

  /** Forces a state re-evaluation on the next update. */
  public markDirty(): void {
    this.dirty = true;
  }

  /** Installs (or with null removes) the evaluator of plugin conditions; states are re-selected on the next update. */
  public setPluginConditions(fn: ((condition: PluginCondition, ctx: ConditionContext) => boolean) | null): void {
    this.pluginConditionFn = fn;
    this.dirty = true;
  }

  /**
   * Starts a run of the state's event node `entry` (the node, or its id; none: the state's first event node). Refused
   * while that event node already runs, or for a blocking run while another blocking run goes on.
   */
  public start(entity: Entity, stateIndex: number, entry?: GraphNode | string, options: StartOptions = {}): RunningEvent | null {
    const ev = this.world.getComponent(entity, EventComponent);
    const state = ev?.states[stateIndex];
    if (!ev || !state) return null;
    const node = entry === undefined ? ev.entriesOf(stateIndex)[0] : typeof entry === "string" ? state.graph.nodes.find((n) => n.id === entry) : entry;
    if (!node) return null;
    const blocking = options.blocking ?? entryBlocks(node);
    const key = runKey(entity, node.id);
    if (this.running.has(key)) return null;
    if (blocking && this.blockingRun) return null;

    // Turning to the player: only for solid entities (zones that are not solid do not turn), when the node asks for it.
    const faceTarget = options.faceTarget;
    const faces = node.params.face !== false;
    const faceNow = () => {
      if (faceTarget === undefined || !faces) return;
      const solid = this.world.getComponent(entity, ColliderComponent)?.isSolid ?? false;
      if (solid) this.ops.faceTowards(entity, faceTarget);
    };
    // An NPC that only just set off (it was about to move when the player pressed the key) stays where it is;
    // one further along finishes its step first, so the text never opens while it still walks.
    if (faceTarget !== undefined) this.holdFreshStep(entity);
    const stepping = this.isStepping(entity);
    if (!stepping) faceNow();

    const entityId = this.editorIdOf(entity);
    const ctx = this.createContext(entity, entityId, options.other, options.data, stateIndex);
    const interpreter = new EventInterpreter(state.graph, ctx, node.id);

    const run: RunningEvent = { entity, entityId, state, entry: node, blocking, interpreter, done: Promise.resolve("completed") };
    this.running.set(key, run);
    if (blocking) {
      this.blockingRun = run;
      this.releases.set(run, this.lockInput("event"));
    }
    this.emitBus(Events.EVENT_STARTED, { entity: entityId, map: this.mapId, stateId: state.id, entryId: node.id, blocking });

    const started = stepping
      ? this.untilStill(run).then(() => {
          if (this.running.get(key) === run) faceNow();
          return interpreter.run();
        })
      : interpreter.run();
    run.done = started.then((result) => {
      this.finish(run, result);
      return result;
    });
    return run;
  }

  /** Takes back a step that began this frame (not a route's): the entity stays on its tile instead of drifting off. */
  private holdFreshStep(entity: Entity): void {
    const grid = this.world.getComponent(entity, GridMovementComponent);
    const transform = this.world.getComponent(entity, TransformComponent);
    if (!grid || !transform || !grid.isMoving || grid.progress >= FRESH_STEP) return;
    if (this.world.getComponent(entity, MoveRouteComponent)?.active) return;
    transform.x = grid.startX;
    transform.y = grid.startY;
    grid.isMoving = false;
    grid.progress = 0;
    grid.pendingDirection = null;
    grid.holdDuration = 0;
  }

  private isStepping(entity: Entity): boolean {
    return this.world.getComponent(entity, GridMovementComponent)?.isMoving === true;
  }

  /** Resolves once the entity of `run` stands still (or the run was cancelled meanwhile). */
  private async untilStill(run: RunningEvent): Promise<void> {
    const never = new AbortController().signal;
    while (this.running.get(runKey(run.entity, run.entry.id)) === run && this.isStepping(run.entity)) {
      try {
        await this.clock.nextFrame(never);
      } catch {
        return;
      }
    }
  }

  /** Cancels that event node's run of the entity (without `entryId`: every run of the entity). */
  public cancel(entity: Entity, entryId?: string): void {
    const runs = entryId !== undefined ? [this.running.get(runKey(entity, entryId))].filter((r): r is RunningEvent => !!r) : this.runsOf(entity);
    for (const run of runs) {
      run.interpreter.cancel();
      this.finish(run, "cancelled");
    }
  }

  public cancelAll(): void {
    this.signals = [];
    for (const run of [...this.running.values()]) {
      run.interpreter.cancel();
      this.finish(run, "cancelled");
    }
    this.clock.clear();
  }

  /** Stops everything and unsubscribes (scene shutdown). */
  public destroy(): void {
    this.cancelAll();
    this.finishListeners.clear();
    this.signalListeners.clear();
    for (const d of this.disposers.splice(0)) d();
  }

  private finish(run: RunningEvent, result: RunResult): void {
    const key = runKey(run.entity, run.entry.id);
    if (this.running.get(key) !== run) return; // already finished (cancel + natural end)
    this.running.delete(key);
    if (this.blockingRun === run) this.blockingRun = null;
    this.releases.get(run)?.();
    this.releases.delete(run);
    this.dirty = true;
    this.emitBus(Events.EVENT_ENDED, { entity: run.entityId, map: this.mapId, stateId: run.state.id, entryId: run.entry.id, blocking: run.blocking, result });
    for (const l of [...this.finishListeners]) l(run, result);
  }

  private emitBus(event: string, payload: unknown): void {
    try {
      EventBus.emit(event, payload);
    } catch (err) {
      this.warn(`[Event] listener for ${event} threw: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Runs a graph outside any event state (a script's `game.run`): in the context of `entity` (null: none, so Self finds
   * nothing), not listed as a run of an event node, cancelled with `signal`. `blocking` locks the player's input meanwhile.
   */
  public runGraph(graph: EventGraph, entity: Entity | null, options: { other?: Entity; signal?: AbortSignal; blocking?: boolean; data?: Readonly<Record<string, unknown>> } = {}): Promise<RunResult> {
    if (options.signal?.aborted) return Promise.resolve("cancelled");
    const ctx = this.createContext(entity ?? NO_ENTITY, entity === null ? "" : this.editorIdOf(entity), options.other, options.data);
    const interpreter = new EventInterpreter(graph, ctx);
    const stop = () => interpreter.cancel();
    options.signal?.addEventListener("abort", stop, { once: true });
    const release = options.blocking ? this.lockInput("script") : null;
    return interpreter.run().finally(() => {
      options.signal?.removeEventListener("abort", stop);
      release?.();
    });
  }

  /** What a script says something with (`node.say`, `game.dialogue`); an event's commands have their context. */
  public textScope(entityId: string): TextScope {
    return { texts: this.texts, flags: this.flags, ui: this.ui, mapId: this.mapId, entityId, random: this.random };
  }

  private createContext(entity: Entity, entityId: string, other?: Entity, data?: Readonly<Record<string, unknown>>, stateIndex?: number): EventContext {
    return {
      entity,
      entityId,
      ...(this.debugger ? { debug: this.debugger, owner: { map: this.mapId, entity: entityId, ...(stateIndex !== undefined ? { state: stateIndex } : {}) } } : {}),
      ...(other !== undefined ? { other } : {}),
      ...(data !== undefined ? { signalData: data } : {}),
      getMapId: () => this.mapId,
      flags: this.flags,
      inventory: this.inventory,
      ui: this.ui,
      texts: this.texts,
      clock: this.clock,
      ops: this.ops,
      maps: this.maps,
      emit: (event, payload) => this.emitEvent(event, payload),
      sendSignal: (name) => this.sendSignal(entity, name),
      warn: (m) => this.warn(m),
      warnOnce: (key, m) => this.warnOnce(key, m),
      random: this.random,
      getCommonEvent: (id) => this.commonEvent(id),
      ...(this.scriptBridge ? { scripts: this.scriptBridge } : {}),
      ...(this.saves ? { saves: this.saves } : {}),
      ...(this.camera ? { camera: this.camera } : {}),
      ...(this.audio ? { audio: this.audio } : {}),
      ...(this.scenes ? { scenes: this.scenes } : {}),
      pluginCondition: this.pluginCondition,
    };
  }
}
