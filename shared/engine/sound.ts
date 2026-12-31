// The Sound and Sound Zone components (docs/audio.md "Sounds in the world"): where a sound is on the map, how loud it is from
// where one stands, which side it comes from and what stands in the way. The game and the editor's canvas read the same
// functions. Distances are in tiles in the components and in map pixels here. Pure; type-strippable.

import { pointInPolygon, type ShapePoint } from '../collisionShapes.ts';
import { DEFAULT_ECHO_AMOUNT } from '../audio.ts';
import type { SoundProps, SoundZoneProps } from './types.ts';
import { anchorTileOf, type TriggerAreaDef } from './triggerAreas.ts';

export const SOUND_RADIUS_MAX = 64;
export const SOUND_OFFSET_MAX = 1024;

/** The ears are at the head of whoever stands there, and a sound comes from the middle of its tile. */
export const EAR_HEIGHT = 16;

export const DEFAULT_SOUND: SoundProps = {
  sound: '',
  playing: true,
  mode: 'loop',
  wait: 4,
  waitVary: 3,
  volume: 1,
  from: 'point',
  inner: 1.5,
  outer: 8,
  walls: true,
  offsetX: 0,
  offsetY: -16,
};

export const DEFAULT_SOUND_ZONE: SoundZoneProps = { echo: 'cave', echoAmount: DEFAULT_ECHO_AMOUNT, muffle: 0, music: '', ambience: '' };

export interface SoundPoint {
  x: number;
  y: number;
}

/** 1 within `inner`, 0 from `outer` on; in between it falls off fast at first, as loudness does. */
export function loudnessAt(distance: number, inner: number, outer: number): number {
  if (!(distance > inner)) return 1;
  if (distance >= outer) return 0;
  const left = 1 - (distance - inner) / (outer - inner);
  return left * left;
}

/** -1 (left) .. 1 (right): how far to the side it is on the screen, at most `strength`. */
export function panAt(dx: number, halfView: number, strength: number): number {
  if (!(halfView > 0)) return 0;
  return Math.max(-1, Math.min(1, dx / halfView)) * strength;
}

// ── areas ───────────────────────────────────────────────────────────────────────────────────────

/** Where an area sound comes from, or a zone reaches, relative to the node's anchor. */
export interface SoundField {
  rects: { left: number; top: number; right: number; bottom: number }[];
  shapes: { points: ShapePoint[]; closed: boolean }[];
}

interface AreaBag {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  shape?: string;
  points?: ShapePoint[];
  closed?: boolean;
  areas?: TriggerAreaDef[];
}

/** The node's Areas as fields: painted tiles, shapes, or the plain box. `anchor`: tiles are offsets from its tile. */
export function fieldOfArea(area: AreaBag, anchor: SoundPoint, tileSize = 32): SoundField {
  if (area.areas && area.areas.length > 0) {
    const at = anchorTileOf(anchor.x, anchor.y, tileSize);
    return {
      rects: area.areas.flatMap((a) => a.cells.map(([c, r]) => ({ left: (at.col + c) * tileSize - anchor.x, top: (at.row + r) * tileSize - anchor.y, right: (at.col + c + 1) * tileSize - anchor.x, bottom: (at.row + r + 1) * tileSize - anchor.y }))),
      shapes: area.areas.flatMap((a) => a.shapes),
    };
  }
  if (area.shape === 'polygon' && area.points && area.points.length > 1) return { rects: [], shapes: [{ points: area.points, closed: area.closed !== false }] };
  const { width, height, offsetX, offsetY } = area;
  return { rects: [{ left: offsetX - width / 2, top: offsetY - height, right: offsetX + width / 2, bottom: offsetY }], shapes: [] };
}

function nearestOnSegment(p: SoundPoint, a: SoundPoint, b: SoundPoint): SoundPoint {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/** The point of the field nearest to `p` (`p` itself inside it); null for an empty field. */
export function nearestInField(field: SoundField, p: SoundPoint): SoundPoint | null {
  let best: SoundPoint | null = null;
  let bestD = Infinity;
  const take = (q: SoundPoint) => {
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  };
  for (const r of field.rects) take({ x: Math.max(r.left, Math.min(r.right, p.x)), y: Math.max(r.top, Math.min(r.bottom, p.y)) });
  for (const s of field.shapes) {
    if (s.closed && pointInPolygon(p.x, p.y, s.points)) return { x: p.x, y: p.y };
    const n = s.closed ? s.points.length : s.points.length - 1;
    for (let i = 0; i < n; i++) take(nearestOnSegment(p, s.points[i], s.points[(i + 1) % s.points.length]));
  }
  return best;
}

export function isInField(field: SoundField, p: SoundPoint): boolean {
  const at = nearestInField(field, p);
  return at !== null && at.x === p.x && at.y === p.y;
}

// ── walls ───────────────────────────────────────────────────────────────────────────────────────

const WALL_STEP = 8;
/** This many pixels of wall in between muffle as much as walls do. */
const FULL_WALL = 32;
/** The low-pass filter of a sound that is fully behind walls, and how loud it still is. */
export const WALL_CUTOFF_HZ = 500;
export const WALL_LOUDNESS = 0.45;

/**
 * How much wall is on the straight line between a sound and the ears: 0 none, 1 a tile or more. What the sound itself stands
 * in (a waterfall is painted as a wall) or the ears touch does not count.
 */
export function wallBetween(from: SoundPoint, to: SoundPoint, isWall: (x: number, y: number) => boolean): number {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.floor(length / WALL_STEP);
  if (steps < 2) return 0;
  const hits: boolean[] = [];
  for (let i = 0; i <= steps; i++) hits.push(isWall(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps));
  let first = 0;
  while (first <= steps && hits[first]) first++;
  let last = steps;
  while (last >= first && hits[last]) last--;
  let count = 0;
  for (let i = first; i <= last; i++) if (hits[i]) count++;
  return Math.min(1, (count * (length / steps)) / FULL_WALL);
}

// ── ready-made nodes ────────────────────────────────────────────────────────────────────────────

/** A Node with a sound ready made, as Add Child Node offers it. */
export interface SoundNode {
  id: string;
  label: string;
  icon: string;
  help: string;
  type: 'Sound' | 'SoundZone';
  props: Partial<SoundProps> | Partial<SoundZoneProps>;
  /** The size in tiles of the Area it starts with. */
  area?: number;
}

export const SOUND_NODES: readonly SoundNode[] = [
  { id: 'sound', label: 'Sound', icon: 'volume-2', help: 'A sound from one spot that goes on: a fire, a machine. Louder the closer the player is', type: 'Sound', props: {} },
  { id: 'repeat', label: 'Now and then', icon: 'bird', help: 'A sound from one spot, again and again with pauses: a bird, a dog, dripping water', type: 'Sound', props: { mode: 'repeat' } },
  { id: 'area', label: 'Area sound', icon: 'square-dashed', help: 'A sound from everywhere in an Area you paint or draw: a river, a crowd', type: 'Sound', props: { from: 'area' }, area: 2 },
  { id: 'zone', label: 'Sound Zone', icon: 'audio-lines', help: 'How it sounds while the player is in its Area: an echo, muffled as under water, music of its own', type: 'SoundZone', props: {}, area: 4 },
];
