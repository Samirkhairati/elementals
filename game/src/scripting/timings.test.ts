// Per-script timing (docs/scripting-v2-plan.md D2): a script's own time per frame, the average and peak, the HUD's lines.
import { afterEach, describe, expect, it } from "vitest";
import { defineScript } from "@shared/script/index.ts";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";
import { ScriptTimings, scriptTimingLines } from "./timings";

/** A clock the test moves: `work(ms)` advances it inside a measured call. */
function clocked() {
  const timings = new ScriptTimings();
  let t = 0;
  timings.now = () => t;
  return { timings, work: (ms: number) => void (t += ms) };
}

describe("ScriptTimings", () => {
  it("counts a script's own time: a call into another script counts for that one", () => {
    const { timings, work } = clocked();
    timings.measure("a", () => {
      work(2);
      timings.measure("b", () => work(5));
      work(1);
    });
    timings.endFrame(new Map([["a", 1], ["b", 3]]));
    expect(timings.list()).toEqual([
      { script: "b", ms: 5, peak: 5, instances: 3 },
      { script: "a", ms: 3, peak: 3, instances: 1 },
    ]);
    expect(timings.total()).toBe(8);
  });

  it("averages over frames, keeps a fading peak, and drops a script that stopped", () => {
    const { timings, work } = clocked();
    timings.measure("a", () => work(4));
    timings.endFrame(new Map([["a", 1]]));
    // a frame where it takes nothing: the average moves a little towards 0, the peak fades slowly
    timings.endFrame(new Map([["a", 1]]));
    const [a] = timings.list();
    expect(a.ms).toBeCloseTo(4 * 0.95);
    expect(a.peak).toBeCloseTo(4 * 0.98);
    // a spike lifts the peak at once
    timings.measure("a", () => work(20));
    timings.endFrame(new Map([["a", 1]]));
    expect(timings.list()[0].peak).toBe(20);
    // gone (no instance) and idle long enough: dropped
    for (let i = 0; i < 1000; i++) timings.endFrame();
    expect(timings.list()).toEqual([]);
  });

  it("a call that throws is still counted", () => {
    const { timings, work } = clocked();
    expect(() =>
      timings.measure("a", () => {
        work(3);
        throw new Error("x");
      }),
    ).toThrow("x");
    timings.endFrame();
    expect(timings.list()[0].ms).toBe(3);
  });

  it("the HUD lines: the total and the costliest, with instances and peaks", () => {
    expect(scriptTimingLines([], 3)).toEqual([]);
    const lines = scriptTimingLines(
      [
        { script: "demo/npc", ms: 1.234, peak: 12.5, instances: 12 },
        { script: "autoload/clock", ms: 0.01, peak: 0.02, instances: 1 },
        { script: "demo/door", ms: 0, peak: 0, instances: 2 },
      ],
      2,
    );
    expect(lines).toEqual(["Scripts: 1.24 ms/frame", "  demo/npc x12: 1.23 ms (peak 12.5)", "  autoload/clock: 0.01 ms (peak 0.02)"]);
  });
});

describe("the host counts every call into script code", () => {
  let rig: ScriptRig;
  afterEach(() => rig?.dispose());

  it("process and ready are counted per script, with its instances", async () => {
    const timings = new ScriptTimings();
    let t = 0;
    timings.now = () => t;
    const busy = defineScript({
      process() {
        t += 2;
      },
    });
    const quiet = defineScript({
      ready() {
        t += 1;
      },
    });
    rig = makeScriptRig({ scripts: { "t/busy": busy, "t/quiet": quiet }, timings });
    rig.add({ id: "a", sprite: false, collider: false, script: { script: "t/busy" } });
    rig.add({ id: "b", sprite: false, collider: false, script: { script: "t/busy" } });
    rig.add({ id: "c", sprite: false, collider: false, script: { script: "t/quiet" } });
    await rig.frames(3);
    const byId = Object.fromEntries(timings.list().map((x) => [x.script, x]));
    // two instances of busy take 2 ms each per frame (4 ms); quiet ran once (ready), its peak fading since
    expect(byId["t/busy"].instances).toBe(2);
    expect(byId["t/busy"].peak).toBe(4);
    expect(byId["t/quiet"].instances).toBe(1);
    expect(byId["t/quiet"].peak).toBeGreaterThan(0.9);
  });
});
