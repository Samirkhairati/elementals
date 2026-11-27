// Terrain kinds of a raw (exported) map: the tile layer with the property `kind=terrain` and `terrainKinds` (JSON: gid ->
// name, written by shared/mapExport.ts from the Terrain node's kinds). On Terrain reads which kind a tile is.

import { isRecord, rawLayers, tiledProps } from "./tiledRaw";

/** The kind of ground of each tile of a map ('' = none). */
export interface TerrainGrid {
  kindAt(col: number, row: number): string;
}

const NONE: TerrainGrid = { kindAt: () => "" };

/** The map's terrain kinds; a grid that knows none when the map names no kinds. */
export function readTerrain(raw: unknown): TerrainGrid {
  for (const layer of rawLayers(raw)) {
    if (!isRecord(layer) || layer.type !== "tilelayer") continue;
    const props = tiledProps(layer);
    if (props.kind !== "terrain" || typeof props.terrainKinds !== "string") continue;
    let byGid: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(props.terrainKinds);
      if (!isRecord(parsed)) continue;
      byGid = parsed;
    } catch {
      continue;
    }
    const width = typeof layer.width === "number" ? layer.width : 0;
    const data = Array.isArray(layer.data) ? layer.data : [];
    if (width <= 0) continue;
    return {
      kindAt: (col, row) => {
        if (col < 0 || row < 0 || col >= width) return "";
        const gid = data[row * width + col];
        const name = typeof gid === "number" && gid > 0 ? byGid[String(gid)] : undefined;
        return typeof name === "string" ? name : "";
      },
    };
  }
  return NONE;
}
