import { describe, it, expect } from 'vitest';
import { facingTowards, findPath, gridDistance, type GridTile } from './gridPath';

const open = (blocked: string[] = []) => (_from: GridTile, to: GridTile) => !blocked.includes(`${to.col},${to.row}`) && to.col >= 0 && to.row >= 0 && to.col < 10 && to.row < 10;
const at = (col: number, row: number) => (t: GridTile) => t.col === col && t.row === row;

describe('findPath', () => {
  it('walks straight when nothing is in the way, [] when already there', () => {
    expect(findPath({ col: 1, row: 1 }, at(4, 1), open())).toEqual(['right', 'right', 'right']);
    expect(findPath({ col: 1, row: 1 }, at(1, 1), open())).toEqual([]);
  });

  it('goes around a wall by the shortest way', () => {
    // a wall at column 2, rows 0-2: from (1,1) to (3,1) it goes down round row 3
    const steps = findPath({ col: 1, row: 1 }, at(3, 1), open(['2,0', '2,1', '2,2']))!;
    expect(steps).toHaveLength(6);
    let t = { col: 1, row: 1 };
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
    for (const s of steps) t = { col: t.col + d[s][0], row: t.row + d[s][1] };
    expect(t).toEqual({ col: 3, row: 1 });
  });

  it('null when the goal cannot be reached or the search runs out', () => {
    expect(findPath({ col: 1, row: 1 }, at(5, 5), open(['0,1', '2,1', '1,0', '1,2']))).toBeNull();
    expect(findPath({ col: 0, row: 0 }, at(9, 9), open(), 10)).toBeNull();
  });
});

describe('gridDistance / facingTowards', () => {
  it('counts grid steps and points the most direct way', () => {
    expect(gridDistance({ col: 1, row: 1 }, { col: 4, row: 3 })).toBe(5);
    expect(facingTowards({ col: 1, row: 1 }, { col: 4, row: 2 })).toBe('right');
    expect(facingTowards({ col: 1, row: 1 }, { col: 1, row: 0 })).toBe('up');
    expect(facingTowards({ col: 1, row: 1 }, { col: 1, row: 1 })).toBe('down');
  });
});
