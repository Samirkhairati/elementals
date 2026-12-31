// Draw depths shared by the sprites of entities and the y-sorted pictures of image layers.

/**
 * Draw order of a sprite: the Transform `depth` picks the layer (characters 20, objects 10, ...), and inside a
 * layer whatever stands further down the screen draws on top, so a character walking behind another one is hidden
 * by it and the one in front covers the other's feet. The y part stays below 1, so it never crosses a layer.
 */
const Y_SORT_RANGE = 100000;
export function sortDepth(depth: number, y: number): number {
  return depth + Math.min(Math.max(y, 0) / Y_SORT_RANGE, 0.999);
}

/**
 * Depth of a map layer (tile or image) from its `z` and its place in the exported file, which lists the layers top first
 * (`topIndex` 0 = the top one). Layers of the same `z` draw like the editor's list: each one lower in the list sits a
 * hair below the one above it. The nudge stays under 0.001, so a layer never drops into the band of the sprites one
 * depth below (those reach `z - 0.001`), and a sprite at the layer's own depth still draws over it.
 */
const LAYER_STEP = 1e-6;
const MAX_LAYER_STEPS = 999;
export function layerDepth(z: number, topIndex: number): number {
  return z - Math.min(Math.max(topIndex, 0), MAX_LAYER_STEPS) * LAYER_STEP;
}

/** A box in map pixels (left < right, top < bottom). */
export interface DepthRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const overlaps = (a: DepthRect, b: DepthRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * The order the y-sorted pictures draw in, as indices into `ys` (their anchor ys, given in the layers' draw order). Two
 * pictures that overlap on screen keep their draw order (that is how the author stacked them, and the editor shows it);
 * the order of two that do not overlap cannot be seen, so they go by anchor y (higher up first). Without that, a
 * building drawn early but standing low (anchor 618) and one drawn later standing higher (anchor 370) can never both be
 * right for a character between them: it would be behind one of them however it stands. Kahn's topological sort with
 * the overlapping pairs as edges, always taking the free picture that stands highest (ties: the earlier one).
 *
 * The items from `looseFrom` on (the strips of vegetation, vegetation/) are stacked by nobody: they only go by their y.
 */
export function ySortDrawOrder(ys: readonly number[], rects: readonly DepthRect[], looseFrom = ys.length): number[] {
  const n = looseFrom;
  if (rects.length !== ys.length) return ys.map((_, k) => k);
  const after: number[][] = Array.from({ length: n }, () => []);
  const waiting = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (overlaps(rects[i], rects[j])) {
        after[i].push(j);
        waiting[j]++;
      }
    }
  }
  const free: number[] = [];
  for (let k = 0; k < n; k++) if (waiting[k] === 0) free.push(k);
  const loose = ys.map((_, k) => k).slice(n).sort((a, b) => ys[a] - ys[b] || a - b);
  let nextLoose = 0;
  const order: number[] = [];
  while (free.length > 0) {
    let best = 0;
    for (let f = 1; f < free.length; f++) {
      const a = free[f];
      const b = free[best];
      if (ys[a] < ys[b] || (ys[a] === ys[b] && a < b)) best = f;
    }
    while (nextLoose < loose.length && ys[loose[nextLoose]] < ys[free[best]]) order.push(loose[nextLoose++]);
    const k = free.splice(best, 1)[0];
    order.push(k);
    for (const j of after[k]) if (--waiting[j] === 0) free.push(j);
  }
  for (; nextLoose < loose.length; nextLoose++) order.push(loose[nextLoose]);
  return order;
}

/**
 * Where characters stand among the y-sorted pictures of a map. The pictures keep the draw order they are given (see
 * `ySortDrawOrder`); inside the characters' depth band each one gets a fixed depth in that order. A character is
 * behind a picture whose anchor is at or below its feet and in front of the rest, but only for the pictures it
 * actually overlaps on screen: a picture it does not touch cannot hide it or be hidden by it, so it does not count.
 * That is what lets a character be in front of one building and behind another that was drawn before it.
 * When the pictures it does overlap still disagree (their order and their y), one depth cannot satisfy them all, so
 * it takes the place in the order where the fewest of them are wrong (ties: the earliest place).
 */
export class YSortField {
  private band = 0;
  /** Anchor y of each picture in draw order. */
  private ys: number[] = [];
  /** Screen box of each picture, same order (none: every picture counts for every character). */
  private rects: (DepthRect | undefined)[] = [];

  /** The pictures' anchor ys (and boxes) in their draw order, and the depth band the characters stand in. */
  public set(band: number, ys: readonly number[], rects?: readonly DepthRect[]): void {
    this.band = band;
    this.ys = [...ys];
    this.rects = rects ? [...rects] : [];
  }

  public clear(): void {
    this.ys = [];
    this.rects = [];
  }

  public get count(): number {
    return this.ys.length;
  }

  /** Fixed depth of the picture at `index` in the draw order. */
  public pictureDepth(index: number): number {
    return this.band + (index + 1) / (this.ys.length + 1);
  }

  /**
   * The place (0..n, j = after the j-th picture) with the fewest wrong pictures for a character at `y`, counting only the ones
   * `box` overlaps when it is given; `low` / `high` are the places between which that stays the same, null when none counts.
   * (Called for every character every frame, with a map full of vegetation over thousands of strips: no lists are made.)
   */
  private bestPlace(y: number, box?: DepthRect): { place: number; low: number; high: number } | null {
    const { ys, rects } = this;
    const n = ys.length;
    const counts = (k: number) => box === undefined || overlaps(box, rects[k]!);
    let wrong = 0;
    let any = false;
    for (let k = 0; k < n; k++) {
      if (!counts(k)) continue;
      any = true;
      if (ys[k] < y) wrong++;
    }
    if (!any) return null;
    let best = wrong;
    let place = 0;
    let low = 0;
    let high = n;
    // The place is known, the next picture that counts ends it.
    let open = true;
    for (let k = 0; k < n; k++) {
      if (!counts(k)) continue;
      if (open) {
        high = k;
        open = false;
      }
      wrong += ys[k] < y ? -1 : 1;
      if (wrong < best) {
        best = wrong;
        place = low = k + 1;
        high = n;
        open = true;
      }
    }
    return { place, low, high };
  }

  /**
   * Depth of a character (or anything with a Transform depth) standing at `y`; `box` is the screen box of its
   * sprite, so only the pictures it overlaps decide where it stands.
   */
  public entityDepth(depth: number, y: number, box?: DepthRect): number {
    const n = this.ys.length;
    if (n === 0 || depth !== this.band) return sortDepth(depth, y);
    // Where plain y-sorting against every picture would put it: keeps characters in y order when nothing overlaps.
    const natural = this.bestPlace(y)?.place ?? 0;
    // Any place between the pictures it must stay between is equal for the ones it touches: the one closest to the natural one.
    const touched = box && this.rects.length === n ? this.bestPlace(y, box) : null;
    const slot = touched ? Math.min(Math.max(natural, touched.low), touched.high) : natural;
    // Inside the gap, characters still sort by y among themselves (strictly between its two pictures).
    const within = 0.005 + 0.99 * Math.min(Math.max(y, 0) / Y_SORT_RANGE, 1);
    return this.band + (slot + within) / (n + 1);
  }
}
