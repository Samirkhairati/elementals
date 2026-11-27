// Sight: what an entity sees, in map pixels. One geometry for the game (who is seen) and the editor (what is drawn and
// dragged). Pure: no DOM, no Node. See docs/engine-design.md "Sight".
import type { Facing, SightBlockedBy, SightDirection, SightFacing, SightProps, SightWho } from './types.ts';
import { isRecord } from './util.ts';

const TILE = 32;

export const SIGHT_DIRECTIONS: readonly SightDirection[] = ['front', 'back', 'left', 'right'];
export const SIGHT_FACINGS: readonly SightFacing[] = ['own', 'up', 'down', 'left', 'right'];
export const SIGHT_BLOCKED_BY: readonly SightBlockedBy[] = ['walls and bodies', 'walls', 'nothing'];
export const SIGHT_WHO: readonly SightWho[] = ['player', 'character'];

export const SIGHT_RANGE_MIN = 0.5;
export const SIGHT_RANGE_MAX = 30;
export const SIGHT_WIDTH_MAX = 30;
export const SIGHT_SPREAD_MAX = 170;
export const SIGHT_OFFSET_MAX = 512;

/** The old `cone` shape as a spread: a point eye whose width grows by one tile on each side per tile (just under 90 degrees, so tile centres on the edge stay out). */
export const LEGACY_CONE_SPREAD = 89;

export const DEFAULT_SIGHT: SightProps = {
  range: 4,
  width: 1,
  spread: 0,
  offsetX: 0,
  offsetY: -TILE / 2,
  directions: ['front'],
  facing: 'own',
  blockedBy: 'walls and bodies',
  who: 'player',
  group: '',
};

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round2 = (n: number) => Math.round(n * 100) / 100;

function pick<T extends string>(v: unknown, all: readonly T[], fallback: T): T {
  return typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : fallback;
}

/**
 * Sight props from anything saved: missing or bad values take the defaults. The old `shape` is read here (no migration):
 * `line` = a beam one tile wide, `cone` = a point eye that widens by a tile on each side per tile; an explicit `width` or
 * `spread` wins over it. `shape` itself is not kept.
 */
export function normalizeSight(raw: unknown): SightProps {
  const src = isRecord(raw) ? raw : {};
  const cone = src.shape === 'cone';
  const d = DEFAULT_SIGHT;
  const listed = Array.isArray(src.directions) ? (src.directions as unknown[]) : null;
  return {
    range: finite(src.range) ? round2(clamp(src.range, SIGHT_RANGE_MIN, SIGHT_RANGE_MAX)) : d.range,
    width: finite(src.width) ? round2(clamp(src.width, 0, SIGHT_WIDTH_MAX)) : cone ? 0 : d.width,
    spread: finite(src.spread) ? round2(clamp(src.spread, 0, SIGHT_SPREAD_MAX)) : cone ? LEGACY_CONE_SPREAD : d.spread,
    offsetX: finite(src.offsetX) ? round2(clamp(src.offsetX, -SIGHT_OFFSET_MAX, SIGHT_OFFSET_MAX)) : d.offsetX,
    offsetY: finite(src.offsetY) ? round2(clamp(src.offsetY, -SIGHT_OFFSET_MAX, SIGHT_OFFSET_MAX)) : d.offsetY,
    directions: listed ? SIGHT_DIRECTIONS.filter((x) => listed.includes(x)) : [...d.directions],
    facing: pick(src.facing, SIGHT_FACINGS, d.facing),
    blockedBy: pick(src.blockedBy, SIGHT_BLOCKED_BY, d.blockedBy),
    who: pick(src.who, SIGHT_WHO, d.who),
    group: typeof src.group === 'string' ? src.group.trim() : '',
  };
}

export interface SightPoint {
  x: number;
  y: number;
}

/** The eye: the centre of vision, in map pixels (the anchor plus the offset). */
export function sightEye(props: Pick<SightProps, 'offsetX' | 'offsetY'>, anchorX: number, anchorY: number): SightPoint {
  return { x: anchorX + props.offsetX, y: anchorY + props.offsetY };
}

const STEP: Record<Facing, SightPoint> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
/** A quarter turn on the screen: `right` clockwise (up -> right), `left` counter-clockwise (up -> left). */
const CLOCKWISE: Record<Facing, Facing> = { up: 'right', right: 'down', down: 'left', left: 'up' };
const COUNTER: Record<Facing, Facing> = { up: 'left', left: 'down', down: 'right', right: 'up' };
const OPPOSITE: Record<Facing, Facing> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** The way the sight looks at (before `directions`): its own facing, or the fixed one. */
export function sightFacing(props: Pick<SightProps, 'facing'>, own: Facing): Facing {
  return props.facing === 'own' ? own : props.facing;
}

/** The way a direction looks, relative to a facing. */
export function turnFacing(facing: Facing, direction: SightDirection): Facing {
  switch (direction) {
    case 'back':
      return OPPOSITE[facing];
    case 'left':
      return COUNTER[facing];
    case 'right':
      return CLOCKWISE[facing];
    default:
      return facing;
  }
}

/** Half the beam's width at a distance from the eye (px). */
export function sightHalfWidth(props: Pick<SightProps, 'width' | 'spread'>, distancePx: number): number {
  return (props.width * TILE) / 2 + distancePx * Math.tan((clamp(props.spread, 0, SIGHT_SPREAD_MAX) * Math.PI) / 360);
}

/** One trapezoid from the eye towards `way`: near edge `width` tiles wide at the eye, far edge at `range` tiles, wider by the spread. */
export function sightPolygon(props: SightProps, anchorX: number, anchorY: number, way: Facing): SightPoint[] {
  const eye = sightEye(props, anchorX, anchorY);
  const d = STEP[way];
  const p = { x: -d.y, y: d.x };
  const length = props.range * TILE;
  const near = sightHalfWidth(props, 0);
  const far = sightHalfWidth(props, length);
  return [
    { x: eye.x - p.x * near, y: eye.y - p.y * near },
    { x: eye.x + p.x * near, y: eye.y + p.y * near },
    { x: eye.x + d.x * length + p.x * far, y: eye.y + d.y * length + p.y * far },
    { x: eye.x + d.x * length - p.x * far, y: eye.y + d.y * length - p.y * far },
  ];
}

/** What it sees: one polygon per direction (in the order of `directions`), in map pixels. `facing` is the entity's own facing. */
export function sightPolygons(props: SightProps, anchorX: number, anchorY: number, facing: Facing): SightPoint[][] {
  const base = sightFacing(props, facing);
  return props.directions.map((direction) => sightPolygon(props, anchorX, anchorY, turnFacing(base, direction)));
}

export interface SightBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The box around some polygons (a quick test before the exact one); null for none. */
export function sightBounds(polygons: readonly (readonly SightPoint[])[]): SightBox | null {
  let b: SightBox | null = null;
  for (const poly of polygons) {
    for (const p of poly) {
      if (!b) b = { left: p.x, top: p.y, right: p.x, bottom: p.y };
      else {
        b.left = Math.min(b.left, p.x);
        b.right = Math.max(b.right, p.x);
        b.top = Math.min(b.top, p.y);
        b.bottom = Math.max(b.bottom, p.y);
      }
    }
  }
  return b;
}

const EDGE = 0.01;

/** Whether a point is inside a convex polygon (edges count, with a hundredth of a pixel of slack). Any winding. */
export function pointInConvex(poly: readonly SightPoint[], x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const cross = ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / len;
    if (Math.abs(cross) <= EDGE) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** Whether a point is inside any of the polygons. */
export function sightCovers(polygons: readonly (readonly SightPoint[])[], x: number, y: number): boolean {
  return polygons.some((poly) => pointInConvex(poly, x, y));
}
