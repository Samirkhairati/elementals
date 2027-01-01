import { describe, expect, it } from "vitest";
import { bitAt, burstBits, circleRadius, shakeOffset, wipeRects } from "./wipes";

/** Which pixels of a small screen the rects cover. */
function covered(rects: ReturnType<typeof wipeRects>, w: number, h: number): number {
  const on = new Set<number>();
  for (const r of rects) for (let y = Math.max(0, r.y); y < Math.min(h, r.y + r.h); y++) for (let x = Math.max(0, r.x); x < Math.min(w, r.x + r.w); x++) on.add(y * w + x);
  return on.size;
}

describe("wipes", () => {
  it.each(["bars", "blinds", "tiles"] as const)("%s: nothing at first, more and more, then everything, at any size", (kind) => {
    for (const [w, h] of [[640, 360], [187, 351], [33, 20]]) {
      const shares = [0, 0.25, 0.5, 0.75, 1].map((t) => covered(wipeRects(kind, t, w, h), w, h));
      expect(shares[0]).toBe(0);
      expect(shares[4]).toBe(w * h);
      expect([...shares].sort((a, b) => a - b)).toEqual(shares);
    }
  });

  it("the circle begins beyond the corners and closes", () => {
    expect(circleRadius(0, 30, 40)).toBeGreaterThan(25);
    expect(circleRadius(1, 30, 40)).toBe(0);
  });
});

describe("bursts and shakes", () => {
  it("bits start at the place, fly off, fall and go", () => {
    const [bit, ...rest] = burstBits({ x: 0.5, y: 0.5, count: 10, colors: ["#f00"], ms: 1000 }, 200, 100, () => 0);
    expect(rest).toHaveLength(9);
    expect(bit).toMatchObject({ x: 100, y: 50, color: "#f00", life: 600 });
    expect(bitAt(bit, 100)!.x).toBeGreaterThan(100);
    expect(bitAt(bit, 100, 1000)!.y).toBeCloseTo(55);
    expect(bitAt(bit, 600)).toBeNull();
  });
  it("odd numbers are kept in bounds", () => expect(burstBits({ count: 1e9, x: -3 }, 10, 10, () => 0)).toHaveLength(300));
  it("a shake dies down", () => {
    expect(shakeOffset(5, 0, () => 1)).toEqual({ x: 5, y: 5 });
    expect(shakeOffset(5, 1, () => 1)).toEqual({ x: 0, y: 0 });
  });
});
