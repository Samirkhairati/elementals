import { TILE_SIZE, areaCoversTile, type TriggerAreaDef } from "@shared/engine/index.ts";
import type { TransformComponent } from "@/ecs/components/TransformComponent";
import type { ColliderComponent } from "@/ecs/components/ColliderComponent";
import { AreaComponent } from "@/ecs/components/AreaComponent";
import type { Entity } from "@/ecs/Entity";
import type { World } from "@/ecs/World";

export interface TileRange {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

export interface Tile {
  col: number;
  row: number;
}

const EPS = 0.001;

/** A box must reach more than this far into a tile (a quarter tile) for that tile to count, unless the box is smaller than that. */
const SLIVER = 1 / 4;

/**
 * Tiles an entity covers right now: its collider box (bottom-centred on the anchor, shifted by the
 * offsets) or, without a collider, the single tile of the anchor. Computed from the LIVE transform so a
 * wandering NPC keeps its events while it walks (mid-step it covers two tiles).
 *
 * A box placed off the tile grid (a door drawn to the pixel) may reach a few pixels into the tile beside
 * it: a sliver thinner than a quarter tile does not count, so the door does not block or trigger from the
 * neighbouring tile. A box smaller than that covers the tile of its middle.
 */
export function footprint(
  transform: Pick<TransformComponent, "x" | "y">,
  collider: Pick<ColliderComponent, "width" | "height" | "offsetX" | "offsetY"> | undefined,
  tileSize: number = TILE_SIZE,
): TileRange {
  const width = collider && collider.width > 0 ? collider.width : tileSize;
  const height = collider && collider.height > 0 ? collider.height : tileSize;
  const offsetX = collider?.offsetX ?? 0;
  const offsetY = collider?.offsetY ?? 0;

  const left = transform.x + offsetX - width / 2;
  const right = transform.x + offsetX + width / 2;
  const top = transform.y + offsetY - height;
  const bottom = transform.y + offsetY;
  // How far in from each edge a tile must start to count (half the box when the box is smaller).
  const sx = Math.min(tileSize * SLIVER, width / 2);
  const sy = Math.min(tileSize * SLIVER, height / 2);

  const minCol = Math.floor((left + sx) / tileSize);
  const minRow = Math.floor((top + sy) / tileSize);
  return {
    minCol,
    maxCol: Math.max(minCol, Math.floor((right - sx - EPS) / tileSize)),
    minRow,
    maxRow: Math.max(minRow, Math.floor((bottom - sy - EPS) / tileSize)),
  };
}

/** The box an entity detects others in: its Area (Areas detect, bodies collide: never its Collider). None without one. */
export function triggerArea(world: World, entity: Entity): Pick<AreaComponent, "width" | "height" | "offsetX" | "offsetY"> | undefined {
  return world.getComponent(entity, AreaComponent);
}

/**
 * Whether an Area covers `tile`: the listed Areas of tiles and shapes when it has them (the one named `areaId`, or all
 * of them when it is ''), else its box. An entity with one plain Area has no list: any id names that one.
 */
export function areaCovers(area: AreaComponent, transform: Pick<TransformComponent, "x" | "y">, areaId: string, tile: Tile, tileSize: number = TILE_SIZE): boolean {
  if (area.areas.length > 0) {
    return area.areas.some((a) => (areaId === "" || a.id === areaId) && areaCoversTile(a, transform.x, transform.y, tile.col, tile.row, tileSize));
  }
  return coversTile(footprint(transform, area, tileSize), tile);
}

/** Whether an entity's Areas (any of them) cover `tile`; false without an Area. */
export function triggerCovers(world: World, entity: Entity, transform: Pick<TransformComponent, "x" | "y">, tile: Tile, tileSize: number = TILE_SIZE): boolean {
  const area = world.getComponent(entity, AreaComponent);
  return !!area && areaCovers(area, transform, "", tile, tileSize);
}

/** The Area nodes of an entity listed as such (tiles and shapes, or several Areas); empty for a plain box. */
export function listedAreas(world: World, entity: Entity): readonly TriggerAreaDef[] {
  return world.getComponent(entity, AreaComponent)?.areas ?? [];
}

export function coversTile(range: TileRange, tile: Tile): boolean {
  return tile.col >= range.minCol && tile.col <= range.maxCol && tile.row >= range.minRow && tile.row <= range.maxRow;
}

/** Tile containing an anchor point (the anchor sits on the bottom edge of its tile). */
export function tileOfAnchor(x: number, y: number, tileSize: number = TILE_SIZE): Tile {
  return { col: Math.floor(x / tileSize), row: Math.floor((y - 1) / tileSize) };
}
