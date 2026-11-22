// The game settings' frame rate limit on Phaser's loop.
//
// Phaser picks its step function (limited or not) once, when the loop starts, from `fps.limit` in the game config.
// The settings load later (Preloader), and restarting the loop from inside a frame leaves two animation-frame chains
// running (the game then steps twice per frame), so the game is always created with the limited step
// (`frameLoopConfig`) and only its rate changes afterwards. A rate of 0 draws on every refresh, exactly like the
// unlimited step.
//
// Phaser draws when the time gathered since the last drawn frame reaches the rate, then starts again from 0, so
// frames land on whole screen refreshes and stay evenly spaced. The rate is 80% of the frame time so the limit picks
// the refresh count closest to it (60 on a 165 Hz screen = every 3rd refresh, 55 fps; on 144 Hz every 2nd, 72 fps)
// and a 60 Hz screen, whose timestamps jitter around 16.67 ms, never drops to every other refresh.

import { defaultGameSettings } from "@shared/gameSettings.ts";

/** The parts of Phaser's TimeStep this touches. */
export interface LimitableLoop {
  fpsLimit: number;
  hasFpsLimit: boolean;
  _limitRate: number;
}

export const LIMIT_SLACK = 0.8;

/** Phaser's limit rate (ms between drawn frames, 0 = every refresh) for a frame rate limit (0 or less = none). */
export const limitRate = (maxFps: number): number => (Number.isFinite(maxFps) && maxFps > 0 ? (LIMIT_SLACK * 1000) / maxFps : 0);

/** The game config's `fps`: the limited step from the start, at the default limit until the settings load. */
export function frameLoopConfig(): { limit: number } {
  const fallback = defaultGameSettings().display.maxFps;
  // any positive limit binds the limited step; applyFrameRateLimit sets the real rate later
  return { limit: fallback > 0 ? fallback / LIMIT_SLACK : 1000 };
}

/** Sets the loop's rate. Only takes effect on a loop created with `frameLoopConfig` (see above). */
export function applyFrameRateLimit(loop: LimitableLoop, maxFps: number): void {
  const rate = limitRate(maxFps);
  loop._limitRate = rate;
  loop.fpsLimit = rate > 0 ? 1000 / rate : 0;
  if (!loop.hasFpsLimit && rate > 0) console.warn("[frameRate] the game loop was created without fps.limit; the frame rate limit is ignored");
}
