import { describe, expect, it, vi } from "vitest";
vi.mock("phaser", () => ({ Tilemaps: { TilemapLayer: class {} } }));
import { grown, inset } from "./tileSeams";

describe("grown", () => {
  it("makes neighbours overlap, by less than a tenth of a pixel", () => {
    const left = grown([0, 0, 0, 50, 50, 50, 50, 0]);
    const right = grown([50, 0, 50, 50, 100, 50, 100, 0]);
    expect(left[4]).toBeGreaterThan(right[0]);
    expect(left[4] - right[0]).toBeLessThan(0.1);
  });

  it("grows a flipped quad outwards too", () => {
    const flipped = grown([50, 0, 50, 50, 0, 50, 0, 0]);
    expect(flipped[0]).toBeGreaterThan(50);
    expect(flipped[4]).toBeLessThan(0);
  });
});

describe("inset", () => {
  it("keeps the reading inside the tile, also when it is mirrored", () => {
    const [a, b] = inset(32 / 256, 64 / 256, 256);
    expect(a).toBeGreaterThan(32 / 256);
    expect(b).toBeLessThan(64 / 256);
    const [c, d] = inset(64 / 256, 32 / 256, 256);
    expect(c).toBeLessThan(64 / 256);
    expect(d).toBeGreaterThan(32 / 256);
  });

  it("leaves a quad of one texel alone when there is nothing to pull in", () => {
    expect(inset(0.5, 0.5, 256)).toEqual([0.5, 0.5]);
  });
});
