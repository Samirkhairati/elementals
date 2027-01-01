// The maps connected to the one being played (docs/map-connections-plan.md): the maps of the current map's group that can
// be walked to and are near enough to be on screen are drawn at their offsets: tile layers and pictures, and their entities
// standing still (world/stillMap.ts; their lamps shine and they throw shadows, no events, no looks of their own). The ones
// that touch it answer, with their collision, whether the player may step past the current map's edge onto them.
// Game.crossInto swaps the current map for the neighbour when a step ends there.

import type { Scene } from "phaser";
import { GAME_CONSTANTS } from "@/constants/game";
import { layerDepth } from "@/ecs/depth";
import { CollisionSystem } from "@/world/CollisionSystem";
import { readCollisionShapes } from "@/world/collisionShapes";
import { ImageLayerRenderer } from "@/world/imageLayers";
import { readMapProps } from "@/world/mapProps";
import { layBridges } from "@/world/bridgeDecks";
import { applyTileTints, type TileLayerLike } from "@/world/tileLayers";
import { MapParser, type TilesetManager } from "@/world/tilemap";
import { MapTilemaps } from "@/world/tilemap/fineMaps";
import type { SpriteRegistry } from "@/data/spriteRegistry";
import type { World } from "@/ecs/World";
import type { MapScatter, Scatter } from "@/scatter/Scatter";
import { StillMap, type StateSource } from "@/world/stillMap";
import { connectedViewBox, connectionAt, connectionsOf, mapsNear, reachableMaps, readGameMapGroups, type MapConnection, type MapSide, type PlacedMap } from "@shared/mapGroups.ts";

/** Where a point past the current map's edge leads: the neighbour's map key and the point in the neighbour's pixels. */
export interface Crossing {
  map: string;
  x: number;
  y: number;
  /** Where the neighbour's first tile is, in the current map's tiles. */
  dx: number;
  dy: number;
  /** The side of the current map it is past. */
  side: MapSide;
}

/** The connection a point (current map pixels; the anchor of a body: bottom-centre) past the edge falls on, as a crossing. */
export function crossingAt(connections: readonly MapConnection[], here: PlacedMap, x: number, y: number, tile = GAME_CONSTANTS.TILE_SIZE): Crossing | null {
  const col = Math.floor(x / tile);
  const row = Math.floor((y - 1) / tile);
  const c = connectionAt(connections, col, row, here.width, here.height);
  if (!c) return null;
  return { map: c.to, x: x - c.dx * tile, y: y - c.dy * tile, dx: c.dx, dy: c.dy, side: c.side };
}

interface Neighbour {
  key: string;
  tilemaps: MapTilemaps;
  pictures: ImageLayerRenderer;
  collision: CollisionSystem;
  still: StillMap;
  plants: MapScatter | null;
}

export interface ConnectedMapsOptions {
  tilesets: TilesetManager;
  sprites: SpriteRegistry;
  /** The current map's pictures: the neighbours' y-sorted ones are put in order with them. */
  pictures: ImageLayerRenderer;
  /** The event states of a neighbour's entities (EventRuntime.statesOf). */
  states: (key: string, raw: unknown, world: World) => StateSource;
  /** Grows what grows on a neighbour. */
  scatter?: Pick<Scatter, "add">;
}

export class ConnectedMaps {
  private maps: PlacedMap[] = [];
  private here: PlacedMap | null = null;
  private links: MapConnection[] = [];
  /** The maps that can be walked to from the current one (it included). */
  private reachable: PlacedMap[] = [];
  private neighbours = new Map<string, Neighbour>();

  private readonly scene: Scene;
  private readonly options: ConnectedMapsOptions;

  constructor(scene: Scene, options: ConnectedMapsOptions) {
    this.scene = scene;
    this.options = options;
  }

  /** The game's map groups (`data/map-groups.json`). */
  setGroups(raw: unknown): void {
    this.maps = readGameMapGroups(raw).maps;
  }

  /** The connections of the current map (none when it is in no group). */
  get connections(): readonly MapConnection[] {
    return this.links;
  }

  /** The entities of the maps drawn around the current one. */
  get still(): StillMap[] {
    return [...this.neighbours.values()].map((n) => n.still);
  }

  /** Where the maps drawn around the current one lie (current map pixels). */
  get grounds(): { x: number; y: number; width: number; height: number }[] {
    const { here } = this;
    const tile = GAME_CONSTANTS.TILE_SIZE;
    if (!here) return [];
    return this.reachable
      .filter((m) => this.neighbours.has(m.map))
      .map((m) => ({ x: (m.x - here.x) * tile, y: (m.y - here.y) * tile, width: m.width * tile, height: m.height * tile }));
  }

  /** Where the current map's first pixel is in its group: what goes on past an edge (clouds, god rays) counts from there. */
  get origin(): { x: number; y: number } {
    const tile = GAME_CONSTANTS.TILE_SIZE;
    return this.here && this.links.length > 0 ? { x: this.here.x * tile, y: this.here.y * tile } : { x: 0, y: 0 };
  }

  /** Every frame. `changed`: a switch, a variable or the bag did, so entities may look different. */
  update(delta: number, changed: boolean): void {
    for (const { still } of this.neighbours.values()) {
      if (changed) still.refresh();
      still.update(delta);
    }
  }

  /** The map keys drawn around the current map. */
  get neighbourKeys(): string[] {
    return [...this.neighbours.keys()];
  }

  /**
   * The current map is now `mapKey`: builds the maps that can be walked to from it and lie within `margin` tiles of it
   * (only those that exist in the game), drops the others. `ySortDepth` is where characters stand, for their pictures.
   */
  enter(mapKey: string, exists: (key: string) => boolean, ySortDepth = 20, margin = { x: 0, y: 0 }): void {
    const here = this.maps.find((m) => m.map === mapKey) ?? null;
    const usable = this.maps.filter((m) => m.map === mapKey || exists(m.map));
    this.here = here;
    this.reachable = here ? reachableMaps(usable, mapKey) : [];
    this.links = here ? connectionsOf(usable, mapKey) : [];
    // Built again each time: their offsets are relative to the current map.
    for (const n of this.neighbours.values()) this.destroy(n);
    this.neighbours.clear();
    if (!here || this.links.length === 0) return;
    const tile = GAME_CONSTANTS.TILE_SIZE;
    for (const m of mapsNear(this.reachable, here, margin)) {
      const built = this.build(m.map, (m.x - here.x) * tile, (m.y - here.y) * tile, ySortDepth);
      if (built) this.neighbours.set(m.map, built);
    }
    this.options.pictures.arrange([...this.neighbours.values()].map((n) => n.pictures));
    this.update(0, false);
  }

  /** The box the camera may show (current map pixels): every map it connects to, or null when it connects to none. */
  viewBox(): { x: number; y: number; width: number; height: number } | null {
    if (!this.here || this.links.length === 0) return null;
    return connectedViewBox(this.reachable, this.here, GAME_CONSTANTS.TILE_SIZE);
  }

  /** Where a point past the current map's edge leads, or null (no connection there). */
  crossingAt(x: number, y: number): Crossing | null {
    return this.here ? crossingAt(this.links, this.here, x, y) : null;
  }

  /**
   * Whether a point the current map counts as outside (see CollisionSystem.isOutside) may be stood on: past a connected
   * edge, where the neighbour's own collision lets one stand; or in the first row's top band (feet on the map, the body
   * reaching up into a map connected above), where `own` (the current map's collision at a point) decides.
   */
  walkableBeyond(x: number, y: number, own: (x: number, y: number) => boolean): boolean {
    const tile = GAME_CONSTANTS.TILE_SIZE;
    const crossing = this.crossingAt(x, y);
    if (crossing) {
      const n = this.neighbours.get(crossing.map);
      // Below the current map: a point in the neighbour's top band is on its first row (its body reaching up into this map).
      return !!n && n.collision.isWalkable(crossing.x, crossing.side === "down" ? Math.max(crossing.y, tile) : crossing.y) && !n.still.blocks(x, y);
    }
    if (!this.here || y <= 0 || y >= tile || x < 0 || x > this.here.width * tile) return false;
    return connectionAt(this.links, Math.floor(x / tile), -1, this.here.width, this.here.height)?.side === "up" && own(x, tile);
  }

  /** Drops every neighbour (a map that is in no group, the scene shutting down). */
  clear(): void {
    for (const n of this.neighbours.values()) this.destroy(n);
    this.neighbours.clear();
    this.links = [];
    this.reachable = [];
    this.here = null;
  }

  private build(key: string, ox: number, oy: number, ySortDepth: number): Neighbour | null {
    const raw = this.scene.cache.tilemap.get(key)?.data;
    if (!raw) return null;
    const parsed = MapParser.parse(raw);
    const tilemaps = new MapTilemaps(this.scene, key, parsed, this.options.tilesets);
    const tileLayers = new Map<string, Phaser.Tilemaps.TilemapLayer>();
    parsed.layers.forEach((layer, topIndex) => {
      // The collision layer stays data (no TilemapLayer, so its tiles are read in the neighbour's own pixels).
      if (layer.type !== "tilelayer" || layer.name === "collision" || layer.visible === false) return;
      const made = tilemaps.createLayer(layer, ox, oy);
      if (!made) return;
      tileLayers.set(layer.name, made);
      made.setAlpha(layer.opacity ?? 1);
      const z = layer.properties?.find((p) => p.name === "z")?.value;
      made.setDepth(layerDepth(typeof z === "number" ? z : 0, topIndex));
      applyTileTints(made as unknown as TileLayerLike, layer.properties, layer.width ?? 0);
    });
    const pictures = new ImageLayerRenderer(this.scene as never, this.options.sprites);
    const plants = this.options.scatter?.add(raw, { x: ox, y: oy }) ?? null;
    pictures.show(raw, { ySortDepth, offset: { x: ox, y: oy }, guests: plants?.guests });
    const still = new StillMap(this.scene, key, raw, { x: ox, y: oy, pictures, ySort: this.options.pictures.ySort, states: (world) => this.options.states(key, raw, world) });
    layBridges(still.world, raw, { tileLayers, pictures: pictures.items });
    const collision = new CollisionSystem();
    const props = readMapProps(raw);
    collision.setMap(tilemaps.main, { width: props.pixelWidth, height: props.pixelHeight });
    collision.setShapes(readCollisionShapes(raw));
    return { key, tilemaps, pictures, collision, still, plants };
  }

  private destroy(n: Neighbour): void {
    n.still.destroy();
    n.pictures.clear();
    n.plants?.destroy();
    n.tilemaps.destroy();
  }
}
