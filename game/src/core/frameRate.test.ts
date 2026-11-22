import { describe, expect, it } from "vitest";
import { applyFrameRateLimit, frameLoopConfig, type LimitableLoop } from "./frameRate";

function fakeLoop(): LimitableLoop {
  // created with frameLoopConfig: the limited step is bound
  const limit = frameLoopConfig().limit;
  return { fpsLimit: limit, hasFpsLimit: true, _limitRate: 1000 / limit };
}

/** Frames Phaser's stepLimitFPS draws in one second of refreshes at `hz` with the loop's rate. */
function drawnPerSecond(loop: LimitableLoop, hz: number): number {
  let delta = 0;
  let drawn = 0;
  for (let i = 0; i < hz; i++) {
    // timestamps jitter a little around the refresh period
    delta += 1000 / hz + (i % 2 ? 0.01 : -0.01);
    if (delta >= loop._limitRate) {
      drawn++;
      delta = 0;
    }
  }
  return drawn;
}

describe("applyFrameRateLimit", () => {
  it("draws on the refresh count closest to the limit", () => {
    const loop = fakeLoop();
    applyFrameRateLimit(loop, 60);
    expect(drawnPerSecond(loop, 60)).toBe(60);
    expect(drawnPerSecond(loop, 120)).toBe(60);
    expect(drawnPerSecond(loop, 144)).toBe(72);
    expect(drawnPerSecond(loop, 165)).toBe(55);
  });

  it("0 turns the limit off", () => {
    const loop = fakeLoop();
    applyFrameRateLimit(loop, 60);
    applyFrameRateLimit(loop, 0);
    expect(loop._limitRate).toBe(0);
    expect(drawnPerSecond(loop, 165)).toBe(165);
  });

  it("starts at the default limit before the settings load", () => {
    expect(drawnPerSecond(fakeLoop(), 165)).toBe(55);
  });
});
