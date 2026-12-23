import { describe, expect, it } from "vitest";
import { debugRows, type DebugInfo } from "./debugRows";

const info = (more: Partial<DebugInfo> = {}): DebugInfo => ({
  show: { enabled: true, showKeys: false, showCoords: false, showGrid: false, showEvents: false, showFPS: false, showScriptTimes: false },
  fps: 59.7,
  position: { worldX: 208.4, worldY: 192, gridX: 6, gridY: 5 },
  keys: [],
  timings: [],
  errors: [],
  logs: [],
  ...more,
});

describe("debugRows", () => {
  it("is empty with everything off and no problems", () => {
    expect(debugRows(info())).toEqual([]);
  });

  it("lists the parts that are on", () => {
    const show = { ...info().show, showFPS: true, showCoords: true, showKeys: true };
    expect(debugRows(info({ show }))).toEqual([
      { label: "Frame rate", value: "60 fps" },
      { label: "Tile", value: "6, 5" },
      { label: "Pixel", value: "208, 192" },
      { label: "Keys", value: "none" },
    ]);
  });

  it("the scripts' total and the three costliest", () => {
    const show = { ...info().show, showScriptTimes: true };
    const timing = (script: string, ms: number, instances = 1) => ({ script, ms, peak: ms * 2, instances });
    const rows = debugRows(info({ show, timings: [timing("npc", 1.5, 12), timing("clock", 0.25), timing("door", 0.1), timing("sign", 0.1)] }));
    expect(rows.map((r) => [r.label, r.value])).toEqual([["Scripts, ms per frame", "1.95"], ["npc x12", "1.50 (peak 3.00)"], ["clock", "0.25 (peak 0.50)"], ["door", "0.10 (peak 0.20)"]]);
  });

  it("always shows script errors with their place, and the last logs", () => {
    const rows = debugRows(info({
      errors: [{ script: "demo/npc", where: "process", message: "x is undefined", count: 3, at: { file: "demo/npc", line: 14, col: 2 } }],
      logs: ["a", "b", "c", "d", "e"].map((text) => ({ source: "s", text, time: 0 })),
    }));
    expect(rows).toContainEqual({ label: "demo/npc: process: x is undefined", value: "x3", tone: "error" });
    expect(rows).toContainEqual({ label: "at demo/npc.ts:14:2" });
    expect(rows.filter((r) => r.label.startsWith("s: ")).map((r) => r.label)).toEqual(["s: b", "s: c", "s: d", "s: e"]);
  });
});
