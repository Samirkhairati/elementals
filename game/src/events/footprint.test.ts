import { describe, expect, it } from 'vitest';
import { coversTile, footprint, tileOfAnchor } from './footprint';

describe('footprint', () => {
  it('a tile-based entity without a collider covers the tile of its anchor', () => {
    expect(footprint({ x: 48, y: 64 }, undefined)).toEqual({ minCol: 1, maxCol: 1, minRow: 1, maxRow: 1 });
  });

  it('a box smaller than a quarter tile covers the tile of its middle', () => {
    // a 10x10 box standing on (100, 70): spans x 95..105 (mostly tile 3), y 60..70 (mostly tile 2)
    const range = footprint({ x: 100, y: 70 }, { width: 10, height: 10, offsetX: 0, offsetY: 0 });
    expect(range).toEqual({ minCol: 3, maxCol: 3, minRow: 2, maxRow: 2 });
    expect(coversTile(range, { col: 3, row: 2 })).toBe(true);
    expect(coversTile(range, { col: 2, row: 2 })).toBe(false);
    // Its middle exactly on a tile line: one tile, never none.
    expect(footprint({ x: 96, y: 64 }, { width: 4, height: 4, offsetX: 0, offsetY: 0 })).toEqual({ minCol: 3, maxCol: 3, minRow: 1, maxRow: 1 });
  });

  it('a sliver of a neighbouring tile does not count (an off-grid door does not trigger from beside it)', () => {
    // The Centre Door: anchor (1454, 632), a 34x36 box spans x 1437..1471 (3 px into column 44), y 596..632.
    const door = footprint({ x: 1454, y: 632 }, { width: 34, height: 36, offsetX: 0, offsetY: 0 });
    expect(door).toEqual({ minCol: 45, maxCol: 45, minRow: 18, maxRow: 19 });
    expect(coversTile(door, { col: 44, row: 19 })).toBe(false);
    // A walker more than a quarter tile into the next tile covers both (mid-step).
    expect(footprint({ x: 48 + 9, y: 64 }, { width: 32, height: 32, offsetX: 0, offsetY: 0 })).toMatchObject({ minCol: 1, maxCol: 2 });
    expect(footprint({ x: 48 + 8, y: 64 }, { width: 32, height: 32, offsetX: 0, offsetY: 0 })).toMatchObject({ minCol: 1, maxCol: 1 });
  });

  it('a box that ends exactly on a tile line does not leak into the next tile', () => {
    // 64x32 on tile anchor (64, 64) with offsetX 0 spans x 32..96: tiles 1 and 2 only
    const range = footprint({ x: 64, y: 64 }, { width: 64, height: 32, offsetX: 0, offsetY: 0 });
    expect(range).toEqual({ minCol: 1, maxCol: 2, minRow: 1, maxRow: 1 });
  });

  it('a large free box covers a block of tiles', () => {
    const range = footprint({ x: 200, y: 200 }, { width: 100, height: 50, offsetX: 10, offsetY: -5 });
    // x 160..260 and y 145..195: column 8 (4 px) and row 6 (3 px) are slivers.
    expect(range).toEqual({ minCol: 5, maxCol: 7, minRow: 4, maxRow: 5 });
  });

  it('tileOfAnchor puts the anchor on the bottom edge of its tile', () => {
    expect(tileOfAnchor(48, 64)).toEqual({ col: 1, row: 1 });
  });
});
