import type { PluginCondition } from "@shared/engine/index.ts";
import type { ExportedPluginNode, PluginManifest, PluginRecord, PluginSettingValue } from "@shared/plugins/index.ts";
import type { PluginHooks } from "@shared/plugins/scriptApis.ts";
import type { ScriptDef } from "@shared/script/index.ts";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import type { System } from "@/ecs/System";
import type { ConditionContext } from "@/events/conditions";
import type { GameFlags } from "@/events/GameFlags";
import type { Inventory } from "@/events/Inventory";
import type { CommandHandler, EventUI } from "@/events/types";
import type { FireOptions } from "@/events/TriggerSystem";
import type { PluginComponentExpander } from "@/ecs/pluginComponents";
import type { PluginControllerExpander } from "@/ecs/pluginControllers";
import type { MenuPage } from "@/menu/types";

/**
 * The game side of a plugin (its data side is the manifest in shared/plugins). `activate` runs once when the Game scene
 * starts, for every plugin the project enables, dependencies first. What it returns is wired into the game; everything
 * it registered is taken down again when the scene goes (see PluginHost). See docs/plugins.md.
 */
export interface GamePlugin {
  /** The manifest's id. */
  id: string;
  /**
   * The scripts the plugin ships (usually its entry of PLUGIN_SCRIPTS, shared/plugins/installedScripts.ts), by name: while it is
   * on they run like the project's scripts as `<pluginId>:<name>` (the Script component, Call Script, the manifest's autoloads).
   */
  scripts?: Readonly<Record<string, ScriptDef>>;
  activate(ctx: GamePluginContext): GamePluginInstance | void;
}

/** What a running plugin hands the game. Every part is optional. */
export interface GamePluginInstance {
  /** Handlers of the plugin's commands, by command type (`<pluginId>.<name>`). */
  commands?: Record<string, CommandHandler>;
  /** Evaluators of the plugin's condition kinds. */
  conditions?: Record<string, (condition: PluginCondition, ctx: ConditionContext) => boolean>;
  /**
   * Turns one of the plugin's components (`<pluginId>.<name>`, in an entity's `components`, see shared/plugins/components.ts)
   * into the runtime components of that entity: it gets the component's props and the entity, and returns the components to
   * add (ECS component objects, which systems and event handlers read with `world.getComponent`). Not called while the
   * plugin is off.
   */
  components?: Record<string, PluginComponentExpander>;
  /**
   * Turns one of the plugin's movement controllers (`<pluginId>.<name>`, Movement's `controller`, see
   * shared/plugins/controllers.ts) into the runtime components its systems drive; it gets the controller's values (defaults
   * with the stored `controllerProps` over them). The entity has its grid movement already.
   */
  controllers?: Record<string, PluginControllerExpander>;
  /**
   * Makes one of the plugin's node types (`<pluginId>.<name>`, a `pluginNode` of the map, see shared/plugins/pluginNodes.ts)
   * after a map loaded: it gets the node as exported (map pixels, values with the defaults) and returns what to update each
   * frame and to take down when the next map loads or the game stops (a function = its destroy). Not called while the plugin
   * is off.
   */
  nodes?: Record<string, PluginNodeMaker>;
  /**
   * The plugin's pages of the game menu (menu/types.ts): a bag, a party, a quest log. Ids are `<pluginId>.<name>`; one that is
   * not is refused.
   */
  menu?: readonly MenuPage[];
  /** ECS systems added to the world (ordered by `priority` with the engine's). */
  systems?: System[];
  /** A map was loaded and its entities placed; `raw` is the exported map JSON (read it with world/tiledRaw.ts). */
  onMapLoaded?(map: { id: string; raw: unknown }): void;
  /** Every frame, after the world updated. */
  update?(delta: number): void;
  /**
   * What scripts get from `this.game.plugin('<pluginId>')` (its type is the plugin's entry of PluginScriptApis in
   * shared/plugins/scriptApis.ts). Keep it small and safe: copies out, changes through methods.
   */
  scriptApi?: object;
  /** The plugin's part of a saved game (plain JSON). */
  save?(): unknown;
  /** Puts back what `save` returned (from an older version too: check it). */
  load?(state: unknown): void;
  destroy?(): void;
}

/** What a plugin may draw with (a Phaser Graphics object in the game; the methods a plugin node needs). */
export interface PluginGraphics {
  clear(): unknown;
  fillStyle(color: number, alpha?: number): unknown;
  fillCircle(x: number, y: number, radius: number): unknown;
  setDepth(depth: number): unknown;
  setVisible(visible: boolean): unknown;
  destroy(): void;
}

/** What a plugin node's maker gets. */
export interface PluginNodeContext {
  /** The node as the export wrote it (`pluginNodes` of the map). */
  readonly node: ExportedPluginNode;
  /** The entity it sits in (it travels with it: read its Transform), when it does and that entity exists. */
  readonly parent: Entity | null;
  /** A new Graphics object to draw with (taken down with the node by the host); null where the game draws nothing (tests). */
  graphics(): PluginGraphics | null;
}

/** A plugin node while its map is loaded. */
export interface PluginNodeInstance {
  update?(delta: number): void;
  destroy?(): void;
}

export type PluginNodeMaker = (ctx: PluginNodeContext) => PluginNodeInstance | (() => void) | void;

/** How `ctx.run` runs a command. */
export interface PluginRunOptions {
  self?: Entity | null;
  other?: Entity;
  data?: Readonly<Record<string, unknown>>;
  /** Default true. */
  blocking?: boolean;
  signal?: AbortSignal;
}

/** Runs a Phaser scene a plugin added (a battle, a menu) on top of the map. */
export interface PluginScenes {
  /**
   * Adds a scene class under `key` (once; later calls are ignored). Use keys of your own: `<pluginId>:<name>`. Or a
   * `{ load }` that imports the class the first time the scene runs (`{ load: () => import("./BattleScene").then((m) =>
   * m.BattleScene) }`), so Phaser code stays out of the plugin's module (tests run it without Phaser).
   */
  add(key: string, scene: unknown): void;
  /**
   * Starts the scene over the paused map and resolves with what it passes to `data.finish(result)` (input is locked
   * meanwhile). Aborting `signal` (the event was cancelled) stops the scene and resolves with undefined.
   */
  run(key: string, data?: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
}

/** The game-wide event bus, with every listener a plugin added removed when it is torn down. */
export interface PluginBus {
  on(event: string, listener: (...args: unknown[]) => void): () => void;
  emit(event: string, ...args: unknown[]): void;
}

/** Which scripts a hook asks. */
export interface HookOptions {
  /** Only the running instances of this script (a pick setting's value); '' or nothing = every running script with the hook. */
  script?: string;
}

/**
 * The project's scripts, through the hooks the plugin declares in its manifest (`hooks`) and they implement (`hooks` of a
 * script). Before the scripts started, for a hook the manifest does not declare, or when no script has it, nobody answers.
 */
export interface PluginScripts {
  /** Asks the running scripts with the hook in turn (autoloads first) and resolves with the first answer, or undefined. */
  ask<K extends keyof PluginHooks>(id: K, input: PluginHooks[K]["input"], options?: HookOptions): Promise<PluginHooks[K]["output"] | undefined>;
  /** Runs the hook on every running script that has it, one after the other, and resolves with their answers. */
  notify<K extends keyof PluginHooks>(id: K, input: PluginHooks[K]["input"], options?: HookOptions): Promise<Array<PluginHooks[K]["output"]>>;
}

/** What a plugin may use while it runs. */
export interface GamePluginContext {
  readonly manifest: PluginManifest;
  /** The project's settings for the plugin (cleaned against its schema). */
  readonly settings: Readonly<Record<string, PluginSettingValue>>;
  /** The records of one of its collections (by collection id, or `<pluginId>.<collectionId>` for another plugin's). */
  collection(id: string): readonly PluginRecord[];
  record(collection: string, id: string): PluginRecord | undefined;
  readonly world: World;
  readonly flags: GameFlags;
  readonly inventory: Inventory;
  /** Event states are picked again on the next update (call it when something a plugin condition reads changed). */
  refreshStates(): void;
  /**
   * Starts the event nodes of `type` in the active states (the plugin's own event nodes, `<pluginId>.onSomething`, declared
   * in its manifest's commands with `entry: true`): the plugin decides when they happen. Returns how many started.
   */
  fireEventNode(type: string, options?: FireOptions): number;
  /**
   * Runs a command of the catalog (core, this plugin's or another's) as a one-node event, the way a script's `game.run` does:
   * `self` is its Self (none = no node), `other` its Other, `data` what `{ $signal: key }` params read. Blocking (the player
   * waits) unless `blocking: false`. Resolves true when it ran to the end.
   */
  run(type: string, params?: Record<string, unknown>, options?: PluginRunOptions): Promise<boolean>;
  readonly scenes: PluginScenes;
  /** Effects over the whole screen, and menus in the game's theme that hold the map or let it run on (docs/ui.md). */
  readonly ui: Pick<EventUI, "effects" | "openMenu">;
  readonly bus: PluginBus;
  /**
   * Whether a character can step onto the tile (`col`, `row`): the map's collision and the bodies there (`mover` itself never
   * blocks). Always true where the game gives no map (tests without one).
   */
  walkable(col: number, row: number, mover?: Entity): boolean;
  /** The terrain kind of the tile (`col`, `row`) on the loaded map ('' = none; the Terrain node's kinds, On Terrain's). */
  terrainAt(col: number, row: number): string;
  /** The project's scripts, through hooks. */
  readonly scripts: PluginScripts;
  /** One of the plugin's own texts (its manifest's `texts`) in the player's language, with `{name}` filled in from `values`. */
  text(id: string, values?: Readonly<Record<string, string | number>>): string;
  /** Offers an API to other plugins as `<pluginId>.<name>`. */
  provide<T>(name: string, api: T): void;
  /** An API another plugin provided (`<pluginId>.<name>`), when that plugin is enabled and was set up first. */
  use<T>(name: string): T | undefined;
  warn(message: string): void;
}
