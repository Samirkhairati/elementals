import { describe, expect, it } from "vitest";
import { shapeBlocksMove, type CollisionShape } from "@shared/collisionShapes.ts";
import { ShapeIndex } from "./shapeIndex";

/** Numbers between 0 and 1, the same on every run. */
function numbers(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

describe("ShapeIndex", () => {
  const next = numbers(7);
  const at = (size: number) => next() * size - 200; // off the map's top left as well
  const shapes: CollisionShape[] = Array.from({ length: 120 }, (_, i) => {
    const [x, y] = [at(1400), at(1400)];
    const size = i % 10 === 0 ? 400 : 50; // some over several cells
    return { id: `s${i}`, points: [{ x, y }, { x: x + next() * size, y: y + next() * 20 }, { x: x + next() * 20, y: y + next() * size }], closed: i % 3 !== 0 };
  });
  const index = new ShapeIndex(shapes);

  it("finds what a look at every shape finds", () => {
    let blocked = 0;
    for (let i = 0; i < 8000; i++) {
      const [fx, fy] = [at(1400), at(1400)];
      const [tx, ty] = [fx + next() * 12 - 6, fy + next() * 12 - 6];
      const test = (s: CollisionShape) => shapeBlocksMove(s, fx, fy, tx, ty, 8, 4);
      const all = shapes.some(test);
      expect(index.some(Math.min(fx, tx) - 8, Math.min(fy, ty) - 4, Math.max(fx, tx) + 8, Math.max(fy, ty), test)).toBe(all);
      if (all) blocked++;
    }
    expect(blocked).toBeGreaterThan(100);
  });

  it("asks only the shapes near", () => {
    let asked = 0;
    for (let i = 0; i < 100; i++) {
      const [x, y] = [at(1400), at(1400)];
      index.some(x - 8, y - 4, x + 8, y, () => {
        asked++;
        return false;
      });
    }
    expect(asked / 100).toBeLessThan(shapes.length / 10);
  });

  it("takes an empty shape and no shapes", () => {
    expect(new ShapeIndex([{ id: "none", points: [], closed: true }]).some(0, 0, 10, 10, () => true)).toBe(false);
  });
});
