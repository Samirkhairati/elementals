// Footsteps (docs/audio.md "Footsteps"): a step for every stretch of ground covered, with a sound of the ground under it
// (Database › Audio › Footsteps), another one than the last. Goes by the way walked, so it fits every speed and both ways to move.

import { footstepSounds, type FootstepDef } from "@shared/audio.ts";

/** Pixels per step. */
const STRIDE = 32;
/** The first step after standing comes sooner. */
const FIRST = STRIDE * 0.6;
/** Further than this in one frame is no walk: a warp, a map crossed into. */
const JUMP = 48;

export interface Walker {
  key: string;
  /** The feet, in map pixels. */
  x: number;
  y: number;
}

export class Footsteps {
  private readonly steps: FootstepDef;
  private readonly random: () => number;
  private readonly known = new Map<string, { x: number; y: number; left: number; still: number; last: string }>();

  constructor(steps: FootstepDef, random: () => number = Math.random) {
    this.steps = steps;
    this.random = random;
  }

  /** The steps taken since the last frame. */
  update(walkers: readonly Walker[], groundAt: (x: number, y: number) => string, delta: number): { walker: Walker; sound: string }[] {
    const out: { walker: Walker; sound: string }[] = [];
    const present = new Set<string>();
    for (const w of walkers) {
      present.add(w.key);
      const state = this.known.get(w.key);
      if (!state) {
        this.known.set(w.key, { x: w.x, y: w.y, left: FIRST, still: 0, last: "" });
        continue;
      }
      const moved = Math.hypot(w.x - state.x, w.y - state.y);
      state.x = w.x;
      state.y = w.y;
      if (moved > JUMP) continue;
      if (moved < 0.01) {
        // Between two tiles a walker may rest for a frame; only standing starts over.
        state.still += delta;
        if (state.still > 120) state.left = FIRST;
        continue;
      }
      state.still = 0;
      state.left -= moved;
      if (state.left > 0) continue;
      state.left += STRIDE;
      const sound = this.pick(footstepSounds(this.steps, groundAt(w.x, w.y)), state.last);
      if (sound === undefined) continue;
      state.last = sound;
      out.push({ walker: w, sound });
    }
    for (const key of this.known.keys()) if (!present.has(key)) this.known.delete(key);
    return out;
  }

  private pick(sounds: readonly string[], last: string): string | undefined {
    const others = sounds.length > 1 ? sounds.filter((s) => s !== last) : sounds;
    return others[Math.min(others.length - 1, Math.floor(this.random() * others.length))];
  }
}
