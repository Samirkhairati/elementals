// The little map a tile's texture origin is set on (Database › Tilesets › Select › Rendering): the cell the tile is painted
// on is map cell 0, 0, the view reaches one cell around the picture and that cell. Pure maths, in map pixels.

import { CELL, tileDrawBox, type Point, type TileData } from '../../../shared/tileset'

export interface OriginView {
  /** What the view shows, on grid lines (map pixels; cell 0, 0 is the painted cell). */
  x: number
  y: number
  w: number
  h: number
  /** Screen pixels per map pixel. */
  scale: number
}

/** The anchor: the painted cell's bottom-left corner, where the picture's bottom-left corner goes with the origin at 0, 0. */
export const ORIGIN_ANCHOR: Point = { x: 0, y: CELL }

/** The part of the map to show for a tile drawn with `origin`, fitted into `maxW` x `maxH` screen pixels. */
export function originView(data: TileData | undefined, origin: Point, maxW: number, maxH: number): OriginView {
  const box = tileDrawBox({ ...data, origin }, 0, 0)
  const x0 = Math.min(0, Math.floor(box.x / CELL)) - 1
  const y0 = Math.min(0, Math.floor(box.y / CELL)) - 1
  const x1 = Math.max(1, Math.ceil((box.x + box.w) / CELL)) + 1
  const y1 = Math.max(1, Math.ceil((box.y + box.h) / CELL)) + 1
  const w = (x1 - x0) * CELL
  const h = (y1 - y0) * CELL
  return { x: x0 * CELL, y: y0 * CELL, w, h, scale: Math.min(maxW / w, maxH / h, 2) }
}

/** The map's grid lines the view shows: x of the vertical ones, y of the horizontal ones. */
export function gridLines(view: OriginView): { xs: number[]; ys: number[] } {
  const steps = (from: number, length: number) => Array.from({ length: Math.round(length / CELL) + 1 }, (_, i) => from + i * CELL)
  return { xs: steps(view.x, view.w), ys: steps(view.y, view.h) }
}

/** Shift moves the picture in steps of a quarter cell. */
export const ORIGIN_STEP = CELL / 4

/** The origin after moving the picture by `dx, dy` map pixels: whole pixels, or quarter cells with `snap`. */
export function movedOrigin(origin: Point, dx: number, dy: number, snap = false): Point {
  const to = (v: number) => (snap ? Math.round(v / ORIGIN_STEP) * ORIGIN_STEP : Math.round(v)) + 0
  return { x: to(origin.x + dx), y: to(origin.y + dy) }
}
