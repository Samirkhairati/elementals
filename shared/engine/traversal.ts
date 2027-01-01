// Climbable walls and bridges (docs/traversal-plan.md): two components with a box on the map. The geometry the game and the
// editor share: boxes, the sides one goes over, where a climb lands. Pure.

import type { BridgeEdge, BridgeProps, ClimbWallProps } from './types.ts';

const TILE = 32;
export const TRAVERSAL_BOX_MAX = 4096;
export const CLIMB_SPEED_MIN = 10;
export const CLIMB_SPEED_MAX = 500;
/** The highest bridge: more than one stacks over a place. */
export const BRIDGE_LEVEL_MAX = 9;

export const DEFAULT_CLIMB_WALL: ClimbWallProps = { width: 32, height: 64, offsetX: 0, offsetY: 0, way: 'both', start: 'walk', clip: '', speed: 60, needs: '', otherwise: '' };
export const DEFAULT_BRIDGE: BridgeProps = { width: 128, height: 32, offsetX: 48, offsetY: 0, left: 'end', right: 'end', top: 'rail', bottom: 'rail', level: 1 };

export type Side = 'left' | 'right' | 'top' | 'bottom';
export const SIDES: readonly Side[] = ['left', 'right', 'top', 'bottom'];
export const BRIDGE_EDGES: readonly BridgeEdge[] = ['end', 'rail', 'drop'];

/** A box in map pixels. */
export interface MapBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
interface At {
  x: number;
  y: number;
}

/** The box of a component whose node stands at `at`: bottom-centred on the anchor, then shifted (like a Collider's). */
export function traversalBox(p: { width: number; height: number; offsetX: number; offsetY: number }, at: At): MapBox {
  const cx = at.x + p.offsetX;
  const bottom = at.y + p.offsetY;
  return { left: cx - p.width / 2, right: cx + p.width / 2, top: bottom - p.height, bottom };
}

/** Whether an anchor stands in the box (an anchor on the top edge stands on the tile above it). */
export const standsIn = (b: MapBox, x: number, y: number): boolean => x > b.left && x < b.right && y > b.top && y <= b.bottom;

/** The side of the box an anchor outside of it is at. */
export function sideOf(b: MapBox, x: number, y: number): Side {
  if (x <= b.left) return 'left';
  if (x >= b.right) return 'right';
  return y <= b.top ? 'top' : 'bottom';
}

/** Where someone who goes over the edge of a box at `side` stands: one tile past it (what a hop and a climb land on). */
export function pastSide(b: MapBox, side: Side, at: At): At {
  if (side === 'left') return { x: b.left - TILE / 2, y: at.y };
  if (side === 'right') return { x: b.right + TILE / 2, y: at.y };
  return { x: at.x, y: side === 'top' ? b.top : b.bottom + TILE };
}

/** The ways a wall can be climbed. */
export const climbWays = (p: Pick<ClimbWallProps, 'way'>): ('up' | 'down')[] => (p.way === 'both' ? ['up', 'down'] : [p.way]);

/** Which way a bridge runs, by its edges: along the axis both of whose sides are Ends ('' = neither, or both). */
export function bridgeRuns(p: Pick<BridgeProps, Side>): 'across' | 'upDown' | '' {
  const across = p.left === 'end' && p.right === 'end';
  const upDown = p.top === 'end' && p.bottom === 'end';
  return across === upDown ? '' : across ? 'across' : 'upDown';
}

/** The four edges of a bridge that runs left to right or up and down: Ends on its way, rails beside it. */
export function edgesOfRuns(runs: 'across' | 'upDown'): Record<Side, BridgeEdge> {
  const [along, beside]: [BridgeEdge, BridgeEdge] = runs === 'across' ? ['end', 'rail'] : ['rail', 'end'];
  return { left: along, right: along, top: beside, bottom: beside };
}

/** A Node with one of them ready made, as Add Child Node offers it. */
export const TRAVERSAL_NODES = [
  { id: 'climb-wall', component: 'ClimbWall', label: 'Climbable Wall', icon: 'mountain', help: 'A wall climbed in one go: put its box over the part to climb; one gets off past the far edge' },
  { id: 'bridge', component: 'Bridge', label: 'Bridge', icon: 'waypoints', help: 'A bridge walked over and under: put its box over the deck and the art of the deck inside the node' },
] as const;
