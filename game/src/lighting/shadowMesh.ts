// What the shadow pass draws, as numbers (docs/lighting.md): which part of the view needs shading, the bodies' ground heights
// (what stands in the light) and their faces on the picture (what a shadow climbs). Pure; SunShadows feeds it to WebGL.
import { shadowBoxOnScreen, shadowBoxTop, shadowPolygon, type ShadowBox } from "@shared/engine/shadowBody.ts";
import type { SunLight } from "@shared/sun.ts";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Corners per vertex: x, y (map pixels), height, face (1 = the front wall). */
export const VERTEX_FLOATS = 4;

export interface ShadowMesh {
  /** The part of the picture that can be in shadow, whole map pixels. */
  shade: Rect;
  /** The ground whose heights the walk toward the sun reads. */
  ground: Rect;
  /** Triangles of the casting bodies seen from above, the lower ones first (the higher one wins where two overlap). */
  casters: Float32Array;
  /** Triangles of every body's roof and wall as drawn on the picture, the far ones first (the near one wins). */
  faces: Float32Array;
  /** The highest caster: above it nothing is in shadow. */
  top: number;
  /** How far a height must be above the ray to count, in pixels (steep roofs need more, or they shade themselves). */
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
export function buildShadowMesh(boxes: readonly ShadowBox[], sun: Pick<SunLight, "x" | "y">, view: Rect, whole = false): ShadowMesh | null {
  if (view.width <= 0 || view.height <= 0) return null;
  // A shadow climbs as far as the tallest body it may meet: its ground part, and that much above it on the picture.
  const tallest = boxes.reduce((max, b) => Math.max(max, shadowBoxTop(b)), 0);
  const reach = boxes.flatMap((b) => {
    const polygon = shadowPolygon(b, sun);
    if (polygon.length < 3) return [];
    const r = around(polygon);
    const area = { ...r, y: Math.floor(r.y - tallest), height: Math.ceil(r.height + tallest) + 1 };
    return overlaps(area, view) ? [{ box: b, area }] : [];
  });
  if (reach.length === 0 && !whole) return null;

  const x = Math.max(Math.floor(view.x), Math.min(...reach.map((r) => r.area.x)));
  const y = Math.max(Math.floor(view.y), Math.min(...reach.map((r) => r.area.y)));
  const shade: Rect = whole ? around([{ x: view.x, y: view.y }, { x: right(view), y: bottom(view) }]) : {
    x,
    y,
    width: Math.min(Math.ceil(right(view)), Math.max(...reach.map((r) => right(r.area)))) - x,
    height: Math.min(Math.ceil(bottom(view)), Math.max(...reach.map((r) => bottom(r.area)))) - y,
  };
  const casting = reach.map((r) => r.box).sort((a, b) => shadowBoxTop(a) - shadowBoxTop(b));
  const faced = boxes.filter((b) => overlaps(shadowBoxOnScreen(b), shade)).sort((a, b) => a.front - b.front);

  const casters: number[] = [];
  for (const b of casting) {
    if (b.rise === 0) strip(casters, b, b.back, b.height, b.front, b.height, 0);
    else {
      const ridge = (b.back + b.front) / 2;
      strip(casters, b, b.back, b.height, ridge, b.height + b.rise, 0);
      strip(casters, b, ridge, b.height + b.rise, b.front, b.height, 0);
    }
  }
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

  const steepest = [...casting, ...faced].reduce((max, b) => Math.max(max, b.rise > 0 ? (2 * b.rise) / (b.front - b.back) : 0), 0);
  return {
    shade,
    ground: casting.length === 0 ? { x: shade.x, y: shade.y, width: 1, height: 1 } : around(casting.flatMap((b) => [{ x: b.left, y: b.back }, { x: b.right, y: b.front }])),
    casters: new Float32Array(casters),
    faces: new Float32Array(faces),
    top: Math.max(0, ...casting.map(shadowBoxTop)),
    bias: 0.75 + 0.75 * Math.min(steepest, 8),
  };
}
