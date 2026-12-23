import { describe, expect, it } from "vitest";
import { screenTextLayout, toastTops } from "./screenText";

describe("screen texts (game.ui)", () => {
  it("fractions of the screen to pixels, top-left white 16 px by default, kept in range", () => {
    expect(screenTextLayout(undefined, 1000, 500)).toEqual({ x: 20, y: 10, originX: 0, size: 16, color: "#ffffff" });
    expect(screenTextLayout({ x: 0.5, y: 2, align: "center", size: 500, color: "#f00" }, 1000, 500)).toEqual({ x: 500, y: 500, originX: 0.5, size: 96, color: "#f00" });
    expect(screenTextLayout({ align: "right", x: -1 }, 1000, 500).originX).toBe(1);
  });

  it("toasts stack down from near the top, each below the whole of the one before", () => {
    expect(toastTops([40, 80, 40], 500, 8)).toEqual([15, 63, 151]);
  });
});
