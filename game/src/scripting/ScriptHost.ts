import { COMMAND_CATALOG, commandsToGraph, createCommand, getCommandDef, type PluginCondition } from "@shared/engine/index.ts";
import {
  cleanPropValues,
  methodArguments,
  methodFunction,
  parseScriptNodeType,
  scriptCommandDefs,
  scriptVarDecls,
  scriptNodeType,
  type AutoloadHandle,
  type AudioApi,
  type CameraApi,
  type Facing,
  type TweenOptions,
  type FireOptions,
  type GameApi,
  type NodeRef,
  type Point,
  type PropDefs,
  type RandomApi,
  type ResourceRecord,
  type RunOptions,
  type ScriptCallContext,
  type ScriptDef,
  type TileRef,
  type TweenProps,
  type UiMenuItem,
} from "@shared/script/index.ts";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { GroupsComponent } from "@/ecs/components/GroupsComponent";
import { ScriptComponent } from "@/ecs/components/ScriptComponent";
import { ParentComponent } from "@/ecs/components/ParentComponent";
import { PlatformComponent } from "@/ecs/components/PlatformComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { FreeMovementComponent } from "@/ecs/components/FreeMovementComponent";
import { CameraComponent } from "@/ecs/components/CameraComponent";
import { DEFAULT_CAMERA, cameraLook } from "@shared/engine/camera.ts";
import { TILE_SIZE } from "@shared/engine/constants.ts";
import { heldKeys, keysOf } from "@/input/keys";
import { heldDirection } from "@/input/moveInput";
import { settingsStore } from "@/core/SettingsStore";
import { lookState } from "@/look/lookState";
import { sunState } from "@/lighting/sunState";
import { seededRandom } from "./random";
import { platformCovers } from "@/ecs/systems/PlatformSystem";
import { tileOfAnchor } from "@/ecs/systems/AIPathSystem";
import { gameState } from "@/core/GameState";
import { EventBus, Events } from "@/utils/EventBus";
import type { EventRuntime } from "@/events/EventRuntime";
import type { TriggerSystem } from "@/events/TriggerSystem";
import type { ConditionContext } from "@/events/conditions";
import { registerCommandHandler, unregisterCommandHandler } from "@/events/commands/registry";
import { CancelledError, type CommandHandler, type SaveService, type ScriptBridge } from "@/events/types";
import { jsonClone, slotName, type ScriptsSave } from "@/core/saveGame";
import type { AutoloadEntry } from "./data";
import { scriptErrors, scriptLogs, type ScriptErrors, type ScriptLogs } from "./errors";
import { scriptTimings, type ScriptTimings } from "./timings";
import { pluginOfName } from "@shared/plugins/registry.ts";
import type { GamePack } from "@shared/script/packs.ts";
import { inlineText, playDialogue } from "@/text/say";
import { DIALOGUE_CANCEL } from "@shared/text/dialogues.ts";
import { NodeRefImpl, easing, scriptVarType, varsProxy, type NodeEnv } from "./nodeRef";
import { withScripts, type ScriptRegistry, type ScriptSource } from "./registry";
import { ScriptSystem } from "./ScriptSystem";

export interface ScriptHostOptions {
  world: World;
  runtime: EventRuntime;
  registry: ScriptRegistry;
  /** Starts the event nodes scripts define (`game.fire`) and answers `node.canSee`; without it they never start / see nothing. */
  triggers?: Pick<TriggerSystem, "fire" | "sees">;
  /** The kind of ground of a tile (the map's Terrain kinds). */
  terrainAt?: (col: number, row: number) => string;
  /** A custom data layer's value of the topmost tile at a cell (docs/tilesets.md). */
  tileData?: (col: number, row: number, name: string) => string | number | boolean | undefined;
  /** The records of the resource tables by id. */
  resources?: ReadonlyMap<string, readonly ResourceRecord[]>;
  /** Scripts that live for the whole game with no node. */
  autoloads?: readonly AutoloadEntry[];
  /** The project's script packs with their settings (`game.pack(id)`; their autoloads are in `autoloads`). */
  packs?: readonly GamePack[];
  /** Where script errors are collected (default: the game's list, shown by the debug HUD). */
  errors?: ScriptErrors;
  /** Where `game.log` writes (default: the game's one script log). */
  logs?: ScriptLogs;
  /** Where the time each script takes per frame is counted (default: the game's, shown by the debug HUD). */
  timings?: ScriptTimings;
  warn?: (message: string) => void;
  /** Whether the game waits (a cutscene runs or input is locked): `process` is skipped then, unless `processAlways`. */
  isPaused?: () => boolean;
  /** Saved games (`game.save` / `game.load`); without it they resolve false. */
  saves?: SaveService;
  /** `game.random` (default: seeded from Math.random). */
  random?: RandomApi;
  /** What enabled plugins give scripts (`game.plugin(id)`, their records, scripts and autoloads); without it every plugin answers null. */
  plugins?: PluginsPort;
}

/** The running plugins as the scripts meet them (the PluginHost). */
export interface PluginsPort {
  /** `game.plugin(id)`. */
  scriptApi(id: string): object | null;
  /** A running plugin's collection (`<pluginId>.<collectionId>`): `game.resources` reads it like a resource table. */
  collection?(key: string): readonly ResourceRecord[] | undefined;
  /** The scripts the running plugins ship (`<pluginId>:<name>`), beside the project's. */
  scripts?(): ReadonlyMap<string, ScriptDef>;
  /** The autoloads the running plugins declare; they start after the project's. */
  autoloads?(): readonly AutoloadEntry[];
}

/** A script running: on an entity, or (an autoload) on nothing. */
interface Instance {
  readonly id: string;
  /** The autoload's name; '' for a node's script. */
  readonly autoload: string;
  readonly entity: Entity | null;
  readonly rawProps: Record<string, unknown>;
  def: ScriptDef;
  state: object;
  props: Record<string, unknown>;
  phase: "entered" | "ready" | "gone";
  readonly self: Record<string, unknown>;
  scope: Scope;
  readonly controller: AbortController;
  readonly disposers: Set<() => void>;
}

/** The world as one instance sees it: its own references (the same entity gives the same object), connections and lifetime. */
interface Scope {
  readonly owner: Instance | null;
  readonly refs: Map<Entity, NodeRefImpl>;
  readonly env: NodeEnv;
  readonly game: GameApi;
  readonly detached: NodeRefImpl;
  ref(entity: Entity | undefined): NodeRef | null;
}

interface Tween {
  entity: Entity;
  from: Required<TweenProps>;
  to: TweenProps;
  ms: number;
  elapsed: number;
  ease: (t: number) => number;
  collide: boolean;
  /** Bodies standing on the platform when it set off: moved by the same amount. */
  riders: Entity[];
  signal: AbortSignal;
  resolve: () => void;
}

const isThenable = (v: unknown): v is PromiseLike<unknown> => typeof v === "object" && v !== null && typeof (v as { then?: unknown }).then === "function";
const RESERVED = new Set(["node", "props", "state", "vars", "game"]);

/**
 * Runs the project's scripts over the game (docs/game-runtime.md "Scripts"): one instance per entity with a Script component
 * (created when it appears, ended when it is destroyed or the map changes) and one per autoload (for the whole game). It owns
 * what a script reaches: its `NodeRef`s, the `GameApi`, the tweens, and the graph nodes scripts add (`script.<id>.<name>`).
 * Every call into script code is caught: the error is reported once (scripts/errors.ts) and the game goes on.
 */
export class ScriptHost {
  public readonly system: ScriptSystem;
  public readonly errors: ScriptErrors;
  public readonly logs: ScriptLogs;
  public readonly timings: ScriptTimings;

  private readonly world: World;
  private readonly runtime: EventRuntime;
  private readonly registry: ScriptSource;
  /** The resource tables the scripts declare. */
  private readonly tables: Pick<ScriptRegistry, "resources">;
  private readonly triggers?: Pick<TriggerSystem, "fire" | "sees">;
  private readonly random: RandomApi;
  private readonly terrainAt: (col: number, row: number) => string;
  private readonly tileData: (col: number, row: number, name: string) => string | number | boolean | undefined;
  private readonly resources: ReadonlyMap<string, readonly ResourceRecord[]>;
  private readonly autoloadEntries: readonly AutoloadEntry[];
  private readonly packs: ReadonlyMap<string, GamePack>;
  private readonly warnFn: (message: string) => void;
  private readonly pausedFn: () => boolean;
  private readonly hostController = new AbortController();
  private readonly instances = new Set<Instance>();
  private readonly byEntity = new Map<Entity, Instance>();
  private readonly autoloads = new Map<string, Instance>();
  /** Entities whose script could not be started (not found); tried again when the registry changes. */
  private readonly unavailable = new Set<Entity>();
  private readonly tweens = new Set<Tween>();
  private readonly registered: Array<{ type: string; handler?: CommandHandler }> = [];
  private readonly warned = new Set<string>();
  private readonly disposers: Array<() => void> = [];
  private lockCounter = 0;
  private active = false;
  private readonly saves?: SaveService;
  private readonly plugins?: PluginsPort;
  /** Saved node-script data of a game being loaded, by node id: handed to the instances its map creates, then dropped. */
  private pendingNodes = new Map<string, unknown>();
  /** The loaded saved game's state of plugin autoloads (`<pluginId>.<name>`) that are not running: written back as it is. */
  private keptAutoloads: Record<string, unknown> = {};

  constructor(options: ScriptHostOptions) {
    this.world = options.world;
    this.runtime = options.runtime;
    this.tables = options.registry;
    this.registry = withScripts(options.registry, new Map(options.plugins?.scripts?.() ?? []));
    this.triggers = options.triggers;
    this.terrainAt = options.terrainAt ?? (() => "");
    this.tileData = options.tileData ?? (() => undefined);
    this.resources = options.resources ?? new Map();
    // The plugins' autoloads come after the project's; a name the project already uses is the project's.
    const own = options.autoloads ?? [];
    this.autoloadEntries = [...own, ...(options.plugins?.autoloads?.() ?? []).filter((a) => !own.some((o) => o.name === a.name))];
    this.packs = new Map((options.packs ?? []).map((p) => [p.id, p]));
    this.errors = options.errors ?? scriptErrors;
    this.logs = options.logs ?? scriptLogs;
    this.timings = options.timings ?? scriptTimings;
    this.warnFn = options.warn ?? ((m) => console.warn(m));
    this.pausedFn = options.isPaused ?? (() => this.runtime.isBlocking || gameState.isInputLocked);
    this.saves = options.saves;
    this.random = options.random ?? seededRandom();
    this.plugins = options.plugins;
    this.system = new ScriptSystem(this);
  }

  // ── lifecycle of the host ─────────────────────────────────────────────────────────────────────

  /** Hooks the host into the runtime (Call Script, script conditions), adds the graph nodes and starts the autoloads. */
  public activate(): void {
    if (this.active) return;
    this.active = true;
    this.runtime.setScriptBridge(this.bridge);
    this.runtime.setScriptConditions((condition, ctx) => this.evaluateCondition(condition, ctx));
    this.refreshGraphNodes();
    this.disposers.push(this.registry.subscribe(() => this.onRegistryChanged()));
    const fresh: Instance[] = [];
    for (const entry of this.autoloadEntries) {
      const inst = this.create(entry.script, null, {}, entry.name);
      if (inst) fresh.push(inst);
      else this.warnOnce(`autoload:${entry.name}`, `[Script] autoload "${entry.name}": no script "${entry.script}"`);
    }
    this.start(fresh);
  }

  /** Ends every instance and takes everything the host added back out. */
  public destroy(): void {
    for (const inst of [...this.instances]) this.exit(inst);
    for (const d of this.disposers.splice(0)) d();
    this.unregisterGraphNodes();
    if (this.active) {
      this.runtime.setScriptBridge(null);
      this.runtime.setScriptConditions(null);
    }
    this.active = false;
    for (const t of this.tweens) t.resolve();
    this.tweens.clear();
    this.hostController.abort();
  }

  // ── queries ───────────────────────────────────────────────────────────────────────────────────

  /** The script ids running on nodes right now (autoloads included), once each per instance. */
  public get instanceIds(): string[] {
    return [...this.instances].map((i) => i.id);
  }

  /** The running instance on an entity: its `state`, its props (for tests and the debug handle). */
  public inspect(entity: Entity): { id: string; state: object; props: Record<string, unknown>; ready: boolean } | undefined {
    const inst = this.byEntity.get(entity);
    return inst && { id: inst.id, state: inst.state, props: inst.props, ready: inst.phase === "ready" };
  }

  /** An autoload as scripts see it (`game.autoload(name)`). */
  public autoload(name: string): AutoloadHandle | null {
    const inst = this.autoloads.get(name);
    if (!inst) return null;
    return new Proxy({} as AutoloadHandle, {
      get: (_t, key) => {
        if (key === "state") return inst.state;
        if (typeof key === "string" && methodFunction(inst.def.methods?.[key])) return (...args: unknown[]) => this.callMethod(inst, key, args);
        return undefined;
      },
      has: (_t, key) => key === "state" || (typeof key === "string" && methodFunction(inst.def.methods?.[key]) !== null),
    });
  }

  /** Calls a method of the script on an entity (or autoload); null when there is none. What Call Script and `NodeRef.call` use. */
  public readonly bridge: ScriptBridge = {
    call: (target, method, args, values) => {
      const inst = "autoload" in target ? this.autoloads.get(target.autoload) : this.byEntity.get(target.entity);
      if (!inst || !methodFunction(inst.def.methods?.[method])) return null;
      return Promise.resolve(this.callMethod(inst, method, args, values));
    },
  };

  /**
   * A plugin hook (PluginHost's ScriptHooksPort): the running scripts whose `hooks` have it (only `script`'s when given), autoloads
   * first, are called one after the other with `this` = the instance; their answers that are not undefined are collected, and
   * with `first` the first one ends it. A hook that throws is reported (debug HUD) and answers nothing.
   */
  public async runHook(id: string, input: unknown, options: { script?: string; first: boolean }): Promise<unknown[]> {
    const answers: unknown[] = [];
    const running = [...this.instances].filter((i) => i.phase !== "gone" && (!options.script || i.id === options.script));
    if (options.script && running.length === 0) {
      this.warnOnce(`hook-script:${id}:${options.script}`, `[Script] hook "${id}" asks the script "${options.script}", which is not running (put it on a node of the map or make it an autoload)`);
    }
    running.sort((a, b) => Number(b.autoload !== "") - Number(a.autoload !== ""));
    for (const inst of running) {
      const fn = (inst.def.hooks as Record<string, unknown> | undefined)?.[id];
      if (typeof fn !== "function" || inst.phase === "gone") continue;
      const answer = await this.invoke(inst, `hook ${id}`, () => (fn as (input: unknown) => unknown).call(inst.self, input));
      if (answer === undefined) continue;
      answers.push(answer);
      if (options.first) break;
    }
    return answers;
  }

  // ── from outside (tests of project scripts, tools) ──────────────────────────────────────────────

  private outsideScope: Scope | null = null;

  /** A game handle and node references that belong to no script (their listeners end with the host): what a test drives. */
  public outside(): { game: GameApi; node(entity: Entity): NodeRef | null } {
    const scope = (this.outsideScope ??= this.makeScope(null));
    return { game: scope.game, node: (entity) => scope.ref(entity) };
  }

  /** The `state` of the script running on an entity (the live object), or null. */
  public stateOf(entity: Entity): Record<string, unknown> | null {
    const inst = this.byEntity.get(entity);
    return inst && inst.phase !== "gone" ? (inst.state as Record<string, unknown>) : null;
  }

  // ── saved games ───────────────────────────────────────────────────────────────────────────────

  /** The scripts' part of a saved game: every autoload and node script that keeps state (`persist`, or its own `save`), and what `loadState` kept. */
  public saveState(): ScriptsSave {
    const out: ScriptsSave = { autoloads: { ...this.keptAutoloads }, nodes: {} };
    for (const inst of this.instances) {
      if (inst.phase === "gone") continue;
      const data = this.saveOf(inst);
      if (data === undefined) continue;
      if (inst.autoload) out.autoloads[inst.autoload] = data;
      else if (inst.entity !== null) {
        const id = this.runtime.editorIdOf(inst.entity);
        if (id) out.nodes[id] = data;
      }
    }
    return out;
  }

  /**
   * Puts back a saved game's script part: the autoloads at once, the node scripts when the saved map's nodes appear (call
   * it before that map is loaded; what no new instance takes is dropped after the next frame). The state of a plugin's autoload
   * that is not running (its plugin is off) is kept for the next save.
   */
  public loadState(saved: ScriptsSave): void {
    this.keptAutoloads = {};
    for (const [name, data] of Object.entries(saved.autoloads)) {
      const inst = this.autoloads.get(name);
      if (inst) this.loadInto(inst, data);
      else if (pluginOfName(name)) this.keptAutoloads[name] = data;
    }
    this.pendingNodes = new Map(Object.entries(saved.nodes));
  }

  private saveOf(inst: Instance): unknown {
    if (typeof inst.def.save === "function") return jsonClone(this.invoke(inst, "save", () => inst.def.save?.call(inst.self)));
    return inst.def.persist ? jsonClone(inst.state) : undefined;
  }

  private loadInto(inst: Instance, data: unknown): void {
    if (typeof inst.def.load === "function") this.invoke(inst, "load", () => inst.def.load?.call(inst.self, data));
    else if (inst.def.persist && data !== null && typeof data === "object" && !Array.isArray(data)) inst.state = { ...(inst.def.state?.() ?? {}), ...(data as object) };
  }

  // ── every frame ───────────────────────────────────────────────────────────────────────────────

  /** Starts the scripts of new entities, advances tweens and runs `process`. Called by the ScriptSystem. */
  public tick(dt: number): void {
    // What script code ran since the last tick (signal handlers, timers, commands included) was the last frame's.
    this.timings.endFrame(this.instanceCounts());
    this.sync();
    this.advanceTweens(dt);
    const paused = this.pausedFn();
    for (const inst of [...this.instances]) {
      if (inst.phase !== "ready" || !inst.def.process || (paused && !inst.def.processAlways)) continue;
      this.invoke(inst, "process", () => inst.def.process?.call(inst.self, dt));
    }
  }

  /** How many instances of each script run (autoloads included). */
  private instanceCounts(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const inst of this.instances) if (inst.phase !== "gone") counts.set(inst.id, (counts.get(inst.id) ?? 0) + 1);
    return counts;
  }

  /** An entity was destroyed (map change, removed): its script's `exitTree` runs. */
  public entityDestroyed(entity: Entity): void {
    this.unavailable.delete(entity);
    const inst = this.byEntity.get(entity);
    if (inst) this.exit(inst);
  }

  private sync(): void {
    const fresh: Instance[] = [];
    for (const [entity, comp] of this.world.view(ScriptComponent)) {
      if (this.byEntity.has(entity) || this.unavailable.has(entity)) continue;
      const inst = this.create(comp.script, entity, comp.props);
      if (inst && this.pendingNodes.size > 0) {
        const id = this.runtime.editorIdOf(entity);
        if (this.pendingNodes.has(id)) {
          this.loadInto(inst, this.pendingNodes.get(id));
          this.pendingNodes.delete(id);
        }
      }
      if (inst) fresh.push(inst);
      else {
        this.unavailable.add(entity);
        this.warnOnce(`missing:${comp.script}`, `[Script] no script "${comp.script}" (a node uses it)`);
      }
    }
    this.start(fresh);
    // A loaded game's node data is for the map loaded with it: once its nodes started, the rest is stale.
    if (fresh.length > 0) this.pendingNodes.clear();
  }

  // ── instances ─────────────────────────────────────────────────────────────────────────────────

  private create(id: string, entity: Entity | null, rawProps: Record<string, unknown>, autoload = ""): Instance | null {
    const def = this.registry.get(id);
    if (!def) return null;
    const controller = new AbortController();
    const inst = { id, autoload, entity, rawProps: { ...rawProps }, def, phase: "entered", controller, disposers: new Set(), self: {} } as unknown as Instance & { scope: Scope };
    inst.scope = this.makeScope(inst);
    inst.state = def.state?.() ?? {};
    inst.props = this.buildProps(inst);
    this.declareVars(inst);
    this.defineSelf(inst);
    this.instances.add(inst);
    if (entity !== null) this.byEntity.set(entity, inst);
    if (autoload) this.autoloads.set(autoload, inst);
    return inst;
  }

  /** The script's `vars` become variables of its node (under the node's own declarations of the same names). */
  private declareVars(inst: Instance): void {
    const decls = scriptVarDecls(inst.def);
    if (decls.length === 0) return;
    if (inst.entity === null) {
      this.warnOnce(`autoload-vars:${inst.id}`, `[Script] ${inst.id}: \`vars\` are node variables, and an autoload has no node; use \`state\` (or game.vars)`);
      return;
    }
    this.runtime.flags.declare(this.runtime.mapId, this.runtime.editorIdOf(inst.entity), decls, { keep: true });
  }

  /** `enterTree` for every new instance, then `ready` (every node of the map exists by now). */
  private start(fresh: Instance[]): void {
    if (fresh.length === 0) return;
    for (const inst of fresh) if (inst.phase !== "gone") this.invoke(inst, "enterTree", () => inst.def.enterTree?.call(inst.self));
    for (const inst of fresh) {
      if (inst.phase !== "entered") continue;
      inst.phase = "ready";
      this.checkNodeProps(inst);
      this.invoke(inst, "ready", () => inst.def.ready?.call(inst.self));
    }
    // States that read script conditions can be picked now that the scripts run.
    this.runtime.markDirty();
  }

  private exit(inst: Instance): void {
    if (inst.phase === "gone") return;
    const wasStarted = inst.phase === "ready";
    inst.phase = "gone";
    if (wasStarted) this.invoke(inst, "exitTree", () => inst.def.exitTree?.call(inst.self));
    inst.controller.abort();
    for (const d of [...inst.disposers]) {
      try {
        d();
      } catch (err) {
        this.errors.report(inst.id, "disconnect", err);
      }
    }
    inst.disposers.clear();
    this.instances.delete(inst);
    if (inst.entity !== null && this.byEntity.get(inst.entity) === inst) this.byEntity.delete(inst.entity);
    if (inst.autoload && this.autoloads.get(inst.autoload) === inst) this.autoloads.delete(inst.autoload);
  }

  /** A node property naming a node that is not on the map (deleted, or the script moved to another map) is reported once (`missing-node`). */
  private checkNodeProps(inst: Instance): void {
    const defs: PropDefs = inst.def.props ?? {};
    const values = cleanPropValues(defs, inst.rawProps);
    for (const [name, def] of Object.entries(defs)) {
      const id = def.kind === "node" ? String(values[name] ?? "") : "";
      if (id && this.findEntity(id) === undefined) this.warnOnce(`missing-node:${inst.id}:${name}`, `[Script] ${inst.id}: the property "${name}" names the node "${id}", which is not on this map (missing-node)`);
    }
  }

  /** The values of the script's properties from the node's; a node property resolves to its NodeRef when read. */
  private buildProps(inst: Instance): Record<string, unknown> {
    const defs: PropDefs = inst.def.props ?? {};
    const values = cleanPropValues(defs, inst.rawProps);
    const out: Record<string, unknown> = {};
    for (const [name, def] of Object.entries(defs)) {
      if (def.kind === "node") Object.defineProperty(out, name, { enumerable: true, get: () => inst.scope.ref(this.findEntity(String(values[name] ?? ""))) });
      else Object.defineProperty(out, name, { enumerable: true, value: values[name] });
    }
    return out;
  }

  /** The `this` of the script: node, props, state, game and the methods (looked up in the current definition, so a reload takes effect). */
  private defineSelf(inst: Instance): void {
    Object.defineProperties(inst.self, {
      node: { get: () => (inst.entity === null ? inst.scope.detached : (inst.scope.ref(inst.entity) ?? inst.scope.detached)) },
      props: { get: () => inst.props },
      state: { get: () => inst.state, set: (value: object) => (inst.state = value) },
      vars: { get: () => (inst.self as { node: NodeRef }).node.vars },
      game: { value: inst.scope.game },
    });
    this.bindMethods(inst);
  }

  private bindMethods(inst: Instance): void {
    for (const name of Object.keys(inst.def.methods ?? {})) {
      if (RESERVED.has(name)) {
        this.warnOnce(`reserved:${inst.id}:${name}`, `[Script] ${inst.id}: a method cannot be called "${name}"`);
        continue;
      }
      Object.defineProperty(inst.self, name, {
        configurable: true,
        enumerable: false,
        value: (...args: unknown[]) => {
          const m = inst.def.methods?.[name];
          return methodFunction(m)?.apply(inst.self, methodArguments(m, args));
        },
      });
    }
  }

  /** Runs script code: an error (thrown, or of a promise it returned) is reported and the call gives undefined. */
  private invoke(inst: Instance, where: string, fn: () => unknown): unknown {
    try {
      const result = this.timings.measure(inst.id, fn);
      if (isThenable(result)) return Promise.resolve(result).then(undefined, (err: unknown) => void this.errors.report(inst.id, where, err));
      return result;
    } catch (err) {
      this.errors.report(inst.id, where, err);
      return undefined;
    }
  }

  private callMethod(inst: Instance, name: string, args: unknown[], values?: Readonly<Record<string, unknown>>): unknown {
    const m = inst.def.methods?.[name];
    return this.invoke(inst, `method ${name}`, () => methodFunction(m)?.apply(inst.self, methodArguments(m, args, values)));
  }

  // ── hot reload ────────────────────────────────────────────────────────────────────────────────

  private onRegistryChanged(): void {
    this.unavailable.clear();
    this.refreshGraphNodes();
    for (const inst of [...this.instances]) {
      const def = this.registry.get(inst.id);
      if (!def) this.exit(inst);
      else if (def !== inst.def) this.swap(inst, def);
    }
  }

  /** New code for a live instance: its `state` stays (fields the new code adds start at their initial value). */
  private swap(inst: Instance, def: ScriptDef): void {
    inst.def = def;
    this.declareVars(inst);
    inst.state = { ...(def.state?.() ?? {}), ...inst.state };
    inst.props = this.buildProps(inst);
    this.bindMethods(inst);
    this.invoke(inst, "reloaded", () => def.reloaded?.call(inst.self));
  }

  // ── graph nodes scripts add ───────────────────────────────────────────────────────────────────

  private refreshGraphNodes(): void {
    this.unregisterGraphNodes();
    for (const id of this.registry.ids()) {
      const def = this.registry.get(id);
      if (!def) continue;
      for (const d of scriptCommandDefs(id, this.registry.metaOf(def))) {
        COMMAND_CATALOG[d.type] = d;
        if (d.entry) {
          this.registered.push({ type: d.type });
          continue;
        }
        const parsed = parseScriptNodeType(d.type);
        if (!parsed) continue;
        const handler = this.commandHandler(parsed.scriptId, parsed.name);
        registerCommandHandler(d.type, handler);
        this.registered.push({ type: d.type, handler });
      }
    }
  }

  private unregisterGraphNodes(): void {
    for (const { type, handler } of this.registered.splice(0)) {
      delete COMMAND_CATALOG[type];
      if (handler) unregisterCommandHandler(type, handler);
    }
  }

  /** Whose `this` a graph node of a script runs with: the script on the event's own node, on the one who started it, or any running one. */
  private instanceFor(scriptId: string, entity?: Entity, other?: Entity): Instance | undefined {
    for (const e of [entity, other]) {
      const inst = e === undefined ? undefined : this.byEntity.get(e);
      if (inst && inst.id === scriptId) return inst;
    }
    return [...this.instances].find((i) => i.id === scriptId);
  }

  private commandHandler(scriptId: string, name: string): CommandHandler {
    return async (node, rt) => {
      const def = this.registry.get(scriptId)?.commands?.[name];
      if (!def) return rt.ctx.warnOnce(`script:gone:${node.type}`, `[Script] "${node.type}" is not defined any more; skipped`);
      const inst = this.instanceFor(scriptId, rt.ctx.entity, rt.ctx.other);
      if (!inst) return rt.ctx.warnOnce(`script:no-instance:${node.type}`, `[Script] "${node.type}" needs a node with the script "${scriptId}" (or an autoload of it) running; skipped`);
      const ctx: ScriptCallContext = {
        self: inst.scope.ref(rt.ctx.entity) ?? inst.scope.detached,
        other: rt.ctx.other === undefined ? null : inst.scope.ref(rt.ctx.other),
        game: inst.scope.game,
      };
      try {
        await rt.guard(Promise.resolve(this.timings.measure(scriptId, () => def.run.call(inst.self as never, node.params, ctx))));
      } catch (err) {
        if (err instanceof CancelledError) throw err;
        this.errors.report(scriptId, `command ${name}`, err);
      }
    };
  }

  private evaluateCondition(condition: PluginCondition, ctx: ConditionContext): boolean {
    const parsed = parseScriptNodeType(condition.kind);
    const def = parsed ? this.registry.get(parsed.scriptId)?.conditions?.[parsed.name] : undefined;
    if (!parsed || !def) return false;
    const entity = this.runtime.ops.findByEditorId(ctx.entityId);
    const inst = this.instanceFor(parsed.scriptId, entity);
    if (!inst) return false;
    const call: ScriptCallContext = { self: inst.scope.ref(entity) ?? inst.scope.detached, other: null, game: inst.scope.game };
    try {
      return this.timings.measure(parsed.scriptId, () => def.test.call(inst.self as never, condition, call)) === true;
    } catch (err) {
      this.errors.report(parsed.scriptId, `condition ${parsed.name}`, err);
      return false;
    }
  }

  // ── what a script reaches ─────────────────────────────────────────────────────────────────────

  private warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.warnFn(message);
  }

  /** An entity by editor id, else by name. */
  private findEntity(nameOrId: string): Entity | undefined {
    if (nameOrId === "") return undefined;
    const byId = this.runtime.ops.findByEditorId(nameOrId);
    if (byId !== undefined) return byId;
    for (const [entity, info] of this.world.view(EntityInfoComponent)) if (info.name === nameOrId) return entity;
    return undefined;
  }

  private makeScope(owner: Instance | null): Scope {
    const refs = new Map<Entity, NodeRefImpl>();
    const signal = owner ? owner.controller.signal : this.hostController.signal;
    const scopeRef = (entity: Entity | undefined): NodeRef | null => {
      if (entity === undefined || !this.world.isAlive(entity)) return null;
      let ref = refs.get(entity);
      if (!ref) refs.set(entity, (ref = new NodeRefImpl(env, entity)));
      return ref;
    };
    const env: NodeEnv = {
      world: this.world,
      runtime: this.runtime,
      signal,
      ref: scopeRef,
      roots: () => this.world.view(EntityInfoComponent).filter(([e]) => !this.world.hasComponent(e, ParentComponent)).map(([e]) => e),
      byName: (name) => this.findEntity(name),
      own: (dispose) => {
        if (owner) owner.disposers.add(dispose);
        else this.disposers.push(dispose);
      },
      lock: () => gameState.lockInput(`script:${++this.lockCounter}`),
      call: (entity, method, args) => this.bridge.call({ entity }, method, args),
      tween: (entity, props, ms, options) => this.tween(entity, props, ms, options, signal),
      safe: (where, fn) => {
        if (owner) this.invoke(owner, where, fn);
        else {
          try {
            fn();
          } catch (err) {
            this.errors.report("(game)", where, err);
          }
        }
      },
      warnOnce: (key, message) => this.warnOnce(key, message),
      sees: (entity, other) => this.triggers?.sees(this.world, entity, other) ?? false,
      destroy: (entity) => {
        if (this.runtime.scenes) this.runtime.scenes.destroy(entity);
        else this.world.destroyEntity(entity);
      },
    };
    const detached = new NodeRefImpl(env, null);
    const scope: Scope = { owner, refs, env, detached, ref: scopeRef, game: this.makeGame(owner, signal, scopeRef, env) };
    return scope;
  }

  private makeGame(owner: Instance | null, signal: AbortSignal, ref: (entity: Entity | undefined) => NodeRef | null, env: NodeEnv): GameApi {
    const runtime = this.runtime;
    const world = this.world;
    const gameVars = varsProxy(
      (name) => {
        const f = runtime.flags;
        if (f.hasSwitch(name)) return f.getSwitch(name);
        if (f.hasVariable(name)) return f.getVariable(name);
        if (f.hasStage(name)) return f.getStage(name);
        const text = f.getVar({ scope: "game", type: "text", name }, runtime.mapId, "");
        return text === "" ? undefined : text;
      },
      (name, value) => {
        const f = runtime.flags;
        if (typeof value === "boolean") f.setSwitch(name, value);
        else if (typeof value === "number") {
          if (f.hasStage(name)) return;
          f.setVariable(name, value);
        } else if (typeof value !== "string") return; // the game keeps no positions or lists
        else if (f.hasStage(name)) f.setStage(name, value);
        else f.setVar({ scope: "game", type: "text", name }, runtime.mapId, "", value);
      },
    );
    const mapVars = varsProxy(
      (name) => runtime.flags.peekVar("map", runtime.mapId, "", name),
      (name, value) => void runtime.flags.setVar({ scope: "map", type: scriptVarType(value), name }, runtime.mapId, "", value),
    );
    const run: GameApi["run"] = async (type, params = {}, options: RunOptions = {}) => {
      if (!getCommandDef(type)) {
        this.warnOnce(`run:${type}`, `[Script] game.run: there is no command "${type}"`);
        return false;
      }
      const graph = commandsToGraph([createCommand(type, params)]);
      const self = options.self === undefined ? (owner?.entity ?? null) : ((options.self as NodeRefImpl | null)?.entity ?? null);
      const other = (options.other as NodeRefImpl | null | undefined)?.entity ?? undefined;
      const result = await runtime.runGraph(graph, self, { other, signal, blocking: options.blocking });
      return result === "completed";
    };
    const scopeOf = (node: NodeRef | null = ref(owner?.entity ?? undefined)) => runtime.textScope(node?.id ?? "");
    const shownTexts = new Set<string>();
    return {
      get player() {
        return ref(runtime.ops.findPlayer());
      },
      find: (nameOrId) => ref(this.findEntity(nameOrId)),
      group: (name) => {
        const out: NodeRef[] = [];
        for (const [entity, groups] of world.view(GroupsComponent)) {
          const r = groups.has(name) ? ref(entity) : null;
          if (r) out.push(r);
        }
        return out;
      },
      vars: gameVars,
      map: {
        get id() {
          return runtime.mapId;
        },
        vars: mapVars,
        change: (id: string, tile?: TileRef, facing?: Facing) => {
          const here = ref(runtime.ops.findPlayer())?.tile ?? { col: 0, row: 0 };
          return runtime.maps.warp({ map: id, x: (tile ?? here).col, y: (tile ?? here).row, ...(facing ? { facing } : {}), fade: true });
        },
      },
      input: {
        on: (key, fn) => {
          const name = String(key);
          const locked = () => gameState.isInputLocked || runtime.isBlocking;
          // action / cancel are the game's own events (the HUD and taps send them too); any other action of the Input Map,
          // or a key, comes by the name of the key pressed.
          const own = name.toLowerCase() === "action" || name.toLowerCase() === "cancel";
          const event = !own ? Events.INPUT_KEY : name.toLowerCase() === "action" ? Events.INPUT_ACTION : Events.INPUT_CANCEL;
          const handler = (pressed?: unknown) => {
            if (locked() || (!own && !keysOf(name).includes(String(pressed)))) return;
            env.safe(`input ${name}`, fn);
          };
          EventBus.on(event, handler);
          const off = () => EventBus.off(event, handler);
          env.own(off);
          return off;
        },
        held: (key) => keysOf(String(key)).some((k) => heldKeys.has(k)),
        get direction() {
          return (heldDirection(heldKeys, settingsStore.controls.actions)?.direction ?? null) as Facing | null;
        },
        get locked() {
          return gameState.isInputLocked || runtime.isBlocking;
        },
      },
      camera: this.cameraApi(ref, run),
      audio: this.audioApi(),
      look: {
        get profile() {
          return lookState.profile;
        },
        setProfile: (profile, ms = 1000) => lookState.setProfile(profile === null ? null : String(profile), Math.max(0, Number(ms) || 0)),
        followClock: (ms = 1000) => lookState.followClock(Math.max(0, Number(ms) || 0)),
      },
      sun: {
        get hour() {
          return sunState.hour;
        },
        set hour(hour: number) {
          sunState.hour = hour;
        },
        get night() {
          return sunState.light(settingsStore.sun).night;
        },
        use(light) {
          sunState.use(light);
        },
      },
      random: this.random,
      ui: {
        toast: (text, ms = 2000) => EventBus.emit(Events.UI_TOAST, { text: inlineText(scopeOf(), String(text)), ms: Math.max(0, Number(ms) || 0) }),
        text: (id, text, options = {}) => {
          const key = String(id);
          EventBus.emit(Events.UI_TEXT, { id: key, text: text === null ? null : String(text), options });
          // the script's texts go with it
          if (text !== null && !shownTexts.has(key)) {
            shownTexts.add(key);
            env.own(() => EventBus.emit(Events.UI_TEXT, { id: key, text: null, options: {} }));
          }
        },
        menu: (items, options = {}) => {
          const rows = (list: readonly (string | UiMenuItem)[]) => list.map((i) => (typeof i === "string" ? { label: i } : i)).map((i) => ({ ...i, label: inlineText(scopeOf(), String(i.label)) }));
          const told = (where: string, fn: ((index: number) => void) | undefined) => fn && ((index: number) => env.safe(where, () => fn(index)));
          let done: (index: number | null) => void = () => {};
          const result = new Promise<number | null>((resolve) => (done = resolve));
          const menu = runtime.ui.openMenu({
            items: rows(items),
            options: { ...options, ...(options.title ? { title: inlineText(scopeOf(), String(options.title)) } : {}), onMove: told("menu onMove", options.onMove), onPick: told("menu onPick", options.onPick) },
            onClose: (index) => done(index),
          });
          env.own(() => menu.close());
          return {
            result,
            get selected() {
              return menu.selected;
            },
            set: (next, selected) => menu.set(rows(next), selected),
            select: (index) => menu.select(index),
            pick: () => menu.pick(),
            close: () => menu.close(),
          };
        },
      },
      screen: this.screenApi(signal, env),
      spawn: async (scene, at) => {
        const spawner = runtime.scenes;
        if (!spawner) {
          this.warnOnce("spawn:none", "[Script] game.spawn: scenes cannot be spawned here (no scene spawner)");
          return null;
        }
        const point = "col" in at ? { x: at.col * TILE_SIZE + TILE_SIZE / 2, y: (at.row + 1) * TILE_SIZE } : { x: at.x, y: at.y };
        const made = await spawner.spawn(scene, point);
        return made ? ref(made.root ?? undefined) : null;
      },
      findPath: (node, to) => {
        const entity = (node as NodeRefImpl | null)?.entity ?? null;
        return entity === null || !world.isAlive(entity) ? null : runtime.ops.stepsToTile(entity, to);
      },
      get language() {
        return runtime.texts.language;
      },
      dialogue: async (id, node) => {
        const dialogue = runtime.texts.dialogue(String(id));
        if (!dialogue) {
          this.warnOnce(`dialogue:${id}`, `[Script] game.dialogue: there is no dialogue "${id}"`);
          return null;
        }
        const release = env.lock();
        try {
          const choice = await playDialogue(scopeOf(node), dialogue, signal);
          return choice === DIALOGUE_CANCEL ? null : choice;
        } finally {
          release();
        }
      },
      resources: (id) => {
        const own = this.resources.get(id);
        const def = own && this.tables.resources().find((r) => r.id === id);
        return (own && def ? runtime.texts.table(id, def.fields, own) : own) ?? this.plugins?.collection?.(id) ?? [];
      },
      autoload: ((name: string) => this.autoload(name)) as GameApi["autoload"],
      pack: ((id: string) => {
        const p = this.packs.get(String(id));
        // a copy each time: a script cannot change the settings for the others
        return p ? { id: p.id, name: p.name, enabled: p.enabled, settings: { ...p.settings } } : null;
      }) as GameApi["pack"],
      plugin: ((id: string) => this.plugins?.scriptApi(id) ?? null) as GameApi["plugin"],
      run,
      terrainAt: (col, row) => this.terrainAt(col, row),
      tileData: (col, row, name) => this.tileData(col, row, name),
      wait: (ms) => runtime.clock.wait(ms, signal),
      refreshStates: () => runtime.markDirty(),
      save: (slot) => this.saves?.save(slotName(slot)) ?? Promise.resolve(false),
      load: (slot) => (this.saves?.exists(slotName(slot)) ? this.saves.load(slotName(slot)) : Promise.resolve(false)),
      hasSave: (slot) => this.saves?.exists(slotName(slot)) ?? false,
      log: (...values) => {
        const node = owner?.entity != null ? ref(owner.entity)?.id : undefined;
        this.logs.add(owner ? (node && !owner.autoload ? `${owner.id}:${node}` : owner.autoload ? `${owner.id} (${owner.autoload})` : owner.id) : "game", values);
      },
      fire: (event, options?: FireOptions) => {
        const type = event.startsWith("script.") ? event : owner ? scriptNodeType(owner.id, event) : event;
        const entity = (options?.entity as NodeRefImpl | undefined)?.entity ?? undefined;
        const other = (options?.other as NodeRefImpl | undefined)?.entity ?? undefined;
        return this.triggers?.fire(world, type, { ...(entity !== undefined ? { entity } : {}), ...(other !== undefined ? { other } : {}) }) ?? 0;
      },
    };
  }

  /** `game.camera`: the runtime's camera (world/CameraController); shake and fade are the screen commands. */
  /** `game.screen`: a cover the script left closed opens again when it ends. */
  private screenApi(signal: AbortSignal, env: NodeEnv): GameApi["screen"] {
    const { ui } = this.runtime;
    const time = (ms: unknown, fallback: number) => Math.max(0, typeof ms === "number" && Number.isFinite(ms) ? ms : fallback);
    let owned = false;
    return {
      get covered() {
        return ui.effects.covered;
      },
      cover: (kind = "fade", ms, color = "#000000") => {
        if (!owned) env.own(() => void (ui.effects.covered && ui.effects.wipe("in", "fade", 300, color)));
        owned = true;
        return ui.effects.wipe("out", kind, time(ms, 400), String(color), signal);
      },
      uncover: (kind = "fade", ms) => ui.effects.wipe("in", kind, time(ms, 400), "#000000", signal),
      flash: (color = "#ffffff", ms) => ui.effects.flash(String(color), time(ms, 250), signal),
      shake: (power = 3, ms) => {
        const p = Math.min(10, Math.max(1, Number(power) || 3));
        return Promise.all([ui.shakeScreen(p, time(ms, 500), signal), ui.effects.shake(p, time(ms, 500), signal)]).then(() => undefined);
      },
      burst: (options = {}) => ui.effects.burst(options),
    };
  }

  private cameraApi(ref: (entity: Entity | undefined) => NodeRef | null, run: GameApi["run"]): CameraApi {
    const runtime = this.runtime;
    const camera = () => {
      if (!runtime.camera) this.warnOnce("camera", "[Script] game.camera: the game has no camera");
      return runtime.camera;
    };
    const entityOf = (node: NodeRef | null) => (node as NodeRefImpl | null)?.entity ?? null;
    const world = this.world;
    const lookAt = (to: NodeRef | TileRef | Point): Point => {
      if (to instanceof NodeRefImpl) return cameraLook(to.position, world.getComponent(to.entity as Entity, CameraComponent)?.props ?? DEFAULT_CAMERA);
      if ("col" in to && "row" in to) return { x: (to.col + 0.5) * TILE_SIZE, y: (to.row + 0.5) * TILE_SIZE };
      const p = to as Point;
      return { x: Number(p.x) || 0, y: Number(p.y) || 0 };
    };
    const done = () => Promise.resolve();
    return {
      get following() {
        const e = runtime.camera?.frame.following;
        return e === null || e === undefined ? null : ref(e);
      },
      get position() {
        const look = runtime.camera?.frame.look;
        return look ? { x: look.x, y: look.y } : null;
      },
      get zoom() {
        return runtime.camera?.frame.zoom ?? 1;
      },
      follow: (node, ms = 0) => camera()?.follow(entityOf(node), ms) ?? done(),
      panTo: (to, ms = 0) => camera()?.panTo(lookAt(to), ms) ?? done(),
      zoomTo: (zoom, ms = 0) => camera()?.zoomTo(zoom, ms) ?? done(),
      offset: (offset) => camera()?.setOffset(offset),
      reset: (ms = 0) => camera()?.reset(ms) ?? done(),
      makeCurrent: (node, ms = 0) => {
        const made = camera()?.makeCurrent(entityOf(node), ms);
        return made ? made.done.then(() => made.ok) : Promise.resolve(false);
      },
      shake: (power = 3, ms = 500) => run("shakeScreen", { power, ms }).then(() => undefined),
      fade: (mode, ms = 400) => run("fadeScreen", { mode, ms }).then(() => undefined),
    };
  }

  /** `game.audio`: the runtime's sound (audio/GameAudio). */
  private audioApi(): AudioApi {
    const runtime = this.runtime;
    const audio = () => {
      if (!runtime.audio) this.warnOnce("audio", "[Script] game.audio: the game has no sound");
      return runtime.audio;
    };
    const ms = (value: unknown, fallback: number) => Math.max(0, Number(value ?? fallback) || 0);
    const placeOf = (from: NodeRef | TileRef | Point): Entity | Point | undefined => {
      if (from instanceof NodeRefImpl) return from.entity ?? undefined;
      if ("col" in from && "row" in from) return { x: (from.col + 0.5) * TILE_SIZE, y: (from.row + 0.5) * TILE_SIZE };
      const p = from as Point;
      return { x: Number(p.x) || 0, y: Number(p.y) || 0 };
    };
    return {
      play: (sound, { from, ...options } = {}) => {
        const place = from ? placeOf(from) : undefined;
        const playing = audio()?.play(String(sound), { ...options, ...(place === undefined ? {} : { from: place }) });
        return {
          get playing() {
            return playing?.playing ?? false;
          },
          done: playing?.done ?? Promise.resolve(),
          stop: (fade = 100) => playing?.stop(ms(fade, 100)),
        };
      },
      stop: (sound = "", fade) => audio()?.stop(String(sound), ms(fade, 100)),
      music: (track, fade) => audio()?.music(track ?? "", ms(fade, 500)),
      ambience: (sound, fade) => audio()?.ambience(sound ?? "", ms(fade, 1000)),
      mapMusic: (fade) => audio()?.mapMusic(ms(fade, 500)),
      jingle: (sound) => audio()?.jingle(String(sound)) ?? Promise.resolve(),
      get currentMusic() {
        return runtime.audio?.currentMusic || null;
      },
      node: (node, on) => {
        const { entity } = node as NodeRefImpl;
        return entity !== undefined && entity !== null && (audio()?.node(entity, on) ?? false);
      },
      muffle: (amount, over) => audio()?.muffle(Number(amount) || 0, ms(over, 0)),
      volume: (group) => runtime.audio?.volume(group) ?? 0,
      setVolume: (group, volume) => audio()?.setVolume(group, Number(volume)),
    };
  }

  // ── tweens ────────────────────────────────────────────────────────────────────────────────────

  private tween(entity: Entity, props: TweenProps, ms: number, options: TweenOptions, signal: AbortSignal): Promise<void> {
    const transform = this.world.getComponent(entity, TransformComponent);
    const sprite = this.world.getComponent(entity, SpriteComponent);
    const from: Required<TweenProps> = { x: transform?.x ?? 0, y: transform?.y ?? 0, alpha: sprite?.alpha ?? 1, scale: sprite?.scale ?? 1, angle: sprite?.angle ?? 0 };
    const moves = props.x !== undefined || props.y !== undefined;
    const riders = moves && options.carry !== false && this.world.hasComponent(entity, PlatformComponent) ? this.standingOn(entity) : [];
    return new Promise<void>((resolve) => {
      const tween: Tween = { entity, from, to: props, ms: Math.max(0, ms), elapsed: 0, ease: easing(options.ease), collide: options.collide === true, riders, signal, resolve };
      if (tween.ms === 0) {
        this.applyTween(tween, 1);
        resolve();
        return;
      }
      this.tweens.add(tween);
    });
  }

  /** The walking bodies standing still on a platform's tiles (its riders when a tween moves it). */
  private standingOn(platform: Entity): Entity[] {
    const out: Entity[] = [];
    for (const [entity, t] of this.world.view(TransformComponent)) {
      if (entity === platform || this.world.hasComponent(entity, PlatformComponent)) continue;
      const grid = this.world.getComponent(entity, GridMovementComponent);
      const free = this.world.getComponent(entity, FreeMovementComponent);
      if (!grid && !free) continue;
      if (grid?.isMoving) continue;
      if (platformCovers(this.world, platform, tileOfAnchor(t.x, t.y))) out.push(entity);
    }
    return out;
  }

  /** Moves the tween on; false when something stopped it (`collide`). */
  private applyTween(t: Tween, progress: number): boolean {
    const at = (key: keyof Required<TweenProps>): number | undefined => {
      const to = t.to[key];
      return to === undefined ? undefined : t.from[key] + (to - t.from[key]) * t.ease(progress);
    };
    const transform = this.world.getComponent(t.entity, TransformComponent);
    const sprite = this.world.getComponent(t.entity, SpriteComponent);
    const x = at("x");
    const y = at("y");
    if (transform && (x !== undefined || y !== undefined)) {
      const nx = x ?? transform.x;
      const ny = y ?? transform.y;
      if (t.collide && this.runtime.ops.moveBlocked(t.entity, transform.x, transform.y, nx, ny)) return false;
      const dx = nx - transform.x;
      const dy = ny - transform.y;
      transform.x = nx;
      transform.y = ny;
      for (const rider of t.riders) {
        const rt = this.world.isAlive(rider) ? this.world.getComponent(rider, TransformComponent) : undefined;
        if (!rt || this.world.getComponent(rider, GridMovementComponent)?.isMoving) continue;
        rt.x += dx;
        rt.y += dy;
      }
    }
    const alpha = at("alpha");
    const scale = at("scale");
    const angle = at("angle");
    if (sprite && alpha !== undefined) sprite.alpha = alpha;
    if (sprite && scale !== undefined) sprite.scale = scale;
    if (sprite && angle !== undefined) sprite.angle = angle;
    return true;
  }

  private advanceTweens(dt: number): void {
    for (const t of [...this.tweens]) {
      if (t.signal.aborted || !this.world.isAlive(t.entity)) {
        this.tweens.delete(t);
        t.resolve();
        continue;
      }
      t.elapsed += dt;
      const progress = Math.min(1, t.elapsed / t.ms);
      const moved = this.applyTween(t, progress);
      if (progress >= 1 || !moved) {
        this.tweens.delete(t);
        t.resolve();
      }
    }
  }
}

