// The shadow a bridge throws (docs/lighting.md "Bridges"): what it falls on, level by level, as numbers; `renderer.ts` draws them into
// the light map. Pure.
import { CUT_MAX, type CutBox } from '../engine/shadowBody.ts';
import type { Side } from '../engine/traversal.ts';
import type { SunLight } from '../sun.ts';
import type { Rect } from './mesh.ts';

/** How high (px) the deck of a bridge lies over the level below. */
export const BRIDGE_HEIGHT = 16;
/** From an End, where the deck is as high as the ground, it takes this far (px) to get there. */
export const BRIDGE_RISE = 32;

/** A bridge with art of its own, as it lies on the map. */
export interface BridgeDeck {
  box: CutBox;
  level: number;
  /** The sides one walks on and off at. */
  ends: readonly Side[];
}

/** The shadow of one bridge on one level. */
export interface DeckShadow {
  box: CutBox;
  ends: readonly Side[];
  /** How high the deck lies over what the shadow falls on. */
  height: number;
  /** The deck it falls on, null = the ground. */
  on: CutBox | null;
  /** The decks that hide that level: the nearest, at most `CUT_MAX`. */
  out: readonly CutBox[];
}

const apart = (a: CutBox, b: CutBox): number => Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3], 0);

/** What the shadows of some bridges fall on: the ground, and every lower bridge they cross or pass by. */
export function deckShadows(decks: readonly BridgeDeck[]): DeckShadow[] {
  const above = (from: BridgeDeck, level: number) =>
    decks
      .filter((d) => d.level > level)
      .sort((a, b) => (a === from ? -1 : b === from ? 1 : apart(a.box, from.box) - apart(b.box, from.box)))
      .slice(0, CUT_MAX)
      .map((d) => d.box);
  return decks.flatMap((d) => [
    { box: d.box, ends: d.ends, height: d.level * BRIDGE_HEIGHT, on: null, out: above(d, 0) },
    ...decks
      .filter((low) => low.level < d.level && apart(low.box, d.box) < (d.level - low.level) * BRIDGE_HEIGHT * 4)
      .map((low) => ({ box: d.box, ends: d.ends, height: (d.level - low.level) * BRIDGE_HEIGHT, on: low.box, out: above(d, low.level) })),
  ]);
}

/** The part of the picture a deck's shadow can be seen in, what stands in it (`tallest` px) included. */
export function deckShadowArea({ box, height }: DeckShadow, sun: Pick<SunLight, 'x' | 'y'>, tallest: number): Rect {
  const soft = 8;
  const x = Math.min(0, sun.x * height) - soft;
  const y = Math.min(0, (1 + sun.y) * height) - Math.min(tallest, height) - soft;
  return {
    x: box[0] + x,
    y: box[1] + y,
    width: box[2] - box[0] + Math.max(0, sun.x * height) + soft - x,
    height: box[3] - box[1] + Math.max(0, (1 + sun.y) * height) + soft - y,
  };
}
