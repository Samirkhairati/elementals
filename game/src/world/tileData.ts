// The custom data of the tiles painted on a map (Godot's custom data layers, docs/tilesets.md): the exporter writes a
// tile's values as its tileset tile's properties (shared/tileExport.ts) and the gid of a tile drawn as a picture in its
// layer's `hiddenGids`. `valueAt` reads the topmost tile of a cell that has a value for the layer. The `ground` layer is
// also the cell's terrain kind (On Terrain, wild encounters), see MapSystem. A TileMap of smaller cells has several on a tile:
// the one nearest to where a character stands on it (the middle of its bottom edge) with a value answers.

import { cellsPerTile } from "@shared/cellKeys.ts";
import { isRecord, rawLayers, tiledProps } from "./tiledRaw";

export type TileValue = string | number | boolean;

export interface TileDataGrid {
  /** The value of custom data layer `name` of the topmost tile at a map tile (32 px) that has one (undefined = none). */
  valueAt(col: number, row: number, name: string): TileValue | undefined;
}

const NONE: TileDataGrid = { valueAt: () => undefined };

/** Tiled's flip bits off. */
const plainGid = (gid: number): number => (gid >>> 0) & 0x1fffffff;

/** The cells of a tile split `per` x `per`, nearest to the middle of its bottom edge first (left before right). */
const FEET_FIRST = new Map<number, readonly { col: number; row: number }[]>();
function feetFirst(per: number): readonly { col: number; row: number }[] {
  let cells = FEET_FIRST.get(per);
  if (!cells) {
    const from = (c: { col: number; row: number }) => Math.hypot(c.col + 0.5 - per / 2, c.row + 0.5 - per);
    cells = Array.from({ length: per * per }, (_, i) => ({ col: i % per, row: Math.floor(i / per) })).sort((a, b) => from(a) - from(b));
    FEET_FIRST.set(per, cells);
  }
  return cells;
}

export function readTileData(raw: unknown): TileDataGrid {
  // gid -> its values
  const byGid = new Map<number, Record<string, TileValue>>();
  const tilesets = isRecord(raw) && Array.isArray(raw.tilesets) ? raw.tilesets : [];
  for (const ts of tilesets) {
    if (!isRecord(ts) || !Array.isArray(ts.tiles) || typeof ts.firstgid !== "number") continue;
    for (const tile of ts.tiles) {
      if (!isRecord(tile) || typeof tile.id !== "number") continue;
      const values: Record<string, TileValue> = {};
      for (const [k, v] of Object.entries(tiledProps(tile))) {
        if (k !== "animationMode" && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) values[k] = v;
      }
      if (Object.keys(values).length > 0) byGid.set(ts.firstgid + tile.id, values);
    }
  }
  if (byGid.size === 0) return NONE;
  // The tile layers top first (the export lists them so), each with its cells' gids.
  const layers: { width: number; per: number; data: unknown[]; hidden: Record<string, unknown> }[] = [];
  for (const layer of rawLayers(raw)) {
    if (!isRecord(layer) || layer.type !== "tilelayer" || layer.name === "collision") continue;
    const width = typeof layer.width === "number" ? layer.width : 0;
    if (width <= 0) continue;
    let hidden: Record<string, unknown> = {};
    const h = tiledProps(layer).hiddenGids;
    if (typeof h === "string") {
      try {
        const parsed: unknown = JSON.parse(h);
        if (isRecord(parsed)) hidden = parsed;
      } catch {
        /* none */
      }
    }
    layers.push({ width, per: cellsPerTile({ cellSize: tiledProps(layer).cellSize }), data: Array.isArray(layer.data) ? layer.data : [], hidden });
  }
  return {
    valueAt: (col, row, name) => {
      for (const l of layers) {
        if (col < 0 || row < 0 || col * l.per >= l.width) continue;
        for (const at of feetFirst(l.per)) {
          const i = (row * l.per + at.row) * l.width + col * l.per + at.col;
          const gid = l.data[i] || l.hidden[String(i)];
          if (typeof gid !== "number" || gid <= 0) continue;
          const value = byGid.get(plainGid(gid))?.[name];
          if (value !== undefined) return value;
        }
      }
      return undefined;
    },
  };
}
