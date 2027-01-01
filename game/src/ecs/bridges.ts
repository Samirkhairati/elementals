// Bridges (docs/engine-design.md "Bridges"): who is on which one. Every character is on the ground or on one bridge; it changes
// only by going over an edge of a bridge's box (`bridgeAfter`), so nobody sets it by hand. What stands in a bridge's node is on it.

import { pointInShape, type ShapePoint } from "@shared/collisionShapes.ts";
import { sideOf, standsIn, traversalBox, type MapBox, type Side } from "@shared/engine/traversal.ts";
import { CUT_MAX, type CutBox, type ShadowCut } from "@shared/engine/shadowBody.ts";
import type { BridgeEdge } from "@shared/engine/types.ts";
import type { World } from "./World";
import type { Entity } from "./Entity";
import { BridgeComponent, LevelComponent } from "./components/BridgeComponent";
import { EntityInfoComponent } from "./components/EntityInfoComponent";
import { HopComponent } from "./components/HopComponent";
import { ParentComponent } from "./components/ParentComponent";
import { TransformComponent } from "./components/TransformComponent";

interface At {
  x: number;
  y: number;
}

/** A bridge as it lies on the map now. */
export interface Deck extends MapBox {
  entity: Entity;
  level: number;
  edges: Readonly<Record<Side, BridgeEdge>>;
  /** What blocks on the deck itself (closed polygons from `anchor`): the collision of the tiles painted inside the node. */
  solids: readonly (readonly ShapePoint[])[];
  anchor: At;
  depth: number | null;
}

/** The map's bridges, the highest first. */
export function decksOf(world: World): Deck[] {
  const found = world.view(TransformComponent, BridgeComponent);
  if (found.length === 0) return [];
  return found
    .map(([entity, t, { props, deckDepth }]) => ({ entity, ...traversalBox(props, t), level: props.level, edges: { left: props.left, right: props.right, top: props.top, bottom: props.bottom }, solids: props.solids ?? [], anchor: { x: t.x, y: t.y }, depth: deckDepth }))
    .sort((a, b) => b.level - a.level);
}

/** The bridge whose node something is in (itself, or an entity above it), or null. */
export function bridgeAround(world: World, entity: Entity): Entity | null {
  let at: Entity | undefined = entity;
  for (let i = 0; at !== undefined && i < 32; i++) {
    if (world.hasComponent(at, BridgeComponent)) return at;
    const parent: string | undefined = world.getComponent(at, ParentComponent)?.parentId;
    if (parent === undefined) return null;
    at = world.view(EntityInfoComponent).find(([, info]) => info.editorId === parent)?.[0];
  }
  return null;
}

/** The bridge something is on: a character's own (LevelComponent), else the one whose node it is in. null = the ground. */
export function bridgeOf(world: World, entity: Entity): Entity | null {
  const level = world.getComponent(entity, LevelComponent);
  if (level) return level.bridge !== null && world.hasComponent(level.bridge, BridgeComponent) ? level.bridge : null;
  if (world.query(BridgeComponent).length === 0) return null;
  return bridgeAround(world, entity);
}

/**
 * The bridge an anchor is on after going from `from` to `to`: it stays on `now` inside its box; it gets on one from the outside
 * through an End; anywhere else it is on the ground (also under a bridge it went into by another edge).
 */
export function bridgeAfter(decks: readonly Deck[], now: Entity | null, from: At, to: At): Entity | null {
  const deck = now === null ? undefined : decks.find((d) => d.entity === now);
  if (deck && standsIn(deck, to.x, to.y)) return now;
  for (const d of decks) if (d !== deck && standsIn(d, to.x, to.y) && !standsIn(d, from.x, from.y) && d.edges[sideOf(d, from.x, from.y)] === "end") return d.entity;
  return null;
}

/** The highest bridge over a place: what someone who appears there (a warp, a loaded game) stands on. */
export const bridgeAt = (decks: readonly Deck[], at: At): Entity | null => decks.find((d) => standsIn(d, at.x, at.y))?.entity ?? null;

/** Half the width of a body, its height, and where it sits from the anchor (SpatialSystem's MoverBox). */
export interface Body {
  halfW: number;
  height: number;
  offsetX: number;
  offsetY: number;
}
const bodyBox = (b: Body, at: At): MapBox => ({ left: at.x + b.offsetX - b.halfW, right: at.x + b.offsetX + b.halfW, top: at.y + b.offsetY - b.height, bottom: at.y + b.offsetY });

/** Whether an anchor outside a deck stands at one of its Ends, level with it: its body may already reach onto the deck. */
function beforeEnd(d: Deck, at: At, body: Body): boolean {
  if (standsIn(d, at.x, at.y)) return false;
  const side = sideOf(d, at.x, at.y);
  if (d.edges[side] !== "end") return false;
  const b = bodyBox(body, at);
  return side === "left" || side === "right" ? b.bottom > d.top && b.top < d.bottom : b.right > d.left && b.left < d.right;
}

/** Where a mover stands at a place: the bridge it is on there, and the decks its body may be over (that one, or the ones it is about to get on). */
export interface Footing {
  on: Entity | null;
  decks: readonly Deck[];
  /** Its body reaches off the deck through an End: the ground there counts for it too. */
  reachesOff: boolean;
}

export const GROUND: Footing = { on: null, decks: [], reachesOff: false };

export function footingAt(decks: readonly Deck[], now: Entity | null, from: At, to: At, body: Body): Footing {
  if (decks.length === 0) return GROUND;
  const on = bridgeAfter(decks, now, from, to);
  if (on === null) return { on, decks: decks.filter((d) => beforeEnd(d, to, body)), reachesOff: false };
  const deck = decks.find((d) => d.entity === on)!;
  return { on, decks: [deck], reachesOff: (["left", "right", "top", "bottom"] as const).some((side) => deck.edges[side] === "end" && past(deck, side, bodyBox(body, to)) > 0) };
}

/** The deck of a footing that a point is over. */
export const deckUnder = (footing: Footing, x: number, y: number): Deck | undefined => footing.decks.find((d) => x >= d.left && x <= d.right && y > d.top && y <= d.bottom);

/** The part of a box that stands on the ground at a footing (null = none: all of it is on a deck). */
export function groundPart(footing: Footing, box: MapBox): MapBox | null {
  const [deck] = footing.decks;
  if (!deck || (footing.on !== null && !footing.reachesOff)) return deck ? null : box;
  if (box.left < deck.left && deck.edges.left === "end") return { ...box, right: Math.min(box.right, deck.left) };
  if (box.right > deck.right && deck.edges.right === "end") return { ...box, left: Math.max(box.left, deck.right) };
  if (box.top < deck.top && deck.edges.top === "end") return { ...box, bottom: Math.min(box.bottom, deck.top) };
  if (box.bottom > deck.bottom && deck.edges.bottom === "end") return { ...box, top: Math.max(box.top, deck.bottom) };
  return null;
}

/** Whether a mover at a footing meets a body that is on `other` (null = the ground). */
export const meetsAt = (footing: Footing, other: Entity | null): boolean =>
  other === footing.on || (other === null ? footing.reachesOff : footing.on === null && footing.decks.some((d) => d.entity === other));

/** Whether the deck's own tiles block a point on it. */
export const deckBlocks = (deck: Deck, x: number, y: number): boolean => deck.solids.some((points) => pointInShape({ points: [...points], closed: true }, x - deck.anchor.x, y - 1 - deck.anchor.y));

const past = (d: MapBox, side: Side, b: MapBox): number => {
  if (side === "left") return d.left - b.left;
  if (side === "right") return b.right - d.right;
  return side === "top" ? d.top - b.top : b.bottom - d.bottom;
};

/**
 * Whether an edge of a bridge stops a move: on the bridge its rails and drops (one hops off a drop, see the MovementSystem),
 * under it its Ends (that is where the ground goes up to the deck).
 */
export function edgeBlocks(decks: readonly Deck[], now: Entity | null, from: At, to: At, body: Body): boolean {
  if (now === null) {
    return decks.some((d) => standsIn(d, from.x, from.y) && !standsIn(d, to.x, to.y) && d.edges[sideOf(d, to.x, to.y)] === "end");
  }
  const deck = decks.find((d) => d.entity === now);
  if (!deck) return false;
  if (!standsIn(deck, to.x, to.y)) return deck.edges[sideOf(deck, to.x, to.y)] !== "end";
  const was = bodyBox(body, from);
  const is = bodyBox(body, to);
  // A body that already reaches over a rail (it is wider than the deck) may still move along it.
  return (["left", "right", "top", "bottom"] as const).some((side) => deck.edges[side] !== "end" && past(deck, side, is) > 0.001 && past(deck, side, is) > past(deck, side, was) + 0.001);
}

/** How far (px) before an End someone on the ground still meets who is on the deck. */
const MEET = 48;

/** Whether two things can meet: on the same level, or one on a deck and the other just before one of its Ends. */
export function canMeet(world: World, a: Entity, b: Entity): boolean {
  const [onA, onB] = [bridgeOf(world, a), bridgeOf(world, b)];
  if (onA === onB) return true;
  if (onA !== null && onB !== null) return false;
  const t = world.getComponent(onA === null ? a : b, TransformComponent);
  const deck = decksOf(world).find((d) => d.entity === (onA ?? onB));
  if (!t || !deck || standsIn(deck, t.x, t.y)) return false;
  const side = sideOf(deck, t.x, t.y);
  const gap = side === "left" ? deck.left - t.x : side === "right" ? t.x - deck.right : side === "top" ? deck.top - t.y : t.y - 32 - deck.bottom;
  const level = side === "left" || side === "right" ? t.y > deck.top && t.y <= deck.bottom + 16 : t.x > deck.left && t.x < deck.right;
  return deck.edges[side] === "end" && level && gap < MEET;
}

/** Just under the depth of a deck, the order of what stands there kept. (Layers of the same z lie 1e-6 apart, see depth.ts.) */
const UNDER = 5e-7;

/**
 * The depth of something at `depth` standing at (x, y): just below the lowest deck it is under, else as it was. With `drawn`
 * (the box of its sprite) a character is under a deck as soon as any of it is, its hat too: it never walks over the boards
 * and then drops out of sight when its feet get there.
 */
export function depthUnderBridges(world: World, decks: readonly Deck[], entity: Entity, at: At, depth: number, drawn?: MapBox): number {
  let out = depth;
  for (const d of decksOver(world, decks, entity, at, drawn)) out = Math.min(out, d.depth! - UNDER + (UNDER / 2) * Math.min(1, Math.max(0, depth) / 100));
  return out;
}

/** Whether the sprite of someone beside a deck is under it: it reaches there, and is not at an End, where the ground is as high as the deck. */
function reachesUnder(d: Deck, at: At, drawn: MapBox): boolean {
  if (drawn.left >= d.right || drawn.right <= d.left || drawn.top >= d.bottom || drawn.bottom <= d.top) return false;
  return !atEnd(d, at);
}

/** Whether a place lies past an End of a deck, where the ground is as high as the deck. */
const atEnd = (d: Deck, at: At): boolean =>
  (at.x <= d.left && d.edges.left === "end") || (at.x >= d.right && d.edges.right === "end") || (at.y <= d.top && d.edges.top === "end") || (at.y > d.bottom && d.edges.bottom === "end");

/** How far (px) from a deck a shadow may still reach it. */
const SHADOW_REACH = 320;
const FAR = 1e6;

/**
 * What the bridges leave of the shadow of something standing at `at`: it falls on its own level only, so not on the decks above it (for
 * who walks also those beside it, what stands beside one is as tall as it) and, from a deck, not past a rail. undefined = all of it.
 */
export function shadowCutOf(world: World, decks: readonly Deck[], entity: Entity, at: At): ShadowCut | undefined {
  if (decks.length === 0) return undefined;
  const on = bridgeOf(world, entity);
  const own = on === null || on === entity ? undefined : decks.find((d) => d.entity === on);
  const walks = world.hasComponent(entity, LevelComponent) && !world.hasComponent(entity, HopComponent);
  const away = (d: Deck) => Math.max(d.left - at.x, at.x - d.right, d.top - at.y, at.y - d.bottom, 0);
  const over = decks
    .filter((d) => d.depth !== null && d.entity !== entity && d.level > (own?.level ?? 0) && (standsIn(d, at.x, at.y) || (walks && away(d) < SHADOW_REACH && !atEnd(d, at))))
    .sort((a, b) => away(a) - away(b))
    .slice(0, CUT_MAX);
  const deck = own && standsIn(own, at.x, at.y) ? own : undefined;
  if (over.length === 0 && !deck) return undefined;
  return {
    out: over.map((d): CutBox => [d.left, d.top, d.right, d.bottom]),
    in: deck ? [deck.edges.left === "end" ? -FAR : deck.left, deck.edges.top === "end" ? -FAR : deck.top, deck.edges.right === "end" ? FAR : deck.right, deck.edges.bottom === "end" ? FAR : deck.bottom] : null,
  };
}

/** The drawn decks something standing at `at` is under: they hide it, and take the light its shadow would need. */
export function decksOver(world: World, decks: readonly Deck[], entity: Entity, at: At, drawn?: MapBox): Deck[] {
  // Only who walks: a tree or a sign beside a bridge stands in front of it. Nor someone in the air, jumping off.
  const walks = drawn !== undefined && world.hasComponent(entity, LevelComponent) && !world.hasComponent(entity, HopComponent);
  const here = decks.filter((d) => d.depth !== null && d.entity !== entity && (standsIn(d, at.x, at.y) || (walks && reachesUnder(d, at, drawn))));
  if (here.length === 0) return here;
  const on = bridgeOf(world, entity);
  const level = on === null ? 0 : (world.getComponent(on, BridgeComponent)?.props.level ?? 0);
  return here.filter((d) => level < d.level);
}

/** What each step of a bridge's height adds to the depth of its art, so a higher one lies over a lower one of the same z. */
export const LEVEL_DEPTH = 0.002;
