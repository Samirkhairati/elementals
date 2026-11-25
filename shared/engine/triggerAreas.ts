// The Areas of an entity as the game reads them: where its events trigger and its body signals come from. An entity
// can have several Area nodes, each a set of painted tiles and shapes (shared/sceneEntity.ts writes them into the
// entity's Area, or its non-solid Collider, as `areas`). Tiles are offsets from the tile of the entity's anchor, shape
// points are relative to the anchor itself, so the Areas travel with an entity that moves. Pure; type-strippable.

import { cleanPoints, minPoints, pointInShape, shapeOverlapsRect, type ShapePoint } from '../collisionShapes.ts';
import { isRecord } from './util.ts';

export interface TriggerAreaShape {
  points: ShapePoint[];
  closed: boolean;
}

/** One Area node: its id and name (body signals say which Area they come from), its tiles and its shapes. */
export interface TriggerAreaDef {
  id: string;
  name: string;
  /** [column offset, row offset] from the anchor's tile. */
  cells: [number, number][];
  shapes: TriggerAreaShape[];
}

/** The tile an anchor stands on (the anchor is the bottom edge of its tile). */
export function anchorTileOf(x: number, y: number, tileSize = 32): { col: number; row: number } {
  return { col: Math.floor(x / tileSize), row: Math.floor((y - 1) / tileSize) };
}

/** `areas` as read from data: unusable entries and points are left out. */
export function cleanTriggerAreas(raw: unknown): TriggerAreaDef[] {
  if (!Array.isArray(raw)) return [];
  const out: TriggerAreaDef[] = [];
  for (const a of raw) {
    if (!isRecord(a) || typeof a.id !== 'string') continue;
    const cells: [number, number][] = [];
    if (Array.isArray(a.cells)) {
      for (const c of a.cells) {
        if (Array.isArray(c) && Number.isInteger(c[0]) && Number.isInteger(c[1])) cells.push([c[0] as number, c[1] as number]);
      }
    }
    const shapes: TriggerAreaShape[] = [];
    if (Array.isArray(a.shapes)) {
      for (const s of a.shapes) {
        if (!isRecord(s)) continue;
        const closed = s.closed !== false;
        const points = cleanPoints(s.points);
        if (points.length >= minPoints(closed)) shapes.push({ points, closed });
      }
    }
    out.push({ id: a.id, name: typeof a.name === 'string' ? a.name : '', cells, shapes });
  }
  return out;
}

/**
 * Whether the Area covers the map tile (col, row) for an entity anchored at (x, y): one of its tiles is that tile, or
 * the tile's middle is inside one of its closed shapes, or one of its lines passes through the tile.
 */
export function areaCoversTile(area: TriggerAreaDef, x: number, y: number, col: number, row: number, tileSize = 32): boolean {
  const at = anchorTileOf(x, y, tileSize);
  const dc = col - at.col;
  const dr = row - at.row;
  for (const [c, r] of area.cells) if (c === dc && r === dr) return true;
  if (area.shapes.length === 0) return false;
  const left = col * tileSize - x;
  const top = row * tileSize - y;
  for (const s of area.shapes) {
    if (s.closed ? pointInShape(s, left + tileSize / 2, top + tileSize / 2) : shapeOverlapsRect(s, { left: left + 1, top: top + 1, right: left + tileSize - 1, bottom: top + tileSize - 1 })) return true;
  }
  return false;
}

/** The box (relative to the anchor, as a Collider box: bottom-centred and shifted) around every tile and shape of some Areas. */
export function triggerAreasBox(areas: readonly TriggerAreaDef[], x: number, y: number, tileSize = 32): { width: number; height: number; offsetX: number; offsetY: number } | null {
  const xs: number[] = [];
  const ys: number[] = [];
  const at = anchorTileOf(x, y, tileSize);
  for (const a of areas) {
    for (const [c, r] of a.cells) {
      xs.push((at.col + c) * tileSize - x, (at.col + c + 1) * tileSize - x);
      ys.push((at.row + r) * tileSize - y, (at.row + r + 1) * tileSize - y);
    }
    for (const s of a.shapes) for (const p of s.points) {
      xs.push(p.x);
      ys.push(p.y);
    }
  }
  if (xs.length === 0) return null;
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { width: maxX - minX, height: maxY - minY, offsetX: (minX + maxX) / 2, offsetY: maxY };
}
