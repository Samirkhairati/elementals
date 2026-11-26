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
 */
export function ySortDrawOrder(ys: readonly number[], rects: readonly DepthRect[]): number[] {
  const n = ys.length;
  if (rects.length !== n) return Array.from({ length: n }, (_, k) => k);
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
  const order: number[] = [];
  while (free.length > 0) {
    let best = 0;
    for (let f = 1; f < free.length; f++) {
      const a = free[f];
      const b = free[best];
      if (ys[a] < ys[b] || (ys[a] === ys[b] && a < b)) best = f;
    }
    const k = free.splice(best, 1)[0];
    order.push(k);
    for (const j of after[k]) if (--waiting[j] === 0) free.push(j);
  }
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

  /** Place (0..n) in `order` (indices into the pictures) with the fewest wrong pictures for a character at `y`; slot j = after the j-th. */
  private bestPlace(y: number, order: readonly number[]): number {
    let wrong = 0;
    for (const k of order) if (this.ys[k] < y) wrong++;
    let best = wrong;
    let place = 0;
    for (let j = 0; j < order.length; j++) {
      wrong += this.ys[order[j]] < y ? -1 : 1;
      if (wrong < best) {
        best = wrong;
        place = j + 1;
      }
    }
    return place;
  }

  /**
   * Depth of a character (or anything with a Transform depth) standing at `y`; `box` is the screen box of its
   * sprite, so only the pictures it overlaps decide where it stands.
   */
  public entityDepth(depth: number, y: number, box?: DepthRect): number {
    const n = this.ys.length;
    if (n === 0 || depth !== this.band) return sortDepth(depth, y);
    const all = Array.from({ length: n }, (_, k) => k);
    // Where plain y-sorting against every picture would put it: keeps characters in y order when nothing overlaps.
    const natural = this.bestPlace(y, all);
    let slot = natural;
    if (box && this.rects.length === n) {
      const touched = all.filter((k) => overlaps(box, this.rects[k]!));
      if (touched.length > 0) {
        const j = this.bestPlace(y, touched);
        // Any slot between the neighbours it must stay between is equal for the pictures it touches; take the
        // one closest to the natural one.
        const low = j === 0 ? 0 : touched[j - 1] + 1;
        const high = j === touched.length ? n : touched[j];
        slot = Math.min(Math.max(natural, low), high);
      }
    }
    // Inside the gap, characters still sort by y among themselves (strictly between its two pictures).
    const within = 0.005 + 0.99 * Math.min(Math.max(y, 0) / Y_SORT_RANGE, 1);
    return this.band + (slot + within) / (n + 1);
  }
}
