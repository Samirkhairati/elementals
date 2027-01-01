// What the light passes draw, as numbers (docs/lighting.md): which part of the view needs shading, the bodies' faces on the picture
// (what a shadow climbs), and what throws shadows along a light with the ground they fall on. Pure; `renderer.ts` feeds it to WebGL.
import { pictureShadow, shadowBoxOnScreen, shadowBoxTop, shadowPolygon, type ShadowBox, type ShadowPicture } from '../engine/shadowBody.ts';
import type { SunLight } from '../sun.ts';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Corners per vertex: x, y (map pixels), height, face (1 = the front wall). */
export const VERTEX_FLOATS = 4;

export interface FaceMesh {
  /** The part of the picture that can be in shadow, whole map pixels. */
  shade: Rect;
  /** Triangles of every body's roof and wall as drawn on the picture, the far ones first (the near one wins). */
  faces: Float32Array;
  /** How far something must be above a point to shade it, in pixels (steep roofs need more, or they shade themselves). */
  bias: number;
}

const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;
const overlaps = (a: Rect, b: Rect) => a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;

/** The part two rectangles share (no size when they do not touch). */
export function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, width: Math.max(0, Math.min(right(a), right(b)) - x), height: Math.max(0, Math.min(bottom(a), bottom(b)) - y) };
}

/**
 * `r` grown to whole steps of `dx` x `dy` counted from the map's corner. What is worked out per texel must fall on the same places of the
 * map wherever the camera is, or it changes with every pixel the camera moves and the edges of shadows and rays jitter.
 */
export function onGrid(r: Rect, dx: number, dy: number): Rect {
  const x = Math.floor(r.x / dx) * dx;
  const y = Math.floor(r.y / dy) * dy;
  return { x, y, width: Math.ceil(right(r) / dx) * dx - x, height: Math.ceil(bottom(r) / dy) * dy - y };
}

/** The box around some boxes; null around none. */
export function boxAround(boxes: readonly Rect[]): Rect | null {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, width: Math.max(...boxes.map(right)) - x, height: Math.max(...boxes.map(bottom)) - y };
}

/** The smallest whole-pixel rectangle around some corners. */
function around(points: readonly { x: number; y: number }[]): Rect {
  const x = Math.floor(Math.min(...points.map((p) => p.x)));
  const y = Math.floor(Math.min(...points.map((p) => p.y)));
  return { x, y, width: Math.ceil(Math.max(...points.map((p) => p.x))) - x, height: Math.ceil(Math.max(...points.map((p) => p.y))) - y };
}

/** Two triangles: a strip from (y0, height z0) to (y1, height z1) over the body's width. */
function strip(out: number[], b: ShadowBox, y0: number, z0: number, y1: number, z1: number, wall: number): void {
  const a = [b.left, y0, z0, wall];
  const c = [b.right, y0, z0, wall];
  const d = [b.left, y1, z1, wall];
  const e = [b.right, y1, z1, wall];
  out.push(...a, ...c, ...d, ...d, ...c, ...e);
}

/**
 * What to draw for the bodies in `view` (map pixels); null when no shadow is in sight. `whole`: all of the view is shaded, whether
 * a body's shadow is in it or not (pictures throw theirs there too).
 */
export function faceMesh(boxes: readonly ShadowBox[], sun: Pick<SunLight, 'x' | 'y'>, view: Rect, whole = false): FaceMesh | null {
  if (view.width <= 0 || view.height <= 0) return null;
  // A shadow climbs as far as the tallest body it may meet: its ground part, and that much above it on the picture.
  const tallest = boxes.reduce((max, b) => Math.max(max, shadowBoxTop(b)), 0);
  const reach = boxes.flatMap((b) => {
    const polygon = shadowPolygon(b, sun);
    if (polygon.length < 3) return [];
    const r = around(polygon);
    const area = { ...r, y: Math.floor(r.y - tallest), height: Math.ceil(r.height + tallest) + 1 };
    return overlaps(area, view) ? [area] : [];
  });
  if (reach.length === 0 && !whole) return null;

  const x = Math.max(Math.floor(view.x), Math.min(...reach.map((r) => r.x)));
  const y = Math.max(Math.floor(view.y), Math.min(...reach.map((r) => r.y)));
  const shade: Rect = whole ? around([{ x: view.x, y: view.y }, { x: right(view), y: bottom(view) }]) : {
    x,
    y,
    width: Math.min(Math.ceil(right(view)), Math.max(...reach.map((r) => right(r)))) - x,
    height: Math.min(Math.ceil(bottom(view)), Math.max(...reach.map((r) => bottom(r)))) - y,
  };
  const faced = boxes.filter((b) => overlaps(shadowBoxOnScreen(b), shade)).sort((a, b) => a.front - b.front);

  const faces: number[] = [];
  for (const b of faced) {
    if (b.rise === 0) strip(faces, b, b.back - b.height, b.height, b.front - b.height, b.height, 0);
    else {
      const ridge = (b.back + b.front) / 2;
      const crest = b.height + b.rise;
      // The far side shows only when it is less steep than the view.
      if (ridge - crest > b.back - b.height) strip(faces, b, b.back - b.height, b.height, ridge - crest, crest, 0);
      strip(faces, b, ridge - crest, crest, b.front - b.height, b.height, 0);
    }
    strip(faces, b, b.front - b.height, b.height, b.front, 0, 1);
  }

  const steepest = faced.reduce((max, b) => Math.max(max, b.rise > 0 ? (2 * b.rise) / (b.front - b.back) : 0), 0);
  return { shade, faces: new Float32Array(faces), bias: 2 + 0.75 * Math.min(steepest, 8) };
}

/** Triangles of the solid outside of the casting bodies, at their place on the ground with their height (sheared by the light later). */
export function solidMesh(boxes: readonly ShadowBox[]): Float32Array {
  const out: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => out.push(...a, 0, ...b, 0, ...d, 0, ...d, 0, ...b, 0, ...c, 0);
  for (const b of boxes) {
    if (!b.casts || shadowBoxTop(b) <= 0) continue;
    const { left: l, right: r, back, front, height: h } = b;
    const ridge = (back + front) / 2;
    const top = h + b.rise;
    // two halves of the roof (level when it is flat)
    quad([l, back, h], [r, back, h], [r, ridge, top], [l, ridge, top]);
    quad([l, ridge, top], [r, ridge, top], [r, front, h], [l, front, h]);
    for (const y of [back, front]) quad([l, y, 0], [r, y, 0], [r, y, h], [l, y, h]);
    for (const x of [l, r]) {
      quad([x, back, 0], [x, ridge, 0], [x, ridge, top], [x, back, h]);
      quad([x, ridge, 0], [x, front, 0], [x, front, h], [x, ridge, top]);
    }
  }
  return new Float32Array(out);
}

/**
 * How a picture stands for the light of a lamp at (x, y): the way its width runs over the ground. A picture is flat, but a tree or a person
 * is about as deep as it is wide: it faces the lamp, or one beside it would see only its edge and throw no shadow. What is much wider than
 * tall (a log, a cart) stays as it is drawn.
 */
export function pictureTurn(p: Pick<ShadowPicture, 'left' | 'right' | 'top' | 'foot'>, lamp: { x: number; y: number }): { x: number; y: number } {
  const [dx, dy] = [(p.left + p.right) / 2 - lamp.x, p.foot - lamp.y];
  const far = Math.hypot(dx, dy);
  const round = Math.max(0, Math.min(1, (1.7 - (p.right - p.left) / Math.max(1, p.foot - p.top)) / 0.5));
  if (far < 1 || round === 0) return { x: 1, y: 0 };
  // across the way from the lamp, left to right as drawn
  const side = dy < 0 ? -1 : 1;
  const angle = Math.atan2(-dx * side, dy * side) * round;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

export interface CastPlan<P> {
  /** The ground the shadows are drawn on: all that a pixel of the lit part may look up. */
  region: Rect;
  pictures: P[];
  boxes: ShadowBox[];
  /** At least the highest point of any of them (`castTop`). */
  top: number;
}

/** Room around the lookups for the soft edge, in map pixels. */
export const SOFT_MARGIN = 24;
/** The ground of a cast map and the heights in it come in these steps (map pixels), so they stay the same while the camera moves a little. */
const CAST_STEP = 32;
/** The unit of the heights in a cast map: the highest thing, in steps. */
export const castTop = (heights: readonly number[]): number => Math.max(1, Math.ceil(Math.max(0, ...heights) / CAST_STEP)) * CAST_STEP;

/**
 * What to draw so that the light along `dir` (ground moved per pixel of height) can be looked up from everything seen in `area`, and
 * from the air up to `air` pixels above it and `behind` pixels back along it; null when nothing throws a shadow there.
 */
export function castPlan<P extends ShadowPicture>(pictures: readonly P[], boxes: readonly ShadowBox[], dir: Pick<SunLight, 'x' | 'y'>, area: Rect, air = 0, behind = 0): CastPlan<P> | null {
  const points: { x: number; y: number }[] = [{ x: area.x, y: area.y }, { x: right(area), y: bottom(area) }];
  // A pixel of something upright stands on its foot and looks further along the light by its height.
  for (const o of pictures) {
    if (o.left >= right(area) || o.right <= area.x || o.top >= bottom(area) || Math.min(o.bottom, o.foot) <= area.y) continue;
    points.push(...pictureShadow({ ...o, left: Math.max(o.left, area.x), right: Math.min(o.right, right(area)), top: Math.max(o.top, area.y) }, dir));
  }
  for (const b of boxes) if (overlaps(shadowBoxOnScreen(b), area)) points.push(...shadowPolygon({ ...b, casts: true }, dir));
  // The air above a pixel is `z` further down the picture's ground, and looks along the light from there.
  for (const z of [air, -behind]) if (z !== 0) for (const x of [area.x, right(area)]) for (const y of [area.y, bottom(area)]) points.push({ x: x + dir.x * z, y: y + (1 + dir.y) * z });
  const r = around(points);
  const region = onGrid({ x: r.x - SOFT_MARGIN, y: r.y - SOFT_MARGIN, width: r.width + 2 * SOFT_MARGIN, height: r.height + 2 * SOFT_MARGIN }, CAST_STEP, CAST_STEP);
  const casting = pictures.filter((o) => o.casts && overlaps(around(pictureShadow(o, dir)), region));
  const solid = boxes.filter((b) => {
    const polygon = shadowPolygon(b, dir);
    return polygon.length >= 3 && overlaps(around(polygon), region);
  });
  if (casting.length === 0 && solid.length === 0) return null;
  return { region, pictures: casting, boxes: solid, top: castTop([...casting.map((o) => o.foot - o.top), ...solid.map(shadowBoxTop)]) };
}
