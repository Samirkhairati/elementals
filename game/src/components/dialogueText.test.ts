import { describe, expect, it } from "vitest";
import { breakLongWords, dialogueBoxMetrics } from "./dialogueText";

/** Every character 10 px wide. */
const measure = (s: string) => s.length * 10;

describe("breakLongWords", () => {
  it("leaves text whose words fit alone", () => {
    const text = "A short line.\nAnd another one.";
    expect(breakLongWords(text, 100, measure)).toBe(text);
  });

  it("cuts a word wider than the box after the last separator that fits", () => {
    // 10 characters fit; "project/scenes/demo/flower-garden.json" is 38
    const out = breakLongWords("It is project/scenes/demo/flower-garden.json now", 100, measure);
    expect(out).toBe("It is project/ scenes/ demo/ flower- garden. json now");
    for (const word of out.split(" ")) expect(measure(word)).toBeLessThanOrEqual(100);
  });

  it("cuts where the width runs out when there is no separator", () => {
    expect(breakLongWords("aaaaaaaaaaaaaaaaaaaaaaaaa", 100, measure)).toBe("aaaaaaaaaa aaaaaaaaaa aaaaa");
  });

  it("does nothing without a width", () => {
    expect(breakLongWords("aaaaaaaaaaaaaaaaaaaaaaaaa", 0, measure)).toBe("aaaaaaaaaaaaaaaaaaaaaaaaa");
  });
});

describe("dialogueBoxMetrics", () => {
  it("keeps three lines and stays inside the lower half at any window size", () => {
    for (const [w, h] of [[1920, 1080], [1280, 720], [1024, 768], [800, 450], [375, 812]]) {
      const m = dialogueBoxMetrics(w, h);
      expect(m.maxLines).toBe(3);
      expect(m.h).toBeGreaterThanOrEqual(m.line * 3);
      expect(m.y).toBeGreaterThan(h / 2);
      expect(m.x).toBeGreaterThanOrEqual(0);
      expect(m.x + m.w).toBeLessThanOrEqual(w);
    }
  });

  it("the text grows with the window", () => {
    expect(dialogueBoxMetrics(1920, 1080).line).toBeGreaterThan(dialogueBoxMetrics(1024, 576).line);
  });
});
