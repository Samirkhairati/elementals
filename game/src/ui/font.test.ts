import { describe, expect, it } from "vitest";
import { FONT_PIXELS, fontCharacters, sharpSize } from "./font";

describe("the UI font", () => {
  it("is drawn at whole multiples of its design size, never below it", () => {
    expect([8, 16, 31, 32, 50, 64].map(sharpSize)).toEqual([16, 16, 16, 32, 48, 64]);
    expect(sharpSize(100) % FONT_PIXELS).toBe(0);
  });

  it("has each character once, accents and typographic signs included", () => {
    const chars = fontCharacters();
    expect(new Set(chars).size).toBe(chars.length);
    expect(chars.every((c) => c.length === 1)).toBe(true);
    for (const c of " Az~éßŁœ…“”€") expect(chars).toContain(c);
  });
});
