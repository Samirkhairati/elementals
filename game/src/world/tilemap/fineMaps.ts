// TileMaps whose cells are smaller than the map's 32 px tiles (16 or 8 px, docs/tilesets.md "Cell size"). The export writes such
// a layer with that many more columns and rows and a `cellSize` property, and lists its tilesets once more with tiles of that
// size (`name@16`, shared/tileExport.ts). Phaser lays out and culls a layer by its tilemap's tile size, so the layers of each
// smaller size get a tilemap of their own beside the map's.

import type { LayerData, TilemapData, TilesetData } from "@/world/tilemap/interfaces";
import type { TilesetManager } from "@/world/tilemap/TilesetManager";
import { isRecord, tiledProps } from "@/world/tiledRaw";
import { outsideLook } from "@/look/outsideLook";
import { cellSizeOf, type CellSize } from "@shared/cellKeys.ts";

const MAP_CELL = 32;

/** The size of a raw or parsed tile layer's cells in pixels (32 without the property). */
export const layerCellSize = (layer: { properties?: unknown }): CellSize => cellSizeOf(tiledProps(layer));

/** The tilesets drawn with cells of `cell` px. */
export const tilesetsOfCell = (tilesets: readonly TilesetData[], cell: number): TilesetData[] => tilesets.filter((t) => (t.tilewidth ?? MAP_CELL) === cell);

/** The raw map with only its layers and tilesets of `cell` px cells, as a map of tiles that small. */
export function rawOfCell(raw: Record<string, unknown>, cell: number): Record<string, unknown> {
  const per = MAP_CELL / cell;
  const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : []);
  return {
    ...raw,
    width: Number(raw.width) * per,
    height: Number(raw.height) * per,
    tilewidth: cell,
    tileheight: cell,
    layers: list(raw.layers).filter((l) => l.type === "tilelayer" && layerCellSize(l) === cell),
    tilesets: list(raw.tilesets).filter((t) => t.tilewidth === cell),
  };
}

/** What making the tilemaps needs from the scene (faked in tests). */
export interface FineMapScene {
  cache: { tilemap: { get(key: string): { format: number; data: unknown } | undefined; add(key: string, entry: { format: number; data: unknown }): unknown } };
  make: { tilemap(config: { key: string }): Phaser.Tilemaps.Tilemap };
}

/** The tilemap a map's layers are made in, by cell size: its own for 32 px, one beside it for each smaller size it uses. */
export class MapTilemaps {
  /** The map's own tilemap (32 px tiles; it holds the `collision` layer). */
  readonly main: Phaser.Tilemaps.Tilemap;
  private readonly bySize = new Map<number, { map: Phaser.Tilemaps.Tilemap; tilesets: Phaser.Tilemaps.Tileset[] }>();

  constructor(scene: FineMapScene, key: string, data: TilemapData, tilesets: TilesetManager) {
    this.main = scene.make.tilemap({ key });
    if (!this.main) throw new Error(`MapTilemaps: could not make the tilemap '${key}'`);
    this.bySize.set(MAP_CELL, { map: this.main, tilesets: tilesets.addTilesetsToMap(this.main, tilesetsOfCell(data.tilesets, MAP_CELL)) });
    const sizes = new Set(data.layers.filter((l) => l.type === "tilelayer").map(layerCellSize));
    const entry = scene.cache.tilemap.get(key);
    for (const cell of sizes) {
      if (cell === MAP_CELL || !entry || !isRecord(entry.data)) continue;
      // Added again each time: the map's own entry may have been loaded anew.
      const fineKey = `${key}#${cell}`;
      scene.cache.tilemap.add(fineKey, { format: entry.format, data: rawOfCell(entry.data, cell) });
      const map = scene.make.tilemap({ key: fineKey });
      this.bySize.set(cell, { map, tilesets: tilesets.addTilesetsToMap(map, tilesetsOfCell(data.tilesets, cell)) });
    }
  }

  /** Makes a tile layer in the tilemap of its cell size, at (x, y); null when Phaser cannot. */
  createLayer(layer: LayerData, x = 0, y = 0): Phaser.Tilemaps.TilemapLayer | null {
    const home = this.bySize.get(layerCellSize(layer));
    const made = home?.map.createLayer(layer.name, home.tilesets, x + (layer.x ?? 0), y + (layer.y ?? 0)) as Phaser.Tilemaps.TilemapLayer | null | undefined;
    if (made && tiledProps(layer).mapLook === false) outsideLook.add(made);
    return made ?? null;
  }

  destroy(): void {
    for (const { map } of this.bySize.values()) map.destroy();
    this.bySize.clear();
  }
}
