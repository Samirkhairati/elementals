import { describe, expect, it } from "vitest";
import { parseBootParams } from "./bootParams";

describe("parseBootParams fps", () => {
  it("reads a frame rate limit", () => {
    expect(parseBootParams("?fps=30").maxFps).toBe(30);
    expect(parseBootParams("?fps=0").maxFps).toBe(0);
  });

  it("ignores a missing or bad value", () => {
    expect(parseBootParams("").maxFps).toBeUndefined();
    expect(parseBootParams("?fps=").maxFps).toBeUndefined();
    expect(parseBootParams("?fps=fast").maxFps).toBeUndefined();
    expect(parseBootParams("?fps=-5").maxFps).toBeUndefined();
  });
});
