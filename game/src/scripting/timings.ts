// How long each project script takes per frame (docs/scripting-v2-plan.md D2, docs/game-runtime.md "Scripts"): the ScriptHost
// runs every call into script code (lifecycle, `process`, methods, hooks, signal handlers, commands, conditions) through
// `measure`, which counts a script's own time (a call it makes into another script counts for that one); `endFrame`, at the
// start of each host tick, folds what the last frame took into a running average and a peak. The debug HUD lists the costly ones.
// Only the synchronous part of a call counts: what runs after an `await` is not measured.

/** One script's cost: the average and the recent peak, in ms per frame, and how many instances of it run. */
export interface ScriptTiming {
  script: string;
  ms: number;
  peak: number;
  instances: number;
}

/** How much of a new frame goes into the average (about the last 20 frames count). */
const AVERAGE_WEIGHT = 0.05;
/** How fast a peak fades per frame (half of it is gone after about 35 frames). */
const PEAK_DECAY = 0.98;
/** Below this (ms) a script that no longer runs is dropped from the list. */
const NEGLIGIBLE = 0.0005;

export class ScriptTimings {
  /** The clock (ms); tests set their own. */
  public now: () => number = () => performance.now();
  private readonly frame = new Map<string, number>();
  private readonly stats = new Map<string, { ms: number; peak: number; instances: number }>();
  private readonly stack: Array<{ script: string; since: number }> = [];

  /** Runs `fn` and counts its time (without what it spends in other scripts' calls) for `script`. */
  public measure<T>(script: string, fn: () => T): T {
    const start = this.now();
    const parent = this.stack[this.stack.length - 1];
    if (parent) this.add(parent.script, start - parent.since);
    const entry = { script, since: start };
    this.stack.push(entry);
    try {
      return fn();
    } finally {
      const end = this.now();
      this.add(script, end - entry.since);
      this.stack.pop();
      if (parent) parent.since = end;
    }
  }

  /** Folds the frame that ended into the averages; `instances` = how many instances of each script run now. */
  public endFrame(instances: ReadonlyMap<string, number> = new Map()): void {
    const ids = new Set([...this.stats.keys(), ...this.frame.keys(), ...instances.keys()]);
    for (const id of ids) {
      const took = this.frame.get(id) ?? 0;
      const known = this.stats.get(id);
      const count = instances.get(id) ?? 0;
      if (!known) {
        this.stats.set(id, { ms: took, peak: took, instances: count });
        continue;
      }
      known.ms += (took - known.ms) * AVERAGE_WEIGHT;
      known.peak = Math.max(took, known.peak * PEAK_DECAY);
      known.instances = count;
      if (count === 0 && known.ms < NEGLIGIBLE && known.peak < NEGLIGIBLE) this.stats.delete(id);
    }
    this.frame.clear();
  }

  /** The scripts by average cost, the costliest first. */
  public list(): ScriptTiming[] {
    return [...this.stats.entries()].map(([script, s]) => ({ script, ...s })).sort((a, b) => b.ms - a.ms || a.script.localeCompare(b.script));
  }

  /** What all scripts take per frame on average (ms). */
  public total(): number {
    let sum = 0;
    for (const s of this.stats.values()) sum += s.ms;
    return sum;
  }

  public clear(): void {
    this.frame.clear();
    this.stats.clear();
  }

  private add(script: string, ms: number): void {
    if (ms > 0) this.frame.set(script, (this.frame.get(script) ?? 0) + ms);
  }
}

const ms = (n: number): string => (n >= 10 ? n.toFixed(1) : n.toFixed(2));

/**
 * The debug HUD's lines: the total per frame and the `top` costliest scripts with their peak and instance count; nothing while
 * no script runs.
 */
export function scriptTimingLines(timings: readonly ScriptTiming[], top: number): string[] {
  if (timings.length === 0) return [];
  const total = timings.reduce((sum, t) => sum + t.ms, 0);
  const lines = [`Scripts: ${ms(total)} ms/frame`];
  for (const t of timings.slice(0, top)) {
    const count = t.instances > 1 ? ` x${t.instances}` : "";
    lines.push(`  ${t.script}${count}: ${ms(t.ms)} ms (peak ${ms(t.peak)})`.slice(0, 72));
  }
  return lines;
}

/** The game's one set of script timings (shown by the debug HUD). */
export const scriptTimings = new ScriptTimings();
