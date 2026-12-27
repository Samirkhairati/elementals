// The active time profile (docs/looks.md "Time profiles") and the way to a new one: the clock says which (the profiles' own hours),
// until an event or a script picks one by hand. Pure: the LookRuntime and the light read `blend` every frame; the looks are graded
// again while it changes.
import type { LookProfile } from "@shared/look/types.ts";
import { mainProfile, profileAt, type ProfileBlend } from "@shared/timeProfiles.ts";

export type LookBlend = ProfileBlend;

/** Steps of the slow way from one profile to the next by the clock: every one grades every look again. */
const CLOCK_STEPS = 128;

type Listener = (blend: LookBlend) => void;

export class LookState {
  private from: string | null = null;
  private to: string | null = null;
  private elapsed = 0;
  private duration = 0;
  private listeners = new Set<Listener>();
  private waiters: (() => void)[] = [];
  private profiles: readonly LookProfile[] = [];
  /** What the clock shows; null = no profile goes by it. */
  private clock: LookBlend | null = null;
  /** The clock chooses; off = one was picked by hand. */
  private following = false;

  /** The profile shown (or being faded in). */
  get profile(): string | null {
    return this.byClock ? mainProfile(this.byClock) : this.to;
  }

  /** The clock chooses the profile. */
  get followsClock(): boolean {
    return this.following && this.clock !== null;
  }

  /** What the clock shows, while nothing else fades. */
  private get byClock(): LookBlend | null {
    return this.following && !this.transitioning ? this.clock : null;
  }

  get blend(): LookBlend {
    if (this.byClock) return this.byClock;
    const raw = this.duration <= 0 ? 1 : Math.min(1, this.elapsed / this.duration);
    return { from: this.from, to: this.to, t: raw * raw * (3 - 2 * raw) };
  }

  get transitioning(): boolean {
    return this.duration > 0 && this.elapsed < this.duration;
  }

  /** Switches profile, at once or over `ms`. Resolves when the transition ends (or is replaced). */
  setProfile(profile: string | null, ms = 0): Promise<void> {
    const shown = this.byClock;
    if (shown) this.to = mainProfile(shown);
    this.following = false;
    // Kept on the one that was coming in: it is all there now.
    if (shown && shown.t < 1 && profile === this.to) this.emit();
    return this.fadeTo(profile, ms);
  }

  /** The profiles of the project, and that the clock chooses among those with an hour. */
  schedule(profiles: readonly LookProfile[]): void {
    this.profiles = profiles;
    this.following = true;
  }

  /** The clock moved: the profile goes with it, unless one was picked by hand. */
  setHour(hour: number): void {
    const next = profileAt(this.profiles, hour);
    if (next) next.t = Math.round(next.t * CLOCK_STEPS) / CLOCK_STEPS;
    const { clock } = this;
    if (next?.from === clock?.from && next?.to === clock?.to && next?.t === clock?.t) return;
    this.clock = next;
    if (this.byClock) this.emit();
  }

  /** Hands the choice back to the clock, over `ms`. */
  followClock(ms = 0): Promise<void> {
    if (this.following || !this.clock) return Promise.resolve();
    const done = this.fadeTo(mainProfile(this.clock), ms);
    this.following = true;
    if (!this.transitioning) this.emit();
    return done;
  }

  private fadeTo(profile: string | null, ms: number): Promise<void> {
    if (profile === this.to && !this.transitioning) return Promise.resolve();
    // A transition cut short continues from what is on screen now (the nearer profile).
    this.from = this.transitioning && this.blend.t < 0.5 ? this.from : this.to;
    this.to = profile;
    this.elapsed = 0;
    this.duration = Math.max(0, ms);
    this.finishWaiters();
    this.emit();
    if (this.duration === 0) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  /** Advances the transition; true while something changed. */
  update(dtMs: number): boolean {
    if (!this.transitioning) return false;
    this.elapsed = Math.min(this.duration, this.elapsed + Math.max(0, dtMs));
    this.emit();
    if (!this.transitioning) this.finishWaiters();
    return true;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Back to no profile, no transition, no listeners (tests, game restart). */
  reset(profile: string | null = null): void {
    this.from = profile;
    this.to = profile;
    this.elapsed = 0;
    this.duration = 0;
    this.profiles = [];
    this.clock = null;
    this.following = false;
    this.finishWaiters();
  }

  private emit(): void {
    const b = this.blend;
    for (const l of this.listeners) l(b);
  }

  private finishWaiters(): void {
    const w = this.waiters;
    this.waiters = [];
    for (const resolve of w) resolve();
  }
}

export const lookState = new LookState();
