// Wild encounters of the Creatures plugin: a step of the player can meet a wild creature. Where: in the Areas of a node with
// the Wild Encounters component (`creatures.wildEncounters`: its table or own list), else on encounter ground (a terrain
// kind an Encounter table names as its Ground), else on a cell of the old Encounters layer (ground `encounters`). The
// chance is per step. Met: the event node On Wild Encounter starts (on that node, or on any node for ground) with the
// species and level as its data, and when none listens the plugin starts the battle itself.
import { System } from "@/ecs/System";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { bridgeOf } from "@/ecs/bridges";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { PlayerControlComponent } from "@/ecs/components/PlayerControlComponent";
import { gameState } from "@/core/GameState";
import { tileOfAnchor, triggerCovers, type Tile } from "@/events/footprint";
import { isRecord, rawLayers, tiledProps } from "@/world/tiledRaw";
import { CREATURE_LAYERS, LEGACY_ENCOUNTER_GROUND } from "@shared/plugins/creatures/manifest.ts";
import type { PluginRecord } from "@shared/plugins/index.ts";

/** One creature of a table: it appears at a level from `minLevel` to `maxLevel`, `weight` times as often as a weight of 1. */
export interface EncounterEntry {
  species: string;
  minLevel: number;
  maxLevel: number;
  weight: number;
}

/** A wild creature met. */
export interface Encounter {
  species: string;
  level: number;
}

const int = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback);

/** The entries of a table or a component as stored (a hand-edited file may hold anything). */
export function readEntries(list: unknown): EncounterEntry[] {
  return (Array.isArray(list) ? list : []).filter(isRecord).flatMap((e) => {
    if (typeof e.species !== "string" || e.species === "") return [];
    const min = Math.max(1, int(e.minLevel, 3));
    const max = Math.max(min, int(e.maxLevel, min));
    return [{ species: e.species, minLevel: min, maxLevel: max, weight: Math.max(0, int(e.weight, 1)) }];
  });
}

/** A creature of `entries` by weight, at a level of its range; null when there is none to pick. `random` gives 0..1. */
export function pickEncounter(entries: readonly EncounterEntry[], random: () => number): Encounter | null {
  const total = entries.reduce((n, e) => n + e.weight, 0);
  if (total <= 0) return null;
  let roll = random() * total;
  const entry = entries.find((e) => (roll -= e.weight) < 0) ?? entries[entries.length - 1];
  return { species: entry.species, level: entry.minLevel + Math.min(entry.maxLevel - entry.minLevel, Math.floor(random() * (entry.maxLevel - entry.minLevel + 1))) };
}

/** The Wild Encounters component of a node. */
export class WildEncountersComponent {
  public readonly table: string;
  /** Percent per step; 0 = the table's. */
  public readonly rate: number;
  public readonly entries: readonly EncounterEntry[];

  constructor(props: Record<string, unknown>) {
    this.table = typeof props.table === "string" ? props.table : "";
    this.rate = Math.max(0, Math.min(100, typeof props.rate === "number" && Number.isFinite(props.rate) ? props.rate : 0));
    this.entries = readEntries(props.entries);
  }
}

/** The cells of the old Encounters layer of a raw map (exported as a hidden tile layer of kind `creatures.encounters`). */
export function legacyEncounterCells(raw: unknown): Set<string> {
  const cells = new Set<string>();
  for (const layer of rawLayers(raw)) {
    if (!isRecord(layer) || layer.type !== "tilelayer" || tiledProps(layer).kind !== CREATURE_LAYERS.encounters) continue;
    const width = typeof layer.width === "number" ? layer.width : 0;
    const data = Array.isArray(layer.data) ? layer.data : [];
    if (width > 0) data.forEach((gid, i) => typeof gid === "number" && gid > 0 && cells.add(`${i % width},${Math.floor(i / width)}`));
  }
  return cells;
}

/** Where a step happened and what can be met there. */
export interface EncounterSource {
  /** The node with Wild Encounters the step went into; none for ground. */
  node?: Entity;
  ground: string;
  entries: readonly EncounterEntry[];
  /** Percent per step. */
  rate: number;
}

export interface WildEncounterOptions {
  /** Encounter tables of the database. */
  tables: () => readonly PluginRecord[];
  terrainAt: (col: number, row: number) => string;
  /** The old Encounters layer's cells of the loaded map. */
  legacyCells: () => ReadonlySet<string>;
  /** Off (the Wild encounters setting): nothing happens. */
  enabled: () => boolean;
  random: () => number;
  /** A creature was met: start On Wild Encounter or the battle; resolves when that is over. */
  meet: (encounter: Encounter, source: EncounterSource, player: Entity) => Promise<void>;
}

const DEFAULT_RATE = 10;

/** What a step onto `tile` can meet, or null where nothing lives. */
export function encounterSourceAt(world: World, tile: Tile, options: Pick<WildEncounterOptions, "tables" | "terrainAt" | "legacyCells">): EncounterSource | null {
  const tables = options.tables();
  for (const [entity, wild, transform] of world.view(WildEncountersComponent, TransformComponent)) {
    if (!triggerCovers(world, entity, transform, tile)) continue;
    const table = wild.table ? tables.find((t) => t.id === wild.table) : undefined;
    const entries = wild.entries.length > 0 ? wild.entries : readEntries(table?.entries);
    return { node: entity, ground: "", entries, rate: wild.rate > 0 ? wild.rate : int(table?.rate, DEFAULT_RATE) };
  }
  let ground = options.terrainAt(tile.col, tile.row);
  let table = ground ? tables.find((t) => t.ground === ground) : undefined;
  if (!table && options.legacyCells().has(`${tile.col},${tile.row}`)) {
    ground = LEGACY_ENCOUNTER_GROUND;
    // an old map's encounter cells use the table for them, else the first table there is
    table = tables.find((t) => t.ground === LEGACY_ENCOUNTER_GROUND) ?? tables[0];
  }
  if (!table) return null;
  return { ground, entries: readEntries(table.entries), rate: int(table.rate, DEFAULT_RATE) };
}

/** Watches the player's steps and rolls for an encounter at the end of each (not during cutscenes or while one is met). */
export class WildEncounterSystem extends System {
  public priority = 260;
  private readonly options: WildEncounterOptions;
  /** The tile each player stood on last frame: a move onto a neighbouring tile is a step (tile-based or free movement alike). */
  private lastTile = new Map<Entity, Tile>();
  private busy = false;

  constructor(options: WildEncounterOptions) {
    super();
    this.options = options;
  }

  /** Forgets where the players stood (a new map): arriving is not a step. */
  public reset(): void {
    this.lastTile.clear();
  }

  public update(world: World): void {
    for (const [player, , transform] of world.view(PlayerControlComponent, TransformComponent)) {
      const tile = tileOfAnchor(transform.x, transform.y);
      const last = this.lastTile.get(player);
      this.lastTile.set(player, tile);
      if (!last || (last.col === tile.col && last.row === tile.row)) continue;
      // A warp or a Set Position moves further than one tile: not a step.
      if (Math.abs(last.col - tile.col) > 1 || Math.abs(last.row - tile.row) > 1) continue;
      if (this.busy || gameState.isInputLocked || !this.options.enabled()) continue;
      if (bridgeOf(world, player) !== null) continue; // what lives in the grass below is not met on a bridge
      this.step(world, player, tile);
    }
  }

  private step(world: World, player: Entity, tile: Tile): void {
    const source = encounterSourceAt(world, tile, this.options);
    if (!source || source.entries.length === 0 || this.options.random() * 100 >= source.rate) return;
    const met = pickEncounter(source.entries, this.options.random);
    if (!met) return;
    this.busy = true;
    void this.options.meet(met, source, player).finally(() => (this.busy = false));
  }
}
