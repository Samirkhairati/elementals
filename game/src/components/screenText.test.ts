import { describe, expect, it } from "vitest";
import { screenTextStyle } from "./screenText";

describe("screen texts (game.ui)", () => {
  it("fractions of the screen, top-left white 16 px by default, kept in range", () => {
    expect(screenTextStyle(undefined)).toEqual({ left: "2%", top: "2%", transform: "none", textAlign: "left", fontSize: "16px", color: "#ffffff" });
    expect(screenTextStyle({ x: 0.5, y: 2, align: "center", size: 500, color: "#f00" })).toMatchObject({ left: "50%", top: "100%", transform: "translateX(-50%)", fontSize: "96px", color: "#f00" });
    expect(screenTextStyle({ align: "right", x: -1 })).toMatchObject({ left: "0%", transform: "translateX(-100%)" });
  });
});
