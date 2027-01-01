// Shadow Body (docs/lighting.md): the invisible block a node stands for when the sun shines on it. The art is flat, so the
// author says how tall and how deep the thing is; the game turns every body into heights and walks from each pixel toward the
// sun (game/src/lighting), the editor draws the shadow on the ground (`shadowPolygon`). Pure: both read the sizes from here.
//
// The view is the usual oblique one: a point `z` px above the ground at map row `y` is drawn at screen row `y - z`. So on the
// picture a body is its front wall (`height` px, up from the foot) with its roof above it (`depth` px, raised by the slope).

import type { ShadowBodyProps } from './types.ts';
import type { SunLight } from '../sun.ts';

export const SHADOW_BODY_SIZE_MAX = 2048;
export const SHADOW_BODY_HEIGHT_MAX = 1024;
export const SHADOW_BODY_OFFSET_MAX = 2048;

export const DEFAULT_SHADOW_BODY: ShadowBodyProps = {
  casts: true,
  shape: 'block',
  width: 64,
  height: 64,
  depth: 32,
  roof: 'flat',
  rise: 16,
  offsetX: 0,
  offsetY: 0,
  darkness: 0.45,
  softness: 0.5,
};

export interface ShadowPoint {
  x: number;
  y: number;
}

/** The ground a shadow can fall on when there are bridges: a box as left, top, right, bottom in map pixels. */
export type CutBox = readonly [number, number, number, number];

/** What the levels of bridges leave of a shadow. Objects are compared by identity: things that share one are drawn together. */
export interface ShadowCut {
  /** The decks above it: its shadow falls under them, and they hide what of it reaches there. At most `CUT_MAX`. */
  out: readonly CutBox[];
  /** The deck it stands on: past its rails there is nothing to fall on. null = the ground. */
  in: CutBox | null;
}
export const CUT_MAX = 4;

/** A body on the map, in map pixels: the ground it stands on (`left..right` x `back..front`) and its heights. */
export interface ShadowBox {
  left: number;
  right: number;
  /** The far edge of its ground. */
  back: number;
  /** The foot: the near edge, where the front wall stands. */
  front: number;
  /** The wall's height. */
  height: number;
  /** How far the roof's ridge (across the middle, left to right) rises above the wall; 0 = flat. */
  rise: number;
  casts: boolean;
  cut?: ShadowCut;
}

/** The body of a node whose anchor is at (x, y): its foot is bottom-centre, moved by the offset. */
export function shadowBox(props: ShadowBodyProps, x: number, y: number): ShadowBox {
  const cx = x + props.offsetX;
  const front = y + props.offsetY;
  return {
    left: cx - props.width / 2,
    right: cx + props.width / 2,
    back: front - props.depth,
    front,
    height: props.height,
    rise: props.roof === 'slope' ? props.rise : 0,
    casts: props.casts,
  };
}

/** A soft spot on the ground under a thing (`shape: 'oval'`), in map pixels. */
export interface ShadowOval {
  x: number;
  y: number;
  /** Half its width and half its depth. */
  rx: number;
  ry: number;
  darkness: number;
  /** 0 = a sharp edge, 1 = it fades from the middle. */
  softness: number;
}

/** The oval of a node whose anchor is at (x, y): the anchor (moved by the offset) is its middle. */
export const shadowOval = (p: ShadowBodyProps, x: number, y: number): ShadowOval => ({
  x: x + p.offsetX,
  y: y + p.offsetY,
  rx: p.width / 2,
  ry: p.depth / 2,
  darkness: p.darkness,
  softness: p.softness,
});

/**
 * A picture that stands upright on its foot (`shape: 'outline'`): a pixel `z` rows above the foot is `z` px high, so the shadow is
 * the picture itself, sheared along the ground. `left..right` x `top..bottom` is where it is drawn.
 */
export interface ShadowPicture {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The map row it stands on. */
  foot: number;
  casts: boolean;
  cut?: ShadowCut;
}

/** Where on the ground the shadow of the picture's point at (x, y) falls. */
export const picturePointOnGround = (foot: number, x: number, y: number, sun: Pick<SunLight, 'x' | 'y'>): ShadowPoint => ({ x: x + sun.x * (foot - y), y: foot + sun.y * (foot - y) });

/** The corners of a picture's shadow (above its foot): foot left, foot right, top right, top left. */
export const pictureShadow = (p: Pick<ShadowPicture, 'left' | 'right' | 'top' | 'foot'>, sun: Pick<SunLight, 'x' | 'y'>): ShadowPoint[] => [
  { x: p.left, y: p.foot },
  { x: p.right, y: p.foot },
  picturePointOnGround(p.foot, p.right, p.top, sun),
  picturePointOnGround(p.foot, p.left, p.top, sun),
];

/** The highest point of a body. */
export const shadowBoxTop = (b: ShadowBox): number => b.height + b.rise;

/** The height of the body over a ground point (0 outside it). */
export function heightAt(b: ShadowBox, x: number, y: number): number {
  if (x < b.left || x >= b.right || y < b.back || y >= b.front) return 0;
  if (b.rise === 0) return b.height;
  const t = (y - b.back) / (b.front - b.back);
  return b.height + b.rise * (1 - Math.abs(2 * t - 1));
}

/** What the body covers on the picture (map pixels): the front wall and the roof above it. */
export function shadowBoxOnScreen(b: ShadowBox): { x: number; y: number; width: number; height: number } {
  const roof = Math.max(b.front - b.back, b.rise > 0 ? (b.front - b.back) / 2 + b.rise : 0);
  return { x: b.left, y: b.front - b.height - roof, width: b.right - b.left, height: b.height + roof };
}

/** The convex hull of some points, always the same way round (so several can be filled as one path without seams). */
export function convexHull(points: readonly ShadowPoint[]): ShadowPoint[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: ShadowPoint, a: ShadowPoint, b: ShadowPoint) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: readonly ShadowPoint[]) => {
    const out: ShadowPoint[] = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return p.length < 3 ? p : [...half(p), ...half(p.reverse())];
}

/** The shadow of a body on flat ground: its corners, each moved by its height along the shadow. Empty when it casts none. */
export function shadowPolygon(b: ShadowBox, sun: Pick<SunLight, 'x' | 'y'>): ShadowPoint[] {
  if (!b.casts || shadowBoxTop(b) <= 0) return [];
  const points: ShadowPoint[] = [];
  const add = (y: number, z: number) => {
    for (const x of [b.left, b.right]) points.push({ x: x + sun.x * z, y: y + sun.y * z });
  };
  for (const y of [b.back, b.front]) {
    add(y, 0);
    add(y, b.height);
  }
  if (b.rise > 0) add((b.back + b.front) / 2, b.height + b.rise);
  return convexHull(points);
}

/**
 * Whether a point (`x`, `y` on the ground, `z` above it) is in the shadow of the bodies: the walk toward the sun the game's
 * shader does per pixel, for tests and tools. The ray is under a roof somewhere = in shadow.
 */
export function inShadow(boxes: readonly ShadowBox[], sun: Pick<SunLight, 'x' | 'y'>, x: number, y: number, z = 0): boolean {
  const casting = boxes.filter((b) => b.casts);
  const top = casting.reduce((max, b) => Math.max(max, shadowBoxTop(b)), 0);
  for (let up = 0.5; z + up < top; up += 1) {
    if (casting.some((b) => heightAt(b, x - sun.x * up, y - sun.y * up) > z + up)) return true;
  }
  return false;
}
