import { TILE_SIZE, commandsToGraph, createCommand, getCommandDef, type PluginCondition } from "@shared/engine/index.ts";
import { buildPluginBundle, collectionKey, findHook, findManifest, pluginAutoloadsOf, pluginOfName, pluginScriptId, readPluginBundle, type PluginBundle, type PluginBundleEntry, type PluginManifest, type PluginRecord } from "@shared/plugins/index.ts";
import type { World } from "@/ecs/World";
import type { System } from "@/ecs/System";
import type { ConditionContext } from "@/events/conditions";
import type { EventRuntime } from "@/events/EventRuntime";
import type { TriggerSystem } from "@/events/TriggerSystem";
import { registerCommandHandler, unregisterCommandHandler } from "@/events/commands/registry";
import type { CommandHandler } from "@/events/types";
import { registerPluginComponent, unregisterPluginComponent, type PluginComponentExpander } from "@/ecs/pluginComponents";
import { registerPluginController, unregisterPluginController, type PluginControllerExpander } from "@/ecs/pluginControllers";
import type { Entity } from "@/ecs/Entity";
import type { MenuRegistry } from "@/menu/registry";
import type { ScriptDef } from "@shared/script/index.ts";
import type { GamePlugin, GamePluginContext, GamePluginInstance, PluginBus, PluginGraphics, PluginNodeInstance, PluginScenes } from "./types";
import { entitiesById } from "@/ecs/systems/ParentFollowSystem";
import { isRecord } from "@shared/engine/util.ts";
import { pluginTextKey } from "@shared/text/languages.ts";
import type { GameTexts } from "@/text/GameTexts";
import type { ExportedPluginNode } from "@shared/plugins/index.ts";

export interface PluginHostOptions {
  manifests: readonly PluginManifest[];
  plugins: readonly GamePlugin[];
  /** The raw `data/plugins.json`; null or unreadable = the plugins that are on by default, with no records. */
  bundle: unknown;
  /** The translations records and the plugins' own texts are read through; none = as written. */
  texts?: GameTexts;
  warn?: (message: string) => void;
}

/** What the game hands the host when the Game scene starts. */
export interface PluginHostPorts {
  world: World;
  runtime: Pick<EventRuntime, "flags" | "inventory" | "ui" | "markDirty" | "setPluginConditions" | "runGraph">;
  scenes: PluginScenes;
  bus: PluginBus;
  /** The map's walkability (SpatialSystem.isWalkable, map pixels); none = everything is walkable. */
  spatial?: { isWalkable(x: number, y: number, ignoreEntityId?: Entity, worldOverride?: World): boolean; terrainKindAt?(col: number, row: number): string };
  /** Starts event nodes (`fireEventNode`); none = they never start. */
  triggers?: Pick<TriggerSystem, "fire">;
  /** A new Graphics object for a plugin node to draw with; none = plugin nodes draw nothing (tests). */
  graphics?: () => PluginGraphics;
  /** The game menu the plugins add their pages to; none = they are left out (tests). */
  menu?: Pick<MenuRegistry, "register">;
}

/** The `pluginNodes` of an exported map (shared/mapExport.ts), the well-formed ones. */
export function pluginNodesOf(raw: unknown): ExportedPluginNode[] {
  const list = isRecord(raw) && Array.isArray(raw.pluginNodes) ? raw.pluginNodes : [];
  return list.filter(
    (n): n is ExportedPluginNode =>
      isRecord(n) && typeof n.id === "string" && typeof n.kind === "string" && typeof n.plugin === "string" && [n.x, n.y, n.width, n.height].every((v) => typeof v === "number" && Number.isFinite(v)),
  ).map((n) => ({ ...n, props: isRecord(n.props) ? n.props : {}, visible: n.visible !== false }));
}

/** How the host reaches the scripts (the ScriptHost, connected once it exists). */
export interface ScriptHooksPort {
  /**
   * Runs hook `id` on the running scripts that have it (only those of `script` when given), autoloads first, and resolves with
   * the answers that are not undefined; with `first` it stops at the first one.
   */
  runHook(id: string, input: unknown, options: { script?: string; first: boolean }): Promise<unknown[]>;
}

/** A plugin's part of a saved game. */
export interface PluginSaveEntry {
  version: string;
  state: unknown;
}

interface Active {
  id: string;
  entry: PluginBundleEntry;
  instance: GamePluginInstance;
}

/**
 * Sets up the enabled plugins and keeps what they added: command handlers, condition evaluators, systems, bus
 * listeners, per-frame and map hooks, and their saved state. One host per Game scene; `destroy` takes everything down.
 * A plugin that throws while it is set up or in a hook is logged and skipped; it never stops the game.
 */
export class PluginHost {
  private readonly manifests: readonly PluginManifest[];
  private readonly plugins: readonly GamePlugin[];
  private readonly texts: GameTexts | null;
  private readonly warnFn: (message: string) => void;
  /** What the project enables, dependencies first. */
  public readonly bundle: PluginBundle;
  private active: Active[] = [];
  private readonly handlers: Array<{ type: string; handler: CommandHandler }> = [];
  private readonly expanders: Array<{ kind: string; expander: PluginComponentExpander }> = [];
  private readonly controllers: Array<{ id: string; expander: PluginControllerExpander }> = [];
  private readonly conditions = new Map<string, (condition: PluginCondition, ctx: ConditionContext) => boolean>();
  private readonly systems: System[] = [];
  private readonly disposers: Array<() => void> = [];
  private readonly services = new Map<string, unknown>();
  private ports: PluginHostPorts | null = null;
  /** The parts of the loaded saved game whose plugins are not running: written back as they are, so switching a plugin off loses nothing. */
  private keptSaves: Record<string, unknown> = {};
  /** The plugin nodes of the loaded map (made by the plugins' `nodes` hooks). */
  private nodeInstances: Array<{ kind: string; instance: PluginNodeInstance; graphics: PluginGraphics[] }> = [];
  private scriptsPort: ScriptHooksPort | null = null;

  constructor(options: PluginHostOptions) {
    this.manifests = options.manifests;
    this.plugins = options.plugins;
    this.texts = options.texts ?? null;
    this.warnFn = options.warn ?? ((m) => console.warn(m));
    this.bundle = readPluginBundle(options.bundle, this.manifests) ?? buildPluginBundle(null, {}, this.manifests);
  }

  /** Ids of the plugins that are running, in set-up order. */
  public get activeIds(): string[] {
    return this.active.map((a) => a.id);
  }

  public isActive(id: string): boolean {
    return this.active.some((a) => a.id === id);
  }

  /** What a running plugin gives scripts (`game.plugin(id)`); null while it is off or gives none. */
  public scriptApi(id: string): object | null {
    return this.active.find((a) => a.id === id)?.instance.scriptApi ?? null;
  }

  /** The records of a running plugin's collection (`<pluginId>.<collectionId>`): what scripts read as a resource; undefined otherwise. */
  public collection(key: string): readonly PluginRecord[] | undefined {
    const owner = pluginOfName(key);
    const entry = owner ? this.active.find((a) => a.id === owner)?.entry : undefined;
    return entry && this.translated(entry, key.slice((owner ?? "").length + 1));
  }

  /** The records of one of `entry`'s collections with what the player reads in the player's language. */
  private translated(entry: PluginBundleEntry, collection: string): readonly PluginRecord[] | undefined {
    const records = entry.collections[collection];
    const def = this.manifests.find((m) => m.id === entry.id)?.collections?.find((c) => c.id === collection);
    return records && def && this.texts ? this.texts.table(collectionKey(entry.id, collection), def.fields, records) : records;
  }

  /** The scripts of the running plugins by id (`<pluginId>:<name>`). */
  public scripts(): Map<string, ScriptDef> {
    const out = new Map<string, ScriptDef>();
    for (const a of this.active) {
      const plugin = this.plugins.find((p) => p.id === a.id);
      for (const [name, def] of Object.entries(plugin?.scripts ?? {})) out.set(pluginScriptId(a.id, name), def);
    }
    return out;
  }

  /** The autoloads the running plugins declare (`<pluginId>.<name>` -> `<pluginId>:<script>`). */
  public autoloads(): Array<{ name: string; script: string }> {
    return pluginAutoloadsOf(this.manifests, this.activeIds);
  }

  /** Lets the plugins' hooks reach the scripts (null = they answer nothing again). */
  public connectScripts(port: ScriptHooksPort | null): void {
    this.scriptsPort = port;
  }

  /** An API a plugin provided (`<pluginId>.<name>`). */
  public service<T>(name: string): T | undefined {
    return this.services.get(name) as T | undefined;
  }

  public activate(ports: PluginHostPorts): void {
    if (this.ports) return;
    this.ports = ports;
    for (const entry of this.bundle.plugins) {
      const manifest = findManifest(this.manifests, entry.id);
      if (!manifest) continue;
      const missing = (manifest.dependsOn ?? []).filter((d) => !this.isActive(d));
      if (missing.length > 0) {
        this.warn(`[Plugins] "${entry.id}" is not started: it needs ${missing.map((m) => `"${m}"`).join(", ")}`);
        continue;
      }
      const plugin = this.plugins.find((p) => p.id === entry.id);
      // A plugin may be data only (records the game reads through another plugin): nothing to start.
      let instance: GamePluginInstance = {};
      if (plugin) {
        try {
          instance = plugin.activate(this.contextFor(manifest, entry, ports)) ?? {};
        } catch (err) {
          this.warn(`[Plugins] "${entry.id}" failed to start: ${err instanceof Error ? err.message : String(err)}`);
          continue;
        }
      }
      this.wire(manifest, instance, ports);
      this.active.push({ id: entry.id, entry, instance });
    }
    ports.runtime.setPluginConditions((condition, ctx) => this.evaluateCondition(condition, ctx));
  }

  /** A plugin condition: false when its plugin is not running or has no evaluator for it. */
  public evaluateCondition(condition: PluginCondition, ctx: ConditionContext): boolean {
    const fn = this.conditions.get(condition.kind);
    if (!fn) return false;
    try {
      return fn(condition, ctx) === true;
    } catch (err) {
      this.warnOnce(`cond:${condition.kind}`, `[Plugins] condition "${condition.kind}" failed: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  public onMapLoaded(id: string, raw: unknown): void {
    this.makeNodes(raw);
    this.each("onMapLoaded", (a) => a.instance.onMapLoaded?.({ id, raw }));
  }

  public update(delta: number): void {
    this.each("update", (a) => a.instance.update?.(delta));
    for (const n of this.nodeInstances) {
      try {
        n.instance.update?.(delta);
      } catch (err) {
        this.warnOnce(`node:${n.kind}`, `[Plugins] node "${n.kind}" failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /** How many plugin nodes of the loaded map are running (tests, the debug HUD). */
  public get nodeCount(): number {
    return this.nodeInstances.length;
  }

  // Takes down the last map's plugin nodes and makes the new map's with the running plugins' `nodes` hooks.
  private makeNodes(raw: unknown): void {
    this.dropNodes();
    const nodes = pluginNodesOf(raw);
    if (nodes.length === 0 || !this.ports) return;
    const byId = entitiesById(this.ports.world);
    for (const node of nodes) {
      const maker = this.active.find((a) => a.id === node.plugin)?.instance.nodes?.[node.kind];
      if (!maker) continue;
      const graphics: PluginGraphics[] = [];
      const ports = this.ports;
      try {
        const made = maker({
          node,
          parent: node.parent ? (byId.get(node.parent) ?? null) : null,
          graphics: () => {
            if (!ports.graphics) return null;
            const g = ports.graphics();
            graphics.push(g);
            return g;
          },
        });
        const instance: PluginNodeInstance = typeof made === "function" ? { destroy: made } : (made ?? {});
        this.nodeInstances.push({ kind: node.kind, instance, graphics });
      } catch (err) {
        for (const g of graphics) g.destroy();
        this.warn(`[Plugins] node "${node.kind}" ("${node.name}") failed to start: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  private dropNodes(): void {
    for (const n of this.nodeInstances.splice(0)) {
      try {
        n.instance.destroy?.();
      } catch (err) {
        this.warn(`[Plugins] node "${n.kind}" failed to stop: ${err instanceof Error ? err.message : String(err)}`);
      }
      for (const g of n.graphics) g.destroy();
    }
  }

  /** Every running plugin's saved state by id (plugins without `save` are left out), and what `load` kept of the others. */
  public save(): Record<string, unknown> {
    const out: Record<string, unknown> = { ...this.keptSaves };
    this.each("save", (a) => {
      if (a.instance.save) out[a.id] = { version: a.entry.version, state: a.instance.save() } satisfies PluginSaveEntry;
    });
    return out;
  }

  /**
   * Hands each running plugin its part of `saved` (what `save` returned); plugins with nothing saved are left as they are. The
   * parts of plugins that are not running (switched off, not installed, failed to start) are kept for the next `save`.
   */
  public load(saved: unknown): void {
    const bag = typeof saved === "object" && saved !== null ? (saved as Record<string, unknown>) : {};
    this.keptSaves = Object.fromEntries(Object.entries(bag).filter(([id]) => !this.isActive(id)));
    this.each("load", (a) => {
      const entry = bag[a.id] as Partial<PluginSaveEntry> | undefined;
      if (entry && "state" in entry) a.instance.load?.(entry.state);
    });
    this.ports?.runtime.markDirty();
  }

  public destroy(): void {
    this.dropNodes();
    for (const a of [...this.active].reverse()) {
      try {
        a.instance.destroy?.();
      } catch (err) {
        this.warn(`[Plugins] "${a.id}" failed to stop: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    for (const { type, handler } of this.handlers) unregisterCommandHandler(type, handler);
    for (const { kind, expander } of this.expanders) unregisterPluginComponent(kind, expander);
    for (const { id, expander } of this.controllers) unregisterPluginController(id, expander);
    if (this.ports) for (const s of this.systems) this.ports.world.removeSystem(s);
    for (const dispose of this.disposers.splice(0)) dispose();
    this.ports?.runtime.setPluginConditions(null);
    this.handlers.length = 0;
    this.expanders.length = 0;
    this.controllers.length = 0;
    this.systems.length = 0;
    this.conditions.clear();
    this.services.clear();
    this.active = [];
    this.keptSaves = {};
    this.ports = null;
    this.scriptsPort = null;
  }

  // ── internals ─────────────────────────────────────────────────────────────────────────────────

  private readonly warned = new Set<string>();

  private warn(message: string): void {
    this.warnFn(message);
  }

  private warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.warn(message);
  }

  private each(hook: string, fn: (a: Active) => void): void {
    for (const a of this.active) {
      try {
        fn(a);
      } catch (err) {
        this.warnOnce(`${hook}:${a.id}`, `[Plugins] "${a.id}" ${hook} failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /** Only the plugin's own names are taken: a handler for another plugin's or a core command is refused. */
  private wire(manifest: PluginManifest, instance: GamePluginInstance, ports: PluginHostPorts): void {
    for (const [type, handler] of Object.entries(instance.commands ?? {})) {
      if (!manifest.commands?.some((c) => c.type === type)) {
        this.warn(`[Plugins] "${manifest.id}" has a handler for "${type}", which its manifest does not declare; ignored`);
        continue;
      }
      registerCommandHandler(type, handler);
      this.handlers.push({ type, handler });
    }
    for (const [kind, fn] of Object.entries(instance.conditions ?? {})) {
      if (!manifest.conditions?.some((c) => c.kind === kind)) {
        this.warn(`[Plugins] "${manifest.id}" evaluates condition "${kind}", which its manifest does not declare; ignored`);
        continue;
      }
      this.conditions.set(kind, fn);
    }
    for (const [kind, expander] of Object.entries(instance.components ?? {})) {
      if (!manifest.components?.some((c) => c.kind === kind)) {
        this.warn(`[Plugins] "${manifest.id}" has a component hook for "${kind}", which its manifest does not declare as a component; ignored`);
        continue;
      }
      registerPluginComponent(kind, expander);
      this.expanders.push({ kind, expander });
    }
    for (const [id, expander] of Object.entries(instance.controllers ?? {})) {
      if (!manifest.controllers?.some((c) => c.id === id)) {
        this.warn(`[Plugins] "${manifest.id}" has a controller hook for "${id}", which its manifest does not declare; ignored`);
        continue;
      }
      registerPluginController(id, expander);
      this.controllers.push({ id, expander });
    }
    for (const page of instance.menu ?? []) {
      if (pluginOfName(page.id) !== manifest.id) {
        this.warn(`[Plugins] "${manifest.id}" has a menu page "${page.id}", whose id does not start with "${manifest.id}."; ignored`);
        continue;
      }
      if (ports.menu) this.disposers.push(ports.menu.register(page));
    }
    for (const system of instance.systems ?? []) {
      ports.world.addSystem(system);
      this.systems.push(system);
    }
  }

  /** A plugin's hook call: only its own declared hooks reach the scripts; a failing script answers nothing. */
  private async runHook(manifest: PluginManifest, id: string, input: unknown, script: string | undefined, first: boolean): Promise<unknown[]> {
    if (!manifest.hooks?.some((h) => h.id === id)) {
      const owner = findHook(this.manifests, id) ? "another plugin's" : "an unknown";
      this.warnOnce(`hook:${manifest.id}:${id}`, `[Plugins] "${manifest.id}" calls ${owner} hook "${id}", which its manifest does not declare; nobody answers`);
      return [];
    }
    if (!this.scriptsPort) return [];
    try {
      return await this.scriptsPort.runHook(id, input, { ...(script ? { script } : {}), first });
    } catch (err) {
      this.warnOnce(`hook-failed:${id}`, `[Plugins] hook "${id}" failed: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private contextFor(manifest: PluginManifest, entry: PluginBundleEntry, ports: PluginHostPorts): GamePluginContext {
    const collection = (id: string): readonly PluginRecord[] => {
      const owner = pluginOfName(id);
      if (!owner) return this.translated(entry, id) ?? [];
      const other = this.bundle.plugins.find((p) => p.id === owner);
      return (other && this.translated(other, id.slice(owner.length + 1))) ?? [];
    };
    const prefix = `${manifest.id}.`;
    return {
      manifest,
      settings: entry.settings,
      collection,
      record: (col, id) => collection(col).find((r) => r.id === id),
      world: ports.world,
      flags: ports.runtime.flags,
      inventory: ports.runtime.inventory,
      refreshStates: () => ports.runtime.markDirty(),
      fireEventNode: (type, options) => ports.triggers?.fire(ports.world, type, options) ?? 0,
      run: async (type, params = {}, options = {}) => {
        if (!getCommandDef(type)) {
          this.warnOnce(`run:${manifest.id}:${type}`, `[Plugins] "${manifest.id}" runs "${type}", which is no command`);
          return false;
        }
        const graph = commandsToGraph([createCommand(type, params)]);
        const result = await ports.runtime.runGraph(graph, options.self ?? null, {
          ...(options.other !== undefined ? { other: options.other } : {}),
          ...(options.signal ? { signal: options.signal } : {}),
          ...(options.data ? { data: options.data } : {}),
          blocking: options.blocking ?? true,
        });
        return result === "completed";
      },
      scenes: ports.scenes,
      ui: ports.runtime.ui,
      walkable: (col, row, mover) => ports.spatial?.isWalkable(col * TILE_SIZE + TILE_SIZE / 2, (row + 1) * TILE_SIZE, mover, ports.world) ?? true,
      terrainAt: (col, row) => ports.spatial?.terrainKindAt?.(col, row) ?? "",
      bus: {
        on: (event, listener) => {
          const off = ports.bus.on(event, listener);
          this.disposers.push(off);
          return off;
        },
        emit: (event, ...args) => ports.bus.emit(event, ...args),
      },
      scripts: {
        ask: async (id, input, options) => (await this.runHook(manifest, id, input, options?.script, true))[0] as never,
        notify: async (id, input, options) => (await this.runHook(manifest, id, input, options?.script, false)) as never,
      },
      provide: (name, api) => {
        this.services.set(name.startsWith(prefix) ? name : `${prefix}${name}`, api);
      },
      text: (id, values = {}) => {
        const key = pluginTextKey(manifest.id, id);
        const source = manifest.texts?.[id];
        if (source === undefined) this.warnOnce(`text:${key}`, `[Plugins] "${manifest.id}" has no text "${id}" in its manifest`);
        const text = this.texts?.translate(key, source ?? id) ?? source ?? id;
        return text.replace(/\{([A-Za-z]+)\}/g, (all, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : all));
      },
      use: <T,>(name: string) => this.services.get(name) as T | undefined,
      warn: (m) => this.warn(`[${manifest.id}] ${m}`),
    };
  }
}
