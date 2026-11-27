import type { Facing } from "@shared/engine/index.ts";

/** A tile: column and row. */
export interface GridTile {
  col: number;
  row: number;
}

export const STEP_OF: Readonly<Record<Facing, GridTile>> = {
  up: { col: 0, row: -1 },
  down: { col: 0, row: 1 },
  left: { col: -1, row: 0 },
  right: { col: 1, row: 0 },
};

/** Directions in the order the search tries them (fixed, so paths are the same every time). */
const DIRS: readonly Facing[] = ["up", "down", "left", "right"];

/**
 * The shortest walk (a list of steps) from `start` to a tile `isGoal` accepts, through steps `canStep` allows; [] when
 * `start` is already one, null when none is found within `maxTiles` tiles looked at. Breadth first on the tile grid:
 * what moves (other characters) is the caller's business when it asks `canStep`.
 */
export function findPath(
  start: GridTile,
  isGoal: (tile: GridTile) => boolean,
  canStep: (from: GridTile, to: GridTile) => boolean,
  maxTiles = 800,
): Facing[] | null {
  if (isGoal(start)) return [];
  const key = (t: GridTile) => `${t.col},${t.row}`;
  const came = new Map<string, { from: string; dir: Facing }>();
  const seen = new Set<string>([key(start)]);
  const queue: GridTile[] = [start];
  for (let head = 0; head < queue.length && seen.size <= maxTiles; head++) {
    const at = queue[head];
    for (const dir of DIRS) {
      const to = { col: at.col + STEP_OF[dir].col, row: at.row + STEP_OF[dir].row };
      const k = key(to);
      if (seen.has(k) || !canStep(at, to)) continue;
      seen.add(k);
      came.set(k, { from: key(at), dir });
      if (isGoal(to)) {
        const steps: Facing[] = [];
        for (let c = k; c !== key(start); ) {
          const link = came.get(c)!;
          steps.push(link.dir);
          c = link.from;
        }
        return steps.reverse();
      }
      queue.push(to);
    }
  }
  return null;
}

/** Tiles between two tiles counted in steps along the grid (no diagonals). */
export function gridDistance(a: GridTile, b: GridTile): number {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

/** The way from `a` that points most at `b` (down when they are the same tile). */
export function facingTowards(a: GridTile, b: GridTile): Facing {
  const dc = b.col - a.col;
  const dr = b.row - a.row;
  if (dc === 0 && dr === 0) return "down";
  return Math.abs(dc) > Math.abs(dr) ? (dc > 0 ? "right" : "left") : dr > 0 ? "down" : "up";
}
