// How the painted tiles of a map move who walks on them (slopes, ledges, climbs: shared/tileMovement.ts): the exporter writes
// it per cell as a tile layer's `moves` property. The topmost layer with one at a point answers; an ordinary tile painted over
// a slope does not end it (a flower on the stairs), like the tiles' custom data (tileData.ts).

import { CELL_SIZE_PROPERTY, cellSizeOf } from "@shared/cellKeys.ts";
import { MOVES_PROPERTY, cleanTileMovement, type MovementAt, type TileMovement } from "@shared/tileMovement.ts";
import { isRecord, rawLayers, tiledProps } from "./tiledRaw";

/** The movement of the ground at a point in map pixels; null when no tile of the map has any. */
export function readTileMoves(raw: unknown): MovementAt | null {
  const layers: { width: number; size: number; kinds: (TileMovement | undefined)[]; cells: Record<string, unknown> }[] = [];
  for (const layer of rawLayers(raw)) {
    if (!isRecord(layer) || layer.type !== "tilelayer" || typeof layer.width !== "number" || layer.width <= 0) continue;
    const props = tiledProps(layer);
    if (typeof props[MOVES_PROPERTY] !== "string") continue;
    let moves: unknown;
    try {
      moves = JSON.parse(props[MOVES_PROPERTY] as string);
    } catch {
      continue;
    }
    if (!isRecord(moves) || !Array.isArray(moves.kinds) || !isRecord(moves.cells)) continue;
    layers.push({ width: layer.width, size: cellSizeOf({ [CELL_SIZE_PROPERTY]: props[CELL_SIZE_PROPERTY] }), kinds: moves.kinds.map(cleanTileMovement), cells: moves.cells });
  }
  if (layers.length === 0) return null;
  return (x, y) => {
    for (const l of layers) {
      const col = Math.floor(x / l.size);
      const row = Math.floor(y / l.size);
      if (col < 0 || row < 0 || col >= l.width) continue;
      const kind = l.cells[String(row * l.width + col)];
      const movement = typeof kind === "number" ? l.kinds[kind] : undefined;
      if (movement) return movement;
    }
    return undefined;
  };
}
