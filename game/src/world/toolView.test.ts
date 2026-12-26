import { describe, expect, it } from "vitest";
import { gridRects } from "./toolView";

describe("gridRects", () => {
  const view = { zoom: 1.6, x: 12.3, y: -40.7 };

  it("draws every line of the map's grid on one whole screen pixel", () => {
    const rects = gridRects({ width: 96, height: 64 }, 32, view, false);
    expect(rects).toHaveLength(4 + 3);
    for (const r of rects.slice(0, 4)) {
      const left = r.x * view.zoom + view.x;
      expect(left).toBeCloseTo(Math.round(left), 6);
      expect(r.w * view.zoom).toBeCloseTo(1, 6);
    }
    for (const r of rects.slice(4)) expect(r.y * view.zoom + view.y).toBeCloseTo(Math.round(r.y * view.zoom + view.y), 6);
  });

  it("puts the dark line right before the light one", () => {
    const [dark] = gridRects({ width: 32, height: 32 }, 32, view, true);
    const [light] = gridRects({ width: 32, height: 32 }, 32, view, false);
    expect((light.x - dark.x) * view.zoom).toBeCloseTo(1, 6);
  });
});
