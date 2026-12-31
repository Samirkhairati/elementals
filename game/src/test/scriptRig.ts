// A rig for the scripting tests: the event rig plus movement, routes, platforms, triggers and a ScriptHost, with a map made of
// a wall predicate and a terrain function, and the collision stub the other system tests use.
import { commandsToGraph, getCommandDef, type Command, type EventState, type GraphNode } from "@shared/engine/index.ts";
import type { ResourceRecord, ScriptDef } from "@shared/script/index.ts";
import { makeRig, flush, type Rig } from "./rig";
import { SpatialSystem } from "@/ecs/systems/SpatialSystem";
import { MovementSystem } from "@/ecs/systems/MovementSystem";
import { RouteSystem } from "@/ecs/systems/RouteSystem";
import { PlatformSystem } from "@/ecs/systems/PlatformSystem";
import { TriggerSystem } from "@/events/TriggerSystem";
import { settingsStore } from "@/core/SettingsStore";
import { gameState } from "@/core/GameState";
import type { CollisionSystem } from "@/world/CollisionSystem";
import { ScriptHost } from "@/scripting/ScriptHost";
import { ScriptRegistry } from "@/scripting/registry";
import { ScriptErrors, ScriptLogs } from "@/scripting/errors";
import { ScriptTimings } from "@/scripting/timings";
import type { AutoloadEntry } from "@/scripting/data";
import type { GamePack } from "@shared/script/packs.ts";
import { INSTALLED_PLUGINS, buildPluginBundle } from "@shared/plugins/index.ts";
import { PluginHost } from "@/plugins/PluginHost";
import type { PluginGraphics } from "@/plugins/types";
import { GAME_PLUGINS } from "@/plugins/installed";

export interface ScriptRigOptions {
  /** Scripts by id. */
  scripts?: Record<string, ScriptDef>;
  autoloads?: AutoloadEntry[];
  /** The script packs (`game.pack(id)`). */
  packs?: GamePack[];
  resources?: Map<string, readonly ResourceRecord[]>;
  /** Tiles the map's collision blocks. */
  wall?: (col: number, row: number) => boolean;
  /** The kind of ground of a tile. */
  terrain?: (col: number, row: number) => string;
  /** The host is made but not activated (a test that wants to do it itself). */
  manual?: boolean;
  /** A player far from everything: the TriggerSystem looks at events only while there is one. */
  player?: boolean;
  /** Where `game.log` writes (default: a quiet log of the rig's own, `rig.logs`). */
  logs?: ScriptLogs;
  /** Where the per-frame script times are counted (default: a set of the rig's own). */
  timings?: ScriptTimings;
  /** Runs the installed plugins (`project` = plugins.json, `records` = their collections by key), connected to the scripts. */
  plugins?: { project: unknown; records?: Record<string, unknown> };
}

/** A Graphics stand-in for plugin nodes: records what was drawn since the last `clear`. */
export class FakeGraphics implements PluginGraphics {
  public circles: Array<{ x: number; y: number; r: number; color: number; alpha: number }> = [];
  public depth = 0;
  public visible = true;
  public destroyed = false;
  private fill = { color: 0, alpha: 1 };
  clear() {
    this.circles = [];
    return this;
  }
  fillStyle(color: number, alpha = 1) {
    this.fill = { color, alpha };
    return this;
  }
  fillCircle(x: number, y: number, r: number) {
    this.circles.push({ x, y, r, ...this.fill });
    return this;
  }
  setDepth(depth: number) {
    this.depth = depth;
    return this;
  }
  setVisible(visible: boolean) {
    this.visible = visible;
    return this;
  }
  destroy() {
    this.destroyed = true;
  }
}

export function makeScriptRig(options: ScriptRigOptions = {}) {
  const rig = makeRig();
  settingsStore.tileBasedMovement = true;
  gameState.setInputLocked(false);
  const wall = options.wall ?? (() => false);
  const terrain = options.terrain ?? (() => "");
  const tileOf = (x: number, y: number) => ({ col: Math.floor(x / 32), row: Math.floor((y - 1) / 32) });
  const collision = {
    isWalkable: (x: number, y: number, ignoreTiles = false) => {
      const t = tileOf(x, y);
      return ignoreTiles || !wall(t.col, t.row);
    },
    shapesBlockMove: () => false,
    setMap: () => {},
  } as unknown as CollisionSystem;
  const spatial = new SpatialSystem(collision);
  spatial.setTerrain(terrain);
  const movement = new MovementSystem(spatial);
  const triggers = new TriggerSystem(rig.runtime);
  triggers.setTerrain(terrain);
  rig.world.addSystem(spatial);
  rig.world.addSystem(new RouteSystem());
  rig.world.addSystem(movement);
  rig.world.addSystem(new PlatformSystem());
  rig.world.addSystem(triggers);
  rig.runtime.ops.setStepQuery(spatial);

  const registry = new ScriptRegistry();
  for (const [id, def] of Object.entries(options.scripts ?? {})) registry.register(id, def);
  const errors = new ScriptErrors();
  errors.log = () => {};
  const logs = options.logs ?? new ScriptLogs();
  if (!options.logs) logs.out = () => {};
  let plugins: PluginHost | null = null;
  const graphics: FakeGraphics[] = [];
  if (options.plugins) {
    plugins = new PluginHost({ manifests: INSTALLED_PLUGINS, texts: rig.texts, plugins: GAME_PLUGINS, bundle: buildPluginBundle(options.plugins.project, options.plugins.records ?? {}, INSTALLED_PLUGINS), warn: (m) => rig.warnings.push(m) });
    plugins.activate({ world: rig.world, runtime: rig.runtime, triggers, spatial, bus: { on: () => () => {}, emit: () => {} }, scenes: { add: () => {}, run: () => Promise.resolve(undefined) }, graphics: () => {
      const g = new FakeGraphics();
      graphics.push(g);
      return g;
    } });
  }
  const host = new ScriptHost({
    world: rig.world,
    runtime: rig.runtime,
    registry,
    triggers,
    terrainAt: terrain,
    resources: options.resources,
    autoloads: options.autoloads,
    packs: options.packs,
    errors,
    logs,
    timings: options.timings ?? new ScriptTimings(),
    warn: (m) => rig.warnings.push(m),
    ...(plugins ? { plugins } : {}),
  });
  plugins?.connectScripts(host);
  rig.world.addSystem(host.system);
  if (!options.manual) host.activate();

  const scriptRig = {
    ...rig,
    registry,
    errors,
    logs,
    host,
    /** The plugin host (with `plugins`). */
    plugins,
    /** The Graphics the plugins' nodes drew with. */
    graphics,
    spatial,
    triggers,
    /** Runs `n` frames of `ms` (the world updates, promises settle). */
    async frames(n = 1, ms = 16) {
      for (let i = 0; i < n; i++) {
        rig.world.update(ms);
        plugins?.update(ms);
        rig.camera.update(ms);
        await flush();
      }
    },
    /** Frames until `done()` holds (at most `max`). */
    async until(done: () => boolean, max = 600) {
      for (let i = 0; i < max && !done(); i++) await scriptRig.frames(1);
    },
    dispose() {
      plugins?.destroy();
      host.destroy();
      triggers.detach();
      movement.destroy(rig.world);
      gameState.setInputLocked(false);
    },
  };
  if (options.player) scriptRig.addPlayer(40, 40);
  return scriptRig;
}

export type ScriptRig = ReturnType<typeof makeScriptRig>;
export type { Rig };

let n = 0;

/** An event node of `type` (its defaults, then `params`) leading into `commands`. */
export function when(type: string, params: Record<string, unknown>, commands: Command[]): GraphNode[] {
  const id = `sw${++n}`;
  const graph = commandsToGraph(commands, () => id, { layout: false });
  return graph.nodes.map((node) => (node.type === "start" ? { ...node, type, params: { ...(getCommandDef(type)?.defaultParams ?? {}), ...params } } : node));
}

/** A state made of event nodes and what they lead to. */
export function nodes(...entries: GraphNode[][]): EventState {
  return { id: `ss${++n}`, name: "S", conditions: [], graph: { nodes: entries.flat(), frames: [] }, solid: null, appearance: {} };
}
