// `game.random` (shared/script/types.ts `RandomApi`): one seedable sequence for the scripts of a game, so a run can be
// repeated (a test, a replay, a puzzle of the day). Mulberry32: small, fast and good enough for games.

import type { RandomApi } from "@shared/script/index.ts";

/** A generator of numbers in [0, 1) from a 32-bit seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRandom(seed: number = Math.floor(Math.random() * 4294967296)): RandomApi {
  let next = mulberry32(seed);
  const api: RandomApi = {
    next: () => next(),
    int: (min, max) => {
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      return hi < lo ? lo : lo + Math.floor(next() * (hi - lo + 1));
    },
    pick: (items) => (items.length === 0 ? undefined : items[Math.floor(next() * items.length)]),
    chance: (p) => next() < p,
    seed: (s) => {
      next = mulberry32(Math.trunc(Number(s)) || 0);
    },
  };
  return api;
}
