import { describe, expect, it } from "vitest";
import { outsideLook } from "./outsideLook";

describe("what the map's Look leaves alone", () => {
  it("is remembered until it is destroyed", () => {
    const listeners: Array<() => void> = [];
    const drawn = { once: (event: string, listener: () => void) => event === "destroy" && listeners.push(listener) };
    expect(outsideLook.any).toBe(false);
    outsideLook.add(drawn);
    expect([outsideLook.any, outsideLook.has(drawn), outsideLook.has({})]).toEqual([true, true, false]);
    listeners.forEach((l) => l());
    expect([outsideLook.any, outsideLook.has(drawn)]).toEqual([false, false]);
  });
});
